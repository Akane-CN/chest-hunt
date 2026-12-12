English | [中文](chest-hunt-PRD.zh-CN.md)

> Archived: the requirements of *Chest Hunt*, this repository's first stage. The current requirements are in [docs/PRD.md](../PRD.md).

# Chest Hunt: Competition Requirements Document

- Version: v0.1 (competition edition)
- Date: 2026-12-08
- Maintainer: Akane / Akane-CN
- Drafted by: Claude at the maintainer's request; pending the maintainer's confirmation.
- Submission deadline: 2026-12-15. An online hackathon: judges score first, and selected entries are then shown to the public.
- The name "Chest Hunt" is provisional.

## 1. In one sentence

**The official side slips an "unopened chest" into your hands: you need nothing in advance, no CKB and no Fiber channel, and opening it pays you for real; leave it unopened and the chest flies back to the official treasury when it expires.**

Underneath are Fiber hold invoices plus fiber-claim-cell's on-chain claim (claim cell). The chest is just the wrapper.

The whole entry should make the judges remember two things:

1. **A newcomer who has prepared nothing can still receive a Fiber payment.**
2. **Money nobody claims returns to the payer by itself, with no custodian in between.**

## 2. Constraints and decisions

| Item | Decision |
| --- | --- |
| Network | CKB testnet only; the tokens have no value, and the page must say so prominently |
| Development approach | Build in public: publish the URL early in development and keep updating it |
| Anti-abuse | None. For now anyone is welcome to farm chests |
| Token budget | No cap on testnet tokens |
| Chest sources | Project pages and docs, the testnet chain, and invitations: all three are needed; community posts are used to bring in players |
| Demo video | Not planned |
| Uptime | Stay online from the day it goes public until judging and the public showcase are over |

## 3. Player flow

### 3.1 First visit

1. Open the URL; the page generates a new wallet locally in the browser, with nothing to install and no sign-up.
2. The page signs once with this wallet and registers with the LSP in the background to be able to receive payments (the fiber-claim-cell flow; invisible to the player).
3. Immediately hand out a first "starter chest", so the player experiences a full opening within 30 seconds.

Optional: connect an existing JoyID or MetaMask. The code for this is already written in fiber-claim-cell but has never been connected to a real wallet; listed as P1.

### 3.2 Finding a chest

The player finds a chest code on a page, in the docs or on chain, and enters or clicks it on the page; the official treasury immediately pays them, and the money is locked. The player sees a glowing chest with a countdown on it.

### 3.3 Opening

Click "Open"; the page submits the claim transaction on chain by itself. Claiming needs no signature and does not require the player to hold any CKB. Once received, the amount and a block explorer link are shown.

### 3.4 The chest flies back

If the countdown ends and the chest is still unopened, it "flies back" to the official treasury: the claim cell on chain is refunded to the LSP, the official locked payment is cancelled, and the money returns to the treasury along the original path. Both the player page and the site-wide feed show this, with the on-chain records attached.

### 3.5 Invitations

Every player has their own invitation link. After an invitee opens their first chest successfully, the inviter and the invitee each get an "invitation chest".

## 4. Three kinds of chests

| Type | Where it is hidden | How to find it | Claims per player |
| --- | --- | --- | --- |
| Docs chest | Project pages, documentation, devlogs | Read the paragraphs that explain the mechanism; a chest code or a clickable chest is hidden in them | Once per code per player |
| On-chain chest | The data field of a specific Cell on testnet | Follow the clues to that Cell in a block explorer and read out the chest code | Once per code per player |
| Invitation chest | Invitation link | Issued automatically after the invitee's first successful opening | Unlimited |

Additional rules:

- **Rarity.** Chest amounts come in tiers: Common 100 CKB, Rare 500 CKB, Legendary 2000 CKB; each chest code maps to a fixed tier. The minimum is 100 CKB because a receiving output needs at least 61 CKB of occupied capacity.
- **Continuous new content.** During build in public, docs chests are updated along with the devlogs, and new clues for on-chain chests are announced in the community regularly, giving players a reason to come back.
- **Explaining the mechanism.** The text next to a docs chest is the explanation of hold invoices and claim cells, so hunting for chests is the process of understanding the entry.

## 5. Pages

| Page | Content |
| --- | --- |
| Home / My chests | Wallet address, unopened chests (with countdown), opened chests, balance, invitation link, chest code input |
| Site-wide feed | Official treasury view: balance, coins flying out, glowing unopened chests, chests that just flew back; a scrolling list of the latest events (abbreviated addresses) |
| Leaderboard | Chests opened, amount received, players invited |
| How it works | Uses chests to explain hold invoices and claim cells; also a hiding place for docs chests |
| Data and evidence | Statistics and per-transaction on-chain records for the judges (Section 9) |
| Devlog | Build-in-public updates; also hides docs chests |

Mobile first; desktop must also work.

## 6. Architecture and reuse

```
Official treasury node (fnn) ──Fiber channel──▶ LSP node (fnn) + LSP service (fiber-claim-cell)
        ▲                                                │
        │ send_payment                                   │ claim cell (L1)
   Game service (chests, players, invitations,           ▼
   live feed, stats)                       Player browser: local wallet, preimage, claim
        ▲
        └─────────────────── web page ───────────────────┘
```

- **LSP service and claim page:** reuse fiber-claim-cell's `lsp/` (hold invoices, claim cell creation, refunds, restart recovery) and `app/` (locally derived preimages, registration, on-chain claim) directly, changing the UI as the game needs.
- **Node environment:** reuse fiber-claim-cell's `testnet-env.ts` to start the treasury and LSP nodes and open a channel.
- **Game service (new):** manages chest codes, players, invitation relationships, the event stream and statistics. When a chest is found, it first calls the LSP's `lsp_async_request_invoice` to get an invoice for that player, then the treasury node calls `send_payment`.
- **Status display:** show "Received" or "Flown back" only after observing the final state on chain or on the node.

Needs to be stated explicitly: in a real deployment, the "official side" is the party that issues the rewards, and the LSP should be provided by Fiber's official hosted LSP or an operator such as Cellula. In the competition we run both sides, purely for demonstration.

## 7. Key parameters

| Parameter | Default | Notes |
| --- | --- | --- |
| `D_final` | 24 hours | The value used by fiber-claim-cell's testnet end-to-end tests |
| `Δ_settle` | 4 hours | Same as above |
| `T_wake` | 20 seconds | How long to wait after receiving a payment before creating the claim cell on chain; players have no channels, so almost all claims go on chain |
| Chest countdown | About 24 hours | Derived from the parameters above; the actual expiry time shown on the page is authoritative |
| Confirmations before claiming | 1–4 blocks | Fewer means faster opening; a low value is fine on testnet |
| LSP cap on number and amount of claim cells | Set high enough | No anti-abuse, but the caps must not block normal players |
| Treasury-to-LSP channel capacity | Enough to cover the total amount of all unopened chests | The money of unopened chests stays locked in the channel |
| Unopened chests pending per channel at once | **90, measured**; open multiple treasury channels according to "concurrent unopened chests ÷ 90" | Each unopened chest occupies one in-flight TLC for up to 24 hours. The Fiber protocol limit is 125, but route selection skips a channel with too many pending payments, so the 91st payment fails with "no path found" (see the [environment validation notes](../devlog/2026-12-08.md)) |

## 8. Chest states

| What the player sees | Meaning | Corresponding LSP state |
| --- | --- | --- |
| Sending | The treasury has paid; the LSP has not yet locked it or not yet put it on chain | `OPEN`, `HELD`, `CELL_PENDING` |
| Ready to open (glowing) | The claim cell is on chain and can be claimed | `CELL_LIVE` |
| Opening | The claim transaction has been submitted and is awaiting confirmation | `CELL_LIVE` (claim transaction in flight) |
| Received | The claim transaction is confirmed | `CLAIMED`, `SETTLED` |
| Flying back | Expired; the refund transaction has been submitted | `REFUNDING` |
| Flown back | Refund complete; the money is back in the official treasury | `FAILED` |

`REFUNDING` can still turn into `CLAIMED` if the player claims first, so "Flown back" is shown only once the state reaches `FAILED`.

## 9. Data and evidence page

This is what the judges use to decide whether "people are really using it":

- the number of wallets that opened a chest, and how many of them received CKB for the first time in this entry;
- the number and amount of chests sent, opened and flown back;
- the distribution of time from finding a chest to receiving the money;
- every entry links to the corresponding on-chain transaction or node record;
- **the counting rules are written on the page, and the team's own test and demo traffic is marked separately and not mixed into real players' numbers.**

## 10. Scope

### P0 (before December 15)

- The full loop of local wallet, starter chest, opening and flying back;
- Three kinds of chests and invitations;
- Home page, site-wide feed, leaderboard, how-it-works page, data and evidence page, devlog;
- Public deployment, running continuously.

### P1 (if time allows)

- Connect JoyID and MetaMask;
- Put a chest on chain only when it is opened, reducing on-chain advances and TLC usage;
- Shorten the chest countdown to a few hours;
- BlockBeat-style sound effects and animations for the site-wide feed.

### Not planned

- Anti-abuse, real-name verification, mainnet, rewards with real value, withdrawal to other chains.

## 11. Acceptance

- **A1** Open the URL in a mobile browser and get a wallet and a first chest within 30 seconds, without installing anything.
- **A2** After opening, there is a corresponding claim transaction on testnet, the player address balance increases, and the page gives an explorer link.
- **A3** A chest that is not opened flies back after it expires: the claim cell refund transaction is visible, the official payment is cancelled, and the treasury channel balance is restored.
- **A4** Each of the three kinds of chests can be found and claimed; the same code can be claimed only once by the same player.
- **A5** After an invitee's first opening, both sides receive an invitation chest.
- **A6** The site-wide feed updates within a few seconds of an event.
- **A7** The numbers on the data page can be matched one by one to on-chain transactions or node records; team traffic is marked separately.
- **A8** With 100 players opening chests at the same time and 1000 unopened chests existing at once, the system neither errors nor hangs.
- **A9** After the game service, the LSP service and the nodes are each restarted, chest states all recover correctly.

## 12. Seven-day plan

| Date | Goal |
| --- | --- |
| 12/8 | Start the treasury and LSP nodes and open a channel; run "treasury pays → claim cell → claim on the web page" once end to end; measure the in-flight TLC limit of a channel |
| 12/9 | Minimal game service: local wallet, starter chest, opening; **public URL**, start building in public |
| 12/10 | Docs chests, on-chain chests; the first batch of unopened chests starts counting down, so real "fly backs" appear from 12/11 on |
| 12/11 | Invitation chests, site-wide feed, leaderboard |
| 12/12 | Data and evidence page; community posts to bring in players |
| 12/13 | Load test (A8), restart test (A9), fixes; P1 if there is spare capacity |
| 12/14 | Submission materials: README, judges' guide, evidence links; feature freeze |
| 12/15 | Submission deadline |

The first batch of chests must go out before 12/12, otherwise the judges will not yet see real fly-back records after 24 hours.

## 13. Risks

| Risk | Response |
| --- | --- |
| Seven days is too tight | Only change the UI and reuse fiber-claim-cell as much as possible; every P1 item can be cut |
| A channel's unopened-chest slots fill up (90 per channel, measured) | Open multiple treasury channels and rotate between them; or shorten the countdown; if necessary switch to "pay only when opened" |
| Local wallet lost (browser data cleared) | Unopened chests fly back automatically on expiry, so no money is lost; the page points this out |
| fiber-claim-cell is a reference implementation: state in a single JSON file, no rate limiting | Acceptable on testnet; during the load test, watch whether the JSON state file breaks under high concurrency |
| The two nodes or services go down | Add monitoring and automatic restarts; chests expire and fly back during an outage, which is harmless to players |
| Rules on reusing earlier work | The submission clearly lists what comes from fiber-claim-cell and what was built during the competition |
| Relationship with the fiber-claim-cell grant proposal | If a proposal is submitted later, describe the parts built during the competition so it is not seen as a duplicate application |

## 14. Submission materials

- A reachable URL and a "five-minute guide for judges": open it, open a chest, leave one unopened, look at the data page;
- The code repository, marking reused and new parts;
- A link to the data and evidence page, plus explorer links for a few typical transactions (received, flown back);
- The devlog.
