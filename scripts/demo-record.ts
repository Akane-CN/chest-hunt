/**
 * Records a play-through of the real page as a video, for people who cannot
 * run the stack themselves.
 *
 * Two chests: the first is opened, the second is left alone and flies back to
 * the treasury. To show the fly-back in minutes rather than days, the LSP runs
 * with fiber-claim-cell's TEST ONLY short claim-cell expiry; everything else is
 * the same as the real thing (CKB testnet, real Fiber nodes and payments).
 *
 * A caption bar and a treasury readout are drawn over the page by this script;
 * they are not part of the product.
 *
 * Usage: same environment as e2e:local, then `npm run demo:record`.
 * Output: reports/demo/ (video and one screenshot per step).
 */
import { mkdirSync, readdirSync, renameSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { AsyncReceiveLsp, ccc, createLspServer, type Deployment } from "fiber-claim-cell";
import deploymentJson from "fiber-claim-cell/deployments/testnet.json" with { type: "json" };
import { startTestEnv, waitFor, WORK_DIR } from "fiber-claim-cell/testnet-env";
import { build } from "vite";
import { ChestStore, CKB } from "../server/chests.js";
import { createGameServer } from "../server/game.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const WEB = resolve(HERE, "../web");
const DIST = join(WEB, "dist-test");
const OUT = resolve(HERE, "../reports/demo");
const LSP_PORT = 18300;
const GAME_PORT = 18500;
const CKB_RPC = "http://127.0.0.1:18114/";
const HOUR = 3_600_000n;
const MINUTE = 60_000n;
/** How long a chest stays openable in this recording (real games: a day or more). */
const DEMO_EXPIRY_SECONDS = 420n;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const { chromium } = createRequire(import.meta.url)("playwright") as { chromium: any };
const log = (message: string) => console.log(`[${new Date().toISOString().slice(11, 19)}] ${message}`);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function main() {
  rmSync(OUT, { recursive: true, force: true });
  mkdirSync(OUT, { recursive: true });
  process.env.VITE_TEST_BUILD = "1";
  await build({ root: WEB, logLevel: "warn", build: { outDir: DIST, emptyOutDir: true } });

  const env = await startTestEnv(log);
  const { client, funder, nodes } = env;
  const treasury = nodes.payer;
  const lspState = join(WORK_DIR, "lsp-state-demo.json");
  rmSync(lspState, { force: true });
  const lsp = new AsyncReceiveLsp({
    fiber: nodes.lsp.rpc,
    client,
    signer: funder,
    deployment: deploymentJson as Deployment,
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
    deltaMarginMs: 60_000n,
    minConfirmations: 4,
    refundConfirmations: 2,
    invoiceExpirySeconds: 3600n,
    testClaimExpirySeconds: DEMO_EXPIRY_SECONDS,
    wake: async () => {},
    log: (message: string) => log(`lsp: ${message}`),
  });
  await lsp.init();
  const lspServer = createLspServer(lsp);
  await new Promise<void>((r) => lspServer.listen(LSP_PORT, "127.0.0.1", r));
  const ticker = setInterval(() => void lsp.tick(), 3000);

  const chestState = join(WORK_DIR, "chests-demo.json");
  rmSync(chestState, { force: true });
  const game = createGameServer({
    store: new ChestStore(
      [
        { code: "WELCOME", rarity: "common", source: "welcome" },
        { code: "READ-THE-DOCS", rarity: "common", source: "docs" },
      ],
      chestState,
    ),
    staticDir: DIST,
    requestInvoice: (receiverId, amount, description) => lsp.requestInvoice({ receiverId, amount, description }),
    pay: async (invoice) =>
      (await waitFor("the treasury channel to route", () => treasury.rpc.sendPayment({ invoice }), 90_000, 3000)).payment_hash,
    log: (message) => log(`game: ${message}`),
  });
  await new Promise<void>((r) => game.listen(GAME_PORT, "127.0.0.1", r));

  const browser = await chromium.launch();
  const context = await browser.newContext({
    viewport: { width: 420, height: 860 },
    deviceScaleFactor: 2,
    recordVideo: { dir: OUT, size: { width: 420, height: 860 } },
  });
  const page = await context.newPage();
  await page.goto(`http://127.0.0.1:${GAME_PORT}/?lsp=${encodeURIComponent(`http://127.0.0.1:${LSP_PORT}`)}&rpc=${encodeURIComponent(CKB_RPC)}`);

  // Overlay: a caption for the viewer and what the treasury's channel looks like right now.
  await page.addStyleTag({
    content: `#demo-overlay{position:fixed;left:0;right:0;bottom:0;background:rgba(20,20,20,.92);color:#fff;
      font:14px/1.5 system-ui,"PingFang SC","Noto Sans SC",sans-serif;padding:10px 14px;z-index:99}
      #demo-step{font-weight:600;font-size:15px}#demo-treasury{color:#f5c542;font-size:13px;margin-top:4px}
      main{padding-bottom:140px}`,
  });
  await page.evaluate(() => {
    const box = document.createElement("div");
    box.id = "demo-overlay";
    box.innerHTML = '<div id="demo-step"></div><div id="demo-text"></div><div id="demo-treasury"></div>';
    document.body.append(box);
  });
  let shot = 0;
  const caption = async (step: string, text: string) => {
    log(`caption: ${step}`);
    await page.evaluate(([s, t]: string[]) => {
      document.getElementById("demo-step")!.textContent = s;
      document.getElementById("demo-text")!.textContent = t;
    }, [step, text]);
  };
  const screenshot = async (name: string) => {
    shot += 1;
    await page.screenshot({ path: join(OUT, `${String(shot).padStart(2, "0")}-${name}.png`) });
  };
  const treasuryLine = async () => {
    const channels = await treasury.rpc.listChannels();
    const channel = channels.find((c) => c.pubkey === nodes.lsp.pubkey) as unknown as {
      local_balance: string;
      offered_tlc_balance: string;
      pending_tlcs: { status: { Outbound?: string } }[];
    };
    // local_balance still counts payments in flight; offered_tlc_balance is what is locked in them.
    const locked = BigInt(channel.offered_tlc_balance);
    const free = BigInt(channel.local_balance) - locked;
    const inFlight = channel.pending_tlcs.filter((t) => t.status.Outbound === "LocalAnnounced" || t.status.Outbound === "Committed").length;
    return `官方宝库通道：可用 ${ccc.fixedPointToString(free)} CKB · 锁在途中的宝箱 ${inFlight} 个（${ccc.fixedPointToString(locked)} CKB）`;
  };
  const readout = setInterval(async () => {
    const line = await treasuryLine().catch(() => "");
    if (line) await page.evaluate((l: string) => (document.getElementById("demo-treasury")!.textContent = l), line).catch(() => {});
  }, 2000);

  const status = (hash: string) => page.locator(`.chest[data-hash="${hash}"]`).getAttribute("data-status");
  const waitStatus = async (hash: string, want: string[]) =>
    waitFor(`chest ${hash.slice(0, 10)} to be ${want.join("/")}`, async () => want.includes((await status(hash)) ?? ""), 20 * 60_000, 1000);
  const redeem = async (code: string) => {
    const before = await page.locator(".chest").count();
    await page.click("#code");
    await page.keyboard.type(code, { delay: 120 });
    await sleep(600);
    await page.click("#redeem");
    await waitFor("a new chest in the list", async () => (await page.locator(".chest").count()) > before, 120_000, 500);
    return (await page.locator(".chest").first().getAttribute("data-hash"))!;
  };

  await page.locator("#player").waitFor({ timeout: 60_000 });
  await caption("开场：一个什么都没准备的新玩家", "打开网页，浏览器里自动生成了一个钱包：没有 CKB，没有 Fiber 通道，也没装任何东西。");
  await sleep(5000);
  await screenshot("new-player");

  await caption("第 1 步：找到宝箱码", "在文档里找到了宝箱码 welcome，输进去。");
  const first = await redeem("welcome");
  await caption("第 2 步：官方宝库发出宝箱", "宝库用 Fiber 付了一笔款，但钱被锁在通道里，还没真正交出去。看下方宝库读数：有一个宝箱锁在途中。");
  await sleep(4000);
  await screenshot("sending");
  await waitStatus(first, ["confirming"]);
  await caption("第 3 步：宝箱被锁上链", "玩家没有通道，LSP 把这笔钱锁进链上的 claim cell，只有这个玩家能领。等几个区块确认。");
  await screenshot("confirming");
  await waitStatus(first, ["ready"]);
  await caption("第 4 步：宝箱待开启", "页面在链上核实过这个宝箱确实属于自己。倒计时内不开，它就会飞回宝库。");
  await sleep(5000);
  await screenshot("ready");
  await caption("第 5 步：开箱！", "点开箱：页面提交领取交易。不需要签名，也不需要玩家有任何 CKB。");
  await page.locator(`.chest[data-hash="${first}"] button.open`).click();
  await waitStatus(first, ["opened"]);
  await caption("到账", "98.9 CKB 进了玩家自己的地址（100 CKB 减去 LSP 的链上费用）。宝库那笔 Fiber 付款也完成了。");
  await sleep(6000);
  await screenshot("opened");

  await caption("第二个宝箱：这次不开", "再输一个宝箱码 read-the-docs，等它就绪后什么都不做。");
  const second = await redeem("read-the-docs");
  await waitStatus(second, ["ready"]);
  await caption("宝箱就在那里，但玩家没理它", `为了录屏，倒计时被缩短到 ${DEMO_EXPIRY_SECONDS / 60n} 分钟（正式游戏是一天以上）。下方宝库读数里，这笔钱一直锁在途中。`);
  await sleep(4000);
  await screenshot("unopened");
  await waitStatus(second, ["returning"]);
  await caption("期限快到了", "离期限太近，页面不再让玩家打开，以免和退回抢跑。宝箱准备飞回。");
  await screenshot("returning");
  await waitStatus(second, ["returned"]);
  await caption("宝箱飞回官方宝库", "claim cell 退回 LSP，LSP 取消 invoice，宝库被锁住的付款原路退回。中间没有任何人托管这笔钱。");
  await sleep(8000);
  await screenshot("returned");

  clearInterval(readout);
  clearInterval(ticker);
  const video = page.video();
  await context.close();
  const recorded = video ? await video.path() : readdirSync(OUT).find((f) => f.endsWith(".webm"));
  if (recorded) renameSync(recorded, join(OUT, "play-through.webm"));
  log(`recording written to ${OUT}`);
  await browser.close();
  game.close();
  lspServer.close();
  env.stop();
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
