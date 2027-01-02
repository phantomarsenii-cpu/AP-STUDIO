// Склад и заказы: те же правила, что в Android (StockService.kt, OrderService.kt, StockInsights.kt, ShoppingList.kt, StockUnits.kt).
// Работает прямо над таблицами данных. Каждое изменение — движение, товар лежит партиями, продажа берёт самую старую (FIFO).
import { DAY, quarterStatus } from './core.js'

export const EPS = 1e-6
export const clean = v => Math.round(v * 1e6) / 1e6
export const round2 = v => Math.round(v * 100) / 100
const sum = (l, f) => l.reduce((s, x) => s + f(x), 0)
const nextId = rows => rows.reduce((m, r) => Math.max(m, r.id), 0) + 1
const same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase()

// ---------------------------------------------------------------- единицы
const FAMILIES = [[['g', 1], ['dag', 10], ['kg', 1000]], [['г', 1], ['кг', 1000]], [['ml', 1], ['l', 1000]], [['мл', 1], ['л', 1000]], [['mm', 1], ['cm', 10], ['m', 1000]], [['мм', 1], ['см', 10], ['м', 1000]]]
export const UNITS = ['szt.', 'g', 'kg', 'ml', 'l', 'cm', 'm']
const unitKey = u => u.trim().replace(/\.+$/, '').toLowerCase()
const family = u => FAMILIES.find(f => f.some(x => x[0] === unitKey(u)))
const factor = (f, u) => f.find(x => x[0] === unitKey(u))?.[1]
export const compatible = u => family(u)?.map(x => x[0]) ?? [u]
export const unitIn = (list, u) => list.find(x => x === unitKey(u)) ?? list[0]
export function convert(q, from, to) {
  const f = family(from), a = f && factor(f, from), b = f && factor(f, to)
  return a && b ? clean(q * a / b) : q
}
const group = s => s.replace(/\B(?=(\d{3})+$)/g, '\u00a0')
/** 5 → «5», 0.25 → «0,25»: не больше трёх знаков. */
export function number(v) {
  const r = Math.round(v * 1000) / 1000, [a, b] = String(Math.abs(r)).split('.')
  return (r < 0 ? '\u2212' : '') + group(a) + (b ? ',' + b : '')
}
/** «200 g» вместо «0,2 kg». */
export function pretty(q, unit) {
  const f = family(unit)
  if (f && q !== 0 && Math.abs(q) < 1) {
    const k = factor(f, unit), small = f.filter(x => x[0] !== 'dag' && x[1] < k).at(-1)
    if (small) return number(convert(q, unit, small[0])) + '\u00a0' + small[0]
  }
  return number(q) + '\u00a0' + unit
}
/** Для поля ввода: без пробелов, с запятой. */
export const edit = (v, digits = 5) => { const k = 10 ** digits, r = Math.round(v * k) / k; return (Math.abs(r) < 1e-6 ? '0' : r.toFixed(digits).replace(/\.?0+$/, '')).replace('.', ',') }
export const describe = items => items.map(([n, q]) => (q === 1 ? n : `${n} × ${number(q)}`)).join(', ')
export const isLow = p => p.lowStockThreshold > 0 && p.quantity <= p.lowStockThreshold
export const newProduct = o => ({ name: '', quantity: 0, unit: 'szt.', lowStockThreshold: 0, priceNet: 0, priceSell: 0, marginPercent: 0, isMaterial: false, recipeYield: 1, ...o })
const margin = (sell, net) => (net > 0 ? (sell - net) / net * 100 : 0)
const MANUAL = ['OPENING', 'MANUAL', 'COUNT']

// ---------------------------------------------------------------- опаковки: «Knot 10szt», «Wosk 2kg»
const PACK = /(?:^|\s)(\d+(?:[.,]\d+)?)\s*(kg|g|dag|ml|l|m|cm|szt)\.?(?=\s|$)/iu
/** Содержимое одной упаковки из названия материала или null. */
export function packOf(p, kept) {
  if (!p.isMaterial || unitKey(p.unit) !== 'szt' || kept) return null
  const m = PACK.exec(p.name)
  if (!m) return null
  const q = Number(m[1].replace(',', '.')), u = m[2].toLowerCase(), name = (p.name.slice(0, m.index) + ' ' + p.name.slice(m.index + m[0].length)).replace(/\s+/g, ' ').trim().replace(/[\s,.;-]+$/, '')
  return q > 0 && !(u === 'szt' && q === 1) && name.length >= 2 ? { name, quantity: q, unit: u === 'szt' ? 'szt.' : u } : null
}

/** Все действия над складом. B — таблицы (их и меняем), now — часы (в проверках — заданные). */
export function stockOf(B, now = Date.now) {
  const P = id => B.products.find(p => p.id === id)
  const add = (t, row) => { const r = { id: nextId(B[t]), ...row }; B[t].push(r); return r }
  const drop = (t, f) => { B[t] = B[t].filter(r => !f(r)) }
  const lots = id => B.stock_lots.filter(l => l.productId === id)
  const openLots = id => lots(id).filter(l => l.quantityLeft > 0).sort((a, b) => a.dateMillis - b.dateMillis || a.id - b.id)
  const lot = id => B.stock_lots.find(l => l.id === id), lotOfMove = id => B.stock_lots.find(l => l.moveId === id)
  const moves = f => B.stock_moves.filter(f).sort((a, b) => a.id - b.id)
  const movesOf = id => B.stock_moves.filter(m => m.productId === id).sort((a, b) => b.dateMillis - a.dateMillis || b.id - a.id)
  const uses = f => B.stock_lot_uses.filter(f)
  const rows = id => B.recipe_items.filter(r => r.productId === id).sort((a, b) => a.id - b.id)
  const yieldOf = p => (p?.recipeYield > EPS ? p.recipeYield : 1)
  const sync = id => { const p = P(id); if (p) { p.quantity = sum(lots(id), l => l.quantityLeft); p.updatedAtMillis = now() } }

  /** Во сколько обойдётся следующая проданная штука. */
  function currentCost(id) {
    const first = openLots(id)[0]
    if (first?.unitCost > 0) return first.unitCost
    const p = P(id), known = p?.priceNet ?? 0, list = rows(id)
    if (!list.length) return known
    const s = sum(list, r => { const m = P(r.materialId); return r.quantity / yieldOf(p) * (m ? openLots(m.id)[0]?.unitCost ?? m.priceNet : 0) })
    return s > 0 ? s : known
  }
  function addLot(productId, quantity, unitCost, type, dateMillis, o = {}) {
    const q = clean(quantity), m = add('stock_moves', { productId, type, quantity: q, unitCost, unitPrice: 0, dateMillis, legacy: false, ...o })
    add('stock_lots', { productId, moveId: m.id, quantityIn: q, quantityLeft: q, unitCost, dateMillis }); sync(productId)
  }
  function take(productId, quantity, type, unitPrice, dateMillis, o = {}) {
    const fallback = currentCost(productId), from = []
    let need = clean(quantity), cost = 0
    for (const l of openLots(productId)) {
      if (need <= EPS) break
      const q = Math.min(need, l.quantityLeft); from.push([l, q]); cost += q * l.unitCost; need = clean(need - q)
    }
    cost += need * fallback
    const m = add('stock_moves', { productId, type, quantity: -clean(quantity), unitCost: quantity > EPS ? cost / quantity : 0, unitPrice, dateMillis, legacy: false, ...o })
    for (const [l, q] of from) { l.quantityLeft = clean(l.quantityLeft - q); add('stock_lot_uses', { moveId: m.id, lotId: l.id, quantity: q }) }
    sync(productId)
    return [cost, need]
  }
  function undo(m) {
    if (m.quantity < 0) {
      for (const u of uses(u => u.moveId === m.id)) { const l = lot(u.lotId); if (l) l.quantityLeft = clean(l.quantityLeft + u.quantity) }
      drop('stock_lot_uses', u => u.moveId === m.id); drop('stock_moves', x => x.id === m.id)
      if (m.legacy && P(m.productId)) return addLot(m.productId, -m.quantity, m.unitCost, 'RETURN', now())
    } else {
      const l = lotOfMove(m.id), used = l ? clean(l.quantityIn - l.quantityLeft) : 0
      if (l && used > EPS) { l.quantityIn = used; l.quantityLeft = 0; m.quantity = used; delete m.entryId; delete m.correctionId }
      else { if (l) drop('stock_lots', x => x.id === l.id); drop('stock_moves', x => x.id === m.id) }
    }
    sync(m.productId)
  }
  /** Исправили цену партии — пересчитываем продажи и изделия, которые из неё вышли. */
  function recost(lotId, depth = 0) {
    if (depth > 8) return
    for (const use of uses(u => u.lotId === lotId)) {
      const m = B.stock_moves.find(x => x.id === use.moveId), list = m && uses(u => u.moveId === m.id), qty = m ? -m.quantity : 0
      if (qty <= EPS) continue
      m.unitCost = (sum(list, u => u.quantity * (lot(u.lotId)?.unitCost ?? 0)) + Math.max(qty - sum(list, u => u.quantity), 0) * currentCost(m.productId)) / qty
      if (m.type !== 'PRODUCE_OUT' || m.opKey == null) continue
      const op = moves(x => x.opKey === m.opKey), made = op.find(x => x.type === 'PRODUCE_IN')
      if (!made) continue
      made.unitCost = made.quantity > EPS ? sum(op.filter(x => x.type === 'PRODUCE_OUT'), x => -x.quantity * x.unitCost) / made.quantity : 0
      const l = lotOfMove(made.id)
      if (l) { l.unitCost = made.unitCost; recost(l.id, depth + 1) }
    }
  }
  const unit = l => (l.quantity > EPS ? l.total / l.quantity : 0)
  function rememberPrice(id, cost, dateMillis) {
    const p = P(id)
    if (!p || cost <= 0 || dateMillis < lots(id).reduce((m, l) => Math.max(m, l.dateMillis), 0)) return
    p.priceNet = cost; p.marginPercent = p.priceSell > 0 ? margin(p.priceSell, cost) : 0
  }
  /** lines: [{ productId, quantity, total }]; link — { entryId | invoiceId, orderId } */
  function sell(lines, dateMillis, link) {
    let cost = 0
    for (const l of lines) {
      if (l.quantity <= EPS || !P(l.productId)) continue
      cost += take(l.productId, l.quantity, 'SALE', unit(l), dateMillis, link)[0]
      const p = P(l.productId)
      if (!(p.priceSell > 0) && !p.isMaterial && unit(l) > 0) { p.priceSell = round2(unit(l)); p.marginPercent = margin(p.priceSell, p.priceNet) }
    }
    const revenue = sum(lines, l => l.total)
    return { revenue, cost, earned: revenue - cost }
  }
  const ofEntry = id => moves(m => m.entryId === id)
  function saveEntrySale(entryId, lines, dateMillis, orderId) {
    ofEntry(entryId).forEach(undo)
    return sell(lines, dateMillis, { entryId, ...(orderId != null && { orderId }) })
  }
  function saveEntryPurchase(entryId, lines, dateMillis) {
    const old = ofEntry(entryId)
    for (const l of lines) {
      if (l.quantity <= EPS || !P(l.productId)) continue
      const i = old.findIndex(m => m.productId === l.productId && m.type === 'PURCHASE'), m = old[i], b = m && lotOfMove(m.id)
      if (b) {
        old.splice(i, 1)
        const used = clean(b.quantityIn - b.quantityLeft), q = Math.max(clean(l.quantity), used), was = b.unitCost
        Object.assign(m, { quantity: q, unitCost: unit(l), dateMillis }); Object.assign(b, { quantityIn: q, quantityLeft: clean(q - used), unitCost: unit(l), dateMillis })
        sync(l.productId); if (Math.abs(was - unit(l)) > 1e-9) recost(b.id)
      } else addLot(l.productId, l.quantity, unit(l), 'PURCHASE', dateMillis, { entryId })
      rememberPrice(l.productId, unit(l), dateMillis)
    }
    old.forEach(undo)
  }
  function onEntryDeleted(id) {
    ofEntry(id).forEach(undo)
    const o = B.orders.find(o => o.depositEntryId === id || o.saleEntryId === id)
    if (!o) return
    if (o.saleEntryId === id) { delete o.saleEntryId; delete o.doneMillis; o.status = 'OPEN' }
    if (o.depositEntryId === id) { delete o.depositEntryId; o.deposit = 0 }
  }
  function onInvoiceDeleted(id) {
    const c = new Set(B.invoice_corrections.filter(c => c.originalInvoiceId === id).map(c => c.id))
    moves(m => c.has(m.correctionId)).forEach(undo)
    moves(m => m.invoiceId === id && m.type === 'SALE').forEach(undo)
  }
  function saveReturn(correctionId, invoiceId, lines, dateMillis) {
    const sold = moves(m => m.invoiceId === invoiceId && m.type === 'SALE')
    for (const l of lines) if (l.quantity > EPS && P(l.productId)) addLot(l.productId, l.quantity, sold.find(m => m.productId === l.productId)?.unitCost ?? currentCost(l.productId), 'RETURN', dateMillis, { correctionId, unitPrice: unit(l) })
  }
  function setQuantity(id, quantity, type, dateMillis = now()) {
    const p = P(id)
    if (!p) return
    const diff = clean(Math.max(quantity, 0) - p.quantity)
    if (diff > EPS) addLot(id, diff, currentCost(id), type, dateMillis); else if (diff < -EPS) take(id, -diff, type, 0, dateMillis)
  }
  function createProduct(o) {
    const p = add('products', { ...newProduct(o), quantity: 0, updatedAtMillis: now() })
    if (o.quantity > EPS) addLot(p.id, o.quantity, p.priceNet, 'OPENING', now())
    return p.id
  }
  function updateProduct(id, next) {
    const p = P(id), old = p.priceNet, { quantity, ...rest } = next
    Object.assign(p, rest, { updatedAtMillis: now() })
    if (Math.abs(old - p.priceNet) > 1e-9) for (const l of lots(id).sort((a, b) => b.dateMillis - a.dateMillis || b.id - a.id)) {
      const m = B.stock_moves.find(x => x.id === l.moveId)
      if (MANUAL.includes(m?.type ?? 'OPENING') && Math.abs(l.unitCost - old) < 0.005) { l.unitCost = p.priceNet; if (m) m.unitCost = p.priceNet; recost(l.id) }
    }
    setQuantity(id, quantity, 'MANUAL')
  }
  function deleteProduct(id) {
    const L = new Set(lots(id).map(l => l.id)), M = new Set(movesOf(id).map(m => m.id))
    drop('stock_lot_uses', u => L.has(u.lotId) || M.has(u.moveId)); drop('stock_lots', l => l.productId === id); drop('stock_moves', m => m.productId === id)
    drop('recipe_items', r => r.productId === id || r.materialId === id); for (const i of B.order_items) if (i.productId === id) delete i.productId
    drop('products', p => p.id === id)
  }

  // ---------------------------------------------------------------- рецепты
  function recipe(id) {
    const p = P(id), items = p ? rows(id).filter(r => P(r.materialId)).map(r => { const m = P(r.materialId), perPiece = r.quantity / yieldOf(p); return { material: m, perPiece, unitCost: currentCost(m.id), enough: perPiece > EPS ? Math.floor(m.quantity / perPiece + 1e-6) : Infinity } }) : []
    if (!items.length) return null
    const weak = items.reduce((a, b) => (b.enough < a.enough ? b : a))
    return { product: p, items, cost: sum(items, i => i.perPiece * i.unitCost), canMake: weak.enough, weak }
  }
  function saveRecipe(id, yieldQty, items) {
    drop('recipe_items', r => r.productId === id)
    for (const [materialId, quantity] of items) if (quantity > EPS && materialId !== id) add('recipe_items', { productId: id, materialId, quantity })
    if (P(id)) P(id).recipeYield = yieldQty > EPS ? yieldQty : 1
  }
  function produce(id, quantity, dateMillis = now()) {
    const r = recipe(id)
    if (!r) return 0
    let opKey = `make_${dateMillis}_${id}`
    while (B.stock_moves.some(m => m.opKey === opKey)) opKey += '_'
    const cost = sum(r.items, i => take(i.material.id, i.perPiece * quantity, 'PRODUCE_OUT', 0, dateMillis, { opKey })[0]), each = quantity > EPS ? cost / quantity : 0
    addLot(id, quantity, each, 'PRODUCE_IN', dateMillis, { opKey }); rememberPrice(id, each, dateMillis)
    return each
  }
  /** false — часть сделанного уже продана. */
  function undoProduction(opKey) {
    const op = moves(m => m.opKey === opKey), made = op.find(m => m.type === 'PRODUCE_IN'), l = made && lotOfMove(made.id)
    if (l && l.quantityIn - l.quantityLeft > EPS) return false
    if (made) undo(made)
    op.filter(m => m.type === 'PRODUCE_OUT').forEach(undo)
    return true
  }
  function makeFirst(product, count, used) {
    const id = product.id ?? createProduct(product)
    saveRecipe(id, count, used); produce(id, count)
    return id
  }
  const afterOpening = (q, k, u) => (compatible(u).length === 1 && Math.abs(q - Math.round(q)) < EPS ? q : clean(q * k))
  const recipesAfterOpening = (id, k, u) => B.recipe_items.filter(r => r.materialId === id && P(r.productId)).map(r => [P(r.productId).name, clean(afterOpening(r.quantity, k, u) / yieldOf(P(r.productId)))])
  function openPacks(id, k, name, u, haveNow) {
    const p = P(id), L = new Set(lots(id).map(l => l.id))
    if (!p || k <= EPS) return
    for (const x of uses(u => L.has(u.lotId))) x.quantity = clean(x.quantity * k)
    for (const l of lots(id)) { l.quantityIn = clean(l.quantityIn * k); l.quantityLeft = clean(l.quantityLeft * k); l.unitCost /= k }
    for (const m of movesOf(id)) { m.quantity = clean(m.quantity * k); m.unitCost /= k; m.unitPrice /= k }
    for (const i of B.order_items) if (i.productId === id) { i.quantity = clean(i.quantity * k); i.unitPrice /= k }
    for (const r of B.recipe_items) if (r.materialId === id) r.quantity = afterOpening(r.quantity, k, u)
    Object.assign(p, { name: B.products.some(x => x.id !== id && same(x.name, name)) ? name + ' 2' : name, unit: u, priceNet: p.priceNet / k, priceSell: p.priceSell / k, lowStockThreshold: clean(p.lowStockThreshold * k) })
    sync(id)
    if (haveNow != null && haveNow >= 0) setQuantity(id, haveNow, 'COUNT')
  }
  const isBought = id => movesOf(id).some(m => m.type === 'PURCHASE')
  /** Пустые банки и готовые свечи под одним именем: сделанное становится новой вещью. null — уже продано, не разделить. */
  function splitMade(id, newName) {
    const p = P(id), list = rows(id).map(r => [r.materialId, r.quantity]), made = movesOf(id).filter(m => m.type === 'PRODUCE_IN' && m.opKey != null)
    if (made.some(m => { const l = lotOfMove(m.id); return l && l.quantityIn - l.quantityLeft > EPS })) return null
    for (const m of made) undoProduction(m.opKey)
    const y = yieldOf(p), n = sum(made, m => m.quantity), last = movesOf(id).filter(m => m.type === 'PURCHASE').reduce((a, b) => (!a || b.dateMillis > a.dateMillis ? b : a), null)
    drop('recipe_items', r => r.productId === id); p.priceNet = last?.unitCost ?? p.priceNet; p.recipeYield = 1
    const to = createProduct({ name: newName, priceSell: p.priceSell })
    saveRecipe(to, y, [[id, y], ...list])
    if (n > EPS) produce(to, n)
    return to
  }

  // ---------------------------------------------------------------- заказы
  const itemsOf = id => B.order_items.filter(i => i.orderId === id).sort((a, b) => a.id - b.id)
  const openOrders = () => B.orders.filter(o => o.status === 'OPEN').sort((a, b) => a.dueMillis - b.dueMillis || a.id - b.id)
  const reserved = id => sum(openOrders(), o => sum(itemsOf(o.id).filter(i => i.productId === id), i => i.quantity))
  const entry = id => (id == null ? null : B.entries.find(e => e.id === id))
  /** o — { id?, clientName, dueMillis, deposit, note }; comment(text) — подпись задатка. */
  function saveOrder(o, items, comment) {
    const total = round2(sum(items, i => i.quantity * i.unitPrice)), deposit = Math.min(Math.max(o.deposit, 0), total)
    let row = o.id != null && B.orders.find(x => x.id === o.id)
    if (row) Object.assign(row, o, { total, deposit }); else row = add('orders', { status: 'OPEN', createdMillis: now(), ...o, total, deposit })
    drop('order_items', i => i.orderId === row.id)
    for (const { productId, name, quantity, unitPrice } of items) add('order_items', { orderId: row.id, ...(productId != null && { productId }), name, quantity, unitPrice })
    const old = entry(row.depositEntryId), text = comment(describe(items.map(i => [i.name, i.quantity])))
    if (deposit > 0 && old) Object.assign(old, { amount: deposit, clientName: row.clientName, comment: text })
    else if (deposit > 0) row.depositEntryId = add('entries', { amount: deposit, isIncome: true, comment: text, dateMillis: now(), clientName: row.clientName }).id
    else if (old) { drop('entries', e => e.id === old.id); delete row.depositEntryId }
    return row.id
  }
  function completeOrder(id, comment) {
    const o = B.orders.find(x => x.id === id && x.status === 'OPEN')
    if (!o) return null
    const items = itemsOf(id), at = now(), dep = entry(o.depositEntryId), rest = round2(o.total - (dep?.amount ?? 0))
    const entryId = rest > 0 || !dep ? add('entries', { amount: rest, isIncome: true, dateMillis: at, clientName: o.clientName, comment: comment(describe(items.map(i => [i.name, i.quantity]))) }).id : dep.id
    const s = saveEntrySale(entryId, items.filter(i => i.productId != null).map(i => ({ productId: i.productId, quantity: i.quantity, total: round2(i.quantity * i.unitPrice) })), at, id)
    Object.assign(o, { status: 'DONE', saleEntryId: entryId, doneMillis: at })
    return { revenue: o.total, cost: s.cost, earned: o.total - s.cost, rest: Math.max(rest, 0) }
  }
  function cancelOrder(id, keepDeposit) {
    const o = B.orders.find(x => x.id === id)
    if (!o) return
    if (!keepDeposit) { if (o.depositEntryId != null) drop('entries', e => e.id === o.depositEntryId); delete o.depositEntryId; o.deposit = 0 }
    Object.assign(o, { status: 'CANCELLED', doneMillis: now() })
  }
  const deleteOrder = id => { drop('order_items', i => i.orderId === id); drop('orders', o => o.id === id) }
  /** Открытые заказы: кто раньше забирает, тому и товар. */
  function orders() {
    const free = new Map(B.products.map(p => [p.id, p.quantity])), ordered = new Map()
    return openOrders().map(order => {
      const items = itemsOf(order.id), lacking = new Map(), missing = []
      for (const i of items) {
        const p = i.productId != null && P(i.productId)
        if (!p) continue
        const have = Math.max(free.get(p.id), 0), lack = clean(i.quantity - have)
        free.set(p.id, have - i.quantity); ordered.set(p.id, (ordered.get(p.id) ?? 0) + i.quantity)
        if (lack > EPS) { lacking.set(p.id, (lacking.get(p.id) ?? 0) + lack); missing.push([p.name, pretty(lack, p.unit)]) }
      }
      const toMake = [...lacking].filter(([id]) => recipe(id)).map(([id, own]) => { const all = clean(ordered.get(id) - Math.max(P(id).quantity, 0)); return { productId: id, quantity: all, earlier: Math.max(clean(all - own), 0) } })
      return { order, items, missing, toMake }
    })
  }
  const closedOrders = () => B.orders.filter(o => o.status !== 'OPEN').sort((a, b) => b.dueMillis - a.dueMillis || b.id - a.id).map(order => ({ order, items: itemsOf(order.id), missing: [], toMake: [] }))

  // ---------------------------------------------------------------- что купить, что зарабатывает
  function shopping() {
    const free = new Map(B.products.map(p => [p.id, Math.max(p.quantity, 0)])), need = new Map(), why = new Map(), byName = (a, b) => a.product.name.toLowerCase().localeCompare(b.product.name.toLowerCase())
    const want = (id, q, reason, depth) => {
      if (!free.has(id)) return
      const used = Math.min(free.get(id), q), lack = clean(q - used)
      free.set(id, free.get(id) - used)
      if (lack <= EPS) return
      const r = depth < 5 ? recipe(id) : null
      if (r) for (const i of r.items) want(i.material.id, i.perPiece * lack, reason, depth + 1)
      else { need.set(id, (need.get(id) ?? 0) + lack); why.set(id, (why.get(id) ?? new Set()).add(reason)) }
    }
    for (const o of openOrders()) for (const i of itemsOf(o.id)) if (i.productId != null) want(i.productId, i.quantity, i.name, 0)
    return [
      ...[...need].map(([id, q]) => ({ product: P(id), need: roundUp(q, P(id).unit), forWhat: [...why.get(id)] })).sort(byName),
      ...B.products.filter(p => !need.has(p.id) && p.lowStockThreshold > 0 && free.get(p.id) <= p.lowStockThreshold && !recipe(p.id)).map(product => ({ product, need: 0, forWhat: [] })).sort(byName),
    ]
  }
  function profit(p, from = 0) {
    const all = movesOf(p.id), list = all.filter(m => m.dateMillis >= from && (m.type === 'SALE' || (m.type === 'RETURN' && m.unitPrice > 0)))
    const sales = all.filter(m => m.type === 'SALE'), quiet = sales.length ? sales[0].dateMillis : all.at(-1)?.dateMillis ?? now()
    const revenue = sum(list, m => -m.quantity * m.unitPrice), cost = sum(list, m => -m.quantity * m.unitCost), idleDays = Math.max(Math.trunc((now() - quiet) / DAY), 0)
    return { product: p, sold: clean(sum(list, m => -m.quantity)), revenue, cost, earned: revenue - cost, idleDays, idle: p.quantity > EPS && idleDays >= 45 }
  }
  const goods = () => B.products.filter(p => !p.isMaterial)
  const profits = from => goods().map(p => profit(p, from)).sort((a, b) => b.earned - a.earned)
  /** Товар, в котором понятнее всего считать лимит. */
  function star() {
    const since = now() - 90 * DAY, sold = id => sum(B.stock_moves.filter(m => m.productId === id && m.type === 'SALE' && m.dateMillis >= since), m => -m.quantity)
    return goods().filter(p => p.priceSell > 0).map(p => [p, sold(p.id), p.quantity * p.priceSell]).sort((a, b) => b[1] - a[1] || b[2] - a[2])[0]?.[0] ?? null
  }
  return {
    P, goods, movesOf, currentCost, openLots, ofEntry, saveEntrySale, saveInvoiceSale: (id, lines, at) => sell(lines, at, { invoiceId: id }), saveEntryPurchase, onEntryDeleted, onInvoiceDeleted,
    saveReturn, onCorrectionDeleted: id => moves(m => m.correctionId === id).forEach(undo), setQuantity, createProduct, updateProduct, deleteProduct,
    recipe, recipeRows: rows, saveRecipe, produce, undoProduction, makeFirst, recipesAfterOpening, openPacks, isBought, splitMade,
    usedIn: id => B.recipe_items.filter(r => r.materialId === id).map(r => recipe(r.productId)).filter(Boolean).map(r => ({ product: r.product, enough: r.items.find(i => i.material.id === id)?.enough ?? 0 })),
    itemsOf, openOrders, reserved, saveOrder, completeOrder, cancelOrder, deleteOrder, orders, closedOrders, shopping, profit, profits, star,
    shelfValue: () => sum(goods(), p => p.quantity * p.priceSell),
  }
}

/** Штук не покупают по половине, граммы округляем. */
export function roundUp(q, unit) {
  const step = ['szt', 'opak', 'para', 'kpl', 'pcs', 'шт', 'уп', 'g', 'ml'].includes(unitKey(unit)) ? 1 : 0.01
  return clean(Math.ceil(clean(q / step) - 1e-6) * step)
}
/** Остаток лимита квартала: сколько ещё можно продать. except — правим эту запись, её не считаем. */
export function limitLeft(entries, ms, except) {
  const s = quarterStatus(except == null ? entries : entries.filter(e => e.id !== except), ms), left = s.limit - s.used
  return { ...s, left, pieces: price => (price > 0 ? Math.max(Math.floor((left + 1e-6) / price), 0) : 0) }
}
