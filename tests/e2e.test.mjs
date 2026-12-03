// 実ブラウザ（Playwright/Chromium）での画面テスト。Playwright が無い環境では自動でスキップ。
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

let chromium = null;
try { ({ chromium } = createRequire(import.meta.url)('playwright')); } catch { /* skip */ }
const URL_ = 'file://' + fileURLToPath(new URL('../index.html', import.meta.url));

test('画面の動作', { skip: !chromium && 'playwright なし' }, async (t) => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 375, height: 812 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(URL_);
  await page.waitForSelector('#cardNum:not(.hidden)');

  await t.test('スマホ幅で横スクロールが出ない', async () => {
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 375);
  });

  await t.test('3方式で「デコードで検証」すると往復一致が表示される', async () => {
    for (const m of ['1', '2', '3']) {
      await page.click('#tabEnc');
      await page.click(`.seg button[data-m="${m}"]`);
      await page.fill('#encIn', '高坂麗奈😀');
      await page.waitForTimeout(400);
      await page.click('#verifyBtn');
      await page.waitForSelector('#matchBadge:not(.hidden)', { timeout: 3000 });
      assert.equal(await page.textContent('#decOut'), '高坂麗奈😀', `method ${m}`);
    }
  });

  await t.test('全角・改行混じりの数値もデコードできる', async () => {
    await page.click('.seg button[data-m="2"]');
    await page.fill('#decIn', '１００００６６\n００００６７');
    await page.waitForTimeout(400);
    assert.equal(await page.textContent('#decOut'), 'AB');
  });

  await t.test('不正値は日本語エラー・コピーボタンは無効', async () => {
    await page.fill('#decIn', '1000000');
    await page.waitForTimeout(400);
    assert.match(await page.textContent('#decWarn'), /符号値 0/);
    assert.equal(await page.isDisabled('#copyDecOut'), true);
  });

  await t.test('長文でも固まらない（②選択時に比較バーが①を全計算しない）', async () => {
    await page.click('#tabEnc');
    await page.click('.seg button[data-m="2"]');
    const t0 = Date.now();
    await page.fill('#encIn', 'あ'.repeat(2000));
    await page.waitForSelector('#bars .val:has-text("推定")', { timeout: 5000 });
    assert.ok(Date.now() - t0 < 3000, `took ${Date.now() - t0}ms`);
  });

  await t.test('①で上限超えは計算せず警告', async () => {
    await page.click('.seg button[data-m="1"]');
    await page.waitForTimeout(400);
    assert.match(await page.textContent('#encWarn'), /計算上限/);
    assert.equal(await page.isVisible('#cardCmp'), true);
  });

  assert.deepEqual(errors, []);
  await browser.close();
});
