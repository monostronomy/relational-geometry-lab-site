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
function placePreview() {
  if (!bubble || !owner) return;
  const rect = owner.getBoundingClientRect();
  if (rect.bottom < 0 || rect.top > innerHeight) { dismiss(); return; }
  bubble.style.left = Math.max(8, Math.min(rect.left, innerWidth - bubble.offsetWidth - 8)) + 'px';
  bubble.style.top = (rect.bottom + bubble.offsetHeight + 8 < innerHeight ? rect.bottom + 4 : Math.max(4, rect.top - bubble.offsetHeight - 4)) + 'px';
}
window.addEventListener('scroll',placePreview,{capture:true,passive:true});
window.addEventListener('resize',placePreview);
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
    placePreview();
    if (!bubble) return;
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

});
document.querySelectorAll<HTMLButtonElement>('[data-copy]').forEach(button => {
  button.hidden = false;
  button.addEventListener('click', async () => {
    const source = document.getElementById(button.dataset.copy ?? '');
    const status = button.nextElementSibling;
    if (!source || !status) return;
    try { await navigator.clipboard.writeText(source.textContent ?? ''); status.textContent = 'Copied'; }
    catch { source.hidden = false; status.textContent = 'Select the source to copy it.'; }
  });
});
