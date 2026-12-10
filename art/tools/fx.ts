// Effect sprites: ember particles, smoke puffs, glows and the logo flame.
// Motion itself is driven by the game (PixiJS); these are its frames.
import { type C, Img, glow, sprite } from "./raster.ts";

/** Four 8x8 frames of a drifting ember: flare, burn, cool, ash. */
export function emberFrames(): Img[] {
  return [
    sprite(["........", "...o....", "..opo...", ".ophpo..", "..opo...", "...o....", "........", "........"]),
    sprite(["........", "........", "...o....", "..opo...", "..roo...", "...r....", "........", "........"]),
    sprite(["........", "........", "........", "...ro...", "...rr...", "........", "........", "........"]),
    sprite(["........", "........", "........", "....w...", "...w....", "........", "........", "........"]),
  ];
}

/** Four 32x32 frames of a soot puff growing and thinning out. */
export function smokeFrames(): Img[] {
  const out: Img[] = [];
  for (let f = 0; f < 4; f++) {
    const img = new Img(32, 32);
    const R = 6 + f * 3.2;
    const lobes: [number, number, number][] = [
      [16, 18 - f, R],
      [16 - R * 0.55, 19 - f, R * 0.7],
      [16 + R * 0.6, 18.5 - f, R * 0.65],
      [16 + R * 0.1, 15 - f * 1.5, R * 0.7],
    ];
    const inside = (x: number, y: number) => lobes.some(([cx, cy, r]) => Math.hypot(x + 0.5 - cx, y + 0.5 - cy) < r);
    const density = [16, 14, 11, 6][f];
    img.dither(0, 0, 32, 32, null, "g", density, inside);
    // a sparse silver sheen on the lit upper left, fading as the puff spreads
    const lit = (x: number, y: number) => inside(x, y) && Math.hypot(x + 0.5 - 13, y + 0.5 - 14 + f) < R * 0.75;
    img.dither(0, 0, 32, 32, null, "s", [4, 3, 2, 1][f], lit);
    img.dither(0, 0, 32, 32, null, "k", [5, 3, 0, 0][f], (x, y) => inside(x, y) && !lit(x, y) && Math.hypot(x + 0.5 - 18, y + 0.5 - 21 + f) < R * 0.6);
    out.push(img);
  }
  return out;
}

/** A dithered radial glow on transparency: orange (embers) or gold (brass). */
export function glowSprite(size: 32 | 64, kind: "orange" | "gold"): Img {
  const img = new Img(size, size);
  const colors: C[] = kind === "orange" ? ["r", "o", "o", "p"] : ["w", "b", "b", "p"];
  glow(img, size / 2, size / 2, size / 2, colors, size === 32 ? 5 : 7, 2);
  return img;
}

/** Four 16x24 frames of a flickering flame (for the logo). */
export function flameFrames(): Img[] {
  const out: Img[] = [];
  const sway = [0, 1.2, 0.4, -1];
  const lean = [0, 0.8, 1.4, 0.5];
  const height = [21, 22, 20, 22];
  for (let f = 0; f < 4; f++) {
    const img = new Img(16, 24);
    const layers: [C, number, number][] = [
      ["r", 1, 0],
      ["o", 0.78, 1],
      ["p", 0.5, 3],
      ["h", 0.25, 5],
    ];
    for (const [c, scale, drop] of layers) {
      for (let y = 0; y < 24; y++) {
        const t = (23 - y) / height[f]; // 0 at the base, 1 at the tip
        if (t > 1 || t < 0) continue;
        const width = 7 * scale * Math.sin(Math.min(1, t * 1.15) * Math.PI) ** 0.7 * (1 - t * 0.35);
        if (23 - y < drop) continue;
        const cx = 8 + sway[f] * t * t * 3 + lean[f] * Math.sin(t * 6 + f);
        const tt = (23 - y - drop) / height[f];
        if (tt > scale * 1.05) continue;
        for (let x = 0; x < 16; x++) if (Math.abs(x + 0.5 - cx) < width) img.set(x, y, c);
      }
    }
    // a spark breaking off the tip
    const sx = [10, 6, 11, 5][f];
    const sy = [2, 1, 3, 0][f];
    img.set(sx, sy, "o");
    out.push(img);
  }
  return out;
}
