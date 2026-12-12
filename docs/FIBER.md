English | [中文](FIBER.zh-CN.md)

# Fiber bounties

A run recorded on chain earns two rewards:
- **The Ledger card or shards** are minted on L1 by the keyless mint lock, as before.
- **A CKB bounty** is paid over [Fiber](https://github.com/nervosnetwork/fiber) by the game's operator.

The bounty reaches every player:
- **With a Fiber node and a channel to the LSP:** in seconds, over the channel.
- **Without one:** on L1. This includes players with no node, no channel or no CKB at all.
- **Unclaimed:** it returns to the operator.

**Videos.**
- [Operation demo](../reports/demo/embers-fiber-demo.mp4), 3 min 30 s: the real page on testnet, with all three endings.
- [How it works](../reports/demo/embers-fiber-explainer.mp4), 1 min 55 s: an animation of the protocol.

Both have Chinese and English captions.

## Who runs what

| Part | Who | What it is |
| --- | --- | --- |
| The game | static site (GitHub Pages) | Unchanged. It calls the operator API only to ask for a bounty |
| Operator API | the game's operator | [operator/](../operator/): checks a result on chain, then pays from the operator's node |
| Operator Fiber node | the game's operator | Pays bounties; has a channel to the LSP |
| LSP | the operator or a third party | An always-online Fiber node running the [fiber-claim-cell](https://github.com/Akane-CN/fiber-claim-cell) LSP module (RFC 0001: async receive) |
| Player | browser + wallet; a Fiber node is optional | Holds the preimages; claims on L1 or receives over a channel |

## The flow

1. **Register (once per wallet).**
   - The wallet signs one message. From that signature, the page derives a pool of preimages `r` that never leave the player.
   - The page gives their hashes `H` to the LSP, with the player's L1 lock.
   - It also gives the player's Fiber node, if the page can reach one.
2. **Record a run.** `embers-run` replays the tape on chain, and the result cell names the player's lock.
3. **Ask for the bounty.**
   - The page sends `POST /api/bounty` with the result's out point, its receiver id and its `auth_hash`.
   - The operator reads the result cell back from the chain. It checks that the output's type is `embers-run` and waits for 3 confirmations.
   - It recomputes `receiver_id = sha256(player lock hash ‖ auth_hash)`. This is the LSP's own derivation, so the receiver can only pay the lock that played the run.
   - It then pays an LSP hold invoice for one of the player's `H`.
   - Each result is paid once.
4. **The LSP holds the payment.** Without `r`, nobody can settle it.
   - **Path A.** The player's node is reachable.
     - The page asks it for an invoice with the same `H`, and the LSP forwards the payment over their channel.
     - The node settles with `r`, `r` flows back to the operator, and the payment completes.
     - On testnet this took about 6 seconds.
   - **Path B.** There is no node, or the player is offline.
     - The LSP locks the bounty, less its fee, in a claim cell (`async-claim-lock`) that can only pay the player's lock, or return to the LSP after expiry.
     - The page reads the cell back from the chain before trusting it.
     - **Claim** spends only that cell and pays its fee from it: no signature, and no CKB of the player's own.
     - The claim reveals `r` on chain; the LSP reads it and settles with the operator.
   - **Unclaimed.** The LSP takes the expired cell back, then cancels the held payment, and it returns to the operator's node.
     - The page stops offering the claim close to expiry, so it never races the refund.

```mermaid
flowchart LR
    O["Operator node"] -- "hold invoice for H" --> L["LSP holds it"]
    L -- "player's node online (A)" --> N["player's channel"]
    L -- "no node / offline (B)" --> C["claim cell on L1"]
    C -- "claim with r, no signature" --> P["player's L1 address"]
    C -- "expiry" --> R["back to the LSP; payment cancelled → operator"]
```

## On testnet

All with real Fiber nodes (fnn v0.10.1, operator → LSP → player node) against CKB testnet, through the real game page. Records: [reports/fiber-bounties.json](../reports/fiber-bounties.json).

| Ending | What happened | Checks |
| --- | --- | --- |
| A: over the channel | 300 CKB bounty for a cleared run ([result](https://testnet.explorer.nervos.org/transaction/0x8b820755aa37c5e1bb9429d9bd52ac032714b29141e526dce1b7b51951587fe7)). Forwarded 6 s after the payment; the player's channel grew by 299.7 CKB | 8/8 |
| B: claimed on L1 | 300 CKB ([result](https://testnet.explorer.nervos.org/transaction/0xae87bb4b5102699afc7a7b3e1ef24b44df5c169aa8c3c582d6fd27fd0956e901)) → [claim cell](https://testnet.explorer.nervos.org/transaction/0x004f68dc543dd4921221a4a1ad9437fbdbf634500949fa6b337804cc8f711ba2) → [claim](https://testnet.explorer.nervos.org/transaction/0x56c064e0f0bb78cfd045b176f71f890d2b2bdb28af776985074a26de98429ce0): one input, one output of 298.7 CKB to the player, no signature. The operator's payment then succeeded | 8/8 |
| C: unclaimed | 200 CKB → [claim cell](https://testnet.explorer.nervos.org/transaction/0x6835cfa9ed1d79e6c79945a7129803cd703974159a6c810f4472bd2797a367a6) → [refund](https://testnet.explorer.nervos.org/transaction/0x0756ed42de1a0995119da78f14345fa159a1f154aa5b3d6798b42a6305c4e3a9). The operator's payment failed cleanly and its channel balance was exactly as before. (Claim window shortened to 150 s with the LSP module's test-only switch) | 6/6 |

Each ending ran twice: once as a test, once for the video. The operator's own logic has 5 unit tests (`npm run test:operator`): policy, decoding a real result cell, one payment per result, the receiver binding, confirmations, the daily cap, and retry after a failed payment.

## The bounty table

The operator's own policy, in [operator/bounty.ts](../operator/bounty.ts):

| Run | Bounty |
| --- | --- |
| Cleared | 300 CKB |
| Not cleared | 100 CKB plus 50 CKB per Night passed |
| Abandoned, or no fight passed | none |
| Per player | at most 5 a day |

The LSP keeps its fee:
- Path A: 0.1%.
- Path B: 1 CKB plus 0.1%, which covers the claim transaction.

## Why Ledger cards stay on L1

One option is to run one channel per card type between the operator and the LSP. That leg is fine: 7 xUDT types make 7 channels, and both nodes are ours, so we can whitelist our own tokens. The trouble is elsewhere:
- **The LSP → player leg.**
  - For path A, every player would need a channel per card type with the LSP, funded with that token, before receiving one card.
  - For path B, an xUDT claim cell needs about 211 CKB of capacity. The LSP fronts 142 CKB for the player's token cell and recovers it by deducting from the token amount (RFC 0001). A single card cannot pay that, so the operator would pay about 142 CKB per card.
- **Supply.**
  - Today only the keyless mint lock can create a card, and only for a result cell burned in the same transaction.
  - To pay cards over Fiber, the operator would have to hold an inventory, so whoever holds it decides who gets cards.
- **End to end.** fiber-claim-cell's xUDT path is tested at the script level only, not end to end.

So cards stay where they are verifiable without trust. CKB, which every channel already carries, goes over Fiber.

Ash shards are fungible and come in larger numbers, so they would be the first token worth moving once xUDT is tested end to end.

## Run it yourself (not resident)

`scripts/fiber/env.mts` starts four parts against CKB testnet: the operator node, the LSP node, a player node (for path A), and the LSP module plus the operator API. It reuses node keys and channels across runs. Nothing stays up after it stops.

```bash
TESTNET_PRIVATE_KEY=0x… FNN_BIN=…/fnn FNN_CONFIG_TEMPLATE=…/fiber/config/testnet/config.yml npm run fiber:env
```

Serve a test build of the game:

```bash
(cd game && npm run build:test && npx vite preview --outDir dist-test --port 4174)
```

Open `http://localhost:4174/?operator=http://127.0.0.1:18400&rpc=http://127.0.0.1:18114/`.

The browser test drives the real page through one ending per run:

```bash
(cd game && SCENARIO=B TESTNET_KEY_FILE=… node tests/e2e/fiber-ui.cjs)
```

`SCENARIO` is `A`, `B` or `refund`; `refund` needs the env started with `CLAIM_EXPIRY_SECONDS=150`. Add `DEMO=1 VIDEO_DIR=…` to record. `scripts/fiber/stitch.mjs` cuts the recordings by caption and speeds up the waits.

For a resident deployment, see [DEPLOY.md](../DEPLOY.md#7-fiber-bounties-optional).

## What you are trusting

- **The bounty is the operator's gift.** No script makes the operator pay. But a payment, once made, can only reach the player or return to the operator.
- **The LSP cannot take the bounty.** It settles upstream only after the player has been paid and `r` is public. For path B, the claim cell's lock allows only the player's address before expiry, and only the LSP after it.
- **The player's node RPC.** For path A, the page talks to the player's own Fiber node, which must allow the game's origin (`rpc.cors_enabled` with `cors_allowed_origins`). The page asks it only for `node_info` and `new_invoice`. Still, any page on an allowed origin can call that RPC, so allow only the game's origin.
- **Where the receive seed lives.** It is kept in the browser (`localStorage`). Wallets that sign deterministically recover it on another device. Passkey wallets such as JoyID do not, so their receiving identity lives in the browser that registered.

## Limits

- Not resident yet: the live site shows no Fiber entry until an operator URL is configured at build time (`VITE_OPERATOR_URL`).
- The page forwards over path A only while it is open, within the LSP's wake window (20 s in the demo). Otherwise the bounty goes to path B.
- A registration's node cannot be changed. Adding a node registers a second receiver id with its own hashes.
- Path B ties up the LSP's own L1 CKB until the claim or the refund. The claim cell holds the bounty plus about 130 CKB of cell capacity. The LSP is repaid by the settled Fiber payment and gets the capacity back.
