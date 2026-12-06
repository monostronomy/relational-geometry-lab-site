import './references';
type Preference = 'theme' | 'base' | 'size' | 'accent' | 'font';
type Values = Record<Preference, string>;
declare global {
  interface Window {
    rglReader: { defaults: Values; choices: Record<Preference, string[]>; prefs: Values; storageKey: string;
      themeMedia: MediaQueryList; activeTheme(): string; apply(): void };
  }
}
if (window.rglReader) enableReader(window.rglReader);

function enableReader(settings: Window['rglReader']) {
  const { defaults, choices, prefs, storageKey, themeMedia, activeTheme, apply } = settings;
  function sizeReadingColumn() {
    const prose = document.querySelector<HTMLElement>('main.prose');
    if (!prose) return;
    const sample = Array.from(prose.querySelectorAll('p'))
      .filter(p => !p.closest('aside, figure, table') && !p.querySelector('code, math, svg'))
      .map(p => p.textContent?.trim() ?? '').filter(t => t.length > 70).join(' ').slice(0, 4096);
    const context = document.createElement('canvas').getContext('2d');
    if (!sample || !context) return;
    const style = getComputedStyle(prose);
    context.font = [style.fontWeight, style.fontSize, style.fontFamily].join(' ');
    // The same system-ui stack has substantially different character widths
    // on different systems. Allow room for whole-word wraps within 64ch.
    const width = context.measureText(sample).width / Array.from(sample).length * 74;
    prose.closest<HTMLElement>('.reading-grid')?.style.setProperty('--reading-width', width + 'px');
  }
  function renderSettings() {
    apply();
    sizeReadingColumn();
    document.querySelectorAll<HTMLSelectElement>('[data-pref]').forEach(select => {
      select.value = prefs[select.dataset.pref as Preference];
    });
    document.querySelector('[data-toggle-theme]')?.setAttribute('aria-label', 'Switch to ' + (activeTheme() === 'light' ? 'dark' : 'light') + ' theme');
  }
  function save() {
    renderSettings();
    try { localStorage.setItem(storageKey, JSON.stringify(prefs)); } catch { /* In-tab settings still work. */ }
  }
  renderSettings();
  void document.fonts.ready.then(sizeReadingColumn);
  themeMedia.addEventListener('change', renderSettings);
  document.querySelector<HTMLElement>('[data-js-controls]')?.removeAttribute('hidden');
  document.querySelectorAll<HTMLSelectElement>('[data-pref]').forEach(select => {
    select.addEventListener('change', () => {
      const key = select.dataset.pref as Preference;
      if (choices[key].includes(select.value)) { prefs[key] = select.value; save(); }
    });
  });
  document.querySelector('[data-toggle-theme]')?.addEventListener('click', () => { prefs.theme = activeTheme() === 'light' ? 'dark' : 'light'; save(); });
  document.querySelector('[data-reset-settings]')?.addEventListener('click', () => { Object.assign(prefs, defaults); save(); });
  document.querySelectorAll<HTMLAnchorElement>('.mobile-nav a').forEach(link => {
    link.addEventListener('click', () => { link.closest('details')?.removeAttribute('open'); });
  });

  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return;
    const menu = document.activeElement?.closest<HTMLDetailsElement>('.topbar details[open]');
    if (menu) { menu.open = false; menu.querySelector('summary')?.focus(); }
  });
}

const anchors = [...document.querySelectorAll<HTMLAnchorElement>('.toc a, .mobile-nav nav a')];
const sections = [...document.querySelectorAll<HTMLElement>('.reader-section[id]')];
function highlightSection() {
  if (!sections.length) return;
  const current = sections.filter(section => section.getBoundingClientRect().top <= 90).at(-1) ?? sections[0]!;
  for (const anchor of anchors) {
    if (anchor.hash === '#' + current.id) anchor.setAttribute('aria-current', 'location');
    else anchor.removeAttribute('aria-current');
  }
}
if (sections.length) {
  highlightSection();
  const observer = new IntersectionObserver(highlightSection,{rootMargin:'-8% 0px -72% 0px'});
  for (const section of sections) observer.observe(section);
  window.addEventListener('hashchange',highlightSection);
}
