// Synthesizes the sound effects (16-bit mono WAV) from code: no samples, no licences.
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const RATE = 22050;
const out = join(dirname(fileURLToPath(import.meta.url)), "../public/sfx");
mkdirSync(out, { recursive: true });

let seed = 12345;
const noise = () => {
  seed = (seed * 1103515245 + 12345) & 0x7fffffff;
  return (seed / 0x3fffffff) - 1;
};

function render(seconds, fn) {
  const n = Math.floor(seconds * RATE);
  const data = new Float32Array(n);
  for (let i = 0; i < n; i++) data[i] = fn(i / RATE, i / n);
  return data;
}

function wav(name, data, gain = 0.6) {
  const n = data.length;
  const buf = Buffer.alloc(44 + n * 2);
  buf.write("RIFF", 0); buf.writeUInt32LE(36 + n * 2, 4); buf.write("WAVE", 8);
  buf.write("fmt ", 12); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(RATE, 24); buf.writeUInt32LE(RATE * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34);
  buf.write("data", 36); buf.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) buf.writeInt16LE(Math.max(-1, Math.min(1, data[i] * gain)) * 32767 | 0, 44 + i * 2);
  writeFileSync(join(out, `${name}.wav`), buf);
}

const sq = (f, t) => (Math.sin(2 * Math.PI * f * t) >= 0 ? 1 : -1);
const sine = (f, t) => Math.sin(2 * Math.PI * f * t);
const env = (p, a = 0.02) => (p < a ? p / a : Math.pow(1 - p, 2));

wav("select", render(0.07, (t, p) => sq(880 + 400 * p, t) * env(p) * 0.4));
wav("deselect", render(0.07, (t, p) => sq(700 - 300 * p, t) * env(p) * 0.35));
wav("deal", render(0.09, (t, p) => noise() * env(p, 0.05) * 0.5 * (1 - p)));
wav("chip", render(0.06, (t, p) => (sq(1320, t) * 0.5 + sine(2640, t) * 0.3) * env(p)));
wav("mult", render(0.09, (t, p) => (sq(660 + 660 * p, t) * 0.5) * env(p)));
wav("settle", render(0.5, (t, p) => (sine(392, t) + sine(494, t) + sine(587, t) * (p > 0.15 ? 1 : 0)) * 0.3 * env(p, 0.01)));
wav("stoke", render(0.35, (t, p) => (noise() * 0.6 * (1 - p) + sine(110 + 300 * p, t) * 0.3) * env(p, 0.1)));
wav("coin", render(0.18, (t, p) => sq(p < 0.4 ? 988 : 1319, t) * env(p) * 0.4));
wav("error", render(0.18, (t, p) => sq(110, t) * env(p, 0.01) * 0.4));
wav("clear", render(0.7, (t, p) => { const notes = [523, 659, 784, 1047]; const k = Math.min(3, Math.floor(p * 5)); return sq(notes[k], t) * 0.3 * env(p, 0.01); }));
wav("scrape", render(0.5, (t, p) => (sq(220 - 80 * p, t) * 0.3 + noise() * 0.1) * env(p, 0.01)));
wav("extinguish", render(1.2, (t, p) => (sine(98 - 50 * p, t) * 0.6 + noise() * 0.2 * (1 - p)) * env(p, 0.01)));
wav("shatter", render(0.4, (t, p) => noise() * Math.pow(1 - p, 3) * 0.8 + sine(3000, t) * 0.1 * (1 - p)));
wav("page", render(0.12, (t, p) => (sine(523, t) * 0.4 + sine(1046, t) * 0.2) * env(p)));
console.log("sound effects written to public/sfx");
