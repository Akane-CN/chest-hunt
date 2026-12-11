// Deploys embers-run (type script) and embers-mint (lock) to the CKB testnet as
// plain code cells, then creates one mint cell per token (Ledger cards L1–L6,
// Ash shards). Scripts are referenced by data hash (hash_type data2, CKB-VM v2),
// so a code hash names exactly one binary: a new ruleset is a new deployment.
//
//   (cd contracts/embers-run && cargo build --release) && (cd contracts/embers-mint && cargo build --release)
//   TESTNET_KEY_FILE=… NODE_USE_ENV_PROXY=1 npx tsx scripts/chain/deploy.mts
import { ccc } from "@ckb-ccc/core";
import { existsSync, readFileSync } from "node:fs";
import { DEPLOYMENT, MINT_BIN, RUN_BIN, TOKEN_NAMES, mintLockArgs, saveDeployment, send, setup, type Deployment } from "./common.mts";

const RULES_VERSION = 3;
const TYPE = 1; // xUDT on testnet is referenced by type id
const { client, signer } = setup();
const runBin = readFileSync(RUN_BIN);
const mintBin = readFileSync(MINT_BIN);
const runCodeHash = ccc.hashCkb(runBin);
const mintCodeHash = ccc.hashCkb(mintBin);
const xudt = await client.getKnownScript(ccc.KnownScript.XUdt);
const { script: owner } = await signer.getRecommendedAddressObj();
console.log(`embers-run ${runBin.length} bytes ${runCodeHash}\nembers-mint ${mintBin.length} bytes ${mintCodeHash}`);
console.log(`balance ${ccc.fixedPointToString(await signer.getBalance())} CKB`);

// 1. Both code cells in one transaction.
const codeTx = ccc.Transaction.from({ outputs: [{ lock: owner }, { lock: owner }], outputsData: [ccc.hexFrom(runBin), ccc.hexFrom(mintBin)] });
await codeTx.completeInputsByCapacity(signer);
const code = await send(signer, codeTx, "deploy code");

// 2. One mint cell per token, locked by the mint lock (no signature can move it; only rules can).
const runArgs = ccc.hexFrom(ccc.bytesConcat(mintCodeHash, xudt.codeHash, [TYPE]));
const tokens = TOKEN_NAMES.map((name, token) => {
  const args = mintLockArgs(runCodeHash, xudt.codeHash, TYPE, token);
  const lock = ccc.Script.from({ codeHash: mintCodeHash, hashType: "data2", args });
  const type = ccc.Script.from({ codeHash: xudt.codeHash, hashType: xudt.hashType, args: lock.hash() });
  return { token, name, mintLockArgs: args, mintLockHash: lock.hash(), typeHash: type.hash(), lock };
});
const mintTx = ccc.Transaction.from({ outputs: tokens.map((t) => ({ lock: t.lock })), outputsData: tokens.map(() => "0x") });
await mintTx.completeInputsByCapacity(signer);
await send(signer, mintTx, "mint cells");

const previous = existsSync(DEPLOYMENT) ? [JSON.parse(readFileSync(DEPLOYMENT, "utf8"))] : [];
const d: Deployment = {
  network: "testnet",
  rulesVersion: RULES_VERSION,
  run: { codeHash: runCodeHash, hashType: "data2", args: runArgs, cellDep: { txHash: code.hash, index: 0, depType: "code" }, size: runBin.length },
  mint: { codeHash: mintCodeHash, hashType: "data2", cellDep: { txHash: code.hash, index: 1, depType: "code" }, size: mintBin.length },
  xudt: {
    codeHash: xudt.codeHash,
    hashType: "type",
    cellDep: { txHash: xudt.cellDeps[0].cellDep.outPoint.txHash, index: Number(xudt.cellDeps[0].cellDep.outPoint.index), depType: "code" },
  },
  tokens: tokens.map(({ lock: _, ...t }) => t),
  deployedAt: new Date().toISOString(),
  previous,
};
saveDeployment(d);
console.log("saved contracts/deployments/testnet.json");
process.exit(0);
