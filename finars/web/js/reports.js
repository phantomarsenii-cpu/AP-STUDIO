// Отчёты: прибыль за период, документы (ewidencja, таблица операций с чеками) и плитки к остальным страницам.
import * as C from './core.js'
import { setPref } from './backup.js'
import { ewidencja, ewidencjaPdf, ewidencjaXlsx, isoDay, operationsXlsx, periodLabel } from './documents.js'
import { icon } from './icons.js'
import { file } from './store.js'
import { XLSX } from './xlsx.js'
import { writeZip } from './zip.js'
import { $, T, act, bar, cap, change, data, deliver, esc, field, head, iso, limitColor, monthName, onSeg, openSheet, otherIncome, pickDate, quarterName, refresh, segment, segs, seller, stop, t, toast, val, view, zl, zls } from './ui.js'
import { recapSeason } from './recap.js'

let period = { kind: 'month', shift: 0 }
function periodRange(p = period) {
  const n = new Date(), y = n.getFullYear(), m = n.getMonth()
  if (p.kind === 'year') { const r = C.yearRange(y + p.shift); return { ...r, year: y + p.shift, name: String(y + p.shift) } }
  if (p.kind === 'quarter') { const q = C.quarterOf(+new Date(y, m + p.shift * 3, 1)); return { ...q, name: quarterName(q) } }
  const r = C.monthRange(y, m + p.shift); return { ...r, name: cap(monthName(r.from, { month: 'long', year: 'numeric' })) }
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
  <section class="card stack" style="gap:4px">${row(t('legend_income'), s.income, 'var(--green)')}${row(t('legend_expense'), s.expense, 'var(--red)')}${row(t('legend_tax'), tax, 'var(--purple)')}</section>
  ${k ? `<section class="card"><div class="between"><span class="t">${t('limits_title')}</span><b style="color:${limitColor(k.percent)}">${k.percent}%</b></div>${bar(k.percent, limitColor(k.percent))}<p class="dim small">${t('home_limit_of', zls(k.used), zls(k.limit))}</p></section>` : ''}
  <section class="card"><div class="bars" role="img" aria-label="${esc(pts.map(p => `${p.name}: +${C.money(p.income)}, -${C.money(p.expense)}`).join('; '))}">${pts.map(p => `<div><i style="height:${Math.max(p.income, 0) / max * 100}%;--c:var(--green)"></i><i style="height:${Math.max(p.expense, 0) / max * 100}%;--c:var(--red)"></i></div>`).join('')}</div><div class="axis">${pts.map(p => `<span>${esc(p.name)}</span>`).join('')}</div></section>`
    : `<section class="card empty"><span class="badge">${icon('chart')}</span><p class="dim">${t('w_report_empty')}</p></section>`}
  <button class="btn main full" data-do="docs">${icon('save')}${t('w_docs')}</button>
  ${recapSeason() ? `<a class="card row full recap-link" href="#recap"><span class="badge">${icon('sparkle')}</span><span class="grow"><span class="t">${t('recap_banner_title')}</span><span class="dim small" style="display:block">${t('recap_intro_sub')}</span></span>${icon('right')}</a>` : ''}
  <div class="tiles full">${[['pit', 'tax', 'PIT-36'], ['limits', 'shield', t('limits_title')], ['bank', 'down', t('bank_import_title')], ['calc', 'calc', t('calc_title')], ['clients', 'people', t('clients_title')], recapSeason() ? ['history', 'list', t('nav_transactions')] : ['recap', 'sparkle', t('w_recap')]].map(([h, i, l]) => `<a class="card tile" href="#${h}"><span class="cyan">${icon(i)}</span><span>${l}</span></a>`).join('')}</div>`
}

// ------------------------------------------------------------------ документы
const PERIODS = () => {
  const r = periodRange(), o = [['cur', r.name, r]], add = (k, p) => { const x = periodRange(p); if (!o.some(([, , v]) => v.from === x.from && v.to === x.to)) o.push([k, x.name, x]) }
  add('m0', { kind: 'month', shift: 0 }); add('m1', { kind: 'month', shift: -1 }); add('q0', { kind: 'quarter', shift: 0 }); add('q1', { kind: 'quarter', shift: -1 }); add('y0', { kind: 'year', shift: 0 }); add('y1', { kind: 'year', shift: -1 })
  return o
}
const KIND = (from, to) => { const m = (to - from) / C.DAY; return m < 32 ? 'MONTH' : m > 360 && m < 368 ? 'YEAR' : 'CUSTOM' }
async function operations(r, title) {
  const list = C.between(T().entries, r.from, r.to).sort((a, b) => a.dateMillis - b.dateMillis || a.id - b.id), s = C.totals(list), kind = KIND(r.from, r.to), tax = C.round2(C.taxOf(s.profit, kind === 'YEAR' ? otherIncome(new Date(r.from).getFullYear()) : 0))
  const blob = await operationsXlsx(list, title, tax, { sheet: t('report_sheet_name'), yes: t('report_receipt_yes'), cols: [t('report_col_date'), t('report_col_income'), t('report_col_expense'), t('report_col_comment'), t('report_col_receipt')], profit: t('report_total_profit'), income: t('report_total_income'), expense: t('report_total_expense'), tax: t('report_total_tax'), net: t('report_total_net_profit') })
  const names = new Set(), files = [['report.xlsx', new Uint8Array(await blob.arrayBuffer())]]
  for (const e of list) {
    const bytes = e.receiptPath && data.files[e.receiptPath] && await file(data.files[e.receiptPath])
    if (!bytes) continue
    const ext = data.files[e.receiptPath].split('.').pop(), base = `${isoDay(e.dateMillis)}_${e.isIncome ? 'INCOME' : 'EXPENSE'}_${e.amount.toFixed(2)}PLN`; let n = `${base}.${ext}`
    for (let i = 2; names.has(n); i++) n = `${base}_${i}.${ext}`
    names.add(n); files.push(['receipts/' + n, bytes])
  }
  return names.size ? [new Blob([writeZip(files)], { type: 'application/zip' }), `${isoDay(Date.now())}_REPORT_${kind}.zip`] : [new Blob([files[0][1]], { type: XLSX }), `${isoDay(Date.now())}_REPORT_${kind}.xlsx`]
}
act.docs = () => {
  const options = PERIODS(), s = seller(); let what = 'ewidencja', type = 'pdf'
  const form = openSheet(t('w_docs'), `${segment('docWhat', [['ewidencja', t('w_doc_sales')], ['all', t('w_doc_all')]], what)}<p class="dim small" data-about></p>
    <label class="f">${t('select_period')}<select class="in" name="period">${options.map(([k, n]) => `<option value="${k}">${esc(n)}</option>`).join('')}<option value="own">${t('custom_range')}</option></select></label>
    <div class="two" data-own hidden>${field('from', t('from'), iso(periodRange().from), 'type="date"')}${field('to', t('to'), iso(Date.now()), 'type="date"')}</div>
    <div class="stack" data-sales>${segment('docType', [['pdf', 'PDF'], ['xlsx', 'Excel']], type)}${s.name ? '' : field('name', t('ewidencja_name_title'), '', `placeholder="${t('ewidencja_name_hint')}" autocomplete="name"`)}</div>
    <button class="btn main" type="submit">${t('w_doc_make')}</button>`, async f => {
    const k = val(f, 'period'), own = k === 'own', day = n => pickDate(val(f, n)), a = own ? C.startOfDay(day('from')) : 0, b = own ? new Date(day('to')) : 0
    const r = own ? { from: a, to: +new Date(b.getFullYear(), b.getMonth(), b.getDate() + 1) } : options.find(o => o[0] === k)[2]
    if (!(r.to > r.from)) return stop(f, f.elements.to, t('custom_range_invalid'))
    let name = s.name
    if (!name && what === 'ewidencja' && val(f, 'name')) { name = val(f, 'name'); await change(d => setPref(d, 'invoice_seller_data', 'name', 's', name)) }
    try {
      let out
      if (what === 'all') out = await operations(r, own ? t('report_title_custom') : `${t('report_sheet_name')} — ${options.find(o => o[0] === k)[1]}`)
      else { const e = ewidencja(T().entries, r), label = periodLabel(r); out = [type === 'pdf' ? await ewidencjaPdf(e, label, name) : ewidencjaXlsx(e, label, name), `${isoDay(Date.now())}_EWIDENCJA_REPORT.${type}`] }
      if (!await deliver(...out)) return false
      toast(t(what === 'all' ? 'report_ready' : 'ewidencja_ready'))
    } catch (e) { console.error(e); toast(t('w_doc_failed')); return false }
  })
  const show = () => { $('[data-about]', form).textContent = t(what === 'all' ? 'w_doc_all_about' : 'w_doc_sales_about'); $('[data-sales]', form).hidden = what === 'all'; $('[data-own]', form).hidden = val(form, 'period') !== 'own' }
  onSeg(form, 'docWhat', v => { what = v; show() }); onSeg(form, 'docType', v => { type = v }); form.elements.period.addEventListener('change', show); show()
}
act.shift = b => { period.shift = Math.min(period.shift + Number(b.dataset.by), 0); refresh() }
segs.period = v => { period = { kind: v, shift: 0 }; refresh() }
