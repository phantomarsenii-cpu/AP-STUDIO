// Данные лежат только в этом браузере (IndexedDB): один документ «data» с теми же таблицами, что в базе Android,
// и файлы (фото, PDF) отдельно. Таблицы склада и заказов веб-версия не показывает, но хранит и возвращает в копию.
export const TABLES = ['entries', 'invoices', 'invoice_items', 'invoice_corrections', 'contractors', 'recurring_entries', 'inventory_records', 'inventory_sessions']
export const STOCK_TABLES = ['products', 'stock_moves', 'stock_lots', 'stock_lot_uses', 'recipe_items', 'orders', 'order_items']
export const ALL_TABLES = [...TABLES, ...STOCK_TABLES]
export const emptyData = () => ({
  format: 1, tables: Object.fromEntries(ALL_TABLES.map(t => [t, []])),
  prefs: { settings: {}, invoice_seller_data: {}, fa_look: {} }, files: {},
  web: { lastBackup: 0, changes: 0 },
})

let db
const open = () => (db ??= new Promise((ok, fail) => {
  const r = indexedDB.open('finars-web', 1)
  r.onupgradeneeded = () => { r.result.createObjectStore('data'); r.result.createObjectStore('files') }
  r.onsuccess = () => ok(r.result); r.onerror = () => fail(r.error); r.onblocked = () => fail(new Error('blocked'))
}))
const done = tx => new Promise((ok, fail) => { tx.oncomplete = () => ok(); tx.onerror = tx.onabort = () => fail(tx.error) })
const get = async (store, key) => {
  const r = (await open()).transaction(store).objectStore(store).get(key)
  return new Promise((ok, fail) => { r.onsuccess = () => ok(r.result); r.onerror = () => fail(r.error) })
}
export const loadData = async () => (await get('data', 'data')) ?? null
/** Всё или ничего: данные, новые файлы и удаления — в одной транзакции. */
export async function saveData(data, { put = {}, drop = [], clear = false } = {}) {
  const tx = (await open()).transaction(['data', 'files'], 'readwrite'), f = tx.objectStore('files')
  if (clear) f.clear()
  for (const [k, bytes] of Object.entries(put)) f.put(bytes, k)
  for (const k of drop) f.delete(k)
  tx.objectStore('data').put(data, 'data')
  await done(tx)
}
export const file = key => get('files', key)
export const nextId = rows => rows.reduce((m, r) => Math.max(m, r.id), 0) + 1
