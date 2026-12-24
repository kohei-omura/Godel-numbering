// 性能と画質
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { open, skip, until } from './browser.mjs';

test('巨大な数でも画面が止まらず、全桁を正しく表示・検証できる', { skip }, async () => {
  const { browser, page, errors } = await open();
  try {
    await page.evaluate(() => { window.gap = 0; let last = performance.now();
      (function f() { const n = performance.now(); gap = Math.max(gap, n - last); last = n; requestAnimationFrame(f); })(); });
    await page.fill('#encIn', '高'.repeat(15));
    await until(page, () => shown && shown.text.length > 700000);
    // ビューアは見えている行だけを描き、どこまで送っても本物の桁と一致する
    for (const pos of [0, 0.5, 1]) {
      const ok = await page.evaluate(async (p) => {
        const box = $('num'); box.scrollTop = box.scrollHeight * p;
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        const win = document.querySelector('.vwin'), lines = win.textContent.split('\n');
        const joined = lines.join('');
        return { size: joined.length, hit: shown.text.includes(joined), end: shown.text.endsWith(joined) };
      }, pos);
      assert.ok(ok.hit && ok.size > 0 && ok.size < 5000, JSON.stringify(ok));
      if (pos === 1) assert.ok(ok.end, '最後の桁まで届く');
    }
    await page.click('#verifyBtn');
    await page.waitForSelector('#matchBadge:not(.hidden)', { timeout: 20000 });
    assert.equal(await page.isVisible('#decBig'), true);
    const gap = await page.evaluate(() => gap);
    assert.ok(gap < 1000, `画面の停止は最大 ${gap.toFixed(0)}ms`);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test('入力し直すと、計算中の古い仕事は捨てて最新だけを表示する', { skip }, async () => {
  const { browser, page } = await open();
  try {
    await page.evaluate(() => { $('encIn').value = '高'.repeat(42); runEncode(); $('encIn').value = 'AB'; runEncode(); });
    await until(page, () => shown && shown.str === 'AB');
    assert.equal(await page.evaluate(() => shown.text), (2n ** 66n * 3n ** 67n).toString());
  } finally { await browser.close(); }
});

test('肖像: 実画素で描画・4096px PNG を保存・同じ入力なら同じ絵', { skip }, async () => {
  const { browser, page } = await open({ deviceScaleFactor: 3, reducedMotion: 'reduce' });
  try {
    await page.locator('#art').scrollIntoViewIfNeeded();
    await until(page, () => $('art').width === Math.round($('art').clientWidth * 3));
    const [a, b, c] = await page.evaluate(() => {
      const shot = (str) => { portrait.set({ method: 2, str, text: concatText(str) }); return portrait.render(400).toDataURL(); };
      return [shot('高坂'), shot('麗奈'), shot('高坂')];
    });
    assert.equal(a, c); assert.notEqual(a, b);
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#saveArt')]);
    const png = fs.readFileSync(await dl.path());
    assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [4096, 4096]);
  } finally { await browser.close(); }
});
