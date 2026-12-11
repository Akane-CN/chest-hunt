English | [中文](README.zh-CN.md)

# Chest Hunt

> **The project has been renamed Embers (余烬).** This repository was originally called chest-hunt. "Chest Hunt" validated the underlying mechanism: a new player can receive a Fiber payment without any preparation, and money nobody claims is refunded automatically. The actual competition entry is the deck-building game *Embers*, built on the same mechanism; see [docs/RULES.md](docs/RULES.md) for its rules, [game/](game/) for the playable client and [engine/](engine/) for the Rust rules engine and [contracts/](contracts/README.md) for the on-chain scripts: tape verification, Ledger card tokens and commission payouts (deployed on testnet). The rest of this page describes the Chest Hunt stage and is kept as a demonstration of the mechanism.

**The official side slips an unopened chest into your hands: you need nothing in advance, no CKB and no Fiber channel, and opening it pays you for real; leave it unopened and the chest flies back to the official treasury when it expires.**

A treasure hunt running on the CKB testnet that shows one capability of [Fiber Network](https://github.com/nervosnetwork/fiber): **paying a newcomer who has prepared nothing, with unclaimed money automatically refunded along the original path, and no custodian in between.**

> Testnet CKB only; the tokens have no value. This is not an airdrop and you cannot earn money from it.

## Take a look

[**3-minute recording**](reports/demo/chest-hunt-demo.mp4): a new player with nothing prepared opens one chest, leaves another alone, and watches it fly back to the official treasury. Everything runs on the CKB testnet with real Fiber nodes; the yellow line at the bottom is a live readout of the treasury channel. For the recording the countdown was shortened to 7 minutes, and the waiting parts are sped up 20×.

![Storyboard of the recording](reports/demo/storyboard.png)

## Status

An online hackathon entry, deadline 2026-12-15, developed in public.

- [x] Day 1: Fiber nodes, on-chain claim and refund on expiry working on testnet; a minimal "find a chest → official payment → open it on the web page" working ([devlog](docs/devlog/2026-12-08.md))
- [x] Day 2: fiber-claim-cell installable from GitHub; first player page, with entering a chest code and clicking Open both working on the real page ([devlog](docs/devlog/2026-12-09.md))
- [x] Day 3: recording of the full experience (opening, flying back) ([devlog](docs/devlog/2026-12-10.md))
- [ ] Three kinds of chests, invitations, site-wide feed, leaderboard, data page
- [ ] Public URL to try it

Requirements and plan: [docs/PRD.md](docs/PRD.md).

## How it works

1. The player opens the web page; the browser generates a wallet locally, signs once, and registers with the LSP to be able to receive payments.
2. The player finds a chest code; the game service asks the LSP for a **hold invoice** addressed to that player, and the treasury node pays it. The money is locked in the channel and not yet actually handed over.
3. The player has no channel, so the LSP locks the money into an on-chain **claim cell** that only that player can claim.
4. Opening: the player page submits a claim transaction on chain, with no signature and without the player holding any CKB. The preimage revealed by the claim lets the LSP settle with the treasury.
5. Nobody opens it: the claim cell expires back to the LSP, the LSP cancels the invoice, and the treasury's payment is refunded along the original path.

## Reused vs. new

| Part | Source |
| --- | --- |
| Claim cell lock script, LSP module, claim and verification logic, testnet node scripts | npm dependency [fiber-claim-cell](https://github.com/Akane-CN/fiber-claim-cell), installed directly from GitHub at a pinned commit (see [package.json](package.json)) |
| Game service (chests, redemption, and hosting the player page) | This repository, [server/](server/), new during the competition |
| Player page (local wallet, entering chest codes, opening chests) | This repository, [web/](web/), new during the competition |
| End-to-end scripts, channel capacity test | This repository, [scripts/](scripts/), new during the competition |
| Chest UI, three kinds of chests, invitations, data page | New during the competition (in progress) |

## Run locally

Requirements: Node.js 22, Rust (to build the Fiber node), Playwright Chromium available globally, and a private key holding testnet CKB ([faucet](https://faucet.nervos.org); the first run needs about 3,000 CKB).

```bash
git clone https://github.com/Akane-CN/embers
```

```bash
cd embers && npm install
```

`npm install` installs fiber-claim-cell from GitHub and builds it on the spot.

Build the Fiber node (v0.10.1):

```bash
git clone --branch v0.10.1 https://github.com/nervosnetwork/fiber && (cd fiber && cargo build --release -p fiber-bin)
```

Run end to end:

```bash
TESTNET_PRIVATE_KEY=0x... NODE_USE_ENV_PROXY=1 FNN_BIN=/path/to/fiber/target/release/fnn FNN_CONFIG_TEMPLATE=/path/to/fiber/config/testnet/config.yml npm run e2e:local
```

The script starts Fiber nodes on the local machine and opens channels on testnet (state is kept in `FIBER_E2E_DIR`, default `/home/user/.fiber-e2e`, and reused afterwards), then builds the player page and uses a headless browser to play a brand-new player: enter a chest code, wait for the chest to be ready, click Open. The report is written to `reports/e2e-local.json`. `NODE_USE_ENV_PROXY=1` is only needed in environments that reach the internet through a proxy.

## Limitations

- Testnet only; the fiber-claim-cell lock script and LSP module have only had an internal review, with no third-party audit. Do not use them on mainnet.
- During the competition both the official treasury and the LSP are run by us, for demonstration only. In a real deployment the LSP should be provided by Fiber's official hosted LSP or another operator.

## License

[Apache License 2.0](LICENSE).
