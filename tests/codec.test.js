'use strict';

const assert = require('node:assert/strict');
const codec = require('../www/js/codec.js');

const cases = [
  { carrier: '😀', text: 'Hello, Emoji Cipher!' },
  { carrier: '🔐', text: 'مرحباً بالعالم! هذه رسالة سرية عربية مع التشكيل: بِسْمِ اللَّهِ' },
  { carrier: '❤️', text: 'Heart carrier with natural VS16 + عربية + English!' },
  { carrier: '✈️', text: 'Travel emoji with VS16\nLine 2\tTab' },
  { carrier: '👩‍❤️‍👨', text: 'ZWJ family emoji carrier! 日本語 한국어 Ελληνικά Кириллица 🎉' },
  { carrier: '🔥', text: 'A'.repeat(2048) }
];

for (const item of cases) {
  const enc = codec.encode(item.carrier, item.text);
  assert.equal(enc.ok, true, `Encode failed for ${item.carrier}`);
  assert.equal(enc.verified, true, `Round-trip verify failed for ${item.carrier}`);
  const dec = codec.decode(enc.encoded);
  assert.equal(dec.ok, true, `Decode failed for ${item.carrier}`);
  assert.equal(dec.message, item.text, `Decoded text mismatch for ${item.carrier}`);
}

for (const plain of ['😀', '❤️', '✈️', '👩‍❤️‍👨', 'Hello world', '']) {
  const dec = codec.decode(plain);
  assert.equal(dec.ok, false, `Expected no hidden data for "${plain}"`);
  assert.ok(dec.status === 'no_hidden_data' || dec.status === 'empty_input');
}

const corrupted = '🔒' + String.fromCodePoint(0xe0100 + (0xff - 16), 0xe0100 + (0xc0 - 16));
const badRes = codec.decode(corrupted);
assert.equal(badRes.ok, false);
assert.equal(badRes.status, 'corrupted');
assert.equal(badRes.byteLength, 2);

console.log(`All ${cases.length} round-trip & edge-case tests passed.`);
