// Writes every game asset as an individual 1x PNG under art/out/assets/<group>/.
// Run: npx tsx art/tools/build-assets.ts
import { mkdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { cardBack, ledgerCard, lighthouseDeacon, panel, playingCard, starChartArt, suitIcon } from "./assets.ts";
import { brassCouncillor, majorCollector, midnightInspector, minorCollector } from "./figures.ts";
import { emberFrames, flameFrames, glowSprite, smokeFrames } from "./fx.ts";
import {
  ARCANA_NAMES,
  PAGE_NAMES,
  SEALS,
  arcanaIcon,
  debtIcon2,
  discardsIcon,
  dueIcon,
  embersIcon,
  handsIcon,
  pageIcon,
  sealIcon,
  sealOverlay,
  settlementIcon,
} from "./icons.ts";
import { brassGearArt, deadLedgerArt, mirrorMark, mirroredContractArt, namelessLeafArt, namelessMark, vigilCandleArt } from "./ledger-art.ts";
import { chineseLogo, chineseTitle, embersLogo } from "./logo.ts";
import type { Img } from "./raster.ts";
import { auctionHall, night1, night2, night3, titleScreen } from "./scenes.ts";
import { buttonState, panelSlice, scoreBox, slotEmpty, slotFilled, tooltip, tooltipPointer, tooltipSlice } from "./ui.ts";

export const ASSETS = join(dirname(fileURLToPath(import.meta.url)), "../out/assets");

export const SUIT_NAMES = ["star", "cog", "candle", "stone"];
export const RANK_NAMES: Record<number, string> = { 11: "page", 12: "bishop", 13: "king", 14: "origin" };

/** Ledger cards: id, file name, plate name, effect, rarity, covenant mark, art. */
export const LEDGER: [string, string, string, string, "common" | "rare" | "legendary", () => number | Img, () => Img][] = [
  ["l1", "star-chart-fragment", "STAR CHART\nFRAGMENT", "STR/FLUSH +12\nOTHERS +1 MULT", "common", () => 0, starChartArt],
  ["l2", "brass-gear", "BRASS GEAR", "COG CARDS\n+16 CHIPS", "common", () => 1, brassGearArt],
  ["l3", "vigil-candle", "VIGIL CANDLE", "+1 MULT, +1\nPER 3 STOKES", "common", () => 2, vigilCandleArt],
  ["l4", "ledger-of-the-dead", "LEDGER OF\nTHE DEAD", "+2 CHIPS PER\nDISCARD", "rare", () => 3, deadLedgerArt],
  ["l5", "mirrored-contract", "MIRRORED\nCONTRACT", "FIRST CARD\nSCORES TWICE", "rare", mirrorMark, mirroredContractArt],
  ["l6", "the-nameless-leaf", "THE NAMELESS\nLEAF", "×2 MULT\n2 EMBERS/FIGHT", "legendary", namelessMark, namelessLeafArt],
];

/** Every asset as [group, file name without extension, image]. */
export function allAssets(): [string, string, Img][] {
  const out: [string, string, Img][] = [];
  const add = (group: string, name: string, img: Img) => out.push([group, name, img]);

  // 1. cards
  for (let s = 0; s < 4; s++) for (let r = 2; r <= 14; r++) add("cards", `${SUIT_NAMES[s]}-${RANK_NAMES[r] ?? r}`, playingCard(s, r));
  add("cards", "back", cardBack());
  for (const seal of SEALS) add("cards", `seal-${seal}`, sealOverlay(seal));

  // 2. ledger
  for (const [id, file, name, effect, rarity, mark, art] of LEDGER) {
    const a = art();
    add("ledger", `${id}-${file}-art`, a);
    add("ledger", `${id}-${file}`, ledgerCard(a, name, effect, rarity, mark()));
  }

  // 3. pages and arcana
  PAGE_NAMES.forEach((n, i) => add("pages", `b${i + 1}-${n}`, pageIcon(i + 1)));
  ARCANA_NAMES.forEach((n, i) => add("arcana", `a${i + 1}-${n}`, arcanaIcon(i + 1)));

  // 4. collectors and wardens
  add("collectors", "minor-collector", minorCollector());
  add("collectors", "major-collector", majorCollector());
  add("wardens", "lighthouse-deacon", lighthouseDeacon());
  add("wardens", "brass-councillor", brassCouncillor());
  add("wardens", "midnight-inspector", midnightInspector());

  // 5. backgrounds
  add("backgrounds", "night-1", night1());
  add("backgrounds", "night-2", night2());
  add("backgrounds", "night-3", night3());
  add("backgrounds", "auction", auctionHall());
  add("backgrounds", "title", titleScreen());

  // 6. ui and icons
  add("ui", "panel-9slice", panelSlice());
  add("ui", "panel-status", panel(150, 232));
  add("ui", "panel-small", panel(120, 60));
  add("ui", "panel-wide", panel(240, 96));
  const buttons: [string, string, "r" | "o" | "m" | "b"][] = [
    ["stoke", "STOKE", "o"],
    ["play", "PLAY", "r"],
    ["discard", "DISCARD", "m"],
    ["blank", "", "b"],
  ];
  for (const [file, label, fill] of buttons)
    for (const st of ["normal", "pressed", "disabled"] as const) add("ui", `button-${file}-${st}`, buttonState(label, fill, st));
  add("ui", "slot-empty", slotEmpty());
  add("ui", "slot-filled", slotFilled());
  add("ui", "box-chips", scoreBox("chips"));
  add("ui", "box-mult", scoreBox("mult"));
  add("ui", "tooltip-9slice", tooltipSlice());
  add("ui", "tooltip-pointer", tooltipPointer());
  add("ui", "tooltip-example", tooltip(120, 30, ["BRASS GEAR", "COG +16 CHIPS"]));

  const hud: [string, (s: 13 | 16) => Img][] = [
    ["embers", embersIcon],
    ["debt", debtIcon2],
    ["hands", handsIcon],
    ["discards", discardsIcon],
    ["due", dueIcon],
    ["settlement", settlementIcon],
  ];
  for (const size of [16, 13] as const) {
    for (const [n, f] of hud) add("icons", `${n}-${size}`, f(size));
    for (const seal of SEALS) add("icons", `seal-${seal}-${size}`, sealIcon(seal, size));
  }
  SUIT_NAMES.forEach((n, i) => add("icons", `suit-${n}-13`, suitIcon(i)));
  add("icons", "covenant-mirror-13", mirrorMark());
  add("icons", "covenant-nameless-13", namelessMark());

  // 7. fx
  emberFrames().forEach((f, i) => add("fx", `ember-${i}`, f));
  smokeFrames().forEach((f, i) => add("fx", `smoke-${i}`, f));
  for (const kind of ["orange", "gold"] as const) for (const size of [32, 64] as const) add("fx", `glow-${kind}-${size}`, glowSprite(size, kind));
  flameFrames().forEach((f, i) => add("fx", `flame-${i}`, f));

  // 8. logo
  add("logo", "embers", embersLogo());
  const [yu, jin] = chineseTitle();
  add("logo", "yu", yu);
  add("logo", "jin", jin);
  add("logo", "yujin", chineseLogo());
  return out;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  rmSync(ASSETS, { recursive: true, force: true });
  const all = allAssets();
  const counts: Record<string, number> = {};
  for (const [group, name, img] of all) {
    mkdirSync(join(ASSETS, group), { recursive: true });
    img.savePng(join(ASSETS, group, `${name}.png`), 1);
    counts[group] = (counts[group] ?? 0) + 1;
  }
  console.log(`${all.length} assets written to ${ASSETS}`);
  for (const [g, n] of Object.entries(counts)) console.log(`  ${g.padEnd(12)} ${n}`);
}
