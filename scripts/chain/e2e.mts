// End-to-end on the CKB testnet: runs, results, commission payouts and Ledger card tokens.
//
//   repeat until a Ledger card is won (at most MAX_RUNS):
//     open a run cell → play it on the block's seed with the browser's WebAssembly engine
//     → close it (run cell → result cell, tape in the witness) → claim the payout
//     (burn the result cell, spend the token's mint cell, mint exactly what is owed)
//   then open a run that brings the card won: the run script checks the player holds it.
//
// Along the way, three transactions the node must refuse (dry run):
//   a forged result (code 14), a claim minting one too many (35), a run bringing a card not held (16).
//
//   TESTNET_KEY_FILE=… NODE_USE_ENV_PROXY=1 npx tsx scripts/chain/e2e.mts
import { ccc } from "@ckb-ccc/core";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { A, Engine } from "../../game/src/engine.ts";
import { EXPLORER, TOKEN_NAMES, allDeps, loadDeployment, mintLock, root, runType, send, setup, tokenType, u128le } from "./common.mts";

const MAX_RUNS = 8;
const d = loadDeployment();
const { client, signer } = setup();
const engine = Engine.fromBytes(readFileSync(join(root, "game/public/embers.wasm")));
const { script: lock } = await signer.getRecommendedAddressObj();
const type = runType(d);
const deps = allDeps(d);
const report: { runs: unknown[]; refused: unknown[]; balances?: unknown } = { runs: [], refused: [] };
const tx = (hash: string) => `${EXPLORER}/transaction/${hash}`;

/** Spends dry-run only: the node must refuse it with script error `code`. */
async function mustRefuse(label: string, t: ccc.Transaction, code: number) {
  await t.completeFeeBy(signer, 1000);
  const signed = await signer.signTransaction(t);
  try {
    await client.sendTransactionDry(signed);
  } catch (e) {
    const msg = String((e as Error).message ?? e);
    const got = Number(msg.match(/error code (-?\d+)/)?.[1]);
    console.log(`refused as expected: ${label} → script error ${got}`);
    if (got !== code) throw new Error(`${label}: wanted ${code}, got ${msg.slice(0, 300)}`);
    report.refused.push({ label, code: got });
    return;
  }
  throw new Error(`the node accepted: ${label}`);
}

async function tokenCells(token: number) {
  const cells: ccc.Cell[] = [];
  for await (const c of client.findCellsByLock(lock, tokenType(d, token), true)) cells.push(c);
  return cells;
}

function runData(loadout: number[]) {
  return new Uint8Array([0, d.rulesVersion, ...ccc.bytesFrom(lock.hash()), loadout.length, ...loadout]);
}

/** Opens a run; the cards it brings pass through from the player's own token cells. */
async function openTx(loadout: number[]) {
  const t = ccc.Transaction.from({ outputs: [{ lock, type }], outputsData: [ccc.hexFrom(runData(loadout))], cellDeps: deps });
  for (const card of loadout) {
    const [cell] = await tokenCells(card);
    if (cell) {
      t.inputs.push(ccc.CellInput.from({ previousOutput: cell.outPoint }));
      t.addOutput({ lock, type: tokenType(d, card) }, cell.outputData);
    }
  }
  await t.completeInputsByCapacity(signer);
  return t;
}

/** Plays a whole run on its real seed with a simple bot. */
function play(blockHash: string, outPoint: Uint8Array, loadout: number[]) {
  const h = engine.newRun(ccc.bytesFrom(blockHash), outPoint, loadout);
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
    if (best.v < need && s.hands_left === 1 && s.pending_stokes < 3 && s.embers >= s.stoke_cost + 4) engine.apply(h, A.stoke());
    else if (best.v * s.hands_left < need && s.discards_left > 0 && s.hands_left > 1) {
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
    } else engine.apply(h, A.play(best.m));
  }
  return h;
}

function closeTx(openHash: string, blockHash: string, tape: Uint8Array, resultHex: string) {
  const t = ccc.Transaction.from({
    inputs: [{ previousOutput: { txHash: openHash, index: 0 } }],
    outputs: [{ lock, type }],
    outputsData: [resultHex],
    cellDeps: deps,
    headerDeps: [blockHash],
  });
  t.setWitnessArgsAt(0, ccc.WitnessArgs.from({ inputType: ccc.hexFrom(tape) }));
  return t;
}

/** Burns the result cell, spends the token's mint cell (given back) and mints `amount` to the player. */
async function claimTx(resultTx: string, token: number, amount: bigint) {
  const mLock = mintLock(d, token);
  let mint: ccc.Cell | undefined;
  for await (const c of client.findCellsByLock(mLock, undefined, true)) {
    mint = c;
    break;
  }
  if (!mint) throw new Error(`no mint cell for token ${token}`);
  const t = ccc.Transaction.from({
    inputs: [{ previousOutput: { txHash: resultTx, index: 0 } }, { previousOutput: mint.outPoint }],
    outputs: [{ lock: mLock, capacity: mint.cellOutput.capacity }, { lock, type: tokenType(d, token) }],
    outputsData: ["0x", ccc.hexFrom(u128le(amount))],
    cellDeps: deps,
  });
  await t.completeInputsByCapacity(signer);
  return t;
}

/** One whole run on chain; returns its payout. */
async function oneRun(n: number, loadout: number[], negatives: boolean) {
  console.log(`\n— run ${n}, bringing ${loadout.length ? loadout.map((c) => TOKEN_NAMES[c]).join(", ") : "no Ledger cards"}`);
  const opened = await send(signer, await openTx(loadout), "open");
  const outPoint = new Uint8Array([...ccc.bytesFrom(opened.hash), 0, 0, 0, 0]);
  const h = play(opened.blockHash, outPoint, loadout);
  const result = engine.result(h)!;
  const tape = engine.tape(h);
  const commission = engine.commission(h);
  const rc = engine.resultCell(runData(loadout), outPoint, tape);
  if ("error" in rc) throw new Error(rc.error);
  console.log(`played: ${result.status}, ${result.fights_passed}/9, debt ${result.debt}, tape ${tape.length} bytes; commission ${TOKEN_NAMES[commission]}`);

  if (negatives) {
    const forged = ccc.bytesFrom("0x" + rc.data);
    forged[forged.length - 32 - 32 - 8 - 4 - 4 - 1] += 1; // one more fight passed
    const t = closeTx(opened.hash, opened.blockHash, tape, ccc.hexFrom(forged));
    await t.completeInputsByCapacity(signer);
    await mustRefuse("result claiming one more fight than the tape", t, 14);
  }
  const closed = await send(signer, closeTx(opened.hash, opened.blockHash, tape, "0x" + rc.data), "close");
  const entry: Record<string, unknown> = {
    loadout,
    commission,
    status: result.status,
    fightsPassed: result.fights_passed,
    debt: result.debt,
    tapeBytes: tape.length,
    open: tx(opened.hash),
    close: tx(closed.hash),
  };
  report.runs.push(entry);

  const pay = payout(rc.data, commission, result);
  if (!pay) {
    console.log("pays nothing");
    return null;
  }
  if (negatives) await mustRefuse("claim minting one more than owed", await claimTx(closed.hash, pay.token, pay.amount + 1n), 35);
  const claimed = await send(signer, await claimTx(closed.hash, pay.token, pay.amount), `claim ${pay.amount} × ${TOKEN_NAMES[pay.token]}`);
  Object.assign(entry, { payout: { token: pay.token, name: TOKEN_NAMES[pay.token], amount: Number(pay.amount) }, claim: tx(claimed.hash) });
  return pay;
}

/** RULES §14, as embers_core::cells::payout (the mint lock enforces the Rust one). */
function payout(resultHex: string, commission: number, r: { status: string; debt: number; fights_passed: number }) {
  const stateHashFirst = parseInt(resultHex.slice(-128, -126), 16);
  if (r.status === "cleared") {
    if (r.debt === 0) return { token: commission, amount: 1n };
    if (commission === 5) return { token: 3 + (stateHashFirst % 2), amount: 1n };
    if (commission >= 3) return { token: stateHashFirst % 3, amount: 1n };
    return { token: 6, amount: 3n };
  }
  const nights = Math.floor(r.fights_passed / 3);
  return nights > 0 ? { token: 6, amount: BigInt(nights) } : null;
}

let card: number | null = null;
let runs = 0;
while (runs < MAX_RUNS && card === null) {
  runs++;
  const pay = await oneRun(runs, [], runs === 1);
  if (pay && pay.token < 6) card = pay.token;
}

if (card !== null) {
  const notHeld = [0, 1, 2, 3, 4, 5].find((c) => c !== card)!;
  const held = (await Promise.all([0, 1, 2, 3, 4, 5].map(async (c) => ((await tokenCells(c)).length ? c : -1)))).filter((c) => c >= 0);
  const missing = [0, 1, 2, 3, 4, 5].find((c) => !held.includes(c)) ?? notHeld;
  await mustRefuse(`opening with ${TOKEN_NAMES[missing]} without holding it`, await openTx([missing]), 16);
  await oneRun(runs + 1, [card], false);
} else {
  console.log(`no Ledger card won in ${MAX_RUNS} runs`);
}

const balances: Record<string, string> = {};
for (let t = 0; t < 7; t++) {
  let sum = 0n;
  for (const c of await tokenCells(t)) sum += ccc.numLeFromBytes(ccc.bytesFrom(c.outputData).slice(0, 16));
  if (sum) balances[TOKEN_NAMES[t]] = sum.toString();
}
report.balances = balances;
console.log("\ntoken balances:", balances);
writeFileSync(join(root, "reports/chain-e2e.json"), JSON.stringify({ deployment: d.run.codeHash, ...report }, null, 2) + "\n");
console.log("wrote reports/chain-e2e.json");
process.exit(0);
