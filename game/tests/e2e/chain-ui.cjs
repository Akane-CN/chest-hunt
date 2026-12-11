// Browser end-to-end on the CKB testnet: wallet (test key) → open on chain → play → record → claim.
const { chromium } = require('playwright');
const fs = require('fs');
// Usage: npm run build:test && npx vite preview --outDir dist-test --port 4174
//        TESTNET_KEY_FILE=… HTTPS_PROXY=… node tests/e2e/chain-ui.cjs
const dir = process.env.SHOTS_DIR || 'e2e-shots/';
fs.mkdirSync(dir, { recursive: true });
const key = fs.readFileSync(process.env.TESTNET_KEY_FILE, 'utf8').trim();
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

(async () => {
  const proxy = process.env.HTTPS_PROXY || process.env.https_proxy;
  const b = await chromium.launch(proxy ? { proxy: { server: proxy, bypass: 'localhost,127.0.0.1' } } : {});
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  const errs = [];
  p.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
  p.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text().slice(0, 300)); });
  const shot = (n) => p.screenshot({ path: dir + n + '.png' });
  const state = () => p.evaluate(() => { const s = embers.store.getState(); return { screen: s.screen, chainStatus: s.chainStatus, wallet: s.wallet && { address: s.wallet.address, ckb: String(s.wallet.ckb), tokens: s.wallet.tokens.map(String), results: s.wallet.results.length, openRuns: s.wallet.openRuns.length }, op: s.op && { title: s.op.title, steps: s.op.steps.map((x) => x.state + ':' + x.label + (x.hash ? ' ' + x.hash : '')), error: s.op.error, done: s.op.done } }; });
  const waitFor = async (pred, ms, label) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const s = await state(); if (pred(s)) return s; await p.waitForTimeout(1500); } throw new Error('timeout: ' + label + ' ' + JSON.stringify(await state())); };

  await p.goto('http://localhost:4174/');
  await waitFor((s) => s.screen === 'title' && s.chainStatus !== 'unknown', 30000, 'boot');
  log('chain status', (await state()).chainStatus);
  await p.evaluate(() => embers.game.saveProfile({ speed: 4, lang: 'zh' }));
  await shot('20-title-noconnect');
  await p.evaluate((k) => embers.chain.useKey(k), key);
  const s1 = await waitFor((s) => s.wallet, 60000, 'wallet');
  log('wallet', JSON.stringify(s1.wallet));
  await shot('21-title-wallet');

  const results = [];
  for (const round of [1, 2]) {
    await p.evaluate(() => embers.store.getState().go('title'));
    await p.waitForTimeout(500);
    await p.locator('button.menu').filter({ hasText: '开始一局' }).click();
    await p.waitForTimeout(1500);
    const w = (await state()).wallet;
    await shot(`22-ledger-round${round}`);
    if (round === 1 && w.openRuns > 0) {
      log('round 1: continue the run opened on chain');
      await p.locator('button').filter({ hasText: '继续' }).first().click();
      await waitFor((s) => s.screen === 'game', 120000, 'resume');
    } else {
      const cards = await p.$$('.card-pick');
      if (w.tokens[0] !== '0') await cards[0].click();
      await p.locator('button').filter({ hasText: '链上开局' }).click();
      await p.waitForTimeout(3000);
      await shot(`23-opening-round${round}`);
      const s2 = await waitFor((s) => s.screen === 'game' || (s.op && s.op.error), 900000, 'open');
      if (s2.op && s2.op.error) throw new Error('open failed: ' + s2.op.error);
    }
    log(`round ${round}: playing`);
    await p.waitForTimeout(2500);
    await shot(`24-game-round${round}`);
  // play with a bot through the page's own controller
    for (let step = 0; step < 800; step++) {
      const r = await p.evaluate(async () => {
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
          if (pv && (!best || pv.settlement > best.s)) best = { m, s: pv.settlement, scoring: pv.scoring };
        }
        const need = st.due - st.settled;
        if (best && best.s < need && st.hands_left === 1 && st.pending_stokes < 3 && st.embers >= st.stoke_cost + 4) { await embers.game.act([3]); return 'stoke'; }
        if (best && best.s * st.hands_left < need && st.discards_left > 0 && st.hands_left > 1) {
          const keep = new Set(best.scoring); let dm = 0, k = 0;
          st.hand.forEach((c, i) => { if (!keep.has(c.id) && k < 4) { dm |= 1 << i; k++; } });
          if (dm) { await embers.game.act([2, dm]); return 'discard'; }
        }
        await embers.game.act([1, best ? best.m : 1]);
        return 'play';
      });
      if (r === 'done') break;
      if (r === 'busy') await p.waitForTimeout(80);
    }
    await waitFor((s) => s.screen === 'result', 60000, 'result');
    await p.waitForTimeout(1000);
    const rec = await p.evaluate(() => { const r = embers.store.getState().result; return { status: r.status, fights: r.fights_passed, debt: r.debt, payout: r.payout, chain: r.chain && { openTx: r.chain.openTx, payout: r.chain.payout } }; });
    log('result', JSON.stringify(rec));
    await shot(`25-result-round${round}`);
    await p.locator('.panel button.orange').first().click();
    await p.waitForTimeout(4000);
    await shot(`26-recording-round${round}`);
    const done = await waitFor((s) => s.op && (s.op.error || (s.op.done && (s.op.title.includes('领取') || !rec.chain.payout))), 1800000, 'record/claim');
    log('op final', JSON.stringify(done.op));
    await p.waitForTimeout(1500);
    await shot(`27-op-done-round${round}`);
    await p.evaluate(() => embers.store.getState().set({ op: null }));
    await p.waitForTimeout(500);
    await shot(`28-result-after-round${round}`);
    const fin = await p.evaluate(() => { const r = embers.store.getState().result; return r.chain; });
    log('chain record', JSON.stringify(fin));
    await p.evaluate(() => embers.game.refreshWallet());
    await p.waitForTimeout(8000);
    log('wallet after', JSON.stringify((await state()).wallet));
    await p.evaluate(() => embers.store.getState().go('ledger'));
    await p.waitForTimeout(1000);
    await shot(`29-ledger-after-round${round}`);
    results.push({ rec, fin });
  }
  console.log('errors:\n' + errs.slice(0, 15).join('\n'));
  fs.writeFileSync(dir + 'result.json', JSON.stringify(results, null, 2));
  await b.close();
})().catch((e) => { console.error('FAILED', e.message); process.exit(1); });
