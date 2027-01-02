// Фон с точками и линиями, как в Android (MeshBackgroundView). Медленный, 30 кадров, на паузе в скрытой вкладке.
export function startMesh(c) {
  const g = c.getContext('2d'), calm = matchMedia('(prefers-reduced-motion: reduce)')
  let w, h, dots = [], last = 0
  const size = () => {
    const q = Math.min(devicePixelRatio || 1, 2); w = innerWidth; h = innerHeight; c.width = w * q; c.height = h * q; g.setTransform(q, 0, 0, q, 0, 0)
    const n = Math.min(Math.round(w * h / 22000), 60); while (dots.length < n) dots.push({ x: Math.random(), y: Math.random(), a: (Math.random() - 0.5) * 0.006, b: (Math.random() - 0.5) * 0.006 }); dots.length = n; draw(0)
  }
  const draw = dt => {
    g.clearRect(0, 0, w, h)
    for (const d of dots) { d.x = (d.x + d.a * dt + 1) % 1; d.y = (d.y + d.b * dt + 1) % 1 }
    g.lineWidth = 1
    for (let i = 0; i < dots.length; i++) for (let j = i + 1; j < dots.length; j++) { const l = Math.hypot((dots[i].x - dots[j].x) * w, (dots[i].y - dots[j].y) * h); if (l < 130) { g.strokeStyle = `rgba(91,156,255,${0.35 * (1 - l / 130)})`; g.beginPath(); g.moveTo(dots[i].x * w, dots[i].y * h); g.lineTo(dots[j].x * w, dots[j].y * h); g.stroke() } }
    g.fillStyle = '#3B82F6'; for (const d of dots) { g.beginPath(); g.arc(d.x * w, d.y * h, 1.6, 0, 7); g.fill() }
  }
  const tick = t => { if (t - last > 32 && c.clientWidth) { draw(Math.min((t - last) / 1000, 0.1)); last = t } requestAnimationFrame(tick) }
  addEventListener('resize', size); size()
  if (!calm.matches) requestAnimationFrame(tick)
}
