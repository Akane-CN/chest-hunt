// Asset definitions for the style sample. Everything is drawn from code with
// the GDD palette, so it can be regenerated, reviewed and changed in git.
import { type Court, drawCourt } from "./courts.ts";
import { type C, Img, sprite, text, textWidth } from "./raster.ts";

/** Deterministic pseudo-random numbers for decoration (not game randomness). */
export function prng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ------------------------------------------------------------------ suits

export const SUIT_COLOR: C[] = ["v", "b", "r", "t"]; // Star, Cog, Candle, Stone

export function suitIcon(suit: number): Img {
  const s = new Img(11, 11);
  const main = SUIT_COLOR[suit];
  if (suit === 0) {
    s.poly([[5.5, 0], [7, 4], [11, 5.5], [7, 7], [5.5, 11], [4, 7], [0, 5.5], [4, 4]], main);
    s.poly([[5.5, 3], [6.6, 5.5], [5.5, 8], [4.4, 5.5]], "h");
  } else if (suit === 1) {
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4;
      const x = 5.5 + Math.cos(a) * 4.6;
      const y = 5.5 + Math.sin(a) * 4.6;
      s.rect(Math.round(x - 1), Math.round(y - 1), 2, 2, main);
    }
    s.ellipse(5.5, 5.5, 3.9, 3.9, main);
    s.ellipse(5.5, 5.5, 1.6, 1.6, "p");
    s.set(4, 3, "p");
  } else if (suit === 2) {
    s.rect(4, 5, 3, 6, main);
    s.set(4, 5, "h");
    s.set(4, 6, "h");
    s.poly([[5.5, 0], [7.2, 3], [6.5, 4.6], [4.5, 4.6], [3.8, 3]], "o");
    s.rect(5, 2, 1, 2, "p");
  } else {
    s.ellipse(5.5, 4.5, 3.5, 3.5, main);
    s.rect(2, 4, 7, 7, main);
    s.rect(5, 3, 1, 6, "h");
    s.rect(3, 5, 5, 1, "h");
  }
  const out = new Img(13, 13);
  out.blit(s, 1, 1);
  out.outline("k");
  return out;
}

export function flameIcon(): Img {
  return sprite([
    "....k....",
    "...kok...",
    "..kook...",
    "..koook..",
    ".koopok..",
    ".kopppok.",
    "kooppppok",
    "kopphppok",
    "koophpook",
    ".koooook.",
    "..kkkkk..",
  ]);
}

export function debtIcon(): Img {
  return sprite([
    "kkkkkkkk.",
    "krrrrrrrk",
    "krhhhhhrk",
    "krrrrrrrk",
    "krhhhrrrk",
    "krrrrrrrk",
    "krhhhhhrk",
    "krrrrrrrk",
    "kbrrrrrrk",
    ".kkkkkkkk",
  ]);
}

// ------------------------------------------------------------------ cards

export const CARD_W = 96;
export const CARD_H = 144;
const RANK_LABEL: Record<number, string> = { 11: "P", 12: "B", 13: "K", 14: "A" };

function paper(img: Img, x: number, y: number, w: number, h: number) {
  img.rect(x, y, w, h, "h");
  img.dither(x, y, w, h, null, "p", 3);
}

function cardFrame(img: Img, accent: C) {
  img.frame(0, 0, CARD_W, CARD_H, "k");
  img.frame(3, 3, CARD_W - 6, CARD_H - 6, "w");
  for (const [x, y] of [[3, 3], [CARD_W - 4, 3], [3, CARD_H - 4], [CARD_W - 4, CARD_H - 4]]) {
    img.set(x, y, accent);
    img.set(x + (x < 10 ? 1 : -1), y, accent);
    img.set(x, y + (y < 10 ? 1 : -1), accent);
  }
  // rounded corners
  for (const [x, y] of [[0, 0], [CARD_W - 1, 0], [0, CARD_H - 1], [CARD_W - 1, CARD_H - 1]]) img.set(x, y, null);
}

const PIPS: Record<number, [number, number][]> = {
  2: [[1, 0], [1, 6]],
  3: [[1, 0], [1, 3], [1, 6]],
  4: [[0, 0], [2, 0], [0, 6], [2, 6]],
  5: [[0, 0], [2, 0], [1, 3], [0, 6], [2, 6]],
  6: [[0, 0], [2, 0], [0, 3], [2, 3], [0, 6], [2, 6]],
  7: [[0, 0], [2, 0], [1, 1.5], [0, 3], [2, 3], [0, 6], [2, 6]],
  8: [[0, 0], [2, 0], [1, 1.5], [0, 3], [2, 3], [1, 4.5], [0, 6], [2, 6]],
  9: [[0, 0], [2, 0], [0, 2], [2, 2], [1, 3], [0, 4], [2, 4], [0, 6], [2, 6]],
  10: [[0, 0], [2, 0], [1, 1], [0, 2], [2, 2], [0, 4], [2, 4], [1, 5], [0, 6], [2, 6]],
};

export function playingCard(suit: number, rank: number, seal?: C): Img {
  const img = new Img(CARD_W, CARD_H);
  paper(img, 1, 1, CARD_W - 2, CARD_H - 2);
  cardFrame(img, SUIT_COLOR[suit]);
  const icon = suitIcon(suit);
  const label = RANK_LABEL[rank] ?? String(rank);
  const corner = new Img(CARD_W, CARD_H);
  text(corner, label, 8, 8, SUIT_COLOR[suit], 2);
  corner.blit(icon, label.length > 1 ? 8 : 7, 25);
  img.blit(corner, 0, 0);
  img.blit(corner, 0, 0, { flip180: true });
  if (rank <= 10) {
    for (const [c, r] of PIPS[rank]) img.blit(icon, 24 + c * 18, 26 + Math.round(r * 13.7));
  } else if (rank <= 13) {
    // Page, Bishop, King: an arched portrait in the suit's accent colour.
    drawCourt(img, rank as Court, SUIT_COLOR[suit], 23, 12);
  } else {
    // Origin: one large emblem with a dithered glow.
    for (let k = 0; k < 4; k++) img.dither(48 - 24 + k * 3, 72 - 24 + k * 3, 48 - k * 6, 48 - k * 6, null, k < 2 ? "p" : "o", 4 + k * 3, (x, y) => Math.hypot(x + 0.5 - 48, y + 0.5 - 72) < 24 - k * 3);
    img.blit(icon, 48 - 19, 72 - 19, { scale: 3 });
  }
  if (seal) {
    img.ellipse(81, 15, 6, 6, seal);
    img.ring(81, 15, 5.5, 6.6, "k");
    img.set(79, 13, "h");
  }
  return img;
}

export function cardBack(): Img {
  const img = new Img(CARD_W, CARD_H);
  img.rect(1, 1, CARD_W - 2, CARD_H - 2, "g");
  img.dither(1, 1, CARD_W - 2, CARD_H - 2, null, "k", 6);
  cardFrame(img, "b");
  img.frame(8, 8, CARD_W - 16, CARD_H - 16, "b");
  // red covenant diamond, the GDD's visual mark
  img.poly([[48, 46], [68, 72], [48, 98], [28, 72]], "r");
  img.poly([[48, 54], [62, 72], [48, 90], [34, 72]], "k");
  img.poly([[48, 62], [56, 72], [48, 82], [40, 72]], "o");
  return img;
}

// ----------------------------------------------------- ledger card + art

export function starChartArt(): Img {
  const img = new Img(64, 64);
  img.rect(0, 0, 64, 64, "g");
  img.dither(0, 0, 64, 64, null, "k", 7);
  const r = prng(7);
  const edge: [number, number][] = [];
  for (let k = 0; k < 28; k++) {
    const a = (k / 28) * Math.PI * 2;
    const rad = 22 + r() * 7;
    edge.push([32 + Math.cos(a) * rad * 1.05, 33 + Math.sin(a) * rad * 0.92]);
  }
  const sheet = new Img(64, 64);
  sheet.poly(edge, "p");
  sheet.dither(0, 0, 64, 64, null, "h", 3, (x, y) => sheet.get(x, y) === "p" && y < 34);
  const burnt = sheet.clone();
  burnt.outline("w");
  burnt.outline("k");
  img.blit(burnt, 0, 0);
  // brass astrolabe arc
  img.ring(40, 40, 17, 18.5, "b", 0.15, 2.2);
  img.ring(40, 40, 13, 13.8, "w", 0.2, 2.1);
  for (let k = 0; k < 7; k++) {
    const a = 0.25 + k * 0.3;
    img.set(40 + Math.cos(a) * 16, 40 + Math.sin(a) * 16, "w");
  }
  // constellation
  const stars: [number, number][] = [[17, 22], [26, 16], [35, 21], [44, 15], [47, 27], [33, 33], [22, 38]];
  const links = [[0, 1], [1, 2], [2, 3], [3, 4], [2, 5], [5, 6]];
  for (const [a, b] of links) img.line(stars[a][0], stars[a][1], stars[b][0], stars[b][1], "m");
  for (const [x, y] of stars) {
    img.set(x, y, "h");
    img.set(x - 1, y, "v");
    img.set(x + 1, y, "v");
    img.set(x, y - 1, "v");
    img.set(x, y + 1, "v");
  }
  img.set(44, 15, "o");
  // burn hole with embers
  img.ellipse(48, 47, 3, 2.5, "k");
  img.set(46, 45, "o");
  img.set(50, 49, "o");
  img.set(51, 46, "r");
  img.frame(0, 0, 64, 64, "k");
  return img;
}

export const RARITY_COLOR: Record<string, C> = { common: "s", rare: "m", legendary: "b" };

/**
 * A Ledger card (or Borrowed page) face. `name` may hold two lines separated by
 * "\n" (the plate grows); `effect` holds up to two lines of at most 14
 * characters. `suit` is a suit index or any 13x13 covenant mark.
 */
export function ledgerCard(art: Img, name: string, effect: string, rarity: keyof typeof RARITY_COLOR, suit: number | Img): Img {
  const img = new Img(CARD_W, CARD_H);
  const rc = RARITY_COLOR[rarity];
  img.rect(1, 1, CARD_W - 2, CARD_H - 2, "w");
  img.dither(1, 1, CARD_W - 2, CARD_H - 2, null, "k", 5);
  img.frame(0, 0, CARD_W, CARD_H, "k");
  img.frame(2, 2, CARD_W - 4, CARD_H - 4, rc);
  img.frame(4, 4, CARD_W - 8, CARD_H - 8, "k");
  img.frame(15, 13, 66, 66, rc);
  img.blit(art, 16, 14);
  // name plate
  const names = name.split("\n");
  const plateH = 4 + names.length * 9;
  img.rect(8, 84, 80, plateH, "k");
  img.frame(8, 84, 80, plateH, rc);
  names.forEach((line, i) => text(img, line, 48 - Math.floor(textWidth(line) / 2), 87 + i * 9, "p"));
  // effect lines
  const lines = effect.split("\n");
  const top = 84 + plateH + (names.length > 1 ? 4 : 7);
  const step = names.length > 1 ? 9 : 10;
  lines.forEach((line, i) => text(img, line, 48 - Math.floor(textWidth(line) / 2), top + i * step, "h"));
  // covenant icon and rarity gems
  img.blit(typeof suit === "number" ? suitIcon(suit) : suit, 42, 126);
  const gems = rarity === "common" ? 1 : rarity === "rare" ? 2 : 3;
  for (let g = 0; g < gems; g++) {
    img.poly([[12 + g * 7, 131], [15 + g * 7, 128], [18 + g * 7, 131], [15 + g * 7, 134]], rc);
  }
  for (const [x, y] of [[0, 0], [CARD_W - 1, 0], [0, CARD_H - 1], [CARD_W - 1, CARD_H - 1]]) img.set(x, y, null);
  return img;
}

// ------------------------------------------------------------------ warden

export function lighthouseDeacon(): Img {
  const W = 128;
  const img = new Img(W, W);
  // lantern glow, dithered rings
  for (let k = 0; k < 6; k++) {
    const rad = 30 - k * 4;
    img.dither(96 - rad, 22 - rad, rad * 2, rad * 2, null, k < 3 ? "w" : k < 5 ? "o" : "p", 3 + k * 2, (x, y) => Math.hypot(x + 0.5 - 96, y + 0.5 - 22) < rad);
  }
  const body = new Img(W, W);
  // robe with tattered hem
  const hem: [number, number][] = [];
  const r = prng(3);
  for (let x = 96; x >= 30; x -= 4) hem.push([x, 122 - Math.round(r() * 6)]);
  body.poly([[60, 40], [70, 40], [84, 60], [92, 96], [96, 122], ...hem, [30, 122], [34, 96], [44, 60]], "k");
  // mantle and hood
  body.poly([[46, 46], [84, 46], [92, 64], [64, 72], [38, 64]], "k");
  body.ellipse(64, 36, 13, 15, "k");
  // raised arm and lantern pole
  body.poly([[80, 52], [86, 50], [96, 36], [92, 34], [82, 46]], "k");
  const rim = body.clone();
  rim.outline("g");
  img.blit(rim, 0, 0);
  // rim light from the lantern on the right edge
  for (let y = 0; y < W; y++)
    for (let x = W - 1; x > 0; x--) {
      if (body.get(x, y)) {
        if (Math.hypot(x - 96, y - 22) < 70) img.set(x + 1, y, y < 60 ? "o" : "w");
        break;
      }
    }
  img.blit(body, 0, 0);
  // face in shadow, two pale eyes
  img.ellipse(64, 38, 7, 8, "g");
  img.dither(57, 30, 14, 16, null, "k", 8);
  img.rect(60, 37, 2, 1, "t");
  img.rect(67, 37, 2, 1, "t");
  img.set(60, 37, "h");
  img.set(68, 37, "h");
  // brass clasp and chain of office
  img.ellipse(64, 58, 3, 3, "b");
  img.set(63, 57, "p");
  for (let k = 0; k < 6; k++) img.set(52 + k * 4, 64 + (k % 2), "b");
  // pole and lantern
  img.line(96, 30, 96, 60, "w");
  img.line(97, 30, 97, 60, "k");
  img.rect(91, 12, 11, 14, "k");
  img.rect(92, 14, 9, 10, "o");
  img.rect(94, 15, 5, 7, "p");
  img.rect(96, 17, 1, 3, "h");
  img.frame(91, 12, 11, 14, "b");
  img.poly([[90, 12], [96.5, 6], [103, 12]], "b");
  img.set(96, 4, "b");
  img.set(96, 5, "b");
  return img;
}

// ---------------------------------------------------------- background

export function soot_city(w: number, h: number): Img {
  const img = new Img(w, h);
  // sky: lightless black to soot near the horizon
  for (let y = 0; y < h; y++) {
    const level = Math.max(0, Math.min(16, Math.round((y - 30) / 11)));
    img.dither(0, y, w, 1, "k", "g", level);
  }
  // the sun that lost its warmth: a dark disc with a silver rim
  img.ellipse(96, 72, 28, 28, "k");
  img.ring(96, 72, 27, 28.5, "s");
  img.dither(70, 46, 54, 54, null, "g", 3, (x, y) => Math.hypot(x + 0.5 - 96, y + 0.5 - 72) < 26);
  img.ring(96, 72, 31, 33, "g");
  const r = prng(11);
  // far skyline, tinted by distance
  const far = new Img(w, h);
  for (let x = 0; x < w; ) {
    const bw = 18 + Math.floor(r() * 30);
    const top = 150 + Math.floor(r() * 50);
    far.rect(x, top, bw, h - top, "g");
    if (r() < 0.45) far.poly([[x - 1, top], [x + bw / 2, top - 10 - r() * 14], [x + bw + 1, top]], "g");
    if (r() < 0.25) far.poly([[x + bw / 2 - 2, top], [x + bw / 2, top - 40 - r() * 30], [x + bw / 2 + 2, top]], "g");
    if (r() < 0.5) far.rect(x + 3 + Math.floor(r() * (bw - 6)), top - 12, 3, 12, "g");
    x += bw;
  }
  far.dither(0, 0, w, h, null, "m", 3, (x, y) => far.get(x, y) === "g");
  img.blit(far, 0, 0);
  // near skyline, black, with lit windows
  for (let x = -10; x < w; ) {
    const bw = 30 + Math.floor(r() * 44);
    const top = 196 + Math.floor(r() * 34);
    img.rect(x, top, bw, h - top, "k");
    if (r() < 0.6) img.poly([[x - 2, top], [x + bw / 2, top - 14 - r() * 10], [x + bw + 2, top]], "k");
    if (r() < 0.5) img.rect(x + 4 + Math.floor(r() * (bw - 10)), top - 16, 4, 16, "k");
    for (let k = 0; k < 4; k++) if (r() < 0.5) img.rect(x + 4 + Math.floor(r() * (bw - 8)), top + 6 + Math.floor(r() * 20), 2, 3, r() < 0.8 ? "o" : "p");
    x += bw;
  }
  // fog band over the streets
  img.dither(0, 214, w, 30, null, "g", 4);
  img.dither(0, 226, w, 16, null, "g", 7);
  // gas lamps
  for (const lx of [44, 248, 612]) {
    for (let k = 0; k < 3; k++) {
      const rad = 14 - k * 4;
      img.dither(lx - rad, 214 - rad, rad * 2, rad * 2, null, k === 2 ? "p" : "o", 3 + k * 3, (x, y) => Math.hypot(x + 0.5 - lx, y + 0.5 - 214) < rad);
    }
    img.rect(lx, 216, 1, 40, "k");
    img.rect(lx - 2, 210, 5, 6, "k");
    img.rect(lx - 1, 211, 3, 4, "o");
  }
  // the table
  const top = 252;
  img.rect(0, top, w, h - top, "w");
  for (let y = top + 3; y < h; y += 5) img.dither(0, y, w, 1 + (y % 3 === 0 ? 1 : 0), null, "k", 4 + (y % 7));
  img.rect(0, top, w, 1, "b");
  img.rect(0, top + 1, w, 1, "k");
  return img;
}

// ------------------------------------------------------------------ ui

export function panel(w: number, h: number): Img {
  const img = new Img(w, h);
  img.rect(1, 1, w - 2, h - 2, "g");
  img.dither(1, 1, w - 2, h - 2, null, "k", 3);
  img.frame(0, 0, w, h, "k");
  img.frame(1, 1, w - 2, h - 2, "b");
  img.frame(2, 2, w - 4, h - 4, "w");
  for (const [x, y] of [[4, 4], [w - 5, 4], [4, h - 5], [w - 5, h - 5]]) {
    img.set(x, y, "b");
    img.set(x + 1, y + 1, "k");
  }
  return img;
}

export function button(label: string, fill: C, w = 84): Img {
  const img = new Img(w, 20);
  img.rect(1, 1, w - 2, 18, fill);
  img.rect(1, 15, w - 2, 4, "k");
  img.dither(1, 13, w - 2, 2, null, "k", 8);
  img.frame(0, 0, w, 20, "k");
  img.rect(2, 2, w - 4, 1, "h");
  text(img, label, Math.floor(w / 2 - textWidth(label) / 2), 5, "h", 1, "k");
  return img;
}

export function slotFrame(): Img {
  const img = new Img(70, 70);
  img.frame(0, 0, 70, 70, "k");
  img.frame(1, 1, 68, 68, "b");
  img.dither(2, 2, 66, 66, null, "k", 10);
  return img;
}
