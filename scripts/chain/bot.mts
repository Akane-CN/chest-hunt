// A simple bot that plays a whole run with the browser's WebAssembly engine:
// the best-scoring play, a discard when a fight looks lost, a stoke on the last hand.
import { ccc } from "@ckb-ccc/core";
import { A, type Engine } from "../../game/src/engine.ts";

/** Plays a whole run on its real seed with a simple bot. */
export function playBot(engine: Engine, blockHash: string, outPoint: Uint8Array, loadout: number[]) {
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

