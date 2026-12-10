// Copies the engine build and the art outputs into public/.
// Build the engine first: (cd ../engine && cargo build -p embers-wasm --release --target wasm32-unknown-unknown)
import { copyFileSync, existsSync, mkdirSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");
const pub = join(root, "public");
const wasm = join(root, "../engine/target/wasm32-unknown-unknown/release/embers_wasm.wasm");
const art = join(root, "../art/out");

if (!existsSync(wasm)) {
  console.error("engine not built: (cd ../engine && cargo build -p embers-wasm --release --target wasm32-unknown-unknown)");
  process.exit(1);
}
mkdirSync(join(pub, "bg"), { recursive: true });
copyFileSync(wasm, join(pub, "embers.wasm"));
copyFileSync(join(art, "atlas.png"), join(pub, "atlas.png"));
copyFileSync(join(art, "atlas.json"), join(pub, "atlas.json"));
for (const f of readdirSync(join(art, "assets/backgrounds"))) copyFileSync(join(art, "assets/backgrounds", f), join(pub, "bg", f));
console.log("synced engine and art into public/");
