// FinArs в браузере: главная, история, счета, отчёты, настройки и переходы. Склад — shop.js, запись — entry.js, общее — ui.js.
import * as C from './core.js'
import { emptyData, loadData, file } from './store.js'
import { makeBackup, readBackup, setPref, fileName } from './backup.js'
import { icon } from './icons.js'
import { startMesh } from './mesh.js'
import { step } from './funnel.js'
import { $, LANGS, SELLER, TAB, T, act, ask, bar, cap, change, channel, copyState, data, daysIn, deliver, dmy, entryRow, esc, field, head, inApp, inAppCard, inFrame, installCard, installed, isPhone, iso, lang, limitColor, main, markBad, match, monthName, number, openSheet, otherIncome, page, quarterName, recent, refresh, replaceAll, segment, segs, seller, setData, setLang, settings, sheetOpen, shutAll, t, thisYear, toast, val, view, zl, zls } from './ui.js'
import { billList } from './bills.js'
import './shop.js'
import { runRecurring } from './entry.js'
import './count.js'
import './reports.js'
import './pit.js'
import './money.js'
import { recapSeason } from './recap.js'
import { applyLook, hero, lookName, playHero } from './looks.js'
import { hasPin, lock } from './lock.js'
import { bell } from './news.js'

// ------------------------------------------------------------------ экраны
view.start = () => {
  const now = Date.now(), e = T().entries, y = thisYear(), s = C.yearStatus(e, y, otherIncome(y))
  const k = C.quarterStatus(e, now), f = C.forecast(e, now), x = C.exceedInfo(e, now), g = C.goalStatus(e, settings('monthly_goal_amount', 0), now)
  const empty = !e.length && !T().invoices.length
  const left = x && C.daysUntil(x.deadline, now)
  const tempo = f ? (f.exceedDate ? `<p class="orange small">${t('limit_forecast_exceed', dmy(f.exceedDate).slice(0, 5), C.moneyShort(Math.floor(f.safeWeekly)))}</p>` : `<p class="green small">${t('home_forecast_safe', C.moneyShort(Math.floor(f.safeWeekly)))}</p>`) : ''
  const plain = `<section class="card"><p class="dim">${t('w_balance', y)}</p><p class="big">${zl(s.profit)}</p>
    <div class="three"><div><span class="dim small">${t('legend_income')}</span><b class="green">${C.money(s.income)}</b></div><div><span class="dim small">${t('type_expense')}</span><b class="red">${C.money(s.expense)}</b></div><div><span class="dim small">${t('legend_tax')}</span><b>${C.money(s.tax)}</b></div></div></section>
  <section class="card"><div class="between"><h2 class="t">${t('limits_title')}</h2><a class="link" href="#limits">${t('home_details')}</a></div>
    <div class="between" style="margin-top:6px"><span class="dim">${quarterName(k, false)}: ${t('home_limit_of', zls(k.used), zls(k.limit))}</span><b style="color:${limitColor(k.percent)}">${Math.min(k.percent, 100)}%</b></div>${bar(k.percent, limitColor(k.percent))}
    ${tempo}</section>`
  const pair2 = `<div class="two"><button class="card" data-do="goal"><span class="row"><span class="badge o">${icon('target')}</span><span class="t small">${esc(t('goal_title', monthName(now)))}</span></span>
      <p class="t" style="font-size:21px;margin-top:10px;color:${g?.reached ? 'var(--green)' : 'var(--cyan)'}">${g ? g.percent + '%' : t('home_goal_set')}</p>${g ? bar(g.percent, g.reached ? 'var(--green)' : 'var(--cyan)') : ''}
      <p class="dim small">${g ? (g.reached ? t('goal_reached') : t('home_goal_missing', C.moneyShort(g.missing), C.moneyShort(Math.ceil(g.missing / g.daysLeft)))) : t('home_goal_none')}</p></button>
    <a class="card" href="#limits"><span class="row"><span class="badge p">${icon('piggy')}</span><span class="t small">${t('set_aside_title')}</span></span><p class="t pink" style="font-size:21px;margin-top:10px">${zls(s.tax)}</p>
      <p class="dim small">${s.freeLeft > 0 ? t('home_tax_free', C.moneyShort(Math.floor(s.freeLeft))) : t('home_tax_marginal', C.moneyShort(s.marginal))}</p></a></div>`
  const top = hero({ balance: s.profit, year: y, income: s.income, expense: s.expense, tax: s.tax, used: k.used, limit: k.limit, quarter: quarterName(k, false), months: /\((.*)\)/.exec(quarterName(k))[1].replace('-', '–'), free: s.stage.stage === 'free' ? { used: s.stage.cur, limit: s.stage.limit } : null })
  main.className = 'wide'
  return `<header><img src="img/logo.png" alt=""><h1>FinArs</h1>${bell()}</header>
  ${x ? `<a class="card alert full" href="#help"><p class="t red">${t('limit_exceeded_warning')}</p><p class="small">${left > 0 ? t('exceeded_deadline_left', left, dmy(x.deadline)) : left === 0 ? t('exceeded_deadline_today', dmy(x.deadline)) : t('exceeded_deadline_passed', dmy(x.deadline))}</p><p class="cyan t small" style="margin-top:8px">${t('limit_exceeded_cta')}</p></a>` : ''}
  ${inAppCard()}
  ${empty ? `<section class="card empty full"><span class="badge">${icon('trend')}</span><p>${t('w_start_hint')}</p><button class="btn main" data-do="add">${t('w_first_sale')}</button><button class="btn" data-do="guide">${t('w_guide')}</button><a class="link" href="#more">${t('cb_file_restore')}</a></section>` : ''}
  ${top ? `<div class="split full">${top}<div class="stack">${tempo ? `<a class="card" href="#limits">${tempo}</a>` : ''}${pair2}</div></div>` : plain + pair2.replace('class="two"', 'class="two full"')}
  ${data.web.changes ? `<section class="card row full"><span class="badge">${icon('shield')}</span><div class="grow"><h2 class="t">${t('w_data_here')}</h2><p class="dim small">${t('w_unsaved', data.web.changes)}</p></div><button class="link" data-do="backup">${t('w_make_copy')}</button></section>` : ''}
  ${recapSeason() ? `<a class="card row full recap-link" href="#recap"><span class="badge">${icon('sparkle')}</span><span class="grow t">${t('recap_banner_title')}</span>${icon('right')}</a>` : ''}
  ${empty ? '' : installCard()}
  <section class="card full tight"><div class="between"><h2 class="t">${t('recent_transactions_title')}</h2>${e.length ? `<a class="link" href="#history">${t('view_all')}</a>` : ''}</div>
    <div class="list">${recent().slice(0, 4).map(v => entryRow(v)).join('') || `<p class="dim">${t('no_recent_transactions')}</p>`}</div></section>
  <div class="tiles full">${[['bills', 'bill', 'nav_invoices'], ['history', 'list', 'nav_transactions'], ['clients', 'people', 'clients_title']].map(([h, i, l]) => `<a class="card tile" href="#${h}"><span class="cyan">${icon(i)}</span><span>${t(l)}</span></a>`).join('')}</div>`
}

let kind = 'all'
const historyList = () => {
  const list = recent().filter(e => (kind === 'all' || e.isIncome === (kind === 'in')) && match(page.find, e.comment ?? '', e.clientName ?? '', e.amount))
  if (!list.length) return `<section class="card empty"><p class="dim">${T().entries.length ? t('w_nothing') : t('no_entries')}</p></section>`
  const groups = Map.groupBy ? Map.groupBy(list, e => iso(e.dateMillis).slice(0, 7)) : list.reduce((m, e) => { const k = iso(e.dateMillis).slice(0, 7); m.set(k, [...m.get(k) ?? [], e]); return m }, new Map())
  return [...groups].map(([, es]) => `<h2 class="month">${esc(cap(monthName(es[0].dateMillis, { month: 'long', year: 'numeric' })))}</h2><section class="card list">${es.map(e => entryRow(e)).join('')}</section>`).join('')
}
view.history = () => `${head(t('nav_transactions'))}<label class="search">${icon('search')}<input class="in" type="search" data-find placeholder="${t('history_search_hint')}" aria-label="${t('history_search_hint')}" value="${esc(page.find)}"></label>
  ${segment('kind', [['all', t('w_all')], ['in', t('legend_income')], ['out', t('legend_expense')]], kind)}<div class="stack" data-list>${historyList()}</div>`

view.limits = () => {
  const now = Date.now(), e = T().entries, y = thisYear(), k = C.quarterStatus(e, now), s = C.yearStatus(e, y, otherIncome(y)), x = C.exceedInfo(e, now), b = s.stage
  const first = e.reduce((m, v) => Math.min(m, v.dateMillis), Infinity), old = []
  for (let ms = k.from - 1; ms >= first && old.length < 40; ms = old.at(-1).from - 1) old.push(C.quarterStatus(e, ms))
  const line = (c, title, sub) => `<div class="item"><span class="grow"><span class="t">${esc(title)}</span><span class="dim small">${dmy(c.date)} · ${esc(sub)}</span></span><span class="cyan small" style="white-space:nowrap;font-weight:600">${daysIn(C.daysUntil(c.date, now))}</span></div>`
  const cal = C.calendar(x, now).map(c => ({
    ceidg: () => line(c, t('cal_ceidg_deadline'), t('cal_ceidg_deadline_sub')), quarterEnd: () => line(c, t('cal_quarter_end', quarterName(c.q)), t('cal_quarter_end_sub', C.moneyShort(c.limit))),
    newQuarter: () => line(c, t('cal_new_quarter', quarterName(c.q)), c.newLimit ? t('cal_new_limit_sub', C.moneyShort(c.newLimit)) : t('limits_limit_of', C.moneyShort(C.quarterLimit(c.q.year)))),
    pitStart: () => line(c, t('cal_pit_start', c.year), t('cal_pit_start_sub', 'PIT-36')), pitDeadline: () => line(c, t('cal_pit_deadline', 'PIT-36', c.year), t('cal_pit_deadline_sub')),
  })[c.kind]()).join('')
  main.className = 'wide'
  return `${head(t('limits_title'))}
  <section class="card"><div class="between"><h2 class="t">${quarterName(k)}</h2><b style="color:${limitColor(k.percent)}">${k.percent}%</b></div><p class="big" style="margin-top:6px">${zl(k.used)}</p>${bar(k.percent, limitColor(k.percent))}<div class="between small dim"><span>${t('limits_remaining', C.money(Math.max(k.limit - k.used, 0)))}</span><span>${t('limits_limit_of', C.money(k.limit))}</span></div><p class="small dim" style="margin-top:8px">${t('limit_yearly_sum_info', C.money(s.income), C.money(C.yearInfo(y)))}</p></section>
  <section class="card"><h2 class="t">${t({ free: 'limit_bracket_title_tax_free', 12: 'limit_bracket_title_rate12', 32: 'limit_bracket_title_rate32' }[b.stage])}</h2><p class="big" style="margin-top:6px">${zl(s.base)}</p>${bar(b.limit ? b.cur / b.limit * 100 : 100, 'var(--purple)')}<p class="small dim">${s.tax > 0 ? `${t('legend_tax')}: ${zl(s.tax)}. ` : t('set_aside_zero') + '. '}${s.freeLeft > 0 ? t('home_tax_free', C.moneyShort(Math.floor(s.freeLeft))) : t('home_tax_marginal', C.moneyShort(s.marginal))}</p>
    <button class="link" style="margin:4px 0 -12px;white-space:normal" data-do="other">${t('other_income_label', y)}: ${zls(s.other)}</button></section>
  <section class="card full"><h2 class="t" style="margin-bottom:4px">${t('tax_calendar_title')}</h2><div class="list">${cal}</div></section>
  ${old.length ? `<section class="card full"><h2 class="t" style="margin-bottom:4px">${t('qh_prev')}</h2><div class="list">${old.map(q => `<div class="item"><span class="grow"><span class="t">${quarterName(q)}</span><span class="dim small">${t('limits_limit_of', C.money(q.limit))}</span>${q.exceeded ? `<span class="tag r" style="margin-left:8px">${t('w_quarter_over')}</span>` : ''}</span><span class="num">${zl(q.used)}</span></div>`).join('')}</div></section>` : ''}
  <a class="card row full" href="#help"><span class="badge">${icon('info')}</span><span class="grow"><span class="t">${t('limits_about_title')}</span><span class="dim small" style="display:block">${t('limits_about_desc')}</span></span>${icon('right')}</a>`
}
view.help = () => {
  const x = C.exceedInfo(T().entries, Date.now())
  const step = (n, title, text, link) => `<section class="card"><h2 class="t">${n}. ${t(title)}</h2><p class="dim small" style="margin-top:4px">${t(text)}</p>${link ? `<a class="link" href="${link[0]}" target="_blank" rel="noopener">${t(link[1])}</a>` : ''}</section>`
  return `${head(t('exceeded_screen_title'), 'limits')}<section class="card ${x ? 'alert' : ''}">${x ? `<p class="t">${t('exceeded_summary', quarterName(x), C.money(x.used), C.money(x.limit))}</p><p class="small" style="margin:6px 0">${t('exceeded_day', dmy(x.day))}</p><p class="dim small">${t('exceeded_explain')}</p>` : `<p>${t('exceeded_none')}</p>`}</section><h2 class="month">${t('exceeded_steps_title')}</h2>
  ${step(1, 'exceeded_step_ceidg_title', 'exceeded_step_ceidg_text', ['https://www.biznes.gov.pl', 'exceeded_step_ceidg_action'])}${step(2, 'exceeded_step_zus_title', 'exceeded_step_zus_text', ['https://www.zus.pl', 'exceeded_step_zus_action'])}${step(3, 'exceeded_step_tax_title', 'exceeded_step_tax_text')}${step(4, 'exceeded_step_after_title', 'exceeded_step_after_text')}<p class="dim small">${t('exceeded_disclaimer')}</p>`
}

let clientSort = 'total'
const clientMeta = c => t('clients_meta', c.count, C.money(c.average), dmy(c.last))
const clientList = () => {
  const now = Date.now(); let all = C.clients(T().entries, T().invoices).filter(c => match(page.find, c.name))
  if (clientSort === 'recent') all.sort((a, b) => b.last - a.last)
  if (clientSort === 'lost') all = all.filter(c => c.count > 1 && -C.daysUntil(c.last, now) > 60).sort((a, b) => a.last - b.last)
  if (!all.length) return `<section class="card empty"><p class="dim">${clientSort === 'lost' && !page.find ? t('clients_lost_empty') : t('clients_search_empty')}</p></section>`
  return `<section class="card list">${all.map(c => `<button class="item" data-do="client" data-key="${esc(c.key)}"><span class="badge" style="border-radius:50%">${esc(c.name.charAt(0).toUpperCase())}</span><span class="grow"><span class="t">${esc(c.name)}</span><span class="dim small">${clientSort === 'lost' ? t('clients_lost_days', -C.daysUntil(c.last, now)) : clientMeta(c)}</span></span><span class="num green">${zl(c.total)}</span></button>`).join('')}</section>`
}
view.clients = () => {
  const all = C.clients(T().entries, T().invoices), sum = all.reduce((s, c) => s + c.total, 0), top = all.slice(0, 3).reduce((s, c) => s + c.total, 0)
  if (!all.length) return `${head(t('clients_title'))}<section class="card empty"><span class="badge">${icon('people')}</span><p class="dim">${t('w_clients_empty')}</p></section>`
  const cell = (v, l, c = '') => `<div><b class="${c}" style="font-size:22px">${v}</b><span class="dim small">${l}</span></div>`
  return `${head(t('clients_title'))}<section class="card"><div class="three" style="margin:0;padding:0;border:0">${cell(all.length, t('clients_count_label'))}${cell(all.filter(c => c.count > 1).length, t('clients_returning_label'), 'green')}${cell((sum ? Math.round(top / sum * 100) : 0) + '%', t('clients_top_share_label'), 'cyan')}</div></section>
  <label class="search">${icon('search')}<input class="in" type="search" data-find placeholder="${t('clients_search_hint')}" aria-label="${t('clients_search_hint')}" value="${esc(page.find)}"></label>${segment('clientSort', [['total', t('clients_sort_total')], ['recent', t('clients_sort_recent')], ['lost', t('clients_sort_lost')]], clientSort)}<div class="stack" data-list>${clientList()}</div>`
}

view.more = () => {
  const y = thisYear(), s = seller(), row = (ic, title, sub, act) => `<button class="item" data-do="${act}"><span class="badge">${icon(ic)}</span><span class="grow"><span class="t">${title}</span><span class="dim small">${sub}</span></span>${icon('right')}</button>`
  return `${head(t('nav_settings'), '')}
  <section class="card stack"><div class="row"><span class="badge">${icon('shield')}</span><div class="grow"><h2 class="t">${t('cb_file_title')}</h2><p class="dim small">${copyState()}${data.web.changes ? ` · ${t('w_unsaved', data.web.changes)}` : ''}</p></div></div><p class="dim small">${t('cb_file_text')} ${t('w_copy_how')}</p>
    <div class="two"><button class="btn main" data-do="backup">${t('cb_file_save')}</button><label class="btn">${t('cb_file_restore')}<input type="file" accept=".zip,application/zip,application/x-zip-compressed" data-restore style="position:absolute;opacity:0;width:1px;height:1px"></label></div></section>${installCard()}
  <section class="card list">${row('person', t('w_my_data'), esc(s.name) || '—', 'seller')}${row('piggy', t('other_income_label', y), zls(otherIncome(y)), 'other')}${row('target', t('goal_dialog_title'), settings('monthly_goal_amount', 0) ? zls(settings('monthly_goal_amount', 0)) : t('home_goal_set'), 'goal')}${row('repeat', t('w_repeat'), T().recurring_entries.length || '—', 'repeats')}${row('look', t('w_look'), esc(lookName()), 'looks')}${row('lock', t('w_pin'), t(hasPin() ? 'w_pin_on' : 'w_pin_none'), 'pin')}${row('info', t('w_guide'), t('w_g_add'), 'guide')}</section>
  <section class="card stack"><h2 class="t">${t('settings_menu_language')}</h2>${segment('lang', Object.entries(LANGS), lang).replace('class="seg"', 'class="seg grid"')}</section>
  <section class="card stack"><h2 class="t">${t('w_about')}</h2><p class="small orange">${t('w_trial')}</p><p class="dim small">${t('w_data_here')}. ${t('w_phone_only')}</p><a class="link" href="https://apstudiomobile.pl/finars/privacy/" target="_blank" rel="noopener">${t('settings_menu_privacy')}</a></section>`
}

// ------------------------------------------------------------------ переходы
// Третье поле true — только на компьютере: на телефоне внизу четыре пункта, как в Android.
const NAV = [['start', 'home', 'nav_start'], ['stock', 'store', 'nav_magazin'], ['orders', 'calendar', 'st_orders_title', true], ['bills', 'bill', 'nav_invoices', true], ['history', 'list', 'nav_transactions', true], ['clients', 'people', 'clients_title', true], ['reports', 'chart', 'nav_reports'], ['more', 'settings', 'nav_settings']]
Object.assign(TAB, { limits: 'start', help: 'start', news: 'start' })
const PARENT = { bills: 'start', history: 'start', clients: 'start', orders: 'stock' } // какой пункт горит на телефоне
const scrolls = {}
/** #product-5 → экран product с id 5; неизвестный адрес → главная. */
const where = () => { const h = location.hash.slice(1) || 'start', m = /^([a-z]+)-(\d+)$/.exec(h); return m && view[m[1]] ? [m[1], +m[2], h] : [view[h] && view[h].length === 0 ? h : 'start', 0, h] }
function render(moved = false) {
  const [name, id, h] = where()
  document.documentElement.lang = lang
  main.className = ''
  const html = view[name](id)
  if (html === null) return void location.replace('#' + (TAB[name] ?? 'start')) // запись уже удалена
  main.innerHTML = html
  if (moved) { main.classList.add('enter'); if (name === 'start') playHero(main) }
  const tab = TAB[name] ?? name, low = PARENT[tab] ?? tab
  $('#nav').innerHTML = `<div class="brand"><img src="img/logo.png" alt="">FinArs</div><button class="plus" data-do="add" aria-label="${t('w_add')}">${icon('add')}<b>${t('w_add')}</b></button>` + NAV.map(([r, i, l, wide]) => `<a href="#${r}" class="${[wide && 'wide', r === low && 'on'].filter(Boolean).join(' ')}" ${r === tab ? 'aria-current="page"' : ''}><span>${icon(i)}</span>${t(l)}</a>`).join('')
  $('#nav').classList.toggle('away', name === 'bill-new' || name === 'recap') // здесь свои кнопки внизу
  page.route = h; page.name = name; page.id = id
}
const DEEP = ['bill', 'product', 'correction'] // карточки открываются сверху, списки — там, где их оставили
addEventListener('hashchange', () => {
  scrolls[page.route] = scrollY; page.find = ''
  shutAll(); render(true); scrollTo({ top: DEEP.includes(page.name) ? 0 : scrolls[page.route] ?? 0, behavior: 'instant' }); main.focus({ preventScroll: true })
})
page.refresh = () => { const y = scrollY; render(); scrollTo({ top: y, behavior: 'instant' }) }

Object.assign(act, {
  /** Из окна Instagram или TikTok: адрес в буфер, чтобы вставить его в Safari. Не вышло — показываем сам адрес. */
  async 'copy-link'() {
    const url = location.origin + location.pathname
    try { await navigator.clipboard.writeText(url); toast(t('w_link_copied')) } catch { toast(url) }
  },
  goal: () => {
    const cur = settings('monthly_goal_amount', 0), y = thisYear(), limit = C.quarterLimit(y)
    const form = openSheet(t('goal_dialog_title'), `<p class="dim">${t('goal_dialog_message')}</p>${field('goal', 'zł', cur ? C.moneyShort(cur) : '', `inputmode="decimal" placeholder="${t('goal_dialog_hint')}"`)}<p class="orange small" data-warn></p><div class="btns"><button class="btn main" type="submit">${t('save')}</button>${cur ? `<button type="button" class="btn danger" data-do="goalRemove">${t('goal_dialog_remove')}</button>` : ''}</div>`, async f => {
      const v = number(f, 'goal')
      if (!(v > 0)) { markBad(f.elements.goal); return false }
      await change(d => setPref(d, 'settings', 'monthly_goal_amount', 'f', v)); refresh()
    })
    const warn = () => { const v = number(form, 'goal') ?? 0; $('[data-warn]', form).textContent = v * 3 > limit ? t('goal_limit_warning_text', C.moneyShort(v * 3), C.moneyShort(limit), C.moneyShort(Math.floor(limit / 3))) : '' }
    form.elements.goal.addEventListener('input', warn); warn()
  },
  goalRemove: async () => { await change(d => setPref(d, 'settings', 'monthly_goal_amount', 'f', null)); shutAll(); refresh() },
  other: () => {
    const y = thisYear()
    openSheet(t('other_income_label', y), `<p class="dim small">${t('other_income_hint')}</p>${field('other', 'zł', otherIncome(y) ? C.moneyShort(otherIncome(y)) : '', 'inputmode="decimal" placeholder="0"')}<button class="btn main" type="submit">${t('save')}</button>`, async f => {
      const v = val(f, 'other') ? number(f, 'other') : 0
      if (v === null) { markBad(f.elements.other); return false }
      await change(d => setPref(d, 'settings', 'otherIncome_' + y, 'f', v)); refresh(); toast(t('saved'))
    })
  },
  seller: () => {
    const s = seller()
    openSheet(t('w_my_data'), `${field('name', t('seller_name'), s.name, 'autocomplete="name"')}${field('street', t('seller_address_street'), s.street)}<div class="two">${field('postalCode', t('seller_address_postal'), s.postalCode)}${field('city', t('seller_address_city'), s.city)}</div>${field('nip', t('seller_nip'), s.nip, 'inputmode="numeric"')}${field('bankAccount', t('seller_bank_account'), s.bankAccount)}<button class="btn main" type="submit">${t('save')}</button>`, async f => {
      if (!val(f, 'name')) { markBad(f.elements.name); return false }
      await change(d => SELLER.forEach(k => setPref(d, 'invoice_seller_data', k, 's', val(f, k))))
      if (page.name === 'bill-new') { const box = $('#billForm section'); box.innerHTML = `<h2 class="t">${t('invoice_seller_section')}</h2><div class="between"><span>${esc([val(f, 'name'), val(f, 'city')].filter(Boolean).join(', '))}</span><button type="button" class="link" data-do="seller">${t('st_edit')}</button></div>`; $('#billForm [data-err]').hidden = true }
      else refresh()
    })
  },
  backup: async b => {
    b.disabled = true
    try {
      const at = data.web.changes, { blob } = await makeBackup(data, file)
      if (!await deliver(blob, fileName())) return
      await change(d => { d.web.lastBackup = Date.now(); d.web.changes = Math.max(d.web.changes - at, 0) - 1 }) // само сохранение копии — не изменение данных
      refresh(); toast(t('w_copy_done'))
    } catch (e) { console.error(e); toast(t('w_copy_failed')) } finally { b.disabled = false }
  },
  client: b => {
    const c = C.clients(T().entries, T().invoices).find(v => v.key === b.dataset.key)
    if (c) openSheet(c.name, `<p class="dim">${t('clients_detail_summary', C.money(c.total), c.count, C.money(c.average), dmy(c.first))}</p><div class="list">${c.sales.slice(0, 30).map(s => `<div class="item"><span class="grow"><span class="t">${esc(s.title || t('clients_sale_entry'))}</span><span class="dim small">${dmy(s.date)}${s.bill ? ' · ' + t('clients_sale_invoice') : ''}</span></span><span class="num">${zl(s.amount)}</span></div>`).join('')}</div>${c.sales.length > 30 ? `<p class="dim small">${t('clients_more', c.sales.length - 30)}</p>` : ''}<button type="button" class="btn main" data-do="clientBill" data-key="${esc(c.key)}">${t('clients_issue_invoice')}</button>`, () => {})
  },
})
const list = f => { $('[data-list]').innerHTML = f() }
Object.assign(segs, {
  kind: v => { kind = v; list(historyList) }, clientSort: v => { clientSort = v; list(clientList) },
  lang: v => { setLang(v); refresh() },
})
document.addEventListener('look', () => { applyLook(); refresh() })
const fail = e => { console.error(e); toast(t('w_storage_error')) }
document.addEventListener('click', e => {
  const s = e.target.closest('[data-seg] button')
  if (s) {
    const box = s.closest('[data-seg]'), name = box.dataset.seg, v = s.dataset.v
    for (const b of box.children) b.setAttribute('aria-pressed', b === s)
    s.dispatchEvent(new CustomEvent('seg', { bubbles: true, detail: v }))
    if (!s.closest('dialog')) segs[name]?.(v)
    return
  }
  const b = e.target.closest('[data-do]')
  if (b) Promise.resolve(act[b.dataset.do](b, e)).catch(fail)
})
document.addEventListener('input', e => {
  if (e.target.matches('[data-find]')) { page.find = e.target.value; $('[data-list]').innerHTML = { history: historyList, bills: () => billList(), clients: clientList }[page.name]() }
})
document.addEventListener('change', async e => {
  if (!e.target.matches('[data-restore]')) return
  const f = e.target.files[0]; e.target.value = ''
  if (!f) return
  let r
  try { r = await readBackup(await f.arrayBuffer()) } catch (x) { console.error(x); return toast(t('backup_invalid_file')) }
  const n = [T().entries.length, T().invoices.length]
  if (!await ask(t('w_restore_title'), t('w_restore_file', r.data.tables.entries.length, r.data.tables.invoices.length) + (n[0] + n[1] ? ' ' + t('w_restore_replace', ...n) : ''), t('w_restore_yes'), n[0] + n[1] > 0)) return
  try {
    r.data.web.lastBackup = r.created
    if (data.web.pit) r.data.web.pit = data.web.pit // в копии их нет, а стирать незачем
    await replaceAll(r.data, r.files)
    channel?.postMessage('changed'); location.hash = 'start'; applyLook(); refresh(); toast(t('cb_restored'))
  } catch (x) { fail(x) }
})
const reload = async () => { if (sheetOpen() || page.name === 'bill-new') return; const d = await loadData().catch(() => null); if (d && JSON.stringify(d.web) + d.tables.entries.length !== JSON.stringify(data.web) + T().entries.length) { setData(d); applyLook(); refresh() } }
channel?.addEventListener('message', reload)
let day = iso(Date.now())
document.addEventListener('visibilitychange', () => { if (!document.hidden) { if (day !== iso(Date.now())) { day = iso(Date.now()); if (page.name !== 'bill-new' && !sheetOpen()) refresh() } reload() } })

// ------------------------------------------------------------------ запуск
try { setData(await loadData() ?? emptyData()) } catch (e) { console.error(e); setTimeout(() => toast(t('w_storage_error')), 300) }
applyLook()
await lock()
await runRecurring().catch(e => console.error(e))
render(true)
startMesh($('#mesh'))
if (installed()) step('home') // на iPhone у иконки своя память, поэтому «открыл» там второй раз не считаем
else if (inApp()) step('inapp') // окно внутри соцсети: настоящим открытием считаем только браузер
else { step('open'); if (isPhone()) step('ios') }
if ('serviceWorker' in navigator && !inFrame() && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {})
