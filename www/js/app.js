(function () {
  'use strict';

  const STORE_CFG = 'emoji_cipher_settings_v2';
  const STORE_HIST = 'emoji_cipher_history_v2';
  const TABS = ['encode', 'decode', 'history', 'settings'];
  const QUICK = ['😏', '🔐', '❤️', '😀', '🔥', '✈️', '💎', '🤫'];
  const TINTS = [
    { id: 'blue', hex: '#1c7ed6', status: '#0c4789' },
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

  function loadJson(key, fallback) {
    try { const r = localStorage.getItem(key); return r ? JSON.parse(r) : fallback; } catch (_e) { return fallback; }
  }
  function saveJson(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); } catch (_e) {}
  }

  const rawCfg = loadJson(STORE_CFG, {});
  const state = {
    tab: 'encode',
    cfg: {
      theme: rawCfg.theme === 'dark' ? 'dark' : 'light',
      tint: TINTS.some((x) => x.id === rawCfg.tint) ? rawCfg.tint : 'blue',
      saveHistory: typeof rawCfg.saveHistory === 'boolean' ? rawCfg.saveHistory : true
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

  function applyTheme() {
    document.body.setAttribute('data-theme', state.cfg.theme);
    document.body.setAttribute('data-tint', state.cfg.tint);
    const tObj = TINTS.find((x) => x.id === state.cfg.tint) || TINTS[0];
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', state.cfg.theme === 'dark' ? '#071426' : tObj.status);
    document.querySelectorAll('#theme-seg .seg-btn').forEach((b) => b.classList.toggle('active', b.dataset.themeVal === state.cfg.theme));
    $('sw-history').setAttribute('aria-checked', String(state.cfg.saveHistory));
    bridge.syncStatusBar(state.cfg.theme, tObj.status);
    renderSwatches();
  }

  function renderSwatches() {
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
      e.stopPropagation();
      state.cat = b.dataset.cat;
      host.classList.remove('open');
      renderCatDD();
      renderEmojiGrid();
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
  }

  function renderEncode() {
    const has = state.lastEnc && state.lastEnc.ok;
    $('out-emoji').classList.toggle('hidden', !has);
    $('out-pills').classList.toggle('hidden', !has);
    $('out-empty').classList.toggle('hidden', has);
    $('enc-ok').classList.toggle('hidden', !(has && state.lastEnc.verified));
    $('btn-enc-copy').disabled = !has;
    $('btn-enc-share').disabled = !has;
    if (has) {
      $('out-emoji').textContent = state.lastEnc.carrier;
      $('out-bytes').textContent = `${state.lastEnc.byteLength} bytes`;
      $('out-vs').textContent = `${state.lastEnc.vsCount} VS`;
    }
  }

  function runEncodeEffects() {
    if (!canAnimate()) return;
    const sheen = $('win-sheen'), lock = $('enc-lock'), oe = $('out-emoji');
    sheen.classList.remove('run'); void sheen.offsetWidth; sheen.classList.add('run');
    lock.classList.remove('close-anim'); void lock.offsetWidth; lock.classList.add('close-anim');
    oe.classList.remove('hop'); void oe.offsetWidth; oe.classList.add('hop');
  }

  function renderDecode(res, animate) {
    const area = $('dec-result'), copyBtn = $('btn-dec-copy'), lock = $('dec-lock');
    if (!res) {
      lock.classList.remove('unlocked');
      copyBtn.classList.add('hidden');
      area.innerHTML = '<div class="empty">Paste an emoji and tap Inspect &amp; Decode.</div>';
      return;
    }
    if (res.ok) {
      lock.classList.add('unlocked');
      copyBtn.classList.remove('hidden');
      area.innerHTML = `
        <div class="banner b-ok" style="margin-bottom:0.45rem;"><b>Hidden message found</b> · ${res.byteLength} bytes · ${esc(res.carrier || '')}</div>
        <div class="reveal-wrap ${animate && canAnimate() ? 'revealing' : ''}">
          <div class="decoded-box sel" dir="auto">${esc(res.message)}</div>
          <div class="reveal-curtain" aria-hidden="true"></div>
        </div>
      `;
      return;
    }
    lock.classList.remove('unlocked');
    copyBtn.classList.add('hidden');
    if (res.status === 'corrupted') {
      area.innerHTML = `<div class="banner b-err"><b>Corrupted data</b> — hidden selectors were found (${res.rawVSCount}) but do not form valid UTF-8.${res.hexPreview ? `<div class="hex sel">${esc(res.hexPreview)}</div>` : ''}</div>`;
    } else {
      area.innerHTML = '<div class="banner b-warn"><b>No hidden message found</b> — this emoji or text has no hidden Variation Selectors.</div>';
    }
  }

  /* Slider Pill (Pointer Events + setPointerCapture + Spring + Haptics) */
  const tabBtn = (id) => document.querySelector(`.tab[data-tab="${id}"]`);
  function tabMetrics(id) {
    const track = $('tabs'), btn = tabBtn(id);
    if (!track || !btn) return null;
    const tr = track.getBoundingClientRect(), br = btn.getBoundingClientRect();
    return { tr, left: br.left - tr.left, width: br.width, cx: br.left + br.width / 2 };
  }
  function placePill(id, instant) {
    const pill = $('pill-ind'), m = tabMetrics(id);
    if (!pill || !m || !m.width) return;
    pill.classList.remove('drag');
    pill.classList.toggle('instant', Boolean(instant || !canAnimate()));
    pill.style.width = `${m.width.toFixed(1)}px`;
    pill.style.transform = `translate3d(${m.left.toFixed(1)}px, 0, 0) scale(1, 1)`;
    if (instant) { void pill.offsetWidth; pill.classList.remove('instant'); }
  }
  function nearestTab(clientX) {
    let best = state.tab, dist = Infinity;
    for (const id of TABS) {
      const m = tabMetrics(id);
      if (!m) continue;
      const d = Math.abs(clientX - m.cx);
      if (d < dist) { dist = d; best = id; }
    }
    return best;
  }
  function switchTab(id, opts) {
    if (!TABS.includes(id)) return;
    const o = opts || {};
    const changed = id !== state.tab;
    const prevIdx = TABS.indexOf(state.tab), nextIdx = TABS.indexOf(id);
    closeMenu(); closeSheet(); $('dd-cat').classList.remove('open');
    state.tab = id;
    document.querySelectorAll('.tab').forEach((b) => {
      const on = b.dataset.tab === id;
      b.classList.toggle('active', on);
      b.setAttribute('aria-selected', String(on));
    });
    if (changed) {
      document.querySelectorAll('.panel').forEach((p) => p.classList.remove('active', 'in-r', 'in-l'));
      const p = $(`view-${id}`);
      p.classList.add('active');
      if (canAnimate()) { void p.offsetWidth; p.classList.add(nextIdx >= prevIdx ? 'in-r' : 'in-l'); }
      $('client').scrollTop = 0;
    }
    if (!o.skipPill) placePill(id, Boolean(o.instant));
  }

  function initSlider() {
    const track = $('tabs'), pill = $('pill-ind');
    let pid = null, sx = 0, lx = 0, lt = 0, dragging = false, hover = state.tab, hold = null;

    function movePill(cx, vx) {
      const m = tabMetrics(hover);
      if (!m) return;
      const maxL = Math.max(2, m.tr.width - m.width - 2);
      const x = Math.max(2, Math.min(maxL, cx - m.tr.left - m.width / 2));
      const sp = Math.min(1.3, Math.abs(vx));
      const sxS = canAnimate() ? 1 + sp * 0.13 : 1;
      const syS = canAnimate() ? 1 - sp * 0.04 : 1;
      pill.classList.remove('instant');
      pill.classList.add('drag');
      pill.style.width = `${m.width.toFixed(1)}px`;
      pill.style.transform = `translate3d(${x.toFixed(1)}px, 0, 0) scale(${sxS.toFixed(3)}, ${syS.toFixed(3)})`;
      const near = nearestTab(cx);
      document.querySelectorAll('.tab.zoom').forEach((b) => b.classList.remove('zoom'));
      const tb = tabBtn(near); if (tb) tb.classList.add('zoom');
      if (near !== hover) { hover = near; bridge.hapticSelection(); switchTab(near, { skipPill: true }); }
    }
    function end(e, cancel) {
      if (pid === null || (e && e.pointerId !== pid)) return;
      if (hold) { clearTimeout(hold); hold = null; }
      const wasDrag = dragging, id = pid, cx = e ? e.clientX : lx;
      pid = null; dragging = false;
      document.querySelectorAll('.tab.zoom').forEach((b) => b.classList.remove('zoom'));
      try { if (track.hasPointerCapture(id)) track.releasePointerCapture(id); } catch (_e) {}
      if (cancel) { placePill(state.tab, false); return; }
      const target = nearestTab(cx);
      if (target !== state.tab) { bridge.hapticSelection(); switchTab(target); }
      else { if (!wasDrag) bridge.hapticLight(); placePill(state.tab, false); }
    }

    track.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (pid !== null) return;
      pid = e.pointerId; sx = lx = e.clientX; lt = performance.now(); dragging = false; hover = state.tab;
      try { track.setPointerCapture(pid); } catch (_e) {}
      hold = setTimeout(() => { if (pid === e.pointerId) { dragging = true; bridge.hapticLight(); movePill(lx, 0.2); } }, 130);
    });
    track.addEventListener('pointermove', (e) => {
      if (pid === null || e.pointerId !== pid) return;
      const now = performance.now(), vx = (e.clientX - lx) / Math.max(8, now - lt);
      if (!dragging && Math.abs(e.clientX - sx) > 6) { clearTimeout(hold); hold = null; dragging = true; bridge.hapticLight(); }
      if (dragging) movePill(e.clientX, vx);
      lx = e.clientX; lt = now;
    });
    track.addEventListener('pointerup', (e) => end(e, false));
    track.addEventListener('pointercancel', (e) => end(e, true));
    track.addEventListener('lostpointercapture', (e) => end(e, true));
    window.addEventListener('resize', () => requestAnimationFrame(() => placePill(state.tab, true)));
  }

  /* Menus, Sheet, Modal */
  const openMenu = () => { closeSheet(); $('qmenu').classList.add('open'); $('scrim').classList.add('open'); $('btn-orb').setAttribute('aria-expanded', 'true'); };
  const closeMenu = () => { $('qmenu').classList.remove('open'); $('scrim').classList.remove('open'); $('btn-orb').setAttribute('aria-expanded', 'false'); };
  const openSheet = () => { closeMenu(); $('sheet-scrim').classList.add('open'); $('sheet').classList.add('open'); bridge.hapticLight(); };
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
      if (!cancel && (dy > 80 || vy > 0.45)) closeSheet();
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
    showModal('About Emoji Cipher', `
      <p><b>Emoji Cipher v3.0.0</b> runs 100% locally offline using Unicode Variation Selectors (<code>U+FE00–FE0F</code> &amp; <code>U+E0100–E01EF</code>).</p>
      <p><b>Important:</b> This is text steganography — not cryptographic encryption. Anyone with this app or a Unicode inspector can read the hidden message.</p>
      <p>Some chat apps or SMS platforms strip invisible selectors. AI chatbots cannot reliably read raw Variation Selectors without running a decoder script.</p>
    `);
  }

  function bind() {
    initSlider();
    initSheetDrag();

    $('btn-theme').addEventListener('click', () => { state.cfg.theme = state.cfg.theme === 'dark' ? 'light' : 'dark'; saveJson(STORE_CFG, state.cfg); applyTheme(); });
    $('btn-info').addEventListener('click', showInfo);
    $('btn-orb').addEventListener('click', (e) => { e.stopPropagation(); $('qmenu').classList.contains('open') ? closeMenu() : openMenu(); bridge.hapticLight(); });
    $('scrim').addEventListener('click', closeMenu);
    document.querySelectorAll('[data-go]').forEach((b) => b.addEventListener('click', () => switchTab(b.dataset.go)));
    $('qm-theme').addEventListener('click', () => { closeMenu(); state.cfg.theme = state.cfg.theme === 'dark' ? 'light' : 'dark'; saveJson(STORE_CFG, state.cfg); applyTheme(); });
    $('qm-about').addEventListener('click', showInfo);

    $('btn-browse').addEventListener('click', openSheet);
    $('btn-sheet-x').addEventListener('click', closeSheet);
    $('sheet-scrim').addEventListener('click', closeSheet);
    $('modal-x').addEventListener('click', closeModal);
    $('modal-wrap').addEventListener('click', (e) => { if (e.target === $('modal-wrap')) closeModal(); });

    $('enc-secret').addEventListener('input', updateCounters);
    $('quick-row').addEventListener('click', (e) => { const b = e.target.closest('.q-emoji'); if (!b) return; setCarrier(b.dataset.e); bridge.hapticSelection(); });
    $('custom-emoji').addEventListener('input', (e) => { if (e.target.value.trim()) setCarrier(e.target.value); });
    $('e-search').addEventListener('input', (e) => { state.eSearch = e.target.value || ''; renderEmojiGrid(); });
    $('e-grid').addEventListener('click', (e) => { const b = e.target.closest('.e-cell'); if (!b) return; $('custom-emoji').value = ''; setCarrier(b.dataset.e); bridge.hapticSelection(); closeSheet(); });

    $('btn-generate').addEventListener('click', () => {
      const secret = $('enc-secret').value;
      const res = codec.encode(state.carrier, secret);
      if (!res.ok) return toast(res.error === 'message_too_large' ? 'Message exceeds 64 KB limit' : 'Enter a message first');
      state.lastEnc = res;
      renderEncode();
      runEncodeEffects();
      bridge.hapticSuccess();
      pushHist({ id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, type: 'encode', carrier: res.carrier, secret, encodedValue: res.encoded, byteLength: res.byteLength, createdAt: new Date().toISOString() });
      toast('Encoded emoji ready');
    });
    $('btn-enc-copy').addEventListener('click', async () => {
      if (!state.lastEnc) return;
      const ok = await bridge.copyText(state.lastEnc.encoded);
      if (ok) bridge.hapticLight();
      toast(ok ? 'Copied with hidden data' : 'Copy failed');
    });
    $('btn-enc-share').addEventListener('click', async () => {
      if (!state.lastEnc) return;
      const r = await bridge.shareText(state.lastEnc.encoded, 'Emoji Cipher');
      if (r.method === 'copy_fallback') toast(r.ok ? 'Copied to clipboard' : 'Share failed');
      else toast(r.ok ? 'Shared' : 'Share canceled');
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
        pushHist({ id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, type: 'decode', carrier: res.carrier || '🔎', secret: res.message, encodedValue: raw, byteLength: res.byteLength, createdAt: new Date().toISOString() });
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
      if (ok) bridge.hapticLight();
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
        if (ok) bridge.hapticLight();
        toast(ok ? 'Copied' : 'Copy failed');
      } else {
        if (state.removing.has(id)) return;
        state.removing.add(id); bridge.hapticLight();
        const done = () => { state.hist = state.hist.filter((x) => x.id !== id); state.removing.delete(id); saveJson(STORE_HIST, state.hist); renderHistory(); toast('Deleted'); };
        if (canAnimate()) { card.classList.add('removing'); setTimeout(done, 210); } else done();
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
    bind();
    requestAnimationFrame(() => placePill(state.tab, true));
    bridge.hideSplash();
    if (!bridge.isNative() && 'serviceWorker' in navigator) {
      window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
