// 64x64 art for the Ledger cards L2-L6 (L1 is starChartArt in assets.ts),
// plus the covenant marks of the two covenants that have no playing-card suit.
import { prng } from "./assets.ts";
import { type C, Img, glow, sprite } from "./raster.ts";

/** Night backdrop shared by all Ledger art. */
function base(): Img {
  const img = new Img(64, 64);
  img.rect(0, 0, 64, 64, "g");
  img.dither(0, 0, 64, 64, null, "k", 7);
  return img;
}

function finish(img: Img) {
  img.frame(0, 0, 64, 64, "k");
  return img;
}

function dust(img: Img, seed: number, n: number, colors: C[] = ["o", "o", "r", "p"]) {
  const r = prng(seed);
  for (let k = 0; k < n; k++) {
    const x = 3 + Math.floor(r() * 58);
    const y = 3 + Math.floor(r() * 58);
    if (img.get(x, y) === "g" || img.get(x, y) === "k") img.set(x, y, colors[Math.floor(r() * colors.length)]);
  }
}

function gear(cx: number, cy: number, rad: number, teeth: number, body: C, dark: C, light: C, phase = 0): Img {
  const s = Math.ceil(rad + 4) * 2 + 2;
  const g = new Img(s, s);
  const o = s / 2;
  for (let k = 0; k < teeth; k++) {
    const a = phase + (k / teeth) * Math.PI * 2;
    const w = (Math.PI / teeth) * 0.55;
    const r0 = rad - 1;
    const r1 = rad + 3;
    g.poly(
      [
        [o + Math.cos(a - w) * r0, o + Math.sin(a - w) * r0],
        [o + Math.cos(a - w * 0.7) * r1, o + Math.sin(a - w * 0.7) * r1],
        [o + Math.cos(a + w * 0.7) * r1, o + Math.sin(a + w * 0.7) * r1],
        [o + Math.cos(a + w) * r0, o + Math.sin(a + w) * r0],
      ],
      body,
    );
  }
  g.ellipse(o, o, rad, rad, body);
  // shading: dark lower right, light upper left
  g.dither(0, 0, s, s, null, dark, 8, (x, y) => g.get(x, y) === body && x + y > s + rad * 0.4);
  g.dither(0, 0, s, s, null, light, 6, (x, y) => g.get(x, y) === body && x + y < s - rad * 0.9);
  g.ring(o, o, rad * 0.62, rad * 0.72, dark);
  // spokes and holes
  if (rad > 10) {
    for (let k = 0; k < 5; k++) {
      const a = phase + 0.3 + (k / 5) * Math.PI * 2;
      g.ellipse(o + Math.cos(a) * rad * 0.42, o + Math.sin(a) * rad * 0.42, rad * 0.15, rad * 0.15, "k");
    }
  }
  g.ellipse(o, o, rad * 0.25, rad * 0.25, dark);
  g.ellipse(o, o, rad * 0.12 + 0.6, rad * 0.12 + 0.6, "k");
  g.outline("k");
  const out = new Img(64, 64);
  out.blit(g, Math.round(cx - o), Math.round(cy - o));
  return out;
}

// --------------------------------------------------------------- L2 gear

export function brassGearArt(): Img {
  const img = base();
  glow(img, 30, 34, 30, ["w", "w", "b"], 4, 2);
  img.blit(gear(50, 14, 9, 8, "w", "k", "b", 0.2), 0, 0);
  img.blit(gear(29, 36, 19, 12, "b", "w", "p", 0), 0, 0);
  // a rivet glint and soot streaks
  img.set(22, 24, "h");
  img.set(23, 24, "h");
  img.set(22, 25, "h");
  for (const [x, y] of [[36, 44], [38, 46], [40, 45]]) img.set(x, y, "k");
  // steam escaping at the bottom right
  img.dither(44, 40, 18, 20, null, "s", 3, (x, y) => Math.hypot(x - 54, y - 52) < 8 && !"bwpk".includes(img.get(x, y) ?? "-"));
  dust(img, 21, 10);
  return finish(img);
}

// ------------------------------------------------------------- L3 candle

export function vigilCandleArt(): Img {
  const img = base();
  glow(img, 32, 17, 26, ["w", "w", "w", "r", "o"], 6, 2);
  // iron dish with a ring handle
  img.ellipse(32, 56, 17, 4, "k");
  img.ellipse(32, 55, 16, 3.2, "g");
  img.rect(17, 55, 31, 1, "s");
  img.ring(50, 54, 3, 4.5, "g");
  img.ellipse(32, 53, 9, 2.4, "k");
  // candle body
  const c = new Img(64, 64);
  c.rect(25, 26, 14, 28, "r");
  c.dither(25, 26, 5, 28, null, "w", 8);
  c.rect(36, 26, 2, 28, "o");
  c.dither(36, 26, 2, 28, null, "r", 6);
  // melted top and wax tears running down
  c.ellipse(32, 26, 7, 2, "o");
  c.ellipse(32, 26, 4.5, 1.2, "r");
  for (const [x, len] of [[26, 9], [30, 5], [35, 13], [38, 7]]) {
    c.rect(x, 26, 2, len, "r");
    c.set(x, 26 + len, "r");
    c.set(x + 1, 26 + len - 1, "o");
  }
  c.rect(30, 50, 6, 4, "r");
  c.outline("k");
  img.blit(c, 0, 0);
  // wick and flame
  img.rect(32, 21, 1, 4, "k");
  const flame = sprite([
    "....o....",
    "...ooo...",
    "...opo...",
    "..oppo...",
    "..opppo..",
    ".ophhpo..",
    ".ophhhpo.",
    ".ophhhpo.",
    "..ophpo..",
    "...ooo...",
  ]);
  img.blit(flame, 28, 10);
  // a drop of wax falling like a tear
  img.rect(20, 40, 1, 2, "r");
  img.set(20, 42, "o");
  dust(img, 33, 8, ["o", "p"]);
  return finish(img);
}

// --------------------------------------------------- L4 ledger of the dead

export function deadLedgerArt(): Img {
  const img = base();
  glow(img, 32, 30, 26, ["g", "m", "t"], 3, 2);
  const book = new Img(64, 64);
  // cover
  book.poly([[4, 44], [32, 50], [60, 44], [60, 49], [32, 56], [4, 49]], "w");
  // pages, gently curved
  book.poly([[6, 30], [18, 27], [31, 31], [31, 51], [18, 47], [6, 46]], "p");
  book.poly([[33, 31], [46, 27], [58, 30], [58, 46], [46, 47], [33, 51]], "h");
  book.dither(6, 27, 26, 25, null, "h", 3, (x, y) => book.get(x, y) === "p");
  book.dither(33, 27, 26, 25, null, "p", 4, (x, y) => book.get(x, y) === "h");
  book.line(32, 31, 32, 52, "w");
  book.outline("k");
  img.blit(book, 0, 0);
  // ruled names, some struck through in red
  for (let k = 0; k < 5; k++) {
    const y = 33 + k * 3;
    img.line(9, y - 1 + Math.floor(k / 3), 27, y + 1 + Math.floor(k / 3), "w");
    if (k % 2 === 0) img.line(10, y - 1 + Math.floor(k / 3), 24, y + Math.floor(k / 3), "r");
    img.line(36, y + 1, 54, y - 1, k === 4 ? "r" : "w");
  }
  // the dead rising from the pages
  const wisp = new Img(64, 64);
  for (let y = 4; y < 34; y++) {
    const t = (34 - y) / 30;
    const x = 33 + Math.sin(y / 4) * 4 * t;
    const half = 2 + t * 6;
    wisp.dither(Math.floor(x - half), y, Math.ceil(half * 2), 1, null, "t", Math.round(12 - t * 7));
  }
  wisp.ellipse(33, 13, 6.5, 8, "t");
  wisp.dither(26, 4, 15, 18, null, "s", 5, (x, y) => wisp.get(x, y) === "t" && y < 14);
  img.blit(wisp, 0, 0);
  // hollow eyes and a long, open mouth
  img.poly([[29, 11], [32, 12], [32, 14], [29, 14]], "k");
  img.poly([[34, 12], [37, 11], [37, 14], [34, 14]], "k");
  img.ellipse(33, 18.5, 1.6, 2.6, "k");
  dust(img, 44, 6, ["t", "s"]);
  return finish(img);
}

// --------------------------------------------------- L5 mirrored contract

function contract(flip: boolean, ink: C, paper: C, shade: C): Img {
  const c = new Img(22, 28);
  c.poly([[1, 1], [20, 1], [20, 24], [17, 27], [1, 27]], paper);
  c.dither(1, 1, 20, 27, null, shade, 3, (x, y) => c.get(x, y) === paper);
  for (let k = 0; k < 5; k++) c.rect(4, 5 + k * 3, k === 4 ? 8 : 14, 1, ink);
  c.rect(4, 22, 9, 1, ink);
  c.ellipse(15.5, 21.5, 3, 3, "r");
  c.set(14, 20, "o");
  c.outline("k");
  if (!flip) return c;
  const f = new Img(22, 28);
  for (let y = 0; y < 28; y++) for (let x = 0; x < 22; x++) f.set(21 - x, y, c.get(x, y));
  return f;
}

export function mirroredContractArt(): Img {
  const img = base();
  // oval mirror on a stand
  const m = new Img(64, 64);
  m.ellipse(38, 28, 19, 24, "s");
  m.ellipse(38, 28, 16, 21, "m");
  m.dither(20, 4, 36, 48, null, "v", 5, (x, y) => Math.hypot((x + 0.5 - 38) / 16, (y + 0.5 - 28) / 21) < 1);
  m.dither(20, 4, 36, 48, null, "k", 4, (x, y) => Math.hypot((x + 0.5 - 38) / 16, (y + 0.5 - 28) / 21) < 1 && x > 42);
  m.ring(38, 28, 18, 19.5, "h", Math.PI * 1.05, Math.PI * 1.6);
  m.outline("k");
  img.blit(m, 0, 0);
  // frame ornaments
  for (const [x, y] of [[38, 3], [38, 52], [19, 28], [57, 28]]) {
    img.rect(x - 1, y - 1, 3, 3, "b");
    img.set(x, y, "p");
  }
  // the reflection: a ghostly reversed contract inside the glass
  const ghost = contract(true, "v", "s", "m");
  img.blit(ghost, 30, 14);
  img.dither(30, 14, 22, 28, null, "m", 6, (x, y) => img.get(x, y) === "s");
  // the real contract in front, lower left
  img.blit(contract(false, "w", "p", "h"), 6, 30);
  // a glint across the glass
  img.line(46, 10, 52, 16, "h");
  img.line(47, 10, 52, 15, "s");
  dust(img, 55, 6, ["v", "s"]);
  return finish(img);
}

// --------------------------------------------------- L6 the nameless leaf

export function namelessLeafArt(): Img {
  const img = base();
  img.dither(0, 0, 64, 64, null, "k", 12);
  // radiating rays of brass light
  for (let k = 0; k < 16; k++) {
    const a = (k / 16) * Math.PI * 2 + 0.1;
    const len = k % 2 ? 22 : 29;
    for (let d = 14; d < len; d++) if (d % 2 === 0 || k % 2 === 0) img.set(32 + Math.cos(a) * d, 32 + Math.sin(a) * d, d < 20 ? "b" : "w");
  }
  glow(img, 32, 32, 24, ["w", "w", "b", "b", "p"], 5, 3);
  // the leaf, slightly tilted, edges charred
  const leaf = new Img(64, 64);
  leaf.poly([[20, 15], [42, 12], [46, 49], [24, 52]], "h");
  leaf.dither(18, 10, 30, 44, null, "p", 4, (x, y) => leaf.get(x, y) === "h" && y > 34);
  // the name line, left empty, and a void where the name should be
  leaf.line(24, 40, 41, 38, "w");
  leaf.ellipse(32.5, 26, 6, 6, "k");
  leaf.ellipse(32.5, 26, 3.5, 3.5, "g");
  leaf.ellipse(32.5, 26, 1.6, 1.6, "k");
  // charred edges with embers
  const edge = leaf.clone();
  edge.outline("w");
  edge.outline("k");
  img.blit(edge, 0, 0);
  for (const [x, y] of [[19, 15], [43, 13], [46, 45], [25, 52], [21, 30], [44, 30]]) img.set(x, y, "o");
  img.set(20, 16, "r");
  img.set(45, 47, "r");
  dust(img, 66, 10, ["b", "p", "o"]);
  return finish(img);
}

// ------------------------------------------------------- covenant marks

/** Mirror covenant: a silver hand mirror. 13x13 with outline. */
export function mirrorMark(): Img {
  const s = sprite([
    "...........",
    "....sss....",
    "...shhvs...",
    "..shvvvms..",
    "..svvvmms..",
    "..svvmmms..",
    "...smmms...",
    "....sss....",
    ".....b.....",
    ".....b.....",
    ".....b.....",
  ]);
  const out = new Img(13, 13);
  out.blit(s, 1, 1);
  out.outline("k");
  return out;
}

/** Nameless covenant: a blank page with a void at its heart. */
export function namelessMark(): Img {
  const s = sprite([
    "...........",
    "..hhhhhh...",
    "..hhhhhhh..",
    "..hhkkkhh..",
    "..hkgggkh..",
    "..hkgkgkh..",
    "..hkgggkh..",
    "..hhkkkhh..",
    "..hpppppp..",
    "..pppppp...",
    "...........",
  ]);
  const out = new Img(13, 13);
  out.blit(s, 1, 1);
  out.outline("k");
  return out;
}
