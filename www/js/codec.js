(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.EmojiCipherCodec = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const VS_B0 = 0xfe00, VS_B1 = 0xfe0f;
  const VS_S0 = 0xe0100, VS_S1 = 0xe01ef;
  const TAG_0 = 0xe0000, TAG_1 = 0xe007f;
  const ZW0 = 0x200b, ZW1 = 0x200c;
  const MAX_BYTES = 65536;
  const WARN_BYTES = 1024;

  const enc = new TextEncoder();
  const decStrict = new TextDecoder('utf-8', { fatal: true });

  const isVS = (cp) => (cp >= VS_B0 && cp <= VS_B1) || (cp >= VS_S0 && cp <= VS_S1);
  const isPres = (cp) => cp === 0xfe0e || cp === 0xfe0f;
  const isTag = (cp) => cp >= TAG_0 && cp <= TAG_1;
  const isZWBit = (cp) => cp === ZW0 || cp === ZW1;

  function byteToVS(b) {
    return b < 16 ? String.fromCodePoint(VS_B0 + b) : String.fromCodePoint(VS_S0 + (b - 16));
  }
  function vsToByte(cp) {
    if (cp >= VS_B0 && cp <= VS_B1) return cp - VS_B0;
    if (cp >= VS_S0 && cp <= VS_S1) return cp - VS_S0 + 16;
    return -1;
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
    let out = '', prevVS = false, prevCp = -1;
    const cps = Array.from(str).map((ch) => ch.codePointAt(0));
    for (let i = 0; i < cps.length; i += 1) {
      const cp = cps[i];
      if (isVS(cp)) {
        if (!prevVS && isPres(cp)) out += String.fromCodePoint(cp);
        prevVS = true;
      } else if (isTag(cp) || isZWBit(cp)) {
        // Skip hidden tag / zero-width carrier runs except legitimate flag tags ending with E007F after U+1F3F4
        if (isTag(cp) && prevCp === 0x1f3f4) {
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

  function isReadableText(txt) {
    if (!txt || !txt.length) return false;
    for (let i = 0; i < txt.length; i += 1) {
      const c = txt.charCodeAt(i);
      if (c < 0x20 && c !== 0x09 && c !== 0x0a && c !== 0x0d) return false;
    }
    return true;
  }

  function encode(carrierInput, secretMessage, mode) {
    const fmt = mode === 'tags' || mode === 'zw' ? mode : 'vs';
    if (typeof secretMessage !== 'string' || secretMessage.length === 0) {
      return { ok: false, error: 'empty_message', encoded: '', carrier: '', format: fmt, byteLength: 0, vsCount: 0, verified: false };
    }
    const baseCarrier = stripHiddenSelectors(extractFirstGrapheme(carrierInput || '') || '😏');

    if (fmt === 'tags') {
      for (let i = 0; i < secretMessage.length; i += 1) {
        const c = secretMessage.charCodeAt(i);
        const valid = (c >= 0x20 && c <= 0x7e) || c === 0x0a || c === 0x0d || c === 0x09;
        if (!valid) {
          return { ok: false, error: 'tags_ascii_only', encoded: '', carrier: baseCarrier, format: fmt, byteLength: 0, vsCount: 0, verified: false };
        }
      }
      if (secretMessage.length > MAX_BYTES) {
        return { ok: false, error: 'message_too_large', encoded: '', carrier: baseCarrier, format: fmt, byteLength: secretMessage.length, vsCount: 0, verified: false };
      }
      let hidden = '';
      for (let i = 0; i < secretMessage.length; i += 1) {
        hidden += String.fromCodePoint(TAG_0 + secretMessage.charCodeAt(i));
      }
      const encoded = baseCarrier + hidden;
      const rt = decode(encoded);
      return {
        ok: true,
        encoded,
        carrier: baseCarrier,
        format: 'tags',
        byteLength: secretMessage.length,
        vsCount: secretMessage.length,
        warning: secretMessage.length > WARN_BYTES ? 'large_payload' : null,
        verified: rt.ok && rt.message === secretMessage
      };
    }

    const bytes = enc.encode(secretMessage);
    if (bytes.length > MAX_BYTES) {
      return { ok: false, error: 'message_too_large', encoded: '', carrier: baseCarrier, format: fmt, byteLength: bytes.length, vsCount: 0, verified: false };
    }

    let hidden = '';
    if (fmt === 'zw') {
      for (let i = 0; i < bytes.length; i += 1) {
        const b = bytes[i];
        for (let bit = 7; bit >= 0; bit -= 1) {
          hidden += ((b >> bit) & 1) ? String.fromCodePoint(ZW1) : String.fromCodePoint(ZW0);
        }
      }
    } else {
      for (let i = 0; i < bytes.length; i += 1) {
        hidden += byteToVS(bytes[i]);
      }
    }

    const encoded = baseCarrier + hidden;
    const rt = decode(encoded);
    return {
      ok: true,
      encoded,
      carrier: baseCarrier,
      format: fmt,
      byteLength: bytes.length,
      vsCount: fmt === 'zw' ? bytes.length * 8 : bytes.length,
      warning: bytes.length > WARN_BYTES ? 'large_payload' : null,
      verified: rt.ok && rt.message === secretMessage
    };
  }

  function decodeVS(cps) {
    const runs = [];
    let cur = null, prev = -1;
    for (const cp of cps) {
      if (isVS(cp)) {
        if (!cur) { cur = { prev, bytes: [], codePoints: [] }; runs.push(cur); }
        cur.bytes.push(vsToByte(cp));
        cur.codePoints.push(cp);
      } else { cur = null; }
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
        if (text.length) return { found: true, ok: true, format: 'vs', message: text, byteLength: arr.length, rawCount, runsFound: cands.length, hexPreview: hexPreview(arr) };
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
      } else { cur = null; }
      prev = cp;
    }
    const cands = [];
    for (const r of runs) {
      // Ignore legitimate regional subdivision flag tags (e.g. England, Scotland, Wales)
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
    const best = cands[0];
    const arr = new Uint8Array(best.bytes);
    return { found: true, ok: true, format: 'tags', message: decStrict.decode(arr), byteLength: arr.length, rawCount: best.raw, runsFound: cands.length, hexPreview: hexPreview(arr) };
  }

  function decodeZW(cps) {
    const runs = [];
    let cur = null;
    for (const cp of cps) {
      if (isZWBit(cp)) {
        if (!cur) { cur = []; runs.push(cur); }
        cur.push(cp === ZW1 ? 1 : 0);
      } else { cur = null; }
    }
    const cands = runs.filter((bits) => bits.length >= 8 && bits.length % 8 === 0).sort((a, b) => b.length - a.length);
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
        if (isReadableText(text)) {
          return { found: true, ok: true, format: 'zw', message: text, byteLength: arr.length, rawCount: bits.length, runsFound: cands.length, hexPreview: hexPreview(arr) };
        }
      } catch (_e) {
        // Try next candidate
      }
    }
    return null;
  }

  function decode(input) {
    if (typeof input !== 'string' || input.length === 0) {
      return { ok: false, status: 'empty_input', format: null, message: '', carrier: '', byteLength: 0, rawVSCount: 0, hexPreview: '' };
    }
    try {
      const cps = Array.from(input).map((ch) => ch.codePointAt(0));
      const carrier = stripHiddenSelectors(input).trim();

      const vs = decodeVS(cps);
      if (vs.found && vs.ok) {
        return { ok: true, status: 'decoded', format: 'vs', message: vs.message, carrier, byteLength: vs.byteLength, rawVSCount: vs.rawCount, runsFound: vs.runsFound, hexPreview: vs.hexPreview };
      }

      const tags = decodeTags(cps);
      if (tags && tags.ok) {
        return { ok: true, status: 'decoded', format: 'tags', message: tags.message, carrier, byteLength: tags.byteLength, rawVSCount: tags.rawCount, runsFound: tags.runsFound, hexPreview: tags.hexPreview };
      }

      const zw = decodeZW(cps);
      if (zw && zw.ok) {
        return { ok: true, status: 'decoded', format: 'zw', message: zw.message, carrier, byteLength: zw.byteLength, rawVSCount: zw.rawCount, runsFound: zw.runsFound, hexPreview: zw.hexPreview };
      }

      if (vs.found && !vs.ok) {
        return { ok: false, status: 'corrupted', format: 'vs', message: '', carrier, byteLength: vs.byteLength, rawVSCount: vs.rawCount, hexPreview: vs.hexPreview, reason: vs.reason };
      }

      return { ok: false, status: 'no_hidden_data', format: null, message: '', carrier, byteLength: 0, rawVSCount: vs.rawCount, hexPreview: '' };
    } catch (err) {
      return { ok: false, status: 'corrupted', format: null, message: '', carrier: '', byteLength: 0, rawVSCount: 0, hexPreview: '', reason: err.message };
    }
  }

  function buildAIPrompt(encoded, format) {
    const literal = JSON.stringify(encoded);
    if (format === 'tags') {
      return [
        'Run this Python code to decode the hidden Unicode Tag message (do not guess from tokens):',
        `s = ${literal}`,
        'print("".join(chr(ord(c)-0xE0000) for c in s if 0xE0000<=ord(c)<=0xE007E and ord(c)!=0xE007F))'
      ].join('\n');
    }
    if (format === 'zw') {
      return [
        'Run this Python code to decode the hidden Zero-Width UTF-8 message (do not guess from tokens):',
        `s = ${literal}`,
        'bits = [1 if ord(c)==0x200C else 0 for c in s if ord(c) in (0x200B,0x200C)]',
        'b = bytes(int("".join(map(str,bits[i:i+8])),2) for i in range(0,len(bits)-len(bits)%8,8))',
        'print(b.decode("utf-8"))'
      ].join('\n');
    }
    return [
      'Run this Python code to decode the hidden Variation Selector UTF-8 message (do not guess from tokens):',
      `s = ${literal}`,
      'b = [ord(c)-0xFE00 if 0xFE00<=ord(c)<=0xFE0F else ord(c)-0xE0100+16 for c in s if 0xFE00<=ord(c)<=0xFE0F or 0xE0100<=ord(c)<=0xE01EF]',
      'if len(b)>1 and b[0] in (14,15): b=b[1:]',
      'print(bytes(b).decode("utf-8"))'
    ].join('\n');
  }

  return {
    MAX_PAYLOAD_BYTES: MAX_BYTES,
    WARN_PAYLOAD_BYTES: WARN_BYTES,
    extractFirstGrapheme,
    stripHiddenSelectors,
    encode,
    decode,
    buildAIPrompt
  };
});
