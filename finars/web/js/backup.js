// Копия .zip в том же виде, что пишет Android (FullBackup.kt, BackupFile.kt): её откроет и телефон, и веб-версия.
import { writeZip, readZip, text } from './zip.js'
import { ALL_TABLES, STOCK_TABLES, emptyData } from './store.js'

const PHOTOS = [['entries', 'receiptPath'], ['products', 'photoPath']]
const PDFS = [['invoices', 'pdfFilePath'], ['invoice_corrections', 'pdfFilePath'], ['inventory_sessions', 'pdfFilePath']]
const PREFS = ['settings', 'invoice_seller_data', 'fa_look']
const SKIP = ['isPro', 'notif_', 'perf_level', 'appLang', 'update_prompt', 'onboarding', 'terms_', 'lastBackup', 'backup_', 'review_', 'pending']
const keep = k => !SKIP.some(p => k.startsWith(p)) && !/_(price|currency|micros)$/.test(k)
const safe = k => k.replace(/[^\p{L}\p{N}.-]/gu, '').replaceAll('..', '') || 'plik'
const baseName = p => p.split('/').pop()

export async function sha1(bytes) {
  return [...new Uint8Array(await crypto.subtle.digest('SHA-1', bytes))].map(b => b.toString(16).padStart(2, '0')).join('')
}
const clean = row => Object.fromEntries(Object.entries(row).filter(([, v]) => v !== null && v !== undefined))
const bool = row => { const o = clean(row); for (const k in o) if (typeof o[k] === 'boolean') o[k] = o[k] ? 1 : 0; return o }

/** @param fileOf key → Promise<Uint8Array|undefined> */
export async function makeBackup(data, fileOf, now = Date.now()) {
  const tables = Object.fromEntries(ALL_TABLES.map(t => [t, (data.tables[t] ?? []).map(bool)]))
  const files = {}, body = new Map()
  const add = async (path, key) => {
    if (!key) return
    if (!body.has(key)) { const b = await fileOf(key); if (!b) return; body.set(key, b) }
    files[path] = key
  }
  for (const [t, col] of [...PHOTOS, ...PDFS]) for (const r of tables[t]) if (r[col]) await add(r[col], data.files[r[col]])
  await add('logo', data.files.logo)
  const full = { format: 1, tables, prefs: data.prefs, files, created: now }
  const entries = data.tables.entries.map(e => clean({
    id: e.id, amount: e.amount, isIncome: !!e.isIncome, comment: e.comment ?? '', dateMillis: e.dateMillis,
    ryczaltCategory: e.ryczaltCategory, clientName: e.clientName,
    receiptFile: e.receiptPath && files[e.receiptPath] ? baseName(e.receiptPath) : undefined,
  }))
  const out = [['full.json', JSON.stringify(full)], ['backup.json', JSON.stringify(entries)], ['stock.json', JSON.stringify(Object.fromEntries(STOCK_TABLES.map(t => [t, tables[t]])))]]
  for (const [key, b] of body) out.push(['files/' + key, b])
  const names = new Set()
  for (const e of data.tables.entries) {
    const n = e.receiptPath && files[e.receiptPath] ? baseName(e.receiptPath) : null
    if (n && !names.has(n)) { names.add(n); out.push(['receipts/' + n, body.get(files[e.receiptPath])]) }
  }
  return { blob: writeZip(out, new Date(now)), entries: entries.length }
}

const num = v => (typeof v === 'number' && Number.isFinite(v) ? v : null)
function entry(o, id) {
  const amount = num(o.amount), date = num(o.dateMillis)
  if (amount === null || date === null) throw new Error('bad entry')
  return clean({ ...o, id, amount, dateMillis: date, isIncome: !!o.isIncome })
}

/** Читает копию: { data, files } — готово для saveData. Копия до полного формата даёт только приходы и расходы. */
export async function readBackup(buffer) {
  const zip = readZip(buffer), json = async n => (zip.has(n) ? JSON.parse(text(await zip.get(n)())) : null)
  const old = await json('backup.json')
  if (!Array.isArray(old)) throw new Error('no backup.json')
  const data = emptyData(), files = {}
  const full = await json('full.json')
  if (!full) {
    data.tables.entries = old.map((o, i) => { const { receiptFile, ...r } = o; return entry(r, num(o.id) ?? i + 1) })
    for (const [i, o] of old.entries()) {
      const f = o.receiptFile && zip.get('receipts/' + o.receiptFile)
      if (!f) continue
      const b = await f(), key = 'img-' + await sha1(b) + '.' + (o.receiptFile.split('.').pop() || 'jpg')
      data.tables.entries[i].receiptPath = o.receiptFile; data.files[o.receiptFile] = key; files[key] = b
    }
    const stock = await json('stock.json')
    if (stock) for (const t of STOCK_TABLES) if (Array.isArray(stock[t])) data.tables[t] = stock[t]
    return { data, files, full: false, created: 0 }
  }
  if (!Array.isArray(full.tables?.entries)) throw new Error('no entries')
  for (const [t, rows] of Object.entries(full.tables)) if (Array.isArray(rows) && /^[a-z_]+$/.test(t)) data.tables[t] = rows
  data.tables.entries = full.tables.entries.map(e => entry(e, e.id))
  for (const i of data.tables.invoices) { i.isPhysicalPerson = !!i.isPhysicalPerson; i.isReceipt = !!i.isReceipt }
  for (const name of PREFS) for (const [k, cell] of Object.entries(full.prefs?.[name] ?? {})) if (keep(k) && Array.isArray(cell)) data.prefs[name][k] = cell
  for (const [path, key] of Object.entries(full.files ?? {})) {
    const f = zip.get('files/' + key) ?? zip.get('files/' + safe(key))
    if (!f) continue
    files[key] ??= await f(); data.files[path] = key
  }
  return { data, files, full: true, created: num(full.created) ?? 0 }
}

export const pref = (data, file, key, def) => data.prefs[file]?.[key]?.[1] ?? def
export function setPref(data, file, key, type, value) {
  if (value === null || value === undefined) delete data.prefs[file][key]
  else data.prefs[file][key] = [type, value]
}
export const fileName = (now = new Date()) => {
  const p = n => String(n).padStart(2, '0')
  return `FinArs_${now.getFullYear()}${p(now.getMonth() + 1)}${p(now.getDate())}_${p(now.getHours())}${p(now.getMinutes())}.zip`
}
