const defaults = { theme: 'system', base: 'tinted', size: 'normal', accent: 'indigo', font: 'a' };
const choices = { theme: ['system', 'dark', 'light'], base: ['tinted', 'neutral'], size: ['small', 'normal', 'large'], accent: ['indigo','orange','emerald','volt','crimson','gold','graphite'], font: ['a','b','c'] };
type Preference = keyof typeof defaults;
const prefs = { ...defaults };
const storageKey = 'rgl-reading';
try {
  const saved = JSON.parse(localStorage.getItem(storageKey) ?? '{}');
  for (const key of Object.keys(defaults) as Preference[]) if (choices[key].includes(saved?.[key])) prefs[key] = saved[key];
} catch { /* A blocked or stale preference does not affect navigation. */ }

const themeMedia = matchMedia('(prefers-color-scheme: light)');
function activeTheme() { return prefs.theme === 'system' ? (themeMedia.matches ? 'light' : 'dark') : prefs.theme; }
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
  prose.style.setProperty('--reading-width', width + 'px');
}
function renderSettings() {
  const root = document.documentElement;
  root.dataset.theme = activeTheme();
  root.dataset.base = prefs.base;
  root.dataset.size = prefs.size;
  root.dataset.accent = prefs.accent;
  root.dataset.font = prefs.font;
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

let timer: number | undefined;
let closeTimer: number | undefined;
let owner: HTMLAnchorElement | null = null;
let originalDescription: string | null = null;
let bubble: HTMLElement | null = null;
function dismiss() {
  window.clearTimeout(timer);
  window.clearTimeout(closeTimer);
  if (originalDescription) owner?.setAttribute('aria-describedby', originalDescription);
  else owner?.removeAttribute('aria-describedby');
  bubble?.remove();
  owner = null;
  originalDescription = null;
  bubble = null;
}
function preview(link: HTMLAnchorElement) {
  dismiss();
  owner = link;
  originalDescription = link.getAttribute('aria-describedby');
  timer = window.setTimeout(() => {
    bubble = document.createElement('div');
    bubble.className = 'reference-preview';
    bubble.id = 'reference-preview';
    bubble.setAttribute('role', 'tooltip');
    bubble.textContent = link.dataset.preview ?? '';
    document.body.append(bubble);
    const rect = link.getBoundingClientRect();
    bubble.style.left = Math.max(8, Math.min(rect.left, innerWidth - bubble.offsetWidth - 8)) + 'px';
    bubble.style.top = (rect.bottom + bubble.offsetHeight + 8 < innerHeight ? rect.bottom + 4 : Math.max(4, rect.top - bubble.offsetHeight - 4)) + 'px';
    link.setAttribute('aria-describedby', [originalDescription, bubble.id].filter(Boolean).join(' '));
    bubble.addEventListener('pointerenter', () => window.clearTimeout(closeTimer));
    bubble.addEventListener('pointerleave', () => { if (document.activeElement !== link) dismiss(); });
  }, 300);
}
document.querySelectorAll<HTMLAnchorElement>('a[data-preview]').forEach(link => {
  link.addEventListener('pointerenter', () => preview(link));
  link.addEventListener('focus', () => preview(link));
  link.addEventListener('blur', dismiss);
  link.addEventListener('pointerleave', e => {
    if (e.relatedTarget === bubble || document.activeElement === link) return;
    if (!bubble) dismiss();
    else closeTimer = window.setTimeout(dismiss, 180);
  });
});
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  dismiss();
  for (const open of document.querySelectorAll<HTMLDetailsElement>('.topbar details[open]')) {
    open.open = false;
    open.querySelector('summary')?.focus();
  }
});
document.querySelectorAll<HTMLButtonElement>('[data-copy]').forEach(button => {
  button.hidden = false;
  button.addEventListener('click', async () => {
    const source = document.getElementById(button.dataset.copy ?? '');
    const status = button.nextElementSibling;
    if (!source || !status) return;
    try { await navigator.clipboard.writeText(source.textContent ?? ''); status.textContent = 'Copied'; }
    catch { status.textContent = 'Select the source to copy it.'; }
  });
});
