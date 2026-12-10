// The EMBERS logo: hand-built 14px letters with a red drop shadow and ember
// highlights, and the Chinese title 余烬 as 24x24 hand-drawn glyphs.
import { prng } from "./assets.ts";
import { Img } from "./raster.ts";

const LETTERS: Record<string, string[]> = {
  E: [
    "###########",
    "###########",
    "###.....###",
    "###......##",
    "###.......#",
    "###...##...",
    "#########..",
    "#########..",
    "###...##...",
    "###.......#",
    "###......##",
    "###.....###",
    "###########",
    "###########",
  ],
  M: [
    "####.....####",
    "#####...#####",
    "######.######",
    "###.#####.###",
    "###..###..###",
    "###...#...###",
    "###.......###",
    "###.......###",
    "###.......###",
    "###.......###",
    "###.......###",
    "###.......###",
    "###.......###",
    "###.......###",
  ],
  B: [
    "#########..",
    "##########.",
    "###.....###",
    "###.....###",
    "###.....###",
    "###....###.",
    "#########..",
    "##########.",
    "###.....###",
    "###.....###",
    "###.....###",
    "###.....###",
    "##########.",
    "#########..",
  ],
  R: [
    "#########..",
    "##########.",
    "###.....###",
    "###.....###",
    "###.....###",
    "###....###.",
    "#########..",
    "########...",
    "###..###...",
    "###...###..",
    "###...###..",
    "###....###.",
    "###.....###",
    "###.....###",
  ],
  S: [
    "..########.",
    ".##########",
    "###.....###",
    "###........",
    "###........",
    "####.......",
    ".########..",
    "..########.",
    ".......####",
    "........###",
    "........###",
    "###.....###",
    "##########.",
    ".########..",
  ],
};

/** Ink mask of a word in the logo face (gap of 3px between letters). */
function inkMask(word: string): Img {
  const widths = [...word].map((ch) => LETTERS[ch][0].length);
  const w = widths.reduce((a, b) => a + b, 0) + (word.length - 1) * 3;
  const img = new Img(w, 14);
  let x = 0;
  [...word].forEach((ch, i) => {
    LETTERS[ch].forEach((row, y) => [...row].forEach((v, j) => v === "#" && img.set(x + j, y, "o")));
    x += widths[i] + 3;
  });
  return img;
}

/** Colours an ink mask as glowing metal: pale at the top, ember in the middle, red at the foot. */
function fire(mask: Img, rows: number, edge = true) {
  const out = mask.clone();
  for (let y = 0; y < out.h; y++)
    for (let x = 0; x < out.w; x++) {
      if (!mask.get(x, y)) continue;
      const t = y / (rows - 1);
      out.set(x, y, "o");
      if (t < 0.3) out.dither(x, y, 1, 1, null, "p", Math.round(16 - t * 40));
      if (t > 0.72) out.dither(x, y, 1, 1, null, "r", Math.round((t - 0.72) * 50));
      // pale top edge of each stroke
      if (edge && !mask.get(x, y - 1) && mask.get(x - 1, y) && mask.get(x + 1, y)) out.set(x, y, "h");
    }
  return out;
}

/** "EMBERS": 14px letters, red drop shadow, black outline, ember highlights. */
export function embersLogo(): Img {
  const mask = inkMask("EMBERS");
  const pad = 6;
  const img = new Img(mask.w + pad * 2 + 2, mask.h + pad * 2 + 2);
  // drop shadow in covenant red, then outline everything in black
  const shadow = new Img(img.w, img.h);
  shadow.blit(mask, pad + 2, pad + 2);
  shadow.recolor({ o: "r" });
  shadow.blit(mask, pad, pad);
  shadow.outline("k", true);
  img.blit(shadow, 0, 0);
  img.blit(mask, pad + 2, pad + 2);
  img.recolor({ o: "r" });
  img.blit(fire(mask, 14), pad, pad);
  // embers: hot spots on the letters and sparks rising above
  const r = prng(9);
  for (let k = 0; k < 10; k++) {
    const x = pad + Math.floor(r() * mask.w);
    const y = pad + 2 + Math.floor(r() * 8);
    if (img.get(x, y) === "o") img.set(x, y, "p");
  }
  for (let k = 0; k < 9; k++) {
    const x = pad + Math.floor(r() * mask.w);
    const y = Math.floor(r() * (pad - 1));
    if (!img.get(x, y)) img.set(x, y, r() < 0.6 ? "o" : "r");
  }
  return img;
}

// ------------------------------------------------------------- 余 and 烬

const YU = [
  "...........##...........",
  "..........####..........",
  ".........##..##.........",
  "........##....##........",
  ".......##......##.......",
  "......##........##......",
  ".....##..........##.....",
  "....##............###...",
  "..###..............####.",
  ".##..................##.",
  "........................",
  ".....############.......",
  ".....############.......",
  "...........##...........",
  "..####################..",
  "..####################..",
  "...........##...........",
  "...........##...........",
  ".......##..##...##......",
  "......##...##....##.....",
  ".....##....##.....##....",
  "....##.....##......##...",
  "...##...####........##..",
  "........###.............",
];

const JIN = [
  "........................",
  "....##..................",
  "....##....############..",
  "....##....############..",
  ".##.##.##.##........##..",
  ".##.##.##.##........##..",
  "..#.##.#..##........##..",
  "....##....############..",
  "....##....############..",
  "....##....##..##........",
  "....##....##...##.......",
  "...####...##....##......",
  "...##.##..##.....##.....",
  "..##...##.##......##....",
  "..##....#.##.......###..",
  ".##.......##........##..",
  ".##......##.............",
  "##......##...##.........",
  "##.....##.....##........",
  "#.....##................",
  ".....##.........##......",
  "....##...........##.....",
  "........................",
  "........................",
];

/** One 24x24 hand-drawn glyph, in ember colours with a red shadow (28x28 with outline and shadow). */
function hanzi(rows: string[]): Img {
  const mask = new Img(24, 24);
  rows.forEach((row, y) => [...row].forEach((v, x) => v === "#" && mask.set(x, y, "o")));
  const img = new Img(28, 28);
  const shadow = new Img(28, 28);
  shadow.blit(mask, 2, 2);
  shadow.blit(mask, 1, 1);
  shadow.outline("k", true);
  img.blit(shadow, 0, 0);
  img.blit(mask, 2, 2);
  img.recolor({ o: "r" });
  img.blit(fire(mask, 24, false), 1, 1);
  return img;
}

export function chineseTitle(): Img[] {
  return [hanzi(YU), hanzi(JIN)];
}

/** 余烬 side by side, 2px apart. */
export function chineseLogo(): Img {
  const [a, b] = chineseTitle();
  const img = new Img(a.w + b.w + 2, a.h);
  img.blit(a, 0, 0);
  img.blit(b, a.w + 2, 0);
  return img;
}


