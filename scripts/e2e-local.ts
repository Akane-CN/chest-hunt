/**
 * Local end-to-end run of the core loop, through the real page:
 * a player types a chest code → the treasury pays → the player clicks 开箱
 * and the reward lands in their own address on chain.
 *
 * Real Fiber nodes (treasury, LSP) and the CKB public testnet. The player is a
 * headless browser whose wallet the page makes itself: no CKB, no channel,
 * no Fiber node.
 *
 * Usage:
 *   TESTNET_PRIVATE_KEY=0x... NODE_USE_ENV_PROXY=1 FNN_BIN=... FNN_CONFIG_TEMPLATE=... npm run e2e:local
 */
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { AsyncReceiveLsp, ccc, createLspServer, type Deployment, type Hex } from "fiber-claim-cell";
import deploymentJson from "fiber-claim-cell/deployments/testnet.json" with { type: "json" };
import { startTestEnv, waitFor, WORK_DIR } from "fiber-claim-cell/testnet-env";
import { build } from "vite";
import { AMOUNT, ChestStore, CKB } from "../server/chests.js";
import { createGameServer } from "../server/game.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const WEB = resolve(HERE, "../web");
const DIST = join(WEB, "dist-test");
const REPORT_PATH = resolve(HERE, "../reports/e2e-local.json");
const SCREENSHOT_PATH = resolve(HERE, "../reports/e2e-local.png");
const EXPLORER = "https://testnet.explorer.nervos.org/transaction/";
const LSP_PORT = 18300;
const GAME_PORT = 18500;
const CKB_RPC = "http://127.0.0.1:18114/";
const HOUR = 3_600_000n;
const MINUTE = 60_000n;

// Playwright is preinstalled globally in the test environment, so it is not a dependency here.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const { chromium } = createRequire(import.meta.url)("playwright") as { chromium: any };

type Check = { name: string; ok: boolean; detail: string };
const checks: Check[] = [];
const log = (message: string) => console.log(`[${new Date().toISOString().slice(11, 19)}] ${message}`);
function check(name: string, ok: boolean, detail: string) {
  checks.push({ name, ok, detail });
  log(`${ok ? "ok  " : "FAIL"} ${name}: ${detail}`);
}

async function main() {
  mkdirSync(dirname(REPORT_PATH), { recursive: true });
  // A test build of the page: it accepts the LSP and RPC addresses from its URL.
  process.env.VITE_TEST_BUILD = "1";
  await build({ root: WEB, logLevel: "warn", build: { outDir: DIST, emptyOutDir: true } });
  if (!existsSync(join(DIST, "index.html"))) throw new Error("the page did not build");

  const env = await startTestEnv(log);
  const { client, funder, nodes } = env;
  const treasury = nodes.payer;
  const deployment = deploymentJson as Deployment;

  // LSP parameters from the PRD (section 7): a chest stays closed for about a day.
  const lspState = join(WORK_DIR, "lsp-state-chest-hunt.json");
  rmSync(lspState, { force: true });
  const lsp = new AsyncReceiveLsp({
    fiber: nodes.lsp.rpc,
    client,
    signer: funder,
    deployment,
    statePath: lspState,
    currency: "Fibt",
    feePathA: { base: 0n, ppm: 1000n },
    feePathB: { base: 1n * CKB, ppm: 1000n },
    dFinalMs: 24n * HOUR,
    dMinMs: 160n * MINUTE,
    dRandMs: 4n * HOUR,
    dFwdMs: 4n * HOUR,
    deltaSettleMs: 4n * HOUR,
    tWakeMs: 20_000n,
    wMinMs: 6n * HOUR,
    deltaMarginMs: 1n * HOUR,
    minConfirmations: 4,
    invoiceExpirySeconds: 3600n,
    wake: async () => {},
    log: (message: string) => log(`lsp: ${message}`),
  });
  await lsp.init();
  const lspServer = createLspServer(lsp);
  await new Promise<void>((r) => lspServer.listen(LSP_PORT, "127.0.0.1", r));
  const ticker = setInterval(() => void lsp.tick(), 3000);

  const chestState = join(WORK_DIR, "chests-e2e.json");
  rmSync(chestState, { force: true });
  const store = new ChestStore(
    [
      { code: "WELCOME", rarity: "common", source: "welcome" },
      { code: "READ-THE-DOCS", rarity: "common", source: "docs" },
    ],
    chestState,
  );
  const game = createGameServer({
    store,
    staticDir: DIST,
    requestInvoice: (receiverId, amount, description) => lsp.requestInvoice({ receiverId, amount, description }),
    pay: async (invoice) => {
      // Right after a restart the channel may need a moment before it can route.
      const sent = await waitFor("the treasury channel to route", () => treasury.rpc.sendPayment({ invoice }), 90_000, 3000);
      return sent.payment_hash;
    },
    log: (message) => log(`game: ${message}`),
  });
  await new Promise<void>((r) => game.listen(GAME_PORT, "127.0.0.1", r));
  const redeemApi = async (receiverId: string, code: string) => {
    const response = await fetch(`http://127.0.0.1:${GAME_PORT}/api/redeem`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ receiver_id: receiverId, code }),
    });
    return { status: response.status, body: (await response.json()) as Record<string, string> };
  };

  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 420, height: 900 }, deviceScaleFactor: 2 });
  const page = await context.newPage();
  const pageErrors: string[] = [];
  page.on("pageerror", (err: Error) => pageErrors.push(String(err)));
  const started = Date.now();
  await page.goto(
    `http://127.0.0.1:${GAME_PORT}/?lsp=${encodeURIComponent(`http://127.0.0.1:${LSP_PORT}`)}&rpc=${encodeURIComponent(CKB_RPC)}`,
  );
  const player = page.locator("#player");
  await player.waitFor({ timeout: 60_000 });
  const receiverId = (await player.getAttribute("data-receiver")) ?? "";
  check(
    "the page made a wallet and registered by itself",
    /^[0-9a-f]{32}$/.test(receiverId),
    `receiver ${receiverId}, ${((Date.now() - started) / 1000).toFixed(1)} s after opening`,
  );
  const playerLock = (await ccc.Address.fromString((await player.getAttribute("data-address")) ?? "", client)).script;
  const balanceOf = async () => {
    let total = 0n;
    for await (const cell of client.findCellsByLock(playerLock, null, true)) total += cell.cellOutput.capacity;
    return total;
  };
  check("the player starts with nothing", (await balanceOf()) === 0n, "0 CKB on L1, no Fiber node");

  // The player types a chest code into the page.
  const found = Date.now();
  await page.fill("#code", "welcome");
  await page.click("#redeem");
  const chest = page.locator(".chest").first();
  await chest.waitFor({ timeout: 120_000 });
  const paymentHash = ((await chest.getAttribute("data-hash")) ?? "") as Hex;
  check("typing a chest code makes the treasury pay", /^0x[0-9a-f]{64}$/.test(paymentHash), paymentHash);

  const again = await redeemApi(receiverId, "WELCOME");
  check("the same player cannot open the same chest twice", again.status === 409, `${again.status} ${again.body.error}`);
  const unknown = await redeemApi(receiverId, "NO-SUCH-CHEST");
  check("an unknown code opens nothing", unknown.status === 404, `${unknown.status} ${unknown.body.error}`);

  const seen: string[] = [];
  const row = page.locator(`.chest[data-hash="${paymentHash}"]`);
  const watch = async (until: string) =>
    waitFor(
      `the chest to be ${until}`,
      async () => {
        const status = await row.getAttribute("data-status");
        if (status && seen.at(-1) !== status) {
          seen.push(status);
          log(`page: ${status} (+${((Date.now() - found) / 1000).toFixed(0)} s)`);
        }
        return status === until;
      },
      15 * 60_000,
      1000,
    );
  await watch("ready");
  const readySeconds = (Date.now() - found) / 1000;
  await page.screenshot({ path: SCREENSHOT_PATH.replace(".png", "-ready.png"), fullPage: true });
  check(
    "the chest waits for the player to open it",
    (await row.locator("button.open").count()) === 1,
    `ready to open ${readySeconds.toFixed(0)} s after the code`,
  );

  const clicked = Date.now();
  await row.locator("button.open").click();
  await watch("opened");
  const openSeconds = (Date.now() - clicked) / 1000;
  check("clicking 开箱 opens it", seen.at(-1) === "opened", `${seen.join(" → ")}; ${openSeconds.toFixed(0)} s from click to opened`);

  const amount = AMOUNT.common;
  const expected = amount - 1n * CKB - amount / 1000n;
  const balance = await waitFor("player balance on L1", async () => ((await balanceOf()) > 0n ? await balanceOf() : undefined), 120_000);
  check("the reward is in the player's own address on L1", balance === expected, `${ccc.fixedPointToString(balance)} CKB`);
  const history = lsp.getPayment(paymentHash)?.history ?? [];
  const claimTx = history.find((entry: { state: string }) => entry.state === "CLAIMED") as { note?: string } | undefined;
  const claimHash = claimTx?.note?.match(/0x[0-9a-f]{64}/)?.[0];
  check("opening the chest is a public L1 transaction", !!claimHash, claimHash ? EXPLORER + claimHash : "not found");
  const paid = await waitFor(
    "treasury payment to finish",
    async () => {
      const p = await treasury.rpc.getPayment(paymentHash);
      return p.status === "Success" || p.status === "Failed" ? p : undefined;
    },
    180_000,
  );
  check("the treasury's Fiber payment completed", paid.status === "Success", `status ${paid.status}`);
  check("no script errors on the page", pageErrors.length === 0, pageErrors.join("; ") || "none");
  await page.screenshot({ path: SCREENSHOT_PATH, fullPage: true });

  clearInterval(ticker);
  const failed = checks.filter((c) => !c.ok);
  const fiberVersion = (await treasury.rpc.nodeInfo()).version;
  writeFileSync(
    REPORT_PATH,
    JSON.stringify(
      {
        network: "ckb-testnet",
        finishedAt: new Date().toISOString(),
        fiber: fiberVersion,
        readySeconds,
        openSeconds,
        whatThePlayerSaw: seen,
        claimTransaction: claimHash ? EXPLORER + claimHash : undefined,
        passed: checks.length - failed.length,
        failed: failed.length,
        checks,
      },
      null,
      2,
    ) + "\n",
  );
  log(`${checks.length - failed.length}/${checks.length} checks passed; report written to ${REPORT_PATH}`);
  await browser.close();
  game.close();
  lspServer.close();
  env.stop();
  process.exit(failed.length > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
