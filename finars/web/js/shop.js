// Склад: товары, материалы, рецепты, заказы, список покупок, заработок. Правила — stock.js, вид — как в Android
// (MagazinFragment, ProductActivity, StockDialogs, MakeActivity, RecipeActivity, OrdersActivity, OrderEditActivity…).
import * as C from './core.js'
import { nextId } from './store.js'
import { setPref, sha1 } from './backup.js'
import { step } from './funnel.js'
import { icon } from './icons.js'
import { EPS, UNITS, clean, compatible, convert, describe, edit, isLow, newProduct, number as qty, packOf, pretty, round2, stockOf, unitIn } from './stock.js'
import { $, TAB, T, act, ask, bar, change, choose, data, dmy, empty, esc, field, head, iso, lang, limitNow, newPath, note, number, onSeg, openSheet, otherIncome, pair, pickPhoto, quarterName, refresh, segment, segs, sendText, setVal, settings, shut, shutAll, stepper, stock, stop, submit, t, thisYear, thumb, toast, topSheet, val, view, zl } from './ui.js'

Object.assign(TAB, { product: 'stock', profit: 'stock', shopping: 'stock', count: 'stock' })
const link = (href, ic, title, extra = '') => `<a class="card row" href="#${href}"><span class="badge">${icon(ic)}</span><span class="t grow">${title}</span>${extra}</a>`
/** Цена грамма бывает долей гроша — тогда знаков больше. */
export const unitMoney = v => (v > 0 && v < 0.1 ? v.toFixed(4).replace(/0+$/, '').replace('.', ',') + '\u00a0zł' : zl(v))
const KINDS = () => [['goods', t('st_kind_goods')], ['material', t('st_kind_material')]]
const pack = p => packOf(p, settings('pack_ok_' + p.id, false))
const catText = (key, text) => t(key) + ' — ' + text

// ------------------------------------------------------------------ общие окна
/** Остаток лимита после продажи: спокойно, предупреждение или «превысишь на …». */
export function limitText(l, amount) {
  const after = l.left - amount, name = quarterName(l)
  return after < 0 ? [t('st_limit_over', zl(-after), name), 'red'] : [t('st_limit_after', zl(after)), after < l.limit * 0.1 ? 'orange' : 'dim']
}
const say = (form, sel, text, cls = 'dim') => { const p = $(sel, form); p.textContent = text; p.className = 'small ' + cls; p.hidden = !text }
/** «Продано!» — сколько осталось на самом деле и что с лимитом. */
export function soldSummary(r, aside = 0) {
  const [lim, cls] = limitText(limitNow(), 0)
  openSheet(t('st_sold_title'), `<div>${pair(t('st_row_sale'), zl(r.revenue))}${r.cost > 0 ? pair(t('st_row_cost'), '− ' + zl(r.cost)) : ''}<div class="pair sum"><span class="t">${t('st_row_earned')}</span><b class="${r.earned >= 0 ? 'green' : 'red'}" style="font-size:24px">${zl(r.earned)}</b></div></div>${aside >= 0.01 ? note(t('st_set_aside', zl(aside))) : ''}${note(lim, cls)}${submit(t('st_ok'))}`, () => {})
}
const taxNow = () => { const y = thisYear(); return C.yearStatus(T().entries, y, otherIncome(y)).tax }
/** Сохраняет и говорит, сколько отложить на налог с этого. */
export async function withAside(run) { const before = taxNow(), r = await run(); return [r, Math.max(taxNow() - before, 0)] }

/** Количество и сумма одной позиции → { quantity, total } или null. Продажа спрашивает цену за штуку, покупка — сумму с чека. */
export function lineSheet(p, { sale, title, quantity = 1, total = null, ok = t('st_add') }) {
  return new Promise(done => {
    const units = compatible(p.unit), many = units.length > 1; let unit = many ? unitIn(units, p.unit) : p.unit, got = null
    const first = total !== null ? edit(sale ? round2(total / quantity) : total) : sale && p.priceSell > 0 ? edit(p.priceSell) : ''
    const form = openSheet(title, `<div class="f">${esc(many ? t('st_quantity_plain') : t('st_quantity', p.unit))}${stepper('q', quantity, t('st_quantity_plain'))}</div>${many ? segment('unit', units.map(u => [u, u]), unit) : ''}
      ${field('money', t(sale ? 'st_price_each' : 'st_total_paid') + ', zł', first, 'inputmode="decimal" placeholder="0"')}<p data-note></p>${submit(ok)}`, f => {
      const q = number(f, 'q') ?? 0, m = number(f, 'money') ?? 0
      if (q <= 0) return stop(f, f.elements.q, t('st_fill_quantity'))
      if (sale && m <= 0) return stop(f, f.elements.money, t('st_fill_quantity'))
      got = { quantity: clean(convert(q, unit, p.unit)), total: round2(sale ? m * q : m) }
    })
    const show = () => { const q = number(form, 'q') ?? 0, m = number(form, 'money') ?? 0; say(form, '[data-note]', q <= 0 || m <= 0 ? '' : sale ? t('st_sum_only', zl(q * m)) : t('st_unit_cost', unitMoney(m / convert(q, unit, p.unit)), p.unit)) }
    form.addEventListener('input', show); onSeg(form, 'unit', u => { unit = u; show() }); show()
    topSheet().addEventListener('gone', () => done(got))
  })
}

/** Список товаров с поиском и «+ Новый». what: goods | materials | all. → товар, { create: имя } при ownNew, или null. */
export function pickProduct(what, title, { exclude = [], ownNew = false } = {}) {
  const all = T().products.filter(p => !exclude.includes(p.id) && (what !== 'goods' || !p.isMaterial)).sort((a, b) => (what === 'materials' ? !!b.isMaterial - !!a.isMaterial : 0) || a.name.toLowerCase().localeCompare(b.name.toLowerCase()))
  if (what === 'materials' && !all.length) return createSheet({ material: true, withStock: true })
  return new Promise(done => {
    let got = null, make = null
    const add = `<button type="button" class="btn ${ownNew ? 'main' : ''}" data-new>${t(what === 'materials' ? 'st_new_material' : 'st_new_product')}</button>`
    const form = openSheet(title, `${ownNew ? add : ''}${all.length > 6 ? `<label class="search">${icon('search')}<input class="in" type="search" name="find" placeholder="${t('st_search')}" aria-label="${t('st_search')}"></label>` : ''}<div class="list" data-rows></div>${ownNew ? '' : add}`, () => false), box = topSheet()
    const draw = () => {
      const s = (form.elements.find?.value ?? '').trim().toLowerCase(), rows = all.filter(p => !s || p.name.toLowerCase().includes(s) || p.barcode?.includes(s))
      $('[data-rows]', form).innerHTML = rows.slice(0, 40).map(p => `<button type="button" class="item" data-pick="${p.id}">${thumb(p.photoPath, p.isMaterial ? 'box' : 'tag')}<span class="grow t">${esc(p.name)}</span><span class="num dim small">${pretty(p.quantity, p.unit)}</span></button>`).join('') || note(t(all.length ? 'search_no_results' : 'st_pick_empty'))
      box.dirty = false
    }
    form.addEventListener('input', draw); draw()
    form.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.name === 'find') { e.preventDefault(); const b = form.querySelectorAll('[data-pick]'); if (b.length === 1) b[0].click() } }) // сканер на компьютере печатает код и жмёт Enter
    form.addEventListener('click', e => {
      const b = e.target.closest('[data-pick],[data-new]')
      if (!b) return
      if (b.dataset.pick) got = stock().P(+b.dataset.pick); else make = { name: (form.elements.find?.value ?? '').trim() }
      shut(box)
    })
    box.addEventListener('gone', async () => done(got ?? (make && (ownNew ? { create: make.name } : await createSheet({ name: make.name, material: what === 'materials', askKind: what === 'all', withStock: what === 'materials' })))))
  })
}
const unitChips = cur => `<div class="chips">${UNITS.map(u => `<button type="button" data-unit="${u}" aria-pressed="${u === cur}">${u}</button>`).join('')}</div>`
const wireUnits = (form, then = () => {}) => {
  const show = () => { for (const b of form.querySelectorAll('[data-unit]')) b.setAttribute('aria-pressed', b.dataset.unit === val(form, 'unit')); then() }
  form.addEventListener('click', e => { const b = e.target.closest('[data-unit]'); if (b) setVal(form.elements.unit, b.dataset.unit) })
  form.elements.unit.addEventListener('input', show); show()
}
/** Новый товар в трёх полях; остальное — потом в его карточке. → товар или null. */
export function createSheet({ name = '', material = false, askKind = false, withStock = false }) {
  return new Promise(done => {
    let isMaterial = material, id = null
    const form = openSheet(t(material && !askKind ? 'st_new_material' : 'st_new_product'), `${askKind ? segment('kind', KINDS(), material ? 'material' : 'goods') : ''}${field('name', t('product_name'), name)}<div class="f">${field('unit', t('product_unit'), 'szt.')}${unitChips('szt.')}</div><div data-price>${field('price', t('product_price_sell') + ', zł', '', 'inputmode="decimal" placeholder="0"')}</div>
      ${withStock ? `${field('have', t('nw_have'), '', 'inputmode="decimal" placeholder="0"')}${field('paid', t('nw_paid') + ', zł', '', 'inputmode="decimal" placeholder="0"')}${note(t('nw_not_expense'))}` : ''}${submit(t('st_add'))}`, async f => {
      const n = val(f, 'name')
      if (!n) return stop(f, f.elements.name, t('st_fill_name'))
      const q = withStock ? Math.max(number(f, 'have') ?? 0, 0) : 0
      id = await change(d => stockOf(d.tables).createProduct({ name: n, unit: val(f, 'unit') || 'szt.', quantity: q, priceNet: q > 0 ? (number(f, 'paid') ?? 0) / q : 0, priceSell: isMaterial ? 0 : number(f, 'price') ?? 0, isMaterial }))
    })
    const kind = () => { $('[data-price]', form).hidden = isMaterial }
    onSeg(form, 'kind', k => { isMaterial = k === 'material'; kind() }); kind(); wireUnits(form)
    topSheet().addEventListener('gone', () => { refresh(); done(id === null ? null : stock().P(id)) })
  })
}

// ------------------------------------------------------------------ продать, докупить, сделать
function sellSheet(p) {
  const s = stock(), cost = s.currentCost(p.id), reserved = s.reserved(p.id), names = C.clients(T().entries, T().invoices).map(c => c.name)
  const form = openSheet(t('st_sell_title', p.name), `<div class="f">${esc(t('st_quantity', p.unit))}${stepper('q', 1, t('st_quantity_plain'))}</div>${field('price', t('st_price_each') + ', zł', p.priceSell > 0 ? edit(p.priceSell) : '', 'inputmode="decimal" placeholder="0"')}
    ${field('client', t('client_label'), '', `placeholder="${t('client_hint')}" list="sellNames"`)}<datalist id="sellNames">${names.map(n => `<option value="${esc(n)}">`).join('')}</datalist><div class="stack" style="gap:6px"><p data-sum></p><p data-stock></p><p data-limit></p></div>${submit(t('st_sold_button'))}`, async f => {
    const q = number(f, 'q') ?? 0, each = number(f, 'price') ?? 0
    if (q <= 0) return stop(f, f.elements.q, t('amount_invalid_toast'))
    if (each <= 0) return stop(f, f.elements.price, t('amount_invalid_toast'))
    const total = round2(q * each), client = val(f, 'client'), now = Date.now()
    const [r, aside] = await withAside(() => change(d => {
      const id = nextId(d.tables.entries)
      d.tables.entries.push({ id, amount: total, isIncome: true, comment: catText('category_sale', describe([[p.name, q]])), dateMillis: now, ...(client && { clientName: client }) })
      return stockOf(d.tables).saveEntrySale(id, [{ productId: p.id, quantity: q, total }], now)
    }))
    step('sale'); refresh(); setTimeout(() => soldSummary(r, aside))
  })
  const show = () => {
    const q = number(form, 'q') ?? 0, total = q * (number(form, 'price') ?? 0), left = total - q * cost, free = p.quantity - reserved
    say(form, '[data-sum]', cost > 0 ? t('st_sum_and_left', zl(total), zl(left)) : t('st_sum_only', zl(total)), 't ' + (cost > 0 && left < 0 ? 'red' : 'green'))
    say(form, '[data-stock]', q > p.quantity + EPS ? t('st_only_in_stock', pretty(p.quantity, p.unit)) : reserved > 0 && q > free + EPS ? t('st_reserved_note', pretty(reserved, p.unit)) : '', 'orange')
    say(form, '[data-limit]', ...limitText(limitNow(), total))
  }
  form.addEventListener('input', show); show()
}
export async function buySheet(p, quantity = 1) {
  const l = await lineSheet(p, { sale: false, title: t('st_buy_title', p.name), quantity })
  if (!l) return false
  const now = Date.now()
  await change(d => {
    const s = stockOf(d.tables)
    if (l.total <= 0) return s.setQuantity(p.id, s.P(p.id).quantity + l.quantity, 'MANUAL', now) // даром или из запаса: без расхода
    const id = nextId(d.tables.entries)
    d.tables.entries.push({ id, amount: l.total, isIncome: false, comment: catText('category_materials', `${p.name} × ${pretty(l.quantity, p.unit)}`), dateMillis: now })
    s.saveEntryPurchase(id, [{ productId: p.id, ...l }], now)
  })
  refresh(); toast(t('st_bought_toast', pretty(l.quantity, p.unit), zl(l.total)))
  return true
}
const needRow = (m, need) => { const short = need > m.quantity + EPS; return pair(m.name, short ? t('st_need_have', pretty(need, m.unit), pretty(m.quantity, m.unit)) : pretty(need, m.unit), short ? 'red' : '') }
function makeSheet(p) {
  const r = stock().recipe(p.id)
  const form = openSheet(t('st_make_title', p.name), `${stepper('q', 1, t('st_quantity_plain'))}<h2 class="dim small">${t('st_make_uses')}</h2><div data-need></div><div><p class="t">${t('st_make_cost', zl(r.cost))}</p>${note(t('st_can_make', r.canMake))}</div>${submit(t('st_make_button'))}`, async f => {
    const q = number(f, 'q') ?? 0
    if (q <= 0) return stop(f, f.elements.q, t('st_fill_quantity'))
    await change(d => stockOf(d.tables).produce(p.id, q)); refresh(); toast(t('st_made_toast', pretty(q, p.unit)))
  })
  const show = () => { const q = number(form, 'q') ?? 0; $('[data-need]', form).innerHTML = r.items.map(i => needRow(i.material, clean(i.perPiece * q))).join('') }
  form.addEventListener('input', show); show()
}
/** «Сделать недостающее» в заказе: всё, на что есть рецепт, одним подтверждением. */
function makeMissing(what) {
  const s = stock(), plan = what.map(w => ({ ...w, r: s.recipe(w.productId) })).filter(w => w.r), needs = new Map()
  for (const w of plan) for (const i of w.r.items) needs.set(i.material.id, clean((needs.get(i.material.id) ?? 0) + i.perPiece * w.quantity))
  openSheet(t('or_make_title'), `<div>${plan.map(w => pair(w.r.product.name, pretty(w.quantity, w.r.product.unit)) + (w.earlier > EPS ? note(t('or_make_earlier', pretty(w.earlier, w.r.product.unit))) : '')).join('')}</div><h2 class="dim small">${t('st_make_uses')}</h2><div>${[...needs].map(([id, n]) => needRow(s.P(id), n)).join('')}</div>${submit(t('st_make_button'))}`, async () => {
    await change(d => { const k = stockOf(d.tables), now = Date.now(); plan.forEach((w, i) => k.produce(w.productId, w.quantity, now + i)) })
    refresh(); toast(t('st_made_toast', plan.map(w => w.r.product.name + ' ' + pretty(w.quantity, w.r.product.unit)).join(', ')))
  })
}

/** Строки материалов для рецепта и «Сделать из материалов». */
const rowHtml = (r, i) => { const units = compatible(r.unit); return `<div class="card stack" data-ing="${i}" style="gap:10px"><div class="between"><span class="t">${esc(r.m.name)}</span><button type="button" class="round" data-del="${i}" aria-label="${t('delete_entry')}">${icon('close')}</button></div><div class="${units.length > 1 ? 'two' : 'row unit'}"><input class="in" name="ing${i}" inputmode="decimal" autocomplete="off" placeholder="0" aria-label="${esc(r.m.name)}" value="${r.q > 0 ? edit(r.q) : ''}">${units.length > 1 ? segment('ingUnit' + i, units.map(u => [u, u]), unitIn(units, r.unit)) : `<span class="dim" style="white-space:nowrap">${esc(r.unit)}</span>`}</div><p class="small dim" data-have></p></div>` }
const base = r => clean(convert(r.q, r.unit, r.m.unit))
function wireRows(form, rows, { render, recount }) {
  form.addEventListener('click', async e => {
    const del = e.target.closest('[data-del]'), add = e.target.closest('[data-addmat]')
    if (del) { rows.splice(+del.dataset.del, 1); render() }
    if (add) { const m = await pickProduct('materials', t('st_pick_material'), { exclude: [...rows.map(r => r.m.id), ...(add.dataset.addmat ? [+add.dataset.addmat] : [])] }); if (m) { rows.push(rows.make(m)); topSheet().dirty = true; render() } }
  })
  form.addEventListener('input', e => { const m = /^ing(\d+)$/.exec(e.target.name); if (m) { const r = rows[+m[1]]; r.q = C.parseNumber(e.target.value) ?? 0; r.follows = false } recount() })
  form.addEventListener('seg', e => { const m = /^ingUnit(\d+)$/.exec(e.target.closest('[data-seg]').dataset.seg); if (m) { rows[+m[1]].unit = e.detail; recount() } })
}
function recipeSheet(p) {
  const s = stock(), rows = s.recipeRows(p.id).filter(r => s.P(r.materialId)).map(r => {
    const m = s.P(r.materialId), fam = compatible(m.unit), small = fam.length > 1 && r.quantity < 1 // 0,2 kg понятнее как 200 g
    return { m, cost: s.currentCost(m.id), q: small ? convert(r.quantity, m.unit, fam[0]) : r.quantity, unit: small ? fam[0] : fam.length > 1 ? unitIn(fam, m.unit) : m.unit }
  })
  rows.make = m => ({ m, cost: s.currentCost(m.id), q: 1, unit: m.unit })
  const form = openSheet(t('st_recipe_title'), `<p class="t">${esc(p.name)}</p><div class="f">${t('st_yield')}${stepper('yield', p.recipeYield > 0 ? p.recipeYield : 1, t('st_yield'))}</div><div class="stack" data-rows></div><button type="button" class="btn" data-addmat="${p.id}">${t('st_add_material')}</button><div><p class="t" data-cost></p><p class="small dim" data-enough></p></div>${submit(t('save'))}`, async f => {
    await change(d => stockOf(d.tables).saveRecipe(p.id, number(f, 'yield') ?? 1, rows.map(r => [r.m.id, base(r)]))); refresh(); toast(t('saved'))
  })
  const recount = () => {
    const y = number(form, 'yield') > 0 ? number(form, 'yield') : 1, used = rows.filter(r => base(r) > 0)
    $('[data-cost]', form).textContent = t('st_make_cost', zl(rows.reduce((x, r) => x + base(r) * r.cost, 0) / y))
    $('[data-enough]', form).textContent = used.length ? t('st_can_make', Math.min(...used.map(r => Math.floor(r.m.quantity / (base(r) / y) + 1e-6)))) : t('st_recipe_empty')
  }
  const render = () => { $('[data-rows]', form).innerHTML = rows.map(rowHtml).join(''); form.querySelectorAll('[data-have]').forEach((x, i) => { x.textContent = t('st_have', pretty(rows[i].m.quantity, rows[i].m.unit)) }); recount() }
  wireRows(form, rows, { render, recount }); render()
}
/** Сделать из материалов: новая вещь (или известная без рецепта), сколько штук и что на них ушло. */
function craftSheet({ product = null, name = '', using = null } = {}) {
  const s = stock(), rows = [], SMALL = { kg: 'g', l: 'ml', m: 'cm', кг: 'г', л: 'мл', м: 'см' }
  const count = () => number(form, 'count') ?? 0
  // Штучное: по одной на каждую вещь и растёт вместе с ними. На вес: пустое поле в граммах, чтобы не гадать.
  rows.make = m => ({ m, cost: s.currentCost(m.id), ...(compatible(m.unit).length > 1 ? { q: 0, unit: SMALL[m.unit.trim().toLowerCase()] ?? m.unit } : { q: form ? count() : 1, unit: m.unit, follows: true }) })
  let form = null
  if (using) rows.push(rows.make(using))
  form = openSheet(t('mk_title'), `${product ? `<p class="t">${esc(product.name)}</p>` : field('name', t('mk_name'), name, `placeholder="${t('mk_name_hint')}"`)}<div class="f">${t('mk_count')}${stepper('count', 1, t('mk_count'))}</div>${product?.priceSell > 0 ? '' : field('price', t('mk_price') + ', zł', '', 'inputmode="decimal" placeholder="0"')}
    ${note(t('mk_used'))}<div class="stack" data-rows></div><button type="button" class="btn" data-addmat="${product?.id ?? ''}">${t('st_add_material')}</button><div data-total><p class="t" data-cost></p><p class="small" data-left></p></div>${submit(t('st_make_button'))}`, async f => {
    const n = product ? product.name : val(f, 'name'), price = f.elements.price ? number(f, 'price') ?? 0 : 0, c = count()
    if (!n) return stop(f, f.elements.name, t('st_fill_name'))
    if (!rows.length) return stop(f, null, t('mk_no_materials'))
    const bad = c <= 0 ? f.elements.count : f.elements['ing' + rows.findIndex(r => r.q <= 0)]
    if (bad) return stop(f, bad, t('mk_fill'))
    if (!product && stock().goods().some(x => x.name.trim().toLowerCase() === n.toLowerCase())) return stop(f, f.elements.name, t('mk_exists'))
    const id = await change(d => {
      const k = stockOf(d.tables), id = k.makeFirst(product ?? newProduct({ name: n, priceSell: price }), c, rows.map(r => [r.m.id, base(r)])), p = k.P(id)
      if (product && !(product.priceSell > 0) && price > 0) k.updateProduct(id, { ...p, priceSell: price, marginPercent: p.priceNet > 0 ? (price - p.priceNet) / p.priceNet * 100 : 0 })
      return id
    })
    toast(t('st_made_toast', pretty(c, product?.unit ?? 'szt.'))); go('product-' + id)
  })
  const recount = () => {
    const c = count()
    if (c > 0) rows.forEach((r, i) => { if (r.follows && r.q !== c) { r.q = c; form.elements['ing' + i].value = edit(c) } })
    form.querySelectorAll('[data-have]').forEach((x, i) => { const r = rows[i], short = base(r) > r.m.quantity + EPS; x.textContent = t(short ? 'mk_short' : 'st_have', pretty(r.m.quantity, r.m.unit)); x.className = 'small ' + (short ? 'red' : 'dim') })
    const each = rows.reduce((x, r) => x + base(r) * r.cost, 0) / (c > 0 ? c : 1), price = form.elements.price ? number(form, 'price') ?? 0 : product.priceSell
    $('[data-total]', form).hidden = !rows.length; $('[data-cost]', form).textContent = t('st_make_cost', zl(each))
    say(form, '[data-left]', price > 0 ? t('st_left_each') + ': ' + zl(price - each) : '', price >= each ? 'green' : 'red')
  }
  const render = () => { $('[data-rows]', form).innerHTML = rows.map(rowHtml).join(''); recount() }
  wireRows(form, rows, { render, recount }); render()
}
const go = h => { shutAll(); if (location.hash === '#' + h) refresh(); else location.hash = h }
/** Купленную баночку из воска не сделать: сначала спрашиваем, не новая ли это вещь, в которую она идёт. */
async function askBought(p, same) {
  if (!stock().isBought(p.id)) return same()
  const k = await choose(t('mx_ask', p.name), [['new', t('mx_new')], ['same', t('mx_same')]])
  if (k === 'new') craftSheet({ using: p }); else if (k) same()
}
async function startMaking() {
  if (!stock().goods().length) return craftSheet()
  const p = await pickProduct('goods', t('mk_what'), { ownNew: true })
  if (!p) return
  if (p.create !== undefined) craftSheet({ name: p.create }); else if (stock().recipe(p.id)) makeSheet(p); else askBought(p, () => craftSheet({ product: p }))
}

// ------------------------------------------------------------------ склад
let materials = false
segs.stockKind = v => { materials = v === 'mat'; refresh() }
view.stock = () => {
  const s = stock(), all = T().products, orders = s.openOrders().length, star = s.star(), limit = limitNow(), buy = s.shopping().length
  if (!all.length && !orders) return `${head(t('magazin_title'), '')}<div style="padding:0 4px"><h2 class="t">${t('nw_title')}</h2>${note(t('nw_sub'))}</div>${[['tag', 'nw_goods', 'nw_goods_sub', 'productNew'], ['box', 'nw_make', 'nw_make_sub', 'craft'], ['camera', 'nw_receipt', 'w_receipt_sub', 'receiptNew']].map(([i, l, sub, a]) => `<button class="card row" data-do="${a}"><span class="badge">${icon(i)}</span><span class="grow"><span class="t">${t(l)}</span><br><span class="dim small">${t(sub)}</span></span>${icon('right')}</button>`).join('')}`
  const shelf = s.shelfValue(), over = shelf - limit.left
  const row = p => {
    const cost = s.currentCost(p.id), pk = pack(p), left = p.priceSell - cost, make = !p.isMaterial && p.quantity <= EPS && s.recipe(p.id)
    const [sub, cls] = pk ? [t('nw_pack_row', pretty(pk.quantity, pk.unit)), 'orange'] : p.isMaterial ? [cost > 0 ? t('st_unit_cost', unitMoney(cost), p.unit) : '', 'dim'] : cost > 0 && p.priceSell > 0 ? [t('st_row_left', zl(p.priceSell), zl(left)), left >= 0 ? 'green' : 'red'] : p.priceSell > 0 ? [zl(p.priceSell), 'dim'] : [cost > 0 ? t('st_row_cost_only', unitMoney(cost)) : '', 'dim']
    return `<div class="item"><a class="row grow" href="#product-${p.id}">${thumb(p.photoPath, p.isMaterial ? 'box' : 'tag')}<span class="grow"><span class="t">${esc(p.name)}</span><span class="small ${cls}">${esc(sub)}</span><br><b class="small ${isLow(p) ? 'red' : ''}">${pretty(p.quantity, p.unit)}</b></span></a><button class="btn mini" data-do="${p.isMaterial ? 'buy' : make ? 'make' : 'sell'}" data-id="${p.id}">${t(p.isMaterial ? 'st_buy_button' : make ? 'st_make_open' : 'st_sell_button')}</button></div>`
  }
  const rows = all.filter(p => !!p.isMaterial === materials).sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()))
  const tile = (h, i, l) => `<a class="card tile" href="#${h}"><span class="cyan">${icon(i)}</span><span>${l}</span></a>`
  return `${head(t('magazin_title'), '')}
  ${star ? `<a class="card" href="#limits"><p class="t ${limit.left > 0 ? '' : 'red'}">${limit.left > 0 ? t('st_limit_star', limit.pieces(star.priceSell), esc(star.name)) : t('st_limit_already_over', zl(-limit.left))}</p><p class="small ${limit.left > 0 && over > 0 ? 'orange' : 'dim'}" style="margin-top:4px">${t('st_limit_star_sub', zl(Math.max(limit.left, 0)), quarterName(limit))}${limit.left > 0 && over > 0 ? '<br>' + t('st_shelf_over', zl(shelf), zl(over)) : ''}</p></a>` : ''}
  <div class="tiles">${tile('orders', 'calendar', t('st_orders_title') + (orders ? ' · ' + orders : ''))}${tile('profit', 'trend', t('st_tile_profit'))}${tile('count', 'clipboard', t('st_tile_count'))}</div>
  <div class="two"><button class="btn main" data-do="productNew">${t(materials ? 'st_new_material' : 'st_new_product')}</button><button class="btn" data-do="making">${t('mk_button')}</button></div>
  ${segment('stockKind', [['goods', t('st_tab_goods')], ['mat', t('st_tab_materials')]], materials ? 'mat' : 'goods')}
  ${buy ? link('shopping', 'cart', t('sh_row', buy), icon('right')) : ''}
  ${rows.length ? `<section class="card list">${rows.map(row).join('')}</section>` : empty(materials ? 'box' : 'tag', t(materials ? 'st_materials_empty' : 'st_goods_empty'))}`
}

// ------------------------------------------------------------------ карточка товара
let allMoves = 0
const MOVE = { OPENING: 'st_move_opening', PURCHASE: 'st_move_purchase', RETURN: 'st_move_return', PRODUCE_IN: 'st_move_made', PRODUCE_OUT: 'st_move_used', COUNT: 'st_move_count' }
const moveName = m => t(m.type === 'SALE' ? (m.invoiceId != null ? 'st_move_sale_bill' : m.orderId != null ? 'st_move_sale_order' : 'st_move_sale') : MOVE[m.type] ?? 'st_move_manual')
function moveRow(p, m) {
  const sub = [dmy(m.dateMillis)]
  if (m.type === 'SALE' && m.unitPrice > 0) { sub.push(zl(-m.quantity * m.unitPrice)); if (m.unitCost > 0) sub.push(t('st_move_earned', zl(-m.quantity * (m.unitPrice - m.unitCost)))) } else if (m.quantity > 0 && m.unitCost > 0) sub.push(t('st_unit_cost', unitMoney(m.unitCost), p.unit))
  const body = `<span class="grow"><span class="t">${moveName(m)}</span><span class="dim small">${esc(sub.join(' · '))}</span></span><span class="num ${m.quantity > 0 ? 'green' : ''}">${m.quantity > 0 ? '+' : '−'}${pretty(Math.abs(m.quantity), p.unit)}</span>`
  const bill = m.invoiceId ?? T().invoice_corrections.find(c => c.id === m.correctionId)?.originalInvoiceId
  if (m.entryId != null) return `<button class="item" data-do="entry" data-id="${m.entryId}">${body}</button>`
  if (bill != null && T().invoices.some(i => i.id === bill)) return `<a class="item" href="#bill-${bill}">${body}</a>`
  return m.opKey != null ? `<button class="item" data-do="undoMake" data-key="${esc(m.opKey)}">${body}</button>` : `<div class="item">${body}</div>`
}
view.product = id => {
  const s = stock(), p = s.P(id)
  if (!p) return null
  const cost = s.currentCost(id), r = s.recipe(id), moves = s.movesOf(id), pr = s.profit(p), limit = limitNow(), reserved = s.reserved(id), used = s.usedIn(id), bought = s.isBought(id), pk = pack(p)
  const lot = s.openLots(id)[0], costKey = (lot ? T().stock_moves.find(m => m.id === lot.moveId)?.type !== 'PRODUCE_IN' : !s.recipeRows(id).length) ? 'st_cost_buy' : 'st_cost_materials'
  const card = (title, body, right = '') => `<section class="card"><div class="between"><h2 class="t">${title}</h2>${right}</div>${body}</section>`
  const btn = (a, l, c = '', x = id) => `<button class="btn ${c}" data-do="${a}" data-id="${x}">${esc(l)}</button>`, left = p.priceSell - cost, shelf = p.quantity * p.priceSell, list = allMoves === id ? moves : moves.slice(0, 8)
  const offer = (title, text, yes, no) => `<section class="card stack"><div><h2 class="t">${esc(title)}</h2>${note(text)}</div><div class="two">${btn(no, t('nw_pack_keep'))}${btn(...yes, 'main')}</div></section>`
  return `${head(p.name, 'stock')}
  ${pk ? offer(t('nw_pack_title', pretty(pk.quantity, pk.unit)), t('nw_pack_text'), ['openPack', t('nw_pack_do')], 'keepPack') : ''}
  ${r && bought && !settings('mix_ok_' + id, false) ? offer(t('mx_title'), t('mx_text', p.name), ['split', t('mx_split')], 'keepMix') : ''}
  <section class="card row"><button class="photo" data-do="photo" data-id="${id}" aria-label="${t('ph_title')}">${data.files[p.photoPath] ? `<img alt="" data-file="${esc(data.files[p.photoPath])}">` : icon('camera')}</button><div class="grow"><span class="dim small">${t(p.isMaterial ? 'st_material_left' : 'st_on_shelf')}</span><p class="${isLow(p) ? 'red' : ''}" style="font-size:28px;font-weight:700;line-height:1.2">${pretty(p.quantity, p.unit)}</p>
    ${reserved > 0 ? note(t('st_reserved_note', pretty(reserved, p.unit)), 'orange') : ''}${p.isMaterial && cost > 0 ? note(t('st_unit_cost', unitMoney(cost), p.unit)) : ''}</div><button class="link" data-do="productEdit" data-id="${id}">${t('st_edit')}</button></section>
  ${p.isMaterial ? btn('buy', t('st_buy_button'), 'main') : `<div class="btns"><div class="two">${btn('sell', t('st_sell_button'), 'main')}${r ? btn('make', t('st_make_open')) : btn('buy', t('st_buy_button'))}</div>${r && bought ? btn('buy', t('mx_buy', p.name)) : ''}</div>`}
  ${p.isMaterial ? (used.length ? card(t('st_used_in'), used.map(u => pair(u.product.name, t('st_enough_short', u.enough), u.enough > 0 ? '' : 'red')).join('')) : `<section class="card">${note(t('st_material_unused'))}</section>`) : `
  ${card(t('st_earn_title'), p.priceSell > 0 ? `${pair(t('st_price_each'), zl(p.priceSell))}${cost > 0 ? `${pair(t(costKey), '− ' + zl(cost))}<div class="pair sum"><span class="t">${t('st_left_each')}</span><b class="${left >= 0 ? 'green' : 'red'}" style="font-size:22px">${zl(left)}</b></div>` : note(t('st_cost_unknown'))}${pr.sold > 0 ? note(t('st_sold_total', pretty(pr.sold, p.unit), zl(pr.revenue), zl(pr.earned))) : ''}${pr.idle ? note(t('st_idle_days', pr.idleDays), 'orange') : ''}`
    : `${cost > 0 ? pair(t(costKey), zl(cost)) : ''}${note(t('mx_no_price'))}<div style="margin-top:12px">${btn('setPrice', t('mx_set_price'))}</div>`)}
  ${r ? card(t('st_recipe_title'), `${r.items.map(i => pair(i.material.name, pretty(clean(i.perPiece), i.material.unit) + ' · ' + zl(i.perPiece * i.unitCost))).join('')}${note(r.canMake > 0 ? t('st_enough_for', r.canMake, r.weak.material.name) : t('st_not_enough', r.weak.material.name), r.canMake > 0 ? 'green' : 'red')}<div style="margin-top:12px">${btn('buy', t('mx_buy', r.weak.material.name), '', r.weak.material.id)}</div>`, `<button class="link" data-do="recipe" data-id="${id}">${t('st_edit')}</button>`)
    : card(t('st_recipe_title'), `${note(t('st_recipe_empty'))}<div style="margin-top:12px">${btn('recipeNew', t('st_recipe_add'))}</div>`)}
  ${p.priceSell > 0 ? card(t('st_limit_title', quarterName(limit)), (limit.left > 0 ? note(t('st_limit_pieces', zl(limit.left), limit.pieces(p.priceSell), zl(p.priceSell))) : note(t('st_limit_already_over', zl(-limit.left)))) + (p.quantity > 0 && limit.left > 0 && shelf > limit.left ? note(t('st_limit_all_over', pretty(p.quantity, p.unit), zl(shelf - limit.left)), 'red') : '')) : ''}`}
  <section class="card tight"><h2 class="t">${t('st_history_title')}</h2>${moves.length ? `<div class="list">${list.map(m => moveRow(p, m)).join('')}</div>` : note(t('st_history_empty'))}${moves.length > list.length ? `<button class="link" data-do="allMoves" data-id="${id}">${t('st_show_all', moves.length)}</button>` : ''}</section>`
}

function productForm(p) {
  let isMaterial = p ? !!p.isMaterial : materials
  const shown = p ? edit(p.priceNet) : '', more = !!p && (!!p.barcode || p.lowStockThreshold > 0), dec = 'inputmode="decimal" placeholder="0"'
  const title = () => (p ? t('st_edit') : t(isMaterial ? 'st_new_material' : 'st_new_product'))
  const form = openSheet(title(), `<div class="stack" style="gap:6px">${segment('kind', KINDS(), isMaterial ? 'material' : 'goods')}<p class="small dim" data-kind></p></div>${field('name', t('product_name'), p?.name)}
    ${field('quantity', t('product_quantity'), p ? edit(p.quantity) : '', dec)}<div class="f">${field('unit', t('product_unit'), p?.unit ?? 'szt.')}${unitChips(p?.unit ?? 'szt.')}</div>
    <label class="f"><span data-net></span><input class="in" name="net" ${dec} autocomplete="off" value="${shown}"></label><div class="two" data-sell>${field('sell', t('product_price_sell') + ', zł', p ? edit(p.priceSell, 2) : '', dec)}${field('margin', t('product_margin'), p ? edit(p.marginPercent, 1) : '', 'inputmode="text" placeholder="0"')}</div>
    <details ${more ? 'open' : ''}><summary>${icon('right')}${t('nw_more').replace(/^\+\s*/, '')}</summary><div class="stack">${field('barcode', t('product_barcode'), p?.barcode, 'inputmode="numeric"')}${field('low', t('st_form_low'), p?.lowStockThreshold > 0 ? edit(p.lowStockThreshold) : '', dec)}</div></details>${p ? '' : note(t('nw_not_expense'))}
    <div class="btns">${submit(t('save'))}${p ? `<button type="button" class="btn danger" data-do="productDelete" data-id="${p.id}">${t('delete_entry')}</button>` : ''}</div>`, async f => {
    const name = val(f, 'name')
    if (!name) return stop(f, f.elements.name, t('st_fill_name'))
    const net = p && val(f, 'net') === shown ? p.priceNet : number(f, 'net') ?? 0, sell = isMaterial ? 0 : number(f, 'sell') ?? net, code = val(f, 'barcode')
    const next = { name, quantity: number(f, 'quantity') ?? 0, unit: val(f, 'unit') || 'szt.', lowStockThreshold: number(f, 'low') ?? 0, priceNet: net, priceSell: sell, marginPercent: net > 0 && !isMaterial ? (sell - net) / net * 100 : 0, isMaterial }
    const id = await change(d => {
      const s = stockOf(d.tables), id = p ? p.id : s.createProduct(next)
      if (p) s.updateProduct(id, next)
      if (code) s.P(id).barcode = code; else delete s.P(id).barcode
      return id
    })
    materials = isMaterial; toast(t('product_saved')); if (p) refresh(); else go('product-' + id)
  })
  const E = form.elements, kind = () => { $('[data-kind]', form).textContent = t(isMaterial ? 'nw_kind_material' : 'nw_kind_goods'); $('[data-sell]', form).hidden = isMaterial; $('h1', form).textContent = title() }
  onSeg(form, 'kind', k => { isMaterial = k === 'material'; topSheet().dirty = true; kind() }); kind()
  wireUnits(form, () => { $('[data-net]', form).textContent = t('nw_price_for', val(form, 'unit') || 'szt.') + ', zł' })
  // Закупка, продажа и наценка держатся друг за друга — как в Android.
  form.addEventListener('input', e => {
    const net = number(form, 'net') ?? 0, sell = number(form, 'sell'), m = C.parseNumber(val(form, 'margin').replace('−', '-')), pc = v => edit((v - net) / net * 100, 1)
    if (e.target === E.net && val(form, 'net')) { if (m !== null) E.sell.value = edit(round2(net * (1 + m / 100)), 2); else if (net > 0) E.margin.value = pc(sell ?? 0) }
    if (e.target === E.margin && m !== null) E.sell.value = edit(round2(net * (1 + m / 100)), 2)
    if (e.target === E.sell && sell !== null && net > 0) E.margin.value = pc(sell)
  })
}

// ------------------------------------------------------------------ заказы
let closed = false
segs.orderKind = v => { closed = v === 'closed'; refresh() }
const dueText = ms => { const n = C.daysUntil(ms, Date.now()); return [n === 0 ? t('st_due_today') : n === 1 ? t('st_due_tomorrow') : n > 0 ? t('st_due_in', n) : t('st_due_late', -n), n < 0 ? 'red' : n <= 1 ? 'orange' : 'cyan'] }
const day = (ms, o = { weekday: 'short', day: 'numeric', month: 'short' }, l = lang) => new Intl.DateTimeFormat(l, o).format(ms)
view.orders = () => {
  const s = stock(), rows = closed ? s.closedOrders() : s.orders()
  const card = ({ order: o, items, missing, toMake }) => {
    const open = o.status === 'OPEN', [due, cls] = open ? dueText(o.dueMillis) : [t(o.status === 'DONE' ? 'st_order_done' : 'st_order_cancelled'), o.status === 'DONE' ? 'green' : 'dim']
    return `<section class="card stack"><div><div class="between"><h2 class="t">${esc(o.clientName)}</h2><b class="small ${cls}">${due}</b></div>${note(day(o.dueMillis) + (o.note ? ' · ' + o.note : ''))}</div>
      <div>${items.map(i => pair(`${i.name} × ${qty(i.quantity)}`, zl(i.quantity * i.unitPrice))).join('')}${o.deposit > 0 ? pair(t('st_deposit_paid'), '− ' + zl(o.deposit)) + pair(t('st_to_pay'), zl(o.total - o.deposit), 'green') : pair(t('st_total'), zl(o.total), 'green')}</div>
      ${!open ? `<button class="btn" data-do="orderRemove" data-id="${o.id}">${t('st_order_remove')}</button>` : `${items.some(i => i.productId != null) ? note(missing.length ? t('st_order_missing', missing.map(m => m.join(' ')).join(', ')) : t('st_order_ready'), missing.length ? 'orange' : 'green') : ''}
      <div class="btns">${toMake.length ? `<button class="btn" data-do="orderMake" data-id="${o.id}">${t('or_make_missing')}</button>` : ''}<button class="btn main" data-do="orderDone" data-id="${o.id}">${t('st_order_complete')}</button><div class="two"><button class="btn" data-do="orderText" data-id="${o.id}">${t('ms_button')}</button><button class="btn" data-do="orderEdit" data-id="${o.id}">${t('st_edit')}</button></div><button class="btn plain" data-do="orderCancel" data-id="${o.id}">${t('or_cancel')}</button></div>`}</section>`
  }
  return `${head(t('st_orders_title'), 'stock')}${segment('orderKind', [['open', t('st_orders_open')], ['closed', t('st_orders_closed')]], closed ? 'closed' : 'open')}${closed ? '' : `<button class="btn main" data-do="orderNew">${t('st_order_new')}</button>`}
  ${rows.some(r => r.missing.length) ? `<a class="btn" href="#shopping">${t('sh_title')}</a>` : ''}${rows.map(card).join('') || empty('calendar', t(closed ? 'st_orders_closed_empty' : 'st_orders_empty'))}`
}
const depositText = text => t('st_deposit_comment', text)
function orderForm(o) {
  const items = o ? stock().itemsOf(o.id).map(({ productId, name, quantity, unitPrice }) => ({ productId, name, quantity, unitPrice })) : [], names = C.clients(T().entries, T().invoices).map(c => c.name)
  const form = openSheet(t(o ? 'st_order_edit' : 'st_order_new'), `${field('client', t('st_order_client'), o?.clientName, `placeholder="${t('client_hint')}" list="orderNames"`)}<datalist id="orderNames">${names.map(n => `<option value="${esc(n)}">`).join('')}</datalist>${field('due', t('st_order_due'), iso(o?.dueMillis ?? Date.now() + 3 * C.DAY), 'type="date"')}
    <section class="card tight"><h2 class="t">${t('st_order_items')}</h2><div class="list" data-rows></div><button type="button" class="btn" data-add style="margin:8px 0">${t('st_order_add_item')}</button></section>
    ${field('deposit', t('st_deposit_label') + ', zł', o?.deposit > 0 ? edit(o.deposit) : '', 'inputmode="decimal" placeholder="0"')}${note(t('st_deposit_hint'))}${field('note', t('enter_comment'), o?.note, `placeholder="${t('add_comment_hint')}"`)}<p class="t green" data-total></p>${submit(t('save'))}`, async f => {
    const clientName = val(f, 'client'), deposit = number(f, 'deposit') ?? 0
    if (!clientName) return stop(f, f.elements.client, t('st_order_need_client'))
    if (!items.length) return stop(f, null, t('st_order_need_items'))
    if (deposit > sum() + 0.005) return stop(f, f.elements.deposit, t('st_deposit_too_big'))
    const [y, m, d1] = (val(f, 'due') || iso(Date.now())).split('-').map(Number)
    await change(d => stockOf(d.tables).saveOrder({ ...(o && { id: o.id }), clientName, dueMillis: o && iso(o.dueMillis) === val(f, 'due') ? o.dueMillis : +new Date(y, m - 1, d1, 12), deposit, note: val(f, 'note') }, items, depositText))
    closed = false; toast(t('saved')); go('orders')
  })
  const sum = () => items.reduce((x, i) => x + i.quantity * i.unitPrice, 0)
  const recount = () => { const d = number(form, 'deposit') ?? 0; $('[data-total]', form).textContent = d > 0 ? t('st_order_rest', zl(sum()), zl(Math.max(sum() - d, 0))) : t('st_sum_only', zl(sum())) }
  const render = () => { $('[data-rows]', form).innerHTML = lineRows(items.map(i => [i.name, `${qty(i.quantity)} × ${zl(i.unitPrice)}`, i.quantity * i.unitPrice])); recount() }
  form.addEventListener('input', recount)
  form.addEventListener('click', async e => {
    const del = e.target.closest('[data-del]')
    if (del) { items.splice(+del.dataset.del, 1); topSheet().dirty = true; render() }
    if (!e.target.closest('[data-add]')) return
    const p = await pickProduct('goods', t('st_order_pick')), l = p && await lineSheet(p, { sale: true, title: p.name })
    if (l) { items.push({ productId: p.id, name: p.name, quantity: l.quantity, unitPrice: l.total / l.quantity }); topSheet().dirty = true; render() }
  })
  render()
}
/** Строки «товар — количество — сумма» с крестиком (заказ, продажа, счёт). */
export const lineRows = rows => rows.map(([name, sub, sum], i) => `<div class="item"><button type="button" class="grow" data-line="${i}"><span class="t">${esc(name)}</span><span class="dim small">${esc(sub)}</span></button><span class="num">${zl(sum)}</span><button type="button" class="round" data-del="${i}" aria-label="${t('delete_entry')}" style="margin-right:-10px">${icon('close')}</button></div>`).join('')
/** Готовое сообщение покупателю — всегда по-польски. */
export const orderMessages = ({ order: o, items }) => {
  const m = v => v.toFixed(2).replace('.', ',').replace(/,00$/, '') + ' zł', what = describe(items.map(i => [i.name, i.quantity])), rest = round2(o.total - o.deposit), pay = rest > 0 ? `Do zapłaty: ${m(rest)}.` : 'Wszystko jest już opłacone.', due = day(o.dueMillis, { weekday: 'long', day: 'numeric', month: 'long' }, 'pl')
  return { ok: `Dzień dobry! Potwierdzam zamówienie: ${what}. Termin odbioru: ${due}. ${o.deposit > 0 ? `Zadatek ${m(o.deposit)} już mam. ` : ''}${pay}`, ready: `Dzień dobry! Zamówienie jest gotowe do odbioru: ${what}. ${pay}`, remind: `Dzień dobry! Przypominam o odbiorze zamówienia: ${what}. Termin: ${due}. ${pay}` }
}

// ------------------------------------------------------------------ список покупок и заработок
view.shopping = () => {
  const list = stock().shopping(), part = (title, rows) => (rows.length ? `<section class="card tight"><h2 class="t">${title}</h2><div class="list">${rows.map(({ product: p, need, forWhat }) => `<div class="item"><a class="grow" href="#product-${p.id}" style="color:inherit"><span class="t">${esc(p.name)}</span>${need > 0 ? `<b class="orange">${pretty(need, p.unit)}</b><br><span class="dim small">${esc(t('sh_for', forWhat.join(', ')))}</span>` : `<span class="dim small">${t('sh_left', pretty(p.quantity, p.unit))}</span>`}</a><button class="btn mini" data-do="buy" data-id="${p.id}" data-need="${need || 1}">${t('sh_bought')}</button></div>`).join('')}</div></section>` : '')
  return `${head(t('sh_title'), 'stock')}${list.length ? `${part(t('sh_for_orders'), list.filter(l => l.need > 0))}${part(t('sh_low'), list.filter(l => !l.need))}<button class="btn" data-do="shoppingSend">${t('sh_send')}</button>${note(t('sh_hint'))}` : empty('cart', t('sh_empty') + '. ' + t('sh_empty_sub'))}`
}
let period = 'quarter'
segs.profitPeriod = v => { period = v; refresh() }
view.profit = () => {
  const limit = limitNow(), from = period === '30' ? Date.now() - 30 * C.DAY : period === 'quarter' ? limit.from : 0, list = stock().profits(from), sold = list.filter(p => p.sold > 0), sum = k => sold.reduce((x, p) => x + p[k], 0)
  const idle = list.filter(p => p.idle).sort((a, b) => b.product.quantity * b.product.priceSell - a.product.quantity * a.product.priceSell), best = Math.max(sold[0]?.earned ?? 0, 0.01)
  return `${head(t('st_profit_title'), 'stock')}${segment('profitPeriod', [['30', t('st_period_30')], ['quarter', quarterName(limit, false)], ['all', t('st_period_all')]], period)}
  ${sold.length ? `<section class="card"><p class="dim small">${t('st_row_earned')}</p><p class="big green">${zl(sum('earned'))}</p>${note(t('st_profit_sub', zl(sum('revenue')), zl(sum('cost'))))}</section>
  <section class="card tight"><h2 class="t">${t('st_profit_best')}</h2><div class="list">${sold.map(p => `<a class="item" href="#product-${p.product.id}"><span class="grow"><span class="between"><span class="t">${esc(p.product.name)}</span><b class="${p.earned >= 0 ? 'green' : 'red'}">${zl(p.earned)}</b></span><span class="dim small">${t('st_profit_row', pretty(p.sold, p.product.unit), zl(p.earned / p.sold))}</span>${bar(p.earned / best * 100, 'var(--green)')}</span></a>`).join('')}</div></section>` : empty('trend', t('st_profit_empty'))}
  ${idle.length ? `<section class="card tight"><h2 class="t">${t('st_profit_idle')}</h2><div class="list">${idle.map(p => `<a class="item" href="#product-${p.product.id}"><span class="grow"><span class="t">${esc(p.product.name)}</span><span class="dim small">${t('st_idle_short', p.idleDays)}</span></span><span class="num">${pretty(p.product.quantity, p.product.unit)}</span></a>`).join('')}</div>${note(t('st_profit_idle_hint'))}<br></section>` : ''}${note(t('st_profit_note'))}`
}

// ------------------------------------------------------------------ действия
const P = b => stock().P(+b.dataset.id)
const order = b => { const id = +b.dataset.id; return [...stock().orders(), ...stock().closedOrders()].find(r => r.order.id === id) }
Object.assign(act, {
  productNew: () => productForm(null), productEdit: b => productForm(P(b)), craft: () => craftSheet(), making: startMaking, recipe: b => recipeSheet(P(b)), recipeNew: b => { const p = P(b); return askBought(p, () => recipeSheet(p)) },
  sell: b => sellSheet(P(b)), make: b => makeSheet(P(b)), buy: b => buySheet(P(b), Number(b.dataset.need) || 1),
  allMoves: b => { allMoves = +b.dataset.id; refresh() },
  productDelete: async b => {
    if (!await ask(t('delete_confirm_title'), t('st_delete_product_text'), t('delete_confirm_yes'), true)) return
    const p = P(b), key = data.files[p.photoPath]
    await change(d => { stockOf(d.tables).deleteProduct(p.id); delete d.files[p.photoPath] }, { drop: key && free(key, p.photoPath) ? [key] : [] })
    go('stock')
  },
  undoMake: async b => {
    if (!await ask(t('st_undo_make_title'), t('st_undo_make_text'), t('st_undo'))) return
    const ok = await change(d => stockOf(d.tables).undoProduction(b.dataset.key)); refresh(); toast(t(ok ? 'st_undone' : 'st_undo_sold'))
  },
  keepPack: async b => { await change(d => setPref(d, 'settings', 'pack_ok_' + b.dataset.id, 'b', true)); refresh() },
  keepMix: async b => { await change(d => setPref(d, 'settings', 'mix_ok_' + b.dataset.id, 'b', true)); refresh() },
  openPack: b => {
    const p = P(b), k = pack(p), s = stock(), cost = s.currentCost(p.id), uses = s.recipesAfterOpening(p.id, k.quantity, k.unit)
    openSheet(k.name, `<div>${cost > 0 ? pair(t('nw_pack_was'), t('st_unit_cost', unitMoney(cost), 'opak.')) + pair(t('nw_pack_will'), t('st_unit_cost', unitMoney(cost / k.quantity), k.unit), 'green') : ''}</div>${uses.length ? `<div><h2 class="dim small">${t('nw_pack_recipes')}</h2>${uses.map(([n, e]) => pair(n, pretty(e, k.unit))).join('')}</div>` : ''}${field('have', t('nw_pack_have', k.unit), edit(clean(p.quantity * k.quantity)), 'inputmode="decimal"')}${submit(t('nw_pack_do'))}`, async f => {
      await change(d => stockOf(d.tables).openPacks(p.id, k.quantity, k.name, k.unit, number(f, 'have'))); refresh(); toast(t('nw_pack_done'))
    })
  },
  split: b => {
    const p = P(b), s = stock(), r = s.recipe(p.id), made = s.movesOf(p.id).filter(m => m.type === 'PRODUCE_IN').reduce((x, m) => x + m.quantity, 0)
    openSheet(t('mx_split'), `${field('name', t('mx_split_name'), '', `placeholder="${t('mk_name_hint')}"`)}<div><h2 class="dim small">${t('nw_pack_recipes')}</h2>${pair(p.name, pretty(1, p.unit))}${r.items.map(i => pair(i.material.name, pretty(clean(i.perPiece), i.material.unit))).join('')}</div>${made > EPS ? note(t('mx_split_made', pretty(made, p.unit))) : ''}${submit(t('mx_split'))}`, async f => {
      const n = val(f, 'name')
      if (!n || n.toLowerCase() === p.name.trim().toLowerCase()) return stop(f, f.elements.name, t('mx_split_need_name'))
      const id = await change(d => stockOf(d.tables).splitMade(p.id, n))
      if (id === null) return stop(f, null, t('mx_split_sold'))
      toast(t('mx_split_done')); go('product-' + id)
    })
  },
  setPrice: b => {
    const p = P(b), cost = stock().currentCost(p.id)
    const form = openSheet(t('mx_set_price'), `${field('price', t('st_price_each') + ', zł', p.priceSell > 0 ? edit(p.priceSell) : '', 'inputmode="decimal" placeholder="0"')}<p data-left></p>${submit(t('save'))}`, async f => {
      const v = number(f, 'price') ?? 0
      if (v <= 0) return stop(f, f.elements.price, t('amount_invalid_toast'))
      await change(d => { const s = stockOf(d.tables), x = s.P(p.id); x.priceSell = v; x.marginPercent = x.priceNet > 0 ? (v - x.priceNet) / x.priceNet * 100 : 0 }); refresh()
    })
    const show = () => { const v = number(form, 'price') ?? 0; say(form, '[data-left]', v > 0 && cost > 0 ? t('st_left_each') + ': ' + zl(v - cost) : '', 't ' + (v >= cost ? 'green' : 'red')) }
    form.addEventListener('input', show); show()
  },
  photo: async b => {
    const p = P(b), old = data.files[p.photoPath]
    const k = old ? await choose(t('ph_title'), [['new', t('w_photo_change')], ['remove', t('ph_remove')]]) : 'new'
    if (!k) return
    let bytes = null
    if (k === 'new') { try { bytes = await pickPhoto(900, 0.84) } catch { return toast(t('ph_failed')) } if (!bytes) return }
    const key = bytes && 'img-' + await sha1(bytes) + '.jpg', path = newPath()
    await change(d => { const x = d.tables.products.find(v => v.id === p.id); delete d.files[x.photoPath]; if (key) { x.photoPath = path; d.files[path] = key } else delete x.photoPath }, { put: key ? { [key]: bytes } : {}, drop: old && old !== key && free(old, p.photoPath) ? [old] : [] })
    refresh()
  },
  orderNew: () => orderForm(null), orderEdit: b => orderForm(order(b).order), orderMake: b => makeMissing(order(b).toMake),
  orderDone: async b => {
    b.disabled = true
    const [r, aside] = await withAside(() => change(d => stockOf(d.tables).completeOrder(+b.dataset.id, x => catText('category_sale', x))))
    step('sale'); refresh(); if (r) soldSummary(r, aside)
  },
  orderCancel: async b => {
    const o = order(b).order; let keep = false
    if (o.deposit > 0) { const k = await choose(t('st_cancel_deposit_title', zl(o.deposit)), [['back', t('st_deposit_back')], ['keep', t('st_deposit_keep')]]); if (!k) return; keep = k === 'keep' } else if (!await ask(t('st_cancel_title'), t('st_cancel_text'), t('or_cancel'), true)) return
    await change(d => stockOf(d.tables).cancelOrder(o.id, keep)); refresh()
  },
  orderRemove: async b => { if (await ask(t('st_order_remove'), t('st_order_remove_text'), t('st_order_remove'), true)) { await change(d => stockOf(d.tables).deleteOrder(+b.dataset.id)); refresh() } },
  orderText: async b => {
    const r = order(b), text = orderMessages(r), k = await choose(t('ms_title', r.order.clientName), [['ok', t('ms_accepted')], ['ready', t('ms_ready')], ['remind', t('ms_reminder')]])
    if (k) await sendText(text[k])
  },
  shoppingSend: () => sendText(t('sh_title') + '\n' + stock().shopping().map(({ product: p, need }) => '• ' + p.name + (need > 0 ? ' — ' + pretty(need, p.unit) : '')).join('\n')),
})
/** Одинаковый снимок может стоять в двух местах — тогда сам файл оставляем. */
export const free = (key, path) => !Object.entries(data.files).some(([p, k]) => k === key && p !== path)
