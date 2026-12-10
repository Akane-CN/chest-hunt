English | [中文](README.zh-CN.md)

# Spike: what does replaying a run on chain cost in ckb-js-vm?

Question: can the game's rules engine be plain TypeScript and still be verified on chain, or must it be Rust?

A representative Balatro-style run engine (`src/engine.ts`: seeded shuffle, hand evaluation, chips × mult with five modifiers, 9 blinds) is bundled into a CKB script (`src/script.ts`) that reads a tape (seed + actions) from its witness, replays the run inside [ckb-js-vm](https://github.com/nervosnetwork/ckb-js-vm) and checks the claimed result. `src/measure.ts` builds the transaction with `ckb-testtool` and counts cycles with its WebAssembly ckb-debugger.

The `ckb-js-vm` binary used is the one shipped in `ckb-testtool@1.0.5`; its SHA-256 `721318de…a8c4` matches `checksums.txt` of the reproducible build.

| Run | Actions | Tape (JSON) | Cycles |
| --- | --- | --- | --- |
| Strong bot, 9 blinds | 11–15 | 0.4–0.6 KB | 29.1–30.9 M |
| Worst case: every blind uses 4 hands + 3 discards | 63 | 2.2 KB | 46.9–47.1 M |

About 6.8 M of that is starting the JavaScript VM. For scale, a published One Hour One Life replay transaction costs about 198 M cycles.

Decision: the rules engine is TypeScript, shared by the browser, headless simulation and on-chain verification. The real engine will have far more card effects; if its worst case grows past a few hundred million cycles, the fallbacks are QuickJS bytecode instead of source, a binary tape instead of JSON, and, last, porting the engine to Rust.

```bash
npm install
npx esbuild --platform=neutral --minify --bundle --external:@ckb-js-std/bindings --target=es2022 src/script.ts --outfile=dist/script.js
npx tsx src/measure.ts dist/script.js
```
