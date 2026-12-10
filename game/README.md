English | [中文](README.zh-CN.md)

# Embers · game client

The playable game: React for the menus, PixiJS for the board, GSAP for the animation, Howler for the sounds. The rules are not here: every action goes to the Rust engine (`engine/crates/embers-wasm`) compiled to WebAssembly, and the board only plays back the events the engine returns. The same engine compiles to RISC-V for on-chain verification.

## Run it

```bash
(cd ../engine && cargo build -p embers-wasm --release --target wasm32-unknown-unknown)
npm install
npm run dev
```

`npm run dev` and `npm run build` first copy the engine build and the art atlas into `public/` (`scripts/sync-assets.mjs`). `npm test` plays whole runs through the WebAssembly interface and checks that every tape verifies. `npm run sfx` regenerates the sound effects (synthesized from code).

## What is in it

- Title, Black Ledger (choose up to 3 Ledger cards; the run commission is declared here), the fight board, the Midnight Auction, the result screen, How to play, How it works, Tapes (replay and verify any tape), Settings. English and Chinese.
- Keys in a fight: 1–8 select (in the order shown), Enter play, D discard, S stoke, Esc clear.
- The hand is shown sorted by rank; under the Brass Councillor it keeps the drawn order, because his rule discards the rightmost card.
- Saves to IndexedDB on this device: the collection (stands in for card-token balances), the run in progress (stored as its tape and rebuilt by replay), and up to 40 finished tapes.

## Not connected yet

This build runs offline. The run seed is random instead of coming from a block hash and a run Cell; the collection lives on the device instead of on chain; commission payouts are granted after a local verification of the tape. The Settings switch "own every Ledger card" exists only for testing.

## Layout

| Path | What |
| --- | --- |
| `src/engine.ts` | WebAssembly wrapper (plain C ABI, JSON out, actions in tape encoding) |
| `src/game.ts` | Run controller: apply, animate, save, replay, commission payout |
| `src/pixi/board.ts` | The fight board and its event animations |
| `src/ui/` | React screens and overlays; `Auction.tsx` is the Midnight Auction |
| `src/content.ts`, `src/i18n.ts` | Names and texts in both languages |
| `public/fonts/fusion-pixel-12/` | [Fusion Pixel Font](https://github.com/TakWolf/fusion-pixel-font) 12px, SIL Open Font License 1.1 (`OFL.txt`) |
