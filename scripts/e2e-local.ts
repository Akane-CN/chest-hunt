/**
 * Local end-to-end run of the core loop: find a chest → the treasury pays →
 * the player's page opens it on chain.
 *
 * Real Fiber nodes (treasury, LSP) and the CKB public testnet. The player is a
 * brand-new key in a headless browser: no CKB, no channel, no Fiber node.
 * The page is fiber-claim-cell's receive page (vendor/), built for tests.
 *
 * Usage:
 *   (cd vendor/fiber-claim-cell/app && VITE_DEV_SIGNER=1 npx vite build --outDir dist-e2e)
 *   TESTNET_PRIVATE_KEY=0x... NODE_USE_ENV_PROXY=1 FNN_BIN=... FNN_CONFIG_TEMPLATE=... npm run e2e:local
 */
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { dirname, extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { ccc } from "../vendor/fiber-claim-cell/lsp/src/ccc.js";
import { type Deployment } from "../vendor/fiber-claim-cell/lsp/src/claim.js";
import type { Hex } from "../vendor/fiber-claim-cell/lsp/src/fiber.js";
import { AsyncReceiveLsp } from "../vendor/fiber-claim-cell/lsp/src/lsp.js";
import { createLspServer } from "../vendor/fiber-claim-cell/lsp/src/server.js";
import { startTestEnv, waitFor, WORK_DIR } from "../vendor/fiber-claim-cell/lsp/src/testnet-env.js";
import { AMOUNT, ChestStore, CKB } from "../server/chests.js";
import { createGameServer } from "../server/game.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const VENDOR = resolve(HERE, "../vendor/fiber-claim-cell");
const DIST = join(VENDOR, "app/dist-e2e");
const REPORT_PATH = resolve(HERE, "../reports/e2e-local.json");
const SCREENSHOT_PATH = resolve(HERE, "../reports/e2e-local.png");
const EXPLORER = "https://testnet.explorer.nervos.org/transaction/";
const LSP_PORT = 18300;
const APP_PORT = 18400;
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
const MIME: Record<string, string> = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml" };

async function main() {
  if (!existsSync(join(DIST, "index.html"))) {
    throw new Error("build the test page first: (cd vendor/fiber-claim-cell/app && VITE_DEV_SIGNER=1 npx vite build --outDir dist-e2e)");
  }
  mkdirSync(dirname(REPORT_PATH), { recursive: true });
  const env = await startTestEnv(log);
  const { client, funder, nodes } = env;
  const treasury = nodes.payer;
  const deployment = JSON.parse(readFileSync(join(VENDOR, "e2e/deployment.testnet.json"), "utf8")) as Deployment;

  // LSP parameters from the hackathon PRD (section 7): a chest stays closed for about a day.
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
    log: (message) => log(`lsp: ${message}`),
  });
  await lsp.init();
  const lspServer = createLspServer(lsp);
  await new Promise<void>((r) => lspServer.listen(LSP_PORT, "127.0.0.1", r));
  const ticker = setInterval(() => void lsp.tick(), 3000);

  // The game service, with one welcome chest and one docs chest.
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
    requestInvoice: (receiverId, amount, description) => lsp.requestInvoice({ receiverId, amount, description }),
    pay: async (invoice) => {
      // Right after a restart the channel may need a moment before it can route.
      const sent = await waitFor("the treasury channel to route", () => treasury.rpc.sendPayment({ invoice }), 90_000, 3000);
      return sent.payment_hash;
    },
    log: (message) => log(`game: ${message}`),
  });
  await new Promise<void>((r) => game.listen(GAME_PORT, "127.0.0.1", r));
  const redeem = async (receiverId: string, code: string) => {
    const response = await fetch(`http://127.0.0.1:${GAME_PORT}/api/redeem`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ receiver_id: receiverId, code }),
    });
    return { status: response.status, body: (await response.json()) as Record<string, string> };
  };

  const appServer = createServer((request, response) => {
    const path = decodeURIComponent(new URL(request.url ?? "/", "http://x").pathname);
    const file = join(DIST, path === "/" ? "index.html" : path);
    if (!file.startsWith(DIST) || !existsSync(file) || !statSync(file).isFile()) {
      response.writeHead(404);
      response.end();
      return;
    }
    response.writeHead(200, { "content-type": MIME[extname(file)] ?? "application/octet-stream" });
    response.end(readFileSync(file));
  });
  await new Promise<void>((r) => appServer.listen(APP_PORT, "127.0.0.1", r));

  // The player: a brand-new key. No CKB, no channel, no Fiber node.
  const playerKey = ccc.hexFrom(randomBytes(32));
  const playerLock = (await new ccc.SignerCkbPrivateKey(client, playerKey).getRecommendedAddressObj()).script;
  const balanceOf = async () => {
    let total = 0n;
    for await (const cell of client.findCellsByLock(playerLock, null, true)) {
      total += cell.cellOutput.capacity;
    }
    return total;
  };
  check("player starts with nothing", (await balanceOf()) === 0n, "0 CKB on L1, no Fiber node");

  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 760, height: 900 }, deviceScaleFactor: 2 });
  const page = await context.newPage();
  const pageErrors: string[] = [];
  page.on("pageerror", (err: Error) => pageErrors.push(String(err)));
  const started = Date.now();
  await page.goto(
    `http://127.0.0.1:${APP_PORT}/?lsp=${encodeURIComponent(`http://127.0.0.1:${LSP_PORT}`)}` +
      `&rpc=${encodeURIComponent(CKB_RPC)}&devkey=${playerKey}`,
  );
  await page.waitForSelector("#pay-link", { timeout: 60_000 });
  const receiverId = new URL((await page.textContent("#pay-link"))!.trim()).searchParams.get("to") ?? "";
  check("player's page set itself up from one signature", /^[0-9a-f]{32}$/.test(receiverId), `receiver ${receiverId} in ${((Date.now() - started) / 1000).toFixed(1)} s`);

  // The player finds a chest code and redeems it.
  const found = Date.now();
  const first = await redeem(receiverId, "welcome");
  check("redeeming a chest code makes the treasury pay", first.status === 200 && /^0x[0-9a-f]{64}$/.test(first.body.paymentHash ?? ""), JSON.stringify(first.body));
  const again = await redeem(receiverId, "WELCOME");
  check("the same player cannot open the same chest twice", again.status === 409, `${again.status} ${again.body.error}`);
  const unknown = await redeem(receiverId, "NO-SUCH-CHEST");
  check("an unknown code opens nothing", unknown.status === 404, `${unknown.status} ${unknown.body.error}`);
  const paymentHash = first.body.paymentHash as Hex;

  const seen: string[] = [];
  const row = page.locator(`.pay[data-hash="${paymentHash}"]`);
  await waitFor(
    "the player's page to open the chest",
    async () => {
      const status = (await row.count()) ? await row.getAttribute("data-status") : null;
      if (status && seen.at(-1) !== status) {
        seen.push(status);
        log(`player's page: ${status} (+${((Date.now() - found) / 1000).toFixed(0)} s)`);
      }
      return status === "Received";
    },
    15 * 60_000,
    2000,
  );
  const openSeconds = (Date.now() - found) / 1000;
  check("the chest went from found to opened by itself", seen.at(-1) === "Received", `${seen.join(" → ")} in ${openSeconds.toFixed(0)} s`);

  const amount = AMOUNT.common;
  const expected = amount - 1n * CKB - amount / 1000n;
  const balance = await waitFor("player balance on L1", async () => ((await balanceOf()) > 0n ? await balanceOf() : undefined), 120_000);
  check("the reward is in the player's own address on L1", balance === expected, `${ccc.fixedPointToString(balance)} CKB`);
  const record = lsp.getPayment(paymentHash)!;
  const claimTx = record.history.find((entry) => entry.state === "CLAIMED")?.note?.match(/0x[0-9a-f]{64}/)?.[0];
  check("opening the chest is a public L1 transaction", !!claimTx, claimTx ? EXPLORER + claimTx : "not found");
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

  await page.waitForTimeout(1500);
  await page.screenshot({ path: SCREENSHOT_PATH, fullPage: true });

  clearInterval(ticker);
  const failed = checks.filter((c) => !c.ok);
  writeFileSync(
    REPORT_PATH,
    JSON.stringify(
      {
        network: "ckb-testnet",
        finishedAt: new Date().toISOString(),
        fiber: await treasury.rpc.nodeInfo().then((i) => i.version),
        fiberClaimCell: "55e6f5a",
        openSeconds,
        whatThePlayerSaw: seen,
        claimTransaction: claimTx ? EXPLORER + claimTx : undefined,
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
  appServer.close();
  env.stop();
  process.exit(failed.length > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
