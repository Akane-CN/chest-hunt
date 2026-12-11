// Deploys the embers-run type script to the CKB testnet as a plain code cell.
// Scripts reference it by data hash (hash_type data2, CKB-VM v2), so the code
// hash names exactly this binary and this ruleset: a new ruleset is a new deployment.
//
//   (cd contracts/embers-run && cargo build --release)
//   TESTNET_KEY_FILE=… NODE_USE_ENV_PROXY=1 npx tsx scripts/chain/deploy.mts
import { ccc } from "@ckb-ccc/core";
import { readFileSync } from "node:fs";
import { SCRIPT_BIN, saveDeployment, send, setup } from "./common.mts";

const RULES_VERSION = 3;
const { client, signer } = setup();
const bin = readFileSync(SCRIPT_BIN);
const codeHash = ccc.hashCkb(bin);
const { script: lock } = await signer.getRecommendedAddressObj();
console.log(`binary ${bin.length} bytes, data hash ${codeHash}`);
console.log(`balance ${ccc.fixedPointToString(await signer.getBalance())} CKB`);

const tx = ccc.Transaction.from({ outputs: [{ lock }], outputsData: [ccc.hexFrom(bin)] });
console.log(`code cell capacity ${ccc.fixedPointToString(tx.outputs[0].capacity)} CKB`);
await tx.completeInputsByCapacity(signer);
const { hash } = await send(signer, tx, "deploy");

saveDeployment({
  script: "embers-run",
  network: "testnet",
  rulesVersion: RULES_VERSION,
  codeHash,
  hashType: "data2",
  cellDep: { txHash: hash, index: 0, depType: "code" },
  size: bin.length,
  deployedAt: new Date().toISOString(),
});
void client;
console.log("saved contracts/deployments/testnet.json");
process.exit(0);
