(function (root) {
  'use strict';

  function getCapacitor() {
    return root.Capacitor || null;
  }

  function isNative() {
    const cap = getCapacitor();
    return Boolean(cap && typeof cap.isNativePlatform === 'function' && cap.isNativePlatform());
  }

  function getPlugin(name) {
    const cap = getCapacitor();
    if (!cap || !cap.Plugins) return null;
    return cap.Plugins[name] || null;
  }

  function fallbackExecCopy(text) {
    try {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.top = '-9999px';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.focus();
      textarea.select();
      textarea.setSelectionRange(0, text.length);
      const ok = document.execCommand('copy');
      document.body.removeChild(textarea);
      return ok;
    } catch (_err) {
      return false;
    }
  }

  async function copyText(text) {
    if (typeof text !== 'string' || text.length === 0) return false;

    if (isNative()) {
      const Clipboard = getPlugin('Clipboard');
      if (Clipboard && typeof Clipboard.write === 'function') {
        try {
          await Clipboard.write({ string: text });
          return true;
        } catch (_err) {
          // Fall through
        }
      }
    }

    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch (_err) {
        // Fall through
      }
    }

    return fallbackExecCopy(text);
  }

  async function readClipboardText() {
    if (isNative()) {
      const Clipboard = getPlugin('Clipboard');
      if (Clipboard && typeof Clipboard.read === 'function') {
        try {
          const result = await Clipboard.read();
          if (result && typeof result.value === 'string') {
            return result.value;
          }
        } catch (_err) {
          // Fall through
        }
      }
    }

    if (navigator.clipboard && typeof navigator.clipboard.readText === 'function') {
      try {
        return await navigator.clipboard.readText();
      } catch (_err) {
        return null;
      }
    }

    return null;
  }

  async function shareText(text, title) {
    if (typeof text !== 'string' || text.length === 0) {
      return { ok: false, method: 'none' };
    }

    if (isNative()) {
      const Share = getPlugin('Share');
      if (Share && typeof Share.share === 'function') {
        try {
          await Share.share({
            title: title || 'Emoji Cipher',
            text,
            dialogTitle: title || 'Emoji Cipher'
          });
          return { ok: true, method: 'capacitor' };
        } catch (_err) {
          return { ok: false, method: 'capacitor' };
        }
      }
    }

    if (navigator.share && typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: title || 'Emoji Cipher', text });
        return { ok: true, method: 'webshare' };
      } catch (_err) {
        return { ok: false, method: 'webshare' };
      }
    }

    const copied = await copyText(text);
    return { ok: copied, method: 'copy_fallback' };
  }

  async function hapticLight() {
    if (isNative()) {
      const Haptics = getPlugin('Haptics');
      if (Haptics && typeof Haptics.impact === 'function') {
        try {
          await Haptics.impact({ style: 'LIGHT' });
          return;
        } catch (_err) {
          // Ignore
        }
      }
    }
    if (navigator.vibrate) {
      try {
        navigator.vibrate(8);
      } catch (_err) {
        // Ignore
      }
    }
  }

  async function hapticSelection() {
    if (isNative()) {
      const Haptics = getPlugin('Haptics');
      if (Haptics && typeof Haptics.selectionChanged === 'function') {
        try {
          await Haptics.selectionChanged();
          return;
        } catch (_err) {
          // Ignore
        }
      }
      if (Haptics && typeof Haptics.impact === 'function') {
        try {
          await Haptics.impact({ style: 'LIGHT' });
          return;
        } catch (_err) {
          // Ignore
        }
      }
    }
    if (navigator.vibrate) {
      try {
        navigator.vibrate(6);
      } catch (_err) {
        // Ignore
      }
    }
  }

  async function hapticSuccess() {
    if (isNative()) {
      const Haptics = getPlugin('Haptics');
      if (Haptics && typeof Haptics.notification === 'function') {
        try {
          await Haptics.notification({ type: 'SUCCESS' });
          return;
        } catch (_err) {
          // Ignore
        }
      }
    }
    if (navigator.vibrate) {
      try {
        navigator.vibrate(12);
      } catch (_err) {
        // Ignore
      }
    }
  }

  async function syncStatusBar(theme, tintHex) {
    if (!isNative()) return;
    const StatusBar = getPlugin('StatusBar');
    if (!StatusBar) return;
    try {
      if (typeof StatusBar.setStyle === 'function') {
        await StatusBar.setStyle({ style: 'DARK' });
      }
      if (typeof StatusBar.setBackgroundColor === 'function') {
        await StatusBar.setBackgroundColor({
          color: theme === 'dark' ? '#071426' : (tintHex || '#0e4d92')
        });
      }
    } catch (_err) {
      // Ignore
    }
  }

  async function hideSplash() {
    if (!isNative()) return;
    const SplashScreen = getPlugin('SplashScreen');
    if (SplashScreen && typeof SplashScreen.hide === 'function') {
      try {
        await SplashScreen.hide({ fadeOutDuration: 300 });
      } catch (_err) {
        // Ignore
      }
    }
  }

  function registerBackButton(handler) {
    if (!isNative()) return;
    const App = getPlugin('App');
    if (App && typeof App.addListener === 'function') {
      App.addListener('backButton', () => {
        const consumed = handler();
        if (!consumed && typeof App.exitApp === 'function') {
          App.exitApp();
        }
      });
    }
  }

  root.EmojiCipherBridge = {
    isNative,
    copyText,
    readClipboardText,
    shareText,
    hapticLight,
    hapticSelection,
    hapticSuccess,
    syncStatusBar,
    hideSplash,
    registerBackButton
  };
})(window);
