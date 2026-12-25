'use strict';
const assert = require('node:assert/strict');
const codec = require('../www/js/codec.js');

const sample = "😏󠄸󠅕󠅩󠄐󠄵󠅜󠅜󠅑󠄐󠅜󠅕󠅤󠄗󠅣󠄐󠅓󠅑󠅤󠅓󠅘󠄐󠅥󠅠󠄐󠅜󠅑󠅤󠅕󠅢󠅎";
const sd = codec.decode(sample);
assert.equal(sd.ok, true);
assert.equal(sd.message, "Hey Ella let's catch up later^");

for (const item of [
  { c: '😀', t: 'Hello!' },
  { c: '🔐', t: 'مرحباً بالعالم! بِسْمِ اللَّهِ' },
  { c: '❤️', t: 'Heart VS16 + عربية + EN' },
  { c: '👩‍❤️‍👨', t: 'ZWJ + 日本語 🎉' },
  { c: '🔥', t: 'A'.repeat(2048) }
]) {
  const e = codec.encode(item.c, item.t, 'vs');
  assert.equal(e.verified, true);
  assert.equal(codec.decode(e.encoded).message, item.t);
}

const tg = codec.encode('😎', 'Tag text!', 'tags');
assert.equal(codec.decode(tg.encoded).format, 'tags');
assert.equal(codec.encode('😎', 'مرحبا', 'tags').error, 'tags_ascii_only');

const zw = codec.encode('🔒', 'ZW مرحبا', 'zw');
assert.equal(codec.decode(zw.encoded).format, 'zw');
assert.equal(codec.decode(zw.encoded).message, 'ZW مرحبا');

// ZWNJ/ZWJ variant (StegoToolkit style)
const msg = 'Hi!';
let alt = '🔥';
for (const byte of Buffer.from(msg, 'utf8')) {
  for (let bit = 7; bit >= 0; bit -= 1) alt += ((byte >> bit) & 1) ? '\u200D' : '\u200C';
}
assert.equal(codec.decode(alt).format, 'zw_alt');
assert.equal(codec.decode(alt).message, 'Hi!');

for (const plain of ['😀', '❤️', '✈️', '👩‍❤️‍👨', '🏴󠁧󠁢󠁥󠁮󠁧󠁿', 'Hello', '']) {
  assert.equal(codec.decode(plain).ok, false);
}
const bad = '🔒' + String.fromCodePoint(0xe0100 + (0xff - 16), 0xe0100 + (0xc0 - 16));
assert.equal(codec.decode(bad).status, 'corrupted');
console.log('All universal codec tests passed (VS, Tags, ZW, ZW-alt, flags, corrupted).');
