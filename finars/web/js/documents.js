// Содержание документов: ewidencja sprzedaży (PDF и Excel), таблица операций. Всё по-польски, кроме таблицы операций.
// Правила — EwidencjaPdfGenerator.kt, EwidencjaXlsxGenerator.kt, ReportFragment.generateReport.
import * as C from './core.js'
import { INK, ink, paper } from './paper.js'
import { excelDate, makeXlsx } from './xlsx.js'

const p2 = n => String(n).padStart(2, '0')
export const dmy = ms => { const d = new Date(ms); return `${p2(d.getDate())}.${p2(d.getMonth() + 1)}.${d.getFullYear()}` }
export const dmyhm = ms => { const d = new Date(ms); return `${dmy(ms)} ${p2(d.getHours())}:${p2(d.getMinutes())}` }
export const isoDay = ms => { const d = new Date(ms); return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}` }
export const zlp = v => C.money(v).replace('\u2212', '-') + ' zł'
const MONTHS = ['Styczeń', 'Luty', 'Marzec', 'Kwiecień', 'Maj', 'Czerwiec', 'Lipiec', 'Sierpień', 'Wrzesień', 'Październik', 'Listopad', 'Grudzień']
const QUARTERS = ['sty-mar', 'kwi-cze', 'lip-wrz', 'paź-gru']
export const quarterFull = q => `Kwartał ${q.q} ${q.year} (${QUARTERS[q.q - 1]})`
/** Подпись периода в документе; to не входит. */
export function periodLabel({ from, to }) {
  const a = new Date(from), y = a.getFullYear(), m = a.getMonth(), same = (y2, m2) => +new Date(y2, m2, 1) === to
  if (a.getDate() === 1 && from === +new Date(y, m, 1)) {
    if (same(y, m + 1)) return `${MONTHS[m]} ${y}`
    if (m % 3 === 0 && same(y, m + 3)) return quarterFull(C.quarterOf(from))
    if (m === 0 && same(y + 1, 0)) return String(y)
  }
  return `${dmy(from)} – ${dmy(to - 1)}`
}

/** Продажи периода с нарастающей суммой и лимит по целым кварталам (to не входит; будущее не показываем). */
export function ewidencja(entries, { from, to }, now = Date.now()) {
  const upTo = Math.min(to, now + 1), income = entries.filter(e => e.isIncome), list = C.between(income, from, upTo).sort((a, b) => a.dateMillis - b.dateMillis || a.id - b.id)
  let sum = 0
  const rows = list.map((e, i) => { sum = C.round2(sum + e.amount); return { lp: i + 1, date: e.dateMillis, value: e.amount, running: sum, text: e.comment ?? '' } }), quarters = []
  for (let q = C.quarterOf(from), n = 0; q.from < upTo && n < 40; q = C.quarterOf(q.to), n++) {
    const end = Math.min(upTo, q.to), used = C.round2(C.between(income, q.from, end).reduce((s, e) => s + e.amount, 0)), limit = C.quarterLimit(q.year)
    quarters.push({ label: quarterFull(q), limit, used, upTo: end - 1, complete: end >= q.to, warn: used / limit > 0.95 })
  }
  return { rows, quarters, total: sum }
}
const NOTE = 'Ewidencja generowana automatycznie na podstawie zapisanych w aplikacji przychodów. To dokument pomocniczy — w razie kontroli warto porównać go z rachunkami, paragonami i danymi z konta bankowego.'
const MADE = now => `Wygenerowano: ${dmyhm(now)} · dokument pomocniczy, nie jest oficjalnym formularzem`
const DOTS = '...........................'

export function ewidencjaPdf(e, label, name, now = Date.now()) {
  const d = paper(40), cell = ink(9.5), cols = [40, 90, 100, 100, d.width - 330], h = ink(8.5, INK.navy, true)
  d.line(`FinArs — Ewidencja sprzedaży za okres: ${label}`, ink(16, INK.navy, true), 19)
  d.line('Imię i nazwisko: ' + (name || DOTS), ink(9.5), 13)
  d.line(MADE(now), ink(9, INK.muted), 12)
  d.section('Wykaz sprzedaży')
  const head = () => d.row(['Lp', 'Data', 'Wartość', 'Narastająco', 'Opis'].map((text, i) => ({ text, w: cols[i], st: h, right: i === 2 || i === 3 })), { bg: INK.head })
  head()
  e.rows.forEach((r, i) => d.row([[r.lp], [dmy(r.date)], [zlp(r.value), true], [zlp(r.running), true], [r.text]].map(([text, right], n) => ({ text, right, w: cols[n], st: n === 4 ? ink(9.5, INK.muted) : cell })), { bg: i % 2 ? INK.zebra : null, onBreak: head }))
  d.row([{ text: 'Razem', w: cols[0] + cols[1] + cols[2], st: ink(9.5, INK.navy, true) }, { text: zlp(e.total), w: cols[3] + cols[4], st: ink(10.5, INK.accent, true), right: true }], { bg: INK.total })
  d.gap(6)
  d.line('Limit kwartalny — przychody z całego kwartału (także spoza wybranego okresu):', ink(9.5, INK.muted), 14)
  for (const q of e.quarters) d.line(`${q.label}: limit ${zlp(q.limit)}  ·  Wykorzystano${q.complete ? '' : ` (do ${dmy(q.upTo)})`}: ${zlp(q.used)}  ·  ${q.used > q.limit ? 'Przekroczono o: ' + zlp(q.used - q.limit) : 'Pozostało: ' + zlp(q.limit - q.used)}`, q.warn ? ink(9.5, INK.warn, true) : cell, 14)
  d.gap(8); d.line(NOTE, ink(8, INK.muted), 11)
  return d.pdf('Ewidencja sprzedaży ' + label)
}

const HEX = Object.fromEntries(Object.entries(INK).map(([k, v]) => [k, v.length === 7 ? v.slice(1) : v]))
const MONEY = '#,##0.00\\ "zł"'
const tall = (text, per, line = 13.5) => Math.max(18, String(text).split('\n').reduce((n, p) => n + Math.max(1, Math.ceil(p.length / per)), 0) * line + 5)
export function ewidencjaXlsx(e, label, name, now = Date.now()) {
  const rows = [], merges = [], { navy, soft, accent, line, zebra, muted, head, total, warn } = HEX
  const banner = (text, s, h) => { rows.push({ h, cells: [{ v: text, s }, ...Array(4).fill({ s })] }); merges.push(`A${rows.length}:E${rows.length}`) }
  const S = (o, indent = true) => ({ color: navy, indent: indent && o.align !== 'center', ...o })
  banner('FinArs — Ewidencja sprzedaży', S({ size: 16, bold: true, color: 'FFFFFF', bg: navy }), 30)
  banner('Okres: ' + label, S({ size: 12, bold: true, bg: head }), 22)
  rows.push({ h: 10 })
  banner('Imię i nazwisko: ' + (name || DOTS), S({}, false), 16)
  banner(MADE(now), S({ size: 9, italic: true, color: muted }, false), 15)
  rows.push({ h: 10 })
  const section = S({ size: 11, bold: true, color: 'FFFFFF', bg: soft }), th = align => S({ bold: true, bg: head, align, border: line })
  banner('Wykaz sprzedaży', section, 20)
  rows.push({ h: 20, cells: ['Lp', 'Data', 'Wartość', 'Narastająco', 'Opis'].map((v, i) => ({ v, s: th(i === 2 || i === 3 ? 'right' : 'center') })) })
  const top = rows.length, first = top + 1
  e.rows.forEach((r, i) => {
    const bg = i % 2 ? zebra : undefined, n = rows.length + 1, s = o => S({ bg, border: line, ...o })
    rows.push({ h: tall(r.text, 44), cells: [{ v: r.lp, s: s({ align: 'center' }) }, { v: excelDate(r.date), s: s({ align: 'center', fmt: 'dd\\.mm\\.yyyy' }) }, { v: r.value, s: s({ align: 'right', fmt: MONEY }) }, { f: i ? `D${n - 1}+C${n}` : `C${n}`, v: r.running, s: s({ align: 'right', bold: true, fmt: MONEY }) }, { v: r.text, s: s({ color: muted, wrap: true }) }] })
  })
  const last = rows.length, sum = o => S({ bg: total, border: line, ...o })
  rows.push({ h: 22, cells: [{ v: 'Razem', s: sum({ size: 11, bold: true }) }, { s: sum({}) }, { f: last >= first ? `SUM(C${first}:C${last})` : '0', v: e.total, s: sum({ size: 12, bold: true, color: accent, align: 'right', fmt: MONEY }) }, { s: sum({}) }, { v: `Liczba sprzedaży: ${e.rows.length}`, s: sum({ color: muted }) }] })
  merges.push(`A${rows.length}:B${rows.length}`)
  rows.push({ h: 10 })
  banner('Limit kwartalny', section, 20)
  const about = 'Przychody z całego kwartału — także spoza wybranego okresu (np. ewidencja za grudzień uwzględnia październik i listopad).'
  banner(about, S({ size: 9, italic: true, color: muted, wrap: true }, false), tall(about, 90, 12.5))
  rows.push({ h: 20, cells: ['Kwartał', '', 'Limit', 'Wykorzystano', 'Pozostało'].map((v, i) => ({ v, s: th(i > 3 ? 'left' : i > 1 ? 'right' : 'center') })) }); merges.push(`A${rows.length}:B${rows.length}`)
  for (const q of e.quarters) {
    const text = q.label.replace('Kwartał ', 'K') + (q.complete ? '' : `\nstan na ${dmy(q.upTo)}`), n = rows.length + 1, c = q.warn ? { color: warn, bold: true } : {}, s = o => S({ border: line, ...c, ...o })
    rows.push({ h: tall(text, 19), cells: [{ v: text, s: s({ wrap: true }) }, { s: s({}) }, { v: q.limit, s: s({ align: 'right', fmt: MONEY }) }, { v: q.used, s: s({ align: 'right', fmt: MONEY }) }, { f: `C${n}-D${n}`, v: C.round2(q.limit - q.used), s: s({ bold: true, fmt: MONEY }) }] })
    merges.push(`A${n}:B${n}`)
  }
  rows.push({ h: 10 }); banner(NOTE, S({ size: 8, italic: true, color: muted, wrap: true }, false), tall(NOTE, 100, 11.5))
  return makeXlsx({ name: 'Ewidencja', widths: [8, 13, 16, 17, 44], rows, merges, freeze: top, repeat: top, grid: false, center: true })
}

/** Таблица всех операций на языке человека. L — тексты, tax — налог периода. */
export function operationsXlsx(list, title, tax, L) {
  const line = 'B8C0D0', head = { bold: true, color: 'FFFFFF', bg: '4F5B8A', align: 'center', border: line }, base = { border: line }, rows = [], income = C.round2(list.reduce((s, e) => s + (e.isIncome ? e.amount : 0), 0)), expense = C.round2(list.reduce((s, e) => s + (e.isIncome ? 0 : e.amount), 0))
  const fmt = '#,##0.00', bold = { bold: true, size: 11 }
  rows.push({ h: 24, cells: Array.from({ length: 5 }, (_, i) => ({ v: i ? undefined : title, s: { size: 14, bold: true, color: 'FFFFFF', bg: '2F5BD0', align: 'center' } })) })
  rows.push({ h: 20, cells: L.cols.map(v => ({ v, s: head })) })
  for (const e of list) rows.push({ h: tall(e.comment ?? '', 36), cells: [{ v: excelDate(e.dateMillis, true), s: { ...base, fmt: 'dd\\.mm\\.yyyy hh:mm' } }, { v: e.isIncome ? e.amount : 0, s: { ...base, align: 'right', color: '16803C', fmt } }, { v: e.isIncome ? 0 : e.amount, s: { ...base, align: 'right', color: 'D32F2F', fmt } }, { v: e.comment ?? '', s: { ...base, wrap: true, indent: true } }, { v: e.receiptPath ? L.yes : '', s: { ...base, align: 'center' } }] })
  const last = rows.length, sum = (v, f) => ({ v, f, s: { ...bold, align: 'right', fmt } }), n = last + 2
  rows.push({})
  const B = k => `B${n + k}`, range = c => `SUM(${c}3:${c}${last})`
  ;[[L.profit, sum(C.round2(income - expense), `${B(1)}-${B(2)}`)], [L.income, sum(income, range('B'))], [L.expense, sum(expense, range('C'))], [L.tax, sum(tax)], [L.net, sum(C.round2(income - expense - tax), `${B(0)}-${B(3)}`)]].forEach(([v, c]) => rows.push({ cells: [{ v, s: bold }, c] }))
  return makeXlsx({ name: L.sheet, widths: [26, 14, 14, 40, 10], rows, merges: ['A1:E1'], freeze: 2, repeat: 2 })
}
