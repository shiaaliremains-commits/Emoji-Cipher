'use strict';
const assert = require('node:assert/strict');
const codec = require('../www/js/codec.js');

// Exact EC2 sample from external site
const ec2Sample = "🔐⁣󠅫󠄒󠅦󠄒󠄪󠄒󠄵󠄳󠄢󠄒󠄜󠄒󠅕󠄒󠄪󠄠󠄜󠄒󠅔󠄒󠄪󠄒󠅃󠄵󠅛󠅗󠅃󠅆󠅁󠅞󠅅󠅩󠄲󠄾󠅂󠅃󠄴󠅧󠅞󠄥󠅙󠄴󠄨󠄺󠄝󠅉󠅗󠅧󠄒󠅭⁤";
const ec2Dec = codec.decode(ec2Sample);
assert.equal(ec2Dec.ok, true);
assert.equal(ec2Dec.format, 'ec2');
assert.equal(ec2Dec.carrier, '🔐');
assert.equal(ec2Dec.message, "HI IT'S ME 😃😃");

// Byte-for-byte identical EC2 encoding
const ec2Enc = codec.encode('🔐', "HI IT'S ME 😃😃", 'ec2');
assert.equal(ec2Enc.ok, true);
assert.equal(ec2Enc.encoded, ec2Sample);

// EC2 Arabic + emoji round-trip
const ec2Ar = codec.encode('❤️', 'مرحباً من EC2 🎉', 'ec2');
assert.equal(ec2Ar.verified, true);
assert.equal(codec.decode(ec2Ar.encoded).message, 'مرحباً من EC2 🎉');

// Encrypted EC2 payload detection
const encJson = JSON.stringify({ v: 'EC2', e: 1, d: 'AAAA' });
let encVs = '🔒\u2063';
for (const b of Buffer.from(encJson, 'utf8')) encVs += b < 16 ? String.fromCodePoint(0xfe00 + b) : String.fromCodePoint(0xe0100 + b - 16);
encVs += '\u2064';
assert.equal(codec.decode(encVs).status, 'encrypted_ec2');

// VS-UTF8 round-trips + reported sample
const sample = "😏󠄸󠅕󠅩󠄐󠄵󠅜󠅜󠅑󠄐󠅜󠅕󠅤󠄗󠅣󠄐󠅓󠅑󠅤󠅓󠅘󠄐󠅥󠅠󠄐󠅜󠅑󠅤󠅕󠅢󠅎";
assert.equal(codec.decode(sample).message, "Hey Ella let's catch up later^");

for (const item of [
  { c: '😀', t: 'Hello!' },
  { c: '🔐', t: 'مرحباً بالعالم!' },
  { c: '❤️', t: 'Heart VS16 + عربية' },
  { c: '👩‍❤️‍👨', t: 'ZWJ + 日本語 🎉' },
  { c: '🔥', t: 'A'.repeat(2048) }
]) {
  const e = codec.encode(item.c, item.t, 'vs');
  assert.equal(e.verified, true);
  assert.equal(codec.decode(e.encoded).message, item.t);
}

// Tags & Zero-Width
assert.equal(codec.decode(codec.encode('😎', 'Tag text!', 'tags').encoded).message, 'Tag text!');
assert.equal(codec.encode('😎', 'مرحبا', 'tags').error, 'tags_ascii_only');
assert.equal(codec.decode(codec.encode('🔒', 'ZW مرحبا', 'zw').encoded).message, 'ZW مرحبا');

// Plain emojis & flags must not falsely decode
for (const plain of ['😀', '❤️', '✈️', '👩‍❤️‍👨', '🏴󠁧󠁢󠁥󠁮󠁧󠁿', 'Hello', '']) {
  assert.equal(codec.decode(plain).ok, false);
}
const bad = '🔒' + String.fromCodePoint(0xe0100 + (0xff - 16), 0xe0100 + (0xc0 - 16));
assert.equal(codec.decode(bad).status, 'corrupted');
console.log('All codec tests passed (EC2 exact match, VS-UTF8, Tags, ZW, encrypted EC2, flags, corrupted).');
