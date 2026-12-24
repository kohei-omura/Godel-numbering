// 画面テスト共通: Playwright が無い環境ではスキップする
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
export let chromium = null;
try { ({ chromium } = createRequire(import.meta.url)('playwright')); } catch { /* skip */ }
export const skip = !chromium && 'playwright なし';
export const PAGE = 'file://' + fileURLToPath(new URL('../index.html', import.meta.url));
export async function open(opts = {}, init) {
  const browser = await chromium.launch();
  const page = await browser.newPage({ bypassCSP: true, viewport: { width: 375, height: 812 }, ...opts });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  if (init) await page.addInitScript(init);
  await page.goto(PAGE);
  await page.waitForSelector('#cardCmp:not(.hidden)');
  return { browser, page, errors };
}
// 固定の待ち時間は使わず、条件が成り立つまで待つ
export const until = (page, fn, arg) => page.waitForFunction(fn, arg, { timeout: 20000 });
