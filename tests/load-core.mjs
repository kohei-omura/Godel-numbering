// index.html の @core-begin〜@core-end を Node の vm で読み込み、関数を取り出す
import fs from 'node:fs';
import vm from 'node:vm';

const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const a = html.indexOf('/* @core-begin');
const b = html.indexOf('/* @core-end */');
if (a < 0 || b < 0) throw new Error('core markers not found in index.html');

const NAMES = [
  'encodePrime', 'decodePrime', 'encodeConcat', 'decodeConcat',
  'encodePairing', 'decodePairing', 'digitsOf', 'approx', 'isqrt',
  'estimatePrimeDigits', 'normalizeIntInput', 'PRIME_MAX_DIGITS',
  'primeAt', 'compareJob', 'runJob',
];
const ctx = {};
vm.createContext(ctx);
vm.runInContext(
  html.slice(a, b) +
    `;this.api={${NAMES.map((n) => `${n}:typeof ${n}==='undefined'?undefined:${n}`).join(',')}};`,
  ctx,
);
export const core = ctx.api;
