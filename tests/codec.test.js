'use strict';
const assert = require('node:assert/strict');
const codec = require('../www/js/codec.js');

const cases = [
  { c: '😏', t: "Hey Ella let's catch up later 😃🔥" },
  { c: '🔐', t: 'مرحباً بالعالم! بِسْمِ اللَّهِ ❤️🎉' },
  { c: '❤️', t: 'Heart VS16 carrier + عربية + EN 😎' },
  { c: '👩‍❤️‍👨', t: 'ZWJ family + 日本語 🚀' },
  { c: '🏴󠁧󠁢󠁥󠁮󠁧󠁿', t: 'Flag carrier + emojis 👍🏽' },
  { c: '🔥', t: 'A'.repeat(2048) }
];

for (const item of cases) {
  const e = codec.encode(item.c, item.t);
  assert.equal(e.ok, true);
  assert.equal(e.verified, true);
  assert.equal(e.format, 'vs');
  const d = codec.decode(e.encoded);
  assert.equal(d.ok, true);
  assert.equal(d.carrier, item.c);
  assert.equal(d.message, item.t);
}

// Verify prior real samples still decode cleanly
const vsSample = "😏󠄸󠅕󠅩󠄐󠄵󠅜󠅜󠅑󠄐󠅜󠅕󠅤󠄗󠅣󠄐󠅓󠅑󠅤󠅓󠅘󠄐󠅥󠅠󠄐󠅜󠅑󠅤󠅕󠅢󠅎";
assert.equal(codec.decode(vsSample).message, "Hey Ella let's catch up later^");

const ec2Sample = "🔐⁣󠅫󠄒󠅦󠄒󠄪󠄒󠄵󠄳󠄢󠄒󠄜󠄒󠅕󠄒󠄪󠄠󠄜󠄒󠅔󠄒󠄪󠄒󠅃󠄵󠅛󠅗󠅃󠅆󠅁󠅞󠅅󠅩󠄲󠄾󠅂󠅃󠄴󠅧󠅞󠄥󠅙󠄴󠄨󠄺󠄝󠅉󠅗󠅧󠄒󠅭⁤";
assert.equal(codec.decode(ec2Sample).format, 'ec2');
assert.equal(codec.decode(ec2Sample).message, "HI IT'S ME 😃😃");

for (const plain of ['😀', '❤️', '✈️', '👩‍❤️‍👨', '🏴󠁧󠁢󠁥󠁮󠁧󠁿', 'Hello', '']) {
  assert.equal(codec.decode(plain).ok, false);
}
const bad = '🔒' + String.fromCodePoint(0xe0100 + (0xff - 16), 0xe0100 + (0xc0 - 16));
assert.equal(codec.decode(bad).status, 'corrupted');
console.log(`All ${cases.length} VS-UTF8 emoji round-trips + legacy compatibility tests passed.`);
