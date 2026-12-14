(function () {
  'use strict';

  var STORAGE_KEY = 'poe2_theme';
  var THEMES = { light: 'light', dark: 'dark' };
  var DEFAULT_THEME = 'dark';

  function normalizeTheme(value) {
    if (typeof value !== 'string') return null;
    var v = value.trim().toLowerCase();
    return THEMES[v] ? v : null;
  }

  function readUrlTheme() {
    try {
      var params = new URLSearchParams(window.location.search);
      return normalizeTheme(params.get('theme'));
    } catch (e) {
      return null;
    }
  }

  function readStoredTheme() {
    try {
      return normalizeTheme(window.localStorage.getItem(STORAGE_KEY));
    } catch (e) {
      return null;
    }
  }

  function writeStoredTheme(theme) {
    try {
      window.localStorage.setItem(STORAGE_KEY, theme);
    } catch (e) {
      /* storage unavailable — ignore */
    }
  }

  function applyTheme(theme) {
    var root = document.documentElement;
    if (!root) return;
    var other = theme === 'light' ? 'dark' : 'light';
    root.classList.remove(other);
    root.classList.add(theme);
    root.setAttribute('data-theme', theme);
  }

  var currentTheme = readUrlTheme() || readStoredTheme() || DEFAULT_THEME;

  // Apply immediately to avoid flash of wrong theme.
  applyTheme(currentTheme);

  function getTheme() {
    return currentTheme;
  }

  function setTheme(theme) {
    var next = normalizeTheme(theme);
    if (!next) return currentTheme;
    currentTheme = next;
    applyTheme(currentTheme);
    writeStoredTheme(currentTheme);
    updateButton();
    window.dispatchEvent(new CustomEvent('poe2:theme-change', { detail: { theme: currentTheme } }));
    return currentTheme;
  }

  function toggleTheme() {
    return setTheme(currentTheme === 'dark' ? 'light' : 'dark');
  }

  function updateButton() {
    var btn = document.getElementById('theme-toggle-btn');
    if (!btn) return;
    btn.textContent = currentTheme === 'dark' ? '☀️ Light' : '🌙 Dark';
    btn.setAttribute(
      'aria-label',
      currentTheme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'
    );
  }

  function bindButton() {
    var btn = document.getElementById('theme-toggle-btn');
    if (!btn) return;
    updateButton();
    btn.addEventListener('click', function (event) {
      event.preventDefault();
      toggleTheme();
    });
  }

  window.PoE2Theme = {
    getTheme: getTheme,
    setTheme: setTheme,
    toggleTheme: toggleTheme
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bindButton);
  } else {
    bindButton();
  }
})();