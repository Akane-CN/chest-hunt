// Browser end-to-end for the CKBFS mirror: the loader page reads the site from CKB testnet,
// checks it, unpacks it into the service worker's cache, and the game runs from there.
//   npm run build && npx vite preview --port 4180   →   MIRROR_URL=http://localhost:4180/ckbfs/ node tests/e2e/ckbfs-mirror.cjs
//   MIRROR_URL=https://akane-cn.github.io/embers/ckbfs/ node tests/e2e/ckbfs-mirror.cjs
const { chromium } = require('playwright');
const fs = require('fs');

const URL_ = process.env.MIRROR_URL || 'http://localhost:4180/ckbfs/';
const dir = (process.env.SHOTS_DIR || 'e2e-shots/') + 'ckbfs-';
fs.mkdirSync(process.env.SHOTS_DIR || 'e2e-shots/', { recursive: true });

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push('console: ' + m.text()));
  const served = { worker: 0, network: 0 };
  page.on('response', (r) => { if (r.url().includes('/ckbfs/app/')) r.fromServiceWorker() ? served.worker++ : served.network++; });

  const t0 = Date.now();
  await page.goto(URL_);
  await page.waitForFunction(() => window.__ckbfs, null, { timeout: 180000 });
  const info = await page.evaluate(() => window.__ckbfs);
  const loadMs = Date.now() - t0;
  await page.screenshot({ path: dir + 'loader.png' });
  if (info.error) throw new Error('loader: ' + info.error);

  await page.click('#go');
  await page.waitForURL(/\/ckbfs\/app\//);
  await page.waitForTimeout(5000);
  await page.screenshot({ path: dir + 'title.png' });
  await page.getByText(/Start a run|开始一局/).first().click();
  await page.getByText(/^Practice$|^练习$/).first().click();
  await page.waitForTimeout(4000);
  await page.screenshot({ path: dir + 'board.png' });

  // A new tab straight on the app address is served from the cache, without the loader.
  const direct = await ctx.newPage();
  await direct.goto(new URL('app/', URL_).href);
  await direct.waitForTimeout(4000);
  const directUrl = direct.url();

  const report = {
    url: URL_, typeId: info.typeId, transactions: info.txs.length, sha256: info.sha256, files: info.files,
    matchesMirrorJson: info.matches, loadMs, served, directUrl, errors,
  };
  console.log(JSON.stringify(report, null, 2));
  await browser.close();
  const ok = info.matches !== false && served.network === 0 && served.worker > 0 && directUrl.includes('/ckbfs/app/') && errors.length === 0;
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
