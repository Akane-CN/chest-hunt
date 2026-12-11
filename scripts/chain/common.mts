// Shared setup for the on-chain scripts: testnet client, signer, deployment record.
import { ccc } from "@ckb-ccc/core";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const root = join(dirname(fileURLToPath(import.meta.url)), "../..");
export const SCRIPT_BIN = join(root, "contracts/embers-run/target/riscv64imac-unknown-none-elf/release/embers-run");
export const DEPLOYMENT = join(root, "contracts/deployments/testnet.json");
export const EXPLORER = "https://testnet.explorer.nervos.org";

export type Deployment = {
  script: "embers-run";
  network: "testnet";
  rulesVersion: number;
  codeHash: string;
  hashType: "data2";
  cellDep: { txHash: string; index: number; depType: "code" };
  size: number;
  deployedAt: string;
};

export function setup() {
  const keyFile = process.env.TESTNET_KEY_FILE;
  if (!keyFile) throw new Error("set TESTNET_KEY_FILE to a file holding a testnet private key (0x…)");
  const client = new ccc.ClientPublicTestnet();
  const signer = new ccc.SignerCkbPrivateKey(client, readFileSync(keyFile, "utf8").trim());
  return { client, signer };
}

export function loadDeployment(): Deployment {
  if (!existsSync(DEPLOYMENT)) throw new Error("not deployed yet: run scripts/chain/deploy.mts");
  return JSON.parse(readFileSync(DEPLOYMENT, "utf8"));
}

export function saveDeployment(d: Deployment) {
  writeFileSync(DEPLOYMENT, JSON.stringify(d, null, 2) + "\n");
}

export function runType(d: Deployment) {
  return ccc.Script.from({ codeHash: d.codeHash, hashType: d.hashType, args: "0x" });
}

export async function send(signer: ccc.Signer, tx: ccc.Transaction, label: string) {
  await tx.completeFeeBy(signer, 1000);
  const hash = await signer.sendTransaction(tx);
  console.log(`${label}: ${hash}`);
  console.log(`  ${EXPLORER}/transaction/${hash}`);
  await signer.client.waitTransaction(hash, 0, 300_000);
  const res = await signer.client.getTransaction(hash);
  console.log(`  committed in block ${res?.blockNumber} ${res?.blockHash}`);
  return { hash, blockHash: res!.blockHash! };
}
