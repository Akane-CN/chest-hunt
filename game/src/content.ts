// Names, texts and sprite keys for everything the engine refers to by number.
// Numbers in the texts follow docs/RULES.md v0.3.

export type Lang = "en" | "zh";
export type T = { en: string; zh: string };

export const SUITS = ["star", "cog", "candle", "stone"] as const;
export const SUIT_NAMES: T[] = [
  { en: "Star", zh: "星" },
  { en: "Cog", zh: "齿" },
  { en: "Candle", zh: "烛" },
  { en: "Stone", zh: "碑" },
];
export const SUIT_COLOR = ["#78638F", "#BA9255", "#A83F42", "#568C7C"];

export function rankKey(rank: number): string {
  return rank <= 10 ? String(rank) : ["page", "bishop", "king", "origin"][rank - 11];
}
export function rankLabel(rank: number, lang: Lang): string {
  if (rank <= 10) return String(rank);
  return lang === "zh" ? ["侍从", "主教", "君主", "原火"][rank - 11] : ["Page", "Bishop", "King", "Origin"][rank - 11];
}
export const cardKey = (suit: number, rank: number) => `cards/${SUITS[suit]}-${rankKey(rank)}.png`;
export const SEAL_KEYS = ["", "seal-ember", "seal-copper", "seal-glass", "seal-wax"];
export const SEALS: T[] = [
  { en: "", zh: "" },
  { en: "Ember Seal: +4 Mult when scored", zh: "余烬印：计分时 +4 倍率" },
  { en: "Copper Seal: +30 Chips when scored", zh: "铜铸印：计分时 +30 筹码" },
  { en: "Glass Seal: ×1.5 Mult when scored; 1 in 4 shatters", zh: "玻璃印：计分时 ×1.5 倍率；1/4 概率碎裂" },
  { en: "Wax Seal: +1 Ember if still in hand when the fight ends", zh: "蜡封：本场结束时仍在手牌中 +1 余烬" },
];

export const HAND_TYPES: Record<string, T> = {
  high_card: { en: "High card", zh: "散牌" },
  pair: { en: "Pair", zh: "一对" },
  two_pair: { en: "Two pair", zh: "两对" },
  three: { en: "Three of a kind", zh: "三条" },
  straight: { en: "Straight", zh: "顺子" },
  flush: { en: "Flush", zh: "同印" },
  full_house: { en: "Full house", zh: "葫芦" },
  four: { en: "Four of a kind", zh: "四条" },
  straight_flush: { en: "Straight flush", zh: "同印顺" },
};
export const HAND_ORDER = ["high_card", "pair", "two_pair", "three", "straight", "flush", "full_house", "four", "straight_flush"];

export type Rarity = "common" | "rare" | "legendary";
export type PageInfo = { key: string; art: string; name: T; text: T; rarity: Rarity; ledger: boolean; price: number };

// Ids 0–5 are Ledger cards (on-chain), 6–13 Borrowed pages.
export const PAGES: PageInfo[] = [
  {
    key: "ledger/l1-star-chart-fragment.png",
    art: "ledger/l1-star-chart-fragment-art.png",
    name: { en: "Star Chart Fragment", zh: "星图残页" },
    text: { en: "Straight, Flush or Straight flush: +12 Mult; any other hand: +1 Mult", zh: "顺子、同印或同印顺：+12 倍率；其他牌型：+1 倍率" },
    rarity: "common",
    ledger: true,
    price: 0,
  },
  {
    key: "ledger/l2-brass-gear.png",
    art: "ledger/l2-brass-gear-art.png",
    name: { en: "Brass Gear", zh: "黄铜齿轮" },
    text: { en: "Each scoring Cog card: +16 Chips", zh: "每张计分的「齿」牌：+16 筹码" },
    rarity: "common",
    ledger: true,
    price: 0,
  },
  {
    key: "ledger/l3-vigil-candle.png",
    art: "ledger/l3-vigil-candle-art.png",
    name: { en: "Vigil Candle", zh: "守夜血烛" },
    text: { en: "+1 Mult, plus +1 Mult per 3 Stokes so far this run", zh: "+1 倍率；本局每累计燃烧 3 次再 +1 倍率" },
    rarity: "common",
    ledger: true,
    price: 0,
  },
  {
    key: "ledger/l4-ledger-of-the-dead.png",
    art: "ledger/l4-ledger-of-the-dead-art.png",
    name: { en: "Ledger of the Dead", zh: "亡者账簿" },
    text: { en: "+2 Chips per card discarded this fight", zh: "本场每弃掉 1 张牌：+2 筹码" },
    rarity: "rare",
    ledger: true,
    price: 0,
  },
  {
    key: "ledger/l5-mirrored-contract.png",
    art: "ledger/l5-mirrored-contract-art.png",
    name: { en: "Mirrored Contract", zh: "镜中契约" },
    text: { en: "The first scoring card scores twice", zh: "第一张计分牌额外触发 1 次" },
    rarity: "rare",
    ledger: true,
    price: 0,
  },
  {
    key: "ledger/l6-the-nameless-leaf.png",
    art: "ledger/l6-the-nameless-leaf-art.png",
    name: { en: "The Nameless Leaf", zh: "空名之页" },
    text: { en: "×2 Mult; pay 2 Embers at the start of every fight", zh: "×2 倍率；每场讨债开始时支付 2 余烬" },
    rarity: "legendary",
    ledger: true,
    price: 0,
  },
  { key: "pages/b1-soot-stained-folio.png", art: "pages/b1-soot-stained-folio.png", name: { en: "Soot-Stained Folio", zh: "煤烟账页" }, text: { en: "+3 Mult", zh: "+3 倍率" }, rarity: "common", ledger: false, price: 5 },
  { key: "pages/b2-railway-timetable.png", art: "pages/b2-railway-timetable.png", name: { en: "Railway Timetable", zh: "列车时刻表" }, text: { en: "Two pair or Full house: +30 Chips", zh: "两对或葫芦：+30 筹码" }, rarity: "common", ledger: false, price: 5 },
  { key: "pages/b3-pawn-ticket.png", art: "pages/b3-pawn-ticket.png", name: { en: "Pawn Ticket", zh: "典当票" }, text: { en: "+2 Mult per discard left this fight", zh: "本场每剩 1 次弃牌：+2 倍率" }, rarity: "common", ledger: false, price: 5 },
  { key: "pages/b4-fog-city-star-chart.png", art: "pages/b4-fog-city-star-chart.png", name: { en: "Fog City Star Chart", zh: "雾都星图" }, text: { en: "Each scoring Star card: +3 Mult", zh: "每张计分的「星」牌：+3 倍率" }, rarity: "common", ledger: false, price: 6 },
  { key: "pages/b5-candle-tears.png", art: "pages/b5-candle-tears.png", name: { en: "Candle Tears", zh: "烛泪" }, text: { en: "Each scoring Candle card: ×1.15 Mult", zh: "每张计分的「烛」牌：×1.15 倍率" }, rarity: "rare", ledger: false, price: 7 },
  { key: "pages/b6-clockwork-eye.png", art: "pages/b6-clockwork-eye.png", name: { en: "Clockwork Eye", zh: "机械义眼" }, text: { en: "Each scoring Bishop or King: +15 Chips, +2 Mult", zh: "每张计分的主教或君主：+15 筹码、+2 倍率" }, rarity: "rare", ledger: false, price: 7 },
  { key: "pages/b7-graveyard-bell.png", art: "pages/b7-graveyard-bell.png", name: { en: "Graveyard Bell", zh: "墓园铃" }, text: { en: "When 5 cards are played: ×1.3 Mult", zh: "打出 5 张牌时：×1.3 倍率" }, rarity: "rare", ledger: false, price: 7 },
  { key: "pages/b8-midnight-deed.png", art: "pages/b8-midnight-deed.png", name: { en: "Midnight Deed", zh: "午夜契据" }, text: { en: "+1 Mult per 8 Embers you hold", zh: "当前每持有 8 余烬：+1 倍率" }, rarity: "rare", ledger: false, price: 8 },
];

export type ArcanaInfo = { key: string; name: T; text: T; price: number; target: "hand_type" | "cards_suit" | "cards2" | "card1" | "none"; inFightOnly: boolean };
export const ARCANA: ArcanaInfo[] = [
  { key: "arcana/a1-star-chart.png", name: { en: "Star Chart", zh: "星图" }, text: { en: "Level up a hand type of your choice", zh: "指定一种牌型升 1 级" }, price: 3, target: "hand_type", inFightOnly: false },
  { key: "arcana/a2-turned-mark.png", name: { en: "Turned Mark", zh: "改印" }, text: { en: "Change up to 2 selected cards to a suit of your choice", zh: "至多 2 张选中的手牌改为指定印记" }, price: 3, target: "cards_suit", inFightOnly: true },
  { key: "arcana/a3-pyre.png", name: { en: "Pyre", zh: "焚页" }, text: { en: "Remove up to 2 selected cards from your deck for good", zh: "至多 2 张选中的手牌从牌组中永久移除" }, price: 3, target: "cards2", inFightOnly: true },
  { key: "arcana/a4-echo.png", name: { en: "Echo", zh: "回响" }, text: { en: "Add a copy of 1 selected card (with its seal) to your deck", zh: "复制 1 张选中的手牌（含印封）加入牌组" }, price: 4, target: "card1", inFightOnly: true },
  { key: "arcana/a5-seal-forge.png", name: { en: "Seal Forge", zh: "铸印" }, text: { en: "Put a random seal on 1 selected card", zh: "给 1 张选中的手牌加上随机印封" }, price: 4, target: "card1", inFightOnly: true },
  { key: "arcana/a6-writ-of-discharge.png", name: { en: "Writ of Discharge", zh: "清偿令" }, text: { en: "Pay off 3 Debt", zh: "债务 −3" }, price: 3, target: "none", inFightOnly: false },
];

export type CollectorInfo = { key: string; name: T; rule: T };
export const COLLECTORS: Record<string, CollectorInfo> = {
  minor: { key: "collectors/minor-collector.png", name: { en: "Minor Collector", zh: "小讨债人" }, rule: { en: "No special rule", zh: "无特殊规则" } },
  major: { key: "collectors/major-collector.png", name: { en: "Major Collector", zh: "大讨债人" }, rule: { en: "No special rule", zh: "无特殊规则" } },
  warden0: {
    key: "wardens/lighthouse-deacon.png",
    name: { en: "The Lighthouse Deacon", zh: "灯塔执事" },
    rule: { en: "Stone cards score 0 Chips", zh: "「碑」牌计分时筹码为 0" },
  },
  warden1: {
    key: "wardens/brass-councillor.png",
    name: { en: "The Brass Councillor", zh: "黄铜议员" },
    rule: { en: "After each play, your rightmost card is discarded", zh: "每次出牌后，最右边的手牌被弃掉" },
  },
  warden2: {
    key: "wardens/midnight-inspector.png",
    name: { en: "The Midnight Inspector", zh: "午夜巡察官" },
    rule: { en: "Every play must be 5 cards; Stoke costs 1 more", zh: "每次必须打出 5 张；燃烧费用 +1" },
  },
};
export const collectorId = (kind: string, warden: number) => (kind === "warden" ? `warden${warden}` : kind);

export const NIGHT_NAMES: T[] = [
  { en: "Night 1 · Dusk", zh: "第一夜 · 黄昏" },
  { en: "Night 2 · Rain", zh: "第二夜 · 雨夜" },
  { en: "Night 3 · Midnight", zh: "第三夜 · 午夜" },
];

export const tr = (t: T, lang: Lang) => t[lang];
