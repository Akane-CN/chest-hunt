// Deploys the sponsor pool lock and funds pool cells, so that new players with no
// CKB can get a grant through a fiber-claim-cell claim cell (see contracts/README).
//
//   (cd contracts/embers-sponsor && cargo build --release)
//   TESTNET_KEY_FILE=… NODE_USE_ENV_PROXY=1 npx tsx scripts/chain/deploy-sponsor.mts [pools] [CKB per pool]
import { ccc } from "@ckb-ccc/core";
import { readFileSync } from "node:fs";
import { SPONSOR_BIN, loadDeployment, saveDeployment, send, setup } from "./common.mts";

const POOLS = Number(process.argv[2] ?? 3);
const PER_POOL = BigInt(process.argv[3] ?? 10_000) * 100_000_000n;
const GRANT = 1_000n * 100_000_000n;
const WINDOW = 30n * 24n * 3600n;
// fiber-claim-cell async-claim-lock on testnet (RFC 0001), deployed by that project.
const CLAIM_LOCK = {
  codeHash: "0x8db24f4dc53d59e572397ee60c9fb1783f7a15cb22908b85ce329edca71de623",
  hashType: "data2" as const,
  cellDep: { txHash: "0xb367c3c1a9b840df3c4ea5838ec2190a1a6a16f61da9961912c38d5dd520e186", index: 0, depType: "code" as const },
};

const d = loadDeployment();
const { signer } = setup();
const bin = readFileSync(SPONSOR_BIN);
const codeHash = ccc.hashCkb(bin);
const { script: owner } = await signer.getRecommendedAddressObj();
console.log(`embers-sponsor ${bin.length} bytes ${codeHash}; balance ${ccc.fixedPointToString(await signer.getBalance())} CKB`);

const args = ccc.hexFrom(ccc.bytesConcat(CLAIM_LOCK.codeHash, ccc.bytesFrom(owner.hash()).slice(0, 20), ccc.numLeToBytes(GRANT, 8), ccc.numLeToBytes(WINDOW, 8)));
const poolLock = ccc.Script.from({ codeHash, hashType: "data2", args });

const codeTx = ccc.Transaction.from({ outputs: [{ lock: owner }], outputsData: [ccc.hexFrom(bin)] });
await codeTx.completeInputsByCapacity(signer);
const code = await send(signer, codeTx, "deploy sponsor lock");

const poolTx = ccc.Transaction.from({
  outputs: Array.from({ length: POOLS }, () => ({ lock: poolLock, capacity: PER_POOL })),
  outputsData: Array.from({ length: POOLS }, () => "0x"),
});
await poolTx.completeInputsByCapacity(signer);
await send(signer, poolTx, `fund ${POOLS} pool cells`);

d.sponsor = {
  codeHash,
  hashType: "data2",
  cellDep: { txHash: code.hash, index: 0, depType: "code" },
  size: bin.length,
  args,
  grant: GRANT.toString(),
  windowSecs: Number(WINDOW),
  sponsorLockHash: owner.hash(),
  claimLock: CLAIM_LOCK,
  deployedAt: new Date().toISOString(),
};
saveDeployment(d);
console.log("saved contracts/deployments/testnet.json");
process.exit(0);
