// Copies the engine build and the art outputs into public/.
//
// The engine (public/embers.wasm) is committed, so the UI runs with Node alone.
// When a fresh build exists in ../engine/target, it replaces the committed one:
//   (cd ../engine && cargo build -p embers-wasm --release --target wasm32-unknown-unknown)
// After changing the engine, build it, run `npm run sync` and commit public/embers.wasm.
import { copyFileSync, existsSync, mkdirSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");
const pub = join(root, "public");
const wasm = join(root, "../engine/target/wasm32-unknown-unknown/release/embers_wasm.wasm");
const art = join(root, "../art/out");

mkdirSync(join(pub, "bg"), { recursive: true });
if (existsSync(wasm)) {
  copyFileSync(wasm, join(pub, "embers.wasm"));
  console.log("engine: fresh build from ../engine/target");
} else if (existsSync(join(pub, "embers.wasm"))) {
  console.log("engine: the committed public/embers.wasm (no local Rust build)");
} else {
  console.error("no engine: build it with (cd ../engine && cargo build -p embers-wasm --release --target wasm32-unknown-unknown)");
  process.exit(1);
}
copyFileSync(join(art, "atlas.png"), join(pub, "atlas.png"));
copyFileSync(join(art, "atlas.json"), join(pub, "atlas.json"));
for (const f of readdirSync(join(art, "assets/backgrounds"))) copyFileSync(join(art, "assets/backgrounds", f), join(pub, "bg", f));
console.log("synced engine and art into public/");
