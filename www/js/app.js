(function () {
  'use strict';

  const K_CFG = 'emoji_cipher_settings_v4';
  const K_HIST = 'emoji_cipher_history_v2';
  const TABS = ['encode', 'decode', 'history', 'settings'];
  const FMT = { vs: 'VS-UTF8', tags: 'Tags', zw: 'Zero-Width', zw_alt: 'ZW (ZWNJ/ZWJ)' };
  const QUICK = ['😏', '🔐', '❤️', '😀', '🔥', '✈️', '💎', '🤫'];
  const ACCENTS = [
    { id: 'blue', c: '#3b82f6' },
    { id: 'emerald', c: '#10b981' },
    { id: 'violet', c: '#8b5cf6' },
    { id: 'slate', c: '#64748b' }
  ];

  const codec = window.EmojiCipherCodec;
  const bridge = window.EmojiCipherBridge;
  const catalog = window.EmojiCipherCatalog;
  const meter = new TextEncoder();
  const mqRed = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const load = (k, f) => { try { const r = localStorage.getItem(k); return r ? JSON.parse(r) : f; } catch (_e) { return f; } };
  const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_e) {} };
  const animOk = () => !(mqRed && mqRed.matches);

  const rc = load(K_CFG, {});
  const state = {
    tab: 'encode',
    fmt: 'vs',
    cfg: {
      theme: rc.theme === 'light' ? 'light' : 'dark',
      accent: ACCENTS.some((a) => a.id === rc.accent) ? rc.accent : 'blue',
      saveHistory: typeof rc.saveHistory === 'boolean' ? rc.saveHistory : true
    },
    hist: Array.isArray(load(K_HIST, [])) ? load(K_HIST, []).slice(0, 200) : [],
    carrier: '😏', cat: 'all', eQ: '', hF: 'all', hQ: '',
    lastEnc: null, lastDec: null, toastId: null, del: new Set()
  };

  function toast(msg) {
    const el = $('toast');
    el.textContent = msg;
    el.classList.add('show');
    if (state.toastId) clearTimeout(state.toastId);
    state.toastId = setTimeout(() => el.classList.remove('show'), 2100);
  }

  function applyTheme() {
    document.body.setAttribute('data-theme', state.cfg.theme);
    document.body.setAttribute('data-accent', state.cfg.accent);
    const barHex = state.cfg.theme === 'light' ? '#f3f6fb' : '#0b1120';
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', barHex);
    document.querySelectorAll('#t-seg .seg-btn').forEach((b) => b.classList.toggle('active', b.dataset.t === state.cfg.theme));
    $('tog-hist').setAttribute('aria-checked', String(state.cfg.saveHistory));
    $('dots').innerHTML = ACCENTS.map((a) => `<button type="button" class="adot ${state.cfg.accent === a.id ? 'on' : ''}" data-a="${a.id}" style="background:${a.c}" aria-label="${a.id}"></button>`).join('');
    if (bridge.isNative() && window.Capacitor?.Plugins?.StatusBar) {
      const SB = window.Capacitor.Plugins.StatusBar;
      SB.setStyle?.({ style: state.cfg.theme === 'light' ? 'LIGHT' : 'DARK' }).catch?.(() => {});
      SB.setBackgroundColor?.({ color: barHex }).catch?.(() => {});
    }
  }

  function renderQuick() {
    $('carrier-cur').textContent = state.carrier;
    $('q-row').innerHTML = QUICK.map((e) => `<button type="button" class="q-btn ${state.carrier === e ? 'on' : ''}" data-e="${esc(e)}">${esc(e)}</button>`).join('');
  }

  function renderCatDD() {
    const h = $('dd-cat');
    const cur = catalog.CATEGORIES.find((c) => c.id === state.cat) || catalog.CATEGORIES[0];
    h.innerHTML = `<button type="button" class="dd-btn"><span>${esc(cur.icon)} ${esc(cur.en)}</span><span>▾</span></button><div class="dd-menu">${catalog.CATEGORIES.map((c) => `<button type="button" class="dd-opt ${c.id === state.cat ? 'on' : ''}" data-c="${c.id}"><span>${esc(c.icon)} ${esc(c.en)}</span>${c.id === state.cat ? '<span>✓</span>' : ''}</button>`).join('')}</div>`;
    h.querySelector('.dd-btn').addEventListener('click', (e) => { e.stopPropagation(); h.classList.toggle('open'); });
    h.querySelectorAll('.dd-opt').forEach((b) => b.addEventListener('click', (e) => { e.stopPropagation(); state.cat = b.dataset.c; h.classList.remove('open'); renderCatDD(); renderGrid(); }));
  }

  function renderGrid() {
    const q = state.eQ.trim().toLowerCase();
    const list = catalog.EMOJIS.filter((i) => (state.cat === 'all' || i.c === state.cat) && (!q || i.e.includes(q) || i.k.toLowerCase().includes(q)));
    $('e-grid').innerHTML = list.length ? list.map((i) => `<button type="button" class="e-cell ${state.carrier === i.e ? 'on' : ''}" data-e="${esc(i.e)}">${esc(i.e)}</button>`).join('') : '<div class="empty" style="grid-column:1/-1;">No emojis found</div>';
  }

  function setCarrier(val) {
    const g = codec.extractFirstGrapheme(val || '');
    if (!g) return;
    state.carrier = codec.stripHiddenSelectors(g) || g;
    renderQuick(); renderGrid();
  }

  function updateCount() {
    const s = $('enc-secret').value;
    $('enc-counter').textContent = `${Array.from(s).length} chars · ${meter.encode(s).length} B`;
  }

  function pushHist(entry) {
    if (!state.cfg.saveHistory) return;
    state.hist.unshift(entry);
    if (state.hist.length > 200) state.hist = state.hist.slice(0, 200);
    save(K_HIST, state.hist);
    renderHist();
  }

  function fmtTime(iso) { try { return new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }); } catch (_e) { return ''; } }

  function renderHist() {
    const n = state.hist.length;
    $('btn-hclear').disabled = !n;
    const b = $('h-badge');
    b.textContent = n > 99 ? '99+' : String(n);
    b.classList.toggle('hidden', !n);
    const q = state.hQ.trim().toLowerCase();
    const list = state.hist.filter((i) => (state.hF === 'all' || i.type === state.hF) && (!q || (i.secret || '').toLowerCase().includes(q) || (i.carrier || '').includes(q)));
    $('h-list').innerHTML = list.length ? list.map((i) => `
      <article class="h-card" data-id="${esc(i.id)}">
        <div class="h-top">
          <div class="h-meta">
            <span style="font-size:1.25rem;">${esc(i.carrier || '🔐')}</span>
            <span class="chip ${i.type === 'decode' ? 'chip-ok' : ''}">${i.type === 'encode' ? 'Encoded' : 'Decoded'}</span>
            ${i.format ? `<span class="chip">${esc(FMT[i.format] || i.format)}</span>` : ''}
            <span class="meta">${i.byteLength || 0} B</span>
          </div>
          <span class="meta">${esc(fmtTime(i.createdAt))}</span>
        </div>
        <div class="h-txt sel" dir="auto">${esc(i.secret || '')}</div>
        <div class="btn-row">
          <button type="button" class="btn btn-sm" data-act="copy">Copy</button>
          <button type="button" class="btn btn-danger btn-sm" data-act="del">Delete</button>
        </div>
      </article>
    `).join('') : '<div class="card"><div class="empty">No history entries yet.</div></div>';
  }

  function renderEnc() {
    const has = Boolean(state.lastEnc && state.lastEnc.ok);
    $('preview').classList.toggle('ready', has);
    $('out-emoji').classList.toggle('hidden', !has);
    $('out-chips').classList.toggle('hidden', !has);
    $('out-empty').classList.toggle('hidden', has);
    $('enc-ok').classList.toggle('hidden', !(has && state.lastEnc.verified));
    $('btn-copy').disabled = !has;
    $('btn-ai').disabled = !has;
    $('btn-share').disabled = !has;
    if (has) {
      $('out-emoji').textContent = state.lastEnc.carrier;
      $('out-fmt').textContent = FMT[state.lastEnc.format] || 'VS-UTF8';
      $('out-bytes').textContent = `${state.lastEnc.byteLength} B`;
    }
  }

  function renderDec(res, animate) {
    const box = $('dec-res'), cb = $('btn-dcopy'), lk = $('dec-lock');
    if (!res) { lk.classList.remove('unlocked'); cb.classList.add('hidden'); box.innerHTML = '<div class="empty">Paste an emoji and tap Inspect &amp; Decode.</div>'; return; }
    if (res.ok) {
      lk.classList.add('unlocked'); cb.classList.remove('hidden');
      box.innerHTML = `<div class="alert a-ok" style="margin-bottom:0.55rem;"><b>${esc(FMT[res.format] || 'Hidden')}</b> · ${res.byteLength} bytes · ${esc(res.carrier || '')}</div><div class="reveal ${animate && animOk() ? 'go' : ''}"><div class="dec-box sel" dir="auto">${esc(res.message)}</div><div class="curtain" aria-hidden="true"></div></div>`;
      return;
    }
    lk.classList.remove('unlocked'); cb.classList.add('hidden');
    box.innerHTML = res.status === 'corrupted'
      ? `<div class="alert a-err"><b>Corrupted data</b> — found ${res.rawVSCount} selectors, invalid UTF-8.${res.hexPreview ? `<div class="hex sel">${esc(res.hexPreview)}</div>` : ''}</div>`
      : '<div class="alert a-warn"><b>No hidden message found</b> — checked VS-UTF8, Tags, and Zero-Width variants.</div>';
  }

  function switchTab(id) {
    if (!TABS.includes(id)) return;
    closeSheet(); $('dd-cat').classList.remove('open');
    if (id === state.tab) return;
    state.tab = id;
    document.querySelectorAll('.nav-btn').forEach((b) => b.classList.toggle('active', b.dataset.tab === id));
    document.querySelectorAll('.view').forEach((v) => v.classList.toggle('active', v.id === `view-${id}`));
    $('main').scrollTop = 0;
  }

  const openSheet = () => { $('scrim').classList.add('open'); $('sheet').classList.add('open'); };
  const closeSheet = () => { $('dd-cat').classList.remove('open'); $('sheet').classList.remove('open', 'drag'); $('sheet').style.transform = ''; $('scrim').classList.remove('open'); };

  function initSheetDrag() {
    const top = $('sheet-top'), sheet = $('sheet');
    let pid = null, sy = 0, ly = 0, lt = 0, vy = 0;
    const end = (e, c) => {
      if (pid === null || (e && e.pointerId !== pid)) return;
      const dy = Math.max(0, (e ? e.clientY : ly) - sy), id = pid; pid = null;
      try { if (top.hasPointerCapture(id)) top.releasePointerCapture(id); } catch (_e) {}
      sheet.classList.remove('drag'); sheet.style.transform = '';
      if (!c && (dy > 75 || vy > 0.45)) closeSheet();
    };
    top.addEventListener('pointerdown', (e) => { if (e.target.closest('#sheet-x')) return; pid = e.pointerId; sy = ly = e.clientY; lt = performance.now(); vy = 0; sheet.classList.add('drag'); try { top.setPointerCapture(pid); } catch (_e) {} });
    top.addEventListener('pointermove', (e) => { if (pid === null || e.pointerId !== pid) return; const n = performance.now(); vy = (e.clientY - ly) / Math.max(8, n - lt); ly = e.clientY; lt = n; sheet.style.transform = `translate3d(0,${Math.max(0, e.clientY - sy).toFixed(1)}px,0)`; });
    top.addEventListener('pointerup', (e) => end(e, false));
    top.addEventListener('pointercancel', (e) => end(e, true));
  }

  function showModal(title, html, confirmLabel, onConfirm) {
    $('m-title').textContent = title;
    $('m-body').innerHTML = html;
    $('m-btns').innerHTML = onConfirm
      ? `<button type="button" id="m-no" class="btn">Cancel</button><button type="button" id="m-yes" class="btn btn-danger">${esc(confirmLabel)}</button>`
      : '<button type="button" id="m-no" class="btn btn-primary">Got it</button>';
    $('m-no').addEventListener('click', closeModal);
    if (onConfirm) $('m-yes').addEventListener('click', () => { closeModal(); onConfirm(); });
    $('modal-wrap').classList.add('open');
  }
  const closeModal = () => $('modal-wrap').classList.remove('open');

  function bind() {
    initSheetDrag();
    document.querySelectorAll('.nav-btn').forEach((b) => b.addEventListener('click', () => { bridge.hapticLight(); switchTab(b.dataset.tab); }));
    $('btn-theme').addEventListener('click', () => { state.cfg.theme = state.cfg.theme === 'dark' ? 'light' : 'dark'; save(K_CFG, state.cfg); applyTheme(); });
    $('btn-info').addEventListener('click', () => showModal('Compatibility & AI Guide', `
      <p><b>Why some Google tools fail:</b> websites use incompatible invisible standards. This app encodes in <b>VS-UTF8</b> (Paul Butler standard), plus <b>Tags</b> &amp; <b>Zero-Width</b>, and auto-decodes all 4 major variants.</p>
      <p><b>Why AI fails on raw emojis:</b> AI models read tokens, not invisible Unicode hex. Tap <b>AI</b> to copy a ready Python snippet that ChatGPT / Claude / Gemini execute to decode 100% verbatim.</p>
      <p>Steganography is not cryptographic encryption; some chat apps strip invisible characters.</p>
    `));

    $('btn-browse').addEventListener('click', openSheet);
    $('sheet-x').addEventListener('click', closeSheet);
    $('scrim').addEventListener('click', closeSheet);
    $('m-x').addEventListener('click', closeModal);
    $('modal-wrap').addEventListener('click', (e) => { if (e.target === $('modal-wrap')) closeModal(); });

    $('fmt-seg').addEventListener('click', (e) => {
      const b = e.target.closest('.seg-btn'); if (!b) return;
      state.fmt = b.dataset.fmt;
      document.querySelectorAll('#fmt-seg .seg-btn').forEach((x) => x.classList.toggle('active', x === b));
    });
    $('enc-secret').addEventListener('input', updateCount);
    $('q-row').addEventListener('click', (e) => { const b = e.target.closest('.q-btn'); if (b) setCarrier(b.dataset.e); });
    $('custom-e').addEventListener('input', (e) => { if (e.target.value.trim()) setCarrier(e.target.value); });
    $('e-search').addEventListener('input', (e) => { state.eQ = e.target.value || ''; renderGrid(); });
    $('e-grid').addEventListener('click', (e) => { const b = e.target.closest('.e-cell'); if (!b) return; $('custom-e').value = ''; setCarrier(b.dataset.e); closeSheet(); });

    $('btn-gen').addEventListener('click', () => {
      const secret = $('enc-secret').value;
      const res = codec.encode(state.carrier, secret, state.fmt);
      if (!res.ok) {
        if (res.error === 'tags_ascii_only') return toast('Tags supports English/ASCII only');
        return toast(res.error === 'message_too_large' ? 'Message exceeds 64 KB' : 'Enter a message first');
      }
      state.lastEnc = res; renderEnc();
      if (animOk()) {
        const lk = $('enc-lock'), oe = $('out-emoji');
        lk.classList.remove('close-anim'); void lk.offsetWidth; lk.classList.add('close-anim');
        oe.classList.remove('hop'); void oe.offsetWidth; oe.classList.add('hop');
      }
      bridge.hapticSuccess();
      pushHist({ id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, type: 'encode', format: res.format, carrier: res.carrier, secret, encodedValue: res.encoded, byteLength: res.byteLength, createdAt: new Date().toISOString() });
      toast(`Encoded (${FMT[res.format]})`);
    });

    $('btn-copy').addEventListener('click', async () => { if (!state.lastEnc) return; toast((await bridge.copyText(state.lastEnc.encoded)) ? 'Copied raw emoji' : 'Copy failed'); });
    $('btn-ai').addEventListener('click', async () => { if (!state.lastEnc) return; toast((await bridge.copyText(codec.buildAIPrompt(state.lastEnc.encoded, state.lastEnc.format))) ? 'Copied AI Python prompt' : 'Copy failed'); });
    $('btn-share').addEventListener('click', async () => { if (!state.lastEnc) return; const r = await bridge.shareText(state.lastEnc.encoded, 'Emoji Cipher'); toast(r.method === 'copy_fallback' ? (r.ok ? 'Copied to clipboard' : 'Share failed') : (r.ok ? 'Shared' : 'Share canceled')); });
    $('btn-clear').addEventListener('click', () => { $('enc-secret').value = ''; state.lastEnc = null; updateCount(); renderEnc(); });

    $('btn-decode').addEventListener('click', () => {
      const raw = $('dec-input').value;
      if (!raw.length) return toast('Paste an emoji first');
      const res = codec.decode(raw); state.lastDec = res; renderDec(res, true);
      if (res.ok) { bridge.hapticSuccess(); pushHist({ id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, type: 'decode', format: res.format, carrier: res.carrier || '🔎', secret: res.message, encodedValue: raw, byteLength: res.byteLength, createdAt: new Date().toISOString() }); }
    });
    $('btn-paste').addEventListener('click', async () => { const v = await bridge.readClipboardText(); if (v) { $('dec-input').value = v; toast('Pasted'); } else toast('Clipboard empty'); });
    $('btn-dclear').addEventListener('click', () => { $('dec-input').value = ''; state.lastDec = null; renderDec(null, false); });
    $('btn-dcopy').addEventListener('click', async () => { if (!state.lastDec?.message) return; toast((await bridge.copyText(state.lastDec.message)) ? 'Message copied' : 'Copy failed'); });

    $('h-seg').addEventListener('click', (e) => { const b = e.target.closest('.seg-btn'); if (!b) return; state.hF = b.dataset.f; document.querySelectorAll('#h-seg .seg-btn').forEach((x) => x.classList.toggle('active', x === b)); renderHist(); });
    $('h-search').addEventListener('input', (e) => { state.hQ = e.target.value || ''; renderHist(); });
    $('btn-hclear').addEventListener('click', () => showModal('Clear History', '<p>Delete all saved entries from this device?</p>', 'Clear All', () => { state.hist = []; save(K_HIST, []); renderHist(); toast('History cleared'); }));
    $('h-list').addEventListener('click', async (e) => {
      const act = e.target.closest('[data-act]'), card = e.target.closest('.h-card');
      if (!act || !card) return;
      const id = card.dataset.id, item = state.hist.find((x) => x.id === id); if (!item) return;
      if (act.dataset.act === 'copy') toast((await bridge.copyText(item.type === 'encode' ? item.encodedValue : item.secret)) ? 'Copied' : 'Copy failed');
      else {
        if (state.del.has(id)) return; state.del.add(id);
        const fin = () => { state.hist = state.hist.filter((x) => x.id !== id); state.del.delete(id); save(K_HIST, state.hist); renderHist(); toast('Deleted'); };
        if (animOk()) { card.classList.add('out'); setTimeout(fin, 195); } else fin();
      }
    });

    $('t-seg').addEventListener('click', (e) => { const b = e.target.closest('.seg-btn'); if (!b) return; state.cfg.theme = b.dataset.t; save(K_CFG, state.cfg); applyTheme(); });
    $('dots').addEventListener('click', (e) => { const b = e.target.closest('.adot'); if (!b) return; state.cfg.accent = b.dataset.a; save(K_CFG, state.cfg); applyTheme(); });
    $('tog-hist').addEventListener('click', () => { state.cfg.saveHistory = !state.cfg.saveHistory; save(K_CFG, state.cfg); applyTheme(); });
    $('btn-wipe').addEventListener('click', () => showModal('Clear All Data', '<p>Remove all history and reset theme preferences?</p>', 'Clear Data', () => {
      try { localStorage.removeItem(K_CFG); localStorage.removeItem(K_HIST); } catch (_e) {}
      state.hist = []; state.cfg = { theme: 'dark', accent: 'blue', saveHistory: true };
      state.lastEnc = null; state.lastDec = null; $('enc-secret').value = ''; $('dec-input').value = '';
      updateCount(); renderEnc(); renderDec(null, false); renderHist(); applyTheme(); toast('Data cleared');
    }));

    document.addEventListener('click', () => $('dd-cat').classList.remove('open'));
    bridge.registerBackButton(() => {
      if ($('sheet').classList.contains('open')) { closeSheet(); return true; }
      if ($('modal-wrap').classList.contains('open')) { closeModal(); return true; }
      if (state.tab !== 'encode') { switchTab('encode'); return true; }
      return false;
    });
  }

  function init() {
    applyTheme(); renderQuick(); renderCatDD(); renderGrid(); renderHist(); renderEnc(); updateCount(); bind();
    bridge.hideSplash();
    if (!bridge.isNative() && 'serviceWorker' in navigator) {
      window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
