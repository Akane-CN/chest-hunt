// Representative Balatro-style run engine, used only to measure what on-chain
// replay costs. Integers only; the PRNG is mulberry32 (Math.imul, >>>).

export type Card = { rank: number; suit: number; bonus: number };
export type Action = { kind: "play" | "discard"; idx: number[] };
export type Tape = { seed: number; actions: Action[] };

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0);
  };
}

const HANDS: [string, number, number][] = [
  ["high", 5, 1], ["pair", 10, 2], ["two_pair", 20, 2], ["three", 30, 3], ["straight", 30, 4],
  ["flush", 35, 4], ["full_house", 40, 4], ["four", 60, 7], ["straight_flush", 100, 8],
];

export function evaluate(cards: Card[]) {
  const counts = new Array(15).fill(0);
  const suits = new Array(4).fill(0);
  for (const c of cards) { counts[c.rank]++; suits[c.suit]++; }
  const flush = cards.length === 5 && suits.some((s) => s === 5);
  const ranks = cards.map((c) => c.rank).sort((x, y) => x - y);
  let straight = cards.length === 5;
  for (let i = 1; i < ranks.length && straight; i++) if (ranks[i] !== ranks[i - 1] + 1) straight = false;
  const groups = counts.filter((n) => n > 0).sort((x, y) => y - x);
  let h = 0;
  if (straight && flush) h = 8; else if (groups[0] === 4) h = 7; else if (groups[0] === 3 && groups[1] === 2) h = 6;
  else if (flush) h = 5; else if (straight) h = 4; else if (groups[0] === 3) h = 3;
  else if (groups[0] === 2 && groups[1] === 2) h = 2; else if (groups[0] === 2) h = 1;
  return h;
}

// Five modifiers, applied per scored card and per hand. Mult is fixed point x100.
function score(cards: Card[], handsLeft: number, discardsLeft: number) {
  const h = evaluate(cards);
  let chips = HANDS[h][1];
  let mult100 = HANDS[h][2] * 100;
  for (const c of cards) {
    chips += Math.min(c.rank, 10) + c.bonus;
    if (c.suit === 2) mult100 += 300;                 // red suit adds mult
    if (c.rank % 2 === 0) chips += 8;                 // even ranks add chips
    if (c.rank >= 11) mult100 = (mult100 * 150) / 100 | 0; // face cards x1.5
  }
  if (h >= 4) mult100 += 1000;                         // strong hand bonus
  mult100 += discardsLeft * 200 + handsLeft * 100;     // thrift bonus
  return (chips * mult100) / 100 | 0;
}

export function replay(tape: Tape) {
  const next = rng(tape.seed);
  const targets = (globalThis as { FULL?: boolean }).FULL ? [1e9, 1e9, 1e9, 1e9, 1e9, 1e9, 1e9, 1e9, 1e9] : [300, 450, 600, 800, 1200, 1600, 2000, 3000, 4000];
  let ai = 0;
  let total = 0;
  for (let blind = 0; blind < targets.length; blind++) {
    const deck: Card[] = [];
    for (let s = 0; s < 4; s++) for (let r = 2; r <= 14; r++) deck.push({ rank: r, suit: s, bonus: (next() % 5) });
    for (let i = deck.length - 1; i > 0; i--) { const j = next() % (i + 1); const t = deck[i]; deck[i] = deck[j]; deck[j] = t; }
    const hand = deck.splice(0, 8);
    let hands = 4, discards = 3, got = 0;
    while (hands > 0 && got < targets[blind]) {
      const a = tape.actions[ai++];
      if (!a) throw new Error("tape ended early");
      const idx = [...a.idx].sort((x, y) => y - x);
      if (idx.length < 1 || idx.length > 5 || idx.some((i) => i < 0 || i >= hand.length)) throw new Error("bad action");
      const chosen = idx.map((i) => hand[i]);
      if (a.kind === "discard") { if (discards-- <= 0) throw new Error("no discards"); }
      else { hands--; got += score(chosen, hands, discards); }
      for (const i of idx) hand.splice(i, 1);
      while (hand.length < 8 && deck.length) hand.push(deck.shift()!);
    }
    if (got < targets[blind] && !(globalThis as { FULL?: boolean }).FULL) return { cleared: blind, total };
    total += got;
  }
  return { cleared: targets.length, total, actions: ai };
}

// Greedy bot used off chain to produce a tape: plays the best 5-card subset it finds.
export function playBot(seed: number): Tape {
  const actions: Action[] = [];
  const next = rng(seed);
  const targets = (globalThis as { FULL?: boolean }).FULL ? [1e9, 1e9, 1e9, 1e9, 1e9, 1e9, 1e9, 1e9, 1e9] : [300, 450, 600, 800, 1200, 1600, 2000, 3000, 4000];
  for (let blind = 0; blind < targets.length; blind++) {
    const deck: Card[] = [];
    for (let s = 0; s < 4; s++) for (let r = 2; r <= 14; r++) deck.push({ rank: r, suit: s, bonus: (next() % 5) });
    for (let i = deck.length - 1; i > 0; i--) { const j = next() % (i + 1); const t = deck[i]; deck[i] = deck[j]; deck[j] = t; }
    const hand = deck.splice(0, 8);
    let hands = 4, discards = 3, got = 0;
    while (hands > 0 && got < targets[blind]) {
      let best: number[] = [0], bestScore = -1;
      for (let m = 1; m < 256; m++) {
        const idx: number[] = [];
        for (let b = 0; b < 8; b++) if (m & (1 << b)) idx.push(b);
        if (idx.length > 5) continue;
        const s = score(idx.map((i) => hand[i]), hands - 1, discards);
        if (s > bestScore) { bestScore = s; best = idx; }
      }
      const discard = discards > 0 && bestScore < (targets[blind] - got) / hands / 2;
      const idx = discard ? [...hand.keys()].filter((i) => !best.includes(i)).slice(0, 5) : best;
      const kind = discard && idx.length ? "discard" : "play";
      const use = kind === "play" ? best : idx;
      actions.push({ kind, idx: use });
      const sorted = [...use].sort((x, y) => y - x);
      const chosen = sorted.map((i) => hand[i]);
      if (kind === "discard") discards--; else { hands--; got += score(chosen, hands, discards); }
      for (const i of sorted) hand.splice(i, 1);
      while (hand.length < 8 && deck.length) hand.push(deck.shift()!);
    }
    if (got < targets[blind] && !(globalThis as { FULL?: boolean }).FULL) break;
  }
  return { seed, actions };
}
