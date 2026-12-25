(function () {
  'use strict';

  const STORE_CFG = 'emoji_cipher_settings_v2';
  const STORE_HIST = 'emoji_cipher_history_v2';
  const TABS = ['encode', 'decode', 'history', 'settings'];
  const FMT_LABEL = { vs: 'VS-UTF8', tags: 'Tags', zw: 'Zero-Width' };
  const QUICK = ['😏', '🔐', '❤️', '😀', '🔥', '✈️', '💎', '🤫'];
  const TINTS = [
    { id: 'blue', hex: '#1c7ed6', status: '#0b4686' },
    { id: 'emerald', hex: '#18967b', status: '#0b5d4a' },
    { id: 'indigo', hex: '#3f5fd1', status: '#1d3180' },
    { id: 'graphite', hex: '#526a82', status: '#2f3f4f' }
  ];

  const codec = window.EmojiCipherCodec;
  const bridge = window.EmojiCipherBridge;
  const catalog = window.EmojiCipherCatalog;
  const meter = new TextEncoder();
  const mqReduce = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;

  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const canAnimate = () => !(mqReduce && mqReduce.matches);

  function loadJson(key, fb) { try { const r = localStorage.getItem(key); return r ? JSON.parse(r) : fb; } catch (_e) { return fb; } }
  function saveJson(key, v) { try { localStorage.setItem(key, JSON.stringify(v)); } catch (_e) {} }

  const rc = loadJson(STORE_CFG, {});
  const state = {
    tab: 'encode',
    fmt: 'vs',
    cfg: {
      theme: rc.theme === 'dark' ? 'dark' : 'light',
      tint: TINTS.some((x) => x.id === rc.tint) ? rc.tint : 'blue',
      saveHistory: typeof rc.saveHistory === 'boolean' ? rc.saveHistory : true
    },
    hist: Array.isArray(loadJson(STORE_HIST, [])) ? loadJson(STORE_HIST, []).slice(0, 200) : [],
    carrier: '😏',
    cat: 'all',
    eSearch: '',
    hFilter: 'all',
    hSearch: '',
    lastEnc: null,
    lastDec: null,
    toastId: null,
    removing: new Set()
  };

  function toast(msg) {
    const el = $('toast');
    el.textContent = msg;
    el.classList.add('show');
    if (state.toastId) clearTimeout(state.toastId);
    state.toastId = setTimeout(() => el.classList.remove('show'), 2200);
  }

  function updateCmdTitle() {
    const map = {
      encode: `Encode · ${FMT_LABEL[state.fmt]}`,
      decode: 'Decode · Auto-Detect',
      history: `History · ${state.hist.length} items`,
      settings: 'Settings · Appearance & Privacy'
    };
    $('cmd-title').textContent = map[state.tab] || 'Emoji Cipher';
  }

  function applyTheme() {
    document.body.setAttribute('data-theme', state.cfg.theme);
    document.body.setAttribute('data-tint', state.cfg.tint);
    const tObj = TINTS.find((x) => x.id === state.cfg.tint) || TINTS[0];
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', state.cfg.theme === 'dark' ? '#071426' : tObj.status);
    document.querySelectorAll('#theme-seg .seg-btn').forEach((b) => b.classList.toggle('active', b.dataset.themeVal === state.cfg.theme));
    $('sw-history').setAttribute('aria-checked', String(state.cfg.saveHistory));
    bridge.syncStatusBar(state.cfg.theme, tObj.status);
    $('swatches').innerHTML = TINTS.map((t) => `<button type="button" class="sw ${state.cfg.tint === t.id ? 'sel' : ''}" data-tint="${t.id}" style="background:${t.hex}" aria-label="${t.id}"></button>`).join('');
  }

  function renderQuick() {
    $('carrier-cur').textContent = state.carrier;
    $('quick-row').innerHTML = QUICK.map((e) => `<button type="button" class="q-emoji ${state.carrier === e ? 'sel-e' : ''}" data-e="${esc(e)}">${esc(e)}</button>`).join('');
  }

  function renderCatDD() {
    const host = $('dd-cat');
    const cur = catalog.CATEGORIES.find((c) => c.id === state.cat) || catalog.CATEGORIES[0];
    host.innerHTML = `
      <button type="button" class="dd-btn"><span>${esc(cur.icon)} ${esc(cur.en)}</span><span>▾</span></button>
      <div class="dd-menu">${catalog.CATEGORIES.map((c) => `<button type="button" class="dd-opt ${c.id === state.cat ? 'sel' : ''}" data-cat="${c.id}"><span>${esc(c.icon)} ${esc(c.en)}</span>${c.id === state.cat ? '<span>✓</span>' : ''}</button>`).join('')}</div>
    `;
    host.querySelector('.dd-btn').addEventListener('click', (e) => { e.stopPropagation(); host.classList.toggle('open'); });
    host.querySelectorAll('.dd-opt').forEach((b) => b.addEventListener('click', (e) => {
      e.stopPropagation(); state.cat = b.dataset.cat; host.classList.remove('open'); renderCatDD(); renderEmojiGrid();
    }));
  }

  function renderEmojiGrid() {
    const q = state.eSearch.trim().toLowerCase();
    const list = catalog.EMOJIS.filter((i) => (state.cat === 'all' || i.c === state.cat) && (!q || i.e.includes(q) || i.k.toLowerCase().includes(q)));
    $('e-grid').innerHTML = list.length
      ? list.map((i) => `<button type="button" class="e-cell ${state.carrier === i.e ? 'sel-e' : ''}" data-e="${esc(i.e)}">${esc(i.e)}</button>`).join('')
      : '<div class="empty" style="grid-column:1/-1;">No matching emojis</div>';
  }

  function setCarrier(val) {
    const g = codec.extractFirstGrapheme(val || '');
    if (!g) return;
    state.carrier = codec.stripHiddenSelectors(g) || g;
    renderQuick();
    renderEmojiGrid();
  }

  function updateCounters() {
    const s = $('enc-secret').value;
    $('enc-counter').textContent = `${Array.from(s).length} chars · ${meter.encode(s).length} bytes`;
  }

  function pushHist(entry) {
    if (!state.cfg.saveHistory) return;
    state.hist.unshift(entry);
    if (state.hist.length > 200) state.hist = state.hist.slice(0, 200);
    saveJson(STORE_HIST, state.hist);
    renderHistory();
  }

  function fmtTime(iso) {
    try { return new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }); } catch (_e) { return ''; }
  }

  function renderHistory() {
    const n = state.hist.length;
    $('btn-h-clear').disabled = n === 0;
    const badge = $('h-badge');
    badge.textContent = n > 99 ? '99+' : String(n);
    badge.classList.toggle('hidden', n === 0);
    const q = state.hSearch.trim().toLowerCase();
    const list = state.hist.filter((i) => (state.hFilter === 'all' || i.type === state.hFilter) && (!q || (i.secret || '').toLowerCase().includes(q) || (i.carrier || '').includes(q)));
    $('h-list').innerHTML = list.length ? list.map((i) => `
      <article class="h-item" data-id="${esc(i.id)}">
        <div class="h-head">
          <div class="h-meta">
            <span class="h-emoji">${esc(i.carrier || '🔐')}</span>
            <span class="pill ${i.type === 'decode' ? 'pill-ok' : ''}">${i.type === 'encode' ? 'Encoded' : 'Decoded'}</span>
            ${i.format ? `<span class="pill">${esc(FMT_LABEL[i.format] || i.format)}</span>` : ''}
            <span class="pill">${i.byteLength || 0} B</span>
          </div>
          <span class="meta-txt">${esc(fmtTime(i.createdAt))}</span>
        </div>
        <div class="h-txt sel" dir="auto">${esc(i.secret || '')}</div>
        <div class="btn-row">
          <button type="button" class="btn btn-sm" data-act="copy">Copy</button>
          <button type="button" class="btn btn-danger btn-sm" data-act="del">Delete</button>
        </div>
      </article>
    `).join('') : '<div class="card"><div class="empty">No saved items yet.</div></div>';
    if (state.tab === 'history') updateCmdTitle();
  }

  function renderEncode() {
    const has = Boolean(state.lastEnc && state.lastEnc.ok);
    $('out-emoji').classList.toggle('hidden', !has);
    $('out-pills').classList.toggle('hidden', !has);
    $('out-empty').classList.toggle('hidden', has);
    $('enc-ok').classList.toggle('hidden', !(has && state.lastEnc.verified));
    $('btn-enc-copy').disabled = !has;
    $('btn-enc-ai').disabled = !has;
    $('btn-enc-share').disabled = !has;
    if (has) {
      $('out-emoji').textContent = state.lastEnc.carrier;
      $('out-fmt').textContent = FMT_LABEL[state.lastEnc.format] || 'VS-UTF8';
      $('out-bytes').textContent = `${state.lastEnc.byteLength} bytes`;
    }
  }

  function runEncodeFX() {
    if (!canAnimate()) return;
    const sheen = $('win-sheen'), lock = $('enc-lock'), oe = $('out-emoji');
    sheen.classList.remove('run'); void sheen.offsetWidth; sheen.classList.add('run');
    lock.classList.remove('close-anim'); void lock.offsetWidth; lock.classList.add('close-anim');
    oe.classList.remove('hop'); void oe.offsetWidth; oe.classList.add('hop');
  }

  function renderDecode(res, animate) {
    const area = $('dec-result'), copyBtn = $('btn-dec-copy'), lock = $('dec-lock');
    if (!res) {
      lock.classList.remove('unlocked'); copyBtn.classList.add('hidden');
      area.innerHTML = '<div class="empty">Paste an emoji and tap Inspect &amp; Decode.</div>';
      return;
    }
    if (res.ok) {
      lock.classList.add('unlocked'); copyBtn.classList.remove('hidden');
      area.innerHTML = `
        <div class="banner b-ok" style="margin-bottom:0.45rem;"><b>${esc(FMT_LABEL[res.format] || 'Hidden')} detected</b> · ${res.byteLength} bytes · ${esc(res.carrier || '')}</div>
        <div class="reveal-wrap ${animate && canAnimate() ? 'revealing' : ''}">
          <div class="decoded-box sel" dir="auto">${esc(res.message)}</div>
          <div class="reveal-curtain" aria-hidden="true"></div>
        </div>
      `;
      return;
    }
    lock.classList.remove('unlocked'); copyBtn.classList.add('hidden');
    if (res.status === 'corrupted') {
      area.innerHTML = `<div class="banner b-err"><b>Corrupted data</b> — hidden selectors were found (${res.rawVSCount}) but do not form valid UTF-8.${res.hexPreview ? `<div class="hex sel">${esc(res.hexPreview)}</div>` : ''}</div>`;
    } else {
      area.innerHTML = '<div class="banner b-warn"><b>No hidden message found</b> — checked VS-UTF8, Unicode Tags, and Zero-Width Binary.</div>';
    }
  }

  /* Instant, Zero-Lag Tab Switch with pure GPU translate3d(N * 100%) */
  function switchTab(id) {
    const idx = TABS.indexOf(id);
    if (idx === -1) return;
    closeMenu(); closeSheet(); $('dd-cat').classList.remove('open');
    const changed = id !== state.tab;
    state.tab = id;

    $('pill-ind').style.transform = `translate3d(${idx * 100}%, 0, 0)`;

    document.querySelectorAll('.tab').forEach((b) => {
      const on = b.dataset.tab === id;
      b.classList.toggle('active', on);
      b.setAttribute('aria-selected', String(on));
    });

    if (changed) {
      document.querySelectorAll('.panel').forEach((p) => p.classList.remove('active', 'fade-in'));
      const target = $(`view-${id}`);
      target.classList.add('active');
      if (canAnimate()) target.classList.add('fade-in');
      $('client').scrollTop = 0;
    }
    updateCmdTitle();
  }

  const openMenu = () => { closeSheet(); $('qmenu').classList.add('open'); $('scrim').classList.add('open'); $('btn-orb').setAttribute('aria-expanded', 'true'); };
  const closeMenu = () => { $('qmenu').classList.remove('open'); $('scrim').classList.remove('open'); $('btn-orb').setAttribute('aria-expanded', 'false'); };
  const openSheet = () => { closeMenu(); $('sheet-scrim').classList.add('open'); $('sheet').classList.add('open'); };
  const closeSheet = () => { $('dd-cat').classList.remove('open'); $('sheet').classList.remove('open', 'drag'); $('sheet').style.transform = ''; $('sheet-scrim').classList.remove('open'); };

  function initSheetDrag() {
    const top = $('sheet-top'), sheet = $('sheet');
    let pid = null, sy = 0, ly = 0, lt = 0, vy = 0;
    function end(e, cancel) {
      if (pid === null || (e && e.pointerId !== pid)) return;
      const dy = Math.max(0, (e ? e.clientY : ly) - sy), id = pid;
      pid = null;
      try { if (top.hasPointerCapture(id)) top.releasePointerCapture(id); } catch (_e) {}
      sheet.classList.remove('drag'); sheet.style.transform = '';
      if (!cancel && (dy > 75 || vy > 0.45)) closeSheet();
    }
    top.addEventListener('pointerdown', (e) => {
      if (e.target.closest('#btn-sheet-x')) return;
      pid = e.pointerId; sy = ly = e.clientY; lt = performance.now(); vy = 0;
      sheet.classList.add('drag');
      try { top.setPointerCapture(pid); } catch (_e) {}
    });
    top.addEventListener('pointermove', (e) => {
      if (pid === null || e.pointerId !== pid) return;
      const now = performance.now(); vy = (e.clientY - ly) / Math.max(8, now - lt); ly = e.clientY; lt = now;
      sheet.style.transform = `translate3d(0, ${Math.max(0, e.clientY - sy).toFixed(1)}px, 0)`;
    });
    top.addEventListener('pointerup', (e) => end(e, false));
    top.addEventListener('pointercancel', (e) => end(e, true));
  }

  function showModal(title, html, confirmLabel, onConfirm) {
    $('modal-title').textContent = title;
    $('modal-msg').innerHTML = html;
    $('modal-btns').innerHTML = onConfirm
      ? `<button type="button" id="m-no" class="btn">Cancel</button><button type="button" id="m-yes" class="btn btn-danger">${esc(confirmLabel)}</button>`
      : '<button type="button" id="m-no" class="btn btn-primary">Close</button>';
    $('m-no').addEventListener('click', closeModal);
    if (onConfirm) $('m-yes').addEventListener('click', () => { closeModal(); onConfirm(); });
    $('modal-wrap').classList.add('open');
  }
  const closeModal = () => $('modal-wrap').classList.remove('open');

  function showInfo() {
    closeMenu();
    showModal('Compatibility & AI Guide', `
      <p><b>Auto-Decode</b> supports the 3 main invisible text standards: <b>VS-UTF8</b> (default, all languages), <b>Unicode Tags</b> (ASCII only), and <b>Zero-Width Binary</b> (UTF-8).</p>
      <p><b>Why AI fails on raw emojis:</b> AI models read text tokens, not raw Unicode hex values, so they guess. Tap the <b>AI</b> button to copy a ready Python snippet that ChatGPT / Claude / Gemini can execute to decode 100% accurately.</p>
      <p><b>Security:</b> Steganography is not encryption. Some chat apps may strip invisible characters.</p>
    `);
  }

  function bind() {
    initSheetDrag();

    // Instant deterministic taskbar tab clicks
    document.querySelectorAll('.tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        bridge.hapticLight();
        switchTab(btn.dataset.tab);
      });
    });

    $('btn-theme').addEventListener('click', () => { state.cfg.theme = state.cfg.theme === 'dark' ? 'light' : 'dark'; saveJson(STORE_CFG, state.cfg); applyTheme(); });
    $('btn-info').addEventListener('click', showInfo);
    $('btn-orb').addEventListener('click', (e) => { e.stopPropagation(); $('qmenu').classList.contains('open') ? closeMenu() : openMenu(); });
    $('scrim').addEventListener('click', closeMenu);
    document.querySelectorAll('[data-go]').forEach((b) => b.addEventListener('click', () => switchTab(b.dataset.go)));
    $('qm-theme').addEventListener('click', () => { closeMenu(); state.cfg.theme = state.cfg.theme === 'dark' ? 'light' : 'dark'; saveJson(STORE_CFG, state.cfg); applyTheme(); });
    $('qm-about').addEventListener('click', showInfo);

    $('btn-browse').addEventListener('click', openSheet);
    $('btn-sheet-x').addEventListener('click', closeSheet);
    $('sheet-scrim').addEventListener('click', closeSheet);
    $('modal-x').addEventListener('click', closeModal);
    $('modal-wrap').addEventListener('click', (e) => { if (e.target === $('modal-wrap')) closeModal(); });

    $('fmt-seg').addEventListener('click', (e) => {
      const b = e.target.closest('.seg-btn'); if (!b) return;
      state.fmt = b.dataset.fmt;
      document.querySelectorAll('#fmt-seg .seg-btn').forEach((x) => x.classList.toggle('active', x === b));
      updateCmdTitle();
    });

    $('enc-secret').addEventListener('input', updateCounters);
    $('quick-row').addEventListener('click', (e) => { const b = e.target.closest('.q-emoji'); if (!b) return; setCarrier(b.dataset.e); });
    $('custom-emoji').addEventListener('input', (e) => { if (e.target.value.trim()) setCarrier(e.target.value); });
    $('e-search').addEventListener('input', (e) => { state.eSearch = e.target.value || ''; renderEmojiGrid(); });
    $('e-grid').addEventListener('click', (e) => { const b = e.target.closest('.e-cell'); if (!b) return; $('custom-emoji').value = ''; setCarrier(b.dataset.e); closeSheet(); });

    $('btn-generate').addEventListener('click', () => {
      const secret = $('enc-secret').value;
      const res = codec.encode(state.carrier, secret, state.fmt);
      if (!res.ok) {
        if (res.error === 'tags_ascii_only') return toast('Tags supports English/ASCII only. Use VS-UTF8.');
        return toast(res.error === 'message_too_large' ? 'Message exceeds 64 KB limit' : 'Enter a message first');
      }
      state.lastEnc = res;
      renderEncode();
      runEncodeFX();
      bridge.hapticSuccess();
      pushHist({ id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, type: 'encode', format: res.format, carrier: res.carrier, secret, encodedValue: res.encoded, byteLength: res.byteLength, createdAt: new Date().toISOString() });
      toast(`Encoded (${FMT_LABEL[res.format]})`);
    });
    $('btn-enc-copy').addEventListener('click', async () => {
      if (!state.lastEnc) return;
      const ok = await bridge.copyText(state.lastEnc.encoded);
      toast(ok ? 'Copied raw emoji' : 'Copy failed');
    });
    $('btn-enc-ai').addEventListener('click', async () => {
      if (!state.lastEnc) return;
      const prompt = codec.buildAIPrompt(state.lastEnc.encoded, state.lastEnc.format);
      const ok = await bridge.copyText(prompt);
      toast(ok ? 'Copied AI Python prompt' : 'Copy failed');
    });
    $('btn-enc-share').addEventListener('click', async () => {
      if (!state.lastEnc) return;
      const r = await bridge.shareText(state.lastEnc.encoded, 'Emoji Cipher');
      toast(r.method === 'copy_fallback' ? (r.ok ? 'Copied to clipboard' : 'Share failed') : (r.ok ? 'Shared' : 'Share canceled'));
    });
    $('btn-enc-clear').addEventListener('click', () => { $('enc-secret').value = ''; state.lastEnc = null; updateCounters(); renderEncode(); });

    $('btn-decode').addEventListener('click', () => {
      const raw = $('dec-input').value;
      if (!raw.length) return toast('Paste an emoji first');
      const res = codec.decode(raw);
      state.lastDec = res;
      renderDecode(res, true);
      if (res.ok) {
        bridge.hapticSuccess();
        pushHist({ id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, type: 'decode', format: res.format, carrier: res.carrier || '🔎', secret: res.message, encodedValue: raw, byteLength: res.byteLength, createdAt: new Date().toISOString() });
      }
    });
    $('btn-dec-paste').addEventListener('click', async () => {
      const v = await bridge.readClipboardText();
      if (v) { $('dec-input').value = v; toast('Pasted'); } else toast('Clipboard empty');
    });
    $('btn-dec-clear').addEventListener('click', () => { $('dec-input').value = ''; state.lastDec = null; renderDecode(null, false); });
    $('btn-dec-copy').addEventListener('click', async () => {
      if (!state.lastDec || !state.lastDec.message) return;
      const ok = await bridge.copyText(state.lastDec.message);
      toast(ok ? 'Message copied' : 'Copy failed');
    });

    $('h-seg').addEventListener('click', (e) => {
      const b = e.target.closest('.seg-btn'); if (!b) return;
      state.hFilter = b.dataset.filter;
      document.querySelectorAll('#h-seg .seg-btn').forEach((x) => x.classList.toggle('active', x === b));
      renderHistory();
    });
    $('h-search').addEventListener('input', (e) => { state.hSearch = e.target.value || ''; renderHistory(); });
    $('btn-h-clear').addEventListener('click', () => {
      if (!state.hist.length) return;
      showModal('Clear History', '<p>Delete all saved entries from this device?</p>', 'Clear All', () => {
        state.hist = []; saveJson(STORE_HIST, []); renderHistory(); toast('History cleared');
      });
    });
    $('h-list').addEventListener('click', async (e) => {
      const act = e.target.closest('[data-act]'), card = e.target.closest('.h-item');
      if (!act || !card) return;
      const id = card.dataset.id, item = state.hist.find((x) => x.id === id);
      if (!item) return;
      if (act.dataset.act === 'copy') {
        const ok = await bridge.copyText(item.type === 'encode' ? item.encodedValue : item.secret);
        toast(ok ? 'Copied' : 'Copy failed');
      } else {
        if (state.removing.has(id)) return;
        state.removing.add(id);
        const done = () => { state.hist = state.hist.filter((x) => x.id !== id); state.removing.delete(id); saveJson(STORE_HIST, state.hist); renderHistory(); toast('Deleted'); };
        if (canAnimate()) { card.classList.add('removing'); setTimeout(done, 195); } else done();
      }
    });

    $('theme-seg').addEventListener('click', (e) => {
      const b = e.target.closest('.seg-btn'); if (!b) return;
      state.cfg.theme = b.dataset.themeVal; saveJson(STORE_CFG, state.cfg); applyTheme();
    });
    $('swatches').addEventListener('click', (e) => {
      const b = e.target.closest('.sw'); if (!b) return;
      state.cfg.tint = b.dataset.tint; saveJson(STORE_CFG, state.cfg); applyTheme();
    });
    $('sw-history').addEventListener('click', () => {
      state.cfg.saveHistory = !state.cfg.saveHistory; saveJson(STORE_CFG, state.cfg); applyTheme();
    });
    $('btn-wipe').addEventListener('click', () => {
      showModal('Clear All Data', '<p>Remove all history and reset theme preferences?</p>', 'Clear Data', () => {
        try { localStorage.removeItem(STORE_CFG); localStorage.removeItem(STORE_HIST); } catch (_e) {}
        state.hist = []; state.cfg = { theme: 'light', tint: 'blue', saveHistory: true };
        state.lastEnc = null; state.lastDec = null;
        $('enc-secret').value = ''; $('dec-input').value = '';
        updateCounters(); renderEncode(); renderDecode(null, false); renderHistory(); applyTheme();
        toast('Data cleared');
      });
    });

    document.addEventListener('click', () => $('dd-cat').classList.remove('open'));
    bridge.registerBackButton(() => {
      if ($('sheet').classList.contains('open')) { closeSheet(); return true; }
      if ($('qmenu').classList.contains('open')) { closeMenu(); return true; }
      if ($('modal-wrap').classList.contains('open')) { closeModal(); return true; }
      if (state.tab !== 'encode') { switchTab('encode'); return true; }
      return false;
    });
  }

  function init() {
    applyTheme();
    renderQuick();
    renderCatDD();
    renderEmojiGrid();
    renderHistory();
    renderEncode();
    updateCounters();
    updateCmdTitle();
    bind();
    bridge.hideSplash();
    if (!bridge.isNative() && 'serviceWorker' in navigator) {
      window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
