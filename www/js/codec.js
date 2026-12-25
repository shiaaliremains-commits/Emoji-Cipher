(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.EmojiCipherCodec = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const VS_BASIC_START = 0xfe00;
  const VS_BASIC_END = 0xfe0f;
  const VS_SUPP_START = 0xe0100;
  const VS_SUPP_END = 0xe01ef;
  const MAX_PAYLOAD_BYTES = 65536;
  const WARN_PAYLOAD_BYTES = 1024;

  const encoder = new TextEncoder();
  const strictDecoder = new TextDecoder('utf-8', { fatal: true });

  function isVariationSelector(cp) {
    return (
      (cp >= VS_BASIC_START && cp <= VS_BASIC_END) ||
      (cp >= VS_SUPP_START && cp <= VS_SUPP_END)
    );
  }

  function isPresentationSelector(cp) {
    return cp === 0xfe0e || cp === 0xfe0f;
  }

  function byteToVS(byte) {
    if (!Number.isInteger(byte) || byte < 0 || byte > 255) {
      throw new RangeError('Byte value must be an integer between 0 and 255.');
    }
    return byte < 16
      ? String.fromCodePoint(VS_BASIC_START + byte)
      : String.fromCodePoint(VS_SUPP_START + (byte - 16));
  }

  function vsToByte(cp) {
    if (cp >= VS_BASIC_START && cp <= VS_BASIC_END) return cp - VS_BASIC_START;
    if (cp >= VS_SUPP_START && cp <= VS_SUPP_END) return cp - VS_SUPP_START + 16;
    return -1;
  }

  function extractFirstGrapheme(str) {
    if (typeof str !== 'string') return '';
    const cleaned = str.trim();
    if (!cleaned) return '';
    if (typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function') {
      const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
      const iterator = segmenter.segment(cleaned)[Symbol.iterator]();
      const first = iterator.next();
      return first && first.value ? first.value.segment : '';
    }
    return Array.from(cleaned)[0] || '';
  }

  function stripHiddenSelectors(str) {
    if (typeof str !== 'string') return '';
    let out = '';
    let prevWasVS = false;
    for (const ch of str) {
      const cp = ch.codePointAt(0);
      if (isVariationSelector(cp)) {
        if (!prevWasVS && isPresentationSelector(cp)) {
          out += ch;
        }
        prevWasVS = true;
      } else {
        out += ch;
        prevWasVS = false;
      }
    }
    return out;
  }

  function findVSRuns(input) {
    const runs = [];
    let current = null;
    let codePointIndex = 0;
    let prevCodePoint = -1;

    for (const ch of input) {
      const cp = ch.codePointAt(0);
      if (isVariationSelector(cp)) {
        if (!current) {
          current = {
            startIndex: codePointIndex,
            prevCodePoint,
            bytes: [],
            codePoints: []
          };
          runs.push(current);
        }
        current.bytes.push(vsToByte(cp));
        current.codePoints.push(cp);
      } else {
        current = null;
      }
      prevCodePoint = cp;
      codePointIndex += 1;
    }
    return runs;
  }

  function normalizeRunBytes(run) {
    if (!run || !run.bytes.length) return [];
    const firstCp = run.codePoints[0];
    const hasBaseChar = run.prevCodePoint !== -1 && !isVariationSelector(run.prevCodePoint);

    if (run.bytes.length === 1 && isPresentationSelector(firstCp)) {
      return [];
    }
    if (hasBaseChar && run.bytes.length > 1 && isPresentationSelector(firstCp)) {
      return run.bytes.slice(1);
    }
    return run.bytes.slice();
  }

  function bytesToHexPreview(bytes, limit) {
    const max = typeof limit === 'number' ? limit : 16;
    const slice = bytes.slice(0, max);
    const hex = slice.map((b) => b.toString(16).toUpperCase().padStart(2, '0')).join(' ');
    return bytes.length > max ? hex + ' ...' : hex;
  }

  function encode(carrierInput, secretMessage) {
    if (typeof secretMessage !== 'string' || secretMessage.length === 0) {
      return {
        ok: false,
        error: 'empty_message',
        encoded: '',
        carrier: '',
        byteLength: 0,
        vsCount: 0,
        verified: false
      };
    }

    const baseCarrier = stripHiddenSelectors(extractFirstGrapheme(carrierInput || '') || '🔐');
    const utf8Bytes = encoder.encode(secretMessage);

    if (utf8Bytes.length > MAX_PAYLOAD_BYTES) {
      return {
        ok: false,
        error: 'message_too_large',
        encoded: '',
        carrier: baseCarrier,
        byteLength: utf8Bytes.length,
        vsCount: 0,
        verified: false
      };
    }

    let hidden = '';
    for (let i = 0; i < utf8Bytes.length; i += 1) {
      hidden += byteToVS(utf8Bytes[i]);
    }

    const encoded = baseCarrier + hidden;
    const roundTrip = decode(encoded);

    return {
      ok: true,
      encoded,
      carrier: baseCarrier,
      byteLength: utf8Bytes.length,
      vsCount: utf8Bytes.length,
      warning: utf8Bytes.length > WARN_PAYLOAD_BYTES ? 'large_payload' : null,
      verified: roundTrip.ok && roundTrip.message === secretMessage
    };
  }

  function decode(input) {
    if (typeof input !== 'string' || input.length === 0) {
      return {
        ok: false,
        status: 'empty_input',
        message: '',
        carrier: '',
        byteLength: 0,
        rawVSCount: 0,
        hexPreview: ''
      };
    }

    try {
      const runs = findVSRuns(input);
      const visibleCarrier = stripHiddenSelectors(input).trim();
      const rawVSCount = runs.reduce((acc, run) => acc + run.codePoints.length, 0);

      const candidates = [];
      for (let i = 0; i < runs.length; i += 1) {
        const bytes = normalizeRunBytes(runs[i]);
        if (bytes.length > 0) {
          candidates.push({ bytes, rawLen: runs[i].codePoints.length });
        }
      }

      if (candidates.length === 0) {
        return {
          ok: false,
          status: 'no_hidden_data',
          message: '',
          carrier: visibleCarrier,
          byteLength: 0,
          rawVSCount,
          hexPreview: ''
        };
      }

      candidates.sort((a, b) => b.bytes.length - a.bytes.length);

      let lastCorrupted = null;
      for (let i = 0; i < candidates.length; i += 1) {
        const byteArray = new Uint8Array(candidates[i].bytes);
        try {
          const decodedText = strictDecoder.decode(byteArray);
          if (decodedText.length > 0) {
            return {
              ok: true,
              status: 'decoded',
              message: decodedText,
              carrier: visibleCarrier,
              byteLength: byteArray.length,
              rawVSCount,
              runsFound: candidates.length,
              hexPreview: bytesToHexPreview(candidates[i].bytes, 16)
            };
          }
        } catch (decodeErr) {
          lastCorrupted = {
            byteLength: byteArray.length,
            hexPreview: bytesToHexPreview(candidates[i].bytes, 24),
            reason: decodeErr && decodeErr.message ? decodeErr.message : 'invalid_utf8'
          };
        }
      }

      return {
        ok: false,
        status: 'corrupted',
        message: '',
        carrier: visibleCarrier,
        byteLength: lastCorrupted ? lastCorrupted.byteLength : 0,
        rawVSCount,
        hexPreview: lastCorrupted ? lastCorrupted.hexPreview : '',
        reason: lastCorrupted ? lastCorrupted.reason : 'invalid_utf8'
      };
    } catch (unexpectedErr) {
      return {
        ok: false,
        status: 'corrupted',
        message: '',
        carrier: '',
        byteLength: 0,
        rawVSCount: 0,
        hexPreview: '',
        reason: unexpectedErr && unexpectedErr.message ? unexpectedErr.message : 'parse_error'
      };
    }
  }

  return {
    VS_BASIC_START,
    VS_BASIC_END,
    VS_SUPP_START,
    VS_SUPP_END,
    MAX_PAYLOAD_BYTES,
    WARN_PAYLOAD_BYTES,
    isVariationSelector,
    extractFirstGrapheme,
    stripHiddenSelectors,
    encode,
    decode
  };
});
