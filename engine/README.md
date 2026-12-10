English | [中文](README.zh-CN.md)

# Embers rules engine

The rules of [docs/RULES.md](../docs/RULES.md) as a deterministic Rust library: `no_std` + `alloc`, integers only, no clock, no ambient randomness. The same tape gives the same result in the browser (WebAssembly), the simulator (native) and on chain (RISC-V in CKB-VM).

| Crate | What |
| --- | --- |
| `crates/embers-core` | The engine: cards and hand evaluation, the run state machine, RNG streams, tape encoding and replay |
| `crates/embers-sim` | Headless batch simulation with simple bots, for balancing |

Planned: `embers-wasm` (bindings for the game), and the on-chain verifier script.

```bash
cargo test -p embers-core
```

```bash
cargo build -p embers-core --release --target riscv64imac-unknown-none-elf
```

```bash
cargo build -p embers-core --release --target wasm32-unknown-unknown
```

```bash
cargo run -p embers-sim --release -- 1000
```

## Balance (rules v0.3, 2,000 runs per row)

The competent bot plays the best hand, discards weak hands, Stokes when short and buys Borrowed pages at the auction.

| Bot | Ledger cards | Clear rate |
| --- | --- | --- |
| competent | none | 52.0% |
| competent | L1 L2 L3 | 77.6% |
| competent | L4 L5 L6 | 79.8% |
| greedy (no Stoke, no auction) | none | 0.0% |

Targets (RULES §15): 40–60% without Ledger cards, +15–25 points with three. Per-card effect, the per-fight death and scrape rates, and the limits of these bots are in RULES §15; `SINGLE=1 cargo run -p embers-sim --release -- 2000` prints the per-card table.

How it got here: rules v0.2 gave 1.3% for a greedy bot but about 99% as soon as a bot used the auction or carried Ledger cards. Seven rounds of changes followed; the list is in RULES §17.
