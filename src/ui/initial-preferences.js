// Apply saved reading preferences before the body and its webfonts paint.
(() => {
  const defaults = { theme: 'system', base: 'tinted', size: 'normal', accent: 'indigo', font: 'a' };
  const choices = { theme: ['system', 'dark', 'light'], base: ['tinted', 'neutral'], size: ['small', 'normal', 'large'], accent: ['indigo','orange','emerald','volt','crimson','gold','graphite'], font: ['a','b','c'] };
  const prefs = { ...defaults };
  const storageKey = 'rgl-reading';
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) ?? '{}');
    for (const key of Object.keys(defaults)) if (choices[key].includes(saved?.[key])) prefs[key] = saved[key];
  } catch { /* The system scheme and defaults also work with blocked storage. */ }
  const themeMedia = matchMedia('(prefers-color-scheme: light)');
  const activeTheme = () => prefs.theme === 'system' ? (themeMedia.matches ? 'light' : 'dark') : prefs.theme;
  const apply = () => Object.assign(document.documentElement.dataset, {
    theme: activeTheme(), base: prefs.base, size: prefs.size, accent: prefs.accent, font: prefs.font,
  });
  apply();
  window.rglReader = { defaults, choices, prefs, storageKey, themeMedia, activeTheme, apply };
})();
