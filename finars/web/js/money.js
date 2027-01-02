// Импорт продаж из выписки банка и сравнение форм деятельности (BankImportActivity.kt, FormCalculatorActivity.kt).
import * as C from './core.js'
import { parseBank } from './bank.js'
import { RATES, YEARS, compareForms, paramsFor } from './forms.js'
import { icon } from './icons.js'
import { nextId } from './store.js'
import { $, T, TAB, act, cap, change, dmy, esc, head, limitNow, main, openSheet, refresh, t, thisYear, toast, view, zl } from './ui.js'

Object.assign(TAB, { bank: 'reports', calc: 'reports' })
// ------------------------------------------------------------------ банк
let bank = null // { rows: [{ date, amount, text, dup, on }], foreign, error }
const grosze = v => Math.round(v * 100)
function prepare(list) {
  const pln = list.filter(x => x.amount > 0 && (!x.currency || x.currency === 'PLN')), have = new Map(), key = (ms, a) => `${C.startOfDay(ms)}|${grosze(a)}`
  for (const e of T().entries) if (e.isIncome) { const k = key(e.dateMillis, e.amount); have.set(k, (have.get(k) ?? 0) + 1) }
  // каждая запись «закрывает» только одно поступление: два одинаковых перевода за день — это две продажи
  const rows = pln.map(x => { const k = key(x.date, x.amount), n = have.get(k) ?? 0; if (n) have.set(k, n - 1); return { ...x, dup: n > 0, on: false } })
  return { rows: rows.sort((a, b) => b.date - a.date), foreign: list.filter(x => x.amount > 0 && x.currency && x.currency !== 'PLN').length }
}
const picked = () => bank.rows.filter(r => r.on)
const foot = () => { const p = picked(), s = C.round2(p.reduce((a, r) => a + r.amount, 0)); return `<button class="btn main stick" data-do="bankAdd" ${p.length ? '' : 'disabled'}>${t('bank_import_do', p.length)}${p.length ? ' · ' + zl(s) : ''}</button>` }
view.bank = () => {
  const pick = `<label class="btn main">${t('bank_import_pick')}<input type="file" accept=".csv,.txt,text/csv,text/plain,application/vnd.ms-excel" data-bank class="hide"></label>`, b = bank
  if (!b?.rows?.length) return `${head(t('bank_import_title'), 'reports')}<section class="card stack"><p class="dim">${t('bank_import_intro')}</p>${b?.error ? `<p class="red small">${t('bank_import_error', esc(b.error))}</p>` : b ? `<p class="orange small">${t('bank_import_none')}</p>` : ''}${b?.foreign ? `<p class="dim small">${t('bank_import_foreign', b.foreign)}</p>` : ''}${pick}<p class="dim small">${t('w_bank_private')}</p></section>`
  const first = b.rows.at(-1).date, last = b.rows[0].date
  return `${head(t('bank_import_title'), 'reports')}<section class="card"><p class="t">${t('bank_import_found', b.rows.length, zl(b.rows.reduce((a, r) => a + r.amount, 0)), `${dmy(first)} – ${dmy(last)}`)}</p>${b.foreign ? `<p class="dim small">${t('bank_import_foreign', b.foreign)}</p>` : ''}<p class="orange small" style="margin-top:6px">${t('bank_import_hint')}</p></section>
  <button class="link" style="justify-self:start" data-do="bankAll">${t(b.rows.every(r => r.on || r.dup) && b.rows.some(r => r.on) ? 'bank_import_select_none' : 'bank_import_select_all')}</button>
  <section class="card list">${b.rows.map((r, i) => `<label class="item pick"><input type="checkbox" data-row="${i}" ${r.on ? 'checked' : ''}><span class="grow"><span class="t">${esc(r.text || t('legend_income'))}</span><span class="dim small">${dmy(r.date)}${r.dup ? ` · <span class="orange">${t('bank_import_duplicate')}</span>` : ''}</span></span><span class="num green">+${C.money(r.amount)}</span></label>`).join('')}</section><div data-foot class="stick">${foot()}</div>`
}
document.addEventListener('change', async e => {
  if (e.target.matches('[data-row]')) { bank.rows[+e.target.dataset.row].on = e.target.checked; $('[data-foot]').innerHTML = foot(); return }
  if (!e.target.matches('[data-bank]')) return
  const f = e.target.files[0]; e.target.value = ''
  if (!f) return
  try { if (f.size > 10 * 1024 * 1024) throw new Error('> 10 MB'); bank = prepare(parseBank(new Uint8Array(await f.arrayBuffer())).list) } catch (x) { console.warn(x); bank = { error: x.message } }
  refresh()
})
// ------------------------------------------------------------------ сравнение форм
let calc = null, calcYear = 0
function start() {
  const now = new Date(), from = +new Date(now.getFullYear() - 1, now.getMonth(), now.getDate()), s = C.totals(T().entries.filter(e => e.dateMillis >= from && e.dateMillis <= +now)), real = s.income > 0
  calcYear = Math.min(Math.max(thisYear() + (now.getMonth() === 11 ? 1 : 0), YEARS[0]), YEARS.at(-1))
  return { revenue: real ? Math.round(s.income) : 60000, costs: real ? Math.round(s.expense) : 0, other: 0, zus: 'first', sickness: false, rate: 8.5, real }
}
const FORM = { dn: ['calc_form_dn', 'calc_form_dn_desc'], skala: ['calc_form_skala', 'calc_form_skala_desc'], liniowy: ['calc_form_liniowy', 'calc_form_liniowy_desc'], ryczalt: ['calc_form_ryczalt', 'calc_form_ryczalt_desc'], spolka: ['calc_form_spolka', 'calc_form_spolka_desc'] }
const ZUS = { first: 'calc_zus_first_year', pref: 'calc_zus_preferential', full: 'calc_zus_full' }, RATE = { 3: 'calc_ryczalt_3', 5.5: 'calc_ryczalt_55', 8.5: 'calc_ryczalt_85', 12: 'calc_ryczalt_12', 14: 'calc_ryczalt_14', 15: 'calc_ryczalt_15', 17: 'calc_ryczalt_17' }
const pct = r => String(r).replace('.', ',') + '%', whole = v => C.moneyShort(Math.round(v))
const results = () => {
  const list = compareForms({ ...calc, year: calcYear }), best = list.filter(f => f.available).reduce((a, b) => (b.net > a.net ? b : a)), lim = paramsFor(calcYear).limit
  return list.sort((a, b) => b.available - a.available || b.net - a.net).map(f => { const top = f === best, [name, desc] = FORM[f.form]; return `<section class="card ${top ? 'best' : ''}" ${f.available ? '' : 'style="opacity:.7"'}>${top ? `<span class="tag g" style="margin-bottom:8px">${t('calc_best')}</span>` : ''}<div class="between"><span class="grow"><span class="t">${t(name)}</span><br><span class="dim small">${t(desc)}</span></span>${f.available ? `<span style="text-align:right;flex:none"><b class="num ${f.net < 0 ? 'red' : top ? 'green' : ''}" style="font-size:21px">${whole(f.net / 12)} zł</b><br><span class="dim small">${t('calc_net_month_label')}</span></span>` : ''}</div>
    ${f.available ? `<p class="dim small" style="margin-top:8px">${t('calc_details', whole(f.tax), whole(f.social), whole(f.health))}${f.extra ? ' · ' + t('calc_accounting', whole(f.extra)) : ''}</p><p class="small">${t('calc_net_year', whole(f.net))}</p>` : `<p class="orange small" style="margin-top:8px">${t('calc_dn_unavailable', C.moneyShort(lim))}</p>`}</section>` }).join('')
}
view.calc = () => {
  calc ??= start()
  const inp = (k, label) => `<label class="f">${label}<input class="in" inputmode="decimal" data-calc="${k}" value="${calc[k] ? C.moneyShort(calc[k]) : ''}" placeholder="0" autocomplete="off"></label>`, pick = (k, text) => `<button class="item" data-do="calcPick" data-k="${k}"><span class="grow">${text}</span>${icon('right')}</button>`
  main.className = 'wide'
  return `${head(t('calc_title'), 'reports')}<p class="dim full">${t('calc_intro')}</p>
  <div class="stack"><section class="card stack">${inp('revenue', t('calc_revenue'))}${inp('costs', t('calc_costs'))}${inp('other', t('calc_other_income'))}<p class="dim small">${t(calc.real ? 'calc_prefill_info' : 'calc_prefill_example')}</p></section>
  <section class="card list">${pick('year', t('calc_year_value', calcYear))}${pick('zus', t('calc_zus_value', t(ZUS[calc.zus])))}${pick('rate', t('calc_ryczalt_value', pct(calc.rate)))}<label class="check item"><span class="grow">${t('calc_sickness')}</span><input type="checkbox" role="switch" data-sick ${calc.sickness ? 'checked' : ''}></label></section></div>
  <div class="stack"><h2 class="month">${t('calc_results_title')}</h2><div class="stack" data-results>${results()}</div></div>
  <p class="dim small full">${t('calc_assumptions', calcYear)}${paramsFor(calcYear).estimate ? '<br>' + t('calc_assumptions_estimate') : ''}<br>${t('calc_disclaimer')}</p>`
}
document.addEventListener('input', e => { if (e.target.matches('[data-calc]')) { const v = C.parseNumber(e.target.value); calc[e.target.dataset.calc] = Math.max(v ?? 0, 0); e.target.classList.toggle('bad', e.target.value.trim() !== '' && v === null); $('[data-results]').innerHTML = results() } })
document.addEventListener('change', e => { if (e.target.matches('[data-sick]')) { calc.sickness = e.target.checked; $('[data-results]').innerHTML = results() } })
Object.assign(act, {
  bankAll: () => { const on = !(bank.rows.every(r => r.on || r.dup) && bank.rows.some(r => r.on)); for (const r of bank.rows) r.on = on && !r.dup; refresh() },
  bankAdd: async b => {
    const list = picked(); b.disabled = true
    await change(d => { const E = d.tables.entries; let id = nextId(E); for (const r of list) E.push({ id: id++, amount: C.round2(r.amount), isIncome: true, comment: r.text, dateMillis: r.date }) })
    bank = null; toast(t('bank_import_done', list.length))
    const over = limitNow().left < 0
    location.hash = over ? 'limits' : 'history'
  },
  calcPick: b => {
    const k = b.dataset.k, [title, options, cur] = { year: [t('calc_year_picker'), YEARS.map(y => [y, String(y)]), calcYear], zus: [t('calc_zus_picker'), Object.keys(ZUS).map(z => [z, t(ZUS[z])]), calc.zus], rate: [t('calc_ryczalt_picker'), RATES.map(r => [r, t(RATE[r], pct(r))]), calc.rate] }[k]
    const form = openSheet(title, `<div class="list">${options.map(([v, l]) => `<label class="item pick"><input type="radio" name="v" value="${v}" ${v === cur ? 'checked' : ''}><span class="grow">${esc(cap(l))}</span></label>`).join('')}</div><button class="btn main" type="submit">${t('save')}</button>`, f => { const v = f.elements.v.value; if (k === 'year') calcYear = +v; else calc[k] = k === 'rate' ? +v : v; refresh() })
    form.addEventListener('click', e => { if (e.target.matches('input[type=radio]') && e.detail) setTimeout(() => form.requestSubmit(), 120) })
  },
})
