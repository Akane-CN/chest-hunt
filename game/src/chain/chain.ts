// The game on the CKB testnet: reads the player's tokens and runs, and builds the
// open / close / claim transactions for the scripts in contracts/ (see its README).
// The wallet signs; nothing here holds a key.

import { ccc } from "@ckb-ccc/connector-react";
import deployment from "../../../contracts/deployments/testnet.json";

export const EXPLORER = "https://testnet.explorer.nervos.org";
export const FAUCET = "https://faucet.nervos.org";
export const RULES_VERSION = deployment.rulesVersion;
/** About what a player needs: run cell, result cell, a token cell, fees. */
export const MIN_CKB = 700n * 100_000_000n;

export const client = new ccc.ClientPublicTestnet();

const dep = (d: { txHash: string; index: number }) => ccc.CellDep.from({ outPoint: { txHash: d.txHash, index: d.index }, depType: "code" });
const deps = [dep(deployment.run.cellDep), dep(deployment.mint.cellDep), dep(deployment.xudt.cellDep)];
export const runType = ccc.Script.from({ codeHash: deployment.run.codeHash, hashType: "data2", args: deployment.run.args });
const mintLock = (t: number) => ccc.Script.from({ codeHash: deployment.mint.codeHash, hashType: "data2", args: deployment.tokens[t].mintLockArgs });
export const tokenType = (t: number) => ccc.Script.from({ codeHash: deployment.xudt.codeHash, hashType: "type", args: deployment.tokens[t].mintLockHash });
export const txLink = (hash: string) => `${EXPLORER}/transaction/${hash}`;

let signer: ccc.Signer | null = null;
const listeners = new Set<() => void>();
export function setSigner(s: ccc.Signer | null) {
  if (s === signer) return;
  signer = s;
  listeners.forEach((f) => f());
}
export const getSigner = () => signer;
export const onSignerChange = (f: () => void) => {
  listeners.add(f);
  return () => listeners.delete(f);
};

/** Whether the network is reachable from this page (it is not inside sandboxed hosts). */
export async function reachable(): Promise<boolean> {
  try {
    await Promise.race([client.getTip(), new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), 8000))]);
    return true;
  } catch {
    return false;
  }
}

export type CellRef = { txHash: string; index: number; data: string };
export type Account = {
  address: string;
  lockHash: string;
  ckb: bigint;
  tokens: bigint[];
  /** Run cells still open (kind 0) and result cells not yet claimed (kind 1). */
  openRuns: CellRef[];
  results: CellRef[];
};

const amountOf = (data: string) => ccc.numLeFromBytes(ccc.bytesFrom(data).slice(0, 16));
const refOf = (c: ccc.Cell): CellRef => ({ txHash: c.outPoint.txHash, index: Number(c.outPoint.index), data: c.outputData });

async function collect(lock: ccc.Script, type: ccc.Script | undefined) {
  const out: ccc.Cell[] = [];
  for await (const c of client.findCellsByLock(lock, type ?? null, true)) out.push(c);
  return out;
}

export async function readAccount(): Promise<Account | null> {
  if (!signer) return null;
  const { script: lock } = await signer.getRecommendedAddressObj();
  const address = await signer.getRecommendedAddress();
  const [ckb, tokenCells, runCells] = await Promise.all([
    signer.getBalance(),
    Promise.all(deployment.tokens.map((_, t) => collect(lock, tokenType(t)))),
    collect(lock, runType),
  ]);
  return {
    address,
    lockHash: lock.hash(),
    ckb,
    tokens: tokenCells.map((cells) => cells.reduce((s, c) => s + amountOf(c.outputData), 0n)),
    openRuns: runCells.filter((c) => c.outputData.startsWith("0x00")).map(refOf),
    results: runCells.filter((c) => c.outputData.startsWith("0x01")).map(refOf),
  };
}

// ------------------------------------------------------------------ progress

export type Step = "build" | "sign" | "send" | "commit";
export type Progress = (step: Step, info?: { hash?: string }) => void;

/** Signs, sends and waits for the commit, reporting each step. */
async function submit(tx: ccc.Transaction, progress: Progress) {
  if (!signer) throw new Error("no wallet");
  await tx.completeFeeBy(signer, 1000);
  progress("sign");
  const signed = await signer.signTransaction(tx);
  progress("send");
  const hash = await client.sendTransaction(signed);
  progress("commit", { hash });
  await client.waitTransaction(hash, 0, 900_000, 3000);
  const res = await client.getTransaction(hash);
  if (!res?.blockHash) throw new Error("transaction not committed");
  return { hash, blockHash: res.blockHash };
}

/**
 * Puts one plain cell of the player first, so the wallet writes its signature in
 * witness 0 and the run or result cell's own witness (the tape) is left alone.
 */
async function leadWithPlainCell(tx: ccc.Transaction, lock: ccc.Script) {
  for await (const c of client.findCellsByLock(lock, null, true)) {
    if (c.outputData === "0x" && !c.cellOutput.type) {
      tx.inputs.unshift(ccc.CellInput.from({ previousOutput: c.outPoint }));
      return;
    }
  }
  throw new Error("no spendable CKB in this wallet");
}

export function runCellData(lockHash: string, loadout: number[]) {
  return ccc.bytesConcat([0, RULES_VERSION], lockHash, [loadout.length, ...loadout]);
}

/** Opens a run on chain; the Ledger cards it brings pass through from the player's token cells. */
export async function openRun(loadout: number[], progress: Progress) {
  if (!signer) throw new Error("no wallet");
  progress("build");
  const { script: lock } = await signer.getRecommendedAddressObj();
  const data = runCellData(lock.hash(), loadout);
  const tx = ccc.Transaction.from({ outputs: [{ lock, type: runType }], outputsData: [ccc.hexFrom(data)], cellDeps: deps });
  for (const card of loadout) {
    const [cell] = await collect(lock, tokenType(card));
    if (!cell) throw new Error(`no ${deployment.tokens[card].name} in this wallet`);
    tx.inputs.push(ccc.CellInput.from({ previousOutput: cell.outPoint }));
    tx.addOutput({ lock, type: tokenType(card) }, cell.outputData);
  }
  await tx.completeInputsByCapacity(signer);
  const { hash, blockHash } = await submit(tx, progress);
  return { openTx: hash, blockHash, runData: ccc.hexFrom(data) };
}

/** Closes a run: run cell in, result cell out, the tape in the run cell's witness. */
export async function closeRun(openTx: string, blockHash: string, tape: Uint8Array, resultData: string, progress: Progress) {
  if (!signer) throw new Error("no wallet");
  progress("build");
  const { script: lock } = await signer.getRecommendedAddressObj();
  const tx = ccc.Transaction.from({
    inputs: [{ previousOutput: { txHash: openTx, index: 0 } }],
    outputs: [{ lock, type: runType }],
    outputsData: [resultData],
    cellDeps: deps,
    headerDeps: [blockHash],
  });
  await leadWithPlainCell(tx, lock);
  tx.setWitnessArgsAt(1, ccc.WitnessArgs.from({ inputType: ccc.hexFrom(tape) }));
  await tx.completeInputsByCapacity(signer);
  const { hash } = await submit(tx, progress);
  return { closeTx: hash, result: { txHash: hash, index: 0, data: resultData } as CellRef };
}

/** Claims a result: burns it, spends the token's mint cell (given back) and mints the payout. */
export async function claim(result: CellRef, token: number, amount: bigint, progress: Progress) {
  if (!signer) throw new Error("no wallet");
  progress("build");
  const { script: lock } = await signer.getRecommendedAddressObj();
  for (let attempt = 0; ; attempt++) {
    // Mint cells are shared: if another claim took this one, read it again.
    const mint = (await collect(mintLock(token), undefined))[0];
    if (!mint) throw new Error("mint cell not found");
    const tx = ccc.Transaction.from({
      inputs: [{ previousOutput: { txHash: result.txHash, index: result.index } }, { previousOutput: mint.outPoint }],
      outputs: [{ lock: mintLock(token), capacity: mint.cellOutput.capacity }, { lock, type: tokenType(token) }],
      outputsData: ["0x", ccc.hexFrom(ccc.numLeToBytes(amount, 16))],
      cellDeps: deps,
    });
    await leadWithPlainCell(tx, lock);
    await tx.completeInputsByCapacity(signer);
    try {
      const { hash } = await submit(tx, progress);
      return { claimTx: hash };
    } catch (e) {
      const msg = String((e as Error).message ?? e);
      if (attempt < 2 && /Dead|Unknown|Resolve|conflict/i.test(msg)) continue;
      throw e;
    }
  }
}

/** The block that committed a transaction (the seed source of a run opened by it). */
export async function blockOf(txHash: string) {
  const res = await client.getTransaction(txHash);
  if (!res?.blockHash) throw new Error("transaction not committed");
  return res.blockHash;
}

/** The Ledger cards a run cell names. */
export const loadoutOf = (runData: string) => {
  const b = ccc.bytesFrom(runData);
  return Array.from(b.slice(35, 35 + b[34]));
};

export const shortAddress = (a: string) => `${a.slice(0, 10)}…${a.slice(-6)}`;
export const ckbText = (shannons: bigint) => ccc.fixedPointToString(shannons, 8).replace(/\.\d+$/, "");
export const outPointBytes = (txHash: string, index: number) => ccc.bytesConcat(txHash, ccc.numLeToBytes(index, 4));
export { ccc };
