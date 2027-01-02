// Инвентаризация: посчитать, что на полке, сохранить разницу и отчёт PDF (InventoryActivity.kt, InventoryPdfGenerator.kt).
import * as C from './core.js'
import { file, nextId } from './store.js'
import { sha1 } from './backup.js'
import { icon } from './icons.js'
import { EPS, clean, edit, number as qty, pretty, stockOf } from './stock.js'
import { INK, ink, paper } from './paper.js'
import { $, T, act, ask, change, data, deliver, dmy, empty, esc, head, match, note, openSheet, p2, pair, refresh, shutAll, t, thumb, toast, topSheet, view, zl } from './ui.js'

const signed = v => (v > EPS ? '+' : '') + qty(v)
const sessions = () => [...T().inventory_sessions].sort((a, b) => b.dateMillis - a.dateMillis || b.id - a.id)
view.count = () => `${head(t('inventory_title'), 'stock')}<button class="btn main" data-do="countNew">${t('w_count_start')}</button>
  ${sessions().length ? `<h2 class="month">${t('inventory_history_title')}</h2><section class="card list">${sessions().map(s => `<button class="item" data-do="countOpen" data-id="${s.id}"><span class="badge">${icon('clipboard')}</span><span class="grow"><span class="t">${t('inventory_session_number', s.number)}</span><span class="dim small">${dmy(s.dateMillis)} · ${t('inventory_session_meta', s.totalProducts, s.changedProducts)}</span></span><span class="num ${s.diffValueNet < 0 ? 'red' : s.diffValueNet > 0 ? 'green' : 'dim'}">${zl(s.diffValueNet)}</span></button>`).join('')}</section>` : empty('clipboard', t('inventory_history_empty'))}`

const fileOf = (number, ms) => { const d = new Date(ms); return `Inwentaryzacja_${String(number).padStart(3, '0')}_${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}_${p2(d.getHours())}${p2(d.getMinutes())}.pdf` }
/** rows: [{ name, unit, before, after, net, sell }] */
function countPdf(number, ms, rows) {
  const d = paper(48), w = [148, 42, 44, 44, 46, 86, 89], st = ink(9.5), h = ink(8.5, INK.navy, true), tone = v => ink(9.5, v > 0 ? INK.up : v < 0 ? INK.down : INK.navy), sum = k => C.round2(rows.reduce((s, r) => s + (r.after - r.before) * r[k], 0)), at = new Date(ms)
  d.line(t('inventory_pdf_title', number), ink(20, INK.navy, true), 28)
  d.line(`${t('inventory_pdf_date')}: ${dmy(ms)} ${p2(at.getHours())}:${p2(at.getMinutes())}`, ink(9, '#555555'), 20)
  const top = () => d.row(['product', 'unit', 'before', 'after', 'diff'].map((k, i) => ({ text: t({ product: 'inventory_pdf_col_product', unit: 'inventory_pdf_col_unit', before: 'inventory_pdf_col_before', after: 'inventory_pdf_col_after', diff: 'inventory_pdf_col_diff' }[k]), w: w[i], st: h })).concat([{ text: t('inventory_pdf_col_diff_value'), w: w[5], st: h, right: true }, { text: t('inventory_pdf_col_diff_value_sell'), w: w[6], st: h, right: true }]), { bg: INK.head, pad: 4 })
  top()
  rows.forEach((r, i) => { const x = clean(r.after - r.before), c = tone(x); d.row([{ text: r.name, w: w[0], st }, { text: r.unit, w: w[1], st }, { text: qty(r.before), w: w[2], st }, { text: qty(r.after), w: w[3], st }, { text: signed(x), w: w[4], st: c }, { text: zl(x * r.net), w: w[5], st: c, right: true }, { text: zl(x * r.sell), w: w[6], st: c, right: true }], { pad: 4, bg: i % 2 ? INK.zebra : null, onBreak: top }) })
  d.gap(16)
  const bold = ink(11.5, INK.navy, true), net = sum('net'), sell = sum('sell')
  d.line(`${t('inventory_pdf_total_products')}: ${rows.length}`, bold, 16)
  d.line(`${t('inventory_pdf_total_changed')}: ${rows.filter(r => Math.abs(r.after - r.before) > EPS).length}`, bold, 16)
  d.line(`${t('inventory_pdf_total_diff_value')}: ${zl(net)}`, { ...bold, color: tone(net).color }, 16)
  d.line(`${t('inventory_pdf_total_diff_value_sell')}: ${zl(sell)}`, { ...bold, color: tone(sell).color }, 16)
  return d.pdf(t('inventory_pdf_title', number))
}
const session = id => T().inventory_sessions.find(s => s.id === id)
Object.assign(act, {
  countNew: () => {
    const all = [...T().products].sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()))
    if (!all.length) return toast(t('magazin_empty'))
    const form = openSheet(t('inventory_title'), `${note(t('inventory_hint'))}${all.length > 5 ? `<label class="search">${icon('search')}<input class="in" type="search" name="find" placeholder="${t('inventory_manual_search_hint')}" aria-label="${t('inventory_manual_search_hint')}"></label>` : ''}
      <div class="list">${all.map(p => `<label class="item" data-p="${p.id}">${thumb(p.photoPath, p.isMaterial ? 'box' : 'tag')}<span class="grow"><span class="t">${esc(p.name)}</span><span class="dim small">${esc(t('inventory_current_stock', qty(p.quantity), p.unit))}</span> <b class="small" data-d></b></span><input class="in count" inputmode="decimal" autocomplete="off" name="p${p.id}" value="${edit(p.quantity)}" aria-label="${esc(p.name)}"></label>`).join('')}</div><p class="dim" data-none hidden>${t('inventory_manual_no_results')}</p><button class="btn main stick" type="submit">${t('inventory_save')}</button>`, async f => {
      const rows = []
      for (const p of all) {
        const x = C.parseNumber(f.elements['p' + p.id].value)
        if (x === null || x < 0) { f.elements['p' + p.id].classList.add('bad'); f.elements['p' + p.id].focus(); return false }
        rows.push({ id: p.id, name: p.name, unit: p.unit, before: p.quantity, after: Math.abs(x - p.quantity) < 0.5 / 10 ** 5 ? p.quantity : x, net: p.priceNet ?? 0, sell: p.priceSell ?? 0 })
      }
      const at = Date.now(), number = T().inventory_sessions.reduce((m, s) => Math.max(m, s.number), 0) + 1, name = fileOf(number, at), moved = rows.filter(r => Math.abs(r.after - r.before) > EPS), money = k => C.round2(rows.reduce((s, r) => s + (r.after - r.before) * r[k], 0))
      const blob = await countPdf(number, at, rows), bytes = new Uint8Array(await blob.arrayBuffer()), key = 'doc-' + await sha1(bytes) + '.pdf', path = 'web://' + name
      await change(d => {
        const B = d.tables, k = stockOf(B), id = nextId(B.inventory_sessions)
        for (const r of moved) { k.setQuantity(r.id, r.after, 'COUNT', at); B.inventory_records.push({ id: nextId(B.inventory_records), sessionId: id, productId: r.id, productName: r.name, unit: r.unit, quantityBefore: r.before, quantityCounted: r.after, priceNetAtInventory: r.net, priceSellAtInventory: r.sell, dateMillis: at }) }
        B.inventory_sessions.push({ id, number, dateMillis: at, pdfFilePath: path, totalProducts: rows.length, changedProducts: moved.length, diffValueNet: money('net'), diffValueSell: money('sell') })
        d.files[path] = key
      }, { put: { [key]: bytes } })
      if (location.hash === '#count') refresh(); else location.hash = 'count'
      setTimeout(() => act.countOpen({ dataset: { id: T().inventory_sessions.at(-1).id } }, true), 60)
    }), box = topSheet()
    form.addEventListener('input', e => {
      if (e.target.name === 'find') {
        let n = 0
        for (const p of all) { const on = match(e.target.value, p.name, p.barcode, p.unit); $(`[data-p="${p.id}"]`, form).hidden = !on; n += on }
        $('[data-none]', form).hidden = n > 0; return
      }
      const p = all.find(p => 'p' + p.id === e.target.name), x = C.parseNumber(e.target.value), d = p && x !== null ? clean(x - p.quantity) : 0, b = $('[data-d]', e.target.closest('[data-p]'))
      e.target.classList.remove('bad'); b.textContent = Math.abs(d) > EPS ? signed(d) : ''; b.className = 'small ' + (d < 0 ? 'red' : 'green'); box.dirty = true
    })
    form.addEventListener('focusin', e => { if (e.target.matches('.count')) e.target.select() })
    form.addEventListener('keydown', e => { // сканер на компьютере печатает код и жмёт Enter: не сохраняем, а ведём к товару
      if (e.key !== 'Enter' || e.target.tagName !== 'INPUT') return
      e.preventDefault()
      const shown = [...form.querySelectorAll('[data-p]')].filter(x => !x.hidden)
      if (e.target.name === 'find') $('.count', shown[0] ?? form)?.focus(); else { const i = shown.findIndex(x => x.contains(e.target)); $('.count', shown[i + 1] ?? shown[i])?.focus() }
    })
  },
  countOpen: (b, fresh = false) => {
    const s = session(+b.dataset.id)
    if (!s) return
    const rows = T().inventory_records.filter(r => r.sessionId === s.id)
    openSheet(fresh ? t('inventory_saved_title') : t('inventory_session_number', s.number), `<div>${pair(t('inventory_pdf_date'), dmy(s.dateMillis))}${pair(t('inventory_pdf_total_products'), String(s.totalProducts))}${pair(t('inventory_pdf_total_diff_value'), zl(s.diffValueNet), s.diffValueNet < 0 ? 'red' : s.diffValueNet > 0 ? 'green' : '')}</div>
      ${rows.length ? `<div class="list">${rows.map(r => { const d = r.quantityCounted - r.quantityBefore; return `<div class="item"><span class="grow"><span class="t">${esc(r.productName)}</span><span class="dim small">${esc(pretty(r.quantityBefore, r.unit))} → ${esc(pretty(r.quantityCounted, r.unit))}</span></span><b class="num ${d < 0 ? 'red' : 'green'}">${signed(clean(d))}</b></div>` }).join('')}</div>` : note(t('inventory_no_changes'))}
      <div class="btns">${data.files[s.pdfFilePath] ? `<button type="button" class="btn main" data-do="countPdf" data-id="${s.id}">${t('w_bill_pdf')}</button>` : ''}<button type="button" class="btn danger" data-do="countDelete" data-id="${s.id}">${t('w_count_delete')}</button></div>`, () => {})
  },
  countPdf: async b => { const s = session(+b.dataset.id), bytes = await file(data.files[s.pdfFilePath]); if (bytes) await deliver(new Blob([bytes], { type: 'application/pdf' }), fileOf(s.number, s.dateMillis)) },
  countDelete: async b => {
    const s = session(+b.dataset.id), key = data.files[s.pdfFilePath]
    if (!await ask(t('delete_confirm_title'), t('w_count_delete_text'), t('delete_confirm_yes'), true)) return
    await change(d => { const B = d.tables; B.inventory_sessions = B.inventory_sessions.filter(x => x.id !== s.id); B.inventory_records = B.inventory_records.filter(r => r.sessionId !== s.id); delete d.files[s.pdfFilePath] }, { drop: key ? [key] : [] })
    shutAll(); refresh()
  },
})
