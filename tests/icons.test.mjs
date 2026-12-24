// アイコン: 画面・manifest・Service Worker の参照先が実在し、大きさが宣言どおりで、透明部分がないこと
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (f) => fs.readFileSync(new URL('../' + f, import.meta.url));
const png = (f) => { const b = read(f); return { w: b.readUInt32BE(16), h: b.readUInt32BE(20), color: b[25] }; };
const strip = (u) => u.replace('./', '').split('?')[0];
const html = read('index.html').toString(), sw = read('sw.js').toString();
const refs = [
  ...[...html.matchAll(/<link rel="(?:apple-touch-)?icon"[^>]*sizes="(\d+)x\d+" href="([^"]+)"/g)].map((m) => [m[2], +m[1]]),
  ...JSON.parse(read('manifest.webmanifest')).icons.map((i) => [i.src, parseInt(i.sizes, 10)]),
];

test('アイコンの参照先・大きさ・不透明', () => {
  assert.equal(refs.length, 6);
  for (const [url, size] of refs) {
    const { w, h, color } = png(strip(url));
    assert.deepEqual([w, h], [size, size], url);
    assert.equal(color, 2, `${url} は透明なしの RGB`);
    assert.ok(sw.includes(`'./${url.replace('./', '')}'`), `${url} がオフライン用に保存される`);
  }
});
