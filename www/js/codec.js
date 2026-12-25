(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.EmojiCipherCodec = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const VS_B0 = 0xfe00, VS_B1 = 0xfe0f;
  const VS_S0 = 0xe0100, VS_S1 = 0xe01ef;
  const TAG_0 = 0xe0000, TAG_1 = 0xe007f;
  const ZWSP = 0x200b, ZWNJ = 0x200c, ZWJ = 0x200d;
  const EC2_START = 0x2063, EC2_END = 0x2064;
  const MAX_BYTES = 65536, WARN_BYTES = 1024;

  const enc = new TextEncoder();
  const decStrict = new TextDecoder('utf-8', { fatal: true });

  const isVS = (cp) => (cp >= VS_B0 && cp <= VS_B1) || (cp >= VS_S0 && cp <= VS_S1);
  const isPres = (cp) => cp === 0xfe0e || cp === 0xfe0f;
  const isTag = (cp) => cp >= TAG_0 && cp <= TAG_1;

  const byteToVS = (b) => b < 16 ? String.fromCodePoint(VS_B0 + b) : String.fromCodePoint(VS_S0 + (b - 16));
  const vsToByte = (cp) => (cp >= VS_B0 && cp <= VS_B1) ? cp - VS_B0 : (cp >= VS_S0 && cp <= VS_S1) ? cp - VS_S0 + 16 : -1;

  function bytesToBase64Url(bytes) {
    let bin = '';
    for (let i = 0; i < bytes.length; i += 1) bin += String.fromCharCode(bytes[i]);
    const b64 = typeof btoa === 'function' ? btoa(bin) : Buffer.from(bytes).toString('base64');
    return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
  }

  function base64UrlToBytes(b64url) {
    if (typeof b64url !== 'string') return null;
    let b64 = b64url.replace(/-/g, '+').replace(/_/g, '/');
    while (b64.length % 4) b64 += '=';
    if (typeof atob === 'function') {
      const bin = atob(b64);
      const out = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
      return out;
    }
    return new Uint8Array(Buffer.from(b64, 'base64'));
  }

  function extractFirstGrapheme(str) {
    if (typeof str !== 'string') return '';
    const c = str.trim();
    if (!c) return '';
    if (typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function') {
      const it = new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(c)[Symbol.iterator]();
      const first = it.next();
      return first && first.value ? first.value.segment : '';
    }
    return Array.from(c)[0] || '';
  }

  function stripHiddenSelectors(str) {
    if (typeof str !== 'string') return '';
    const cps = Array.from(str).map((ch) => ch.codePointAt(0));
    let out = '', prevVS = false, prevCp = -1;
    for (let i = 0; i < cps.length; i += 1) {
      const cp = cps[i];
      if (isVS(cp)) {
        if (!prevVS && isPres(cp)) out += String.fromCodePoint(cp);
        prevVS = true;
      } else if (cp === EC2_START || cp === EC2_END || cp === ZWSP || cp === ZWNJ) {
        prevVS = false;
      } else if (isTag(cp)) {
        if (prevCp === 0x1f3f4) {
          let j = i;
          while (j < cps.length && isTag(cps[j])) {
            out += String.fromCodePoint(cps[j]);
            if (cps[j] === 0xe007f) { i = j; break; }
            j += 1;
          }
        }
        prevVS = false;
      } else {
        out += String.fromCodePoint(cp);
        prevVS = false;
      }
      prevCp = cp;
    }
    return out;
  }

  function hexPreview(bytes, limit) {
    const max = limit || 16;
    const s = Array.from(bytes.slice(0, max)).map((b) => b.toString(16).toUpperCase().padStart(2, '0')).join(' ');
    return bytes.length > max ? s + ' ...' : s;
  }

  function isReadable(txt) {
    if (!txt || !txt.length) return false;
    for (let i = 0; i < txt.length; i += 1) {
      const c = txt.charCodeAt(i);
      if (c < 0x20 && c !== 0x09 && c !== 0x0a && c !== 0x0d) return false;
    }
    return true;
  }

  function encode(carrierInput, secretMessage, mode) {
    const fmt = (mode === 'ec2' || mode === 'tags' || mode === 'zw') ? mode : 'vs';
    if (typeof secretMessage !== 'string' || !secretMessage.length) {
      return { ok: false, error: 'empty_message', encoded: '', carrier: '', format: fmt, byteLength: 0, vsCount: 0, verified: false };
    }
    const baseCarrier = stripHiddenSelectors(extractFirstGrapheme(carrierInput || '') || '😏');

    if (fmt === 'tags') {
      for (let i = 0; i < secretMessage.length; i += 1) {
        const c = secretMessage.charCodeAt(i);
        if (!((c >= 0x20 && c <= 0x7e) || c === 0x0a || c === 0x0d || c === 0x09)) {
          return { ok: false, error: 'tags_ascii_only', encoded: '', carrier: baseCarrier, format: fmt, byteLength: 0, vsCount: 0, verified: false };
        }
      }
      if (secretMessage.length > MAX_BYTES) return { ok: false, error: 'message_too_large', encoded: '', carrier: baseCarrier, format: fmt, byteLength: secretMessage.length, vsCount: 0, verified: false };
      let hidden = '';
      for (let i = 0; i < secretMessage.length; i += 1) hidden += String.fromCodePoint(TAG_0 + secretMessage.charCodeAt(i));
      const encoded = baseCarrier + hidden;
      const rt = decode(encoded);
      return { ok: true, encoded, carrier: baseCarrier, format: 'tags', byteLength: secretMessage.length, vsCount: secretMessage.length, warning: secretMessage.length > WARN_BYTES ? 'large_payload' : null, verified: rt.ok && rt.message === secretMessage };
    }

    const msgBytes = enc.encode(secretMessage);
    if (msgBytes.length > MAX_BYTES) return { ok: false, error: 'message_too_large', encoded: '', carrier: baseCarrier, format: fmt, byteLength: msgBytes.length, vsCount: 0, verified: false };

    let encoded = '';
    let vsCount = msgBytes.length;

    if (fmt === 'ec2') {
      const jsonStr = JSON.stringify({ v: 'EC2', e: 0, d: bytesToBase64Url(msgBytes) });
      const wrapBytes = enc.encode(jsonStr);
      let hidden = '';
      for (let i = 0; i < wrapBytes.length; i += 1) hidden += byteToVS(wrapBytes[i]);
      encoded = baseCarrier + String.fromCodePoint(EC2_START) + hidden + String.fromCodePoint(EC2_END);
      vsCount = wrapBytes.length;
    } else if (fmt === 'zw') {
      let hidden = '';
      for (let i = 0; i < msgBytes.length; i += 1) {
        for (let bit = 7; bit >= 0; bit -= 1) hidden += ((msgBytes[i] >> bit) & 1) ? String.fromCodePoint(ZWNJ) : String.fromCodePoint(ZWSP);
      }
      encoded = baseCarrier + hidden;
      vsCount = msgBytes.length * 8;
    } else {
      let hidden = '';
      for (let i = 0; i < msgBytes.length; i += 1) hidden += byteToVS(msgBytes[i]);
      encoded = baseCarrier + hidden;
    }

    const rt = decode(encoded);
    return { ok: true, encoded, carrier: baseCarrier, format: fmt, byteLength: msgBytes.length, vsCount, warning: msgBytes.length > WARN_BYTES ? 'large_payload' : null, verified: rt.ok && rt.message === secretMessage };
  }

  function tryUnwrapEC2(text, rawCount) {
    if (typeof text !== 'string' || text[0] !== '{' || !text.includes('"EC2"')) return null;
    try {
      const obj = JSON.parse(text);
      if (!obj || obj.v !== 'EC2') return null;
      if (obj.e !== 0) {
        return { found: true, ok: false, encrypted: true, format: 'ec2', rawCount, byteLength: 0, hexPreview: '' };
      }
      if (typeof obj.d === 'string') {
        const innerBytes = base64UrlToBytes(obj.d);
        if (!innerBytes) return null;
        const innerText = decStrict.decode(innerBytes);
        return { found: true, ok: true, format: 'ec2', message: innerText, byteLength: innerBytes.length, rawCount, hexPreview: hexPreview(innerBytes) };
      }
    } catch (_e) {
      return null;
    }
    return null;
  }

  function decodeVS(cps) {
    const runs = [];
    let cur = null, prev = -1;
    for (const cp of cps) {
      if (isVS(cp)) {
        if (!cur) { cur = { prev, bytes: [], codePoints: [] }; runs.push(cur); }
        cur.bytes.push(vsToByte(cp));
        cur.codePoints.push(cp);
      } else cur = null;
      prev = cp;
    }
    const rawCount = runs.reduce((a, r) => a + r.codePoints.length, 0);
    const cands = [];
    for (const r of runs) {
      if (r.bytes.length === 1 && isPres(r.codePoints[0])) continue;
      const hasBase = r.prev !== -1 && !isVS(r.prev);
      const b = (hasBase && r.bytes.length > 1 && isPres(r.codePoints[0])) ? r.bytes.slice(1) : r.bytes.slice();
      if (b.length) cands.push(b);
    }
    if (!cands.length) return { found: false, rawCount };
    cands.sort((a, b) => b.length - a.length);
    let lastBad = null;
    for (const b of cands) {
      const arr = new Uint8Array(b);
      try {
        const text = decStrict.decode(arr);
        if (text.length) {
          const ec2 = tryUnwrapEC2(text, rawCount);
          if (ec2) return ec2;
          return { found: true, ok: true, format: 'vs', message: text, byteLength: arr.length, rawCount, hexPreview: hexPreview(arr) };
        }
      } catch (err) {
        lastBad = { byteLength: arr.length, hexPreview: hexPreview(arr, 24), reason: err.message };
      }
    }
    return { found: true, ok: false, format: 'vs', rawCount, byteLength: lastBad.byteLength, hexPreview: lastBad.hexPreview, reason: lastBad.reason };
  }

  function decodeTags(cps) {
    const runs = [];
    let cur = null, prev = -1;
    for (const cp of cps) {
      if (isTag(cp)) {
        if (!cur) { cur = { prev, cps: [] }; runs.push(cur); }
        cur.cps.push(cp);
      } else cur = null;
      prev = cp;
    }
    const cands = [];
    for (const r of runs) {
      if (r.prev === 0x1f3f4 && r.cps[r.cps.length - 1] === 0xe007f && r.cps.length <= 7) continue;
      const bytes = [];
      let valid = true;
      for (const cp of r.cps) {
        if (cp === 0xe007f) continue;
        const ch = cp - TAG_0;
        if ((ch >= 0x20 && ch <= 0x7e) || ch === 0x0a || ch === 0x0d || ch === 0x09) bytes.push(ch);
        else { valid = false; break; }
      }
      if (valid && bytes.length) cands.push({ bytes, raw: r.cps.length });
    }
    if (!cands.length) return null;
    cands.sort((a, b) => b.bytes.length - a.bytes.length);
    const arr = new Uint8Array(cands[0].bytes);
    return { found: true, ok: true, format: 'tags', message: decStrict.decode(arr), byteLength: arr.length, rawCount: cands[0].raw, hexPreview: hexPreview(arr) };
  }

  function tryZWBitMap(cps, zeroCp, oneCp, fmtName) {
    const runs = [];
    let cur = null;
    for (const cp of cps) {
      if (cp === zeroCp || cp === oneCp) {
        if (!cur) { cur = []; runs.push(cur); }
        cur.push(cp === oneCp ? 1 : 0);
      } else cur = null;
    }
    const cands = runs.filter((b) => b.length >= 8 && b.length % 8 === 0).sort((a, b) => b.length - a.length);
    for (const bits of cands) {
      const bytes = [];
      for (let i = 0; i < bits.length; i += 8) {
        let v = 0;
        for (let b = 0; b < 8; b += 1) v = (v << 1) | bits[i + b];
        bytes.push(v);
      }
      const arr = new Uint8Array(bytes);
      try {
        const text = decStrict.decode(arr);
        if (isReadable(text)) return { found: true, ok: true, format: fmtName, message: text, byteLength: arr.length, rawCount: bits.length, hexPreview: hexPreview(arr) };
      } catch (_e) {}
    }
    return null;
  }

  function decode(input) {
    if (typeof input !== 'string' || !input.length) {
      return { ok: false, status: 'empty_input', format: null, message: '', carrier: '', byteLength: 0, rawVSCount: 0, hexPreview: '' };
    }
    try {
      const cps = Array.from(input).map((ch) => ch.codePointAt(0));
      const carrier = stripHiddenSelectors(input).trim();

      const vs = decodeVS(cps);
      if (vs.found && vs.ok) return { ok: true, status: 'decoded', format: vs.format, message: vs.message, carrier, byteLength: vs.byteLength, rawVSCount: vs.rawCount, hexPreview: vs.hexPreview };
      if (vs.found && vs.encrypted) return { ok: false, status: 'encrypted_ec2', format: 'ec2', message: '', carrier, byteLength: 0, rawVSCount: vs.rawCount, hexPreview: '' };

      const tags = decodeTags(cps);
      if (tags && tags.ok) return { ok: true, status: 'decoded', format: 'tags', message: tags.message, carrier, byteLength: tags.byteLength, rawVSCount: tags.rawCount, hexPreview: tags.hexPreview };

      const zw1 = tryZWBitMap(cps, ZWSP, ZWNJ, 'zw');
      if (zw1) return { ok: true, status: 'decoded', format: 'zw', message: zw1.message, carrier, byteLength: zw1.byteLength, rawVSCount: zw1.rawCount, hexPreview: zw1.hexPreview };

      const zw2 = tryZWBitMap(cps, ZWNJ, ZWJ, 'zw_alt');
      if (zw2) return { ok: true, status: 'decoded', format: 'zw_alt', message: zw2.message, carrier, byteLength: zw2.byteLength, rawVSCount: zw2.rawCount, hexPreview: zw2.hexPreview };

      if (vs.found && !vs.ok) {
        return { ok: false, status: 'corrupted', format: 'vs', message: '', carrier, byteLength: vs.byteLength, rawVSCount: vs.rawCount, hexPreview: vs.hexPreview, reason: vs.reason };
      }
      return { ok: false, status: 'no_hidden_data', format: null, message: '', carrier, byteLength: 0, rawVSCount: vs.rawCount, hexPreview: '' };
    } catch (err) {
      return { ok: false, status: 'corrupted', format: null, message: '', carrier: '', byteLength: 0, rawVSCount: 0, hexPreview: '', reason: err.message };
    }
  }

  return { MAX_PAYLOAD_BYTES: MAX_BYTES, WARN_PAYLOAD_BYTES: WARN_BYTES, extractFirstGrapheme, stripHiddenSelectors, encode, decode };
});
