// JoyID canary for Embers, after light-dapp-kit's e2e/joyid.spec.ts.
// It drives the real connector and JoyID popup with a CDP virtual authenticator.
// JoyID still rejects that authenticator by its AAGUID ("not supported in current
// environment"), so the expected outcome today is "gated". The day it says
// "connected", turn this into a full JoyID end-to-end test.
// Usage: HTTPS_PROXY=… EMBERS_URL=https://akane-cn.github.io/embers/ node tests/e2e/joyid-canary.cjs
const { chromium } = require('playwright');
const fs = require('fs');
const dir = (process.env.SHOTS_DIR || 'e2e-shots/') + 'joyid-';
fs.mkdirSync(process.env.SHOTS_DIR || 'e2e-shots/', { recursive: true });
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
(async () => {
  const b = await chromium.launch({ proxy: { server: process.env.https_proxy || process.env.HTTPS_PROXY } });
  const context = await b.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await context.newPage();
  await context.addInitScript(() => {
    if (!location.hostname.includes('joyid')) return;
    for (const method of ['create', 'get']) {
      const orig = navigator.credentials[method].bind(navigator.credentials);
      navigator.credentials[method] = async (opts) => {
        try {
          const r = await orig(opts);
          let extra = '';
          const resp = r && r.response;
          if (method === 'create' && resp && resp.getAuthenticatorData) {
            const ad = new Uint8Array(resp.getAuthenticatorData());
            extra = ' aaguid=' + [...ad.slice(37, 53)].map((x) => x.toString(16).padStart(2, '0')).join('');
          }
          console.error('[probe] credentials.' + method + ' ok' + extra);
          return r;
        } catch (e) { console.error('[probe] credentials.' + method + ' failed: ' + e); throw e; }
      };
    }
  });
  await page.goto(process.env.EMBERS_URL || 'https://akane-cn.github.io/embers/');
  await page.waitForFunction(() => window.embers && embers.store.getState().chainStatus !== 'unknown', null, { timeout: 60000 });
  log('chainStatus', await page.evaluate(() => embers.store.getState().chainStatus));
  await page.getByText('Connect wallet (testnet)').click();
  const item = (t) => page.locator('ccc-selecting-scene ccc-button').filter({ hasText: t }).first();
  const clickItem = async (t) => { const i = item(t); await i.waitFor({ timeout: 20000 }); const bb = await i.boundingBox(); await page.mouse.click(bb.x + bb.width / 2, bb.y + bb.height / 2); };
  let popup;
  await page.waitForTimeout(2000);
  const jb = await page.locator('ccc-button').filter({ hasText: 'JoyID' }).first().boundingBox();
  await page.mouse.click(jb.x + jb.width / 2, jb.y + jb.height / 2);
  for (let i = 0; i < 20; i++) {
    const t = (await page.locator('ccc-button').allInnerTexts()).map((x) => x.trim());
    if (t.includes('CKB')) break;
    await page.waitForTimeout(500);
  }
  await page.screenshot({ path: dir + '01-connector.png' });
  const texts = (await page.locator('ccc-button').allInnerTexts()).map((x) => x.trim());
  const idx = texts.indexOf('CKB');
  log('connector entries', JSON.stringify(texts), 'CKB at', idx);
  const bb = await page.locator('ccc-button').nth(idx).boundingBox();
  const pp = page.waitForEvent('popup', { timeout: 20000 }).catch(() => undefined);
  await page.mouse.click(bb.x + bb.width / 2, bb.y + bb.height / 2);
  popup = await pp;
  if (!popup) throw new Error('no JoyID popup');
  let created = false;
  popup.on('console', (m) => { const t = m.text(); if (t.startsWith('[probe]')) { log('popup', t); if (/create ok/.test(t)) created = true; } });
  await popup.waitForURL(/joyid\.dev|joy\.id/, { timeout: 30000 });
  await popup.waitForLoadState('domcontentloaded').catch(() => {});
  log('popup at', popup.url().split('?')[0]);
  const cdp = await context.newCDPSession(popup);
  await cdp.send('WebAuthn.enable', { enableUI: false });
  await cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', ctap2Version: 'ctap2_1', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true, defaultBackupEligibility: true, defaultBackupState: true } });
  let opener = 'unreadable';
  for (let i = 0; i < 10 && opener === 'unreadable'; i++) { opener = await popup.evaluate(() => (window.opener ? 'present' : 'null')).catch(() => 'unreadable'); if (opener === 'unreadable') await popup.waitForTimeout(1000); }
  log('popup window.opener', opener);
  await popup.getByRole('button', { name: 'Create New' }).waitFor({ timeout: 60000 });
  await popup.screenshot({ path: dir + '02-popup.png' });
  await popup.getByRole('button', { name: 'Create New' }).click();
  await popup.waitForTimeout(3000);
  await popup.screenshot({ path: dir + '02b-after-create.png', fullPage: true });
  log('after create text', (await popup.evaluate(() => document.body.innerText)).replace(/\s+/g,' ').slice(0, 400));
  const primaryRe = /^(Authenticate|Continue|Next|Confirm|Authorize|Approve|Connect|Sign in|Register|Done|OK|Allow|Agree|Create)/i;
  const tried = new Set(['Create New']);
  let outcome = 'unknown';
  for (let step = 1; step <= 8 && outcome === 'unknown'; step++) {
    await popup.waitForTimeout(3000);
    const wallet = await page.evaluate(() => embers.store.getState().wallet && embers.store.getState().wallet.address).catch(() => null);
    if (wallet) { outcome = 'connected'; log('connected', wallet); break; }
    if (popup.isClosed()) { log('popup closed'); break; }
    const text = (await popup.evaluate(() => document.body.innerText).catch(() => '')).replace(/\s+/g, ' ');
    if (/not supported in current environment/i.test(text)) { outcome = 'gated'; await popup.screenshot({ path: dir + '03-gated.png' }); break; }
    const visible = (await popup.locator('button:visible').allInnerTexts().catch(() => [])).map((x) => x.trim()).filter(Boolean);
    log('step', step, JSON.stringify(visible), text.slice(0, 160));
    const name = popup.locator('input[type=text]:visible, input:not([type]):visible').first();
    if ((await name.count()) > 0 && (await name.inputValue().catch(() => '')) === '') await name.fill('embers' + (Date.now() % 100000)).catch(() => {});
    const primary = visible.find((x) => primaryRe.test(x) && !tried.has(x));
    if (primary) { tried.add(primary); await popup.getByRole('button', { name: primary, exact: true }).first().click({ timeout: 10000 }).catch(() => {}); log('clicked', primary); }
  }
  log('RESULT', JSON.stringify({ opener, credentialCreated: created, outcome }));
  if (outcome === 'connected') log('JoyID accepted a virtual authenticator: convert this canary into a full test.');
  else if (!(opener === 'present' && created && outcome === 'gated')) process.exitCode = 1;
  await b.close();
})().catch((e) => { console.error('FAILED', e.message); process.exit(1); });
