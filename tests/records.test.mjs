// 履歴・お気に入り・引き継ぎコード
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import { chromium, skip, until } from './browser.mjs';

// 保存場所（localStorage・クリップボード）を本番と同じ条件で使うため、HTTP で配信する
async function site() {
  const server = http.createServer((q, s) => {
    if (q.url !== '/') { s.writeHead(404); return s.end(); }
    s.writeHead(200, { 'content-type': 'text/html' }); s.end(fs.readFileSync(new URL('../index.html', import.meta.url)));
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${server.address().port}/`, browser = await chromium.launch(), errors = [];
  const app = async (init, arg) => { // 1つの context = 1つのホーム画面アプリ（別々の保存場所）
    const ctx = await browser.newContext({ viewport: { width: 375, height: 812 }, serviceWorkers: 'block', bypassCSP: true });
    await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: url.slice(0, -1) });
    const page = await ctx.newPage(); page.on('pageerror', (e) => errors.push(e.message));
    if (init) await page.addInitScript(init, arg);
    await page.goto(url); await page.waitForSelector('#cardCmp:not(.hidden)');
    return page;
  };
  return { app, errors, close: async () => { await browser.close(); server.close(); } };
}
const type = async (page, text) => {
  if (!(await page.isVisible('#encIn'))) await page.click('#tabEnc');
  await page.fill('#encIn', text); await page.locator('#encIn').blur();
  await until(page, (t) => (records.read()[0] || {}).t === t, text);
};
const texts = (page) => page.evaluate(() => records.read().map((x) => (x.f ? '★' : '') + x.t));

test('履歴とお気に入り', { skip }, async () => {
  const s = await site();
  try {
    const page = await s.app();
    assert.deepEqual(await texts(page), [], '開いただけでは記録しない');
    await page.fill('#encIn', '途中'); await until(page, () => shown && shown.str === '途中');
    assert.deepEqual(await texts(page), [], '打っている途中は記録しない');
    await type(page, 'AB'); await type(page, '<b>数</b>'); await type(page, 'AB');
    assert.deepEqual(await texts(page), ['AB', '<b>数</b>'], '同じ言葉は1件にまとめ、新しい順');
    await page.click('.seg button[data-m="2"]');
    await until(page, () => records.read()[0].m === 2);
    await page.click('#favBtn');
    await until(page, () => $('favBtn').getAttribute('aria-pressed') === 'true');
    await page.reload(); await page.click('#tabLog');
    assert.deepEqual(await texts(page), ['★AB', '<b>数</b>'], '開き直しても残る');
    assert.equal(await page.locator('#logs b').count(), 0, 'タグとして解釈しない');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 375);
    await page.click('#logFav'); assert.equal(await page.locator('#logs .log-main').count(), 1);
    await page.click('#logs .log-main');
    await until(page, () => tab === 'enc' && shown && shown.str === 'AB' && shown.method === 2);
    await page.click('#tabLog'); await page.click('#logAll');
    await page.click('#logClear'); assert.deepEqual(await texts(page), ['★AB'], 'お気に入りは残る');
    await page.click('#toastUndo'); assert.deepEqual(await texts(page), ['★AB', '<b>数</b>'], '元に戻せる');
    await page.click('#logs li:first-child .log-i:last-child'); assert.deepEqual(await texts(page), ['<b>数</b>']);
    await page.click('#toastUndo'); assert.deepEqual(await texts(page), ['★AB', '<b>数</b>']);
    // 件数の上限と、壊れた保存データ
    const n = await page.evaluate(() => { const l = Array.from({ length: 250 }, (_, i) => ({ t: 'w' + i, m: 1, n: 1, at: i + 1, f: i < 5 })); return records.merge(l).length; });
    assert.equal(n, 105);
    await page.evaluate(() => localStorage.setItem('godel_history', '{壊れた')); await page.reload();
    await page.click('#tabLog'); assert.equal(await page.locator('#logs .none').count(), 1);
    await type(page, '復旧'); assert.deepEqual(await texts(page), ['復旧']);
    assert.deepEqual(s.errors, []);
  } finally { await s.close(); }
});

test('保存が禁止された環境でも変換は使える', { skip }, async () => {
  const s = await site();
  try {
    const page = await s.app(() => { Object.defineProperty(window, 'localStorage', { get() { throw new Error('denied'); } }); });
    await page.fill('#encIn', 'AB'); await page.locator('#encIn').blur();
    await until(page, () => shown && shown.str === 'AB');
    assert.deepEqual(s.errors, []);
  } finally { await s.close(); }
});

test('引き継ぎ: 古いアプリ → 入れ直した空のアプリ', { skip }, async () => {
  const s = await site();
  const home = () => { Object.defineProperty(navigator, 'standalone', { value: true }); };
  try {
    const old = await s.app();
    await type(old, '高坂麗奈🎺'); await old.click('#favBtn'); await type(old, '数の言語');
    await old.evaluate(() => localStorage.setItem('fxnavi_gh', 'secret'));
    await old.click('#tabLog'); await old.click('#moveCopy');
    await until(old, () => /コピーしました/.test($('toastText').textContent));
    const code = await old.evaluate(() => navigator.clipboard.readText());
    assert.ok(code.startsWith('GODEL-MOVE1:'));
    assert.ok(!Buffer.from(code.slice(12), 'base64').toString().includes('secret'), '同じ場所にある別アプリのデータは入れない');

    const fresh = await s.app(home);
    assert.equal(await fresh.isVisible('#movebar .movecard'), true, '入れ直し直後は案内が出る');
    await fresh.evaluate((c) => navigator.clipboard.writeText(c), code);
    await Promise.all([fresh.waitForEvent('load'), fresh.click('#movebar [data-move=paste]')]);
    assert.deepEqual(await texts(fresh), ['数の言語', '★高坂麗奈🎺']);
    assert.equal(await fresh.evaluate(() => navigator.clipboard.readText()), '', 'クリップボードを空にする');
    assert.equal(await fresh.isVisible('#movebar .movecard'), false, '引き継いだ後は案内が消える');

    const used = await s.app(home); await type(used, '新しい記録');
    await used.evaluate(() => navigator.clipboard.writeText('関係ない文')); await used.click('#tabLog'); await used.click('#movePaste');
    await used.waitForSelector('#movepaste_s', { state: 'visible' });
    await used.fill('#movepaste_s', code);
    await Promise.all([used.waitForEvent('load'), used.click('#movePaste')]);
    assert.deepEqual((await texts(used)).sort(), ['新しい記録', '数の言語', '★高坂麗奈🎺'].sort(), '今ある記録と合わせる');

    const visitor = await s.app();
    assert.equal(await visitor.isVisible('#movebar .movecard'), false, 'ブラウザで初めて開いた人には出さない');
    assert.deepEqual(s.errors, []);
  } finally { await s.close(); }
});
