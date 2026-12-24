// 総点検で見つけた不具合の再発防止と、共有リンク・壁紙
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import { chromium, skip, until, open, PAGE } from './browser.mjs';

const TYPES = { html: 'text/html', js: 'text/javascript', webmanifest: 'application/manifest+json', png: 'image/png' };
const phone = { hasTouch: true, isMobile: true };

test('弱い電波: 応答が遅い時は保存済みの画面をすぐ出す', { skip }, async () => {
  let delay = 0;
  const server = http.createServer((q, s) => {
    const f = new URL('../' + (q.url.split('?')[0].slice(1) || 'index.html'), import.meta.url);
    setTimeout(() => { if (!fs.existsSync(f)) { s.writeHead(404); return s.end(); }
      s.writeHead(200, { 'content-type': TYPES[f.pathname.split('.').pop()] }); s.end(fs.readFileSync(f)); }, delay);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const browser = await chromium.launch();
  try {
    const page = await (await browser.newContext()).newPage();
    await page.goto(`http://127.0.0.1:${server.address().port}/`);
    await page.waitForFunction(() => navigator.serviceWorker.controller);
    delay = 12000; const t0 = Date.now();
    await page.goto(`http://127.0.0.1:${server.address().port}/?from=home`, { waitUntil: 'commit' });
    await page.waitForSelector('#cardCmp:not(.hidden)');
    assert.ok(Date.now() - t0 < 6000, `${Date.now() - t0}ms`);
  } finally { await browser.close(); server.closeAllConnections(); server.close(); }
});

test('画像保存: 共有が拒否されたら、もう一度押すだけで保存できる', { skip }, async () => {
  const { browser, page, errors } = await open(phone, () => {
    window.calls = []; navigator.canShare = () => true;
    navigator.share = async (d) => { calls.push(d.files[0].size); if (calls.length === 1) throw new DOMException('x', 'NotAllowedError'); };
  });
  try {
    await page.click('#saveArt');
    await until(page, () => $('saveArt').textContent === 'もう一度押して保存');
    await page.click('#saveArt');
    await until(page, () => $('saveArt').textContent === '完了');
    const calls = await page.evaluate(() => window.calls);
    assert.equal(calls.length, 2); assert.equal(calls[0], calls[1]);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test('壁紙: スマホはその端末の画素数、PCは 1290×2796 で保存する', { skip }, async () => {
  const pc = await open();
  try {
    const [dl] = await Promise.all([pc.page.waitForEvent('download'), pc.page.click('#saveWall')]);
    const png = fs.readFileSync(await dl.path());
    assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1290, 2796]);
  } finally { await pc.browser.close(); }
  const sp = await open({ ...phone, deviceScaleFactor: 3, viewport: { width: 390, height: 844 }, screen: { width: 390, height: 844 } });
  try { assert.deepEqual(await sp.page.evaluate(() => wallSize()), [1170, 2532]); } finally { await sp.browser.close(); }
});

test('壊れた記録・空の引き継ぎ・入力欄の拡大', { skip }, async () => {
  const { browser, page, errors } = await open(phone, () => Object.defineProperty(navigator, 'standalone', { value: true }));
  try {
    assert.equal(await page.evaluate(() => parseFloat(getComputedStyle($('movebar_ta')).fontSize)), 16);
    await page.click('#tabLog');
    assert.equal(await page.isDisabled('#moveCopy'), true, '運ぶ記録がなければ押せない');
    await page.evaluate(() => {
      localStorage.setItem('godel_history', JSON.stringify([
        { t: 'x', m: 'constructor', n: 1, at: 1 }, { t: 'y', m: 1, n: 1, at: 1e300 }, null, 7, { t: 5, m: 1, at: 1 }, { t: '正常', m: 1, n: 9, at: 5 }]));
      records.render();
    });
    assert.deepEqual(await page.locator('#logs .log-t').allTextContents(), ['正常']);
    assert.equal(await page.isDisabled('#moveCopy'), false);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test('検証で送った数は、方式を変えると消える（手で入れた数は残る）', { skip }, async () => {
  const { browser, page } = await open();
  try {
    await page.click('.seg button[data-m="2"]'); await until(page, () => shown && shown.method === 2);
    await page.click('#verifyBtn'); await page.waitForSelector('#matchBadge:not(.hidden)');
    await page.click('.seg button[data-m="1"]');
    assert.equal(await page.inputValue('#decIn'), ''); assert.equal(await page.isVisible('#decWarn'), false);
    await page.fill('#decIn', '12'); await page.click('.seg button[data-m="2"]');
    assert.equal(await page.inputValue('#decIn'), '12');
  } finally { await browser.close(); }
});

test('共有リンク: 開くと同じ言葉と方式になる', { skip }, async () => {
  const { browser, page, errors } = await open({ permissions: ['clipboard-read', 'clipboard-write'] });
  try {
    const word = '1+1=2 & 100% #数 <b>😀\n改行';
    await page.click('.seg button[data-m="2"]'); await page.fill('#encIn', word);
    await until(page, (w) => shown && shown.str === w && shown.method === 2, word);
    const url = await page.evaluate(() => shareURL(shown));
    await page.goto('about:blank'); await page.goto(url);
    await until(page, (w) => shown && shown.str === w && shown.method === 2, word);
    assert.equal(await page.evaluate(() => location.hash), '', '開いた後は通常のアドレスに戻す');
    assert.equal(await page.locator('#mapBody b').count(), 0);
    for (const bad of ['#m=9&t=AB', '#t=%E0%A4%A', '#m=constructor&t=', '#関係ない']) {
      await page.goto('about:blank'); await page.goto(PAGE + bad); await page.waitForSelector('#cardCmp:not(.hidden)');
    }
    // 501文字: ①は桁数の上限でカードごと隠れ、②は計算できるがリンクにはできない
    await page.fill('#encIn', 'あ'.repeat(501)); await page.waitForSelector('#shareBtn', { state: 'hidden' });
    await page.click('.seg button[data-m="2"]'); await page.waitForSelector('#shareBtn', { state: 'visible' });
    await until(page, () => $('shareBtn').disabled);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test('外部への通信はページ自身が禁止する（CSP）', { skip }, async () => {
  const browser = await chromium.launch(); // ここだけ bypassCSP なしで、本番と同じ条件
  try {
    const page = await browser.newPage(); const blocked = [];
    page.on('console', (m) => { if (m.type() === 'error') blocked.push(m.text()); });
    await page.goto(PAGE); await page.waitForSelector('#cardCmp:not(.hidden)');
    assert.equal(await page.evaluate(() => workerOK), true, '計算の Worker は動く');
    assert.deepEqual(blocked, []);
    assert.equal(await page.evaluate(() => fetch('https://example.com/').then(() => 'sent', () => 'blocked')), 'blocked');
    assert.match(blocked.join(), /Content Security Policy/);
  } finally { await browser.close(); }
});
