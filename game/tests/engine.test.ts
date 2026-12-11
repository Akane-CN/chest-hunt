import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { A, Engine, fromHex, toHex } from "../src/engine";

const wasm = readFileSync(new URL("../public/embers.wasm", import.meta.url));

/** Plays a whole run with a greedy bot through the WebAssembly interface. */
function playRun(engine: Engine, seedByte: number) {
  const h = engine.newRun(new Uint8Array(32).fill(seedByte), new Uint8Array(36).fill(7), [0, 4]);
  expect(h).toBeGreaterThanOrEqual(0);
  for (let step = 0; step < 500; step++) {
    const s = engine.state(h);
    if (s.phase === "ended") break;
    if (s.phase === "auction") {
      expect(engine.apply(h, A.leave())).toBe(0);
      continue;
    }
    let best = { m: 1, v: -1 };
    for (let m = 1; m < 1 << s.hand.length; m++) {
      const p = engine.preview(h, m);
      if (p && p.settlement > best.v) best = { m, v: p.settlement };
    }
    expect(engine.apply(h, A.play(best.m))).toBe(0);
  }
  return h;
}

describe("embers.wasm", () => {
  const engine = Engine.fromBytes(wasm);

  it("plays a run to the end and the tape verifies to the same result", () => {
    for (const seed of [1, 2, 3]) {
      const h = playRun(engine, seed);
      const result = engine.result(h)!;
      expect(result).not.toBeNull();
      const tape = engine.tape(h);
      const v = engine.verifyTape(tape);
      expect(v.ok).toBe(true);
      if (v.ok) expect(v.state_hash).toBe(result.state_hash);
      const decoded = engine.decodeTape(tape);
      expect("actions" in decoded && decoded.ruleset_ok).toBe(true);
      engine.drop(h);
    }
  });

  it("rejects illegal actions with a code and leaves the run unchanged", () => {
    const h = engine.newRun(new Uint8Array(32), new Uint8Array(36), []);
    const before = engine.state(h);
    expect(engine.apply(h, A.play(0))).toBe(3); // empty selection
    expect(engine.apply(h, A.buy(0))).toBe(2); // not at the auction
    expect(engine.apply(h, [0x99])).toBe(9); // undecodable
    expect(engine.state(h)).toEqual(before);
  });

  it("refuses a loadout with a duplicate or a non-ledger card", () => {
    expect(engine.newRun(new Uint8Array(32), new Uint8Array(36), [0, 0])).toBe(-1);
    expect(engine.newRun(new Uint8Array(32), new Uint8Array(36), [7])).toBe(-1);
  });

  it("detects a tampered tape", () => {
    const h = playRun(engine, 9);
    const tape = engine.tape(h).slice();
    const honest = engine.verifyTape(tape);
    tape[tape.length - 1] ^= 0x01;
    const forged = engine.verifyTape(tape);
    expect(!forged.ok || (honest.ok && forged.state_hash !== honest.state_hash)).toBe(true);
  });

  it("computes the result cell a run cell and its tape must produce", () => {
    const h = playRun(engine, 5);
    const tape = engine.tape(h);
    const decoded = engine.decodeTape(tape);
    if (!("actions" in decoded)) throw new Error("bad tape");
    const outPoint = new Uint8Array(36).fill(7);
    const run = new Uint8Array([0, 3, ...new Uint8Array(32).fill(9), 2, 0, 4]);
    const rc = engine.resultCell(run, outPoint, tape);
    expect("data" in rc).toBe(true);
    if ("data" in rc) {
      expect(rc.data.slice(0, 2)).toBe("01");
      expect(rc.data.length / 2).toBe(run.length + 36 + 1 + 1 + 1 + 4 + 4 + 8 + 32 + 32);
      expect(rc.data.slice(-64 - 64, -64)).toBe(engine.result(h)!.state_hash);
      // The commission byte follows the out point and is the one drawn from the seed.
      expect(parseInt(rc.data.slice((run.length + 36) * 2, (run.length + 37) * 2), 16)).toBe(engine.commission(h));
    }
    expect("error" in engine.resultCell(new Uint8Array([0, 3]), outPoint, tape)).toBe(true);
  });

  it("reads hex with or without 0x", () => {
    expect(toHex(fromHex("0x00ff10"))).toBe("00ff10");
    expect(toHex(fromHex("00ff10"))).toBe("00ff10");
    expect(fromHex("0x" + "ab".repeat(32)).length).toBe(32);
  });
});
