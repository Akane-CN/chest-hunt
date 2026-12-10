import { Howl, Howler } from "howler";

export const SFX = ["select", "deselect", "deal", "chip", "mult", "settle", "stoke", "coin", "error", "clear", "scrape", "extinguish", "shatter", "page"] as const;
export type Sfx = (typeof SFX)[number];

const sounds = new Map<Sfx, Howl>();

export function initAudio() {
  for (const name of SFX) sounds.set(name, new Howl({ src: [`sfx/${name}.wav`], preload: true }));
}

export function setVolume(v: number) {
  Howler.volume(v);
}

/** Plays a sound; `pitch` > 1 raises it (used to climb through a scoring sequence). */
export function sfx(name: Sfx, pitch = 1) {
  const s = sounds.get(name);
  if (!s) return;
  const id = s.play();
  if (pitch !== 1) s.rate(pitch, id);
}
