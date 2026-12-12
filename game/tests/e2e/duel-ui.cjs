// Browser end-to-end for duels, through the Duels screen.
//
// Simulated chain (one player; a mock rival plays the other side):
//   npx vite --port 5180 (with VITE_MOCK_CHAIN=1)   →   DUEL_URL=http://localhost:5180/?mockchain=rich node tests/e2e/duel-ui.cjs
// Testnet (two wallets, two pages; build with `npm run build:test` and serve dist-test):
//   DUEL_URL=http://localhost:4174/ KEY_A=<file> KEY_B=<file> HTTPS_PROXY=… node tests/e2e/duel-ui.cjs
const { chromium } = require('playwright');
const fs = require('fs');

const URL = process.env.DUEL_URL || 'http://localhost:5180/?mockchain=rich';
const MOCK = !process.env.KEY_A;
const dir = (process.env.SHOTS_DIR || 'e2e-shots/') + 'duel-';
fs.mkdirSync(process.env.SHOTS_DIR || 'e2e-shots/', { recursive: true });
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const report = { mode: MOCK ? 'mock' : 'testnet', steps: [] };

async function player(b, name, keyFile) {
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  const errs = [];
  p.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
  p.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text().slice(0, 300)); });
  const state = () => p.evaluate(() => {
    const s = embers.store.getState();
    return {
      screen: s.screen, chainStatus: s.chainStatus,
      wallet: s.wallet && { lockHash: s.wallet.lockHash, ckb: String(s.wallet.ckb), tokens: s.wallet.tokens.map(String) },
      op: s.op && { title: s.op.title, steps: s.op.steps.map((x) => x.state + ':' + x.label + (x.hash ? ' ' + x.hash : '')), error: s.op.error, done: s.op.done },
      duels: (s.duels || []).length,
    };
  });
  const waitFor = async (pred, ms, label) => {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) { const s = await state(); if (pred(s)) return s; await p.waitForTimeout(1500); }
    throw new Error(`${name}: timeout ${label} ${JSON.stringify(await state())}`);
  };
  const shot = (n) => p.screenshot({ path: `${dir}${name}-${n}.png` });
  await p.goto(URL);
  await waitFor((s) => s.screen === 'title' && s.chainStatus !== 'unknown', 60000, 'boot');
  await p.evaluate(() => embers.game.saveProfile({ speed: 4, lang: 'zh' }));
  if (MOCK) {
    await p.locator('button').filter({ hasText: '连接模拟钱包' }).click();
    await p.evaluate(() => embers.game.refreshWallet());
  } else {
    await p.evaluate((k) => embers.chain.useKey(k), fs.readFileSync(keyFile, 'utf8').trim());
  }
  const w = await waitFor((s) => s.wallet, 60000, 'wallet');
  log(name, 'wallet', JSON.stringify(w.wallet));
  /** Runs a duel operation and waits for its panel to finish. */
  const op = async (label, click) => {
    await p.evaluate(() => embers.store.getState().set({ op: null }));
    await click();
    await p.waitForTimeout(1500);
    const s = await waitFor((s) => s.op && (s.op.error || s.op.done), 1800000, label);
    log(name, label, JSON.stringify(s.op));
    if (s.op.error) throw new Error(`${name} ${label}: ${s.op.error}`);
    report.steps.push({ player: name, step: label, steps: s.op.steps });
    await shot(label.replace(/\W+/g, '_'));
    await p.evaluate(() => embers.store.getState().set({ op: null }));
  };
  const toDuels = async () => {
    await p.evaluate(() => embers.store.getState().go('duel'));
    await p.evaluate(() => embers.game.refreshDuels());
    await p.waitForTimeout(800);
  };
  const button = (text) => p.locator('button').filter({ hasText: text }).first();
  return { p, name, errs, state, waitFor, shot, op, toDuels, button };
}

/** Plays the current run with a simple bot through the page's controller. */
async function play(pl) {
  const g = await pl.waitFor((s) => s.screen === 'game' || (s.op && s.op.error), 1200000, 'game');
  if (g.op && g.op.error) throw new Error(`${pl.name}: ${g.op.error}`);
  for (let step = 0; step < 800; step++) {
    const r = await pl.p.evaluate(async () => {
      const s = embers.store.getState();
      if (s.screen !== 'game') return 'done';
      if (s.busy) return 'busy';
      const st = s.state;
      if (st.phase === 'auction') {
        const i = st.offers.findIndex((o) => o && o.kind === 'page' && o.price <= st.embers - 8 && st.pages.length < 5);
        await embers.game.act(i >= 0 ? [0x10, i] : [0x15]);
        return 'auction';
      }
      if (st.phase !== 'fight') return st.phase;
      let best = null;
      for (let m = 1; m < 1 << st.hand.length; m++) {
        let n = 0; for (let i = 0; i < 8; i++) if (m & (1 << i)) n++;
        if (n > 5) continue;
        const pv = embers.game.previewMask(m);
        if (pv && (!best || pv.settlement > best.s)) best = { m, s: pv.settlement };
      }
      await embers.game.act([1, best ? best.m : 1]);
      return 'play';
    });
    if (r === 'done') break;
    if (r === 'busy') await pl.p.waitForTimeout(80);
  }
  await pl.waitFor((s) => s.screen === 'result', 60000, 'result');
  await pl.p.waitForTimeout(1200);
  const rec = await pl.p.evaluate(() => { const r = embers.store.getState().result; return { status: r.status, fights: r.fights_passed, settlement: r.total_settlement, embers: r.embers, duel: r.duel }; });
  log(pl.name, 'played', JSON.stringify(rec));
  report.steps.push({ player: pl.name, step: 'played', result: rec });
  await pl.shot('result');
  return rec;
}

(async () => {
  const proxy = process.env.HTTPS_PROXY || process.env.https_proxy;
  const b = await chromium.launch(proxy && !MOCK ? { proxy: { server: proxy, bypass: 'localhost,127.0.0.1' } } : {});
  const A = await player(b, 'A', process.env.KEY_A);
  await A.toDuels();
  await A.shot('screen');

  if (MOCK) {
    // 1. Accept the mock rival's challenge, play, commit, reveal, settle.
    await A.button('接受并开打').click();
    await play(A);
    await A.op('commit', () => A.p.locator('.panel button.orange').filter({ hasText: '提交承诺' }).click());
    await A.toDuels();
    await A.shot('after-commit');
    await A.op('reveal', () => A.button('揭示').click());
    await A.toDuels();
    await A.shot('revealed');
    await A.op('resolve', async () => {
      const btn = A.p.locator('button').filter({ hasText: /领取|结算|平局/ }).first();
      await btn.click();
    });
    // 2. Offer a duel; the rival accepts; play it through.
    await A.toDuels();
    await A.op('offer', () => A.button('发起').click());
    await A.p.waitForTimeout(5000);
    await A.toDuels();
    await A.shot('offer-taken');
    await A.button('开打').click();
    await play(A);
    await A.op('commit 2', () => A.p.locator('.panel button.orange').filter({ hasText: '提交承诺' }).click());
    await A.toDuels();
    await A.op('reveal 2', () => A.button('揭示').click());
    await A.toDuels();
    await A.op('resolve 2', () => A.p.locator('button').filter({ hasText: /领取|结算|平局/ }).first().click());
  } else {
    // Testnet: A offers to B; B accepts and plays; A plays; both commit and reveal; the winner settles.
    const B = await player(b, 'B', process.env.KEY_B);
    const bHash = (await B.state()).wallet.lockHash;
    const bAddress = await B.p.evaluate(() => embers.store.getState().wallet.address);
    await A.p.locator('input[placeholder]').fill(bAddress);
    // A brings an L1 if it holds one, so the two runs differ (same seed, same bot).
    if ((await A.state()).wallet.tokens[0] !== '0') await A.p.locator('.card-pick').first().click();
    await A.op('offer', () => A.button('发起').click());
    await B.toDuels();
    await B.shot('screen');
    await B.button('接受并开打').click();
    const rb = await play(B);
    await B.op('commit', () => B.p.locator('.panel button.orange').filter({ hasText: '提交承诺' }).click());
    await A.toDuels();
    await A.shot('matched');
    await A.button('开打').click();
    const ra = await play(A);
    await A.op('commit', () => A.p.locator('.panel button.orange').filter({ hasText: '提交承诺' }).click());
    for (const pl of [A, B]) {
      await pl.toDuels();
      await pl.op('reveal', () => pl.button('揭示').click());
    }
    await A.toDuels();
    await B.toDuels();
    await A.shot('both-revealed');
    const aWins = await A.p.locator('button').filter({ hasText: '我赢了' }).count();
    const tie = await A.p.locator('button').filter({ hasText: '平局' }).count();
    const winner = tie ? A : aWins ? A : B;
    log(tie ? 'tie' : `winner ${winner.name}`, 'A', JSON.stringify(ra), 'B', JSON.stringify(rb));
    report.winner = tie ? 'tie' : winner.name;
    await winner.op('resolve', () => winner.button(tie ? '平局' : '我赢了').click());
    report.bLockHash = bHash;
    for (const pl of [A, B]) {
      await pl.p.evaluate(() => embers.game.refreshWallet());
      await pl.p.waitForTimeout(6000);
      report[`wallet ${pl.name}`] = (await pl.state()).wallet;
      log(pl.name, 'wallet after', JSON.stringify((await pl.state()).wallet));
      report[`errors ${pl.name}`] = pl.errs;
    }
  }
  log('A wallet', JSON.stringify((await A.state()).wallet));
  log('errors A:', A.errs.join('\n') || 'none');
  report.errorsA = A.errs;
  fs.writeFileSync(`${dir}report.json`, JSON.stringify(report, null, 1));
  await b.close();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
