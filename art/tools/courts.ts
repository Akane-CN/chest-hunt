// Court-card portraits: Page, Bishop and King. Each is drawn once, in an
// arched tarot-like window, and coloured per suit through an accent ramp.
import { type C, Img, glow, spriteMap, text, textWidth } from "./raster.ts";

/** Dark, mid and light tones for each suit accent. */
export const ACCENT_RAMP: Record<string, [C, C, C]> = {
  v: ["m", "v", "s"],
  b: ["w", "b", "p"],
  r: ["w", "r", "o"],
  t: ["g", "t", "s"],
};

export const PORTRAIT_W = 50;
export const PORTRAIT_H = 108;

type Ramp = { D: C; A: C; L: C; M: C; N: C };

function ramp(accent: C): Ramp {
  const [D, A, L] = ACCENT_RAMP[accent];
  // Metal trim: brass, or silver when the suit accent is brass itself.
  const M: C = accent === "b" ? "s" : "b";
  const N: C = accent === "b" ? "h" : "p";
  return { D, A, L, M, N };
}

function map(r: Ramp): Record<string, C | null> {
  return { A: r.A, D: r.D, L: r.L, M: r.M, N: r.N };
}

/** Inside the arched window (local coordinates). */
export function inArch(x: number, y: number) {
  if (x < 0 || x >= PORTRAIT_W || y >= PORTRAIT_H) return false;
  const R = PORTRAIT_W / 2;
  return y >= R || Math.hypot(x + 0.5 - R, y + 0.5 - R) <= R;
}

function backdrop(r: Ramp): Img {
  const img = new Img(PORTRAIT_W, PORTRAIT_H);
  img.rect(0, 0, PORTRAIT_W, PORTRAIT_H, "g");
  img.dither(0, 0, PORTRAIT_W, PORTRAIT_H, null, "k", 9);
  glow(img, 25, 34, 24, [r.D, r.D, r.A], 4, 3);
  // floor of worn tiles
  for (let y = 96; y < PORTRAIT_H; y++) img.dither(0, y, PORTRAIT_W, 1, "w", "k", 4 + (y - 96));
  for (let x = 2; x < PORTRAIT_W; x += 8) img.line(x, 96, x - 4, PORTRAIT_H, "k");
  img.rect(0, 96, PORTRAIT_W, 1, "k");
  return img;
}

/** Shades the left part of every pixel of colour c with a dither of d. */
function shadeLeft(img: Img, c: C, d: C, until: (y: number) => number, level = 8) {
  img.dither(0, 0, img.w, img.h, null, d, level, (x, y) => img.get(x, y) === c && x < until(y));
}

// ------------------------------------------------------------------ page

const PAGE_HEAD = [
  "....kkkkkkkk.....",
  "...kDAAAAAAAkk...",
  "..kDAAAAALLAAAk..",
  "..kDAAAAAAAAAAAk.",
  ".kDDAAAAAAAAAAAAk",
  ".kkkkkkkkkkkkkkkk",
  "..kwwwkwwwwwk....",
  "..kwpppppppwk....",
  "..kpppppppppk....",
  "..kpkkpppkkpk....",
  "..kphkpppkhpk....",
  ".kwppppppppppk...",
  ".kwpppwppppppk...",
  "..kppppwwpppk....",
  "..kpppppppppk....",
  "...kppkkkppk.....",
  "....kpppppk......",
  ".....kkkkk.......",
];

function pageFigure(r: Ramp): Img {
  const f = new Img(PORTRAIT_W, PORTRAIT_H);
  // coat
  f.poly([[14, 50], [38, 50], [42, 56], [44, 108], [8, 108], [10, 56]], r.A);
  shadeLeft(f, r.A, r.D, (y) => 16 + Math.floor((y - 50) / 8));
  // lapels and shirt
  f.poly([[20, 50], [32, 50], [26, 66]], "h");
  f.poly([[25, 52], [27, 52], [27, 60], [26, 62], [25, 60]], "r");
  f.line(20, 50, 26, 66, r.D);
  f.line(32, 50, 26, 66, r.D);
  f.line(19, 51, 24, 64, r.L);
  // coat edge and buttons
  f.line(26, 66, 26, 108, r.D);
  for (let y = 70; y < 104; y += 8) f.set(28, y, r.M);
  // neck
  f.rect(23, 44, 6, 7, "p");
  f.rect(23, 44, 2, 7, "w");
  // satchel strap, shoulder to hip
  for (let k = 0; k < 3; k++) f.line(30 + k, 50, 12 + k, 84, "w");
  f.line(33, 50, 15, 84, "k");
  f.set(22, 66, r.M);
  f.set(23, 66, r.M);
  // satchel at the hip
  f.rect(4, 80, 18, 16, "w");
  f.rect(4, 80, 18, 7, "k");
  f.rect(5, 81, 16, 5, "w");
  f.dither(5, 87, 16, 8, null, "k", 4);
  f.rect(12, 85, 3, 3, r.M);
  f.set(12, 85, r.N);
  // right arm (viewer's right) raised, holding a sealed letter
  f.poly([[38, 52], [43, 56], [44, 72], [36, 70], [36, 60]], r.A);
  f.poly([[36, 66], [44, 70], [38, 74], [32, 70]], r.D);
  f.rect(30, 66, 5, 5, "p");
  f.set(30, 70, "w");
  f.rect(28, 60, 14, 9, "h");
  f.frame(28, 60, 14, 9, "k");
  f.line(29, 61, 34, 64, "p");
  f.line(40, 61, 35, 64, "p");
  f.rect(34, 64, 2, 2, "r");
  f.set(35, 65, "w");
  // head with flat cap
  f.blit(spriteMap(PAGE_HEAD, map(r)), 18, 28);
  f.outline("k");
  return f;
}

// ---------------------------------------------------------------- bishop

const BISHOP_HEAD = [
  "......kk......",
  ".....kLAk.....",
  "....kLAAAk....",
  "...kLAAAAAk...",
  "...kAMMMMAk...",
  "..kLAAMNAAAk..",
  "..kLAMhkMAAk..",
  "..kLAAMMAAAk..",
  "..kLAAAAAAAk..",
  "..kAAAMMAAAk..",
  "..kDDDMMDDDk..",
  "..kMMMMMMMMk..",
  "..kkkkkkkkkk..",
  "..kppppppppk..",
  "..kwwpppwwpk..",
  "..kpkkppkkpk..",
  "..kpppppppwk..",
  "..kwpppwpppk..",
  "..kwpppwwppk..",
  "...kpppppwk...",
  "...kpkkkpwk...",
  "....kppppk....",
  ".....kkkk.....",
];

function bishopFigure(r: Ramp): Img {
  const f = new Img(PORTRAIT_W, PORTRAIT_H);
  // cope, flaring to the floor
  f.poly([[16, 48], [36, 48], [44, 64], [50, 108], [2, 108], [8, 64]], r.A);
  shadeLeft(f, r.A, r.D, (y) => 12 + Math.floor((y - 48) / 5));
  // white alb underneath
  f.poly([[20, 66], [32, 66], [36, 108], [16, 108]], "h");
  f.dither(16, 66, 20, 42, null, "s", 5, (x, y) => f.get(x, y) === "h");
  // orphrey bands of metal
  for (const side of [-1, 1]) {
    for (let k = 0; k < 3; k++) f.line(26 + side * (6 + k), 50, 26 + side * (12 + k), 108, r.M);
    for (let y = 56; y < 108; y += 6) f.set(26 + side * (8 + Math.floor((y - 50) / 9)), y, "k");
  }
  // collar and morse (clasp)
  f.poly([[16, 48], [36, 48], [32, 54], [20, 54]], r.D);
  f.ellipse(26, 56, 4, 4, r.M);
  f.ellipse(26, 56, 2, 2, "r");
  f.set(25, 55, r.N);
  // left hand folded, right hand holding the censer chain
  f.rect(14, 74, 5, 4, "p");
  f.set(14, 77, "w");
  f.rect(34, 68, 5, 5, "p");
  f.set(34, 72, "w");
  // chain and censer
  for (let y = 72; y < 84; y += 2) f.set(38, y, r.M);
  f.line(36, 84, 40, 84, r.M);
  f.ellipse(38.5, 89, 5.5, 5, r.M);
  f.rect(34, 86, 10, 1, "k");
  f.set(36, 89, "k");
  f.set(38, 90, "k");
  f.set(40, 89, "k");
  f.set(37, 87, r.N);
  f.rect(37, 93, 3, 2, r.M);
  // head with mitre
  f.blit(spriteMap(BISHOP_HEAD, map(r)), 19, 26);
  f.rect(23, 47, 6, 2, "p");
  f.outline("k");
  // censer smoke, after the outline so it stays soft
  // a curling wisp of incense rising from the censer
  for (let y = 83; y > 30; y--) {
    const t = (83 - y) / 7;
    const x = Math.round(42 + Math.sin(t) * 2.5 + (83 - y) / 14);
    const wide = y > 60 ? 2 : 1;
    for (let k = 0; k < wide; k++) if (!f.get(x + k, y)) f.set(x + k, y, y > 50 || y % 3 ? "s" : null);
    if (y % 4 === 0 && !f.get(x - 1, y)) f.set(x - 1, y, y > 56 ? "h" : null);
  }
  f.set(38, 88, "o");
  f.set(39, 87, "o");
  return f;
}

// ------------------------------------------------------------------ king

const KING_HEAD = [
  ".k...k...k...k.",
  "kNk.kNk.kNk.kNk",
  "kMk.kMk.kMk.kMk",
  "kMMkMAMkMAMkMMk",
  "kMMMMMMMMMMMMMk",
  "kMNMMLMMMLMMNMk",
  "kMMMMMMMMMMMMMk",
  "kkkkkkkkkkkkkkk",
  ".kwpppppppppwk.",
  ".kwppppppppppk.",
  ".kpkkkpppkkkpk.",
  ".kphkppppphkpk.",
  ".kpppppwpppppk.",
  ".kwppppwwppppk.",
  "kswppsssssppwsk",
  "ksshssspsssshsk",
  "kssshspppshsssk",
  "ksssshhhhhsssk.",
  ".kssssshssssk..",
  ".kssshsshsssk..",
  "..ksssshsssk...",
  "...kssshssk....",
  "....kssssk.....",
  ".....kssk......",
  "......kk.......",
];

function kingFigure(r: Ramp): Img {
  const f = new Img(PORTRAIT_W, PORTRAIT_H);
  // robe
  f.poly([[10, 50], [42, 50], [48, 62], [50, 108], [2, 108], [4, 62]], r.A);
  shadeLeft(f, r.A, r.D, (y) => 14 + Math.floor((y - 50) / 6));
  f.dither(0, 0, 52, 108, null, r.L, 3, (x, y) => f.get(x, y) === r.A && x > 38);
  // ermine mantle over the shoulders
  f.poly([[8, 48], [44, 48], [50, 58], [40, 64], [26, 60], [12, 64], [2, 58]], "h");
  f.dither(2, 48, 48, 16, null, "s", 4, (x, y) => f.get(x, y) === "h" && y > 56);
  for (const [x, y] of [[8, 54], [16, 58], [36, 58], [44, 54], [12, 51], [40, 51], [24, 56], [30, 56]]) {
    f.set(x, y, "k");
    f.set(x, y + 1, "k");
  }
  // girdle and front panel
  f.rect(18, 64, 16, 44, r.D);
  f.rect(20, 64, 12, 44, r.A);
  for (let y = 68; y < 108; y += 7) {
    f.rect(25, y, 2, 2, r.M);
    f.set(25, y, r.N);
  }
  f.rect(4, 80, 44, 3, r.M);
  f.rect(4, 80, 44, 1, r.N);
  f.rect(23, 79, 6, 5, r.M);
  f.rect(24, 80, 4, 3, "k");
  f.rect(25, 81, 2, 1, "r");
  // sceptre held upright on the viewer's left
  f.rect(9, 30, 2, 66, r.M);
  f.rect(10, 30, 1, 66, "k");
  for (let y = 40; y < 96; y += 9) f.rect(8, y, 4, 1, r.N);
  f.ellipse(10, 25, 5, 5, r.M);
  f.ellipse(10, 25, 3.2, 3.2, r.L);
  f.set(9, 24, "h");
  f.rect(9, 17, 2, 3, r.M);
  f.rect(7, 18, 6, 1, r.M);
  // hand on the sceptre
  f.rect(8, 68, 6, 5, "p");
  f.rect(8, 72, 6, 1, "w");
  // other hand resting on the girdle
  f.rect(36, 76, 6, 5, "p");
  f.set(36, 80, "w");
  // head, crown and beard
  f.blit(spriteMap(KING_HEAD, map(r)), 18, 23);
  f.outline("k");
  return f;
}

export type Court = 11 | 12 | 13;
const TITLE: Record<Court, string> = { 11: "PAGE", 12: "BISHOP", 13: "KING" };

/** The arched portrait (52x108) for a court rank in a suit accent colour. */
export function courtPortrait(rank: Court, accent: C): Img {
  const r = ramp(accent);
  const img = backdrop(r);
  const fig = rank === 11 ? pageFigure(r) : rank === 12 ? bishopFigure(r) : kingFigure(r);
  img.blit(fig, -1, 0);
  for (let y = 0; y < img.h; y++) for (let x = 0; x < img.w; x++) if (!inArch(x, y)) img.set(x, y, null);
  return img;
}

/** Draws the framed portrait and its title plate onto a card at (x, y). */
export function drawCourt(card: Img, rank: Court, accent: C, x: number, y: number) {
  const p = courtPortrait(rank, accent);
  // frame: black outline, brass rim, black inner line, all following the arch
  const shape = new Img(PORTRAIT_W + 6, PORTRAIT_H + 6);
  for (let j = -3; j < PORTRAIT_H + 3; j++)
    for (let i = -3; i < PORTRAIT_W + 3; i++) {
      // distance in pixels outside the arch, by growing it
      let d = 0;
      for (let g = 0; g <= 3 && d === 0; g++) {
        let hit = false;
        for (let b = -g; b <= g && !hit; b++) for (let a = -g; a <= g && !hit; a++) if (inArch(i + a, j + b)) hit = true;
        if (hit) d = g + 1;
      }
      const c: C | null = d === 1 ? null : d === 2 ? "k" : d === 3 ? "b" : d === 4 ? "k" : null;
      if (c) shape.set(i + 3, j + 3, c);
    }
  card.blit(shape, x - 3, y - 3);
  card.blit(p, x, y);
  // title plate under the arch
  const title = TITLE[rank];
  const py = y + PORTRAIT_H + 3;
  card.rect(x - 2, py, PORTRAIT_W + 4, 11, "k");
  card.frame(x - 2, py, PORTRAIT_W + 4, 11, "b");
  text(card, title, x + Math.floor(PORTRAIT_W / 2 - textWidth(title) / 2), py + 2, ACCENT_RAMP[accent][2] === "s" && accent === "v" ? "s" : "p");
}
