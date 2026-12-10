// UI pieces built on the approved panel/button/slot from assets.ts.
import { button, panel, slotFrame } from "./assets.ts";
import { type C, Img, text, textWidth } from "./raster.ts";

/** 9-slice source for panels: 24x24, corners are 8px (left/top/right/bottom = 8). */
export function panelSlice(): Img {
  return panel(24, 24);
}

export type ButtonState = "normal" | "pressed" | "disabled";

/** A button in one of three states. `label` may be empty for a blank button. */
export function buttonState(label: string, fill: C, state: ButtonState, w = 84): Img {
  if (state === "normal") return button(label, fill, w);
  const img = new Img(w, 20);
  if (state === "pressed") {
    // pushed down 2px: the bevel shadow is gone, the top edge is in shadow
    img.rect(1, 3, w - 2, 16, fill);
    img.rect(1, 17, w - 2, 2, "k");
    img.dither(1, 3, w - 2, 2, null, "k", 8);
    img.frame(0, 2, w, 18, "k");
    if (label) text(img, label, Math.floor(w / 2 - textWidth(label) / 2), 8, "h", 1, "k");
    return img;
  }
  // disabled: soot grey, no highlight, dim label
  img.rect(1, 1, w - 2, 18, "g");
  img.rect(1, 15, w - 2, 4, "k");
  img.dither(1, 13, w - 2, 2, null, "k", 8);
  img.dither(1, 1, w - 2, 14, null, "k", 4);
  img.frame(0, 0, w, 20, "k");
  if (label) text(img, label, Math.floor(w / 2 - textWidth(label) / 2), 5, "s", 1, "k");
  return img;
}

/** Page slot, empty: the approved slot frame with a faint plus. */
export function slotEmpty(): Img {
  const img = slotFrame();
  text(img, "+", 33, 31, "w");
  return img;
}

/** Page slot, filled: brighter rim with lit corner rivets; the 64x64 art goes at (3,3). */
export function slotFilled(): Img {
  const img = new Img(70, 70);
  img.frame(0, 0, 70, 70, "k");
  img.frame(1, 1, 68, 68, "p");
  img.frame(2, 2, 66, 66, "b");
  for (const [x, y] of [[1, 1], [66, 1], [1, 66], [66, 66]]) {
    img.rect(x, y, 3, 3, "o");
    img.set(x + 1, y + 1, "h");
  }
  return img;
}

/** The chips box (brass) or mult box (red), empty of numbers: 58x26. */
export function scoreBox(kind: "chips" | "mult"): Img {
  const img = new Img(58, 26);
  const c: C = kind === "chips" ? "b" : "r";
  img.rect(0, 0, 58, 26, "k");
  img.frame(0, 0, 58, 26, c);
  img.set(0, 0, null);
  img.set(57, 0, null);
  img.set(0, 25, null);
  img.set(57, 25, null);
  img.dither(1, 12, 56, 13, null, kind === "chips" ? "w" : "w", 2);
  text(img, kind === "chips" ? "CHIPS" : "MULT", 4, 3, c);
  return img;
}

/** 9-slice source for tooltips: 16x16, corners are 5px. */
export function tooltipSlice(): Img {
  const img = new Img(16, 16);
  img.rect(1, 1, 14, 14, "k");
  img.dither(1, 1, 14, 14, null, "g", 3);
  img.frame(0, 0, 16, 16, "p");
  img.frame(1, 1, 14, 14, "k");
  img.set(0, 0, null);
  img.set(15, 0, null);
  img.set(0, 15, null);
  img.set(15, 15, null);
  for (const [x, y] of [[2, 2], [13, 2], [2, 13], [13, 13]]) img.set(x, y, "b");
  return img;
}

/** The little pointer under a tooltip: 9x5, sits under the bottom edge. */
export function tooltipPointer(): Img {
  const img = new Img(9, 5);
  img.poly([[0, 0], [9, 0], [4.5, 5]], "p");
  img.poly([[1.6, 0], [7.4, 0], [4.5, 3.4]], "k");
  return img;
}

/** A tooltip assembled from the slice, for examples and the contact sheet. */
export function tooltip(w: number, h: number, lines: string[]): Img {
  const s = tooltipSlice();
  const img = new Img(w, h + 4);
  const c = 5;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const sx = x < c ? x : x >= w - c ? 16 - (w - x) : c + ((x - c) % (16 - 2 * c));
      const sy = y < c ? y : y >= h - c ? 16 - (h - y) : c + ((y - c) % (16 - 2 * c));
      img.set(x, y, s.get(sx, sy));
    }
  img.blit(tooltipPointer(), Math.floor(w / 2) - 4, h - 1);
  lines.forEach((l, i) => text(img, l, 6, 5 + i * 10, i === 0 ? "p" : "h"));
  return img;
}
