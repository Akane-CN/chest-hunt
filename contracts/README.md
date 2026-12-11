English | [中文](README.zh-CN.md)

# Embers · on-chain verifier

`embers-run` is a CKB type script that replays a run's tape on chain with the same Rust engine the browser runs as WebAssembly, and certifies the result in a cell. Anyone can check a result by re-running the same code.

## Deployed on testnet

| | |
| --- | --- |
| Code hash (data hash of the binary) | `0xe70628d2dab44fd507d3550ab83da8576e4c7c1e34f2550e6e6ab51458db8c0c` |
| Hash type | `data2` (CKB-VM v2) |
| Cell dep | `0x42863a7ffbc93978c8206f053cb8d068300d4219f41855154b4e8a5d9a2d30ac` index 0, dep type `code` |
| Rules version | 3 |
| Binary | 42,304 bytes |

The script is referenced by its data hash, not a type id: the code hash names exactly this binary and ruleset, and nobody can swap it. A new ruleset is a new deployment. Record: [deployments/testnet.json](deployments/testnet.json). End-to-end run on testnet: [reports/chain-e2e.json](../reports/chain-e2e.json).

## How a run goes on chain

1. **Open.** A transaction creates a *run cell* with this type and the player's lock. Its data names the rules version, the player's lock hash, the commission and the starting Ledger cards (layout in [`embers-core/src/cells.rs`](../engine/crates/embers-core/src/cells.rs)).
2. **Seed.** The seed is BLAKE2b of the hash of the block that committed the run cell and the run cell's out point (RULES §12). Nobody knows it before the block exists, and the game cannot choose it.
3. **Play.** Off chain, in the browser. Every action is 1–4 bytes on the tape.
4. **Close.** A transaction consumes the run cell and creates one *result cell* of the same type. The tape goes in the witness (`WitnessArgs.input_type`), and the opening block goes in `header_deps`. The script checks:
   - the tape's block hash is the hash of the block that committed the run cell;
   - the tape's out point is the run cell's out point;
   - the tape's rules version and Ledger cards are the run cell's;
   - the whole tape replays legally to the end;
   - the result cell's data is byte for byte what the replay gives: status, fights passed, Embers, Debt, settlement, final state hash and tape hash.
5. **Burn.** Result cells can be consumed with no output of this type, for example by a reward claim, so that each result is paid at most once.

Anything else fails: a run cell cannot disappear without its result, and a result cell cannot be created without closing a run.

## Exit codes

| Code | Meaning |
| --- | --- |
| 1 | syscall error (for example, the opening block missing from `header_deps`) |
| 5 | transaction shape not allowed |
| 6 | invalid run cell data |
| 8 | no tape in the witness |
| 9 | tape cannot be decoded |
| 10 | tape not seeded by the block that committed the run cell |
| 11 | tape seeded by another run cell |
| 12 | tape's Ledger cards or rules version differ from the run cell's |
| 14 | result cell is not what the replay gives |
| 20–25 | replay refused the tape: wrong version, wrong ruleset, bad Ledger cards, illegal action, actions after the end, run unfinished |

## Cost

A whole run replays in about 0.7–1.1 M cycles in the tests; on testnet, closing a cleared 9-fight run took 2.71 M cycles in total, signature check included. The earlier TypeScript engine took about 30 M cycles in ckb-js-vm for the same work.

## Build and test

```bash
(cd embers-run && cargo build --release)   # needs clang and the riscv64imac-unknown-none-elf target
(cd tests && cargo test --release -- --nocapture)
```

The tests run the binary in CKB-VM through ckb-testtool with real transactions: honest closes of whole runs (with cycles), a forged result, a tampered tape, a tape seeded by another block or another run cell, other Ledger cards, a missing header dep, invalid run cells, and burning results.

On-chain scripts in [`scripts/chain/`](../scripts/chain/): `deploy.mts` deploys the binary; `e2e.mts` opens a run on testnet, plays it with the WebAssembly engine, shows that the node refuses a forged result, closes it honestly and reads the result cell back.

Built with rustc 1.97.0 and clang 18; another toolchain may not give a byte-identical binary, so compare the data hash of your build before relying on it.

Build notes: CKB-VM has no atomic instructions, so the script reads the witness through a molecule reader and never clones a `bytes::Bytes` (whose reference count is atomic); the linker drops the unwind tables (`discard.ld`), about 6 KB of capacity.

## Not yet checked on chain

- That the player holds the Ledger cards named in the run cell (planned: check the card tokens in the opening transaction).
- Paying the commission (planned: a reward claim that burns the result cell and releases the card token).
- A player can try a seed offline many times before closing; the result is still exactly what the tape says, but the best line can be searched. Duels on a shared seed and time limits are the planned answer.
