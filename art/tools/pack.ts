// Packs every PNG under art/out/assets/ (except backgrounds) into one atlas:
// art/out/atlas.png plus art/out/atlas.json in the PixiJS spritesheet format.
// A simple deterministic shelf packer: sprites sorted by height, then name.
// Run after build-assets.ts: npx tsx art/tools/pack.ts
import { readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Img, loadPng } from "./raster.ts";

const OUT = join(dirname(fileURLToPath(import.meta.url)), "../out");
const ASSETS = join(OUT, "assets");
const ATLAS_W = 2048;
const PAD = 1; // transparent gutter around every sprite, against texture bleeding

type Entry = { key: string; img: Img; x: number; y: number };

const entries: Entry[] = [];
for (const group of readdirSync(ASSETS).sort()) {
  if (group === "backgrounds") continue;
  for (const file of readdirSync(join(ASSETS, group)).sort()) {
    if (!file.endsWith(".png")) continue;
    // loadPng also checks that every pixel is a palette colour
    entries.push({ key: `${group}/${file}`, img: loadPng(join(ASSETS, group, file)), x: 0, y: 0 });
  }
}

entries.sort((a, b) => b.img.h - a.img.h || b.img.w - a.img.w || (a.key < b.key ? -1 : 1));
let x = PAD;
let y = PAD;
let shelf = 0;
for (const e of entries) {
  if (x + e.img.w + PAD > ATLAS_W) {
    x = PAD;
    y += shelf + PAD;
    shelf = 0;
  }
  e.x = x;
  e.y = y;
  x += e.img.w + PAD;
  shelf = Math.max(shelf, e.img.h);
}
const height = Math.ceil((y + shelf + PAD) / 4) * 4;

const atlas = new Img(ATLAS_W, height);
for (const e of entries) atlas.blit(e.img, e.x, e.y);
atlas.savePng(join(OUT, "atlas.png"), 1);

const frames: Record<string, unknown> = {};
for (const e of [...entries].sort((a, b) => (a.key < b.key ? -1 : 1))) {
  const { w, h } = e.img;
  frames[e.key] = {
    frame: { x: e.x, y: e.y, w, h },
    rotated: false,
    trimmed: false,
    spriteSourceSize: { x: 0, y: 0, w, h },
    sourceSize: { w, h },
  };
}
const anim = (prefix: string, n: number) => Array.from({ length: n }, (_, i) => `fx/${prefix}-${i}.png`);
const json = {
  frames,
  animations: { ember: anim("ember", 4), smoke: anim("smoke", 4), flame: anim("flame", 4) },
  meta: {
    app: "embers art/tools/pack.ts",
    version: "1",
    image: "atlas.png",
    format: "RGBA8888",
    size: { w: ATLAS_W, h: height },
    scale: "1",
  },
};
writeFileSync(join(OUT, "atlas.json"), `${JSON.stringify(json, null, 1)}\n`);
console.log(`packed ${entries.length} sprites into atlas.png ${ATLAS_W}x${height}`);
