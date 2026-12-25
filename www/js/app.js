(function () {
  'use strict';

  const STORAGE_SETTINGS = 'emoji_cipher_settings_v2';
  const STORAGE_HISTORY = 'emoji_cipher_history_v2';
  const MAX_HISTORY_ITEMS = 200;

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
    toastTimer: null,
    modalConfirmHandler: null,
    openDropdownId: null
  };

  const utf8Meter = new TextEncoder();

  function $(id) {
    return document.getElementById(id);
  }

  function t(key) {
    return i18n.t(state.settings.lang, key);
  }

  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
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
      // Ignore storage errors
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
      // Ignore storage errors
    }
  }

  function formatTime(iso) {
    try {
      const date = new Date(iso);
      const locale = state.settings.lang === 'ar' ? 'ar' : 'en-US';
      return date.toLocaleString(locale, {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      });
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
    }, 2800);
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

    const tintObj = TINTS.find((item) => item.id === state.settings.tint) || TINTS[0];
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', state.settings.theme === 'dark' ? '#071426' : tintObj.statusHex);
    }
    bridge.syncStatusBar(state.settings.theme, tintObj.statusHex);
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
    renderEmojiGrid();
    renderHistory();
    renderEncodePreview();
    if (state.lastDecoded) {
      renderDecodeResult(state.lastDecoded);
    }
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
    const saveBtn = $('toggle-save-history');
    const maskBtn = $('toggle-mask-history');
    if (saveBtn) saveBtn.setAttribute('aria-checked', String(state.settings.saveHistory));
    if (maskBtn) maskBtn.setAttribute('aria-checked', String(state.settings.maskHistory));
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
    renderEmojiGrid();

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

  function renderDecodeResult(result) {
    const area = $('decode-result-area');
    const copyRow = $('decode-copy-row');
    if (!area || !copyRow) return;

    if (!result) {
      area.innerHTML = `<div class="empty-state"><div class="empty-icon">🔍</div><div>${escapeHtml(t('decodeResultPlaceholder'))}</div></div>`;
      copyRow.classList.add('hidden');
      return;
    }

    if (result.ok) {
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
        <div class="decoded-output-box selectable" dir="auto">${escapeHtml(result.message)}</div>
        ${multiNote}
      `;
      copyRow.classList.remove('hidden');
      return;
    }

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
    renderDecodeResult(result);

    if (result.ok) {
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

  function switchTab(tabId) {
    if (!['encode', 'decode', 'history', 'settings'].includes(tabId)) return;
    state.activeTab = tabId;
    closeAllDropdowns();
    setStartMenuOpen(false);

    document.querySelectorAll('.view-panel').forEach((panel) => {
      panel.classList.toggle('active', panel.id === `view-${tabId}`);
    });
    document.querySelectorAll('.task-btn').forEach((btn) => {
      const isCurrent = btn.getAttribute('data-tab') === tabId;
      btn.classList.toggle('active', isCurrent);
      btn.setAttribute('aria-selected', String(isCurrent));
    });

    const client = $('window-client');
    if (client) client.scrollTop = 0;
    updateTitleBarView();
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
    openModal({
      title: t('aboutTitle'),
      htmlContent: `
        <div style="text-align:center;">
          <img src="./icons/icon.svg" alt="Emoji Cipher" width="56" height="56" style="margin-bottom:4px;">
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
        saveHistory();
        renderHistory();
        showToast(t('toastHistoryCleared'));
      }
    });
  }

  function promptWipeAllData() {
    setStartMenuOpen(false);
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
        state.settings = Object.assign({}, DEFAULT_SETTINGS);
        state.lastEncoded = null;
        state.lastDecoded = null;
        $('encode-secret').value = '';
        $('decode-input').value = '';
        $('custom-carrier-input').value = '';
        updateSelectedCarrier('🔐');
        updateLiveCounters();
        renderDecodeResult(null);
        applyThemeAndDirection();
        applyTranslations();
        showToast(t('toastDataReset'));
      }
    });
  }

  function bindEvents() {
    document.querySelectorAll('.task-btn').forEach((btn) => {
      btn.addEventListener('click', () => switchTab(btn.getAttribute('data-tab')));
    });

    $('btn-caption-theme').addEventListener('click', toggleThemeQuick);
    $('btn-caption-about').addEventListener('click', openAboutModal);

    $('btn-start-orb').addEventListener('click', (event) => {
      event.stopPropagation();
      closeAllDropdowns();
      const isOpen = $('aero-start-menu').classList.contains('open');
      setStartMenuOpen(!isOpen);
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
    $('emoji-search').addEventListener('input', (event) => {
      state.emojiSearch = event.target.value || '';
      renderEmojiGrid();
    });
    $('emoji-grid').addEventListener('click', (event) => {
      const cell = event.target.closest('.emoji-cell');
      if (!cell) return;
      $('custom-carrier-input').value = '';
      updateSelectedCarrier(cell.getAttribute('data-emoji'));
    });

    $('btn-generate').addEventListener('click', handleGenerate);
    $('btn-encode-copy').addEventListener('click', async () => {
      if (!state.lastEncoded || !state.lastEncoded.encoded) return;
      const ok = await bridge.copyText(state.lastEncoded.encoded);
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
      renderDecodeResult(null);
    });
    $('btn-decode-copy').addEventListener('click', async () => {
      if (!state.lastDecoded || !state.lastDecoded.message) return;
      const ok = await bridge.copyText(state.lastDecoded.message);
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
        showToast(ok ? (item.type === 'encode' ? t('toastCopied') : t('toastCopiedPlain')) : t('toastCopyFail'));
      } else if (action === 'delete-item') {
        state.history = state.history.filter((entry) => entry.id !== id);
        state.revealedIds.delete(id);
        saveHistory();
        renderHistory();
        showToast(t('toastDeleted'));
      }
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
        closeModal();
      }
    });

    bridge.registerBackButton(() => {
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
          // Offline fallback still works inside WebView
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

    setTimeout(() => {
      const splash = $('aero-splash');
      if (splash) splash.classList.add('fade-out');
      bridge.hideSplash();
    }, 950);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
