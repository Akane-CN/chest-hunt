// Deploys the duel script (type of the duel cell, lock of the stake cells).
// Its type args name the deployed run script and token config, so stakes are
// the same Ledger card tokens the game mints.
//
//   (cd contracts/embers-duel && cargo build --release)
//   TESTNET_KEY_FILE=… NODE_USE_ENV_PROXY=1 npx tsx scripts/chain/deploy-duel.mts
import { ccc } from "@ckb-ccc/core";
import { readFileSync } from "node:fs";
import { DUEL_BIN, loadDeployment, saveDeployment, send, setup } from "./common.mts";

const d = loadDeployment();
const { signer } = setup();
const bin = readFileSync(DUEL_BIN);
const codeHash = ccc.hashCkb(bin);
const { script: owner } = await signer.getRecommendedAddressObj();
console.log(`embers-duel ${bin.length} bytes ${codeHash}; balance ${ccc.fixedPointToString(await signer.getBalance())} CKB`);

const codeTx = ccc.Transaction.from({ outputs: [{ lock: owner }], outputsData: [ccc.hexFrom(bin)] });
await codeTx.completeInputsByCapacity(signer);
const code = await send(signer, codeTx, "deploy duel script");

// Type args: run type code hash ‖ run type args (mint code hash ‖ xUDT code hash ‖ xUDT hash type).
const typeArgs = ccc.hexFrom(ccc.bytesConcat(d.run.codeHash, d.run.args));
if (d.duel) d.previous = [...(d.previous ?? []), { ...d.duel, supersededAt: new Date().toISOString() }];
d.duel = {
  codeHash,
  hashType: "data2",
  cellDep: { txHash: code.hash, index: 0, depType: "code" },
  size: bin.length,
  typeArgs,
  deployedAt: new Date().toISOString(),
};
saveDeployment(d);
console.log("saved contracts/deployments/testnet.json");
process.exit(0);
