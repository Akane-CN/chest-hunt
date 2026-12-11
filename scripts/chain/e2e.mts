// End-to-end run on the CKB testnet:
//   1. open a run cell (type: embers-run) with the player's Ledger cards and commission;
//   2. read the block hash that committed it: with its out point, that is the seed;
//   3. play the whole run with the same engine the browser uses (WebAssembly), greedy bot;
//   4. try to close it with a forged result: the node must refuse (script error 14);
//   5. close it honestly: run cell in, result cell out, tape in the witness;
//   6. read the result cell back from chain.
//
//   TESTNET_KEY_FILE=… NODE_USE_ENV_PROXY=1 npx tsx scripts/chain/e2e.mts [loadout ids, e.g. 0,4]
import { ccc } from "@ckb-ccc/core";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { A, Engine, toHex } from "../../game/src/engine.ts";
import { EXPLORER, loadDeployment, root, runType, send, setup } from "./common.mts";

const d = loadDeployment();
const { client, signer } = setup();
const engine = Engine.fromBytes(readFileSync(join(root, "game/public/embers.wasm")));
const { script: lock } = await signer.getRecommendedAddressObj();
const type = runType(d);
const cellDep = ccc.CellDep.from({ outPoint: { txHash: d.cellDep.txHash, index: d.cellDep.index }, depType: "code" });
const loadout = (process.argv[2] ?? "0,4").split(",").filter(Boolean).map(Number);
const commission = 3;
const report: Record<string, unknown> = { codeHash: d.codeHash, loadout, commission };

// ------------------------------------------------------------------ 1. open
const runData = new Uint8Array([0, d.rulesVersion, ...ccc.bytesFrom(lock.hash()), commission, loadout.length, ...loadout]);
const openTx = ccc.Transaction.from({ outputs: [{ lock, type }], outputsData: [ccc.hexFrom(runData)], cellDeps: [cellDep] });
await openTx.completeInputsByCapacity(signer);
const opened = await send(signer, openTx, "open run");
report.open = opened.hash;

// ------------------------------------------------------- 2. seed source
const blockHash = ccc.bytesFrom(opened.blockHash);
const outPoint = new Uint8Array([...ccc.bytesFrom(opened.hash), 0, 0, 0, 0]); // tx hash + index 0 (u32 LE)
console.log(`seed source: block ${opened.blockHash}, out point ${opened.hash}:0`);

// ------------------------------------------------------------------ 3. play
const h = engine.newRun(blockHash, outPoint, loadout);
for (let step = 0; step < 600; step++) {
  const s = engine.state(h);
  if (s.phase === "ended") break;
  if (s.phase === "auction") {
    const i = s.offers.findIndex((o) => o && o.kind === "page" && o.price <= s.embers - 8 && s.pages.length < 5);
    engine.apply(h, i >= 0 ? A.buy(i) : A.leave());
    continue;
  }
  let best = { m: 1, v: -1, scoring: [] as number[] };
  for (let m = 1; m < 1 << s.hand.length; m++) {
    const p = engine.preview(h, m);
    if (p && p.settlement > best.v) best = { m, v: p.settlement, scoring: p.scoring };
  }
  const need = s.due - s.settled;
  if (best.v < need && s.hands_left === 1 && s.pending_stokes < 3 && s.embers >= s.stoke_cost + 4) {
    engine.apply(h, A.stoke());
  } else if (best.v * s.hands_left < need && s.discards_left > 0 && s.hands_left > 1) {
    const keep = new Set(best.scoring);
    let mask = 0;
    let k = 0;
    s.hand.forEach((c, i) => {
      if (!keep.has(c.id) && k < 4) {
        mask |= 1 << i;
        k++;
      }
    });
    engine.apply(h, mask ? A.discard(mask) : A.play(best.m));
  } else {
    engine.apply(h, A.play(best.m));
  }
}
const result = engine.result(h)!;
const tape = engine.tape(h);
const decoded = engine.decodeTape(tape);
const actions = "actions" in decoded ? decoded.actions.length : 0;
console.log(`played: ${result.status}, ${result.fights_passed}/9 fights, settlement ${result.total_settlement}, ${actions} actions, tape ${tape.length} bytes`);
const rc = engine.resultCell(runData, outPoint, tape);
if ("error" in rc) throw new Error(rc.error);
Object.assign(report, { result, tapeBytes: tape.length, actions, tape: toHex(tape) });

// ------------------------------------------------------------------ 4/5. close
function closeTx(resultHex: string) {
  const tx = ccc.Transaction.from({
    inputs: [{ previousOutput: { txHash: opened.hash, index: 0 } }],
    outputs: [{ lock, type }],
    outputsData: [resultHex],
    cellDeps: [cellDep],
    headerDeps: [opened.blockHash],
  });
  tx.setWitnessArgsAt(0, ccc.WitnessArgs.from({ inputType: ccc.hexFrom(tape) }));
  return tx;
}

async function prepared(resultHex: string) {
  const tx = closeTx(resultHex);
  await tx.completeInputsByCapacity(signer);
  await tx.completeFeeBy(signer, 1000);
  return signer.signTransaction(tx);
}

// A forged result: claim one more fight passed than the replay gives.
const forged = ccc.bytesFrom("0x" + rc.data);
forged[36 + loadout.length + 36 + 1] += 1;
try {
  await client.sendTransactionDry(await prepared(ccc.hexFrom(forged)));
  throw new Error("the node accepted a forged result");
} catch (e) {
  const msg = String((e as Error).message ?? e);
  if (msg.includes("accepted a forged")) throw e;
  const code = msg.match(/error code (-?\d+)/)?.[1];
  console.log(`forged result refused by the node: script error code ${code}`);
  report.forgedRefused = { code: Number(code), message: msg.slice(0, 300) };
}

const honest = await prepared("0x" + rc.data);
const cycles = await client.estimateCycles(honest);
console.log(`honest close: ${cycles} cycles in total (lock + type scripts)`);
report.closeCycles = Number(cycles);
const closeHash = await signer.sendTransaction(honest);
console.log(`close run: ${closeHash}\n  ${EXPLORER}/transaction/${closeHash}`);
await client.waitTransaction(closeHash, 0, 300_000);
report.close = closeHash;

// ------------------------------------------------------------------ 6. read back
const cell = await client.getCellLive({ txHash: closeHash, index: 0 }, true);
const onChain = cell?.outputData ?? "";
console.log(`result cell on chain: ${onChain.length / 2 - 1} bytes, matches replay: ${onChain === "0x" + rc.data}`);
report.resultCell = onChain;
report.explorer = { open: `${EXPLORER}/transaction/${opened.hash}`, close: `${EXPLORER}/transaction/${closeHash}` };
writeFileSync(join(root, "reports/chain-e2e.json"), JSON.stringify(report, null, 2) + "\n");
console.log("wrote reports/chain-e2e.json");
process.exit(0);
