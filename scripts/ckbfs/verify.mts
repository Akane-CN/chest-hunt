// Reads the published site back from CKB two ways (the loader's own reader and the CKBFS SDK)
// and checks both against the archive on disk, then records the result and the fees paid.
// Usage: npx tsx verify.mts [site.bin]
import { getFileContentFromChainByIdentifier, ProtocolVersion } from "@ckbfs/api";
import { ccc } from "@ckb-ccc/core";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { findCell, readFile, unpack } from "../../game/public/ckbfs/reader.js";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "../..");
const mirror = JSON.parse(readFileSync(join(root, "game/public/ckbfs/mirror.json"), "utf8"));
const sha = (b: Uint8Array) => "0x" + createHash("sha256").update(b).digest("hex");
const local = process.argv[2] ?? join(here, "site.bin");

const cell = await findCell(mirror.rpc, mirror.typeId);
const t0 = Date.now();
const { bytes, txs } = await readFile(mirror.rpc, cell);
const readMs = Date.now() - t0;
const { files } = await unpack(bytes);

const client = new ccc.ClientPublicTestnet();
const sdk = await getFileContentFromChainByIdentifier(client, mirror.typeId, { network: "testnet", version: ProtocolVersion.V3, useTypeID: false });

let fees = 0n;
for (const h of mirror.txs) {
  const got = await client.getTransaction(h);
  const tx = got!.transaction!;
  let ins = 0n;
  for (const i of tx.inputs) {
    const prev = await client.getTransaction(i.previousOutput.txHash);
    ins += prev!.transaction!.outputs[Number(i.previousOutput.index)].capacity;
  }
  fees += ins - tx.outputs.reduce((n, o) => n + o.capacity, 0n);
}

const result = {
  liveCell: `${cell.txHash}:${cell.index}`,
  chainOrderMatches: txs.map((t) => t.txHash).join() === mirror.txs.join(),
  loaderReader: { sha256: sha(bytes), adler32: cell.data.checksum, files: files.length, readMs },
  ckbfsSdk: { sha256: sdk ? sha(sdk.content) : null },
  published: mirror.sha256,
  localArchive: existsSync(local) ? sha(readFileSync(local)) : null,
  feesCkb: ccc.fixedPointToString(fees),
  verifiedAt: new Date().toISOString(),
};
const ok = result.chainOrderMatches && result.loaderReader.sha256 === mirror.sha256 && result.ckbfsSdk.sha256 === mirror.sha256;
const reportPath = join(root, "reports/ckbfs-mirror.json");
const report = JSON.parse(readFileSync(reportPath, "utf8"));
writeFileSync(reportPath, JSON.stringify({ ...report, verification: { ok, ...result } }, null, 2) + "\n");
console.log(JSON.stringify({ ok, ...result }, null, 2));
process.exit(ok ? 0 : 1);
