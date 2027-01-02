// Напоминания внутри приложения вместо уведомлений телефона и короткий рассказ для новичка (LimitsNotificationWorker.kt, OnboardingTour.kt).
import * as C from './core.js'
import { icon } from './icons.js'
import { isLow, number as qty, stockOf } from './stock.js'
import { T, act, dmy, esc, head, isLate, openSheet, quarterName, t, thisYear, empty, view } from './ui.js'

const SOON = 3
/** Что требует внимания сейчас: [{ icon, color, title, text, href }]. */
export function news(now = Date.now()) {
  const e = T().entries, k = C.quarterStatus(e, now), x = C.exceedInfo(e, now), out = [], add = (ic, c, title, text, href) => out.push({ ic, c, title, text, href }), part = k.used / k.limit * 100
  if (x) add('shield', 'r', t('limit_exceeded_warning'), t('notif_ceidg_deadline_text', dmy(x.deadline)), 'help')
  else if (part >= 95) add('shield', 'r', t('notif_limit_95_title'), t('notif_limit_95_text'), 'limits')
  else if (part >= 80) add('shield', 'o', t('notif_limit_80_title'), t('notif_limit_80_text'), 'limits')
  for (const b of T().invoices.filter(b => b.status === 'PENDING' && b.dueDateMillis).sort((a, b) => a.dueDateMillis - b.dueDateMillis)) {
    const days = C.daysUntil(b.dueDateMillis, now)
    if (isLate(b)) add('bill', 'r', t('notif_invoice_overdue_title'), t('notif_invoice_overdue_text', esc(b.buyerName), b.number), 'bill-' + b.id)
    else if (days <= SOON) add('bill', 'o', t('notif_invoice_due_soon_title'), t('notif_invoice_due_soon_text', esc(b.buyerName), b.number), 'bill-' + b.id)
  }
  for (const o of stockOf(T()).openOrders()) if (o.dueMillis) {
    const days = C.daysUntil(o.dueMillis, now)
    if (days <= 1) add('calendar', days < 0 ? 'r' : 'o', t('w_order_due', esc(o.clientName || '—')), dmy(o.dueMillis), 'orders')
  }
  for (const p of T().products.filter(isLow)) add('box', 'o', t('notif_low_stock_title'), t('notif_low_stock_text', esc(p.name), qty(p.quantity), esc(p.unit)), 'product-' + p.id)
  const last = C.yearRange(thisYear() - 1), pit = C.pitDeadline(thisYear()), left = C.daysUntil(pit, now), sold = e.some(v => v.isIncome && v.dateMillis >= last.from && v.dateMillis < last.to)
  if (sold && left >= 0 && now >= +new Date(thisYear(), 1, 15)) add('tax', left <= 7 ? 'r' : 'o', left <= 7 ? t('notif_pit_final_title') : t('notif_pit_deadline_title'), left <= 7 ? t('notif_pit_final_text', 'PIT-36', dmy(pit)) : t('notif_pit_deadline_text'), 'pit')
  const q = C.quarterOf(now), before = C.between(e, C.quarterOf(q.from - 1).from, q.from).some(v => v.isIncome)
  if (before && now - q.from < 7 * C.DAY) add('sparkle', '', t('notif_new_quarter_title'), t(q.q === 1 ? 'notif_new_year_limit_text' : 'notif_new_quarter_text', C.money(k.limit), quarterName(C.quarterOf(q.from - 1), false)), 'reports')
  return out
}
export const bell = () => { const n = news().length; return `<a class="round bell" href="#news" aria-label="${t('notifications_title')}${n ? ': ' + n : ''}">${icon('bell')}${n ? `<b>${Math.min(n, 9)}${n > 9 ? '+' : ''}</b>` : ''}</a>` }
view.news = () => { const list = news(); return `${head(t('notifications_title'))}${list.length ? `<section class="card list">${list.map(n => `<a class="item" href="#${n.href}"><span class="badge ${n.c}">${icon(n.ic)}</span><span class="grow"><span class="t">${n.title}</span><span class="dim small">${n.text}</span></span>${icon('right')}</a>`).join('')}</section>` : empty('bell', t('notifications_empty'))}<p class="dim small">${t('w_news_about')}</p>` }
act.guide = () => {
  const step = (ic, title, text) => `<div class="item" style="align-items:flex-start"><span class="badge">${icon(ic)}</span><span class="grow"><span class="t">${t(title)}</span><span class="dim small">${t(text)}</span></span></div>`
  openSheet(t('w_guide'), `<div class="list">${step('add', 'w_g_add', 'w_g_add_text')}${step('shield', 'w_g_limit', 'w_g_limit_text')}${step('store', 'w_g_stock', 'w_g_stock_text')}${step('bill', 'w_g_bill', 'w_g_bill_text')}${step('chart', 'w_g_docs', 'w_g_docs_text')}${step('save', 'w_g_copy', 'w_g_copy_text')}</div><button class="btn main" type="submit">${t('tour_done')}</button>`, () => {})
}
