// Publishes site.bin (from pack.mts) as one CKBFS v3 file on CKB testnet:
// one publish transaction, then appends, each carrying up to SLICE bytes in witnesses
// (the CKBFS v3 type script refused 250 KB in one transaction on testnet; 200 KB passes).
// Usage: TESTNET_KEY_FILE=… npx tsx publish.mts [site.bin]
// Writes game/public/ckbfs/mirror.json (read by the loader) and reports/ckbfs-mirror.json.
import { CKBFS, CKBFSData, NetworkType, ProtocolVersion, createAppendV3Transaction, getCKBFSScriptConfig } from "@ckbfs/api";
import { ccc } from "@ckb-ccc/core";
import { createHash } from "node:crypto";
import { gunzipSync } from "node:zlib";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "../..");
const SLICE = Number(process.env.SLICE ?? 200_000);
// The SDK sizes the fee before the signature is in witness 0, so leave a margin.
const FEE_RATE = 1200;
const CHUNK = 30 * 1024;
const RPC = "https://testnet.ckb.dev/";
const FILENAME = "embers-site.bin";
const STATE = join(here, ".publish-state.json");

const keyFile = process.env.TESTNET_KEY_FILE;
if (!keyFile) throw new Error("set TESTNET_KEY_FILE to a file holding a testnet private key (0x…)");
const site = readFileSync(process.argv[2] ?? join(here, "site.bin"));
const sha256 = "0x" + createHash("sha256").update(site).digest("hex");
const slices: Buffer[] = [];
for (let i = 0; i < site.length; i += SLICE) slices.push(site.subarray(i, i + SLICE));

const fs = new CKBFS(readFileSync(keyFile, "utf8").trim(), NetworkType.Testnet, { version: ProtocolVersion.V3, chunkSize: CHUNK });
const client = new ccc.ClientPublicTestnet();
const signer = new ccc.SignerCkbPrivateKey(client, readFileSync(keyFile, "utf8").trim());
const config = getCKBFSScriptConfig(NetworkType.Testnet, ProtocolVersion.V3);

type State = { sha256: string; slice: number; typeId: string; txs: string[] };
let state: State | null = existsSync(STATE) ? JSON.parse(readFileSync(STATE, "utf8")) : null;
if (state && (state.sha256 !== sha256 || state.slice !== SLICE)) {
  console.log("state file is for another archive; starting over");
  state = null;
}

async function committed(txHash: string) {
  for (let i = 0; i < 120; i++) {
    const got = await client.getTransaction(txHash);
    if (got?.status === "committed") return;
    if (got?.status === "rejected") throw new Error(`${txHash} rejected: ${got.reason ?? ""}`);
    await new Promise((r) => setTimeout(r, 5000));
  }
  throw new Error(`${txHash} not committed in 10 minutes`);
}

/** The CKBFS cell a transaction created, in the shape the SDK's append wants. */
async function cellOf(txHash: string) {
  const got = await client.getTransaction(txHash);
  const tx = got!.transaction!;
  const i = tx.outputs.findIndex((o) => o.type?.codeHash === config.codeHash);
  if (i < 0) throw new Error(`no CKBFS cell in ${txHash}`);
  const out = tx.outputs[i];
  return {
    outPoint: { txHash, index: i },
    data: CKBFSData.unpack(ccc.bytesFrom(tx.outputsData[i]), ProtocolVersion.V3),
    type: out.type!,
    lock: out.lock,
    capacity: out.capacity,
  };
}

if (!state) {
  console.log(`publishing ${site.length} bytes in ${slices.length} transactions`);
  const txHash = await fs.publishContentV3(slices[0], { contentType: "application/gzip", filename: FILENAME, feeRate: FEE_RATE });
  console.log("publish", txHash);
  await committed(txHash);
  const cell = await cellOf(txHash);
  state = { sha256, slice: SLICE, typeId: cell.type.args, txs: [txHash] };
  writeFileSync(STATE, JSON.stringify(state, null, 2));
}
while (state.txs.length < slices.length) {
  const n = state.txs.length;
  const prev = state.txs[n - 1];
  const cell = await cellOf(prev);
  // Built with the SDK's own transaction function, but with witnessStartIndex given: without it,
  // SDK 2.0.19 records index 0 in the cell while the content starts at witness 1 (exit 112).
  const chunks: Uint8Array[] = [];
  for (let i = 0; i < slices[n].length; i += CHUNK) chunks.push(slices[n].subarray(i, i + CHUNK));
  const tx = await createAppendV3Transaction(signer, {
    ckbfsCell: cell,
    contentChunks: chunks,
    feeRate: FEE_RATE,
    network: NetworkType.Testnet,
    version: ProtocolVersion.V3,
    previousTxHash: prev,
    previousWitnessIndex: cell.data.index,
    previousChecksum: cell.data.checksum,
    witnessStartIndex: 1,
  });
  if (process.env.DRY) {
    console.log("dry run cycles", await client.estimateCycles(await signer.signTransaction(tx)));
    process.exit(0);
  }
  const txHash = await signer.sendTransaction(tx);
  console.log(`append ${n + 1}/${slices.length}`, txHash);
  await committed(txHash);
  state.txs.push(txHash);
  writeFileSync(STATE, JSON.stringify(state, null, 2));
}

const last = await cellOf(state.txs[state.txs.length - 1]);
const mirror = {
  network: "testnet",
  rpc: RPC,
  typeId: state.typeId,
  ckbfs: { codeHash: config.codeHash, hashType: config.hashType, depGroup: config.depTxHash },
  filename: FILENAME,
  size: site.length,
  sha256,
  adler32: last.data.checksum,
  capacity: ccc.fixedPointToString(last.capacity),
  txs: state.txs,
  commit: manifestOf(site).commit,
  publishedAt: new Date().toISOString(),
};
writeFileSync(join(root, "game/public/ckbfs/mirror.json"), JSON.stringify(mirror, null, 2) + "\n");
// Earlier mirrors stay on chain; keep their records.
const reportPath = join(root, "reports/ckbfs-mirror.json");
const old = existsSync(reportPath) ? JSON.parse(readFileSync(reportPath, "utf8")) : null;
const previous = old && old.typeId !== mirror.typeId ? [{ ...old, previous: undefined }, ...(old.previous ?? [])] : old?.previous ?? [];
writeFileSync(reportPath, JSON.stringify({ ...mirror, files: manifestOf(site).files.length, slice: SLICE, previous }, null, 2) + "\n");
console.log(JSON.stringify(mirror, null, 2));
process.exit(0);

function manifestOf(gz: Buffer): { commit: string; files: unknown[] } {
  const raw = gunzipSync(gz);
  const len = raw.readUInt32LE(8);
  return JSON.parse(raw.subarray(12, 12 + len).toString("utf8"));
}
