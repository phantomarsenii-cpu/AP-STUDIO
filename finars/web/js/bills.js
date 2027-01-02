// Счета (rachunek) и корректы: список, форма, документ. Вид документа — bill.js, правила — AddInvoiceActivity.kt и AddInvoiceCorrectionActivity.kt.
import * as C from './core.js'
import { file, loadData, nextId } from './store.js'
import { sha1 } from './backup.js'
import { billFileName, billHtml, billNumber, fixFileName, makePdf, renderPages } from './bill.js'
import { step } from './funnel.js'
import { icon } from './icons.js'
import { edit, number as qty, pretty, stockOf } from './stock.js'
import { lineSheet, pickProduct } from './shop.js'
import { $, T, TAB, act, ask, change, data, deliver, dmy, esc, field, head, isLate, iso, markBad, match, newPath, number, openSheet, page, pair, pickDate, refresh, segment, segs, seller, showError, shutAll, stock, stop, submit, t, tPl, thisYear, toast, val, view, zl } from './ui.js'

Object.assign(TAB, { bill: 'bills', 'bill-new': 'bills', correction: 'bills' })

let billKind = 'all'
const billTag = b => (b.status === 'PAID' ? `<span class="tag g">${t('invoice_status_paid')}</span>` : isLate(b) ? `<span class="tag r">${t('invoice_status_overdue')}</span>` : `<span class="tag o">${t('invoice_status_pending')}</span>`)
export const billList = () => {
  const list = [...T().invoices].sort((a, b) => b.issueDateMillis - a.issueDateMillis || b.id - a.id).filter(b => (billKind === 'all' || (billKind === 'PAID') === (b.status === 'PAID')) && match(page.find, b.buyerName, b.serviceName, String(b.invoiceNumber), b.amount))
  const lone = billKind === 'all' && !page.find ? T().invoice_corrections.filter(c => !T().invoices.some(b => b.id === c.originalInvoiceId)) : []
  if (!list.length && !lone.length) return `<section class="card empty"><p class="dim">${t('w_nothing')}</p></section>`
  return `<section class="card list">${list.map(b => `<a class="item" href="#bill-${b.id}"><span class="grow"><span class="t">${esc(billNumber(b))} · ${esc(b.buyerName)}</span><span class="dim small">${dmy(b.issueDateMillis)} · ${esc(b.serviceName)}</span><span style="display:block;margin-top:6px">${billTag(b)}</span></span><span class="num">${zl(b.amount)}</span></a>`).join('')}${lone.map(fixRow).join('')}</section>`
}
const fixRow = c => `<a class="item" href="#correction-${c.id}"><span class="grow"><span class="t">${esc(t('correction_history_row_title', c.correctionNumber, c.originalInvoiceNumber))}</span><span class="dim small">${dmy(c.issueDateMillis)} · ${esc(c.reason)}</span></span><span class="num ${c.deltaAmount < 0 ? 'red' : 'green'}">${c.deltaAmount < 0 ? '−' : '+'}${zl(Math.abs(c.deltaAmount))}</span></a>`
view.bills = () => {
  const any = T().invoices.length + T().invoice_corrections.length
  return `${head(t('nav_invoices'), '')}${any ? `<a class="btn main" href="#bill-new">${icon('add')}${t('invoice_form_title')}</a><label class="search">${icon('search')}<input class="in" type="search" data-find placeholder="${t('invoice_search_hint')}" aria-label="${t('invoice_search_hint')}" value="${esc(page.find)}"></label>
  ${segment('billKind', [['all', t('invoice_status_filter_all')], ['PAID', t('invoice_status_paid')], ['PENDING', t('invoice_status_pending')]], billKind)}<div class="stack" data-list>${billList()}</div>`
    : `<section class="card empty"><span class="badge">${icon('bill')}</span><p>${t('no_invoices')}</p><p class="dim small">${t('w_bill_private')}</p><a class="btn main" href="#bill-new">${t('w_bill_first')}</a></section>`}`
}
view.bill = id => {
  const b = T().invoices.find(i => i.id === id)
  if (!b) return null
  const fixes = T().invoice_corrections.filter(c => c.originalInvoiceId === id)
  setTimeout(() => showPaper(() => billBytes(b), () => makeBillPdf(b, itemsOf(b.id), seller()), t('w_bill_no', billNumber(b))))
  return `${head(t('w_bill_no', billNumber(b)), 'bills')}
  <section class="card"><div class="between"><span class="t">${esc(b.buyerName)}</span><span class="num">${zl(b.amount)}</span></div><p class="dim small" style="margin:4px 0 10px">${dmy(b.issueDateMillis)} · ${esc(b.serviceName)}</p>${billTag(b)}${b.status === 'PENDING' && b.dueDateMillis ? ` <span class="dim small">${t('invoice_due_date_label')}: ${dmy(b.dueDateMillis)}</span>` : ''}</section>
  ${fixes.length ? `<section class="card list">${fixes.map(fixRow).join('')}</section>` : ''}
  <button class="btn main" data-do="billPdf" data-id="${id}">${t('w_bill_pdf')}</button>${b.status === 'PENDING' ? `<button class="btn" data-do="billPaid" data-id="${id}">${t('w_bill_mark_paid')}</button>` : ''}
  <div data-paper class="stack"><div class="skeleton">${t('w_bill_making')}</div></div><button class="btn" data-do="correct" data-id="${id}">${t('correction_save_button')}</button><button class="btn danger" data-do="billDelete" data-id="${id}">${t('delete_entry')}</button>`
}
view.correction = id => {
  const c = T().invoice_corrections.find(v => v.id === id)
  if (!c) return null
  setTimeout(() => showPaper(() => fixBytes(c), null, t('correction_title')))
  return `${head(t('correction_history_row_title', c.correctionNumber, c.originalInvoiceNumber), T().invoices.some(b => b.id === c.originalInvoiceId) ? 'bill-' + c.originalInvoiceId : 'bills')}
  <section class="card">${pair(t('correction_original_amount_label'), zl(c.originalAmount))}${pair(t('correction_pdf_after_label'), zl(c.correctedAmount))}${pair(t('correction_reason_hint'), c.reason)}</section>
  <button class="btn main" data-do="fixPdf" data-id="${id}">${t('w_bill_pdf')}</button><div data-paper class="stack"><div class="skeleton">${t('w_bill_making')}</div></div><button class="btn danger" data-do="fixDelete" data-id="${id}">${t('delete_entry')}</button>`
}

const itemRow = (i = {}) => `<div class="card stack" data-item data-product="${i.productId ?? ''}"><div class="between"><span class="dim small">${t('w_bill_item')}</span><button type="button" class="round" style="margin:-10px -10px -10px 0" data-do="itemRemove" aria-label="${t('w_remove')}">${icon('close')}</button></div>
  <input class="in" data-k="name" value="${esc(i.name ?? '')}" aria-label="${t('w_bill_item')}" autocomplete="off"><div class="two"><label class="f">${t('invoice_pdf_table_qty')}<input class="in" data-k="quantity" inputmode="decimal" value="${esc(i.quantity ?? 1)}"></label><label class="f">${t('invoice_pdf_table_price')}, zł<input class="in" data-k="unitPrice" inputmode="decimal" placeholder="0,00" value="${i.unitPrice ? C.money(i.unitPrice) : ''}"></label></div><p class="small dim" data-left></p></div>`
let prefill = null
view['bill-new'] = () => {
  const s = seller(), b = prefill ?? {}; prefill = null
  const cash = C.cashUsed(T().invoices, thisYear())
  return `${head(t('invoice_form_title'), 'bills')}<form class="stack" id="billForm" novalidate><p class="dim small">${t('w_bill_private')}</p>
  <section class="card stack"><h2 class="t">${t('invoice_seller_section')}</h2>${s.name ? `<div class="between"><span>${esc([s.name, s.city].filter(Boolean).join(', '))}</span><button type="button" class="link" data-do="seller">${t('st_edit')}</button></div>` : `<button type="button" class="btn" data-do="seller">${t('w_my_data')}</button>`}</section>
  <section class="card stack"><h2 class="t">${t('invoice_buyer_section')}</h2>${field('buyerName', t('buyer_name'), b.buyerName, 'list="buyers"')}<datalist id="buyers">${buyerNames().map(n => `<option value="${esc(n)}">`).join('')}</datalist>
    <details ${b.buyerStreet || b.buyerCity ? 'open' : ''}><summary>${icon('right')}${t('w_bill_address')}</summary><div class="stack" style="margin-top:8px">${field('buyerStreet', t('seller_address_street'), b.buyerStreet)}<div class="two">${field('buyerPostalCode', t('seller_address_postal'), b.buyerPostalCode, 'inputmode="text"')}${field('buyerCity', t('seller_address_city'), b.buyerCity)}</div>${field('buyerNip', t('buyer_nip'), b.buyerNip, 'inputmode="numeric"')}</div></details></section>
  <div class="stack" data-items>${(b.items ?? [{}]).map(itemRow).join('')}</div><button type="button" class="btn" data-do="itemAdd">${t('add_invoice_item_row')}</button>${stock().goods().length ? `<button type="button" class="btn" data-do="itemStock">${icon('store')}${t('add_from_warehouse')}</button>` : ''}
  <section class="card stack"><h2 class="t">${t('payment_method_label')}</h2>${segment('method', [['CASH', t('payment_method_cash')], ['TRANSFER', t('payment_method_transfer')], ['BLIK', t('payment_method_blik')]], b.paymentMethod ?? 'CASH')}
    <label class="check"><input type="checkbox" name="paid" id="f-paid" checked>${t('invoice_paid_switch_label')}</label><div data-due hidden>${field('due', t('invoice_due_date_label'), iso(Date.now() + 7 * C.DAY), 'type="date"')}</div>${field('sold', t('w_bill_date'), iso(Date.now()), `type="date" max="${iso(Date.now())}"`)}
    ${cash > C.CASH_LIMIT ? `<p class="red small">${t('cash_limit_exceeded_warning')}</p>` : cash >= C.CASH_LIMIT * 0.8 ? `<p class="orange small">${t('cash_limit_warning')}</p>` : ''}</section>
  <p class="t" data-total>${t('invoice_total_label', '0,00')}</p><p class="red small" data-err hidden></p><button class="btn main" type="submit">${t('w_bill_create')}</button></form>`
}
const buyerNames = () => [...new Set([...T().contractors.map(c => c.name), ...C.clients(T().entries, T().invoices).map(c => c.name)])].filter(Boolean)


// ------------------------------------------------------------------ документ
async function makeBillPdf(b, items, who, correction) {
  const template = await (await fetch('img/bill.html')).text(), u = n => new URL('img/' + n, document.baseURI).href
  const logoKey = data.files.logo, logo = logoKey && await file(logoKey), logoUrl = logo ? URL.createObjectURL(new Blob([logo])) : null
  try {
    const html = billHtml(template, { bill: b, items, seller: who, t: tPl, correction, img: { logo: logoUrl ?? u('logo_reference.png'), qr: u('qr_download.png'), top: u('wave_top.png'), left: u('wave_bottom_left.png'), right: u('wave_bottom_right.png') } })
    return makePdf(await renderPages(html), (correction ?? b).pdfFileName.replace(/\.pdf$/, ''))
  } finally { if (logoUrl) URL.revokeObjectURL(logoUrl) }
}
const itemsOf = id => T().invoice_items.filter(i => i.invoiceId === id)
const billBytes = async b => (data.files[b.pdfFilePath] && await file(data.files[b.pdfFilePath])) || makeBillPdf(b, itemsOf(b.id), seller())
/** Показ счёта: тот же рисунок, что в PDF. Документ с телефона показываем заново собранным. */
async function showPaper(bytes, again, alt) {
  const box = $('[data-paper]')
  try {
    const b = await bytes(); let pages = b ? jpegs(b) : []
    if (!pages.length && again) pages = jpegs(await again()) // PDF с Android хранит картинку иначе
    const urls = pages.map(j => URL.createObjectURL(new Blob([j], { type: 'image/jpeg' })))
    if (!box?.isConnected) return
    box.innerHTML = urls.map((u, i) => `<img class="paper" alt="${esc(alt)}${urls.length > 1 ? ', ' + (i + 1) : ''}" src="${u}">`).join('')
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
const readItems = () => [...document.querySelectorAll('[data-item]')].map(r => { const g = k => $(`[data-k=${k}]`, r); return { row: r, productId: Number(r.dataset.product) || null, name: g('name').value.trim(), quantity: C.parseNumber(g('quantity').value) ?? 1, unitPrice: C.parseNumber(g('unitPrice').value) } })
function billTotal() {
  const el = $('[data-total]'), rows = el ? readItems() : []
  if (el) el.textContent = t('invoice_total_label', C.money(rows.reduce((s, i) => s + i.quantity * (i.unitPrice ?? 0), 0)))
  for (const r of rows) { // позиция со склада: сколько останется на полке
    const p = r.productId && stock().P(r.productId), left = p ? p.quantity - r.quantity : 0, el = $('[data-left]', r.row)
    el.textContent = p ? t(left < 0 ? 'st_only_in_stock' : 'sh_left', pretty(left < 0 ? p.quantity : left, p.unit)) : ''; el.className = 'small ' + (left < 0 ? 'orange' : 'dim')
  }
}
async function saveBill(form) {
  const s = seller(), rows = readItems().filter(i => i.name || i.unitPrice)
  if (!s.name) { showError(form, t('w_seller_first')); return act.seller() }
  const bad = !val(form, 'buyerName') ? form.elements.buyerName : !rows.length ? $('[data-k=name]') : rows.map(i => (!i.name ? 'name' : !(i.unitPrice > 0) ? 'unitPrice' : !(i.quantity > 0) ? 'quantity' : null) && $(`[data-k=${!i.name ? 'name' : !(i.unitPrice > 0) ? 'unitPrice' : 'quantity'}]`, i.row)).find(Boolean)
  if (bad) { markBad(bad); return showError(form, t('invoice_fill_required_fields')) }
  const now = Date.now(), paid = form.elements.paid.checked, nip = val(form, 'buyerNip'), items = rows.map(({ productId, name, quantity, unitPrice }) => ({ ...(productId && stock().P(productId) && { productId }), name, quantity, unitPrice: C.round2(unitPrice) }))
  const fresh = await loadData(), bill = {
    invoiceNumber: (fresh?.tables.invoices ?? []).reduce((m, i) => Math.max(m, i.invoiceNumber), 0) + 1, issueDateMillis: now, paymentDateMillis: now, serviceDateMillis: pickDate(form.elements.sold.value),
    isPhysicalPerson: !nip, buyerName: val(form, 'buyerName'), ...(nip && { buyerNip: nip }), buyerStreet: val(form, 'buyerStreet'), buyerPostalCode: val(form, 'buyerPostalCode'), buyerCity: val(form, 'buyerCity'),
    serviceName: items.map(i => i.name).join(', '), amount: C.round2(items.reduce((x, i) => x + i.quantity * i.unitPrice, 0)), paymentMethod: $('[data-seg=method] [aria-pressed=true]').dataset.v,
    status: paid ? 'PAID' : 'PENDING', ...(!paid && { dueDateMillis: pickDate(form.elements.due.value) }), isReceipt: false,
  }
  bill.pdfFileName = billFileName(bill); bill.pdfFilePath = newPath()
  const pdf = await makeBillPdf(bill, items, s), key = 'pdf-' + await sha1(pdf) + '.pdf'
  const id = await change(d => {
    const B = d.tables, id = Math.max(nextId(B.invoices), ...B.invoice_corrections.map(c => c.originalInvoiceId + 1)); let n = nextId(B.invoice_items)
    B.invoices.push({ id, ...bill }); B.invoice_items.push(...items.map(i => ({ id: n++, invoiceId: id, ...i })))
    B.entries.push({ id: nextId(B.entries), amount: bill.amount, isIncome: true, comment: t('invoice_income_comment', bill.invoiceNumber, bill.serviceName), dateMillis: now, invoiceId: id })
    stockOf(B).saveInvoiceSale(id, items.filter(i => i.productId).map(i => ({ productId: i.productId, quantity: i.quantity, total: i.quantity * i.unitPrice })), now)
    const who = { isPhysicalPerson: !nip, name: bill.buyerName, nip, street: bill.buyerStreet, postalCode: bill.buyerPostalCode, city: bill.buyerCity, updatedAtMillis: now }
    const same = B.contractors.find(c => c.name.trim().toLowerCase() === bill.buyerName.toLowerCase())
    if (same) Object.assign(same, Object.fromEntries(Object.entries(who).filter(([, v]) => v !== ''))); else B.contractors.push({ id: nextId(B.contractors), ...who })
    d.files[bill.pdfFilePath] = key
    return id
  }, { put: { [key]: pdf } })
  step('bill')
  toast(t('invoice_generated_toast', bill.pdfFileName)); location.hash = 'bill-' + id
}


const fixBytes = async c => data.files[c.pdfFilePath] && file(data.files[c.pdfFilePath])
/** Корректа: причина, новые суммы позиций, разница в доход и возврат товара на склад. */
function correctSheet(b) {
  const items = itemsOf(b.id), many = items.length > 1, linked = items.some(i => i.productId && stock().P(i.productId)), off = t('correction_no_items_selected_hint')
  const form = openSheet(t('correction_title'), `<p class="dim">${esc(t('correction_original_invoice_label', b.invoiceNumber, b.buyerName))}</p>${many ? `<section class="card stack"><h2 class="t">${t('correction_item_picker_hint')}</h2>${items.map((x, i) => field('now' + i, `${x.name} (${zl(x.quantity * x.unitPrice)})`, C.money(x.quantity * x.unitPrice), 'inputmode="decimal"')).join('')}</section>` : `${pair(t('correction_original_amount_label'), zl(b.amount))}${field('now', t('correction_corrected_amount_hint'), '', 'inputmode="decimal" placeholder="0,00"')}`}
    <p class="t" data-delta></p>${field('reason', t('correction_reason_hint'))}<label class="check"><span class="grow">${t('correction_apply_to_income_label')}</span><input type="checkbox" role="switch" name="income" checked></label>${linked ? `<label class="check"><span class="grow">${t('corr_return_stock')}</span><input type="checkbox" role="switch" name="back"></label>` : ''}${submit(t('correction_save_button'))}`, async f => {
    const reason = val(f, 'reason'), now = Date.now(), [corrected, changed] = read()
    if (corrected === null) return stop(f, many ? f.elements['now' + items.findIndex((_, i) => number(f, 'now' + i) === null)] : f.elements.now, t('amount_invalid_toast'))
    const delta = C.round2(corrected - b.amount)
    if (!delta) return stop(f, many ? f.elements.now0 : f.elements.now, t('correction_zero_delta_error'))
    if (!reason) return stop(f, f.elements.reason, t('correction_reason_required_error'))
    const c = { originalInvoiceId: b.id, originalInvoiceNumber: b.invoiceNumber, correctionNumber: T().invoice_corrections.reduce((m, x) => Math.max(m, x.correctionNumber), 0) + 1, issueDateMillis: now, reason, originalAmount: b.amount, correctedAmount: corrected, deltaAmount: delta, appliedToIncome: f.elements.income.checked }
    c.pdfFileName = fixFileName(c); c.pdfFilePath = newPath()
    const pdf = await makeBillPdf(b, items, seller(), { ...c, changed }), key = 'pdf-' + await sha1(pdf) + '.pdf', old = (b.pdfFileName || '').startsWith('Faktura_')
    const back = !f.elements.back?.checked ? [] : items.flatMap((x, i) => {
      const was = x.quantity * x.unitPrice, is = many ? changed.get(i) ?? was : b.amount > 0 ? was * corrected / b.amount : was
      if (!x.productId || was <= 0 || is >= was) return []
      const q = x.quantity * (was - is) / was, n = Number.isInteger(x.quantity) ? Math.round(q) : q
      return n > 0 ? [{ productId: x.productId, quantity: n, total: n * x.unitPrice }] : []
    })
    const id = await change(d => {
      const B = d.tables, id = nextId(B.invoice_corrections)
      B.invoice_corrections.push({ id, ...c }); d.files[c.pdfFilePath] = key
      if (back.length) stockOf(B).saveReturn(id, b.id, back, now)
      if (c.appliedToIncome) B.entries.push({ id: nextId(B.entries), amount: delta, isIncome: true, comment: `${t(old ? 'correction_pdf_title' : 'bill_correction_title')} ${c.correctionNumber} — ${t(old ? 'correction_pdf_to_invoice' : 'bill_correction_to')} ${b.invoiceNumber}`, dateMillis: now, invoiceCorrectionId: id })
      return id
    }, { put: { [key]: pdf } })
    toast(t('correction_saved_toast')); shutAll(); location.hash = 'correction-' + id
  })
  const read = () => {
    if (!many) return [number(form, 'now'), new Map()]
    const changed = new Map(); let sum = b.amount
    for (const [i, x] of items.entries()) { const v = number(form, 'now' + i), was = C.round2(x.quantity * x.unitPrice); if (v === null) return [null, changed]; if (v !== was) { changed.set(i, v); sum += v - was } }
    return [C.round2(sum), changed]
  }
  const show = () => { const [v] = read(), p = $('[data-delta]', form), d = v === null ? 0 : C.round2(v - b.amount); p.textContent = d ? `${t('correction_pdf_delta_label')}: ${d > 0 ? '+' : '−'}${zl(Math.abs(d))}` : many ? off : ''; p.className = d < 0 ? 't red' : d > 0 ? 't green' : 'small dim' }
  form.addEventListener('input', show); show()
}

Object.assign(act, {
  clientBill: b => {
    const c = C.clients(T().entries, T().invoices).find(v => v.key === b.dataset.key), last = c?.bill
    prefill = { buyerName: c?.name, ...(last && { buyerStreet: last.buyerStreet, buyerPostalCode: last.buyerPostalCode, buyerCity: last.buyerCity, buyerNip: last.buyerNip, paymentMethod: last.paymentMethod, items: itemsOf(last.id).map(({ productId, name, quantity, unitPrice }) => ({ productId, name, quantity, unitPrice })) }) }
    if (!prefill.items?.length) delete prefill.items
    shutAll(); location.hash = 'bill-new'; setTimeout(billTotal, 50)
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
    if (!await ask(t('delete_invoice_confirm_title'), t('delete_invoice_confirm_message'), t('delete_confirm_yes'), true)) return
    const key = data.files[bill.pdfFilePath]
    await change(d => { const B = d.tables; B.invoices = B.invoices.filter(i => i.id !== id); B.invoice_items = B.invoice_items.filter(i => i.invoiceId !== id); B.entries = B.entries.filter(e => e.invoiceId !== id); stockOf(B).onInvoiceDeleted(id); delete d.files[bill.pdfFilePath] }, { drop: key ? [key] : [] })
    location.hash = 'bills'; toast(t('invoice_deleted'))
  },
  itemStock: async () => {
    const p = await pickProduct('goods', t('st_entry_pick')), l = p && await lineSheet(p, { sale: true, title: p.name })
    if (!l) return
    const box = $('[data-items]'), free = [...box.children].find(r => !$('[data-k=name]', r).value && !$('[data-k=unitPrice]', r).value)
    if (!free && box.children.length >= 20) return toast(t('invoice_items_limit_reached', 20))
    const html = itemRow({ productId: p.id, name: p.name, quantity: edit(l.quantity), unitPrice: C.round2(l.total / l.quantity) })
    if (free) free.outerHTML = html; else box.insertAdjacentHTML('beforeend', html)
    billTotal()
  },
  correct: b => correctSheet(T().invoices.find(i => i.id === +b.dataset.id)),
  fixPdf: async b => {
    const c = T().invoice_corrections.find(v => v.id === +b.dataset.id), bytes = await fixBytes(c)
    if (bytes) await deliver(new Blob([bytes], { type: 'application/pdf' }), c.pdfFileName); else toast(t('w_nothing'))
  },
  fixDelete: async b => {
    if (!await ask(t('delete_correction_confirm_title'), t('delete_correction_confirm_message'), t('delete_confirm_yes'), true)) return
    const c = T().invoice_corrections.find(v => v.id === +b.dataset.id), key = data.files[c.pdfFilePath]
    await change(d => { d.tables.invoice_corrections = d.tables.invoice_corrections.filter(v => v.id !== c.id); stockOf(d.tables).onCorrectionDeleted(c.id); delete d.files[c.pdfFilePath] }, { drop: key ? [key] : [] })
    location.hash = T().invoices.some(i => i.id === c.originalInvoiceId) ? 'bill-' + c.originalInvoiceId : 'bills'; toast(t('correction_deleted'))
  },
})
segs.billKind = v => { billKind = v; $('[data-list]').innerHTML = billList() }
document.addEventListener('input', e => {
  if (!e.target.closest('#billForm')) return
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
