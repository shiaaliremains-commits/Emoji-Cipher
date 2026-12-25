(function () {
  'use strict';

  const STORAGE_SETTINGS = 'emoji_cipher_settings_v2';
  const STORAGE_HISTORY = 'emoji_cipher_history_v2';
  const MAX_HISTORY_ITEMS = 200;
  const TAB_ORDER = ['encode', 'decode', 'history', 'settings'];
  const QUICK_EMOJIS = ['🔐', '❤️', '😀', '🔥', '🛡️', '✈️', '💎', '🤫'];

  const codec = window.EmojiCipherCodec;
  const bridge = window.EmojiCipherBridge;
  const i18n = window.EmojiCipherI18n;
  const catalog = window.EmojiCipherCatalog;

  const TINTS = [
    { id: 'blue', labelKey: 'tintBlue', hex: '#1d7ed6', statusHex: '#0e4d92' },
    { id: 'indigo', labelKey: 'tintIndigo', hex: '#3e60d4', statusHex: '#1f3382' },
    { id: 'emerald', labelKey: 'tintEmerald', hex: '#1c9a7e', statusHex: '#0d624f' },
    { id: 'graphite', labelKey: 'tintGraphite', hex: '#56708c', statusHex: '#314152' },
    { id: 'amber', labelKey: 'tintAmber', hex: '#cf7a15', statusHex: '#854a08' },
    { id: 'violet', labelKey: 'tintViolet', hex: '#7f4de0', statusHex: '#4b2496' }
  ];

  const DEFAULT_SETTINGS = {
    lang: 'ar',
    theme: 'light',
    tint: 'blue',
    animationsEnabled: true,
    saveHistory: true,
    maskHistory: false
  };

  const state = {
    activeTab: 'encode',
    settings: loadSettings(),
    history: loadHistory(),
    selectedCarrier: '🔐',
    selectedCategory: 'all',
    emojiSearch: '',
    historyFilter: 'all',
    historySearch: '',
    lastEncoded: null,
    lastDecoded: null,
    revealedIds: new Set(),
    removingIds: new Set(),
    toastTimer: null,
    modalConfirmHandler: null,
    openDropdownId: null,
    sheetOpen: false
  };

  const utf8Meter = new TextEncoder();
  const reducedMotionMQ = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;

  function $(id) {
    return document.getElementById(id);
  }

  function t(key) {
    return i18n.t(state.settings.lang, key);
  }

  function motionAllowed() {
    if (!state.settings.animationsEnabled) return false;
    if (reducedMotionMQ && reducedMotionMQ.matches) return false;
    return true;
  }

  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function clamp(num, min, max) {
    return Math.max(min, Math.min(max, num));
  }

  function loadSettings() {
    try {
      const raw = localStorage.getItem(STORAGE_SETTINGS);
      if (!raw) return Object.assign({}, DEFAULT_SETTINGS);
      const parsed = JSON.parse(raw);
      return {
        lang: parsed.lang === 'en' ? 'en' : 'ar',
        theme: parsed.theme === 'dark' ? 'dark' : 'light',
        tint: TINTS.some((item) => item.id === parsed.tint) ? parsed.tint : 'blue',
        animationsEnabled: typeof parsed.animationsEnabled === 'boolean' ? parsed.animationsEnabled : true,
        saveHistory: typeof parsed.saveHistory === 'boolean' ? parsed.saveHistory : true,
        maskHistory: typeof parsed.maskHistory === 'boolean' ? parsed.maskHistory : false
      };
    } catch (_err) {
      return Object.assign({}, DEFAULT_SETTINGS);
    }
  }

  function saveSettings() {
    try {
      localStorage.setItem(STORAGE_SETTINGS, JSON.stringify(state.settings));
    } catch (_err) {
      // Ignore
    }
  }

  function loadHistory() {
    try {
      const raw = localStorage.getItem(STORAGE_HISTORY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.slice(0, MAX_HISTORY_ITEMS) : [];
    } catch (_err) {
      return [];
    }
  }

  function saveHistory() {
    try {
      localStorage.setItem(STORAGE_HISTORY, JSON.stringify(state.history.slice(0, MAX_HISTORY_ITEMS)));
    } catch (_err) {
      // Ignore
    }
  }

  function formatTime(iso) {
    try {
      const date = new Date(iso);
      const locale = state.settings.lang === 'ar' ? 'ar' : 'en-US';
      return date.toLocaleString(locale, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
    } catch (_err) {
      return '';
    }
  }

  function showToast(message) {
    const el = $('aero-toast');
    if (!el) return;
    el.textContent = message;
    el.classList.add('show');
    if (state.toastTimer) clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(() => {
      el.classList.remove('show');
    }, 2600);
  }

  function closeAllDropdowns() {
    document.querySelectorAll('.aero-dropdown.open').forEach((node) => {
      node.classList.remove('open');
      const btn = node.querySelector('.aero-dropdown-trigger');
      if (btn) btn.setAttribute('aria-expanded', 'false');
    });
    state.openDropdownId = null;
  }

  function renderDropdown(containerId, options, selectedValue, onSelect) {
    const host = $(containerId);
    if (!host) return;
    const current = options.find((opt) => opt.value === selectedValue) || options[0];

    host.innerHTML = `
      <button type="button" class="aero-dropdown-trigger" aria-haspopup="listbox" aria-expanded="false">
        <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(current ? current.label : '')}</span>
        <span class="aero-dropdown-caret" aria-hidden="true">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg>
        </span>
      </button>
      <div class="aero-dropdown-menu" role="listbox">
        <div class="aero-dropdown-list">
          ${options.map((opt) => `
            <button type="button" class="aero-dropdown-option ${opt.value === selectedValue ? 'selected' : ''}" role="option" aria-selected="${opt.value === selectedValue}" data-value="${escapeHtml(opt.value)}">
              <span>${escapeHtml(opt.label)}</span>
              ${opt.value === selectedValue ? '<span aria-hidden="true">✓</span>' : ''}
            </button>
          `).join('')}
        </div>
      </div>
    `;

    const trigger = host.querySelector('.aero-dropdown-trigger');
    trigger.addEventListener('click', (event) => {
      event.stopPropagation();
      const wasOpen = host.classList.contains('open');
      closeAllDropdowns();
      if (!wasOpen) {
        host.classList.add('open');
        trigger.setAttribute('aria-expanded', 'true');
        state.openDropdownId = containerId;
      }
    });

    host.querySelectorAll('.aero-dropdown-option').forEach((optBtn) => {
      optBtn.addEventListener('click', (event) => {
        event.stopPropagation();
        const val = optBtn.getAttribute('data-value');
        closeAllDropdowns();
        if (val !== selectedValue) {
          onSelect(val);
        }
      });
    });
  }

  function applyThemeAndDirection() {
    const lang = state.settings.lang;
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
    document.body.setAttribute('data-theme', state.settings.theme);
    document.body.setAttribute('data-tint', state.settings.tint);
    document.body.setAttribute('data-animations', motionAllowed() ? 'on' : 'off');

    const tintObj = TINTS.find((item) => item.id === state.settings.tint) || TINTS[0];
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', state.settings.theme === 'dark' ? '#071426' : tintObj.statusHex);
    }
    bridge.syncStatusBar(state.settings.theme, tintObj.statusHex);
    requestAnimationFrame(() => positionSliderPill(state.activeTab, true));
  }

  function updateTitleBarView() {
    const labelMap = {
      encode: 'encodeWindowTitle',
      decode: 'decodeWindowTitle',
      history: 'historyWindowTitle',
      settings: 'settingsWindowTitle'
    };
    const viewEl = $('titlebar-view-label');
    if (viewEl) {
      viewEl.textContent = t(labelMap[state.activeTab] || 'encodeWindowTitle');
    }
  }

  function applyTranslations() {
    document.querySelectorAll('[data-i18n]').forEach((el) => {
      el.textContent = t(el.getAttribute('data-i18n'));
    });
    document.querySelectorAll('[data-i18n-placeholder]').forEach((el) => {
      el.setAttribute('placeholder', t(el.getAttribute('data-i18n-placeholder')));
    });
    document.querySelectorAll('[data-i18n-title]').forEach((el) => {
      el.setAttribute('title', t(el.getAttribute('data-i18n-title')));
    });
    updateTitleBarView();
    renderAllDropdowns();
    renderTintSwatches();
    renderPrivacySwitches();
    renderQuickEmojis();
    renderEmojiGrid();
    renderHistory();
    renderEncodePreview();
    if (state.lastDecoded) {
      renderDecodeResult(state.lastDecoded, false);
    }
    requestAnimationFrame(() => positionSliderPill(state.activeTab, true));
  }

  function renderAllDropdowns() {
    const categoryOptions = catalog.CATEGORIES.map((cat) => ({
      value: cat.id,
      label: `${cat.icon}  ${state.settings.lang === 'ar' ? cat.ar : cat.en}`
    }));
    renderDropdown('dropdown-emoji-category', categoryOptions, state.selectedCategory, (val) => {
      state.selectedCategory = val;
      renderAllDropdowns();
      renderEmojiGrid();
    });

    const historyOptions = [
      { value: 'all', label: t('historyFilterAll') },
      { value: 'encode', label: t('historyFilterEncode') },
      { value: 'decode', label: t('historyFilterDecode') }
    ];
    renderDropdown('dropdown-history-filter', historyOptions, state.historyFilter, (val) => {
      state.historyFilter = val;
      renderAllDropdowns();
      renderHistory();
    });

    const themeOptions = [
      { value: 'light', label: t('settingsThemeLight') },
      { value: 'dark', label: t('settingsThemeDark') }
    ];
    renderDropdown('dropdown-theme', themeOptions, state.settings.theme, (val) => {
      state.settings.theme = val;
      saveSettings();
      applyThemeAndDirection();
      renderAllDropdowns();
      showToast(t('toastThemeChanged'));
    });

    const langOptions = [
      { value: 'ar', label: 'العربية (RTL)' },
      { value: 'en', label: 'English (LTR)' }
    ];
    renderDropdown('dropdown-lang', langOptions, state.settings.lang, (val) => {
      state.settings.lang = val;
      saveSettings();
      applyThemeAndDirection();
      applyTranslations();
      showToast(t('toastLangChanged'));
    });
  }

  function renderTintSwatches() {
    const grid = $('tint-swatches');
    if (!grid) return;
    grid.innerHTML = TINTS.map((tint) => `
      <button type="button" class="swatch-btn ${state.settings.tint === tint.id ? 'selected' : ''}" data-tint-id="${tint.id}">
        <span class="swatch-dot" style="background:linear-gradient(180deg, rgba(255,255,255,0.45), transparent 52%), ${tint.hex};"></span>
        <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(t(tint.labelKey))}</span>
      </button>
    `).join('');

    grid.querySelectorAll('.swatch-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.settings.tint = btn.getAttribute('data-tint-id');
        saveSettings();
        applyThemeAndDirection();
        renderTintSwatches();
      });
    });
  }

  function renderPrivacySwitches() {
    const animBtn = $('toggle-animations');
    const saveBtn = $('toggle-save-history');
    const maskBtn = $('toggle-mask-history');
    if (animBtn) animBtn.setAttribute('aria-checked', String(state.settings.animationsEnabled));
    if (saveBtn) saveBtn.setAttribute('aria-checked', String(state.settings.saveHistory));
    if (maskBtn) maskBtn.setAttribute('aria-checked', String(state.settings.maskHistory));
  }

  function renderQuickEmojis() {
    const row = $('quick-emoji-row');
    if (!row) return;
    row.innerHTML = QUICK_EMOJIS.map((emoji) => `
      <button type="button" class="quick-emoji-btn ${state.selectedCarrier === emoji ? 'selected' : ''}" data-emoji="${escapeHtml(emoji)}" aria-label="${escapeHtml(emoji)}">
        ${escapeHtml(emoji)}
      </button>
    `).join('');
  }

  function renderEmojiGrid() {
    const grid = $('emoji-grid');
    if (!grid) return;

    const query = state.emojiSearch.trim().toLowerCase();
    const filtered = catalog.EMOJIS.filter((item) => {
      const catOk = state.selectedCategory === 'all' || item.c === state.selectedCategory;
      if (!catOk) return false;
      if (!query) return true;
      return item.e.includes(query) || item.k.toLowerCase().includes(query);
    });

    if (filtered.length === 0) {
      grid.innerHTML = `<div style="grid-column:1/-1;text-align:center;padding:18px;color:var(--client-muted);font-size:0.8rem;">${escapeHtml(t('toastNoEmojiMatch'))}</div>`;
      return;
    }

    grid.innerHTML = filtered.map((item) => `
      <button type="button" class="emoji-cell ${state.selectedCarrier === item.e ? 'selected' : ''}" role="option" aria-selected="${state.selectedCarrier === item.e}" data-emoji="${escapeHtml(item.e)}">
        ${escapeHtml(item.e)}
      </button>
    `).join('');
  }

  function updateSelectedCarrier(emoji) {
    const cleaned = codec.extractFirstGrapheme(emoji || '');
    if (!cleaned) return;
    state.selectedCarrier = codec.stripHiddenSelectors(cleaned) || cleaned;
    const display = $('selected-carrier-display');
    if (display) display.textContent = state.selectedCarrier;
    renderQuickEmojis();
    renderEmojiGrid();
  }

  function updateLiveCounters() {
    const input = $('encode-secret');
    const text = input ? input.value : '';
    const charEl = $('live-char-count');
    const byteEl = $('live-byte-count');
    if (charEl) charEl.textContent = String(Array.from(text).length);
    if (byteEl) byteEl.textContent = String(utf8Meter.encode(text).length);
  }

  function triggerEncodeEffects() {
    if (!motionAllowed()) return;

    const sheen = $('window-sheen');
    if (sheen) {
      sheen.classList.remove('is-sweeping');
      void sheen.offsetWidth;
      sheen.classList.add('is-sweeping');
    }

    const lock = $('encode-lock-svg');
    if (lock) {
      lock.classList.remove('lock-closing');
      void lock.offsetWidth;
      lock.classList.add('lock-closing');
    }

    const emojiEl = $('encode-output-emoji');
    if (emojiEl) {
      emojiEl.classList.remove('is-bouncing');
      void emojiEl.offsetWidth;
      emojiEl.classList.add('is-bouncing');
    }
  }

  function renderEncodePreview() {
    const emojiEl = $('encode-output-emoji');
    const emptyEl = $('encode-preview-empty');
    const statsEl = $('encode-output-stats');
    const badgeEl = $('encode-verified-badge');
    const warnEl = $('encode-large-warning');
    const copyBtn = $('btn-encode-copy');
    const shareBtn = $('btn-encode-share');

    if (!state.lastEncoded || !state.lastEncoded.ok) {
      emojiEl.classList.add('hidden');
      statsEl.classList.add('hidden');
      badgeEl.classList.add('hidden');
      warnEl.classList.add('hidden');
      emptyEl.classList.remove('hidden');
      copyBtn.disabled = true;
      shareBtn.disabled = true;
      return;
    }

    emojiEl.textContent = state.lastEncoded.carrier;
    emojiEl.classList.remove('hidden');
    emptyEl.classList.add('hidden');
    $('out-byte-count').textContent = String(state.lastEncoded.byteLength);
    $('out-vs-count').textContent = String(state.lastEncoded.vsCount);
    statsEl.classList.remove('hidden');
    badgeEl.classList.toggle('hidden', !state.lastEncoded.verified);
    warnEl.classList.toggle('hidden', state.lastEncoded.warning !== 'large_payload');
    copyBtn.disabled = false;
    shareBtn.disabled = false;
  }

  function pushHistory(entry) {
    if (!state.settings.saveHistory) return;
    state.history.unshift(entry);
    if (state.history.length > MAX_HISTORY_ITEMS) {
      state.history = state.history.slice(0, MAX_HISTORY_ITEMS);
    }
    saveHistory();
    renderHistory();
  }

  function handleGenerate() {
    const secret = $('encode-secret').value;
    const customInput = $('custom-carrier-input').value;
    const carrier = customInput.trim() ? customInput : state.selectedCarrier;

    const result = codec.encode(carrier, secret);
    if (!result.ok) {
      showToast(result.error === 'message_too_large' ? t('toastTooLarge') : t('toastEmptySecret'));
      return;
    }

    state.selectedCarrier = result.carrier;
    $('selected-carrier-display').textContent = result.carrier;
    state.lastEncoded = result;
    renderEncodePreview();
    renderQuickEmojis();
    renderEmojiGrid();
    triggerEncodeEffects();
    bridge.hapticSuccess();

    pushHistory({
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      type: 'encode',
      carrier: result.carrier,
      secret,
      encodedValue: result.encoded,
      byteLength: result.byteLength,
      createdAt: new Date().toISOString()
    });

    showToast(t('toastEncoded'));
  }

  function renderDecodeResult(result, animateReveal) {
    const area = $('decode-result-area');
    const copyRow = $('decode-copy-row');
    const lockSvg = $('decode-lock-svg');
    if (!area || !copyRow) return;

    if (!result) {
      if (lockSvg) lockSvg.classList.remove('is-unlocked');
      area.innerHTML = `<div class="empty-state"><div class="empty-icon">🔍</div><div>${escapeHtml(t('decodeResultPlaceholder'))}</div></div>`;
      copyRow.classList.add('hidden');
      return;
    }

    if (result.ok) {
      if (lockSvg) lockSvg.classList.add('is-unlocked');
      const multiNote = result.runsFound > 1
        ? `<div class="aero-banner aero-banner-info" style="margin-top:6px;">${escapeHtml(t('decodeRunsNote'))}</div>`
        : '';

      area.innerHTML = `
        <div class="aero-banner aero-banner-ok" style="margin-bottom:8px;">
          <strong>✓ ${escapeHtml(t('decodeFoundTitle'))}</strong>
          <div class="stats-strip" style="justify-content:flex-start;margin-top:4px;">
            ${result.carrier ? `<span class="aero-pill">${escapeHtml(t('decodeCarrierBadge'))} ${escapeHtml(result.carrier)}</span>` : ''}
            <span class="aero-pill">${escapeHtml(t('encodeStatBytes'))}: <strong>${result.byteLength}</strong></span>
            <span class="aero-pill">${escapeHtml(t('encodeStatSelectors'))}: <strong>${result.rawVSCount}</strong></span>
          </div>
        </div>
        <div class="decoded-reveal-wrap ${animateReveal && motionAllowed() ? 'is-revealing' : ''}">
          <div class="decoded-output-box selectable" dir="auto">${escapeHtml(result.message)}</div>
          <div class="decoded-reveal-curtain" aria-hidden="true"></div>
        </div>
        ${multiNote}
      `;
      copyRow.classList.remove('hidden');
      return;
    }

    if (lockSvg) lockSvg.classList.remove('is-unlocked');
    copyRow.classList.add('hidden');

    if (result.status === 'corrupted') {
      area.innerHTML = `
        <div class="aero-banner aero-banner-error">
          <strong>⚠ ${escapeHtml(t('decodeCorruptedTitle'))}</strong>
          <div>${escapeHtml(t('decodeCorruptedBody'))}</div>
          <div class="stats-strip" style="justify-content:flex-start;margin-top:4px;">
            <span class="aero-pill">${escapeHtml(t('encodeStatSelectors'))}: <strong>${result.rawVSCount}</strong></span>
            <span class="aero-pill">${escapeHtml(t('encodeStatBytes'))}: <strong>${result.byteLength}</strong></span>
          </div>
          ${result.hexPreview ? `
            <div style="margin-top:6px;font-weight:600;">${escapeHtml(t('decodeHexLabel'))}</div>
            <div class="hex-preview selectable">${escapeHtml(result.hexPreview)}</div>
          ` : ''}
        </div>
      `;
      return;
    }

    area.innerHTML = `
      <div class="aero-banner aero-banner-warn">
        <strong>${escapeHtml(t('decodeNoDataTitle'))}</strong>
        <div>${escapeHtml(t('decodeNoDataBody'))}</div>
      </div>
    `;
  }

  function handleInspect() {
    const raw = $('decode-input').value;
    if (!raw || raw.length === 0) {
      showToast(t('toastEmptyDecode'));
      return;
    }

    const result = codec.decode(raw);
    state.lastDecoded = result;
    renderDecodeResult(result, true);

    if (result.ok) {
      bridge.hapticSuccess();
      pushHistory({
        id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        type: 'decode',
        carrier: result.carrier || '🔎',
        secret: result.message,
        encodedValue: raw,
        byteLength: result.byteLength,
        createdAt: new Date().toISOString()
      });
    }
  }

  function renderHistory() {
    const listEl = $('history-list');
    const countEl = $('history-count');
    const badgeEl = $('nav-history-badge');
    const clearBtn = $('btn-history-clear-all');

    const total = state.history.length;
    if (countEl) countEl.textContent = String(total);
    if (clearBtn) clearBtn.disabled = total === 0;
    if (badgeEl) {
      badgeEl.textContent = total > 99 ? '99+' : String(total);
      badgeEl.classList.toggle('hidden', total === 0);
    }

    if (!listEl) return;

    const q = state.historySearch.trim().toLowerCase();
    const visible = state.history.filter((item) => {
      if (state.historyFilter !== 'all' && item.type !== state.historyFilter) return false;
      if (!q) return true;
      return (item.secret && item.secret.toLowerCase().includes(q)) ||
        (item.carrier && item.carrier.includes(q));
    });

    if (visible.length === 0) {
      listEl.innerHTML = `
        <div class="aero-group">
          <div class="empty-state">
            <div class="empty-icon">🗂️</div>
            <strong style="color:var(--client-text);">${escapeHtml(t('historyEmptyTitle'))}</strong>
            <div>${escapeHtml(t('historyEmptyBody'))}</div>
          </div>
        </div>
      `;
      return;
    }

    listEl.innerHTML = visible.map((item) => {
      const isMasked = state.settings.maskHistory && !state.revealedIds.has(item.id);
      const tagClass = item.type === 'encode' ? 'aero-pill' : 'aero-pill aero-pill-ok';
      const tagText = item.type === 'encode' ? t('historyTagEncode') : t('historyTagDecode');
      return `
        <article class="history-item" data-id="${escapeHtml(item.id)}">
          <div class="history-head">
            <div class="history-meta">
              <span class="history-carrier">${escapeHtml(item.carrier || '🔐')}</span>
              <span class="${tagClass}">${escapeHtml(tagText)}</span>
              <span class="aero-pill">${escapeHtml(item.byteLength || 0)} B</span>
            </div>
            <span class="history-time">${escapeHtml(formatTime(item.createdAt))}</span>
          </div>
          <div class="history-text selectable ${isMasked ? 'masked' : ''}" data-action="toggle-mask" data-mask-label="${escapeHtml(t('historyHiddenMasked'))}" dir="auto">${escapeHtml(item.secret || '')}</div>
          <div class="btn-row">
            <button type="button" class="aero-btn aero-btn-sm" data-action="copy-item">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
              <span>${escapeHtml(t('btnCopy'))}</span>
            </button>
            <button type="button" class="aero-btn aero-btn-danger aero-btn-sm" data-action="delete-item">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/></svg>
              <span>${escapeHtml(t('btnDelete'))}</span>
            </button>
          </div>
        </article>
      `;
    }).join('');
  }

  /* Liquid Glass Taskbar Slider (Pointer Events + setPointerCapture + Spring + Haptics) */
  function getTabButton(tabId) {
    return document.querySelector(`.task-btn[data-tab="${tabId}"]`);
  }

  function getTabMetrics(tabId) {
    const track = $('taskbar-buttons');
    const btn = getTabButton(tabId);
    if (!track || !btn) return null;
    const trackRect = track.getBoundingClientRect();
    const btnRect = btn.getBoundingClientRect();
    return {
      trackRect,
      left: btnRect.left - trackRect.left,
      width: btnRect.width,
      centerX: btnRect.left + btnRect.width / 2
    };
  }

  function getNearestTabByClientX(clientX) {
    let bestTab = state.activeTab;
    let bestDist = Infinity;
    for (let i = 0; i < TAB_ORDER.length; i += 1) {
      const id = TAB_ORDER[i];
      const metrics = getTabMetrics(id);
      if (!metrics) continue;
      const dist = Math.abs(clientX - metrics.centerX);
      if (dist < bestDist) {
        bestDist = dist;
        bestTab = id;
      }
    }
    return bestTab;
  }

  function clearDragHighlight() {
    document.querySelectorAll('.task-btn.is-drag-target').forEach((btn) => {
      btn.classList.remove('is-drag-target');
    });
  }

  function positionSliderPill(tabId, immediate) {
    const pill = $('taskbar-slider-pill');
    const metrics = getTabMetrics(tabId);
    if (!pill || !metrics || metrics.width <= 0) return;

    pill.classList.remove('is-dragging');
    pill.classList.toggle('no-transition', Boolean(immediate || !motionAllowed()));
    pill.style.width = `${metrics.width.toFixed(1)}px`;
    pill.style.transform = `translate3d(${metrics.left.toFixed(1)}px, 0, 0) scale(1, 1)`;
    if (immediate) {
      void pill.offsetWidth;
      pill.classList.remove('no-transition');
    }
  }

  function switchTab(tabId, options) {
    if (!TAB_ORDER.includes(tabId)) return;
    const opts = options || {};
    const prevTab = state.activeTab;
    const changed = tabId !== prevTab;

    closeAllDropdowns();
    setStartMenuOpen(false);
    closeEmojiSheet();

    const prevMetrics = getTabMetrics(prevTab);
    const nextMetrics = getTabMetrics(tabId);
    const moveRight = prevMetrics && nextMetrics ? nextMetrics.centerX >= prevMetrics.centerX : true;

    state.activeTab = tabId;

    document.querySelectorAll('.task-btn').forEach((btn) => {
      const isCurrent = btn.getAttribute('data-tab') === tabId;
      btn.classList.toggle('active', isCurrent);
      btn.setAttribute('aria-selected', String(isCurrent));
    });

    if (changed) {
      document.querySelectorAll('.view-panel').forEach((panel) => {
        panel.classList.remove('active', 'enter-from-right', 'enter-from-left');
      });
      const nextPanel = $(`view-${tabId}`);
      if (nextPanel) {
        nextPanel.classList.add('active');
        if (motionAllowed()) {
          void nextPanel.offsetWidth;
          nextPanel.classList.add(moveRight ? 'enter-from-right' : 'enter-from-left');
        }
      }
      const client = $('window-client');
      if (client) client.scrollTop = 0;
    }

    updateTitleBarView();
    if (!opts.skipPill) {
      positionSliderPill(tabId, Boolean(opts.immediate));
    }
  }

  function initTaskbarSlider() {
    const track = $('taskbar-buttons');
    const pill = $('taskbar-slider-pill');
    if (!track || !pill) return;

    const drag = {
      pointerId: null,
      startX: 0,
      lastX: 0,
      lastTime: 0,
      isDragging: false,
      holdTimer: null,
      hoverTab: state.activeTab
    };

    function activateDragVisual(clientX, velocityX) {
      const activeMetrics = getTabMetrics(drag.hoverTab || state.activeTab);
      if (!activeMetrics) return;
      const trackRect = activeMetrics.trackRect;
      const width = activeMetrics.width;
      const minLeft = 2;
      const maxLeft = Math.max(minLeft, trackRect.width - width - 2);
      const rawLeft = clientX - trackRect.left - width / 2;
      const clampedLeft = clamp(rawLeft, minLeft, maxLeft);

      const speed = Math.min(1.4, Math.abs(velocityX));
      const stretchX = motionAllowed() ? 1 + speed * 0.14 : 1;
      const scaleY = motionAllowed() ? 1 - speed * 0.05 : 1;

      pill.classList.remove('no-transition');
      pill.classList.add('is-dragging');
      pill.style.width = `${width.toFixed(1)}px`;
      pill.style.transform = `translate3d(${clampedLeft.toFixed(1)}px, 0, 0) scale(${stretchX.toFixed(3)}, ${scaleY.toFixed(3)})`;

      const nearest = getNearestTabByClientX(clientX);
      clearDragHighlight();
      const targetBtn = getTabButton(nearest);
      if (targetBtn) targetBtn.classList.add('is-drag-target');

      if (nearest !== drag.hoverTab) {
        drag.hoverTab = nearest;
        bridge.hapticSelection();
        switchTab(nearest, { skipPill: true });
      }
    }

    function finishPointer(event, canceled) {
      if (drag.pointerId === null || (event && event.pointerId !== drag.pointerId)) return;
      if (drag.holdTimer) {
        clearTimeout(drag.holdTimer);
        drag.holdTimer = null;
      }

      const wasDragging = drag.isDragging;
      const pointerId = drag.pointerId;
      const clientX = event && typeof event.clientX === 'number' ? event.clientX : drag.lastX;

      drag.pointerId = null;
      drag.isDragging = false;
      clearDragHighlight();

      try {
        if (track.hasPointerCapture(pointerId)) {
          track.releasePointerCapture(pointerId);
        }
      } catch (_err) {
        // Ignore
      }

      if (canceled) {
        positionSliderPill(state.activeTab, false);
        return;
      }

      const targetTab = getNearestTabByClientX(clientX);
      if (targetTab !== state.activeTab) {
        bridge.hapticSelection();
        switchTab(targetTab, { skipPill: false });
      } else {
        if (!wasDragging) bridge.hapticLight();
        positionSliderPill(state.activeTab, false);
      }
    }

    track.addEventListener('pointerdown', (event) => {
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      if (drag.pointerId !== null) return;

      drag.pointerId = event.pointerId;
      drag.startX = event.clientX;
      drag.lastX = event.clientX;
      drag.lastTime = performance.now();
      drag.isDragging = false;
      drag.hoverTab = state.activeTab;

      try {
        track.setPointerCapture(event.pointerId);
      } catch (_err) {
        // Ignore
      }

      drag.holdTimer = setTimeout(() => {
        if (drag.pointerId !== event.pointerId) return;
        drag.isDragging = true;
        bridge.hapticLight();
        activateDragVisual(drag.lastX, 0.25);
      }, 135);
    });

    track.addEventListener('pointermove', (event) => {
      if (drag.pointerId === null || event.pointerId !== drag.pointerId) return;
      const now = performance.now();
      const dxTotal = event.clientX - drag.startX;
      const dt = Math.max(8, now - drag.lastTime);
      const vx = (event.clientX - drag.lastX) / dt;

      if (!drag.isDragging && Math.abs(dxTotal) > 6) {
        if (drag.holdTimer) {
          clearTimeout(drag.holdTimer);
          drag.holdTimer = null;
        }
        drag.isDragging = true;
        bridge.hapticLight();
      }

      if (drag.isDragging) {
        activateDragVisual(event.clientX, vx);
      }

      drag.lastX = event.clientX;
      drag.lastTime = now;
    });

    track.addEventListener('pointerup', (event) => finishPointer(event, false));
    track.addEventListener('pointercancel', (event) => finishPointer(event, true));
    track.addEventListener('lostpointercapture', (event) => finishPointer(event, true));

    window.addEventListener('resize', () => {
      requestAnimationFrame(() => positionSliderPill(state.activeTab, true));
    });
    window.addEventListener('orientationchange', () => {
      setTimeout(() => positionSliderPill(state.activeTab, true), 120);
    });
  }

  /* Emoji Bottom Sheet (Opens from bottom & pulls down to dismiss) */
  function openEmojiSheet() {
    closeAllDropdowns();
    setStartMenuOpen(false);
    const sheet = $('emoji-sheet');
    const backdrop = $('emoji-sheet-backdrop');
    if (!sheet || !backdrop) return;
    state.sheetOpen = true;
    sheet.classList.remove('is-dragging');
    sheet.style.transform = '';
    backdrop.classList.add('open');
    sheet.classList.add('open');
    bridge.hapticLight();
  }

  function closeEmojiSheet() {
    const sheet = $('emoji-sheet');
    const backdrop = $('emoji-sheet-backdrop');
    if (!sheet || !backdrop) return;
    state.sheetOpen = false;
    closeAllDropdowns();
    sheet.classList.remove('is-dragging', 'open');
    sheet.style.transform = '';
    backdrop.classList.remove('open');
  }

  function initEmojiSheetDrag() {
    const zone = $('emoji-sheet-drag-zone');
    const sheet = $('emoji-sheet');
    if (!zone || !sheet) return;

    const drag = { pointerId: null, startY: 0, lastY: 0, lastTime: 0, velocityY: 0 };

    function endDrag(event, canceled) {
      if (drag.pointerId === null || (event && event.pointerId !== drag.pointerId)) return;
      const pointerId = drag.pointerId;
      const dy = Math.max(0, (event ? event.clientY : drag.lastY) - drag.startY);
      const vy = drag.velocityY;
      drag.pointerId = null;

      try {
        if (zone.hasPointerCapture(pointerId)) {
          zone.releasePointerCapture(pointerId);
        }
      } catch (_err) {
        // Ignore
      }

      sheet.classList.remove('is-dragging');
      sheet.style.transform = '';

      if (!canceled && (dy > 85 || vy > 0.48)) {
        closeEmojiSheet();
        bridge.hapticLight();
      }
    }

    zone.addEventListener('pointerdown', (event) => {
      if (event.target.closest('#btn-sheet-close')) return;
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      drag.pointerId = event.pointerId;
      drag.startY = event.clientY;
      drag.lastY = event.clientY;
      drag.lastTime = performance.now();
      drag.velocityY = 0;
      sheet.classList.add('is-dragging');
      try {
        zone.setPointerCapture(event.pointerId);
      } catch (_err) {
        // Ignore
      }
    });

    zone.addEventListener('pointermove', (event) => {
      if (drag.pointerId === null || event.pointerId !== drag.pointerId) return;
      const now = performance.now();
      const dy = Math.max(0, event.clientY - drag.startY);
      const dt = Math.max(8, now - drag.lastTime);
      drag.velocityY = (event.clientY - drag.lastY) / dt;
      drag.lastY = event.clientY;
      drag.lastTime = now;
      sheet.style.transform = `translate3d(0, ${dy.toFixed(1)}px, 0)`;
    });

    zone.addEventListener('pointerup', (event) => endDrag(event, false));
    zone.addEventListener('pointercancel', (event) => endDrag(event, true));
    zone.addEventListener('lostpointercapture', (event) => endDrag(event, true));
  }

  function setStartMenuOpen(open) {
    const menu = $('aero-start-menu');
    const backdrop = $('start-menu-backdrop');
    const orb = $('btn-start-orb');
    if (!menu || !backdrop || !orb) return;
    menu.classList.toggle('open', open);
    backdrop.classList.toggle('open', open);
    orb.setAttribute('aria-expanded', String(open));
  }

  function openModal(opts) {
    $('aero-modal-title').textContent = opts.title;
    $('aero-modal-content').innerHTML = opts.htmlContent;
    const actionsEl = $('aero-modal-actions');
    state.modalConfirmHandler = opts.onConfirm || null;

    if (opts.onConfirm) {
      actionsEl.innerHTML = `
        <button type="button" id="modal-cancel-btn" class="aero-btn">${escapeHtml(t('btnCancel'))}</button>
        <button type="button" id="modal-confirm-btn" class="aero-btn ${opts.confirmDanger ? 'aero-btn-danger' : 'aero-btn-primary'}">${escapeHtml(opts.confirmLabel || t('btnConfirm'))}</button>
      `;
      $('modal-cancel-btn').addEventListener('click', closeModal);
      $('modal-confirm-btn').addEventListener('click', () => {
        const handler = state.modalConfirmHandler;
        closeModal();
        if (handler) handler();
      });
    } else {
      actionsEl.innerHTML = `
        <button type="button" id="modal-ok-btn" class="aero-btn aero-btn-primary">${escapeHtml(t('btnClose'))}</button>
      `;
      $('modal-ok-btn').addEventListener('click', closeModal);
    }

    $('aero-modal-backdrop').classList.add('open');
  }

  function closeModal() {
    $('aero-modal-backdrop').classList.remove('open');
    state.modalConfirmHandler = null;
  }

  function openAboutModal() {
    setStartMenuOpen(false);
    closeEmojiSheet();
    openModal({
      title: t('aboutTitle'),
      htmlContent: `
        <div style="text-align:center;">
          <img src="./icons/emoji-cipher-icon.jpg" alt="Emoji Cipher" width="64" height="64" style="border-radius:14px;margin-bottom:6px;border:1px solid rgba(255,255,255,0.65);box-shadow:0 4px 12px rgba(0,0,0,0.3);">
          <div style="font-weight:700;font-size:0.95rem;">Emoji Cipher</div>
          <div style="font-size:0.75rem;color:var(--client-muted);">${escapeHtml(t('aboutVersion'))}</div>
        </div>
        <p>${escapeHtml(t('aboutBody'))}</p>
        <div class="aero-banner aero-banner-warn">${escapeHtml(t('settingsSecurityP1'))}</div>
        <div class="aero-banner aero-banner-info">${escapeHtml(t('settingsSecurityP2'))}</div>
        <div class="aero-banner aero-banner-ok">${escapeHtml(t('settingsSecurityP3'))}</div>
      `
    });
  }

  function toggleThemeQuick() {
    state.settings.theme = state.settings.theme === 'dark' ? 'light' : 'dark';
    saveSettings();
    applyThemeAndDirection();
    renderAllDropdowns();
    showToast(t('toastThemeChanged'));
  }

  function toggleLanguageQuick() {
    state.settings.lang = state.settings.lang === 'ar' ? 'en' : 'ar';
    saveSettings();
    applyThemeAndDirection();
    applyTranslations();
    showToast(t('toastLangChanged'));
  }

  function promptClearHistory() {
    if (state.history.length === 0) return;
    openModal({
      title: t('historyClearConfirmTitle'),
      htmlContent: `<p>${escapeHtml(t('historyClearConfirmBody'))}</p>`,
      confirmLabel: t('btnClearAll'),
      confirmDanger: true,
      onConfirm: () => {
        state.history = [];
        state.revealedIds.clear();
        state.removingIds.clear();
        saveHistory();
        renderHistory();
        showToast(t('toastHistoryCleared'));
      }
    });
  }

  function promptWipeAllData() {
    setStartMenuOpen(false);
    closeEmojiSheet();
    openModal({
      title: t('settingsWipeTitle'),
      htmlContent: `<p>${escapeHtml(t('settingsWipeBody'))}</p>`,
      confirmLabel: t('btnConfirm'),
      confirmDanger: true,
      onConfirm: () => {
        try {
          localStorage.removeItem(STORAGE_HISTORY);
          localStorage.removeItem(STORAGE_SETTINGS);
        } catch (_err) {
          // Ignore
        }
        state.history = [];
        state.revealedIds.clear();
        state.removingIds.clear();
        state.settings = Object.assign({}, DEFAULT_SETTINGS);
        state.lastEncoded = null;
        state.lastDecoded = null;
        $('encode-secret').value = '';
        $('decode-input').value = '';
        $('custom-carrier-input').value = '';
        updateSelectedCarrier('🔐');
        updateLiveCounters();
        renderDecodeResult(null, false);
        applyThemeAndDirection();
        applyTranslations();
        showToast(t('toastDataReset'));
      }
    });
  }

  function bindEvents() {
    initTaskbarSlider();
    initEmojiSheetDrag();

    $('btn-caption-theme').addEventListener('click', toggleThemeQuick);
    $('btn-caption-about').addEventListener('click', openAboutModal);

    $('btn-start-orb').addEventListener('click', (event) => {
      event.stopPropagation();
      closeAllDropdowns();
      closeEmojiSheet();
      const isOpen = $('aero-start-menu').classList.contains('open');
      setStartMenuOpen(!isOpen);
      bridge.hapticLight();
    });
    $('start-menu-backdrop').addEventListener('click', () => setStartMenuOpen(false));
    document.querySelectorAll('[data-start-nav]').forEach((btn) => {
      btn.addEventListener('click', () => switchTab(btn.getAttribute('data-start-nav')));
    });
    $('start-action-theme').addEventListener('click', () => {
      setStartMenuOpen(false);
      toggleThemeQuick();
    });
    $('start-action-lang').addEventListener('click', () => {
      setStartMenuOpen(false);
      toggleLanguageQuick();
    });
    $('start-action-about').addEventListener('click', openAboutModal);
    $('start-action-wipe').addEventListener('click', promptWipeAllData);

    $('btn-open-emoji-sheet').addEventListener('click', openEmojiSheet);
    $('btn-sheet-close').addEventListener('click', closeEmojiSheet);
    $('emoji-sheet-backdrop').addEventListener('click', closeEmojiSheet);

    $('btn-modal-x').addEventListener('click', closeModal);
    $('aero-modal-backdrop').addEventListener('click', (event) => {
      if (event.target === $('aero-modal-backdrop')) closeModal();
    });

    $('encode-secret').addEventListener('input', updateLiveCounters);
    $('custom-carrier-input').addEventListener('input', (event) => {
      if (event.target.value.trim()) {
        updateSelectedCarrier(event.target.value);
      }
    });
    $('quick-emoji-row').addEventListener('click', (event) => {
      const btn = event.target.closest('.quick-emoji-btn');
      if (!btn) return;
      $('custom-carrier-input').value = '';
      updateSelectedCarrier(btn.getAttribute('data-emoji'));
      bridge.hapticSelection();
    });
    $('emoji-search').addEventListener('input', (event) => {
      state.emojiSearch = event.target.value || '';
      renderEmojiGrid();
    });
    $('emoji-grid').addEventListener('click', (event) => {
      const cell = event.target.closest('.emoji-cell');
      if (!cell) return;
      $('custom-carrier-input').value = '';
      updateSelectedCarrier(cell.getAttribute('data-emoji'));
      bridge.hapticSelection();
      closeEmojiSheet();
    });

    $('btn-generate').addEventListener('click', handleGenerate);
    $('btn-encode-copy').addEventListener('click', async () => {
      if (!state.lastEncoded || !state.lastEncoded.encoded) return;
      const ok = await bridge.copyText(state.lastEncoded.encoded);
      if (ok) bridge.hapticLight();
      showToast(ok ? t('toastCopied') : t('toastCopyFail'));
    });
    $('btn-encode-share').addEventListener('click', async () => {
      if (!state.lastEncoded || !state.lastEncoded.encoded) return;
      const res = await bridge.shareText(state.lastEncoded.encoded, 'Emoji Cipher');
      if (res.method === 'copy_fallback') {
        showToast(res.ok ? t('toastShareFallback') : t('toastCopyFail'));
      } else if (res.ok) {
        showToast(t('toastShared'));
      } else {
        showToast(t('toastShareFail'));
      }
    });
    $('btn-encode-clear').addEventListener('click', () => {
      $('encode-secret').value = '';
      $('custom-carrier-input').value = '';
      state.lastEncoded = null;
      updateLiveCounters();
      renderEncodePreview();
    });

    $('btn-decode-inspect').addEventListener('click', handleInspect);
    $('btn-decode-paste').addEventListener('click', async () => {
      const text = await bridge.readClipboardText();
      if (typeof text === 'string' && text.length > 0) {
        $('decode-input').value = text;
        showToast(t('toastPasted'));
      } else {
        showToast(t('toastPasteEmpty'));
      }
    });
    $('btn-decode-clear').addEventListener('click', () => {
      $('decode-input').value = '';
      state.lastDecoded = null;
      renderDecodeResult(null, false);
    });
    $('btn-decode-copy').addEventListener('click', async () => {
      if (!state.lastDecoded || !state.lastDecoded.message) return;
      const ok = await bridge.copyText(state.lastDecoded.message);
      if (ok) bridge.hapticLight();
      showToast(ok ? t('toastCopiedPlain') : t('toastCopyFail'));
    });

    $('history-search').addEventListener('input', (event) => {
      state.historySearch = event.target.value || '';
      renderHistory();
    });
    $('btn-history-clear-all').addEventListener('click', promptClearHistory);
    $('history-list').addEventListener('click', async (event) => {
      const actionEl = event.target.closest('[data-action]');
      const card = event.target.closest('.history-item');
      if (!actionEl || !card) return;

      const id = card.getAttribute('data-id');
      const item = state.history.find((entry) => entry.id === id);
      if (!item) return;

      const action = actionEl.getAttribute('data-action');
      if (action === 'toggle-mask' && state.settings.maskHistory) {
        if (state.revealedIds.has(id)) {
          state.revealedIds.delete(id);
        } else {
          state.revealedIds.add(id);
        }
        renderHistory();
      } else if (action === 'copy-item') {
        const valueToCopy = item.type === 'encode' ? item.encodedValue : item.secret;
        const ok = await bridge.copyText(valueToCopy || '');
        if (ok) bridge.hapticLight();
        showToast(ok ? (item.type === 'encode' ? t('toastCopied') : t('toastCopiedPlain')) : t('toastCopyFail'));
      } else if (action === 'delete-item') {
        if (state.removingIds.has(id)) return;
        state.removingIds.add(id);
        bridge.hapticLight();
        const finalize = () => {
          state.history = state.history.filter((entry) => entry.id !== id);
          state.revealedIds.delete(id);
          state.removingIds.delete(id);
          saveHistory();
          renderHistory();
          showToast(t('toastDeleted'));
        };
        if (motionAllowed()) {
          card.classList.add('is-removing');
          setTimeout(finalize, 235);
        } else {
          finalize();
        }
      }
    });

    $('toggle-animations').addEventListener('click', () => {
      state.settings.animationsEnabled = !state.settings.animationsEnabled;
      saveSettings();
      applyThemeAndDirection();
      renderPrivacySwitches();
      bridge.hapticSelection();
    });
    $('toggle-save-history').addEventListener('click', () => {
      state.settings.saveHistory = !state.settings.saveHistory;
      saveSettings();
      renderPrivacySwitches();
    });
    $('toggle-mask-history').addEventListener('click', () => {
      state.settings.maskHistory = !state.settings.maskHistory;
      state.revealedIds.clear();
      saveSettings();
      renderPrivacySwitches();
      renderHistory();
    });
    $('btn-wipe-data').addEventListener('click', promptWipeAllData);

    document.addEventListener('click', () => {
      closeAllDropdowns();
    });

    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        closeAllDropdowns();
        setStartMenuOpen(false);
        closeEmojiSheet();
        closeModal();
      }
    });

    if (reducedMotionMQ && typeof reducedMotionMQ.addEventListener === 'function') {
      reducedMotionMQ.addEventListener('change', applyThemeAndDirection);
    }

    bridge.registerBackButton(() => {
      if (state.sheetOpen) {
        closeEmojiSheet();
        return true;
      }
      if ($('aero-start-menu').classList.contains('open')) {
        setStartMenuOpen(false);
        return true;
      }
      if ($('aero-modal-backdrop').classList.contains('open')) {
        closeModal();
        return true;
      }
      if (state.openDropdownId) {
        closeAllDropdowns();
        return true;
      }
      if (state.activeTab !== 'encode') {
        switchTab('encode');
        return true;
      }
      return false;
    });
  }

  function registerServiceWorker() {
    if (bridge.isNative()) return;
    if ('serviceWorker' in navigator) {
      window.addEventListener('load', () => {
        navigator.serviceWorker.register('./sw.js').catch(() => {
          // Offline assets stay available locally
        });
      });
    }
  }

  function init() {
    applyThemeAndDirection();
    applyTranslations();
    updateSelectedCarrier(state.selectedCarrier);
    updateLiveCounters();
    bindEvents();
    registerServiceWorker();
    requestAnimationFrame(() => positionSliderPill(state.activeTab, true));

    setTimeout(() => {
      const splash = $('aero-splash');
      if (splash) splash.classList.add('fade-out');
      bridge.hideSplash();
    }, 900);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
