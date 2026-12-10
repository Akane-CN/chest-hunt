// Renders art/out/contact-sheet@2x.png: every asset group laid out with labels,
// for review. Reads the PNGs written by build-assets.ts.
// Run: npx tsx art/tools/contact-sheet.ts
import { readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { allAssets } from "./build-assets.ts";
import { Img, loadPng, text, textWidth } from "./raster.ts";

const OUT = join(dirname(fileURLToPath(import.meta.url)), "../out");
const ASSETS = join(OUT, "assets");
const W = 1320;
const M = 12;
const GROUPS = ["cards", "ledger", "pages", "arcana", "collectors", "wardens", "ui", "icons", "fx", "logo", "backgrounds"];

type Item = { name: string; img: Img };
// Lay items out in build order (suits and ranks in sequence); files not in the build list go last.
const ORDER = new Map(allAssets().map(([g, n], i) => [`${g}/${n}`, i]));
const sections: { group: string; items: Item[] }[] = GROUPS.map((group) => ({
  group,
  items: readdirSync(join(ASSETS, group))
    .filter((f) => f.endsWith(".png"))
    .sort((a, b) => (ORDER.get(`${group}/${a.replace(/\.png$/, "")}`) ?? 1e9) - (ORDER.get(`${group}/${b.replace(/\.png$/, "")}`) ?? 1e9) || natural(a, b))
    .map((f) => ({ name: f.replace(/\.png$/, ""), img: loadPng(join(ASSETS, group, f)) })),
}));

function natural(a: string, b: string) {
  return a.localeCompare(b, "en", { numeric: true });
}

/** Lays items out in rows; returns placements and the height used. */
function layout(items: Item[], labels: boolean) {
  const out: { item: Item; x: number; y: number }[] = [];
  let x = M;
  let y = 0;
  let row = 0;
  for (const item of items) {
    const label = labels ? Math.min(textWidth(item.name.toUpperCase()), 130) : 0;
    const cw = Math.max(item.img.w, label);
    if (x + cw > W - M) {
      x = M;
      y += row + (labels ? 14 : 4);
      row = 0;
    }
    out.push({ item, x, y });
    x += cw + 10;
    row = Math.max(row, item.img.h);
  }
  return { out, height: y + row + (labels ? 14 : 4) };
}

const plans = sections.map((s) => ({ ...s, plan: layout(s.items, true) }));
const total = 40 + plans.reduce((a, p) => a + 24 + p.plan.height + 10, 0);
const sheet = new Img(W, total);
sheet.rect(0, 0, W, total, "g");
sheet.dither(0, 0, W, total, null, "k", 4);
text(sheet, "EMBERS · ASSET CONTACT SHEET", M, 10, "o", 2, "r");
const count = sections.reduce((a, s) => a + s.items.length, 0);
text(sheet, `${count} ASSETS · 1X SOURCES SHOWN AT 2X`, W - M - textWidth(`${count} ASSETS · 1X SOURCES SHOWN AT 2X`), 14, "s");
let y = 40;
for (const p of plans) {
  sheet.rect(M, y, W - 2 * M, 1, "w");
  text(sheet, `${p.group.toUpperCase()} (${p.items.length})`, M, y + 6, "p");
  y += 24;
  for (const { item, x, y: iy } of p.plan.out) {
    // checker behind transparent sprites so their edges are visible
    sheet.dither(x, y + iy, item.img.w, item.img.h, null, "g", 8);
    sheet.blit(item.img, x, y + iy);
    let label = item.name.toUpperCase();
    while (textWidth(label) > Math.max(item.img.w, 130)) label = label.slice(0, -1);
    text(sheet, label, x, y + iy + item.img.h + 3, "s");
  }
  y += p.plan.height + 10;
}
sheet.savePng(join(OUT, "contact-sheet@2x.png"), 2);
console.log(`contact sheet: ${join(OUT, "contact-sheet@2x.png")} (${W * 2}x${total * 2})`);
