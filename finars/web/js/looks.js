// Темы оформления и карточка баланса у каждой из них (ThemeManager.kt, LookHeroView.kt). Цвета — css/looks.css, рисунок — css/heroes.css.
import * as C from './core.js'
import { pref, setPref } from './backup.js'
import { $, act, change, data, esc, memo, openSheet, t, zl } from './ui.js'

export const LOOKS = ['finars', 'ksiega', 'sloiki', 'paragon', 'tablica', 'tasma']
const NAME = { finars: () => 'FinArs', ksiega: () => t('look_ksiega'), sloiki: () => t('look_sloiki'), paragon: () => t('look_paragon'), tablica: () => t('look_tablica'), tasma: () => t('look_tasma') }
const DESC = { finars: 'look_finars_desc', ksiega: 'look_ksiega_desc', sloiki: 'look_sloiki_desc', paragon: 'look_paragon_desc', tablica: 'look_tablica_desc', tasma: 'look_tasma_desc' }
export const look = () => { const l = pref(data, 'fa_look', 'look', 'finars'); return LOOKS.includes(l) ? l : 'finars' }
export const lookName = (l = look()) => NAME[l]()
export function applyLook(l = look()) {
  const root = document.documentElement
  if (root.dataset.look !== l) root.dataset.look = l
  memo.set('finars-look', l) // чтобы следующее открытие сразу было в нужных цветах
  $('meta[name=theme-color]').content = getComputedStyle(root).getPropertyValue('--bg0').trim() || '#060A1A'
}
act.looks = () => {
  const cur = look()
  const form = openSheet(t('w_look'), `<div class="looks">${LOOKS.map(l => `<label class="look" data-look="${l}"><input type="radio" name="look" value="${l}" ${l === cur ? 'checked' : ''}><span class="look-in"><b>${esc(NAME[l]())}</b><span class="look-sum">1 234,50</span><span class="look-bar"><i></i></span><span class="look-btn">+</span></span><span class="look-about">${esc(t(DESC[l]))}</span></label>`).join('')}</div>`, () => {})
  form.addEventListener('change', async e => { const l = e.target.value; form.closest('dialog').dirty = false; await change(d => { setPref(d, 'fa_look', 'look', 's', l); d.web.changes-- }); document.dispatchEvent(new Event('look')) })
}

// ------------------------------------------------------------------ карточка баланса
const m0 = v => C.moneyShort(Math.round(v)), pct = (a, b) => Math.min(Math.trunc(a / b * 100), 999), part = (a, b) => Math.min(Math.max(a / b, 0), 1)
const nice = raw => { const mag = 10 ** Math.floor(Math.log10(raw)), n = raw / mag; return mag * (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) }
const blocks = (f, n = 20) => `<span class="blocks">${Array.from({ length: n }, (_, i) => `<i${i < (f > 0 ? Math.max(1, Math.trunc(f * n)) : 0) ? ' class="on"' : ''}></i>`).join('')}</span>`
/** h: { balance, year, income, expense, tax, used, limit, quarter: 'K1 2027', months: 'sty–mar', free: { used, limit } | null } */
const HERO = {
  ksiega: h => `<p class="hand red">${t('hero_balance_today')}</p><p class="sum">${zl(h.balance)}</p><p></p>
    <p class="r"><span>${t('stat_income')}</span><b class="green">+ ${C.money(h.income)}</b></p><p class="r"><span>${t('stat_expense')}</span><b class="red">− ${C.money(h.expense)}</b></p><p class="r"><span>${t('stat_tax_short')}</span><b>${C.money(h.tax)}</b></p>
    <p class="r total"><strong>${t('hero_left')}</strong><strong>${C.money(h.balance - h.tax)}</strong></p><p></p>
    <p class="r"><strong>${t('hero_limit', h.quarter)}</strong><span class="faint">${h.months}</span></p><p class="hand red">${t('hero_you_are_here', m0(h.used))}</p><p class="hatch"><i style="width:${part(h.used, h.limit) * 100}%"></i></p><p class="r faint tiny"><span>0</span><span>${zl(h.limit)}</span></p>
    <p class="r"><span>${t('hero_to_limit')}</span><strong>${zl(Math.max(h.limit - h.used, 0))} · ${pct(h.used, h.limit)}%</strong></p>
    ${h.free ? `<p class="r"><span>${t('hero_tax_free')}</span><b class="green">${pct(h.free.used, h.free.limit)}%</b></p><p class="faint tiny">${t('hero_of_year', m0(h.free.used), m0(h.free.limit))}</p>` : ''}`,
  sloiki: h => {
    const jar = (c, f, big, name, sub) => `<div class="jar" style="--j:var(--${c[0]});--jf:var(--${c[1]})"><i class="lid"></i><div class="glass"><i style="height:${f > 0 ? Math.max(f, 0.06) * 100 : 0}%"></i><b${big.length > 6 ? ' class="long"' : ''}>${big}</b></div><strong>${name}</strong><span>${sub}</span></div>`
    return `<p class="dim">${t('hero_wallet')}</p><p class="sum">${zl(h.balance)}</p><p class="pills"><span class="g">+${m0(h.income)} ${t('stat_income').toLowerCase()}</span><span class="rd">−${m0(h.expense)} ${t('stat_expense').toLowerCase()}</span><span>${t('stat_tax_short').toLowerCase()} ${m0(h.tax)}</span></p>
    <h2>${t('hero_jars_title')}</h2><div class="jars">${jar(['blue', 'b'], part(h.used, h.limit), pct(h.used, h.limit) + '%', t('hero_limit', h.quarter.split(' ')[0]), `${m0(h.used)} / ${m0(h.limit)}`)}${h.free ? jar(['green', 'tg'], part(h.free.used, h.free.limit), pct(h.free.used, h.free.limit) + '%', t('hero_tax_free'), `${m0(h.free.used)} / ${m0(h.free.limit)}`) : ''}${jar(['orange', 'bo'], h.balance > 0 ? part(h.tax, h.balance) : 0, m0(h.tax) + ' zł', t('hero_for_tax'), t(h.tax < 0.01 ? 'hero_for_tax_none' : 'hero_for_tax_some'))}</div>`
  },
  paragon: h => {
    const row = (l, v, c = '') => `<p class="lead"><span>${l}</span><i></i><b class="${c}">${v}</b></p>`, n = new Date(), p2 = v => String(v).padStart(2, '0')
    return `<div class="slip"><p class="c title">${t('hero_receipt_title')}</p><p class="c tiny">${p2(n.getDate())}.${p2(n.getMonth() + 1)}.${n.getFullYear()} · ${h.quarter}</p><hr>${row(t('stat_income'), C.money(h.income), 'in-g')}${row(t('stat_expense'), '-' + C.money(h.expense), 'in-r')}${row(t('stat_tax_short'), C.money(h.tax))}<hr class="double"><p class="lead end"><b>${t('balance')} ${h.year}</b><b class="sum">${zl(h.balance)}</b></p><hr>
    <p class="cap">${t('hero_receipt_limit')}</p><p class="lead tiny"><span>${C.money(h.used)} / ${zl(h.limit)}</span><span>${h.months}</span></p><p class="lead mid">${blocks(part(h.used, h.limit))}<b>${pct(h.used, h.limit)}%</b></p><p class="tiny"><b>${t('hero_receipt_left', C.money(Math.max(h.limit - h.used, 0)))}</b></p>
    ${h.free ? `<p class="cap gap">${t('hero_tax_free')}</p><p class="lead mid">${blocks(part(h.free.used, h.free.limit))}<b>${pct(h.free.used, h.free.limit)}%</b></p><p class="tiny">${t('hero_of_year', m0(h.free.used), m0(h.free.limit))}</p>` : ''}<p class="c stars" aria-hidden="true">*&nbsp;&nbsp;*&nbsp;&nbsp;*</p></div>`
  },
  tablica: h => {
    const row = (l, v, s, c) => `<p class="line"><span>${l}</span><b>${v}</b><i class="${c}">${s}</i></p>`
    return `<p class="cap">${t('balance')} ${h.year}</p><p class="flaps" role="img" aria-label="${zl(h.balance)}">${[...h.balance.toFixed(2).replace('.', ',').replace('-', '−')].map(c => (c === ',' ? '<i>,</i>' : `<span data-flap="${c}">${c}</span>`)).join('')}<b>zł</b></p><p class="line head"><span>${t('hero_board_item')}</span><span>${t('hero_board_amount')}</span></p>
    ${row(t('stat_income'), C.money(h.income), '▲', 'green')}${row(t('stat_expense'), C.money(h.expense), '▼', 'red')}${row(t('stat_tax_short'), C.money(h.tax), '—', 'faint')}
    <div class="box"><p class="lead"><span class="cap">${t('hero_limit', h.quarter.split(' ')[0])} · ${h.months}</span><b class="big-p">${pct(h.used, h.limit)}%</b></p>${blocks(part(h.used, h.limit), 24)}<p class="cap tiny">${m0(h.used)} / ${zl(h.limit)} · ${t('hero_left_short')} ${C.money(Math.max(h.limit - h.used, 0))}</p></div>`
  },
  tasma: h => {
    const step = nice(h.limit / 6), at = v => (v / h.limit * 100).toFixed(3) + '%', x = part(h.used, h.limit), short = v => (v >= 1000 ? C.moneyShort(v / 1000) + 'k' : String(v)), major = Array.from({ length: Math.floor(h.limit / step) + 1 }, (_, i) => i * step)
    return `<div class="plate"><p class="cap">${t('balance')} ${h.year}</p><p class="sum">${zl(h.balance)}</p><p class="trio"><span>${t('stat_income')} <b class="green">${C.money(h.income)}</b></span><span>${t('stat_expense')} <b class="red">${C.money(h.expense)}</b></span><span>${t('stat_tax_short')} <b>${C.money(h.tax)}</b></span></p><i></i><i></i><i></i><i></i></div>
    <p class="lead"><span class="cap name">${t('hero_limit', h.quarter.split(' ')[0])} · ${h.months}</span><b class="big-p">${pct(h.used, h.limit)}%</b></p><div class="tape" style="--minor:${at(step / 10)};--x:${x * 100}%">${major.map(v => `<span style="left:${at(v)}">${v / h.limit < 0.94 ? short(v) : ''}</span>`).join('')}<em style="${x > 0.8 ? 'right:0' : 'left:max(0px,calc(var(--x) - 4px))'}">${m0(h.used)} zł</em><u></u></div><p class="lead foot"><span>${t('hero_limit_amount', C.money(h.limit))}</span><span>${t('hero_left_short')} <b>${zl(Math.max(h.limit - h.used, 0))}</b></span></p>`
  },
}
export const hero = h => { const l = look(); return HERO[l] ? `<a class="hero h-${l}" href="#limits">${HERO[l](h)}</a>` : '' }
/** Табло: цифры перелистываются и встают по очереди, слева направо. */
let flip = 0
export function playHero(root) {
  const flaps = [...root.querySelectorAll('[data-flap]')].filter(f => /\d/.test(f.dataset.flap))
  cancelAnimationFrame(flip)
  if (!flaps.length || matchMedia('(prefers-reduced-motion:reduce)').matches) return
  const t0 = performance.now(), tick = now => {
    const f = Math.min((now - t0) / 900, 1)
    flaps.forEach((el, i) => { el.textContent = f >= 0.35 + 0.6 * i / flaps.length || f === 1 ? el.dataset.flap : (Math.trunc(f * 40) + i * 3) % 10 })
    if (f < 1 && flaps[0].isConnected) flip = requestAnimationFrame(tick)
  }
  flip = requestAnimationFrame(tick)
}
