// 640x360 backgrounds: three night variations of the City of Soot (battle
// screens, with the table), the Midnight Auction hall, and the title screen.
import { prng } from "./assets.ts";
import { type C, Img, glow } from "./raster.ts";

type Moon = { x: number; y: number; r: number; kind: "cold-sun" | "full" | "crescent" | "low-red" };

type NightOpts = {
  seed: number;
  /** Sky: dither from `top` to `bottom`, starting at row `from`, one level per `rate` rows. */
  sky: { top: C; bottom: C; from: number; rate: number; band?: C };
  moon: Moon;
  stars?: number;
  farTint: C;
  lit: number; // share of lit windows, 0..1
  fog: number; // fog strength, 0..16
  rain?: boolean;
  lamps: number[];
  table: boolean;
  /** Smoking chimneys on the near skyline. */
  smoke?: boolean;
  skylineTop?: number;
};

function drawMoon(img: Img, m: Moon) {
  const { x, y, r } = m;
  if (m.kind === "cold-sun") {
    img.ellipse(x, y, r, r, "k");
    img.ring(x, y, r - 1, r + 0.5, "s");
    img.dither(x - r, y - r, r * 2, r * 2, null, "g", 3, (X, Y) => Math.hypot(X + 0.5 - x, Y + 0.5 - y) < r - 2);
    img.ring(x, y, r + 3, r + 5, "g");
  } else if (m.kind === "full") {
    glow(img, x, y, r * 2.2, ["g", "m", "m"], 4, 2);
    img.ellipse(x, y, r, r, "s");
    img.dither(x - r, y - r, r * 2 + 1, r * 2 + 1, null, "h", 8, (X, Y) => Math.hypot(X + 0.5 - x + r * 0.3, Y + 0.5 - y + r * 0.3) < r * 0.75);
    // maria
    for (const [dx, dy, rr] of [[-0.25, 0.15, 0.38], [0.3, -0.25, 0.28], [0.2, 0.5, 0.26]])
      img.dither(x + dx * r - rr * r, y + dy * r - rr * r, rr * r * 2 + 1, rr * r * 2 + 1, null, "m", 4, (X, Y) => Math.hypot(X + 0.5 - x - dx * r, Y + 0.5 - y - dy * r) < rr * r);
    img.ring(x, y, r - 0.5, r + 0.5, "s");
  } else if (m.kind === "crescent") {
    glow(img, x, y, r * 1.8, ["g", "g", "m"], 3, 2);
    img.ellipse(x, y, r, r, "h");
    img.dither(x - r, y - r, r * 2 + 1, r * 2 + 1, null, "s", 6, (X, Y) => img.get(X, Y) === "h" && X + Y > x + y - r * 0.4);
    img.ellipse(x + r * 0.45, y - r * 0.2, r * 0.9, r * 0.9, "k");
  } else {
    // a low, red, swollen disc at dusk
    glow(img, x, y, r * 2.4, ["w", "w", "r"], 4, 2);
    img.ellipse(x, y, r, r, "r");
    img.dither(x - r, y - r, r * 2 + 1, r * 2 + 1, null, "o", 5, (X, Y) => Math.hypot(X + 0.5 - x, Y + 0.5 - y) < r && Y < y);
    // soot clouds drifting across it
    for (const [cy, cx, len] of [[y - 6, x - r - 10, r * 2.2], [y + 3, x - r * 0.4, r * 2], [y - 14, x + r * 0.2, r * 1.4]]) {
      img.dither(cx, cy, len, 3, null, "g", 10);
      img.dither(cx + 4, cy + 1, len - 8, 1, null, "k", 8);
    }
  }
}

function skyline(img: Img, o: NightOpts, w: number, h: number) {
  const r = prng(o.seed);
  const top0 = o.skylineTop ?? 150;
  // far skyline, tinted by distance
  const far = new Img(w, h);
  for (let x = 0; x < w; ) {
    const bw = 18 + Math.floor(r() * 30);
    const top = top0 + Math.floor(r() * 50);
    far.rect(x, top, bw, h - top, "g");
    if (r() < 0.45) far.poly([[x - 1, top], [x + bw / 2, top - 10 - r() * 14], [x + bw + 1, top]], "g");
    if (r() < 0.25) far.poly([[x + bw / 2 - 2, top], [x + bw / 2, top - 40 - r() * 30], [x + bw / 2 + 2, top]], "g");
    if (r() < 0.5) far.rect(x + 3 + Math.floor(r() * (bw - 6)), top - 12, 3, 12, "g");
    if (r() < 0.15) {
      // clock tower
      far.rect(x + bw / 2 - 4, top - 34, 9, 34, "g");
      far.poly([[x + bw / 2 - 6, top - 34], [x + bw / 2 + 0.5, top - 48], [x + bw / 2 + 7, top - 34]], "g");
      far.ellipse(x + bw / 2 + 0.5, top - 26, 3, 3, o.farTint === "w" ? "w" : "s");
    }
    x += bw;
  }
  far.dither(0, 0, w, h, null, o.farTint, 3, (x, y) => far.get(x, y) === "g");
  img.blit(far, 0, 0);
  // near skyline, black, with lit windows and chimneys (own layer so smoke can sit behind)
  const near = new Img(w, h);
  const chimneys: [number, number][] = [];
  for (let x = -10; x < w; ) {
    const bw = 30 + Math.floor(r() * 44);
    const top = top0 + 46 + Math.floor(r() * 34);
    near.rect(x, top, bw, h - top, "k");
    if (r() < 0.6) near.poly([[x - 2, top], [x + bw / 2, top - 14 - r() * 10], [x + bw + 2, top]], "k");
    if (r() < 0.5) {
      const cx = x + 4 + Math.floor(r() * (bw - 10));
      near.rect(cx, top - 16, 4, 16, "k");
      chimneys.push([cx + 2, top - 16]);
    }
    for (let k = 0; k < 4; k++) if (r() < o.lit) near.rect(x + 4 + Math.floor(r() * (bw - 8)), top + 6 + Math.floor(r() * 20), 2, 3, r() < 0.8 ? "o" : "p");
    x += bw;
  }
  if (o.smoke)
    for (const [cx, cy] of chimneys) {
      for (let k = 0; k < 8; k++) {
        const x = cx + k * 2 + Math.sin(k * 0.9) * 3;
        const y = cy - 3 - k * 7;
        const rad = 3 + k * 1.2;
        img.dither(x - rad, y - rad, rad * 2 + 1, rad * 2 + 1, null, k < 3 ? "g" : "g", 11 - k, (X, Y) => Math.hypot(X + 0.5 - x, Y + 0.5 - y) < rad);
        img.dither(x - rad, y - rad, rad * 2 + 1, rad * 2 + 1, null, "w", 4 - Math.floor(k / 2), (X, Y) => Math.hypot(X + 0.5 - x + 1, Y + 0.5 - y + 1) < rad * 0.6);
      }
    }
  img.blit(near, 0, 0);
}

function table(img: Img, w: number, h: number) {
  const top = 252;
  img.rect(0, top, w, h - top, "w");
  for (let y = top + 3; y < h; y += 5) img.dither(0, y, w, 1 + (y % 3 === 0 ? 1 : 0), null, "k", 4 + (y % 7));
  img.rect(0, top, w, 1, "b");
  img.rect(0, top + 1, w, 1, "k");
}

function lamps(img: Img, xs: number[], y: number) {
  for (const lx of xs) {
    for (let k = 0; k < 3; k++) {
      const rad = 14 - k * 4;
      img.dither(lx - rad, y - rad, rad * 2, rad * 2, null, k === 2 ? "p" : "o", 3 + k * 3, (x, yy) => Math.hypot(x + 0.5 - lx, yy + 0.5 - y) < rad);
    }
    img.rect(lx, y + 2, 1, 40, "k");
    img.rect(lx - 2, y - 4, 5, 6, "k");
    img.rect(lx - 1, y - 3, 3, 4, "o");
  }
}

export function nightCity(o: NightOpts, w = 640, h = 360): Img {
  const img = new Img(w, h);
  for (let y = 0; y < h; y++) {
    const level = Math.max(0, Math.min(16, Math.round((y - o.sky.from) / o.sky.rate)));
    img.dither(0, y, w, 1, o.sky.top, o.sky.bottom, level);
  }
  if (o.sky.band) for (let y = 150; y < 215; y++) img.dither(0, y, w, 1, null, o.sky.band, Math.max(0, Math.min(8, Math.round((y - 150) / 6))));
  const r = prng(o.seed + 100);
  for (let k = 0; k < (o.stars ?? 0); k++) {
    const x = Math.floor(r() * w);
    const y = Math.floor(r() * 150);
    img.set(x, y, r() < 0.2 ? "h" : r() < 0.5 ? "s" : "m");
  }
  drawMoon(img, o.moon);
  skyline(img, o, w, h);
  const street = (o.skylineTop ?? 150) + 64;
  img.dither(0, street, w, 30, null, "g", o.fog);
  img.dither(0, street + 12, w, 16, null, "g", Math.min(16, o.fog + 3));
  lamps(img, o.lamps, street);
  if (o.rain) {
    const rr = prng(o.seed + 7);
    for (let k = 0; k < 260; k++) {
      const x = Math.floor(rr() * (w + 60));
      const y = Math.floor(rr() * (o.table ? 250 : h));
      const len = 5 + Math.floor(rr() * 7);
      for (let j = 0; j < len; j++) {
        const X = x - Math.floor(j / 2);
        const Y = y + j;
        if (Y >= (o.table ? 252 : h)) break;
        img.set(X, Y, img.get(X, Y) === "k" ? "g" : rr() < 0.25 ? "s" : "m");
      }
    }
  }
  if (o.table) table(img, w, h);
  return img;
}

/** Night 1, dusk: a red, swollen sun going down behind the chimneys. */
export function night1(): Img {
  return nightCity({
    seed: 11,
    sky: { top: "k", bottom: "w", from: 40, rate: 10, band: "r" },
    moon: { x: 120, y: 168, r: 30, kind: "low-red" },
    farTint: "w",
    lit: 0.55,
    fog: 3,
    lamps: [44, 248, 612],
    table: true,
    smoke: true,
  });
}

/** Night 2, rain: a grey sky, the cold sun barely seen, rain in long streaks. */
export function night2(): Img {
  return nightCity({
    seed: 23,
    sky: { top: "k", bottom: "g", from: 0, rate: 9 },
    moon: { x: 470, y: 64, r: 24, kind: "cold-sun" },
    farTint: "m",
    lit: 0.4,
    fog: 6,
    rain: true,
    lamps: [96, 340, 560],
    table: true,
  });
}

/** Night 3, deep midnight: stars, a full pale moon, few lights left burning. */
export function night3(): Img {
  return nightCity({
    seed: 37,
    sky: { top: "k", bottom: "m", from: 120, rate: 16 },
    moon: { x: 300, y: 70, r: 26, kind: "full" },
    stars: 140,
    farTint: "m",
    lit: 0.18,
    fog: 4,
    lamps: [150, 520],
    table: true,
  });
}

/** Title: a high skyline under a crescent, with the left two thirds of sky left empty for the logo. */
export function titleScreen(): Img {
  const img = nightCity(
    {
      seed: 51,
      sky: { top: "k", bottom: "g", from: 80, rate: 14 },
      moon: { x: 540, y: 74, r: 22, kind: "crescent" },
      stars: 90,
      farTint: "m",
      lit: 0.6,
      fog: 5,
      lamps: [80, 300, 600],
      table: false,
      smoke: true,
      skylineTop: 196,
    },
    640,
    360,
  );
  // embers rising from the streets
  const r = prng(77);
  for (let k = 0; k < 90; k++) {
    const x = Math.floor(r() * 640);
    const y = 150 + Math.floor(r() * 200);
    img.set(x, y, r() < 0.7 ? "o" : r() < 0.5 ? "p" : "r");
    if (r() < 0.3) img.set(x, y + 1, "w");
  }
  // a darker street band at the bottom for menu buttons
  img.dither(0, 300, 640, 60, null, "k", 10);
  return img;
}

// -------------------------------------------------------- Midnight Auction

function curtain(img: Img, x0: number, x1: number, top: number, bottom: number, tieY: number, side: "left" | "right") {
  // folds of covenant red with dithered shadows, gathered at a tie-back
  for (let y = top; y < bottom; y++) {
    const pinch = y < tieY ? (y - top) / (tieY - top) : 1 - (y - tieY) / (bottom - tieY) * 0.6;
    const width = (x1 - x0) * (1 - 0.45 * Math.max(0, Math.min(1, pinch)));
    const xa = side === "left" ? x0 : x1 - width;
    const xb = side === "left" ? x0 + width : x1;
    for (let x = Math.floor(xa); x < xb; x++) {
      const t = (x - xa) / Math.max(1, xb - xa);
      const fold = Math.sin(t * Math.PI * 5);
      img.set(x, y, "r");
      if (fold < -0.3) img.dither(x, y, 1, 1, null, "w", fold < -0.7 ? 12 : 7);
      if (fold > 0.85) img.dither(x, y, 1, 1, null, "o", 2);
    }
    img.set(side === "left" ? Math.floor(xb) : Math.floor(xa) - 1, y, "k");
  }
  // tie-back of brass rope
  const tx = side === "left" ? x0 : x1 - 1;
  const width = (x1 - x0) * 0.55;
  const ta = side === "left" ? tx : tx - width;
  img.rect(ta, tieY - 1, width, 3, "b");
  img.rect(ta, tieY - 1, width, 1, "p");
  img.rect(ta, tieY + 2, width, 1, "k");
}

function candle(img: Img, x: number, y: number) {
  glow(img, x + 1, y - 4, 11, ["w", "o", "o", "p"], 4, 2);
  img.rect(x, y, 3, 8, "h");
  img.rect(x, y, 1, 8, "p");
  img.rect(x + 1, y - 2, 1, 2, "k");
  img.rect(x + 1, y - 5, 1, 3, "o");
  img.set(x + 1, y - 4, "p");
  img.set(x + 1, y - 6, "o");
}

function candelabra(img: Img, cx: number, base: number) {
  img.rect(cx, base - 52, 2, 52, "b");
  img.rect(cx - 5, base - 2, 12, 2, "b");
  img.rect(cx - 3, base - 4, 8, 2, "w");
  img.rect(cx - 12, base - 52, 26, 2, "b");
  for (const dx of [-12, 0, 12]) {
    img.rect(cx + dx - 1, base - 55, 4, 3, "b");
    candle(img, cx + dx, base - 63);
  }
}

export function auctionHall(): Img {
  const W = 640;
  const H = 360;
  const img = new Img(W, H);
  // panelled wall of rotwood, darkening upwards
  img.rect(0, 0, W, H, "w");
  for (let y = 0; y < 240; y++) img.dither(0, y, W, 1, null, "k", Math.max(0, Math.round(14 - y / 18)));
  for (let x = 0; x < W; x += 64) {
    img.rect(x, 110, 1, 130, "k");
    img.frame(x + 8, 130, 48, 90, "k");
    img.rect(x + 9, 131, 46, 1, "b");
  }
  img.rect(0, 108, W, 2, "b");
  img.rect(0, 110, W, 1, "k");
  // three tall arched windows on the night outside
  for (const cx of [160, 320, 480]) {
    const ww = 52;
    const top = 26;
    const bottom = 104;
    const inWin = (x: number, y: number) => y <= bottom && x >= cx - ww / 2 && x < cx + ww / 2 && (y >= top + ww / 2 || Math.hypot(x + 0.5 - cx, y + 0.5 - top - ww / 2) < ww / 2);
    for (let y = top; y <= bottom; y++)
      for (let x = cx - ww / 2; x < cx + ww / 2; x++) if (inWin(x, y)) img.set(x, y, "m");
    img.dither(cx - ww / 2, top, ww, bottom - top, null, "k", 8, inWin);
    // mullions
    img.rect(cx - 1, top, 2, bottom - top, "k");
    img.rect(cx - ww / 2, top + 50, ww, 2, "k");
    for (let y = top - 2; y <= bottom + 2; y++)
      for (let x = cx - ww / 2 - 3; x < cx + ww / 2 + 3; x++) {
        if (inWin(x, y)) continue;
        const near = [[-1, 0], [1, 0], [0, -1], [0, 1], [-2, 0], [2, 0], [0, -2]].some(([a, b]) => inWin(x + a, y + b));
        if (near) img.set(x, y, "b");
      }
    img.ellipse(cx + 10, top + 22, 6, 6, "s");
    img.ellipse(cx + 13, top + 20, 5.5, 5.5, "m");
  }
  // wall sconces between the windows
  for (const sx of [240, 400]) {
    img.rect(sx - 4, 76, 10, 2, "b");
    img.rect(sx, 78, 2, 8, "b");
    candle(img, sx - 0, 66);
  }
  // curtains on both sides and a scalloped valance across the top
  curtain(img, 0, 120, 0, 300, 180, "left");
  curtain(img, 520, 640, 0, 300, 180, "right");
  for (let x = 0; x < W; x++) {
    const t = (x / W) * 5;
    const sag = 14 + Math.round(Math.sin((t % 1) * Math.PI) * 10);
    for (let y = 0; y < sag; y++) img.set(x, y, "r");
    img.dither(x, sag - 5, 1, 5, null, "w", 8);
    img.dither(x, 0, 1, sag, null, "w", (t % 1) < 0.12 || (t % 1) > 0.88 ? 10 : 0);
    img.set(x, sag, "k");
    img.set(x, sag + 1, x % 4 < 2 ? "b" : "k");
    if (x % 4 === 0) img.set(x, sag + 2, "b");
  }
  // floor of dark boards
  img.rect(0, 240, W, 120, "w");
  for (let y = 240; y < H; y += 6) img.rect(0, y, W, 1, "k");
  for (let y = 240; y < H; y += 6) for (let x = (y * 7) % 90; x < W; x += 90) img.rect(x, y, 1, 6, "k");
  img.dither(0, 240, W, 120, null, "k", 6);
  img.rect(0, 240, W, 2, "k");
  // a red runner to the podium
  img.poly([[290, 240], [350, 240], [380, 360], [260, 360]], "r");
  img.dither(260, 240, 120, 120, null, "w", 7, (x, y) => img.get(x, y) === "r");
  img.line(290, 240, 260, 360, "b");
  img.line(350, 240, 380, 360, "b");
  // the podium: a brass-trimmed lectern on a dais
  img.rect(250, 226, 140, 16, "k");
  img.rect(252, 228, 136, 12, "w");
  img.rect(252, 228, 136, 1, "b");
  img.rect(286, 150, 68, 78, "k");
  img.rect(288, 152, 64, 74, "w");
  img.dither(288, 152, 30, 74, null, "k", 6);
  img.rect(282, 144, 76, 8, "k");
  img.rect(283, 145, 74, 5, "b");
  img.rect(283, 145, 74, 1, "p");
  img.frame(296, 164, 48, 50, "b");
  img.frame(297, 165, 46, 48, "k");
  // covenant diamond on the lectern front
  img.poly([[320, 172], [334, 189], [320, 206], [306, 189]], "r");
  img.poly([[320, 179], [328, 189], [320, 199], [312, 189]], "k");
  img.poly([[320, 184], [324, 189], [320, 194], [316, 189]], "o");
  // gavel and block on the lectern
  img.rect(326, 139, 14, 5, "k");
  img.rect(327, 140, 12, 3, "w");
  img.rect(300, 136, 12, 6, "k");
  img.rect(301, 137, 10, 4, "b");
  img.line(311, 139, 322, 134, "w");
  // candelabras either side
  candelabra(img, 214, 240);
  candelabra(img, 424, 240);
  // vignette, darkening smoothly towards the corners
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const d = Math.hypot((x - 320) / 1.7, y - 170);
      const level = Math.max(0, Math.min(13, Math.round((d - 150) / 9)));
      if (level) img.dither(x, y, 1, 1, null, "k", level);
    }
  return img;
}
