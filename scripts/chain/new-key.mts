// Writes a new random testnet private key to the given file (mode 600), refusing to overwrite.
//   npx tsx scripts/chain/new-key.mts ~/.embers/testnet.key
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

const file = process.argv[2];
if (!file) throw new Error("usage: new-key.mts <file>");
if (existsSync(file)) throw new Error(`${file} exists; not overwriting`);
mkdirSync(dirname(file), { recursive: true });
writeFileSync(file, "0x" + randomBytes(32).toString("hex") + "\n", { mode: 0o600 });
console.log(`wrote ${file}`);
