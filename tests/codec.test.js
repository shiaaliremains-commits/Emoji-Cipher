'use strict';

const assert = require('node:assert/strict');
const codec = require('../www/js/codec.js');

// Verify user's exact reported sample
const sample = "😏󠄸󠅕󠅩󠄐󠄵󠅜󠅜󠅑󠄐󠅜󠅕󠅤󠄗󠅣󠄐󠅓󠅑󠅤󠅓󠅘󠄐󠅥󠅠󠄐󠅜󠅑󠅤󠅕󠅢󠅎󠅎";
const sd = codec.decode(sample);
assert.equal(sd.ok, true);
assert.equal(sd.format, 'vs');
assert.equal(sd.message, "Hey Ella let's catch up later^^");

// VS-UTF8 round-trips
for (const item of [
  { c: '😀', t: 'Hello, Emoji Cipher!' },
  { c: '🔐', t: 'مرحباً بالعالم! بِسْمِ اللَّهِ' },
  { c: '❤️', t: 'Heart with VS16 + عربية + EN' },
  { c: '✈️', t: 'Line 1\nLine 2\tTab' },
  { c: '👩‍❤️‍👨', t: 'ZWJ + 日本語 🎉' },
  { c: '🔥', t: 'A'.repeat(2048) }
]) {
  const e = codec.encode(item.c, item.t, 'vs');
  assert.equal(e.ok, true);
  assert.equal(e.verified, true);
  const d = codec.decode(e.encoded);
  assert.equal(d.ok, true);
  assert.equal(d.format, 'vs');
  assert.equal(d.message, item.t);
}

// Unicode Tags round-trip + ASCII validation
const tg = codec.encode('😎', 'Secret tag message!', 'tags');
assert.equal(tg.ok, true);
assert.equal(codec.decode(tg.encoded).format, 'tags');
assert.equal(codec.decode(tg.encoded).message, 'Secret tag message!');
assert.equal(codec.encode('😎', 'مرحبا', 'tags').error, 'tags_ascii_only');

// Zero-Width Binary round-trip (English + Arabic)
const zw = codec.encode('🔒', 'ZW secret مرحبا', 'zw');
assert.equal(zw.ok, true);
assert.equal(codec.decode(zw.encoded).format, 'zw');
assert.equal(codec.decode(zw.encoded).message, 'ZW secret مرحبا');

// Plain emojis & flags must NOT produce false positives
for (const plain of ['😀', '❤️', '✈️', '👩‍❤️‍👨', '🏴󠁧󠁢󠁥󠁮󠁧󠁿', 'Hello world', '']) {
  const d = codec.decode(plain);
  assert.equal(d.ok, false, `False positive on ${plain}`);
}

// Corrupted raw VS must not crash
const bad = '🔒' + String.fromCodePoint(0xe0100 + (0xff - 16), 0xe0100 + (0xc0 - 16));
assert.equal(codec.decode(bad).status, 'corrupted');

console.log('All universal codec tests (VS-UTF8, Tags, Zero-Width, flags, corrupted) passed.');
