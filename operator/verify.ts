/** Reads a result cell back from the chain and checks that embers-run made it. */
import { ccc } from "fiber-claim-cell";
import { decodeResult, type ResultFacts } from "./bounty.js";

export type RunScript = { codeHash: ccc.Hex; hashType: "data2"; args: ccc.Hex };

export class NotARecordedRun extends Error {}

export async function verifyResult(
  client: ccc.Client,
  run: RunScript,
  outPoint: { txHash: ccc.Hex; index: number },
  minConfirmations: bigint,
): Promise<ResultFacts & { blockNumber: bigint }> {
  const got = await client.getTransaction(outPoint.txHash);
  if (!got?.transaction || got.status !== "committed" || got.blockNumber === undefined) {
    throw new NotARecordedRun("that transaction is not on chain");
  }
  const tip = await client.getTip();
  if (tip - got.blockNumber + 1n < minConfirmations) {
    throw new NotARecordedRun(`wait for ${minConfirmations} confirmations`);
  }
  const output = got.transaction.outputs[outPoint.index];
  const data = got.transaction.outputsData[outPoint.index];
  const type = output?.type;
  // The embers-run type script checked every byte of this cell when it was made.
  if (!type || type.codeHash !== run.codeHash || type.hashType !== run.hashType || type.args !== run.args) {
    throw new NotARecordedRun("that output is not an Embers result cell");
  }
  return { ...decodeResult(data), blockNumber: got.blockNumber };
}
