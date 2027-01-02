// «Твой год»: слайды и картинка для сторис (YearRecap.kt, YearRecapActivity.kt, YearRecapImage.kt).
import * as C from './core.js'
import { icon } from './icons.js'
import { $, T, TAB, act, cap, deliver, esc, head, lang, main, monthName, openSheet, page, refresh, t, thisYear, toast, view } from './ui.js'

TAB.recap = 'reports'
const COLOR = { cyan: '#38BDF8', blue: '#3B82F6', purple: '#8B7CF6', green: '#34D399', amber: '#FBBF24', pink: '#F472B6' }
export function recapOf(entries, invoices, year) {
  const r = C.yearRange(year), all = C.between(entries, r.from, r.to), sales = all.filter(e => e.isIncome), monthly = Array(12).fill(0), week = Array(7).fill(0), days = new Set()
  for (const e of sales) { const d = new Date(e.dateMillis); monthly[d.getMonth()] += e.amount; week[d.getDay()] += e.amount; days.add(C.startOfDay(e.dateMillis)) }
  const best = a => a.reduce((m, v, i) => (v > a[m] ? i : m), 0), quarters = [0, 1, 2, 3].map(q => C.round2(monthly[q * 3] + monthly[q * 3 + 1] + monthly[q * 3 + 2])).filter(v => v > 0)
  const clients = C.clients(entries, invoices).map(c => { const s = c.sales.filter(x => x.date >= r.from && x.date < r.to); return { name: c.name, count: s.length, total: C.round2(s.reduce((a, x) => a + x.amount, 0)) } }).filter(c => c.count).sort((a, b) => b.total - a.total)
  const income = C.round2(sales.reduce((a, e) => a + e.amount, 0)), big = sales.reduce((m, e) => (!m || e.amount > m.amount ? e : m), null)
  return { year, income, count: sales.length, days: days.size, average: sales.length ? income / sales.length : 0, monthly, bestMonth: best(monthly), bestDay: best(week), big, top: clients[0] ?? null, clients: clients.length, quarters: quarters.length, within: quarters.filter(v => v <= C.quarterLimit(year)).length }
}
const yearsOf = () => [...new Set(T().entries.filter(e => e.isIncome).map(e => new Date(e.dateMillis).getFullYear()))].sort()
const sum = v => C.round2(v).toLocaleString('pl-PL', { useGrouping: 'always', maximumFractionDigits: v >= 1000 ? 0 : 2 }).replace(/\s/g, ' ')
const month = i => cap(monthName(+new Date(2026, i, 1), { month: 'long' })), weekday = i => cap(new Date(2026, 1, 1 + i).toLocaleDateString(lang, { weekday: 'long' })) // 1 февраля 2026 — воскресенье
let year = 0, index = 0
const slidesOf = d => {
  const s = [{ k: t('recap_intro_kicker'), big: t('recap_intro_big', d.year), sub: t('recap_intro_sub'), c: 'cyan', i: 'sparkle', grad: true }]
  if (!d.count) return [...s, { k: t('recap_empty_kicker'), big: t('recap_empty_big'), sub: t('recap_empty_sub'), c: 'blue', i: 'list' }]
  s.push({ k: t('recap_income_kicker'), big: sum(d.income) + ' zł', count: d.income, c: 'green', i: 'trend', chips: [[d.count, t('recap_image_sales')], [sum(d.average) + ' zł', t('recap_image_average')], [d.days, t('recap_image_days')]] })
  s.push({ k: t('recap_month_kicker'), big: month(d.bestMonth), sub: t('recap_month_sub', sum(d.monthly[d.bestMonth])), c: 'blue', i: 'calendar', bars: true })
  s.push({ k: t('recap_big_sale_kicker'), big: sum(d.big.amount) + ' zł', count: d.big.amount, sub: t('recap_big_sale_sub', d.big.comment || d.big.clientName || t('recap_big_sale_untitled'), new Date(d.big.dateMillis).toLocaleDateString(lang, { day: 'numeric', month: 'long' })), c: 'amber', i: 'star' })
  s.push({ k: t('recap_weekday_kicker'), big: weekday(d.bestDay), sub: t('recap_weekday_sub', d.days), c: 'purple', i: 'chart' })
  if (d.top) s.push({ k: t('recap_client_kicker'), big: d.top.name, sub: t('recap_client_sub', sum(d.top.total), d.top.count, d.clients), c: 'pink', i: 'person' })
  if (d.quarters) { const ok = d.within === d.quarters; s.push({ k: t('recap_limit_kicker'), big: `${d.within} / ${d.quarters}`, sub: t(ok ? 'recap_limit_all' : 'recap_limit_some'), c: ok ? 'green' : 'amber', i: 'shield' }) }
  return [...s, { share: true, k: t('recap_share_kicker'), big: t('recap_share_big', d.year), sub: t('recap_share_sub'), c: 'cyan', i: 'sparkle' }]
}
const current = () => {
  const years = yearsOf(), now = new Date()
  if (!years.includes(year)) { const def = now.getFullYear() - (now.getMonth() === 0 ? 1 : 0); year = years.includes(def) ? def : years.at(-1) ?? def }
  return { d: recapOf(T().entries, T().invoices, year), before: years.filter(y => y < year).at(-1), after: years.find(y => y > year) }
}
view.recap = () => {
  const { d, before, after } = current(), slides = slidesOf(d); index = Math.min(index, slides.length - 1)
  const s = slides[index], max = Math.max(...d.monthly, 1), arrow = (y, label, turn) => `<button class="round" data-do="recapYear" data-y="${y ?? ''}" aria-label="${t(label)}" ${y ? '' : 'disabled style="opacity:.25"'}><span${turn ? ' style="transform:rotate(180deg)"' : ''}>${icon('back')}</span></button>`
  return `${head('FinArs · ' + year, 'reports', years2(before, after, arrow))}
  <div class="recap-steps" aria-hidden="true">${slides.map((_, i) => `<i class="${i <= index ? 'on' : ''}"></i>`).join('')}</div>
  <section class="card recap" data-do="recapNext" style="--c:${COLOR[s.c]}"><div class="recap-in"><span class="badge recap-icon">${icon(s.i)}</span><p class="recap-kicker">${esc(s.k)}</p><p class="recap-big ${s.grad ? 'grad' : ''} ${s.count ? 'tint' : ''}" ${s.count ? `data-count="${s.count}"` : ''} style="font-size:${s.big.length > 18 ? 28 : s.big.length > 12 ? 34 : 42}px">${esc(s.big)}</p>
    ${s.bars ? `<div class="bars">${d.monthly.map((v, i) => `<div><i style="height:${Math.max(v / max * 100, 4)}%;--c:${i === d.bestMonth ? COLOR.cyan : '#2A3868'}"></i></div>`).join('')}</div><div class="axis">${d.monthly.map((_, i) => `<span>${esc(month(i)[0])}</span>`).join('')}</div>` : ''}
    ${s.sub ? `<p class="recap-sub">${esc(s.sub)}</p>` : ''}${s.chips ? `<div class="three recap-chips">${s.chips.map(([v, l]) => `<div><b>${v}</b><span class="dim small">${l}</span></div>`).join('')}</div>` : ''}</div></section>
  ${s.share ? `<button class="btn main" data-do="recapImage">${t('recap_share')}</button>` : `<div class="two"><button class="btn" data-do="recapBack" ${index ? '' : 'disabled'}>${t('w_back')}</button><button class="btn main" data-do="recapNext">${t('w_go_on')}</button></div>`}`
}
const years2 = (a, b, arrow) => (a || b ? `<span class="row" style="gap:0">${arrow(a, 'recap_prev_year')}${arrow(b, 'recap_next_year', true)}</span>` : '')
let frame = 0
function go(by) {
  const n = slidesOf(current().d).length, to = Math.min(Math.max(index + by, 0), n - 1)
  if (to === index) return
  index = to; refresh()
  cancelAnimationFrame(frame)
  if (matchMedia('(prefers-reduced-motion:reduce)').matches) return
  $('.recap-in', main).animate([{ opacity: 0, transform: 'translateY(24px) scale(.98)' }, { opacity: 1, transform: 'none' }], { duration: 340, easing: 'cubic-bezier(.2,.8,.2,1)' })
  const big = $('[data-count]', main)
  if (!big) return
  const end = big.textContent, target = +big.dataset.count, t0 = performance.now()
  const tick = now => { const f = Math.min((now - t0) / 900, 1); big.textContent = f < 1 ? sum(Math.round(target * (1 - (1 - f) ** 3))) + ' zł' : end; if (f < 1 && big.isConnected) frame = requestAnimationFrame(tick) }
  tick(t0)
}

/** Картинка 1080×1920, размеры — из YearRecapImage.kt. */
async function image(d, amounts) {
  const W = 1080, H = 1920, c = document.createElement('canvas'); c.width = W; c.height = H
  const g = c.getContext('2d'), F = (size, bold) => { g.font = `${bold ? 700 : 400} ${size}px system-ui, -apple-system, Roboto, sans-serif` }, text = (s, x, y, color, size, bold = false, space = 0) => { F(size, bold); g.fillStyle = color; if ('letterSpacing' in g) g.letterSpacing = size * space + 'px'; g.fillText(s, x, y); if ('letterSpacing' in g) g.letterSpacing = '0px' }
  const line = (x0, y0, x1, y1, ...cs) => { const l = g.createLinearGradient(x0, y0, x1, y1); cs.forEach((v, i) => l.addColorStop(i / (cs.length - 1), v)); return l }
  const round = (x, y, w, h, r) => { g.beginPath(); if (g.roundRect) g.roundRect(x, y, w, h, r); else g.rect(x, y, w, h) }
  const fit = (s, max, size) => { F(size, true); while (size > 30 && g.measureText(s).width > max) F(size -= 2, true); return size }
  const cut = (s, max) => { if (g.measureText(s).width <= max) return s; while (s && g.measureText(s + '…').width > max) s = s.slice(0, -1); return s + '…' }
  const card = (x, y, w, h, r) => { round(x, y, w, h, r); g.fillStyle = line(0, y, 0, y + h, '#172046F0', '#141B36F0'); g.fill(); g.lineWidth = 3; g.strokeStyle = '#2A3868'; g.stroke() }
  g.fillStyle = line(0, 0, 0, H, '#060A1A', '#0B1230', '#080C20'); g.fillRect(0, 0, W, H)
  for (const [x, y, r, color] of [[160, 360, 760, '30,58,138,.53'], [1000, 1000, 640, '139,124,246,.27'], [220, 1700, 560, '56,189,248,.2']]) { const a = g.createRadialGradient(x, y, 0, x, y, r); a.addColorStop(0, `rgba(${color})`); a.addColorStop(1, `rgba(${color.replace(/[\d.]+$/, '0')})`); g.fillStyle = a; g.fillRect(0, 0, W, H) }
  let seed = d.year; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, pts = Array.from({ length: 36 }, () => [rnd() * W, rnd() * H])
  pts.forEach((a, i) => { for (const b of pts.slice(i + 1)) { const l = Math.hypot(a[0] - b[0], a[1] - b[1]); if (l < 300) { g.strokeStyle = `rgba(91,156,255,${0.18 * (1 - l / 300)})`; g.lineWidth = 1.6; g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.stroke() } } g.fillStyle = 'rgba(91,156,255,.4)'; g.beginPath(); g.arc(...a, 3.5, 0, 7); g.fill() })
  const logo = new Image(); logo.src = 'img/logo.png'; await logo.decode().then(() => g.drawImage(logo, 80, 104, 96, 96), () => {})
  text('FinArs', 200, 158, '#fff', 50, true); text(t('recap_image_kicker'), 202, 198, '#94A3C4', 26, true, 0.18)
  F(300, true); const yw = g.measureText(d.year).width; text(String(d.year), 64, 560, line(72, 0, 72 + yw, 0, COLOR.cyan, COLOR.blue, COLOR.purple), 300, true)
  text(t('recap_image_subtitle'), 80, 640, '#CBD5F5', 48)
  card(80, 710, 920, 460, 48)
  const sales = t('recap_image_sales'), limits = [t('recap_image_limits'), `${d.within} / ${d.quarters}`, 'shield', d.within === d.quarters ? 'green' : 'amber'], days = [t('recap_image_days'), String(d.days), 'sparkle', 'amber'], value = amounts ? sum(d.income) + ' zł' : String(d.count)
  text((amounts ? t('recap_image_income') : sales).toUpperCase(), 130, 790, '#94A3C4', 28, true, 0.14)
  text(value, 126, 910, amounts ? COLOR.green : COLOR.cyan, fit(value, 820, 124), true)
  const slot = 820 / 12, max = Math.max(...d.monthly, 1), low = 1076
  d.monthly.forEach((v, i) => { const on = i === d.bestMonth, x = 130 + slot * (i + 0.5), h = Math.max(v / max * 116, 8); round(x - slot * 0.29, low - h, slot * 0.58, h, Math.min(10, h / 2)); g.fillStyle = on ? line(0, low - h, 0, low, COLOR.cyan, COLOR.blue) : '#26335F'; g.fill(); g.textAlign = 'center'; text(month(i)[0].toUpperCase(), x, 1114, on ? COLOR.cyan : '#5B6690', 26, on); g.textAlign = 'left' })
  const stats = [amounts ? [sales, String(d.count), 'trend', 'cyan'] : days, [t('recap_image_best_month'), month(d.bestMonth), 'calendar', 'blue'], [t('recap_image_weekday'), weekday(d.bestDay), 'chart', 'purple'], ...(d.quarters ? [limits] : []), ...(d.clients ? [[t('recap_image_clients'), String(d.clients), 'people', 'pink']] : []), ...(amounts ? [days] : [])].slice(0, 4)
  for (const [i, [name, v, ic, color]] of stats.entries()) {
    const x = 80 + (i % 2) * 472, y = 1210 + Math.floor(i / 2) * 274
    card(x, y, 448, 250, 40); round(x + 36, y + 36, 76, 76, 22); g.fillStyle = COLOR[color] + '2E'; g.fill()
    const svg = new Image(); svg.src = 'data:image/svg+xml,' + encodeURIComponent(icon(ic).replace('<svg', `<svg xmlns="http://www.w3.org/2000/svg" width="88" height="88"`).replaceAll('currentColor', COLOR[color])); await svg.decode().then(() => g.drawImage(svg, x + 52, y + 52, 44, 44), () => {})
    const size = fit(v, 376, 58); F(size, true); text(cut(v, 376), x + 36, y + 186, '#fff', size, true); F(28); text(cut(name, 376), x + 36, y + 226, '#94A3C4', 28)
  }
  g.textAlign = 'center'; text(t('recap_image_footer'), W / 2, 1820, '#94A3C4', fit(t('recap_image_footer'), 920, 30)); text('apstudiomobile.pl/finars', W / 2, 1866, COLOR.cyan, 30, true)
  return new Promise(r => c.toBlob(r, 'image/png'))
}
Object.assign(act, {
  recapNext: (b, e) => go(e && b.classList.contains('recap') && e.clientX - b.getBoundingClientRect().left < b.offsetWidth / 3 ? -1 : 1),
  recapBack: () => go(-1),
  recapYear: b => { year = Number(b.dataset.y); index = 0; refresh() },
  recapImage: () => {
    const d = recapOf(T().entries, T().invoices, year); let blob = null, url = ''
    const form = openSheet(t('recap_image_title', d.year), `<div class="recap-view"><img alt="${t('recap_preview_hint')}"></div><label class="check"><span class="grow">${t('recap_show_amounts')}</span><input type="checkbox" name="amounts" role="switch" checked></label><button class="btn main" type="submit">${t('recap_share')}</button>`, async () => { if (blob && await deliver(blob, `FinArs_${d.year}.png`)) return; return false })
    const draw = async () => { const on = form.elements.amounts.checked; try { const b = await image(d, on); if (form.elements.amounts.checked !== on) return; blob = b; URL.revokeObjectURL(url); url = URL.createObjectURL(b); $('img', form).src = url } catch (e) { console.error(e); toast(t('recap_share_error')) } }
    form.elements.amounts.addEventListener('change', draw); draw()
  },
})
addEventListener('keydown', e => { if (page.name === 'recap' && !document.querySelector('dialog[open]') && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) { e.preventDefault(); go(e.key === 'ArrowRight' ? 1 : -1) } })
export const recapSeason = () => [0, 11].includes(new Date().getMonth()) && yearsOf().length > 0 && thisYear() > 0
