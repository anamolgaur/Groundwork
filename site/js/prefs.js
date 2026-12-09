/* =====================================================================
 * prefs.js — appearance settings (theme, accent, editor colours and size).
 * ---------------------------------------------------------------------
 * Loaded in <head>, before the stylesheet is applied to the page, so the
 * chosen theme is in place on the very first paint (no flash of black
 * before a light theme).
 *
 * Settings are kept apart from course progress, in their own
 * localStorage entry "groundwork.prefs", so "Reset all progress" doesn't
 * also reset how the site looks.
 *
 * How it reaches the page: each setting becomes an attribute on <html>
 * (data-theme, data-accent, data-edtheme) or a CSS variable (--ed-size,
 * --ed-lh, --ed-tab). styles.css does the rest; see "Themes" at its end.
 * ===================================================================== */
(function () {
  window.GW = window.GW || {};
  const KEY = 'groundwork.prefs';

  // Every allowed value. Anything else read from storage is ignored, so a
  // hand-edited entry can't put arbitrary text into attributes or styles.
  const CHOICES = {
    theme: ['black', 'dim', 'light'],
    accent: ['cream', 'sky', 'mint', 'lilac', 'rose', 'amber', 'track'],
    edtheme: ['auto', 'vivid', 'ember', 'ocean', 'mono', 'daylight'],
    tab: [2, 4, 8]
  };
  const DEFAULTS = { theme: 'black', accent: 'cream', edtheme: 'auto', size: 13.5, tab: 4 };
  const SIZE_MIN = 11, SIZE_MAX = 22;

  function clean(raw) {
    const p = Object.assign({}, DEFAULTS);
    if (!raw || typeof raw !== 'object') return p;
    for (const k of ['theme', 'accent', 'edtheme', 'tab']) if (CHOICES[k].includes(raw[k])) p[k] = raw[k];
    if (typeof raw.size === 'number' && raw.size >= SIZE_MIN && raw.size <= SIZE_MAX) p.size = Math.round(raw.size * 2) / 2;
    return p;
  }

  let prefs = DEFAULTS;
  try { prefs = clean(JSON.parse(localStorage.getItem(KEY) || 'null')); } catch (e) { /* storage blocked: defaults */ }

  function apply() {
    const html = document.documentElement;
    html.dataset.theme = prefs.theme;
    html.dataset.accent = prefs.accent;
    html.dataset.edtheme = prefs.edtheme;
    html.style.setProperty('--ed-size', prefs.size + 'px');
    // Line height grows with the font: 1.48 x size, whole pixels so lines never drift
    // between the textarea, the coloured copy under it and the line numbers.
    html.style.setProperty('--ed-lh', Math.round(prefs.size * 1.48) + 'px');
    html.style.setProperty('--ed-tab', String(prefs.tab));
    // The browser's own controls (scrollbars, form fields) follow the theme too.
    const meta = document.querySelector('meta[name=theme-color]');
    if (meta) meta.content = prefs.theme === 'light' ? '#ffffff' : prefs.theme === 'dim' ? '#131418' : '#000000';
  }

  GW.prefs = {
    CHOICES, DEFAULTS, SIZE_MIN, SIZE_MAX,
    get: () => Object.assign({}, prefs),
    set(key, value) {
      prefs = clean(Object.assign({}, prefs, { [key]: value }));
      try { localStorage.setItem(KEY, JSON.stringify(prefs)); } catch (e) { /* kept for this tab only */ }
      apply();
      document.dispatchEvent(new CustomEvent('gw-prefs'));   // the editor re-measures its line height
    },
    reset() {
      prefs = Object.assign({}, DEFAULTS);
      try { localStorage.removeItem(KEY); } catch (e) { }
      apply();
      document.dispatchEvent(new CustomEvent('gw-prefs'));
    }
  };
  apply();
})();
