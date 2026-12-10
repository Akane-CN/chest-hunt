// Small icons: HUD icons at 13x13 and 16x16, seal marks, and the 32x32 icons
// of the Borrowed pages (B1-B8) and Arcana (A1-A6).
import { CARD_H, CARD_W, prng } from "./assets.ts";
import { type C, Img, glow, sprite } from "./raster.ts";

/** Draws into an interior of (size-2)^2 and adds the 1px black outline. */
function outlined(size: number, draw: (img: Img, n: number) => void): Img {
  const n = size - 2;
  const inner = new Img(n, n);
  draw(inner, n);
  const out = new Img(size, size);
  out.blit(inner, 1, 1);
  out.outline("k");
  return out;
}

// ------------------------------------------------------------ HUD icons

const FLAME_11 = [
  ".....o.....",
  "....oo.....",
  "....ooo....",
  "...ooop....",
  "...oopo..o.",
  "..oopppo...",
  "..oppppo...",
  ".oopphppo..",
  ".ophhhhpo..",
  ".rpphhppr..",
  "..rrooorr..",
];

const FLAME_14 = [
  "......o.......",
  "......oo......",
  ".....ooo......",
  ".....oopo.....",
  "....ooppo...o.",
  "....opppoo....",
  "...oopppppo...",
  "...oppphppo...",
  "..oopphhhppo..",
  "..opphhhhhpo..",
  "..opphhhhppo..",
  "..ropphhppor..",
  "...rrooooorr..",
  "....rrrrrr....",
];

export function embersIcon(size: 13 | 16): Img {
  return outlined(size, (img) => img.blit(sprite(size === 13 ? FLAME_11 : FLAME_14), 0, 0));
}

export function debtIcon2(size: 13 | 16): Img {
  return outlined(size, (img, n) => {
    // a red ledger with a brass spine and bone page edges
    img.rect(1, 0, n - 2, n - 1, "r");
    img.rect(0, 0, 2, n - 1, "b");
    img.rect(2, n - 2, n - 3, 1, "w");
    img.rect(2, n - 1, n - 2, 1, "h");
    img.rect(n - 2, 1, 1, n - 2, "h");
    const rows = size === 13 ? [2, 4, 6] : [2, 4, 6, 8];
    rows.forEach((y, i) => img.rect(3, y, i % 2 ? 4 : n - 7, 1, "h"));
    img.rect(n - 4, n - 5, 2, 2, "b");
  });
}

function cardShape(img: Img, x: number, y: number, w: number, h: number, fill: C) {
  img.rect(x, y, w, h, fill);
  img.frame(x, y, w, h, "k");
}

export function handsIcon(size: 13 | 16): Img {
  return outlined(size, (img, n) => {
    const w = size === 13 ? 6 : 8;
    const h = size === 13 ? 8 : 10;
    const step = size === 13 ? 2 : 3;
    for (let k = 0; k < 3; k++) cardShape(img, k * step, n - h - (2 - k) * (size === 13 ? 1 : 1) - (k === 1 ? 1 : 0) - 1 + (k === 2 ? 1 : 0), w, h, k === 2 ? "h" : "p");
    // a red pip on the front card
    const fx = 2 * step + Math.floor(w / 2) - 1;
    const fy = n - h + Math.floor(h / 2) - 1;
    img.rect(fx, fy - 1, 2, 3, "r");
    img.rect(fx - 1, fy, 4, 1, "r");
  });
}

export function discardsIcon(size: 13 | 16): Img {
  return outlined(size, (img, n) => {
    const w = size === 13 ? 7 : 9;
    const h = size === 13 ? 10 : 12;
    cardShape(img, 1, 0, w, h, "h");
    img.dither(2, 1, w - 2, h - 2, null, "p", 4);
    // the lower right corner burning away
    const c = size === 13 ? 4 : 5;
    for (let j = 0; j < c; j++) for (let i = 0; i < c - j; i++) img.set(w - i, h - 1 - (c - 1 - j) + 0, null);
    img.line(w + 1 - c, h - 1, w, h - c, "w");
    img.line(w + 1 - c, h - 2, w - 1, h - c, "k");
    // flame licking up from the burnt edge
    const fx = n - 4;
    const fy = n - 4;
    img.blit(sprite(["..o.", ".oo.", "oppo", "ohpo"]), fx, fy);
    img.set(fx - 1, fy + 3, "r");
  });
}

export function dueIcon(size: 13 | 16): Img {
  return outlined(size, (img, n) => {
    // a collector's bill on a nail, with a red seal
    const x0 = 1;
    const y0 = 2;
    const w = n - 2;
    const h = n - 2;
    img.rect(x0, y0, w, h, "p");
    img.dither(x0, y0, w, h, null, "h", 5);
    img.rect(Math.floor(n / 2) - 1, 0, 2, 3, "s");
    img.set(Math.floor(n / 2) - 1, 0, "k");
    const lines = size === 13 ? [5, 7] : [5, 7, 9];
    lines.forEach((y, i) => img.rect(x0 + 2, y, i === lines.length - 1 ? 3 : w - 4, 1, "w"));
    const sx = x0 + w - (size === 13 ? 4 : 5);
    const sy = y0 + h - (size === 13 ? 4 : 5);
    img.ellipse(sx + 1.5, sy + 1.5, size === 13 ? 2 : 2.6, size === 13 ? 2 : 2.6, "r");
    img.set(sx + 1, sy + 1, "o");
  });
}

export function settlementIcon(size: 13 | 16): Img {
  return outlined(size, (img, n) => {
    // brass balance scales
    const cx = Math.floor(n / 2);
    img.rect(cx, 1, 1, n - 3, "b");
    img.rect(cx - 2, n - 2, 5, 2, "b");
    img.rect(cx - 1, n - 2, 3, 1, "p");
    img.rect(0, 2, n, 1, "b");
    img.set(cx, 0, "p");
    const pan = (x: number) => {
      img.line(x - 1, 3, x - 2, 6, "w");
      img.line(x + 1, 3, x + 2, 6, "w");
      img.rect(x - 3, 7, 7, 1, "b");
      img.rect(x - 2, 8, 5, 1, "w");
    };
    pan(2);
    pan(n - 3);
    // the heavier pan holds an ember
    img.set(n - 3, 6, "o");
  });
}

// ---------------------------------------------------------------- seals

export type SealName = "ember" | "copper" | "glass" | "wax";
export const SEALS: SealName[] = ["ember", "copper", "glass", "wax"];

/** A round seal medallion, drawn at any size >= 11. */
export function sealIcon(seal: SealName, size: number): Img {
  return outlined(size, (img, n) => {
    const c = n / 2;
    const R = n / 2;
    if (seal === "ember") {
      img.ellipse(c, c, R, R, "r");
      img.ellipse(c, c, R - 1.2, R - 1.2, "o");
      img.dither(0, 0, n, n, null, "r", 5, (x, y) => img.get(x, y) === "o" && x + y > n + 1);
      img.blit(sprite(n >= 14 ? ["..h..", ".hph.", ".hpph", "hppph", ".hhh."] : ["..h.", ".hp.", "hpph", ".hh."]), Math.round(c - (n >= 14 ? 2.5 : 2)), Math.round(c - (n >= 14 ? 2.5 : 2)));
    } else if (seal === "copper") {
      // stamped coin with a toothed rim
      for (let k = 0; k < 10; k++) {
        const a = (k / 10) * Math.PI * 2;
        img.set(c - 0.5 + Math.cos(a) * (R - 0.6), c - 0.5 + Math.sin(a) * (R - 0.6), "w");
      }
      img.ellipse(c, c, R - 0.8, R - 0.8, "b");
      img.ring(c, c, R - 2.6, R - 1.6, "w");
      img.dither(0, 0, n, n, null, "w", 6, (x, y) => img.get(x, y) === "b" && x + y > n);
      img.dither(0, 0, n, n, null, "p", 8, (x, y) => img.get(x, y) === "b" && x + y < n - 4);
      img.rect(Math.floor(c) - 1, Math.floor(c) - 1, 2, 2, "k");
      img.set(Math.floor(c) - 1, Math.floor(c) - 1, "p");
    } else if (seal === "glass") {
      // a faceted lens
      const pts: [number, number][] = [];
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2 + Math.PI / 8;
        pts.push([c + Math.cos(a) * R, c + Math.sin(a) * R]);
      }
      img.poly(pts, "s");
      img.poly(pts.map(([x, y]) => [c + (x - c) * 0.55, c + (y - c) * 0.55]), "m");
      img.dither(0, 0, n, n, null, "v", 6, (x, y) => img.get(x, y) === "m");
      img.line(Math.round(c - R * 0.6), Math.round(c - R * 0.2), Math.round(c - R * 0.2), Math.round(c - R * 0.6), "h");
      img.set(Math.round(c + R * 0.3), Math.round(c + R * 0.3), "h");
    } else {
      // a blob of red wax with a pressed ring
      img.ellipse(c, c + 0.4, R, R - 0.4, "r");
      img.set(1, Math.round(c), "r");
      img.set(n - 2, Math.round(c + 2), "r");
      img.ring(c, c, R * 0.42, R * 0.62, "w");
      img.set(Math.round(c - R * 0.5), Math.round(c - R * 0.55), "o");
      img.set(Math.round(c - R * 0.4), Math.round(c - R * 0.65), "o");
      img.rect(Math.floor(c) - 1, Math.floor(c) - 1, 2, 2, "w");
    }
  });
}

/** A full-card (96x144) transparent overlay: the seal at the top right plus a touch along the frame. */
export function sealOverlay(seal: SealName): Img {
  const img = new Img(CARD_W, CARD_H);
  const icon = sealIcon(seal, 17);
  const ox = CARD_W - 25;
  const oy = 6;
  if (seal === "ember") {
    // embers glowing in the corners of the frame
    for (const [x, y] of [[3, 3], [CARD_W - 4, CARD_H - 4]]) {
      glow(img, x + 0.5, y + 0.5, 7, ["r", "o"], 2, 4);
    }
    const r = prng(5);
    for (let k = 0; k < 10; k++) img.set(3 + Math.floor(r() * (CARD_W - 6)), CARD_H - 4, r() < 0.5 ? "o" : "r");
  } else if (seal === "copper") {
    // rivets on the frame
    for (const [x, y] of [[3, 3], [CARD_W - 4, 3], [3, CARD_H - 4], [CARD_W - 4, CARD_H - 4], [3, CARD_H / 2], [CARD_W - 4, CARD_H / 2]]) {
      img.rect(x - 1, y - 1, 3, 3, "b");
      img.set(x - 1, y - 1, "p");
      img.set(x + 1, y + 1, "w");
    }
  } else if (seal === "glass") {
    // glints along the frame
    for (const [x, y, len] of [[5, 3, 6], [CARD_W - 12, CARD_H - 4, 6]] as const) img.rect(x, y, len, 1, "h");
    for (const [x, y] of [[3, 6], [3, 7], [CARD_W - 4, CARD_H - 8], [CARD_W - 4, CARD_H - 9]]) img.set(x, y, "s");
  } else {
    // wax drips under the seal
    img.rect(ox + 6, oy + 15, 2, 4, "r");
    img.set(ox + 6, oy + 19, "r");
    img.rect(ox + 11, oy + 15, 1, 2, "r");
    img.set(ox + 6, oy + 18, "w");
  }
  img.blit(icon, ox, oy);
  return img;
}

// --------------------------------------------------- Borrowed page icons

/** Charred sheet of paper shape used by several pages. */
function sheet(img: Img, pts: [number, number][], fill: C = "p", light: C = "h") {
  img.poly(pts, fill);
  img.dither(0, 0, img.w, img.h, null, light, 5, (x, y) => img.get(x, y) === fill && y < 16);
}

export function pageIcon(id: number): Img {
  const img = new Img(32, 32);
  const L = new Img(32, 32); // body, outlined later
  switch (id) {
    case 1: {
      // B1 Soot-Stained Folio: a folded folio blotched with soot
      sheet(L, [[5, 4], [24, 3], [27, 27], [7, 28]]);
      L.poly([[16, 3.5], [17, 3.5], [18.5, 27.5], [17.5, 27.5]], "w");
      for (let k = 0; k < 4; k++) L.rect(8, 8 + k * 4, 6, 1, "w");
      for (let k = 0; k < 4; k++) L.rect(20, 8 + k * 4, 5, 1, "w");
      L.ellipse(21, 19, 6, 5, "g");
      L.dither(13, 12, 16, 16, null, "k", 8, (x, y) => Math.hypot(x - 21, y - 19) < 4);
      L.ellipse(9, 24, 3, 2, "g");
      L.dither(0, 0, 32, 32, null, "g", 4, (x, y) => !!L.get(x, y) && Math.hypot(x - 21, y - 19) < 8 && L.get(x, y) !== "k");
      break;
    }
    case 2: {
      // B2 Railway Timetable: a ruled timetable with a small locomotive
      sheet(L, [[4, 3], [28, 3], [28, 29], [4, 29]]);
      L.rect(4, 3, 25, 6, "m");
      L.rect(6, 5, 21, 1, "s");
      for (let y = 12; y < 28; y += 3) L.rect(6, y, 21, 1, "w");
      L.rect(14, 10, 1, 18, "w");
      L.rect(21, 10, 1, 18, "w");
      for (let y = 13; y < 28; y += 3) {
        L.rect(16, y - 1, 3, 1, "k");
        L.rect(23, y - 1, 3, 1, "k");
      }
      L.rect(17, 19, 3, 1, "r");
      // locomotive silhouette in the corner
      L.blit(sprite(["...kk..", "kkkkk..", "kkkkkkk", "kkkkkkk", ".k.k.k."]), 6, 17);
      L.set(7, 22, "o");
      break;
    }
    case 3: {
      // B3 Pawn Ticket: a perforated ticket with three brass balls
      sheet(L, [[3, 9], [29, 9], [29, 25], [3, 25]]);
      for (let y = 10; y < 25; y += 2) L.set(10, y, "w");
      L.rect(4, 11, 4, 1, "r");
      L.rect(4, 13, 4, 1, "r");
      L.rect(4, 15, 3, 1, "r");
      for (const [x, y] of [[16, 15], [24, 15], [20, 20]]) {
        L.ellipse(x, y, 3, 3, "b");
        L.set(x - 2, y - 2, "p");
        L.set(x - 1, y - 2, "p");
        L.set(x + 1, y + 1, "w");
      }
      L.rect(12, 22, 4, 1, "w");
      // the notched end
      L.set(29, 17, null);
      L.set(28, 17, null);
      L.set(29, 16, null);
      L.set(29, 18, null);
      break;
    }
    case 4: {
      // B4 Fog City Star Chart: a rolled chart of stars half lost in fog
      L.rect(4, 6, 24, 20, "m");
      L.dither(4, 6, 24, 20, null, "k", 5);
      L.rect(2, 4, 3, 24, "p");
      L.rect(27, 4, 3, 24, "p");
      L.rect(2, 4, 1, 24, "w");
      L.rect(29, 4, 1, 24, "w");
      const stars: [number, number][] = [[9, 10], [15, 13], [20, 9], [23, 15], [12, 18]];
      [[0, 1], [1, 2], [2, 3], [1, 4]].forEach(([a, b]) => L.line(stars[a][0], stars[a][1], stars[b][0], stars[b][1], "v"));
      for (const [x, y] of stars) {
        L.set(x, y, "h");
        L.set(x + 1, y, "s");
      }
      L.dither(5, 18, 22, 8, null, "s", 6);
      L.dither(5, 21, 22, 5, null, "h", 5);
      break;
    }
    case 5: {
      // B5 Candle Tears: a stub of candle weeping red wax
      L.rect(11, 12, 10, 16, "r");
      L.dither(11, 12, 3, 16, null, "w", 8);
      L.rect(19, 12, 1, 16, "o");
      L.ellipse(16, 12, 5, 1.6, "o");
      L.rect(8, 27, 16, 2, "s");
      L.rect(8, 28, 16, 1, "g");
      for (const [x, y, len] of [[12, 13, 4], [17, 13, 7], [20, 13, 3]]) L.rect(x, y, 1, len, "o");
      // falling tears
      for (const [x, y] of [[7, 17], [25, 20], [6, 22]]) {
        L.set(x, y, "r");
        L.set(x, y + 1, "r");
        L.set(x, y - 1, "o");
      }
      L.rect(16, 7, 1, 4, "k");
      L.blit(sprite(["..o..", ".opo.", ".ohp.", "ophpo", ".ooo."]), 14, 2);
      break;
    }
    case 6: {
      // B6 Clockwork Eye: a brass eyepiece with a ticking iris
      for (let k = 0; k < 10; k++) {
        const a = (k / 10) * Math.PI * 2;
        L.rect(Math.round(16 + Math.cos(a) * 12) - 1, Math.round(16 + Math.sin(a) * 12) - 1, 3, 3, "b");
      }
      L.ellipse(16, 16, 12, 12, "b");
      L.dither(4, 4, 24, 24, null, "w", 7, (x, y) => L.get(x, y) === "b" && x + y > 34);
      L.ellipse(16, 16, 8.5, 8.5, "k");
      L.ellipse(16, 16, 7.5, 7.5, "h");
      L.ellipse(16, 16, 4.5, 4.5, "t");
      L.ring(16, 16, 2.6, 4.5, "m", 0, Math.PI);
      L.ellipse(16, 16, 2, 2, "k");
      L.set(14, 14, "h");
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2;
        L.set(16 + Math.cos(a) * 3.5, 16 + Math.sin(a) * 3.5, "k");
      }
      L.set(10, 10, "p");
      L.set(11, 9, "p");
      break;
    }
    case 7: {
      // B7 Graveyard Bell: an iron bell hung from a gallows post
      L.rect(4, 3, 24, 2, "w");
      L.rect(6, 3, 2, 26, "w");
      L.rect(4, 27, 8, 2, "g");
      L.line(8, 7, 12, 3, "w");
      L.rect(19, 5, 1, 3, "s");
      L.poly([[15, 9], [23, 9], [24, 18], [26, 22], [12, 22], [14, 18]], "g");
      L.dither(12, 9, 15, 14, null, "s", 4, (x, y) => L.get(x, y) === "g" && x < 18);
      L.rect(12, 21, 15, 2, "s");
      L.ellipse(19, 25, 1.6, 1.6, "s");
      // sound rings
      for (const x of [26, 28]) L.set(x, 12 + (x - 26), "t");
      L.set(28, 16, "t");
      L.set(29, 17, "t");
      break;
    }
    case 8: {
      // B8 Midnight Deed: a deed under a crescent moon, ribbon and wax
      sheet(L, [[5, 7], [27, 7], [27, 28], [5, 28]]);
      L.rect(4, 6, 24, 2, "w");
      L.rect(4, 27, 24, 2, "w");
      for (let k = 0; k < 4; k++) L.rect(8, 11 + k * 3, k === 3 ? 9 : 16, 1, "m");
      for (let k = 0; k < 2; k++) {
        L.line(15 + k, 22, 10 + k, 30, "r");
        L.line(18 + k, 22, 23 + k, 30, "r");
      }
      L.ellipse(17, 22, 4.5, 4.5, "r");
      L.ring(17, 22, 2, 3.2, "w");
      L.set(15, 20, "o");
      L.ellipse(23, 4, 4, 4, "s");
      break;
    }
  }
  // crescent cut needs a transparent hole: done by hand for B8
  if (id === 8) {
    const r = 3.5;
    for (let y = 0; y < 8; y++) for (let x = 20; x < 30; x++) if (Math.hypot(x + 0.5 - 25, y + 0.5 - 3) < r && L.get(x, y) === "s") L.set(x, y, null);
  }
  L.outline("k");
  img.blit(L, 0, 0);
  return img;
}

// ------------------------------------------------------------ Arcana icons

/** Arcana sit on a round dark medallion with a purple rim. */
function medallion(): Img {
  const img = new Img(32, 32);
  img.ellipse(16, 16, 15.5, 15.5, "k");
  img.ellipse(16, 16, 14.5, 14.5, "v");
  img.ellipse(16, 16, 13.2, 13.2, "g");
  img.dither(0, 0, 32, 32, null, "k", 7, (x, y) => img.get(x, y) === "g");
  img.dither(0, 0, 32, 32, null, "m", 8, (x, y) => img.get(x, y) === "v" && x + y > 34);
  img.dither(0, 0, 32, 32, null, "s", 4, (x, y) => img.get(x, y) === "v" && x + y < 22);
  return img;
}

export function arcanaIcon(id: number): Img {
  const img = medallion();
  const L = new Img(32, 32);
  switch (id) {
    case 1: {
      // A1 Star Chart: an astrolabe ring around a bright star
      L.ring(16, 16, 8, 9.5, "b");
      L.line(6, 20, 26, 12, "b");
      L.poly([[16, 8], [17.5, 14.5], [24, 16], [17.5, 17.5], [16, 24], [14.5, 17.5], [8, 16], [14.5, 14.5]], "h");
      L.poly([[16, 12], [17, 16], [16, 20], [15, 16]], "p");
      L.set(16, 16, "o");
      break;
    }
    case 2: {
      // A2 Turned Mark: two arrows chasing round a blank mark
      L.ring(16, 16, 7, 9, "p", 0.3, 2.8);
      L.ring(16, 16, 7, 9, "p", 3.45, 5.95);
      L.poly([[23, 20], [27, 16], [27, 23]], "p");
      L.poly([[9, 12], [5, 16], [5, 9]], "p");
      L.poly([[16, 12], [19, 16], [16, 20], [13, 16]], "r");
      L.set(15, 15, "o");
      break;
    }
    case 3: {
      // A3 Pyre: a page burning on crossed logs
      L.line(8, 25, 24, 21, "w");
      L.line(8, 24, 24, 20, "w");
      L.line(8, 21, 24, 25, "w");
      L.line(8, 20, 24, 24, "w");
      L.poly([[11, 12], [20, 10], [21, 20], [12, 21]], "p");
      L.rect(13, 14, 6, 1, "w");
      L.rect(13, 16, 5, 1, "w");
      L.poly([[16, 4], [21, 12], [22, 19], [16, 23], [10, 19], [11, 12]], "o");
      L.dither(9, 4, 14, 20, null, "r", 6, (x, y) => L.get(x, y) === "o" && y > 17);
      L.poly([[16, 10], [19, 16], [16, 21], [13, 16]], "p");
      L.poly([[16, 14], [17.5, 18], [16, 21], [14.5, 18]], "h");
      break;
    }
    case 4: {
      // A4 Echo: a card and its fading echoes
      L.rect(6, 9, 10, 14, "m");
      L.frame(6, 9, 10, 14, "k");
      L.rect(10, 8, 10, 14, "v");
      L.frame(10, 8, 10, 14, "k");
      L.rect(14, 7, 11, 15, "h");
      L.frame(14, 7, 11, 15, "k");
      L.ellipse(19.5, 14.5, 2.5, 2.5, "r");
      L.ring(19.5, 14.5, 7, 7.9, "s", 4.2, 5.9);
      break;
    }
    case 5: {
      // A5 Seal Forge: a hammer striking a glowing seal
      L.ellipse(13, 21, 6, 4, "s");
      L.rect(7, 21, 13, 3, "g");
      L.ellipse(13, 19, 4, 2, "o");
      L.set(12, 18, "h");
      L.poly([[17, 6], [25, 6], [25, 11], [17, 11]], "s");
      L.rect(17, 6, 8, 1, "h");
      L.line(21, 11, 25, 22, "w");
      L.line(22, 11, 26, 22, "b");
      for (const [x, y] of [[8, 14], [10, 12], [17, 15], [19, 13]]) L.set(x, y, "o");
      break;
    }
    case 6: {
      // A6 Writ of Discharge: a scroll breaking its chain
      L.rect(9, 8, 14, 16, "p");
      L.dither(9, 8, 14, 16, null, "h", 5);
      L.rect(8, 7, 16, 2, "w");
      L.rect(8, 23, 16, 2, "w");
      for (let k = 0; k < 3; k++) L.rect(11, 11 + k * 3, k === 2 ? 6 : 10, 1, "w");
      L.ellipse(19, 20, 2.5, 2.5, "r");
      // broken chain links on either side
      for (const [x, y] of [[4, 14], [6, 17]]) L.ring(x + 0.5, y + 0.5, 1, 2, "s");
      for (const [x, y] of [[27, 14], [25, 11]]) L.ring(x + 0.5, y + 0.5, 1, 2, "s");
      L.set(6, 13, "o");
      L.set(26, 17, "o");
      break;
    }
  }
  L.outline("k");
  img.blit(L, 0, 0);
  return img;
}

export const PAGE_NAMES = [
  "soot-stained-folio",
  "railway-timetable",
  "pawn-ticket",
  "fog-city-star-chart",
  "candle-tears",
  "clockwork-eye",
  "graveyard-bell",
  "midnight-deed",
];
export const ARCANA_NAMES = ["star-chart", "turned-mark", "pyre", "echo", "seal-forge", "writ-of-discharge"];
