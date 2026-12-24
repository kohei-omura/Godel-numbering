import test from 'node:test';
import assert from 'node:assert/strict';
import { core as C } from './load-core.mjs';

const SAMPLES = ['A', 'AB', '高坂麗奈', '😀', 'a b\n\tc', 'ゲーデル😀Ω', '\u0000'];

test('3方式すべてで往復一致する', () => {
  for (const s of SAMPLES) {
    assert.equal(C.decodePrime(C.encodePrime(s).value), s, `prime: ${s}`);
    assert.equal(C.decodeConcat(C.encodeConcat(s).value), s, `concat: ${s}`);
    const r = C.encodePairing(s);
    assert.equal(C.decodePairing(r.value, r.n), s, `pairing: ${s}`);
  }
});

test('既知の値', () => {
  assert.equal(C.encodeConcat('AB').value, 1000066000067n);
  assert.equal(C.encodePrime('AB').value, 2n ** 66n * 3n ** 67n);
  assert.equal(C.approx('995'), '約 1.0 × 10^3');
  assert.equal(C.isqrt(10n ** 40n + 5n), 10n ** 20n);
});

test('範囲外の符号値は日本語のエラーになる（Invalid code point を出さない）', () => {
  const bad = [
    () => C.decodeConcat(1000000n),            // 符号値 0
    () => C.decodePrime(2n ** 2000000n),       // 符号値 > U+10FFFF+1
    () => C.decodePairing(0n, 1),
  ];
  for (const f of bad) {
    assert.throws(f, (e) => !/Invalid code point/.test(e.message) && /符号値/.test(e.message));
  }
});

test('方式③: 不正な n でも長時間ループしない', () => {
  const t = performance.now();
  assert.throws(() => C.decodePairing(5n, 200000));
  assert.throws(() => C.decodePairing(123456789n, 100000000));
  assert.ok(performance.now() - t < 100, 'should fail fast');
});

test('方式①の桁数推定は実際の桁数と±1以内', () => {
  for (const s of ['AB', '高坂麗奈', 'x'.repeat(40), '😀😀😀']) {
    const real = C.digitsOf(C.encodePrime(s).value);
    const est = C.estimatePrimeDigits(s);
    assert.ok(Math.abs(real - est) <= 1, `${s}: real ${real} est ${est}`);
  }
});

test('方式①は上限桁数を超える入力を計算せずに拒否する', () => {
  const t = performance.now();
  assert.throws(() => C.encodePrime('あ'.repeat(200)), /桁/);
  assert.ok(performance.now() - t < 200, 'should reject without computing');
  assert.ok(C.estimatePrimeDigits('あ'.repeat(200)) > C.PRIME_MAX_DIGITS);
});

test('数値入力の正規化（全角・空白・改行・カンマ）', () => {
  assert.equal(C.normalizeIntInput(' １０００,０６６ 000\n067 '), '1000066000067');
  assert.equal(C.normalizeIntInput('２：１２３４'), '2:1234');
  assert.equal(C.normalizeIntInput('1_000_066'), '1000066');
});

test('方式①: 大小の符号値が混ざっても往復一致する（剰余木の見当が外れる場合）', () => {
  const pool = ['\0', 'a', 'z', 'é', 'あ', '高', '\uFFFF', '😀'];
  let seed = 7;
  const rnd = (n) => (seed = (seed * 48271) % 2147483647) % n;
  for (let t = 0; t < 40; t++) {
    const s = Array.from({ length: 1 + rnd(7) }, () => pool[rnd(pool.length)]).join('');
    assert.equal(C.decodePrime(C.encodePrime(s).value), s, JSON.stringify(s));
  }
  assert.equal(C.decodePrime(C.encodePrime('\0'.repeat(300)).value), '\0'.repeat(300));
  assert.equal(C.decodePrime(C.encodePrime('\u{10FFFF}').value), '\u{10FFFF}');
});

test('方式①: 構造が違う数は拒否する', () => {
  for (const n of [3n, 2n * 5n, 2n ** 5n * 3n ** 2n * 7n, 2n ** 66n * 1000003n, 2n ** 9n * 3n ** 9n * 11n ** 40n]) {
    assert.throws(() => C.decodePrime(n), /構造ではありません/, String(n));
  }
});

test('桁数は文字列に直した長さと必ず一致する（10の累乗の境目を含む）', () => {
  for (let k = 0; k < 400; k += 7) {
    for (const n of [10n ** BigInt(k), 10n ** BigInt(k) - 1n, 10n ** BigInt(k) + 1n, 7n ** BigInt(k)]) {
      if (n >= 0n) assert.equal(C.digitsOf(n), n.toString().length, `k=${k}`);
    }
  }
});

test('整数平方根は境目でも正しい', () => {
  for (let i = 0n; i < 3000n; i++) { const r = C.isqrt(i); assert.ok(r * r <= i && (r + 1n) ** 2n > i); }
  for (let i = 5; i < 900; i += 13) {
    const b = (1n << BigInt(i)) + 3n;
    assert.equal(C.isqrt(b * b), b); assert.equal(C.isqrt(b * b - 1n), b - 1n); assert.equal(C.isqrt(b * b + 1n), b);
  }
});

test('素数表と仕事の単位（Worker と同じ入口）', () => {
  assert.deepEqual([0, 1, 2, 3, 24, 999].map((i) => C.primeAt(i)), [2, 3, 5, 7, 97, 7919]);
  const out = [];
  C.runJob({ id: 1, type: 'encode', method: 3, str: 'AB' }, (m) => out.push(m));
  assert.equal(out[0].text, String((66 + 67) * (66 + 67 + 1) / 2 + 67));
  assert.equal(out[1].done, true);
  C.runJob({ id: 2, type: 'decode', method: 3, text: `2:${out[0].text}` }, (m) => out.push(m));
  assert.equal(out[2].result, 'AB');
});
