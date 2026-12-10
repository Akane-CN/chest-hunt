// Run controller: owns the engine handle, applies actions, hands events to the
// board for animation, and keeps the local save (collection, tapes, run in progress).

import { sfx, setVolume } from "./audio";
import { PAGES, type Lang } from "./content";
import { A, Engine, ERRORS, fromHex, toHex, type GameEvent, type State } from "./engine";
import { ERROR_TEXT } from "./i18n";
import * as db from "./persist";
import { DEFAULT_PROFILE, useStore, type Commission, type Payout, type Profile, type TapeRecord } from "./store";

export interface Board {
  /** Plays the events of one action; resolves when the animation is done. */
  animate(events: GameEvent[], before: State, after: State, action: number[]): Promise<void>;
  /** Snaps everything to the state without animation. */
  sync(state: State): void;
}

let engine: Engine;
let handle = -1;
let board: Board | null = null;
let replayQueue: number[][] = [];
let replayTimer: number | undefined;

export const getEngine = () => engine;
export const setBoard = (b: Board | null) => (board = b);

const st = () => useStore.getState();

export async function boot() {
  engine = await Engine.load("embers.wasm");
  const profile = { ...DEFAULT_PROFILE, ...((await db.get<Profile>("profile")) ?? {}) };
  const history = (await db.get<TapeRecord[]>("history")) ?? [];
  const saved = await db.get<SavedRun>("current");
  setVolume(profile.volume);
  st().set({ profile, history, hasSaved: !!saved, screen: "title" });
}

export async function saveProfile(p: Partial<Profile>) {
  st().setProfile(p);
  if (p.volume !== undefined) setVolume(p.volume);
  await db.set("profile", st().profile);
}

type SavedRun = { hex: string; loadout: number[]; commission: Commission | null };

function random(n: number) {
  const b = new Uint8Array(n);
  crypto.getRandomValues(b);
  return b;
}

/** Declares the commission for the next run: a Ledger card, Common 70% / Rare 25% / Legendary 5%. */
export function drawCommission(): Commission {
  const r = random(2);
  const roll = r[0] % 100;
  if (roll < 70) return { card: r[1] % 3 };
  if (roll < 95) return { card: 3 + (r[1] % 2) };
  return { card: 5 };
}

function begin(blockHash: Uint8Array, outPoint: Uint8Array, loadout: number[]) {
  if (handle >= 0) engine.drop(handle);
  handle = engine.newRun(blockHash, outPoint, loadout);
  if (handle < 0) throw new Error("bad loadout");
  engine.events(handle);
}

export function newRun(loadout: number[], commission: Commission | null) {
  stopReplay();
  // Off chain the seed source is random; on chain it is the run-opening block hash and the run Cell's out point.
  begin(random(32), random(36), loadout);
  const state = engine.state(handle);
  st().set({ run: { mode: "play", loadout, commission }, state, selected: [], preview: null, busy: false, result: null, modal: null });
  persistCurrent();
  st().go("game");
}

function rebuild(hex: string): { actions: number[][]; loadout: number[] } | null {
  const tape = engine.decodeTape(fromHex(hex));
  if ("error" in tape) return null;
  begin(fromHex(tape.block_hash), fromHex(tape.out_point), tape.loadout);
  return { actions: tape.actions, loadout: tape.loadout };
}

export async function continueRun() {
  const saved = await db.get<SavedRun>("current");
  if (!saved) return;
  const t = rebuild(saved.hex);
  if (!t) return;
  for (const a of t.actions) engine.apply(handle, a);
  engine.events(handle);
  st().set({ run: { mode: "play", loadout: saved.loadout, commission: saved.commission }, state: engine.state(handle), selected: [], preview: null, busy: false, modal: null });
  st().go("game");
}

function persistCurrent() {
  const run = st().run;
  if (!run || run.mode !== "play") return;
  const saved: SavedRun = { hex: toHex(engine.tape(handle)), loadout: run.loadout, commission: run.commission };
  void db.set("current", saved);
  st().set({ hasSaved: true });
}

export function errorText(code: number, l: Lang) {
  return ERROR_TEXT[ERRORS[code] ?? "undecodable"][l];
}

/** Applies one action with animation. Returns the engine code (0 = ok). */
export async function act(action: number[]): Promise<number> {
  const s = st();
  if (s.busy || !s.state || handle < 0) return -1;
  const before = s.state;
  const code = engine.apply(handle, action);
  if (code !== 0) {
    sfx("error");
    s.notify(errorText(code, s.profile.lang), "error");
    return code;
  }
  const events = engine.events(handle);
  const after = engine.state(handle);
  s.set({ busy: true, selected: [], preview: null, tooltip: null });
  persistCurrent();
  try {
    if (board) await board.animate(events, before, after, action);
  } finally {
    st().set({ state: after, busy: false });
    board?.sync(after);
  }
  if (after.phase === "ended") await finish();
  return 0;
}

/** Checks a selection without playing it. */
export function updatePreview(selected: number[]) {
  if (handle < 0 || !selected.length) return st().set({ preview: null });
  st().set({ preview: engine.preview(handle, mask(selected)) });
}

export const mask = (positions: number[]) => positions.reduce((m, p) => m | (1 << p), 0);

export function toggleSelect(pos: number) {
  const s = st();
  if (s.busy || s.run?.mode !== "play" || s.state?.phase !== "fight") return;
  let selected = s.selected.includes(pos) ? s.selected.filter((p) => p !== pos) : [...s.selected, pos].sort((a, b) => a - b);
  if (selected.length > 5) {
    sfx("error");
    return;
  }
  sfx(selected.length > s.selected.length ? "select" : "deselect");
  s.set({ selected });
  updatePreview(selected);
}

export const clearSelection = () => {
  st().set({ selected: [], preview: null });
};

export const play = () => act(A.play(mask(st().selected)));
export const discard = () => act(A.discard(mask(st().selected)));

export async function concede() {
  st().set({ modal: null });
  await act(A.concede());
}

// ------------------------------------------------------------------ end of run

function payoutFor(r: { status: string; debt: number; fights_passed: number }, commission: Commission | null, hashHex: string): Payout {
  if (!commission) return { kind: "none" };
  if (r.status === "cleared") {
    if (r.debt === 0) return { kind: "card", card: commission.card, tier: "full" };
    const pick = parseInt(hashHex.slice(0, 2), 16);
    const rarity = PAGES[commission.card].rarity;
    if (rarity === "legendary") return { kind: "card", card: 3 + (pick % 2), tier: "lower" };
    if (rarity === "rare") return { kind: "card", card: pick % 3, tier: "lower" };
    return { kind: "shards", n: 3 };
  }
  const nights = Math.floor(r.fights_passed / 3);
  return nights > 0 ? { kind: "shards", n: nights } : { kind: "none" };
}

async function finish() {
  const s = st();
  const run = s.run;
  const result = engine.result(handle);
  if (!run || !result) return;
  if (run.mode === "replay") {
    stopReplay();
    return;
  }
  const hex = toHex(engine.tape(handle));
  const payout = payoutFor(result, run.commission, result.state_hash);
  const record: TapeRecord = {
    id: result.state_hash.slice(0, 16),
    date: Date.now(),
    hex,
    status: result.status,
    fights_passed: result.fights_passed,
    total_settlement: result.total_settlement,
    embers: result.embers,
    debt: result.debt,
    state_hash: result.state_hash,
    loadout: run.loadout,
    commission: run.commission,
    payout,
  };
  // The payout is only granted once the tape verifies, as the chain would require.
  const check = engine.verifyTape(engine.tape(handle));
  if (check.ok && check.state_hash === result.state_hash) {
    const p = st().profile;
    if (payout.kind === "card") {
      const collection = [...p.collection];
      collection[payout.card] += 1;
      await saveProfile({ collection });
    } else if (payout.kind === "shards") {
      await saveProfile({ shards: p.shards + payout.n });
    }
  }
  const history = [record, ...st().history].slice(0, 40);
  await db.set("history", history);
  await db.del("current");
  sfx(result.status === "cleared" ? "clear" : "extinguish");
  st().set({ history, hasSaved: false, result: record });
  setTimeout(() => st().go("result"), 900);
}

export async function craft() {
  const p = st().profile;
  if (p.shards < 5) return;
  const card = random(1)[0] % 3;
  const collection = [...p.collection];
  collection[card] += 1;
  await saveProfile({ shards: p.shards - 5, collection });
  sfx("coin");
  return card;
}

export async function eraseSave() {
  await db.del("profile");
  await db.del("history");
  await db.del("current");
  st().set({ profile: { ...DEFAULT_PROFILE }, history: [], hasSaved: false });
}

export async function deleteTape(id: string) {
  const history = st().history.filter((h) => h.id !== id);
  await db.set("history", history);
  st().set({ history });
}

// ---------------------------------------------------------------------- replay

export function startReplay(hex: string) {
  stopReplay();
  const t = rebuild(hex);
  if (!t) return false;
  replayQueue = t.actions;
  st().set({
    run: { mode: "replay", loadout: t.loadout, commission: null, actionsTotal: t.actions.length, actionIndex: 0 },
    state: engine.state(handle),
    selected: [],
    preview: null,
    busy: false,
    replayPaused: false,
    modal: null,
  });
  st().go("game");
  scheduleReplay(900);
  return true;
}

function scheduleReplay(ms: number) {
  clearTimeout(replayTimer);
  replayTimer = window.setTimeout(replayStep, ms / st().profile.speed);
}

export async function replayStep(manual = false) {
  const s = st();
  if (!s.run || s.run.mode !== "replay") return;
  if (s.busy) return;
  if (s.replayPaused && !manual) return;
  const action = replayQueue.shift();
  if (!action) return;
  // Show what the player selected before the cards move.
  if (action[0] === 0x01 || action[0] === 0x02) {
    const selected = [0, 1, 2, 3, 4, 5, 6, 7].filter((i) => action[1] & (1 << i));
    s.set({ selected });
    updatePreview(action[0] === 0x01 ? selected : []);
    await new Promise((r) => setTimeout(r, 650 / s.profile.speed));
    st().set({ selected: [] });
  }
  const run = st().run!;
  st().set({ run: { ...run, actionIndex: (run.actionIndex ?? 0) + 1 } });
  await act(action);
  if (replayQueue.length && !st().replayPaused) scheduleReplay(action[0] >= 0x10 && action[0] < 0x20 ? 700 : 450);
}

export function setReplayPaused(paused: boolean) {
  st().set({ replayPaused: paused });
  if (!paused) scheduleReplay(100);
}

export function stopReplay() {
  clearTimeout(replayTimer);
  replayQueue = [];
}

export function exitRun() {
  stopReplay();
  st().set({ modal: null, selected: [], preview: null });
  st().go("title");
}

export function verifyHex(hex: string) {
  const bytes = fromHex(hex);
  return { decoded: engine.decodeTape(bytes), verdict: engine.verifyTape(bytes), size: bytes.length };
}

export function currentTape(): Uint8Array | null {
  return handle >= 0 ? engine.tape(handle) : null;
}

/** Preview of any mask (used by the play-testing bot). */
export const previewMask = (m: number) => (handle >= 0 ? engine.preview(handle, m) : null);
