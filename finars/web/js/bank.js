// Чтение выписки банка в CSV: порт BankCsvParser.kt, правила те же. Банк определяется по содержимому, не по названию.
const DATES = ['data operacji', 'data transakcji', 'completed date', 'data ksiegowania', 'booking date', 'transaction date', 'data waluty', 'started date', 'data', 'date']
const AMOUNTS = ['kwota transakcji', 'kwota operacji', 'kwota w walucie rachunku', 'kwota', 'amount', 'wartosc', 'value']
const CREDITS = ['uznania', 'uznanie', 'wplywy', 'wplyw', 'credit', 'money in', 'paid in'], DEBITS = ['obciazenia', 'obciazenie', 'wydatki', 'debit', 'money out', 'paid out']
const TEXTS = ['tytul', 'tytulem', 'opis operacji', 'opis transakcji', 'opis', 'description', 'szczegoly', 'nadawca/odbiorca', 'nadawca / odbiorca', 'odbiorca/zleceniodawca', 'dane kontrahenta', 'kontrahent', 'nadawca', 'odbiorca', 'nazwa', 'reference', 'counterparty']
const NOISE = /^(rachunek|nr rachunku|numer rachunku|adres|lokalizacja|numer karty|nr karty|oryginalna kwota|numer telefonu)[^:]*:/i, LABEL = /^(tytuł|tytul|nazwa nadawcy|nazwa odbiorcy|nadawca|odbiorca|opis)\s*:\s*/i
const PL = { ą: 'a', ć: 'c', ę: 'e', ł: 'l', ń: 'n', ó: 'o', ś: 's', ź: 'z', ż: 'z' }
const norm = s => s.toLowerCase().replace(/[#"]/g, '').trim().replace(/[ąćęłńóśźż]/g, c => PL[c])

export function splitLine(line, sep) {
  const out = []; let cur = '', quoted = false
  for (let i = 0; i < line.length; i++) {
    const c = line[i]
    if (c === '"' && quoted && line[i + 1] === '"') { cur += '"'; i++ } else if (c === '"') quoted = !quoted
    else if (c === sep && !quoted) { out.push(cur.trim()); cur = '' } else cur += c
  }
  return [...out, cur.trim()]
}
/** Полдень дня операции. */
export function parseDate(raw) {
  const s = raw.trim().replaceAll('"', ''), a = /^(\d{4})[-./](\d{1,2})[-./](\d{1,2})/.exec(s), b = a ? null : /^(\d{1,2})[-./](\d{1,2})[-./](\d{4})/.exec(s)
  const [y, m, d] = a ? [+a[1], +a[2], +a[3]] : b ? [+b[3], +b[2], +b[1]] : []
  return y >= 1990 && y <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= 31 ? +new Date(y, m - 1, d, 12) : null
}
/** «1 234,56», «-1.234,56», «1,234.56», «+250.00 PLN», «−80,00» → число. */
export function parseAmount(raw) {
  let s = raw.trim().replaceAll('"', '').replaceAll('\u2212', '-').replace(/[\u00a0\u202f ]/g, '').replace(/[A-Za-zł]+$/, '').replace(/^[A-Za-zł]+/, '')
  if (!/\d/.test(s) || !/^[+-]?[\d.,]+$/.test(s)) return null
  const c = s.lastIndexOf(','), p = s.lastIndexOf('.')
  s = c >= 0 && p >= 0 ? (c > p ? s.replaceAll('.', '').replaceAll(',', '.') : s.replaceAll(',', '')) : c >= 0 ? s.replaceAll(',', '.') : s
  return /^[+-]?(\d+\.?\d*|\.\d+)$/.test(s) ? Number(s) : null
}
const starts = (c, n) => c === n || c.startsWith(n + ' ') || c.startsWith(n + '('), isAmount = c => AMOUNTS.some(n => starts(c, n)) && !/saldo|balance|blokad|fee/.test(c)
const at = (list, f) => { const i = list.findIndex(f); return i < 0 ? null : i }

function fromHeader(row) {
  const n = row.map(norm), first = names => { for (const x of names) { const i = at(n, c => starts(c, x)); if (i !== null) return i } return null }
  const date = first(DATES), amount = at(n, isAmount), credit = first(CREDITS), debit = first(DEBITS)
  if (date === null || (amount === null && credit === null)) return null
  const text = [...new Set(TEXTS.map(x => at(n, c => c === x || c.startsWith(x + ' '))).filter(i => i !== null))].slice(0, 3), coin = c => c === 'waluta' || c === 'currency'
  const rest = text.length && text[0] + 1 < n.length && n.slice(text[0] + 1).every(c => !c) ? text[0] + 1 : null // PKO: описание разлито по колонкам без названия
  return { date, amount, credit, debit, text, rest, currency: at(n, (c, i) => coin(c) && (amount === null || i > amount)) ?? at(n, coin), state: at(n, c => c === 'state' || c === 'status') }
}
function fromContent(rows) {
  const sample = rows.slice(0, 200), cols = [...Array(Math.max(...sample.map(r => r.length))).keys()]
  const share = (i, f) => { const v = sample.map(r => r[i]).filter(x => x?.trim()); return v.length ? v.filter(f).length / v.length : 0 }
  const date = cols.find(i => share(i, v => parseDate(v) !== null) > 0.8)
  if (date === undefined) return null
  const nums = cols.filter(i => i !== date && share(i, v => parseAmount(v) !== null && /[.,]/.test(v)) > 0.8)
  const both = nums.find(i => { const v = sample.map(r => r[i] === undefined ? null : parseAmount(r[i])); return v.some(x => x < 0) && v.some(x => x > 0) }), amount = both ?? nums[0]
  if (amount === undefined) return null
  const letters = i => sample.reduce((s, r) => s + (r[i]?.match(/\p{L}/gu)?.length ?? 0), 0), text = cols.filter(i => i !== date && !nums.includes(i)).reduce((m, i) => (m === null || letters(i) > letters(m) ? i : m), null)
  return { date, amount, credit: null, debit: null, text: text === null ? [] : [text], rest: null, currency: null, state: null }
}
function transaction(r, m) {
  const get = (i, f) => (i === null || r[i] === undefined ? null : f(r[i])), date = get(m.date, parseDate)
  if (date === null) return null
  const state = get(m.state, s => s.toUpperCase())
  if (state && !['COMPLETED', 'ZAKONCZONA', 'ZAKOŃCZONA', 'WYKONANA'].includes(state)) return null
  let amount = get(m.amount, parseAmount)
  if (amount === null) { const c = get(m.credit, parseAmount), d = get(m.debit, parseAmount); amount = c ? Math.abs(c) : d ? -Math.abs(d) : null }
  if (!amount) return null
  const parts = [...m.text.map(i => r[i]?.trim()).filter(x => x !== undefined), ...(m.rest === null ? [] : r.slice(m.rest).map(x => x.trim()))]
  const text = [...new Set(parts.filter(x => x && !NOISE.test(x)).map(x => x.replace(LABEL, '').replace(/\s+/g, ' ').trim()).filter(Boolean))].join(' · ').slice(0, 200)
  const coin = get(m.currency, s => s.trim().toUpperCase())
  return { date, amount, text, currency: coin?.length === 3 ? coin : get(m.amount, s => /[A-Z]{3}/.exec(s.toUpperCase())?.[0] ?? null) }
}
/** @returns { list: [{ date, amount, text, currency }], skipped } */
export function parseBank(bytes) {
  let text
  try { text = new TextDecoder('utf-8', { fatal: true }).decode(bytes) } catch { text = new TextDecoder('windows-1250').decode(bytes) }
  const lines = text.replace(/^\ufeff/, '').split(/\r\n|\n|\r/).filter(l => l.trim())
  if (!lines.length) throw new Error('empty file')
  const sample = lines.slice(0, 60), score = s => { const n = sample.map(l => splitLine(l, s).length); return n.filter(x => x >= 3).length * 1000 + Math.min(n.reduce((a, b) => a + b, 0), 999) }
  const sep = [';', ',', '\t'].reduce((a, b) => (score(b) > score(a) ? b : a)), rows = lines.map(l => splitLine(l, sep))
  const h = at(rows.slice(0, 60), r => { const n = r.map(norm); return n.some(c => DATES.some(d => c === d || c.startsWith(d + ' '))) && n.some(c => isAmount(c) || CREDITS.some(x => c.startsWith(x))) })
  const map = h === null ? fromContent(rows) : fromHeader(rows[h]) ?? fromContent(rows)
  if (!map) throw new Error('no date/amount columns')
  const all = rows.slice(h === null ? 0 : h + 1).map(r => transaction(r, map)), list = all.filter(Boolean)
  return { list, skipped: all.length - list.length }
}
