/**
 * Holographic cards: any element with the `holo` class tilts towards the pointer and its foil follows it.
 * One listener for the whole page; only for real pointers and when motion is allowed.
 */
export function installHolo() {
  if (typeof window === 'undefined') return () => {};
  if (!window.matchMedia?.('(hover: hover) and (pointer: fine)').matches || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return () => {};
  let current: HTMLElement | null = null;
  const reset = (el: HTMLElement) => { for (const p of ['--rx', '--ry', '--px', '--py']) el.style.removeProperty(p); el.classList.remove('holo-live'); };
  const move = (e: PointerEvent) => {
    const el = (e.target as Element | null)?.closest?.('.holo') as HTMLElement | null;
    if (current && current !== el) { reset(current); current = null; }
    if (!el) return;
    const r = el.getBoundingClientRect();
    const x = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
    el.style.setProperty('--rx', ((x - 0.5) * 14).toFixed(2) + 'deg');
    el.style.setProperty('--ry', ((0.5 - y) * 11).toFixed(2) + 'deg');
    el.style.setProperty('--px', (x * 100).toFixed(1) + '%');
    el.style.setProperty('--py', (y * 100).toFixed(1) + '%');
    el.classList.add('holo-live'); current = el;
  };
  const leave = () => { if (current) { reset(current); current = null; } };
  document.addEventListener('pointermove', move, { passive: true });
  document.documentElement.addEventListener('pointerleave', leave);
  return () => { document.removeEventListener('pointermove', move); document.documentElement.removeEventListener('pointerleave', leave); if (current) reset(current); };
}
