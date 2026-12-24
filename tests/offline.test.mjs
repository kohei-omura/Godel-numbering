// 実際に HTTP で配信し、Service Worker 登録後に回線を切っても動くこと・更新が届くことを確かめる
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import { chromium, skip } from './browser.mjs';

const TYPES = { html: 'text/html', js: 'text/javascript', webmanifest: 'application/manifest+json', png: 'image/png' };
test('オフライン動作と更新', { skip }, async () => {
  let extra = '';
  const server = http.createServer((q, s) => {
    const name = q.url.split('?')[0].slice(1) || 'index.html';
    if (!['index.html', 'sw.js', 'manifest.webmanifest', 'icon.png', 'icon-192.png', 'apple-touch-icon.png', 'favicon-32.png'].includes(name)) { s.writeHead(404); return s.end(); }
    s.writeHead(200, { 'content-type': TYPES[name.split('.').pop()] });
    const body = fs.readFileSync(new URL('../' + name, import.meta.url));
    s.end(name === 'index.html' ? body + extra : body);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext(), page = await ctx.newPage();
    const url = `http://127.0.0.1:${server.address().port}/`;
    await page.goto(url);
    await page.waitForFunction(() => navigator.serviceWorker.controller);
    extra = '<!-- v-next --><i id="vnext"></i>';
    await page.reload();
    assert.equal(await page.locator('#vnext').count(), 1, '再読み込みで新しい版が届く');
    await ctx.setOffline(true);
    await page.reload();
    await page.waitForSelector('#cardCmp:not(.hidden)');
    assert.equal(await page.textContent('#digits'), '70,287');
  } finally { await browser.close(); server.close(); }
});
