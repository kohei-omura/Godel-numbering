// 画面の動作
import test from 'node:test';
import assert from 'node:assert/strict';
import { open, skip, until } from './browser.mjs';

const roundTrip = async (page, text, methods = ['1', '2', '3']) => {
  for (const m of methods) {
    await page.click('#tabEnc');
    await page.click(`.seg button[data-m="${m}"]`);
    await page.fill('#encIn', text);
    await until(page, ([t, k]) => shown && shown.str === t && shown.method === +k, [text, m]);
    await page.click('#verifyBtn');
    await page.waitForSelector('#matchBadge:not(.hidden)', { timeout: 20000 });
    assert.equal(await page.textContent('#decOut'), text, `method ${m}`);
  }
};

test('画面の動作', { skip }, async (t) => {
  const { browser, page, errors } = await open();
  try {
    await t.test('スマホ幅で横スクロールが出ない', async () => {
      for (const width of [320, 375, 430]) {
        await page.setViewportSize({ width, height: 812 });
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
      }
      await page.setViewportSize({ width: 375, height: 812 });
    });
    await t.test('3方式で「デコードで検証」すると往復一致が表示される', () => roundTrip(page, '高坂麗奈😀'));
    await t.test('全角・改行混じりの数値もデコードできる', async () => {
      await page.click('.seg button[data-m="2"]');
      await page.fill('#decIn', '１００００６６\n００００６７');
      await until(page, () => $('decOut').textContent === 'AB');
    });
    await t.test('不正値は日本語エラー・コピーボタンは無効', async () => {
      await page.fill('#decIn', '1000000');
      await until(page, () => /符号値 0/.test($('decWarn').textContent));
      assert.equal(await page.isDisabled('#copyDecOut'), true);
    });
    await t.test('入力を空にすると結果が消える', async () => {
      await page.click('#tabEnc');
      await page.fill('#encIn', '');
      await until(page, () => shown === null && $('cardNum').classList.contains('hidden'));
    });
    await t.test('①で上限超えは計算せず警告・比較は表示', async () => {
      await page.click('.seg button[data-m="1"]');
      await page.fill('#encIn', 'あ'.repeat(2000));
      await until(page, () => /計算上限/.test($('encWarn').textContent) && /推定/.test($('bars').textContent));
    });
    await t.test('入力の記号はタグとして解釈されない', async () => {
      await page.click('.seg button[data-m="2"]');
      await page.fill('#encIn', '<img src=x onerror=alert(1)>');
      await until(page, () => $('mapBody').rows.length === 28);
      assert.equal(await page.locator('#mapBody img').count(), 0);
    });
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test('Web Worker が使えない環境でも同じ結果になる', { skip }, async () => {
  const { browser, page, errors } = await open({}, () => { delete window.Worker; });
  try {
    assert.equal(await page.evaluate(() => workerOK), false);
    await roundTrip(page, 'aあ😀');
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
