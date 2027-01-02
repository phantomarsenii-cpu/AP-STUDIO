// Расчёты FinArs: те же формулы, что в Android (LimitsHelper.kt, TaxHelper.kt, MonthlyGoal.kt, TaxSetAside.kt,
// ClientsRepository.kt, TaxCalendar.kt). Меняешь здесь — поменяй и там, и наоборот.
export const DAY = 86400000
const sum = (list, f = e => e.amount) => list.reduce((s, x) => s + f(x), 0)
export const round2 = v => Math.round((v + Number.EPSILON) * 100) / 100

// ---------------------------------------------------------------- лимит квартала
/** НОВЫЙ ГОД: допиши сумму, когда правительство объявит минимальную зарплату (сентябрь). */
export const quarterLimit = year => (year <= 2026 ? 10813.5 : 11137.5)
export const yearInfo = year => quarterLimit(year) * 4
export const startOfDay = ms => new Date(ms).setHours(0, 0, 0, 0)
export const daysUntil = (to, now) => Math.round((startOfDay(to) - startOfDay(now)) / DAY)

/** Квартал, в котором лежит ms: [from, to) */
export function quarterOf(ms) {
  const d = new Date(ms), q = Math.floor(d.getMonth() / 3), y = d.getFullYear()
  return { q: q + 1, year: y, from: +new Date(y, q * 3, 1), to: +new Date(y, q * 3 + 3, 1) }
}
export const yearRange = y => ({ from: +new Date(y, 0, 1), to: +new Date(y + 1, 0, 1) })
export const monthRange = (y, m) => ({ from: +new Date(y, m, 1), to: +new Date(y, m + 1, 1) })
export const between = (entries, from, to) => entries.filter(e => e.dateMillis >= from && e.dateMillis < to)
const income = list => list.filter(e => e.isIncome)
export const totals = list => {
  const i = sum(income(list)), x = sum(list.filter(e => !e.isIncome))
  return { income: i, expense: x, profit: i - x }
}

export function quarterStatus(entries, ms) {
  const k = quarterOf(ms), used = sum(income(between(entries, k.from, k.to))), limit = quarterLimit(k.year)
  return { ...k, used, limit, percent: Math.trunc(Math.max(used / limit, 0) * 100), exceeded: used > limit }
}

/** Прогноз по темпу последних 7–28 дней; null — считать не из чего или лимит уже превышен. */
export function forecast(entries, now) {
  const s = quarterStatus(entries, now)
  if (s.used > s.limit) return null
  const inc = income(entries)
  if (!inc.length) return null
  const first = inc.reduce((m, e) => Math.min(m, e.dateMillis), Infinity)
  const window = Math.min(Math.max(Math.trunc((now - first) / DAY + 1), 7), 28)
  const recent = sum(inc.filter(e => e.dateMillis >= now - window * DAY && e.dateMillis <= now))
  if (recent <= 0) return null
  const pace = recent / window
  const daysLeft = Math.max((s.to - now) / DAY, 0)
  const projected = s.used + pace * daysLeft
  return {
    used: s.used, limit: s.limit, pace, projected,
    exceedDate: projected > s.limit ? now + Math.trunc((s.limit - s.used) / pace * DAY) : null,
    safeWeekly: Math.max((s.limit - s.used) / Math.max(daysLeft, 1) * 7, 0),
  }
}

/** День, когда сумма квартала перешла лимит, и срок 7 дней на CEIDG. Прошлый квартал — ещё 30 дней после срока. */
export function exceedInfo(entries, now) {
  const inQuarter = ms => {
    const k = quarterOf(ms), limit = quarterLimit(k.year)
    const list = income(between(entries, k.from, k.to)).sort((a, b) => a.dateMillis - b.dateMillis || a.id - b.id)
    let s = 0
    for (const e of list) {
      s += e.amount
      if (s > limit) {
        const day = startOfDay(e.dateMillis), d = new Date(day)
        return { ...k, limit, used: sum(list), day, deadline: +new Date(d.getFullYear(), d.getMonth(), d.getDate() + 7) }
      }
    }
    return null
  }
  const cur = inQuarter(now)
  if (cur) return cur
  const prev = inQuarter(quarterOf(now).from - 1)
  return prev && now - prev.deadline <= 30 * DAY ? prev : null
}

// ---------------------------------------------------------------- налог
export const TAX_FREE = 30000, SECOND = 120000
const bracket = v => {
  const x = Math.max(v, 0)
  return x <= TAX_FREE ? 0 : x <= SECOND ? (x - TAX_FREE) * 0.12 : (SECOND - TAX_FREE) * 0.12 + (x - SECOND) * 0.32
}
/** Налог с прибыли приложения; прочие доходы занимают нижние ступени шкалы первыми. */
export const taxOf = (profit, other) => {
  const o = Math.max(other, 0), a = Math.max(profit, 0)
  return bracket(o + a) - bracket(o)
}
export function bracketStage(base) {
  if (base <= TAX_FREE) return { stage: 'free', base, cur: Math.max(base, 0), limit: TAX_FREE }
  if (base <= SECOND) return { stage: '12', base, cur: base - TAX_FREE, limit: SECOND - TAX_FREE }
  return { stage: '32', base, cur: base - SECOND, limit: base - SECOND }
}
/** Год: доход, расход, налог, сколько откладывать со следующей продажи. */
export function yearStatus(entries, year, other) {
  const r = yearRange(year), t = totals(between(entries, r.from, r.to))
  const tax = taxOf(t.profit, other)
  return {
    ...t, other, tax, base: t.profit + other, stage: bracketStage(t.profit + other),
    marginal: Math.max(taxOf(t.profit + 100, other) - tax, 0),
    freeLeft: Math.max(TAX_FREE - Math.max(other, 0) - Math.max(t.profit, 0), 0),
  }
}

// ---------------------------------------------------------------- цель на месяц
export function goalStatus(entries, goal, now) {
  if (!(goal > 0)) return null
  const d = new Date(now), r = monthRange(d.getFullYear(), d.getMonth())
  const earned = sum(income(between(entries, r.from, r.to)))
  const days = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()
  return { goal, earned, daysLeft: days - d.getDate() + 1, percent: Math.trunc(earned / goal * 100), missing: Math.max(goal - earned, 0), reached: earned >= goal }
}

// ---------------------------------------------------------------- клиенты
const nameKey = n => n.trim().replace(/\s+/g, ' ').toLowerCase()
export function clients(entries, invoices) {
  const map = new Map()
  const acc = n => { const k = nameKey(n); if (!map.has(k)) map.set(k, { name: n.trim(), sales: [], last: null }); return map.get(k) }
  for (const e of [...entries].sort((a, b) => b.dateMillis - a.dateMillis))
    if (e.isIncome && e.clientName?.trim() && e.invoiceId == null) acc(e.clientName).sales.push({ date: e.dateMillis, amount: e.amount, title: e.comment || '', bill: false })
  for (const i of [...invoices].sort((a, b) => b.issueDateMillis - a.issueDateMillis)) {
    if (!i.buyerName?.trim()) continue
    const a = acc(i.buyerName)
    if (!a.sales.some(s => s.bill)) a.name = i.buyerName.trim()
    a.sales.push({ date: i.serviceDateMillis, amount: i.amount, title: i.serviceName, bill: true })
    a.last ??= i
  }
  return [...map].map(([key, a]) => {
    const sales = a.sales.sort((x, y) => y.date - x.date), total = sum(sales)
    return { key, name: a.name, sales, total, count: sales.length, average: total / sales.length, first: sales.at(-1).date, last: sales[0].date, bill: a.last }
  }).sort((a, b) => b.total - a.total)
}

// ---------------------------------------------------------------- календарь
/** 30 апреля; суббота → понедельник 2 мая, воскресенье → вторник 2 мая (1 мая — праздник). */
export function pitDeadline(year) {
  const d = new Date(year, 3, 30), w = d.getDay()
  return +new Date(year, 3, 30 + (w === 6 ? 2 : w === 0 ? 2 : 0))
}
export function calendar(exceed, now) {
  const today = startOfDay(now), k = quarterOf(now), next = quarterOf(k.to), out = []
  if (exceed && exceed.deadline >= today) out.push({ kind: 'ceidg', date: exceed.deadline })
  out.push({ kind: 'quarterEnd', date: startOfDay(k.to - 1), q: k, limit: quarterLimit(k.year) })
  out.push({ kind: 'newQuarter', date: k.to, q: next, prev: k, newLimit: quarterLimit(next.year) !== quarterLimit(k.year) ? quarterLimit(next.year) : null })
  const y = new Date(now).getFullYear(), pit = today <= pitDeadline(y) ? y : y + 1
  out.push({ kind: 'pitStart', date: +new Date(pit, 1, 15), year: pit - 1 }, { kind: 'pitDeadline', date: pitDeadline(pit), year: pit - 1 })
  return out.filter(e => e.date >= today).sort((a, b) => a.date - b.date)
}

// ---------------------------------------------------------------- гoтівка: 20 000 zł в год без кассы
export const CASH_LIMIT = 20000
export const cashUsed = (invoices, year) => {
  const r = yearRange(year)
  return sum(invoices.filter(i => i.issueDateMillis >= r.from && i.issueDateMillis < r.to && i.isPhysicalPerson && i.paymentMethod === 'CASH'))
}

// ---------------------------------------------------------------- числа
/** «1 234,50» → 1234.5; пустое и непонятное → null. */
export function parseNumber(text) {
  let s = String(text ?? '').replace(/[\s\u00a0\u202f]|zł|zl/gi, '')
  if (!s) return null
  const c = s.lastIndexOf(','), p = s.lastIndexOf('.')
  if (c >= 0 && p >= 0) s = c > p ? s.replaceAll('.', '').replace(',', '.') : s.replaceAll(',', '')
  else s = s.replace(',', '.')
  return /^\d*\.?\d+$|^\d+\.$/.test(s) ? Number(s) : null
}
const group = s => s.replace(/\B(?=(\d{3})+$)/g, '\u00a0')
/** 1234.5 → «1 234,50» */
export function money(v) {
  const a = Math.abs(round2(v)).toFixed(2).split('.')
  return (round2(v) < 0 ? '\u2212' : '') + group(a[0]) + ',' + a[1]
}
/** Короткая сумма: целые без копеек. */
export const moneyShort = v => (Math.abs(round2(v) % 1) < 0.005 ? money(v).slice(0, -3) : money(v))
