// Renders the style sample: a 640x360 mock battle screen (the GDD base canvas)
// and an asset sheet. Run: npx tsx art/tools/style-sample.ts
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  button,
  cardBack,
  debtIcon,
  flameIcon,
  ledgerCard,
  lighthouseDeacon,
  panel,
  playingCard,
  prng,
  slotFrame,
  soot_city,
  starChartArt,
  suitIcon,
  CARD_W,
} from "./assets.ts";
import { type C, Img, text, textWidth } from "./raster.ts";

const OUT = join(dirname(fileURLToPath(import.meta.url)), "../out");
mkdirSync(OUT, { recursive: true });

// ---------------------------------------------------------------- scene
const scene = soot_city(640, 360);

// Warden with name plate
const deacon = lighthouseDeacon();
scene.blit(deacon, 478, 34);
const plateText = "LIGHTHOUSE DEACON";
const pw = textWidth(plateText) + 12;
scene.rect(542 - pw / 2, 166, pw, 13, "k");
scene.frame(542 - pw / 2, 166, pw, 13, "b");
text(scene, plateText, 542 - pw / 2 + 6, 169, "p");
text(scene, "NIGHT 1 · WARDEN", 542 - Math.floor(textWidth("NIGHT 1 · WARDEN") / 2), 184, "s");

// Logo
text(scene, "EMBERS", 486, 10, "o", 2, "r");

// Left status panel
scene.blit(panel(150, 232), 8, 8);
text(scene, "DUE", 20, 20, "s");
text(scene, "600", 20, 32, "p", 3, "k");
scene.rect(18, 58, 130, 1, "w");
scene.blit(flameIcon(), 20, 66);
text(scene, "EMBERS", 34, 68, "s");
text(scene, "25", 20, 82, "o", 3, "k");
scene.blit(debtIcon(), 88, 66);
text(scene, "DEBT", 101, 68, "s");
text(scene, "0", 101, 82, "r", 3, "k");
scene.rect(18, 108, 130, 1, "w");
text(scene, "SETTLED", 20, 116, "s");
text(scene, "212", 20, 128, "p", 2, "k");
text(scene, "/ 600", 66, 133, "s");
// chips x mult
scene.rect(18, 150, 58, 26, "k");
scene.frame(18, 150, 58, 26, "b");
text(scene, "CHIPS", 22, 153, "b");
text(scene, "26", 30, 162, "b", 2, "k");
text(scene, "×", 80, 160, "p");
scene.rect(90, 150, 58, 26, "k");
scene.frame(90, 150, 58, 26, "r");
text(scene, "MULT", 94, 153, "r");
text(scene, "5", 104, 162, "r", 2, "k");
text(scene, "PAIR · LV 1", 20, 186, "p");
text(scene, "HANDS 3  DISCARDS 2", 20, 200, "s");
text(scene, "STOKE  2 E", 20, 214, "o");

// Ledger card slots
const slots: [number, Img | null][] = [[176, starChartArt()], [254, null], [332, null]];
for (const [x, art] of slots) {
  scene.blit(slotFrame(), x, 10);
  if (art) scene.blit(art, x + 3, 13);
  else text(scene, "+", x + 33, 41, "w", 1);
}
text(scene, "BLACK LEDGER  1/3", 176, 84, "s");

// Hand of five cards on the table, one raised (selected)
const hand: [number, number, C | undefined, boolean][] = [
  [2, 7, undefined, true],
  [1, 7, "o", true],
  [0, 14, undefined, false],
  [3, 9, undefined, false],
  [2, 5, "b", false],
];
hand.forEach(([suit, rank, seal, raised], i) => {
  const x = 150 + i * 70;
  const y = raised ? 200 : 216;
  const card = playingCard(suit, rank, seal);
  // shadow on the table
  scene.dither(x + 4, y + 6, CARD_W, 144, null, "k", 10, (X, Y) => Y >= 252);
  scene.blit(card, x, y);
});

// Buttons
scene.blit(button("PLAY", "r"), 548, 290);
scene.blit(button("DISCARD", "m"), 548, 316);
scene.blit(button("STOKE", "o"), 548, 264);

// Embers drifting up
const r = prng(42);
for (let k = 0; k < 70; k++) {
  const x = Math.floor(r() * 640);
  const y = 120 + Math.floor(r() * 200);
  const c: C = r() < 0.7 ? "o" : r() < 0.5 ? "p" : "r";
  scene.set(x, y, c);
  if (r() < 0.3) scene.set(x, y - 1, "w");
}

scene.savePng(join(OUT, "scene-mock.png"), 1);
scene.savePng(join(OUT, "scene-mock@3x.png"), 3);

// ---------------------------------------------------------------- sheet
const sheet = new Img(640, 400);
sheet.rect(0, 0, 640, 400, "g");
sheet.dither(0, 0, 640, 400, null, "k", 4);
text(sheet, "EMBERS · STYLE SAMPLE", 12, 10, "o", 2, "r");
text(sheet, "GDD PALETTE · 16-BIT VICTORIAN OCCULT · ALL DRAWN FROM CODE", 12, 30, "s");

const cards = [playingCard(2, 7), playingCard(0, 14), playingCard(1, 12, "o"), cardBack()];
cards.forEach((c, i) => sheet.blit(c, 12 + i * 104, 48));
sheet.blit(ledgerCard(starChartArt(), "STAR CHART", "STRAIGHT\n+6 MULT", "common", 0), 428, 48);
sheet.blit(lighthouseDeacon(), 532, 56);

// suits at 4x
for (let s = 0; s < 4; s++) sheet.blit(suitIcon(s), 12 + s * 60, 206, { scale: 4 });
sheet.blit(flameIcon(), 252, 210, { scale: 4 });
sheet.blit(debtIcon(), 300, 210, { scale: 4 });
sheet.blit(panel(120, 60), 360, 206);
text(sheet, "PANEL", 372, 218, "p");
sheet.blit(button("PLAY", "r"), 492, 206);
sheet.blit(button("DISCARD", "m"), 492, 232);
sheet.blit(button("STOKE", "o"), 492, 258);

// palette swatches
const keys: C[] = ["k", "g", "w", "p", "r", "t", "b", "v", "m", "o", "s", "h"];
keys.forEach((k, i) => {
  sheet.rect(12 + i * 52, 290, 48, 24, k);
  sheet.frame(12 + i * 52, 290, 48, 24, "k");
});
text(sheet, "12 COLOURS · DITHER FOR GRADIENTS · NO ANTI-ALIASING", 12, 322, "s");
text(sheet, "CARD 96×144 · ART 64×64 · WARDEN 128×128 · ICON 13×13", 12, 336, "s");
sheet.savePng(join(OUT, "asset-sheet@2x.png"), 2);
console.log(`written to ${OUT}`);
