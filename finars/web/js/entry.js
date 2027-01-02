// Запись прихода или расхода: категория, товары со склада, фото чека, повтор каждый месяц, голос (AddEntryActivity.kt).
import * as C from './core.js'
import { file, nextId } from './store.js'
import { sha1 } from './backup.js'
import { step } from './funnel.js'
import { icon } from './icons.js'
import { describe, number as qty, pretty, round2, stockOf } from './stock.js'
import { free, limitText, lineRows, lineSheet, pickProduct, soldSummary, withAside } from './shop.js'
import { $, CATS, T, act, ask, change, data, dmy, esc, field, iso, lang, limitNow, note, number, onSeg, openSheet, pickDate, pickPhoto, refresh, segment, shutAll, signed, splitComment, stock, stop, t, toast, topSheet, val, zl } from './ui.js'
import { matchProduct, parseVoice } from './voice.js'

const Speech = self.SpeechRecognition ?? self.webkitSpeechRecognition
/** @param o { isIncome, receipt } — для новой записи */
function entryForm(e, { isIncome = true, receipt = false } = {}) {
  let income = e ? !!e.isIncome : isIncome, photo = null, dropPhoto = false, typed = !!e, [cat, rest, label] = splitComment(e?.comment ?? '')
  const s = stock(), moves = e ? s.ofEntry(e.id) : [], orderId = moves.find(m => m.orderId != null)?.orderId
  let lines = moves.filter(m => s.P(m.productId)).map(m => { const q = Math.abs(m.quantity); return { p: s.P(m.productId), quantity: q, total: round2(q * (m.type === 'PURCHASE' ? m.unitCost : m.unitPrice)) } })
  const had = lines.length > 0, names = [...new Set([...C.clients(T().entries, T().invoices).map(c => c.name), ...T().contractors.map(c => c.name)])].filter(Boolean)
  const title = () => t(e ? (income ? 'edit_income_title' : 'edit_expense_title') : income ? 'add_income' : 'add_expense')
  const form = openSheet(title(), `${segment('income', [['in', t('type_income')], ['out', t('type_expense')]], income ? 'in' : 'out')}
    <div class="amountbox"><label class="f">${t('enter_amount')}, zł<input class="in amount" name="amount" inputmode="decimal" autocomplete="off" placeholder="0,00" value="${e ? C.money(e.amount) : ''}"></label>${Speech && !e ? `<button type="button" class="round mic" data-voice aria-label="${t('voice_button')}" title="${t('voice_button')}">${icon('mic')}</button>` : ''}</div>
    <p class="small" data-limit hidden></p>
    <section class="card tight" data-stock><h2 class="t"></h2><div class="list"></div><button type="button" class="link" data-addline style="margin:0"></button></section>
    <div class="f">${t('category_label')}<div class="chips" data-cats></div></div>
    ${field('comment', t('enter_comment'), rest, `placeholder="${t('add_comment_hint')}"`)}
    <div data-client>${field('client', t('client_label'), e?.clientName, `placeholder="${t('client_hint')}" list="names"`)}<datalist id="names">${names.map(n => `<option value="${esc(n)}">`).join('')}</datalist></div>
    ${field('date', t('entry_date_label'), iso(e?.dateMillis ?? Date.now()), 'type="date"')}
    <div data-photo></div>
    ${e ? '' : `<label class="check"><span class="grow">${t('recurring_switch_label')}</span><input type="checkbox" name="recurring" role="switch"></label>`}
    <div class="btns"><button class="btn main" type="submit">${t('save')}</button>${e ? `<button type="button" class="btn danger" data-do="entryDelete" data-id="${e.id}">${t('delete_entry')}</button>` : ''}</div>`, async f => {
    const amount = number(f, 'amount'), at = pickDate(val(f, 'date'), e?.dateMillis), text = val(f, 'comment') || describe(lines.map(l => [l.p.name, l.quantity])), client = income ? val(f, 'client') : ''
    if (!(amount > 0)) return stop(f, f.elements.amount, t('amount_invalid_toast'))
    const repeat = !e && f.elements.recurring.checked, comment = [label, text].filter(Boolean).join(' — '), key = photo && 'img-' + await sha1(photo) + '.jpg', oldKey = data.files[e?.receiptPath], gone = (photo || dropPhoto) && oldKey && oldKey !== key && free(oldKey, e.receiptPath)
    const [sold, aside] = await withAside(() => change(d => {
      const B = d.tables, k = stockOf(B), id = e?.id ?? nextId(B.entries), was = B.entries.find(v => v.id === id), next = { ...was, id, amount: C.round2(amount), isIncome: income, comment, dateMillis: at }
      if (client) next.clientName = client; else delete next.clientName
      if ((photo || dropPhoto) && was?.receiptPath) { delete d.files[was.receiptPath]; delete next.receiptPath }
      if (key) { next.receiptPath = `web://receipts/${iso(at)}_${income ? 'INCOME' : 'EXPENSE'}_${amount.toFixed(2)}PLN_${id}.jpg`; d.files[next.receiptPath] = key }
      if (was) B.entries[B.entries.indexOf(was)] = next; else B.entries.push(next)
      if (repeat) { const n = new Date(at), day = Math.min(n.getDate(), 28); B.recurring_entries.push({ id: nextId(B.recurring_entries), amount: next.amount, isIncome: income, comment, dayOfMonth: day, nextRunMillis: +new Date(n.getFullYear(), n.getMonth() + 1, day, 12), active: true }) }
      if (!lines.length && !had) return null
      if (had && !!was.isIncome !== income) k.ofEntry(id).length && k.saveEntrySale(id, [], at) // тип поменяли: прежние движения вернуть
      if (!income) { k.saveEntryPurchase(id, lines.map(l => ({ productId: l.p.id, quantity: l.quantity, total: l.total })), at); return null }
      // Скидка раскладывается на товары поровну; доплата (например, за доставку) — не цена товара.
      const sum = lines.reduce((x, l) => x + l.total, 0), share = orderId == null && sum > 0 && amount < sum ? amount / sum : 1
      const r = k.saveEntrySale(id, lines.map(l => ({ productId: l.p.id, quantity: l.quantity, total: l.total * share })), at, orderId)
      if (!lines.length) return null
      const revenue = orderId == null ? amount : r.revenue
      return { revenue, cost: r.cost, earned: revenue - r.cost }
    }, { put: key ? { [key]: photo } : {}, drop: gone ? [oldKey] : [] }))
    if (!e && income) step('sale')
    refresh()
    if (sold && !e) return void setTimeout(() => soldSummary(sold, aside))
    toast(e ? t('entry_updated') : !income && lines.length ? t('st_entry_stocked', lines.map(l => `${l.p.name} +${pretty(l.quantity, l.p.unit)}`).join(', ')) : income && aside >= 0.01 ? t('saved_set_aside', C.money(aside)) : t('saved'))
  })
  const box = topSheet(), total = () => round2(lines.reduce((x, l) => x + l.total, 0)), stockBox = $('[data-stock]', form)
  const limit = () => {
    const p = $('[data-limit]', form), a = number(form, 'amount') ?? 0, l = limitNow(pickDate(val(form, 'date'), e?.dateMillis), e?.id), [text, cls] = limitText(l, a)
    p.hidden = !income || a <= 0; p.textContent = text; p.className = 'small ' + cls
  }
  const draw = () => {
    $('h1', form).textContent = title(); $('[data-client]', form).hidden = !income
    stockBox.hidden = !lines.length && !T().products.length && !receipt
    $('h2', stockBox).textContent = t(income ? 'st_entry_sold' : 'st_entry_bought'); $('[data-addline]', stockBox).textContent = t(lines.length ? 'st_entry_more' : 'st_entry_pick')
    $('.list', stockBox).innerHTML = lineRows(lines.map(l => [l.p.name, income ? `${qty(l.quantity)} × ${zl(l.total / l.quantity)}` : pretty(l.quantity, l.p.unit), l.total]))
    $('[data-cats]', form).innerHTML = CATS.filter(c => c.income === income || c.id === 'other').map(c => `<button type="button" data-cat="${c.id}" aria-pressed="${c.id === cat}">${icon(c.icon)}${t(c.key)}</button>`).join('')
    const img = $('[data-photo]', form), has = photo || (e?.receiptPath && data.files[e.receiptPath] && !dropPhoto)
    img.hidden = income && !has
    img.innerHTML = has ? `<div class="between"><p class="dim small">${t('w_receipt')}</p><button type="button" class="link" data-photodel>${t('delete_entry')}</button></div><img class="paper" alt="${t('w_receipt')}">` : `<button type="button" class="btn" data-photoadd>${icon('camera')}${t('w_receipt_add')}</button>`
    if (has) showPhoto($('img', img), photo, e, box)
    limit()
  }
  const setLines = next => { lines = next; box.dirty = true; if (!cat && lines.length) { cat = income ? 'sale' : 'materials'; label = t(CATS.find(c => c.id === cat).key) } if (!typed && lines.length) form.elements.amount.value = C.money(total()); draw() }
  const pick = async () => {
    const p = await pickProduct(income ? 'goods' : 'all', t('st_entry_pick')), l = p && await lineSheet(p, { sale: income, title: p.name })
    if (l) setLines([...lines, { p, ...l }])
  }
  onSeg(form, 'income', v => { if (income === (v === 'in')) return; income = v === 'in'; lines = []; if (cat !== 'other') cat = label = null; box.dirty = true; draw() })
  form.elements.amount.addEventListener('input', () => { typed = val(form, 'amount') !== ''; limit() }); form.elements.date.addEventListener('input', limit)
  form.addEventListener('click', async ev => {
    const b = ev.target.closest('[data-addline],[data-del],[data-line],[data-cat],[data-photoadd],[data-photodel],[data-voice]')
    if (!b) return
    const k = b.dataset
    if (k.addline !== undefined) await pick()
    else if (k.del) setLines(lines.filter((_, i) => i !== +k.del))
    else if (k.line) { const o = lines[+k.line], l = await lineSheet(o.p, { sale: income, title: o.p.name, quantity: o.quantity, total: o.total, ok: t('save') }); if (l) setLines(lines.map(x => (x === o ? { ...o, ...l } : x))) }
    else if (k.cat) { const on = cat !== k.cat; cat = on ? k.cat : null; label = on ? t(CATS.find(c => c.id === cat).key) : null; box.dirty = true; draw() }
    else if (k.photoadd !== undefined) { try { photo = await pickPhoto() ?? photo } catch { return toast(t('ph_failed')) } if (photo) { dropPhoto = false; box.dirty = true; draw() } }
    else if (k.photodel !== undefined) { photo = null; dropPhoto = true; box.dirty = true; draw() }
    else if (k.voice !== undefined) listen(b, text => {
      const r = parseVoice(text)
      if (r.isIncome !== null && r.isIncome !== income) { income = r.isIncome; lines = []; cat = label = null; for (const x of form.querySelectorAll('[data-seg=income] button')) x.setAttribute('aria-pressed', (x.dataset.v === 'in') === income) }
      if (r.amount !== null) { form.elements.amount.value = C.money(r.amount); typed = true }
      if (r.dayOffset !== null) { const d = new Date(); d.setDate(d.getDate() + r.dayOffset); form.elements.date.value = iso(d) }
      if (income && r.client) form.elements.client.value = r.client
      if (r.description) form.elements.comment.value = r.description
      const p = r.description && !lines.length ? matchProduct(r.description, T().products.filter(x => !income || !x.isMaterial)) : null, q = r.quantity ?? 1, sum = r.amount ?? (income && p ? round2(q * p.priceSell) : null)
      if (p && sum !== null) setLines([{ p, quantity: q, total: sum }]); else { box.dirty = true; draw() }
      toast(r.amount !== null ? t('voice_recognized', text) : t('voice_no_amount', text))
    })
  })
  draw()
  if (!e && !receipt && matchMedia('(pointer:fine)').matches) form.elements.amount.focus()
  return form
}
async function showPhoto(img, bytes, e, box) {
  const b = bytes ?? await file(data.files[e.receiptPath])
  if (!b || !img.isConnected) return
  img.src = URL.createObjectURL(new Blob([b]))
  box.addEventListener('gone', () => URL.revokeObjectURL(img.src), { once: true })
}
/** Речь распознаёт сам браузер; FinArs получает уже текст и никуда его не отправляет. */
function listen(b, got) {
  if (b.classList.contains('on')) return
  const r = new Speech(); let text = ''
  r.lang = { pl: 'pl-PL', en: 'en-US', ru: 'ru-RU', uk: 'uk-UA' }[lang]; r.interimResults = false; r.maxAlternatives = 1
  r.onresult = e => { text = e.results[0][0].transcript }
  r.onerror = e => { if (e.error !== 'aborted') toast(t(e.error === 'no-speech' ? 'w_voice_silence' : 'w_voice_denied')) }
  r.onend = () => { b.classList.remove('on'); if (text) got(text) }
  b.classList.add('on'); toast(t('voice_prompt'))
  try { r.start() } catch { b.classList.remove('on'); toast(t('w_voice_denied')) }
}
function lockedEntry(e, more) {
  const form = openSheet(t(e.isIncome ? 'legend_income' : 'type_expense'), `<p class="big ${e.isIncome && e.amount >= 0 ? 'green' : 'red'}">${signed(e)}</p><p class="t">${esc(e.comment)}</p><p class="dim">${[dmy(e.dateMillis), esc(e.clientName)].filter(Boolean).join(' · ')}</p>${note(t('w_from_bill'), 'orange')}${more}<img class="paper" alt="${t('w_receipt')}" hidden>`, () => {})
  if (data.files[e.receiptPath]) { const img = $('img', form); img.hidden = false; showPhoto(img, null, e, topSheet()) }
}
/** Повторяющиеся записи, срок которых пришёл: обычные записи с датой срока, срок — на месяц вперёд. */
export async function runRecurring(now = Date.now()) {
  if (!T().recurring_entries.some(r => r.active && r.nextRunMillis <= now)) return
  await change(d => {
    for (const r of d.tables.recurring_entries) for (let i = 0; r.active && r.nextRunMillis <= now && i < 120; i++) {
      d.tables.entries.push({ id: nextId(d.tables.entries), amount: r.amount, isIncome: !!r.isIncome, comment: r.comment ?? '', dateMillis: r.nextRunMillis })
      const n = new Date(r.nextRunMillis); r.nextRunMillis = +new Date(n.getFullYear(), n.getMonth() + 1, Math.min(Math.max(r.dayOfMonth, 1), 28), 12)
    }
  })
  toast(t('w_repeat_done'))
}

Object.assign(act, {
  add: () => entryForm(null),
  receiptNew: () => { const f = entryForm(null, { isIncome: false, receipt: true }); $('[data-photoadd]', f).click() },
  entry: b => {
    const e = T().entries.find(v => v.id === +b.dataset.id)
    if (!e) return
    const fix = T().invoice_corrections.find(c => c.id === e.invoiceCorrectionId), at = T().invoices.some(i => i.id === e.invoiceId) ? 'bill-' + e.invoiceId : fix && 'correction-' + fix.id
    if (at) return lockedEntry(e, `<a class="btn main" href="#${at}">${t('w_open_bill')}</a>`)
    entryForm(e)
  },
  entryDelete: async b => {
    if (!await ask(t('delete_confirm_title'), t('delete_confirm_message'), t('delete_confirm_yes'), true)) return
    const id = +b.dataset.id, path = T().entries.find(v => v.id === id)?.receiptPath, key = data.files[path]
    await change(d => { const B = d.tables; B.entries = B.entries.filter(v => v.id !== id); stockOf(B).onEntryDeleted(id); delete d.files[path] }, { drop: key && free(key, path) ? [key] : [] })
    shutAll(); refresh(); toast(t('entry_deleted'))
  },
  repeats: () => {
    const rows = () => T().recurring_entries.filter(r => r.active).map(r => `<div class="item"><span class="grow"><span class="t">${esc(r.comment || t(r.isIncome ? 'legend_income' : 'type_expense'))}</span><span class="dim small">${t('w_repeat_next', dmy(r.nextRunMillis))}</span></span><span class="num ${r.isIncome ? 'green' : 'red'}">${signed(r)}</span><button type="button" class="round" data-off="${r.id}" aria-label="${t('delete_entry')}">${icon('close')}</button></div>`).join('') || note(t('w_repeat_none'))
    const form = openSheet(t('w_repeat'), `<div class="list">${rows()}</div>`, () => {})
    form.addEventListener('click', async ev => { const o = ev.target.closest('[data-off]'); if (o && await ask(t('delete_confirm_title'), t('w_repeat_off'), t('delete_confirm_yes'), true)) { await change(d => { d.tables.recurring_entries = d.tables.recurring_entries.filter(r => r.id !== +o.dataset.off) }); $('.list', form).innerHTML = rows(); refresh() } })
  },
})
