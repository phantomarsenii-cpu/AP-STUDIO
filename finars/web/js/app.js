// FinArs в браузере: экраны и действия. Считает core.js, хранит store.js, копия — backup.js, rachunek — bill.js.
import * as C from './core.js'
import { emptyData, loadData, saveData, file, nextId } from './store.js'
import { makeBackup, readBackup, pref, setPref, sha1, fileName } from './backup.js'
import { billHtml, renderPages, makePdf, billNumber, billFileName } from './bill.js'
import { icon } from './icons.js'
import STRINGS from './strings.js'
import { startMesh } from './mesh.js'
import { step } from './funnel.js'

// ------------------------------------------------------------------ тексты
const LANGS = { pl: 'Polski', en: 'English', ru: 'Русский', uk: 'Українська' }
const memo = { get: k => { try { return localStorage.getItem(k) } catch { return null } }, set: (k, v) => { try { localStorage.setItem(k, v) } catch { /* приватный режим */ } } }
const guessLang = () => { const l = (navigator.language || 'pl').slice(0, 2); return LANGS[l] ? l : l === 'be' ? 'ru' : 'en' }
let lang = LANGS[memo.get('finars-lang')] ? memo.get('finars-lang') : guessLang()
const fmt = (s, a) => s.replace(/%(?:(\d)\$)?[sd]/g, (_, i) => a[(i || 1) - 1]).replaceAll('%%', '%')
const t = (k, ...a) => fmt(STRINGS[lang][k], a)
const tPl = (k, ...a) => fmt(STRINGS.pl[k], a)
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
const zl = v => C.money(v) + '\u00a0zł', zls = v => C.moneyShort(v) + '\u00a0zł'
const signed = e => (e.amount < 0 !== !e.isIncome ? '\u2212' : '+') + '\u00a0' + C.money(Math.abs(e.amount)) + '\u00a0zł'
const p2 = n => String(n).padStart(2, '0')
const dmy = ms => { const d = new Date(ms); return `${p2(d.getDate())}.${p2(d.getMonth() + 1)}.${d.getFullYear()}` }
const iso = ms => { const d = new Date(ms); return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}` }
const monthName = (ms, o = { month: 'long' }) => new Intl.DateTimeFormat(lang, o).format(ms)
const cap = s => s.charAt(0).toUpperCase() + s.slice(1)
const dayName = ms => { const n = C.daysUntil(ms, Date.now()); return n === 0 ? t('w_today') : n === -1 ? t('w_yesterday') : dmy(ms) }
const PL_Q = ['sty-mar', 'kwi-cze', 'lip-wrz', 'paź-gru']
function quarterName(k, months = true) {
  const head = (lang === 'pl' ? 'K' : lang === 'en' ? 'Q' : 'К') + `${k.q} ${k.year}`
  if (!months) return head
  const m = i => monthName(+new Date(k.year, i, 1), { month: 'short' }).replace('.', '')
  return `${head} (${lang === 'pl' ? PL_Q[k.q - 1] : m(k.q * 3 - 3) + '-' + m(k.q * 3 - 1)})`
}
const daysIn = n => (n === 0 ? t('cal_days_today') : n === 1 ? t('cal_days_tomorrow') : t('cal_days_in', n))

// ------------------------------------------------------------------ данные
let data = emptyData()
const T = () => data.tables
const settings = (k, d) => pref(data, 'settings', k, d)
const otherIncome = y => settings('otherIncome_' + y, 0)
const thisYear = () => new Date().getFullYear()
const channel = 'BroadcastChannel' in self ? new BroadcastChannel('finars-web') : null
let queue = Promise.resolve()
/** Любое изменение: берём свежие данные (могла писать другая вкладка), меняем копию и сохраняем целиком или никак. */
function change(edit, files = {}) {
  const run = queue.then(async () => {
    const next = structuredClone(await loadData() ?? emptyData())
    const result = edit(next)
    next.web.changes++
    await saveData(next, files)
    data = next
    channel?.postMessage('changed')
    navigator.storage?.persist?.().catch(() => {})
    return result
  })
  queue = run.catch(() => {})
  return run
}
const linked = id => T().stock_moves.some(m => m.entryId === id) || T().orders.some(o => o.depositEntryId === id || o.saleEntryId === id)
const linkedBill = id => T().stock_moves.some(m => m.invoiceId === id)
const SELLER = ['name', 'nip', 'street', 'postalCode', 'city', 'bankAccount']
const seller = () => Object.fromEntries(SELLER.map(k => [k, pref(data, 'invoice_seller_data', k, '')]))
const recent = () => [...T().entries].sort((a, b) => b.dateMillis - a.dateMillis || b.id - a.id)
const isLate = b => b.status === 'PENDING' && b.dueDateMillis && C.daysUntil(b.dueDateMillis, Date.now()) < 0

// ------------------------------------------------------------------ окна
const $ = (s, el = document) => el.querySelector(s)
const main = $('#main'), sheet = $('#sheet'), askBox = $('#ask')
let toastTimer
function toast(text) {
  const el = $('#toast'); el.textContent = text; el.classList.add('on')
  clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('on'), 3200)
}
function ask(title, text, yes, danger = false) {
  askBox.innerHTML = `<div class="sheet"><h2 class="t">${esc(title)}</h2><p class="dim">${esc(text)}</p><div class="btns"><button class="btn ${danger ? 'danger' : 'main'}" data-yes>${esc(yes)}</button><button class="btn" data-no>${t('confirm_cancel')}</button></div></div>`
  return new Promise(done => {
    askBox.onclick = e => { if (e.target.closest('[data-yes]')) askBox.close('yes'); else if (e.target.closest('[data-no]') || e.target === askBox) askBox.close('no') }
    askBox.onclose = () => done(askBox.returnValue === 'yes')
    askBox.returnValue = 'no'; askBox.showModal()
  })
}
let dirty = false
function openSheet(title, body, onSave) {
  sheet.innerHTML = `<form class="sheet" novalidate><header><h1>${esc(title)}</h1><button type="button" class="round" data-do="closeSheet" aria-label="${t('dialog_close')}">${icon('close')}</button></header>${body}<p class="red small" data-err hidden></p></form>`
  dirty = false
  const form = $('form', sheet)
  form.oninput = () => { dirty = true }
  form.onsubmit = async e => { e.preventDefault(); const b = $('[type=submit]', form); if (!b || b.disabled) return; b.disabled = true; try { if (await onSave(form) !== false) { dirty = false; sheet.close() } } catch (x) { showError(form, x) } finally { b.disabled = false } }
  if (!sheet.open) sheet.showModal()
  sheet.scrollTop = 0
  return form
}
const showError = (form, x) => { const p = $('[data-err]', form); p.hidden = false; p.textContent = typeof x === 'string' ? x : t('w_storage_error'); if (typeof x !== 'string') console.error(x); p.scrollIntoView({ block: 'nearest' }) }
async function closeSheet() { if (!dirty || await ask(t('w_discard'), '', t('w_discard_yes'), true)) { dirty = false; sheet.close() } }
sheet.addEventListener('cancel', e => { if (e.target === sheet && dirty) { e.preventDefault(); closeSheet() } })
let downOnBackdrop = false
sheet.addEventListener('pointerdown', e => { downOnBackdrop = e.target === sheet })
sheet.addEventListener('click', e => { if (e.target === sheet && downOnBackdrop) closeSheet() })

const viewerReady = self.claude?.use?.('downloads')
/** Отдаёт файл человеку: меню «Поделиться» на телефоне, скачивание на компьютере. false — передумал. */
async function deliver(blob, name) {
  if (self.claude?.use) { // страница внутри Claude: обычное скачивание там запрещено и молча не срабатывает
    const viewer = await viewerReady
    if (!viewer) throw new Error('downloads unavailable')
    try { await viewer.save({ filename: name, data: blob }); return true } catch (e) { if (e.code === 'declined') return false; throw e }
  }
  const f = new File([blob], name, { type: blob.type })
  if (matchMedia('(pointer:coarse)').matches && navigator.canShare?.({ files: [f] })) {
    try { await navigator.share({ files: [f] }); return true } catch (e) { if (e.name === 'AbortError') return false }
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000)
  return true
}

// ------------------------------------------------------------------ части экранов
const head = (title, back = 'start') => `<header>${back ? `<a class="round" href="#${back}" aria-label="${t('w_back')}" style="margin-left:-10px">${icon('back')}</a>` : ''}<h1>${esc(title)}</h1></header>`
const bar = (percent, color) => `<div class="bar"><i style="width:${Math.min(Math.max(percent, 0), 100)}%;--c:${color}"></i></div>`
const limitColor = p => (p >= 100 ? '#F87171' : p >= 80 ? '#FBBF24' : '#60A5FA')
const entryRow = (e, withDate = true) => `<button class="item" data-do="entry" data-id="${e.id}"><span class="badge ${e.isIncome ? 'g' : 'r'}">${icon(e.isIncome ? 'trend' : 'down')}</span><span class="grow"><span class="t">${esc(e.comment || t(e.isIncome ? 'legend_income' : 'type_expense'))}</span><span class="dim small">${[withDate && dayName(e.dateMillis), esc(e.clientName)].filter(Boolean).join(' · ')}</span></span><span class="num ${e.isIncome && e.amount >= 0 ? 'green' : 'red'}">${signed(e)}</span></button>`
const field = (name, label, value = '', extra = '') => `<label class="f">${esc(label)}<input class="in" name="${name}" id="f-${name}" value="${esc(value)}" autocomplete="off" ${extra}></label>`
const segment = (name, options, cur) => `<div class="seg" role="group" data-seg="${name}">${options.map(([v, l]) => `<button type="button" data-v="${v}" aria-pressed="${v === cur}">${esc(l)}</button>`).join('')}</div>`
const isPhone = () => /iPhone|iPad/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
const installed = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true
const inFrame = () => { try { return self !== top } catch { return true } }
/** Открыто внутри Instagram, TikTok, Facebook: у них своя память, записи там легко потерять. */
const inApp = () => /Instagram|FBAN|FBAV|FB_IAB|TikTok|musical_ly|BytedanceWebview|Line\//i.test(navigator.userAgent)
const inAppCard = () => (inApp() ? `<section class="card alert full"><h2 class="t">${t('w_inapp_title')}</h2><p class="small" style="margin-top:4px">${t(isPhone() ? 'w_inapp_ios' : 'w_inapp_android')}</p><button class="btn" style="margin-top:12px" data-do="copy-link">${t('w_copy_link')}</button></section>` : '')
const installCard = () => (isPhone() && !installed() && !inFrame() && !inApp() ? `<section class="card row full"><span class="badge">${icon('add')}</span><div class="grow"><h2 class="t">${t('w_install_title')}</h2><p class="dim small">${t('w_install_ios')}</p></div></section>` : '')
const copyState = () => (data.web.lastBackup ? t('w_copy_last', dmy(data.web.lastBackup)) : t('w_copy_never'))

// ------------------------------------------------------------------ экраны
const view = {}
view.start = () => {
  const now = Date.now(), e = T().entries, y = thisYear(), s = C.yearStatus(e, y, otherIncome(y))
  const k = C.quarterStatus(e, now), f = C.forecast(e, now), x = C.exceedInfo(e, now), g = C.goalStatus(e, settings('monthly_goal_amount', 0), now)
  const empty = !e.length && !T().invoices.length
  const left = x && C.daysUntil(x.deadline, now)
  main.className = 'wide'
  return `<header><img src="img/logo.png" alt=""><h1>FinArs</h1></header>
  ${x ? `<a class="card alert full" href="#help"><p class="t red">${t('limit_exceeded_warning')}</p><p class="small">${left > 0 ? t('exceeded_deadline_left', left, dmy(x.deadline)) : left === 0 ? t('exceeded_deadline_today', dmy(x.deadline)) : t('exceeded_deadline_passed', dmy(x.deadline))}</p><p class="cyan t small" style="margin-top:8px">${t('limit_exceeded_cta')}</p></a>` : ''}
  ${inAppCard()}
  ${empty ? `<section class="card empty full"><span class="badge">${icon('trend')}</span><p>${t('w_start_hint')}</p><button class="btn main" data-do="add">${t('w_first_sale')}</button><a class="btn" href="#more">${t('cb_file_restore')}</a></section>` : ''}
  <section class="card"><p class="dim">${t('w_balance', y)}</p><p class="big">${zl(s.profit)}</p>
    <div class="three"><div><span class="dim small">${t('legend_income')}</span><b class="green">${C.money(s.income)}</b></div><div><span class="dim small">${t('type_expense')}</span><b class="red">${C.money(s.expense)}</b></div><div><span class="dim small">${t('legend_tax')}</span><b>${C.money(s.tax)}</b></div></div></section>
  <section class="card"><div class="between"><h2 class="t">${t('limits_title')}</h2><a class="link" href="#limits">${t('home_details')}</a></div>
    <div class="between" style="margin-top:6px"><span class="dim">${quarterName(k, false)}: ${t('home_limit_of', zls(k.used), zls(k.limit))}</span><b style="color:${limitColor(k.percent)}">${Math.min(k.percent, 100)}%</b></div>${bar(k.percent, limitColor(k.percent))}
    ${f ? (f.exceedDate ? `<p class="orange small">${t('limit_forecast_exceed', dmy(f.exceedDate).slice(0, 5), C.moneyShort(Math.floor(f.safeWeekly)))}</p>` : `<p class="green small">${t('home_forecast_safe', C.moneyShort(Math.floor(f.safeWeekly)))}</p>`) : ''}</section>
  <div class="two full"><button class="card" data-do="goal"><span class="row"><span class="badge o">${icon('target')}</span><span class="t small">${esc(t('goal_title', monthName(now)))}</span></span>
      <p class="t" style="font-size:21px;margin-top:10px;color:${g?.reached ? 'var(--green)' : 'var(--cyan)'}">${g ? g.percent + '%' : t('home_goal_set')}</p>${g ? bar(g.percent, g.reached ? '#34D399' : '#38BDF8') : ''}
      <p class="dim small">${g ? (g.reached ? t('goal_reached') : t('home_goal_missing', C.moneyShort(g.missing), C.moneyShort(Math.ceil(g.missing / g.daysLeft)))) : t('home_goal_none')}</p></button>
    <a class="card" href="#limits"><span class="row"><span class="badge p">${icon('piggy')}</span><span class="t small">${t('set_aside_title')}</span></span><p class="t pink" style="font-size:21px;margin-top:10px">${zls(s.tax)}</p>
      <p class="dim small">${s.freeLeft > 0 ? t('home_tax_free', C.moneyShort(Math.floor(s.freeLeft))) : t('home_tax_marginal', C.moneyShort(s.marginal))}</p></a></div>
  ${data.web.changes ? `<section class="card row full"><span class="badge">${icon('shield')}</span><div class="grow"><h2 class="t">${t('w_data_here')}</h2><p class="dim small">${t('w_unsaved', data.web.changes)}</p></div><button class="link" data-do="backup">${t('w_make_copy')}</button></section>` : ''}
  ${empty ? '' : installCard()}
  <section class="card full tight"><div class="between"><h2 class="t">${t('recent_transactions_title')}</h2>${e.length ? `<a class="link" href="#history">${t('view_all')}</a>` : ''}</div>
    <div class="list">${recent().slice(0, 4).map(v => entryRow(v)).join('') || `<p class="dim">${t('no_recent_transactions')}</p>`}</div></section>
  <div class="two full"><a class="card row" href="#clients"><span class="badge">${icon('people')}</span><span class="t">${t('clients_title')}</span></a><a class="card row" href="#history"><span class="badge">${icon('list')}</span><span class="t">${t('nav_transactions')}</span></a></div>`
}

let find = '', kind = 'all'
const match = (q, ...v) => { const s = q.trim().toLowerCase(), n = s.replace(/[\s\u00a0]/g, '').replace('.', ','); return !s || v.some(x => (typeof x === 'number' ? C.money(x).replace(/[\u00a0\u2212]/g, '').includes(n) : String(x ?? '').toLowerCase().includes(s))) }
const historyList = () => {
  const list = recent().filter(e => (kind === 'all' || e.isIncome === (kind === 'in')) && match(find, e.comment ?? '', e.clientName ?? '', e.amount))
  if (!list.length) return `<section class="card empty"><p class="dim">${T().entries.length ? t('w_nothing') : t('no_entries')}</p></section>`
  const groups = Map.groupBy ? Map.groupBy(list, e => iso(e.dateMillis).slice(0, 7)) : list.reduce((m, e) => { const k = iso(e.dateMillis).slice(0, 7); m.set(k, [...m.get(k) ?? [], e]); return m }, new Map())
  return [...groups].map(([, es]) => `<h2 class="month">${esc(cap(monthName(es[0].dateMillis, { month: 'long', year: 'numeric' })))}</h2><section class="card list">${es.map(e => entryRow(e)).join('')}</section>`).join('')
}
view.history = () => `${head(t('nav_transactions'))}<label class="search">${icon('search')}<input class="in" type="search" data-find placeholder="${t('history_search_hint')}" aria-label="${t('history_search_hint')}" value="${esc(find)}"></label>
  ${segment('kind', [['all', t('w_all')], ['in', t('legend_income')], ['out', t('legend_expense')]], kind)}<div class="stack" data-list>${historyList()}</div>`

let billKind = 'all'
const billTag = b => (b.status === 'PAID' ? `<span class="tag g">${t('invoice_status_paid')}</span>` : isLate(b) ? `<span class="tag r">${t('invoice_status_overdue')}</span>` : `<span class="tag o">${t('invoice_status_pending')}</span>`)
const billList = () => {
  const list = [...T().invoices].sort((a, b) => b.issueDateMillis - a.issueDateMillis || b.id - a.id).filter(b => (billKind === 'all' || (billKind === 'PAID') === (b.status === 'PAID')) && match(find, b.buyerName, b.serviceName, String(b.invoiceNumber), b.amount))
  if (!list.length) return `<section class="card empty"><p class="dim">${t('w_nothing')}</p></section>`
  return `<section class="card list">${list.map(b => `<a class="item" href="#bill-${b.id}"><span class="grow"><span class="t">${esc(billNumber(b))} · ${esc(b.buyerName)}</span><span class="dim small">${dmy(b.issueDateMillis)} · ${esc(b.serviceName)}</span><span style="display:block;margin-top:6px">${billTag(b)}</span></span><span class="num">${zl(b.amount)}</span></a>`).join('')}</section>`
}
view.bills = () => {
  const any = T().invoices.length
  return `${head(t('nav_invoices'), '')}${any ? `<a class="btn main" href="#bill-new">${icon('add')}${t('invoice_form_title')}</a><label class="search">${icon('search')}<input class="in" type="search" data-find placeholder="${t('invoice_search_hint')}" aria-label="${t('invoice_search_hint')}" value="${esc(find)}"></label>
  ${segment('billKind', [['all', t('invoice_status_filter_all')], ['PAID', t('invoice_status_paid')], ['PENDING', t('invoice_status_pending')]], billKind)}<div class="stack" data-list>${billList()}</div>`
    : `<section class="card empty"><span class="badge">${icon('bill')}</span><p>${t('no_invoices')}</p><p class="dim small">${t('w_bill_private')}</p><a class="btn main" href="#bill-new">${t('w_bill_first')}</a></section>`}`
}
view.bill = id => {
  const b = T().invoices.find(i => i.id === id)
  if (!b) return view.bills()
  const fixes = T().invoice_corrections.filter(c => c.originalInvoiceId === id)
  setTimeout(() => showPaper(b))
  return `${head(t('w_bill_no', billNumber(b)), 'bills')}
  <section class="card"><div class="between"><span class="t">${esc(b.buyerName)}</span><span class="num">${zl(b.amount)}</span></div><p class="dim small" style="margin:4px 0 10px">${dmy(b.issueDateMillis)} · ${esc(b.serviceName)}</p>${billTag(b)}${b.status === 'PENDING' && b.dueDateMillis ? ` <span class="dim small">${t('invoice_due_date_label')}: ${dmy(b.dueDateMillis)}</span>` : ''}
  ${fixes.map(c => `<p class="small" style="margin-top:10px">${t('correction_history_row_title', c.correctionNumber, b.invoiceNumber)}: <b class="num">${zl(c.correctedAmount)}</b></p>`).join('')}</section>
  <button class="btn main" data-do="billPdf" data-id="${id}">${t('w_bill_pdf')}</button>${b.status === 'PENDING' ? `<button class="btn" data-do="billPaid" data-id="${id}">${t('w_bill_mark_paid')}</button>` : ''}
  <div data-paper class="stack"><div class="skeleton">${t('w_bill_making')}</div></div><button class="btn danger" data-do="billDelete" data-id="${id}">${t('delete_entry')}</button>`
}

const itemRow = (i = {}) => `<div class="card stack" data-item><div class="between"><span class="dim small">${t('w_bill_item')}</span><button type="button" class="round" style="margin:-10px -10px -10px 0" data-do="itemRemove" aria-label="${t('w_remove')}">${icon('close')}</button></div>
  <input class="in" data-k="name" value="${esc(i.name ?? '')}" aria-label="${t('w_bill_item')}" autocomplete="off"><div class="two"><label class="f">${t('invoice_pdf_table_qty')}<input class="in" data-k="quantity" inputmode="decimal" value="${esc(i.quantity ?? 1)}"></label><label class="f">${t('invoice_pdf_table_price')}, zł<input class="in" data-k="unitPrice" inputmode="decimal" placeholder="0,00" value="${i.unitPrice ? C.money(i.unitPrice) : ''}"></label></div></div>`
let prefill = null
view['bill-new'] = () => {
  const s = seller(), b = prefill ?? {}; prefill = null
  const cash = C.cashUsed(T().invoices, thisYear())
  return `${head(t('invoice_form_title'), 'bills')}<form class="stack" id="billForm" novalidate><p class="dim small">${t('w_bill_private')}</p>
  <section class="card stack"><h2 class="t">${t('invoice_seller_section')}</h2>${s.name ? `<div class="between"><span>${esc([s.name, s.city].filter(Boolean).join(', '))}</span><button type="button" class="link" data-do="seller">${t('st_edit')}</button></div>` : `<button type="button" class="btn" data-do="seller">${t('w_my_data')}</button>`}</section>
  <section class="card stack"><h2 class="t">${t('invoice_buyer_section')}</h2>${field('buyerName', t('buyer_name'), b.buyerName, 'list="buyers"')}<datalist id="buyers">${buyerNames().map(n => `<option value="${esc(n)}">`).join('')}</datalist>
    <details ${b.buyerStreet || b.buyerCity ? 'open' : ''}><summary>${icon('right')}${t('w_bill_address')}</summary><div class="stack" style="margin-top:8px">${field('buyerStreet', t('seller_address_street'), b.buyerStreet)}<div class="two">${field('buyerPostalCode', t('seller_address_postal'), b.buyerPostalCode, 'inputmode="text"')}${field('buyerCity', t('seller_address_city'), b.buyerCity)}</div>${field('buyerNip', t('buyer_nip'), b.buyerNip, 'inputmode="numeric"')}</div></details></section>
  <div class="stack" data-items>${(b.items ?? [{}]).map(itemRow).join('')}</div><button type="button" class="btn" data-do="itemAdd">${t('add_invoice_item_row')}</button>
  <section class="card stack"><h2 class="t">${t('payment_method_label')}</h2>${segment('method', [['CASH', t('payment_method_cash')], ['TRANSFER', t('payment_method_transfer')], ['BLIK', t('payment_method_blik')]], b.paymentMethod ?? 'CASH')}
    <label class="check"><input type="checkbox" name="paid" id="f-paid" checked>${t('invoice_paid_switch_label')}</label><div data-due hidden>${field('due', t('invoice_due_date_label'), iso(Date.now() + 7 * C.DAY), 'type="date"')}</div>${field('sold', t('w_bill_date'), iso(Date.now()), `type="date" max="${iso(Date.now())}"`)}
    ${cash > C.CASH_LIMIT ? `<p class="red small">${t('cash_limit_exceeded_warning')}</p>` : cash >= C.CASH_LIMIT * 0.8 ? `<p class="orange small">${t('cash_limit_warning')}</p>` : ''}</section>
  <p class="t" data-total>${t('invoice_total_label', '0,00')}</p><p class="red small" data-err hidden></p><button class="btn main" type="submit">${t('w_bill_create')}</button></form>`
}
const buyerNames = () => [...new Set([...T().contractors.map(c => c.name), ...C.clients(T().entries, T().invoices).map(c => c.name)])].filter(Boolean)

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
  <section class="card"><h2 class="t">${t({ free: 'limit_bracket_title_tax_free', 12: 'limit_bracket_title_rate12', 32: 'limit_bracket_title_rate32' }[b.stage])}</h2><p class="big" style="margin-top:6px">${zl(s.base)}</p>${bar(b.limit ? b.cur / b.limit * 100 : 100, '#A78BFA')}<p class="small dim">${s.tax > 0 ? `${t('legend_tax')}: ${zl(s.tax)}. ` : t('set_aside_zero') + '. '}${s.freeLeft > 0 ? t('home_tax_free', C.moneyShort(Math.floor(s.freeLeft))) : t('home_tax_marginal', C.moneyShort(s.marginal))}</p>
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

let period = { kind: 'month', shift: 0 }
function periodRange() {
  const n = new Date(), y = n.getFullYear(), m = n.getMonth()
  if (period.kind === 'year') { const r = C.yearRange(y + period.shift); return { ...r, year: y + period.shift, name: String(y + period.shift) } }
  if (period.kind === 'quarter') { const q = C.quarterOf(+new Date(y, m + period.shift * 3, 1)); return { ...q, name: quarterName(q) } }
  const r = C.monthRange(y, m + period.shift); return { ...r, name: cap(monthName(r.from, { month: 'long', year: 'numeric' })) }
}
view.reports = () => {
  const r = periodRange(), list = C.between(T().entries, r.from, r.to), s = C.totals(list), tax = C.taxOf(s.profit, period.kind === 'year' ? otherIncome(r.year) : 0)
  const row = (name, v, color) => `<div><div class="between"><span class="dim">${name}</span><b class="num">${zl(v)}</b></div>${bar(v / Math.max(s.income, s.expense, 1) * 100, color)}</div>`
  const steps = []
  if (period.kind === 'month') for (let d = new Date(r.from), i = 0; +d < r.to; d.setDate(d.getDate() + 7), i++) steps.push({ from: +d, to: Math.min(+new Date(d.getFullYear(), d.getMonth(), d.getDate() + 7), r.to), name: `${d.getDate()}–${Math.min(d.getDate() + 6, new Date(r.to - 1).getDate())}` })
  else for (let d = new Date(r.from); +d < r.to; d.setMonth(d.getMonth() + 1)) steps.push({ from: +d, to: +new Date(d.getFullYear(), d.getMonth() + 1, 1), name: monthName(+d, { month: period.kind === 'year' ? 'narrow' : 'short' }) })
  const pts = steps.map(p => ({ ...p, ...C.totals(C.between(list, p.from, p.to)) })), max = Math.max(...pts.map(p => Math.max(p.income, p.expense)), 1)
  const k = period.kind === 'quarter' ? C.quarterStatus(T().entries, r.from) : null
  return `${head(t('nav_reports'), '')}${segment('period', [['month', t('month')], ['quarter', t('w_quarter')], ['year', t('year')]], period.kind)}
  <div class="row"><button class="round" data-do="shift" data-by="-1" aria-label="${t('w_prev')}">${icon('back')}</button><h2 class="t grow" style="text-align:center">${esc(r.name)}</h2><button class="round" data-do="shift" data-by="1" aria-label="${t('w_next')}" ${period.shift >= 0 ? 'disabled style="opacity:.3"' : ''}><span style="transform:rotate(180deg)">${icon('back')}</span></button></div>
  ${list.length ? `<section class="card"><p class="dim">${t('w_profit')}</p><p class="big">${zl(s.profit - tax)}</p><p class="dim small">${t('w_sales_count', list.filter(e => e.isIncome && e.amount > 0).length)}</p></section>
  <section class="card stack" style="gap:4px">${row(t('legend_income'), s.income, '#34D399')}${row(t('legend_expense'), s.expense, '#F87171')}${row(t('legend_tax'), tax, '#A78BFA')}</section>
  ${k ? `<section class="card"><div class="between"><span class="t">${t('limits_title')}</span><b style="color:${limitColor(k.percent)}">${k.percent}%</b></div>${bar(k.percent, limitColor(k.percent))}<p class="dim small">${t('home_limit_of', zls(k.used), zls(k.limit))}</p></section>` : ''}
  <section class="card"><div class="bars" role="img" aria-label="${esc(pts.map(p => `${p.name}: +${C.money(p.income)}, -${C.money(p.expense)}`).join('; '))}">${pts.map(p => `<div><i style="height:${Math.max(p.income, 0) / max * 100}%;--c:#34D399"></i><i style="height:${Math.max(p.expense, 0) / max * 100}%;--c:#F87171"></i></div>`).join('')}</div><div class="axis">${pts.map(p => `<span>${esc(p.name)}</span>`).join('')}</div></section>`
    : `<section class="card empty"><span class="badge">${icon('chart')}</span><p class="dim">${t('w_report_empty')}</p></section>`}`
}

let clientSort = 'total'
const clientMeta = c => t('clients_meta', c.count, C.money(c.average), dmy(c.last))
const clientList = () => {
  const now = Date.now(); let all = C.clients(T().entries, T().invoices).filter(c => match(find, c.name))
  if (clientSort === 'recent') all.sort((a, b) => b.last - a.last)
  if (clientSort === 'lost') all = all.filter(c => c.count > 1 && -C.daysUntil(c.last, now) > 60).sort((a, b) => a.last - b.last)
  if (!all.length) return `<section class="card empty"><p class="dim">${clientSort === 'lost' && !find ? t('clients_lost_empty') : t('clients_search_empty')}</p></section>`
  return `<section class="card list">${all.map(c => `<button class="item" data-do="client" data-key="${esc(c.key)}"><span class="badge" style="border-radius:50%">${esc(c.name.charAt(0).toUpperCase())}</span><span class="grow"><span class="t">${esc(c.name)}</span><span class="dim small">${clientSort === 'lost' ? t('clients_lost_days', -C.daysUntil(c.last, now)) : clientMeta(c)}</span></span><span class="num green">${zl(c.total)}</span></button>`).join('')}</section>`
}
view.clients = () => {
  const all = C.clients(T().entries, T().invoices), sum = all.reduce((s, c) => s + c.total, 0), top = all.slice(0, 3).reduce((s, c) => s + c.total, 0)
  if (!all.length) return `${head(t('clients_title'))}<section class="card empty"><span class="badge">${icon('people')}</span><p class="dim">${t('w_clients_empty')}</p></section>`
  const cell = (v, l, c = '') => `<div><b class="${c}" style="font-size:22px">${v}</b><span class="dim small">${l}</span></div>`
  return `${head(t('clients_title'))}<section class="card"><div class="three" style="margin:0;padding:0;border:0">${cell(all.length, t('clients_count_label'))}${cell(all.filter(c => c.count > 1).length, t('clients_returning_label'), 'green')}${cell((sum ? Math.round(top / sum * 100) : 0) + '%', t('clients_top_share_label'), 'cyan')}</div></section>
  <label class="search">${icon('search')}<input class="in" type="search" data-find placeholder="${t('clients_search_hint')}" aria-label="${t('clients_search_hint')}" value="${esc(find)}"></label>${segment('clientSort', [['total', t('clients_sort_total')], ['recent', t('clients_sort_recent')], ['lost', t('clients_sort_lost')]], clientSort)}<div class="stack" data-list>${clientList()}</div>`
}

view.more = () => {
  const y = thisYear(), s = seller(), row = (ic, title, sub, act) => `<button class="item" data-do="${act}"><span class="badge">${icon(ic)}</span><span class="grow"><span class="t">${title}</span><span class="dim small">${sub}</span></span>${icon('right')}</button>`
  return `${head(t('nav_settings'), '')}
  <section class="card stack"><div class="row"><span class="badge">${icon('shield')}</span><div class="grow"><h2 class="t">${t('cb_file_title')}</h2><p class="dim small">${copyState()}${data.web.changes ? ` · ${t('w_unsaved', data.web.changes)}` : ''}</p></div></div><p class="dim small">${t('cb_file_text')} ${t('w_copy_how')}</p>
    <div class="two"><button class="btn main" data-do="backup">${t('cb_file_save')}</button><label class="btn">${t('cb_file_restore')}<input type="file" accept=".zip,application/zip,application/x-zip-compressed" data-restore style="position:absolute;opacity:0;width:1px;height:1px"></label></div></section>${installCard()}
  <section class="card list">${row('person', t('w_my_data'), esc(s.name) || '—', 'seller')}${row('piggy', t('other_income_label', y), zls(otherIncome(y)), 'other')}${row('target', t('goal_dialog_title'), settings('monthly_goal_amount', 0) ? zls(settings('monthly_goal_amount', 0)) : t('home_goal_set'), 'goal')}</section>
  <section class="card stack"><h2 class="t">${t('settings_menu_language')}</h2>${segment('lang', Object.entries(LANGS), lang).replace('class="seg"', 'class="seg grid"')}</section>
  <section class="card stack"><h2 class="t">${t('w_about')}</h2><p class="small orange">${t('w_trial')}</p><p class="dim small">${t('w_data_here')}. ${t('w_phone_only')}</p><a class="link" href="https://apstudiomobile.pl/finars/privacy/" target="_blank" rel="noopener">${t('settings_menu_privacy')}</a></section>`
}

// ------------------------------------------------------------------ переходы
const NAV = [['start', 'home', 'nav_start'], ['bills', 'bill', 'nav_invoices'], ['reports', 'chart', 'nav_reports'], ['more', 'settings', 'nav_settings']]
const TAB = { history: 'start', clients: 'start', limits: 'start', help: 'start', bill: 'bills', 'bill-new': 'bills' }
let route = ''
const scrolls = {}
const where = () => { const h = location.hash.slice(1) || 'start', m = /^bill-(\d+)$/.exec(h); return m ? ['bill', +m[1], h] : [view[h] && h !== 'bill' ? h : 'start', 0, h] }
function render(moved = false) {
  const [name, id, h] = where()
  document.documentElement.lang = lang
  main.className = ''
  const html = view[name](id)
  main.innerHTML = html
  if (moved) main.classList.add('enter')
  const tab = TAB[name] ?? name
  $('#nav').innerHTML = `<div class="brand"><img src="img/logo.png" alt="">FinArs</div>` + NAV.map(([r, i, l], n) => `${n === 2 ? `<button class="plus" data-do="add" aria-label="${t('w_add')}">${icon('add')}<b>${t('w_add')}</b></button>` : ''}<a href="#${r}" ${r === tab ? 'aria-current="page"' : ''}><span>${icon(i)}</span>${t(l)}</a>`).join('')
  $('#nav').classList.toggle('away', name === 'bill-new') // на форме счёта меню не закрывает кнопку
  route = h
}
addEventListener('hashchange', () => {
  scrolls[route] = scrollY; find = ''
  const back = TAB[where()[0]] === undefined || ['bills', 'limits', 'history', 'clients'].includes(where()[0])
  if (sheet.open) { dirty = false; sheet.close() }
  render(true); scrollTo({ top: back ? scrolls[route] ?? 0 : 0, behavior: 'instant' }); main.focus({ preventScroll: true })
})
const refresh = () => { const y = scrollY; render(); scrollTo({ top: y, behavior: 'instant' }) }

// ------------------------------------------------------------------ действия
const number = (form, name) => C.parseNumber(form.elements[name].value)
const val = (form, name) => form.elements[name].value.trim()
const markBad = input => { input.classList.add('bad'); input.addEventListener('input', () => input.classList.remove('bad'), { once: true }); input.focus() }
/** Дата из поля: сегодня — с текущим временем, другой день — полдень; дату не меняли — оставляем прежнюю точность. */
function pickDate(value, old) {
  if (old && value === iso(old)) return old
  if (!value || value === iso(Date.now())) return Date.now()
  const [y, m, d] = value.split('-').map(Number); return +new Date(y, m - 1, d, 12)
}
function entryForm(e, isIncome = true) {
  let income = e ? !!e.isIncome : isIncome
  const names = C.clients(T().entries, T().invoices).map(c => c.name)
  const title = () => t(e ? (income ? 'edit_income_title' : 'edit_expense_title') : income ? 'add_income' : 'add_expense')
  const form = openSheet(title(), `${segment('income', [['in', t('type_income')], ['out', t('type_expense')]], income ? 'in' : 'out')}
    <label class="f">${t('enter_amount')}, zł<input class="in amount" name="amount" id="f-amount" inputmode="decimal" autocomplete="off" placeholder="0,00" value="${e ? C.money(e.amount) : ''}"></label>
    ${field('comment', t('enter_comment'), e?.comment, `placeholder="${t('add_comment_hint')}"`)}<div data-client ${income ? '' : 'hidden'}>${field('client', t('client_label'), e?.clientName, `placeholder="${t('client_hint')}" list="names"`)}<datalist id="names">${names.map(n => `<option value="${esc(n)}">`).join('')}</datalist></div>
    ${field('date', t('entry_date_label'), iso(e?.dateMillis ?? Date.now()), 'type="date"')}<div data-photo></div>
    <div class="btns"><button class="btn main" type="submit">${t('save')}</button>${e ? `<button type="button" class="btn danger" data-do="entryDelete" data-id="${e.id}">${t('delete_entry')}</button>` : ''}</div>`, async f => {
    const amount = number(f, 'amount')
    if (!(amount > 0)) { markBad(f.elements.amount); showError(f, t('amount_invalid_toast')); return false }
    const y = thisYear(), before = C.yearStatus(T().entries, y, otherIncome(y)).tax
    await change(d => {
      const list = d.tables.entries, next = { ...(e ? list.find(v => v.id === e.id) : {}), amount: C.round2(amount), isIncome: income, comment: val(f, 'comment'), dateMillis: pickDate(f.elements.date.value, e?.dateMillis) }
      const client = income ? val(f, 'client') : ''
      if (client) next.clientName = client; else delete next.clientName
      if (e) list[list.findIndex(v => v.id === e.id)] = next; else list.push({ id: nextId(list), ...next })
    })
    const aside = C.yearStatus(T().entries, y, otherIncome(y)).tax - before
    if (!e && income) step('sale')
    refresh(); toast(e ? t('entry_updated') : income && aside >= 0.01 ? t('saved_set_aside', C.money(aside)) : t('saved'))
  })
  form.addEventListener('seg', x => { income = x.detail === 'in'; $('[data-client]', form).hidden = !income; $('h1', form).textContent = title() })
  if (e?.receiptPath) showPhoto(form, e)
  if (!e && matchMedia('(pointer:fine)').matches) form.elements.amount.focus()
}
async function showPhoto(form, e) {
  const key = data.files[e.receiptPath], b = key && await file(key), box = $('[data-photo]', form)
  if (!b || !box) return
  const url = URL.createObjectURL(new Blob([b]))
  box.innerHTML = `<p class="dim small" style="margin-bottom:6px">${t('w_receipt')}</p><img class="paper" alt="${t('w_receipt')}" src="${url}">`
  sheet.addEventListener('close', () => URL.revokeObjectURL(url), { once: true })
}
function lockedEntry(e, text, more = '') {
  const form = openSheet(t(e.isIncome ? 'legend_income' : 'type_expense'), `<p class="big ${e.isIncome && e.amount >= 0 ? 'green' : 'red'}">${signed(e)}</p><p class="t">${esc(e.comment)}</p><p class="dim">${[dmy(e.dateMillis), esc(e.clientName)].filter(Boolean).join(' · ')}</p><p class="small orange">${text}</p>${more}<div data-photo></div>`, () => {})
  if (e.receiptPath) showPhoto(form, e)
}

async function makeBillPdf(b, items, who) {
  const template = await (await fetch('img/bill.html')).text(), u = n => new URL('img/' + n, document.baseURI).href
  const logoKey = data.files.logo, logo = logoKey && await file(logoKey), logoUrl = logo ? URL.createObjectURL(new Blob([logo])) : null
  try {
    const html = billHtml(template, { bill: b, items, seller: who, t: tPl, img: { logo: logoUrl ?? u('logo_reference.png'), qr: u('qr_download.png'), top: u('wave_top.png'), left: u('wave_bottom_left.png'), right: u('wave_bottom_right.png') } })
    return makePdf(await renderPages(html), b.pdfFileName.replace(/\.pdf$/, ''))
  } finally { if (logoUrl) URL.revokeObjectURL(logoUrl) }
}
const itemsOf = id => T().invoice_items.filter(i => i.invoiceId === id)
const billBytes = async b => (data.files[b.pdfFilePath] && await file(data.files[b.pdfFilePath])) || makeBillPdf(b, itemsOf(b.id), seller())
/** Показ счёта: тот же рисунок, что в PDF. Документ с телефона показываем заново собранным. */
async function showPaper(b) {
  const box = $('[data-paper]')
  try {
    let pages = jpegs(await billBytes(b))
    if (!pages.length) pages = jpegs(await makeBillPdf(b, itemsOf(b.id), seller())) // PDF с Android хранит картинку иначе
    const urls = pages.map(j => URL.createObjectURL(new Blob([j], { type: 'image/jpeg' })))
    if (!box?.isConnected) return
    box.innerHTML = urls.map((u, i) => `<img class="paper" alt="${esc(t('w_bill_no', billNumber(b)))}${urls.length > 1 ? ', ' + (i + 1) : ''}" src="${u}">`).join('')
    await Promise.all([...box.querySelectorAll('img')].map(i => i.decode().catch(() => {}))); urls.forEach(u => URL.revokeObjectURL(u))
  } catch (e) { console.error(e); if (box) box.innerHTML = `<p class="red small">${esc(t('invoice_error_toast', e.message))}</p>` }
}
/** Страницы-картинки внутри PDF (DCTDecode): так выглядят и наши PDF, и PDF с Android. */
function jpegs(b) {
  const out = [], s = new TextDecoder('latin1').decode(b)
  for (const m of s.matchAll(/<<(?:(?!endobj|stream)[\s\S])*?\/DCTDecode(?:(?!endobj|stream)[\s\S])*?>>\s*stream\r?\n/g)) {
    const from = m.index + m[0].length, len = /\/Length (\d+)(?! \d+ R)/.exec(m[0])
    const to = len ? from + Number(len[1]) : s.indexOf('endstream', from)
    if (b[from] === 0xff && b[from + 1] === 0xd8) out.push(b.slice(from, to))
  }
  return out
}
const readItems = () => [...document.querySelectorAll('[data-item]')].map(r => { const g = k => $(`[data-k=${k}]`, r); return { row: r, name: g('name').value.trim(), quantity: C.parseNumber(g('quantity').value) ?? 1, unitPrice: C.parseNumber(g('unitPrice').value) } })
const billTotal = () => { const el = $('[data-total]'); if (el) el.textContent = t('invoice_total_label', C.money(readItems().reduce((s, i) => s + i.quantity * (i.unitPrice ?? 0), 0))) }
async function saveBill(form) {
  const s = seller(), rows = readItems().filter(i => i.name || i.unitPrice)
  if (!s.name) { showError(form, t('w_seller_first')); return act.seller() }
  const bad = !val(form, 'buyerName') ? form.elements.buyerName : !rows.length ? $('[data-k=name]') : rows.map(i => (!i.name ? 'name' : !(i.unitPrice > 0) ? 'unitPrice' : !(i.quantity > 0) ? 'quantity' : null) && $(`[data-k=${!i.name ? 'name' : !(i.unitPrice > 0) ? 'unitPrice' : 'quantity'}]`, i.row)).find(Boolean)
  if (bad) { markBad(bad); return showError(form, t('invoice_fill_required_fields')) }
  const now = Date.now(), paid = form.elements.paid.checked, nip = val(form, 'buyerNip'), items = rows.map(({ name, quantity, unitPrice }) => ({ name, quantity, unitPrice: C.round2(unitPrice) }))
  const fresh = await loadData(), bill = {
    invoiceNumber: (fresh?.tables.invoices ?? []).reduce((m, i) => Math.max(m, i.invoiceNumber), 0) + 1, issueDateMillis: now, paymentDateMillis: now, serviceDateMillis: pickDate(form.elements.sold.value),
    isPhysicalPerson: !nip, buyerName: val(form, 'buyerName'), ...(nip && { buyerNip: nip }), buyerStreet: val(form, 'buyerStreet'), buyerPostalCode: val(form, 'buyerPostalCode'), buyerCity: val(form, 'buyerCity'),
    serviceName: items.map(i => i.name).join(', '), amount: C.round2(items.reduce((x, i) => x + i.quantity * i.unitPrice, 0)), paymentMethod: $('[data-seg=method] [aria-pressed=true]').dataset.v,
    status: paid ? 'PAID' : 'PENDING', ...(!paid && { dueDateMillis: pickDate(form.elements.due.value) }), isReceipt: false,
  }
  bill.pdfFileName = billFileName(bill); bill.pdfFilePath = 'web://' + (crypto.randomUUID?.() ?? now + '-' + Math.random())
  const pdf = await makeBillPdf(bill, items, s), key = 'pdf-' + await sha1(pdf) + '.pdf'
  const id = await change(d => {
    const B = d.tables, id = nextId(B.invoices); let n = nextId(B.invoice_items)
    B.invoices.push({ id, ...bill }); B.invoice_items.push(...items.map(i => ({ id: n++, invoiceId: id, ...i })))
    B.entries.push({ id: nextId(B.entries), amount: bill.amount, isIncome: true, comment: t('invoice_income_comment', bill.invoiceNumber, bill.serviceName), dateMillis: now, invoiceId: id })
    const who = { isPhysicalPerson: !nip, name: bill.buyerName, nip, street: bill.buyerStreet, postalCode: bill.buyerPostalCode, city: bill.buyerCity, updatedAtMillis: now }
    const same = B.contractors.find(c => c.name.trim().toLowerCase() === bill.buyerName.toLowerCase())
    if (same) Object.assign(same, Object.fromEntries(Object.entries(who).filter(([, v]) => v !== ''))); else B.contractors.push({ id: nextId(B.contractors), ...who })
    d.files[bill.pdfFilePath] = key
    return id
  }, { put: { [key]: pdf } })
  step('bill')
  toast(t('invoice_generated_toast', bill.pdfFileName)); location.hash = 'bill-' + id
}

const act = {
  /** Из окна Instagram или TikTok: адрес в буфер, чтобы вставить его в Safari. Не вышло — показываем сам адрес. */
  async 'copy-link'() {
    const url = location.origin + location.pathname
    try { await navigator.clipboard.writeText(url); toast(t('w_link_copied')) } catch { toast(url) }
  },
  closeSheet, add: () => entryForm(null),
  entry: b => {
    const e = T().entries.find(v => v.id === +b.dataset.id)
    if (!e) return
    const bill = e.invoiceId ?? T().invoice_corrections.find(c => c.id === e.invoiceCorrectionId)?.originalInvoiceId
    if (e.invoiceId != null || e.invoiceCorrectionId != null) return lockedEntry(e, t('w_from_bill'), T().invoices.some(i => i.id === bill) ? `<a class="btn main" href="#bill-${bill}">${t('w_open_bill')}</a>` : '')
    if (linked(e.id)) return lockedEntry(e, t('w_linked'))
    entryForm(e)
  },
  entryDelete: async b => {
    if (!await ask(t('delete_confirm_title'), t('delete_confirm_message'), t('delete_confirm_yes'), true)) return
    const id = +b.dataset.id
    await change(d => { const e = d.tables.entries.find(v => v.id === id); d.tables.entries = d.tables.entries.filter(v => v.id !== id); if (e?.receiptPath) delete d.files[e.receiptPath] })
    dirty = false; sheet.close(); refresh(); toast(t('entry_deleted'))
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
  goalRemove: async () => { await change(d => setPref(d, 'settings', 'monthly_goal_amount', 'f', null)); dirty = false; sheet.close(); refresh() },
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
      if (route === 'bill-new') { const box = $('#billForm section'); box.innerHTML = `<h2 class="t">${t('invoice_seller_section')}</h2><div class="between"><span>${esc([val(f, 'name'), val(f, 'city')].filter(Boolean).join(', '))}</span><button type="button" class="link" data-do="seller">${t('st_edit')}</button></div>`; $('#billForm [data-err]').hidden = true }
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
  clientBill: b => {
    const c = C.clients(T().entries, T().invoices).find(v => v.key === b.dataset.key), last = c?.bill
    prefill = { buyerName: c?.name, ...(last && { buyerStreet: last.buyerStreet, buyerPostalCode: last.buyerPostalCode, buyerCity: last.buyerCity, buyerNip: last.buyerNip, paymentMethod: last.paymentMethod, items: itemsOf(last.id).map(({ name, quantity, unitPrice }) => ({ name, quantity, unitPrice })) }) }
    if (!prefill.items?.length) delete prefill.items
    sheet.close(); location.hash = 'bill-new'; setTimeout(billTotal, 50)
  },
  itemAdd: () => { const box = $('[data-items]'); if (box.children.length >= 20) return toast(t('invoice_items_limit_reached', 20)); box.insertAdjacentHTML('beforeend', itemRow()); $('[data-k=name]', box.lastElementChild).focus() },
  itemRemove: b => { const box = $('[data-items]'), row = b.closest('[data-item]'); if (box.children.length > 1) row.remove(); else row.querySelectorAll('input').forEach(i => { i.value = i.dataset.k === 'quantity' ? 1 : '' }); billTotal() },
  billPdf: async b => {
    const bill = T().invoices.find(i => i.id === +b.dataset.id); b.disabled = true
    try { await deliver(new Blob([await billBytes(bill)], { type: 'application/pdf' }), bill.pdfFileName) } catch (e) { console.error(e); toast(t('w_copy_failed')) } finally { b.disabled = false }
  },
  billPaid: async b => {
    const old = T().invoices.find(i => i.id === +b.dataset.id)
    if (!await ask(t('invoice_mark_paid_confirm_title'), t('invoice_mark_paid_confirm_message'), t('w_bill_mark_paid'))) return
    b.disabled = true
    const { dueDateMillis, ...rest } = old, paid = { ...rest, status: 'PAID', paymentDateMillis: Date.now() }, pdf = await makeBillPdf(paid, itemsOf(old.id), seller()), key = 'pdf-' + await sha1(pdf) + '.pdf', gone = data.files[old.pdfFilePath]
    await change(d => { const i = d.tables.invoices.findIndex(v => v.id === old.id); d.tables.invoices[i] = paid; d.files[paid.pdfFilePath] = key }, { put: { [key]: pdf }, drop: gone && gone !== key ? [gone] : [] })
    refresh(); toast(t('invoice_marked_paid_toast'))
  },
  billDelete: async b => {
    const id = +b.dataset.id, bill = T().invoices.find(i => i.id === id)
    if (T().invoice_corrections.some(c => c.originalInvoiceId === id)) return toast(t('w_has_correction'))
    if (linkedBill(id)) return toast(t('w_linked_bill'))
    if (!await ask(t('delete_invoice_confirm_title'), t('delete_invoice_confirm_message'), t('delete_confirm_yes'), true)) return
    const key = data.files[bill.pdfFilePath]
    await change(d => { const B = d.tables; B.invoices = B.invoices.filter(i => i.id !== id); B.invoice_items = B.invoice_items.filter(i => i.invoiceId !== id); B.entries = B.entries.filter(e => e.invoiceId !== id); delete d.files[bill.pdfFilePath] }, { drop: key ? [key] : [] })
    location.hash = 'bills'; toast(t('invoice_deleted'))
  },
  shift: b => { period.shift = Math.min(period.shift + Number(b.dataset.by), 0); refresh() },
}
const fail = e => { console.error(e); toast(t('w_storage_error')) }
document.addEventListener('click', e => {
  const s = e.target.closest('[data-seg] button')
  if (s) {
    const box = s.closest('[data-seg]'), name = box.dataset.seg, v = s.dataset.v
    for (const b of box.children) b.setAttribute('aria-pressed', b === s)
    s.dispatchEvent(new CustomEvent('seg', { bubbles: true, detail: v }))
    const list = f => { $('[data-list]').innerHTML = f() }
    if (name === 'kind') { kind = v; list(historyList) } else if (name === 'billKind') { billKind = v; list(billList) } else if (name === 'clientSort') { clientSort = v; list(clientList) }
    else if (name === 'period') { period = { kind: v, shift: 0 }; refresh() } else if (name === 'lang') { lang = v; memo.set('finars-lang', v); refresh() }
    return
  }
  const b = e.target.closest('[data-do]')
  if (b) Promise.resolve(act[b.dataset.do](b)).catch(fail)
})
document.addEventListener('input', e => {
  if (e.target.matches('[data-find]')) { find = e.target.value; $('[data-list]').innerHTML = { history: historyList, bills: billList, clients: clientList }[route]() }
  if (e.target.matches('[data-k]')) billTotal()
  if (e.target.name === 'paid') $('[data-due]').hidden = e.target.checked
  if (e.target.name === 'buyerName') { // знакомый покупатель — подставляем адрес, если поля ещё пустые
    const c = T().contractors.find(v => v.name.trim().toLowerCase() === e.target.value.trim().toLowerCase()), f = e.target.form.elements
    if (c) for (const [k, v] of [['buyerStreet', c.street], ['buyerPostalCode', c.postalCode], ['buyerCity', c.city], ['buyerNip', c.nip]]) if (v && !f[k].value) f[k].value = v
  }
})
document.addEventListener('submit', async e => {
  if (e.target.id !== 'billForm') return
  e.preventDefault()
  const b = $('[type=submit]', e.target)
  if (b.disabled) return
  b.disabled = true; b.textContent = t('w_bill_making')
  try { await saveBill(e.target) } catch (x) { console.error(x); showError(e.target, t('invoice_error_toast', x.message)) } finally { b.disabled = false; b.textContent = t('w_bill_create') }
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
    await (queue = queue.then(() => saveData(r.data, { put: r.files, clear: true })))
    data = r.data; channel?.postMessage('changed'); location.hash = 'start'; refresh(); toast(t('cb_restored'))
  } catch (x) { queue = Promise.resolve(); fail(x) }
})
const reload = async () => { if (sheet.open || route === 'bill-new') return; const d = await loadData().catch(() => null); if (d && JSON.stringify(d.web) + d.tables.entries.length !== JSON.stringify(data.web) + T().entries.length) { data = d; refresh() } }
channel?.addEventListener('message', reload)
let day = iso(Date.now())
document.addEventListener('visibilitychange', () => { if (!document.hidden) { if (day !== iso(Date.now())) { day = iso(Date.now()); if (route !== 'bill-new') refresh() } reload() } })

// ------------------------------------------------------------------ запуск
try { data = await loadData() ?? emptyData() } catch (e) { console.error(e); setTimeout(() => toast(t('w_storage_error')), 300) }
render(true)
startMesh($('#mesh'))
if (installed()) step('home') // на iPhone у иконки своя память, поэтому «открыл» там второй раз не считаем
else if (inApp()) step('inapp') // окно внутри соцсети: настоящим открытием считаем только браузер
else { step('open'); if (isPhone()) step('ios') }
if ('serviceWorker' in navigator && !inFrame() && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {})
