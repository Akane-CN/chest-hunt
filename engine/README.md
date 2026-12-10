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

## First balance numbers (rules v0.2, 1,000 runs per row)

| Bot | Ledger cards | Clear rate | Avg fights passed | Avg actions |
| --- | --- | --- | --- | --- |
| greedy | none | 1.3% | 7.10 | 56 |
| greedy | L1 L2 L3 | 71.0% | 8.64 | 58 |
| greedy | L4 L5 L6 | 99.9% | 9.00 | 52 |
| greedy + stoke | none | 0.0% | 6.47 | 70 |
| greedy + stoke | L1 L2 L3 | 100.0% | 9.00 | 75 |
| greedy + stoke + shop | none | 98.6% | 8.98 | 53 |
| greedy + stoke + shop | L4 L5 L6 | 100.0% | 9.00 | 46 |

Far from the targets in RULES §15 (35–55% without Ledger cards, +15–25 points with three): Ledger cards and Borrowed pages are much too strong, and the later Dues too low. Tuning is next.
