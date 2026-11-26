/** A short burst of confetti on its own canvas. Does nothing when the system asks for less motion. */
export function confetti({ x = 0.5, y = 0.4, count = 140, colors = ['#ff304a', '#f0eeeb', '#e9b949', '#3399e8', '#c4861e'] } = {}) {
  if (typeof window === 'undefined' || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  const canvas = document.createElement('canvas');
  canvas.className = 'nx-confetti'; canvas.setAttribute('aria-hidden', 'true');
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = window.innerWidth, h = window.innerHeight;
  canvas.width = w * dpr; canvas.height = h * dpr;
  document.body.appendChild(canvas);
  const ctx = canvas.getContext('2d');
  if (!ctx) { canvas.remove(); return; }
  ctx.scale(dpr, dpr);
  const parts = Array.from({ length: count }, (_, i) => {
    const angle = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.1, speed = 6 + Math.random() * 9;
    return { x: x * w, y: y * h, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 0.4,
      size: 5 + Math.random() * 6, color: colors[i % colors.length], ribbon: Math.random() < 0.35 };
  });
  const start = performance.now();
  const frame = (t: number) => {
    const age = t - start;
    ctx.clearRect(0, 0, w, h);
    for (const p of parts) {
      p.vy += 0.28; p.vx *= 0.985; p.vy *= 0.985; p.x += p.vx; p.y += p.vy; p.rot += p.vr;
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot);
      ctx.globalAlpha = Math.max(0, 1 - age / 2600);
      ctx.fillStyle = p.color;
      if (p.ribbon) ctx.fillRect(-p.size / 2, -1.5, p.size * 1.6, 3); else ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.6);
      ctx.restore();
    }
    if (age < 2600) requestAnimationFrame(frame); else canvas.remove();
  };
  requestAnimationFrame(frame);
}
