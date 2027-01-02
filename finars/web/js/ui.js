// Общее для всех экранов: тексты, данные, окна, мелкие части экранов.
import * as C from './core.js'
import { emptyData, loadData, saveData, file } from './store.js'
import { pref } from './backup.js'
import { icon } from './icons.js'
import { stockOf, edit, limitLeft } from './stock.js'
import STRINGS from './strings.js'

// ------------------------------------------------------------------ тексты
export const LANGS = { pl: 'Polski', en: 'English', ru: 'Русский', uk: 'Українська' }
export const memo = { get: k => { try { return localStorage.getItem(k) } catch { return null } }, set: (k, v) => { try { localStorage.setItem(k, v) } catch { /* приватный режим */ } } }
const guessLang = () => { const l = (navigator.language || 'pl').slice(0, 2); return LANGS[l] ? l : l === 'be' ? 'ru' : 'en' }
export let lang = LANGS[memo.get('finars-lang')] ? memo.get('finars-lang') : guessLang()
const fmt = (s, a) => s.replace(/%(?:(\d)\$)?[sd]/g, (_, i) => a[(i || 1) - 1]).replaceAll('%%', '%').replace(/(?<!\.)\.\.(?!\.)/g, '.')
export const t = (k, ...a) => fmt(STRINGS[lang][k], a)
export const tPl = (k, ...a) => fmt(STRINGS.pl[k], a)
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
export const zl = v => C.money(v) + '\u00a0zł', zls = v => C.moneyShort(v) + '\u00a0zł'
export const signed = e => (e.amount < 0 !== !e.isIncome ? '\u2212' : '+') + '\u00a0' + C.money(Math.abs(e.amount)) + '\u00a0zł'
export const p2 = n => String(n).padStart(2, '0')
export const dmy = ms => { const d = new Date(ms); return `${p2(d.getDate())}.${p2(d.getMonth() + 1)}.${d.getFullYear()}` }
export const iso = ms => { const d = new Date(ms); return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}` }
export const monthName = (ms, o = { month: 'long' }) => new Intl.DateTimeFormat(lang, o).format(ms)
export const cap = s => s.charAt(0).toUpperCase() + s.slice(1)
export const dayName = ms => { const n = C.daysUntil(ms, Date.now()); return n === 0 ? t('w_today') : n === -1 ? t('w_yesterday') : dmy(ms) }
const PL_Q = ['sty-mar', 'kwi-cze', 'lip-wrz', 'paź-gru']
export function quarterName(k, months = true) {
  const head = (lang === 'pl' ? 'K' : lang === 'en' ? 'Q' : 'К') + `${k.q} ${k.year}`
  if (!months) return head
  const m = i => monthName(+new Date(k.year, i, 1), { month: 'short' }).replace('.', '')
  return `${head} (${lang === 'pl' ? PL_Q[k.q - 1] : m(k.q * 3 - 3) + '-' + m(k.q * 3 - 1)})`
}
export const daysIn = n => (n === 0 ? t('cal_days_today') : n === 1 ? t('cal_days_tomorrow') : t('cal_days_in', n))

// ------------------------------------------------------------------ данные
export let data = emptyData()
export const setData = d => { data = d }
export const setLang = l => { lang = l; memo.set('finars-lang', l) }
export const T = () => data.tables
export const settings = (k, d) => pref(data, 'settings', k, d)
export const otherIncome = y => settings('otherIncome_' + y, 0)
export const thisYear = () => new Date().getFullYear()
export const channel = 'BroadcastChannel' in self ? new BroadcastChannel('finars-web') : null
let queue = Promise.resolve()
/** Любое изменение: берём свежие данные (могла писать другая вкладка), меняем копию и сохраняем целиком или никак. */
export function change(edit, files = {}) {
  const run = queue.then(async () => {
    const next = structuredClone(await loadData() ?? emptyData())
    const result = edit(next)
    next.web.changes++
    await saveData(next, files)
    data = next
    channel?.postMessage('changed')
    navigator.storage?.persist?.().catch(() => {})
    return result
  })
  queue = run.catch(() => {})
  return run
}
/** Склад над текущими данными: только читать. Менять — внутри change(d => stockOf(d.tables)…). */
export const stock = () => stockOf(data.tables)
export const limitNow = (ms = Date.now(), except) => limitLeft(T().entries, ms, except)
/** Копия вместо всего, что есть. */
export function replaceAll(next, files) {
  const run = queue.then(async () => { await saveData(next, { put: files, clear: true }); data = next })
  queue = run.catch(() => {})
  return run
}
export const SELLER = ['name', 'nip', 'street', 'postalCode', 'city', 'bankAccount']
export const seller = () => Object.fromEntries(SELLER.map(k => [k, pref(data, 'invoice_seller_data', k, '')]))
export const recent = () => [...T().entries].sort((a, b) => b.dateMillis - a.dateMillis || b.id - a.id)
export const isLate = b => b.status === 'PENDING' && b.dueDateMillis && C.daysUntil(b.dueDateMillis, Date.now()) < 0

// ------------------------------------------------------------------ окна
export const $ = (s, el = document) => el.querySelector(s)
export const main = $('#main'), askBox = $('#ask')
let toastTimer
export function toast(text) {
  const el = $('#toast'); el.textContent = text; el.classList.add('on')
  clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('on'), 3200)
}
export function ask(title, text, yes, danger = false) {
  askBox.innerHTML = `<div class="sheet"><h2 class="t">${esc(title)}</h2><p class="dim">${esc(text)}</p><div class="btns"><button class="btn ${danger ? 'danger' : 'main'}" data-yes>${esc(yes)}</button><button class="btn" data-no>${t('confirm_cancel')}</button></div></div>`
  return new Promise(done => {
    askBox.onclick = e => { if (e.target.closest('[data-yes]')) askBox.close('yes'); else if (e.target.closest('[data-no]') || e.target === askBox) askBox.close('no') }
    askBox.onclose = () => done(askBox.returnValue === 'yes')
    askBox.returnValue = 'no'; askBox.showModal()
  })
}
/** Окна складываются стопкой: выбор товара открывается поверх продажи и возвращает в неё. */
const stack = []
export const topSheet = () => stack.at(-1)
export const sheetOpen = () => stack.length > 0
export function openSheet(title, body, onSave) {
  const box = document.createElement('dialog'); box.className = 'dlg'
  box.innerHTML = `<form class="sheet" novalidate><header><h1>${esc(title)}</h1><button type="button" class="round" data-do="closeSheet" aria-label="${t('dialog_close')}">${icon('close')}</button></header>${body}<p class="red small" data-err hidden></p></form>`
  const form = $('form', box)
  form.oninput = () => { box.dirty = true }
  form.onsubmit = async e => { e.preventDefault(); const b = $('[type=submit]', form); if (!b || b.disabled) return; b.disabled = true; try { if (await onSave(form) !== false) shut(box) } catch (x) { showError(form, x) } finally { b.disabled = false } }
  box.addEventListener('cancel', e => { if (e.target === box) { e.preventDefault(); closeSheet() } })
  let downOnBackdrop = false
  box.addEventListener('pointerdown', e => { downOnBackdrop = e.target === box })
  box.addEventListener('click', e => { if (e.target === box && downOnBackdrop) closeSheet() })
  document.body.append(box); stack.push(box); box.showModal(); box.scrollTop = 0
  return form
}
export function shut(box = topSheet()) {
  if (!box) return
  stack.splice(stack.indexOf(box), 1); box.close(); box.dispatchEvent(new Event('gone')); box.remove()
}
export const shutAll = () => { while (stack.length) shut() }
export const showError = (form, x) => { const p = $('[data-err]', form); p.hidden = false; p.textContent = typeof x === 'string' ? x : t('w_storage_error'); if (typeof x !== 'string') console.error(x); p.scrollIntoView({ block: 'nearest' }) }
export async function closeSheet() { const b = topSheet(); if (b && (!b.dirty || await ask(t('w_discard'), '', t('w_discard_yes'), true))) shut(b) }

const viewerReady = self.claude?.use?.('downloads')
/** Отдаёт файл человеку: меню «Поделиться» на телефоне, скачивание на компьютере. false — передумал. */
export async function deliver(blob, name) {
  if (self.claude?.use) { // страница внутри Claude: обычное скачивание там запрещено и молча не срабатывает
    const viewer = await viewerReady
    if (!viewer) throw new Error('downloads unavailable')
    try { await viewer.save({ filename: name, data: blob }); return true } catch (e) { if (e.code === 'declined') return false; throw e }
  }
  const f = new File([blob], name, { type: blob.type })
  if (matchMedia('(pointer:coarse)').matches && navigator.canShare?.({ files: [f] })) {
    try { await navigator.share({ files: [f] }); return true } catch (e) { if (e.name === 'AbortError') return false }
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000)
  return true
}

// ------------------------------------------------------------------ части экранов
export const head = (title, back = 'start', extra = '') => `<header>${back ? `<a class="round" href="#${back}" aria-label="${t('w_back')}" style="margin-left:-10px">${icon('back')}</a>` : ''}<h1>${esc(title)}</h1>${extra}</header>`
export const bar = (percent, color) => `<div class="bar"><i style="width:${Math.min(Math.max(percent, 0), 100)}%;--c:${color}"></i></div>`
export const limitColor = p => (p >= 100 ? 'var(--red)' : p >= 80 ? 'var(--orange)' : 'var(--mark)')
// Категория — читаемое начало подписи «Paliwo — tankowanie» (TransactionCategory.kt), отдельного поля в базе нет.
export const CATS = [{ id: 'sale', key: 'category_sale', icon: 'trend', income: true, c: 'g' }, { id: 'invoice', key: 'category_invoice', icon: 'bill', income: true, c: '' }, { id: 'materials', key: 'category_materials', icon: 'cart', income: false, c: 'r' }, { id: 'fuel', key: 'category_fuel', icon: 'fuel', income: false, c: 'o' }, { id: 'transport', key: 'category_transport', icon: 'truck', income: false, c: 'r' }, { id: 'other', key: 'category_other', icon: 'down', c: 'r' }]
const sameText = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase()
/** «Paliwo — Orlen» → ['fuel', 'Orlen', 'Paliwo']; без категории → [null, вся подпись, null]. Язык подписи любой из четырёх. */
export function splitComment(comment) {
  const i = comment.indexOf(' — '), first = i < 0 ? comment : comment.slice(0, i), c = first && CATS.find(c => Object.keys(LANGS).some(l => sameText(STRINGS[l][c.key], first)))
  return c ? [c.id, i < 0 ? '' : comment.slice(i + 3), first] : [null, comment, null]
}
const KEYWORDS = [[/paliwo|fuel|топливо|паливо|benzyna|diesel/, 'fuel'], [/transport|усл|kurier|dostaw|delivery/, 'transport'], [/materia|zakup|purchase|закуп|towar/, 'materials'], [/faktura|rachunek|invoice|счет|счёт|рахунок/, 'invoice'], [/sprzedaż|sprzedaz|sale|продаж/, 'sale']]
function entryIcon(e) {
  const text = (e.comment ?? '').toLowerCase(), id = e.invoiceId != null ? 'invoice' : splitComment(e.comment ?? '')[0] ?? KEYWORDS.find(([r]) => r.test(text))?.[1], c = CATS.find(c => c.id === id)
  return c && c.id !== 'other' && c.income === !!e.isIncome ? [c.icon, c.c] : e.isIncome ? ['trend', 'g'] : ['down', 'r']
}
export const entryRow = (e, withDate = true) => { const [ic, c] = entryIcon(e); return `<button class="item" data-do="entry" data-id="${e.id}"><span class="badge ${c}">${icon(ic)}</span><span class="grow"><span class="t">${esc(e.comment || t(e.isIncome ? 'legend_income' : 'type_expense'))}</span><span class="dim small">${[withDate && dayName(e.dateMillis), esc(e.clientName)].filter(Boolean).join(' · ')}</span></span><span class="num ${e.isIncome && e.amount >= 0 ? 'green' : 'red'}">${signed(e)}</span></button>` }
export const field = (name, label, value = '', extra = '') => `<label class="f">${esc(label)}<input class="in" name="${name}" id="f-${name}" value="${esc(value)}" autocomplete="off" ${extra}></label>`
export const segment = (name, options, cur) => `<div class="seg" role="group" data-seg="${name}">${options.map(([v, l]) => `<button type="button" data-v="${v}" aria-pressed="${v === cur}">${esc(l)}</button>`).join('')}</div>`
export const isPhone = () => /iPhone|iPad/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
export const installed = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true
export const inFrame = () => { try { return self !== self.top } catch { return true } }
/** Открыто внутри Instagram, TikTok, Facebook: у них своя память, записи там легко потерять. */
export const inApp = () => /Instagram|FBAN|FBAV|FB_IAB|TikTok|musical_ly|BytedanceWebview|Line\//i.test(navigator.userAgent)
export const inAppCard = () => (inApp() ? `<section class="card alert full"><h2 class="t">${t('w_inapp_title')}</h2><p class="small" style="margin-top:4px">${t(isPhone() ? 'w_inapp_ios' : 'w_inapp_android')}</p><button class="btn" style="margin-top:12px" data-do="copy-link">${t('w_copy_link')}</button></section>` : '')
export const installCard = () => (isPhone() && !installed() && !inFrame() && !inApp() ? `<section class="card row full"><span class="badge">${icon('add')}</span><div class="grow"><h2 class="t">${t('w_install_title')}</h2><p class="dim small">${t('w_install_ios')}</p></div></section>` : '')
export const copyState = () => (data.web.lastBackup ? t('w_copy_last', dmy(data.web.lastBackup)) : t('w_copy_never'))


// ------------------------------------------------------------------ реестр: модули добавляют сюда свои экраны и действия
/** view.имя(id) → HTML; act.имя(кнопка); segs.имя(значение) — переключатель на странице; TAB.экран — какой пункт меню подсвечен. */
export const view = {}, act = { closeSheet }, segs = {}, TAB = {}
export const page = { refresh() {}, route: '', id: 0, find: '' }
/** Поиск по словам и суммам: «1 250,5» находит «1250,50». */
export const match = (q, ...v) => { const s = q.trim().toLowerCase(), n = s.replace(/[\s\u00a0]/g, '').replace('.', ','); return !s || v.some(x => (typeof x === 'number' ? C.money(x).replace(/[\u00a0\u2212]/g, '').includes(n) : String(x ?? '').toLowerCase().includes(s))) }
export const refresh = () => page.refresh()

// ------------------------------------------------------------------ формы
export const number = (form, name) => C.parseNumber(form.elements[name].value)
export const val = (form, name) => form.elements[name].value.trim()
export const markBad = input => { input.classList.add('bad'); input.addEventListener('input', () => input.classList.remove('bad'), { once: true }); input.focus() }
export const stop = (form, input, text) => { if (input) markBad(input); showError(form, text); return false }
/** Дата из поля: сегодня — с текущим временем, другой день — полдень; дату не меняли — оставляем прежнюю точность. */
export function pickDate(value, old) {
  if (old && value === iso(old)) return old
  if (!value || value === iso(Date.now())) return Date.now()
  const [y, m, d] = value.split('-').map(Number); return +new Date(y, m - 1, d, 12)
}
/** Переключатель внутри формы: fn(значение). */
export const onSeg = (root, name, fn) => root.addEventListener('seg', e => { if (e.target.closest('[data-seg]').dataset.seg === name) fn(e.detail) })
/** «− 1 +». Значение читается как у обычного поля. */
export const stepper = (name, value, label) => `<div class="step"><button type="button" data-step="-1" aria-label="−1">−</button><input class="in" name="${name}" inputmode="decimal" autocomplete="off" aria-label="${esc(label)}" value="${edit(value)}"><button type="button" data-step="1" aria-label="+1">+</button></div>`
export const setVal = (input, v) => { input.value = v; input.dispatchEvent(new Event('input', { bubbles: true })) }
document.addEventListener('click', e => {
  const b = e.target.closest('[data-step]')
  if (!b) return
  const input = b.parentElement.querySelector('input'), d = +b.dataset.step, cur = C.parseNumber(input.value) ?? 0
  setVal(input, edit(Math.max(cur + d, d < 0 ? Math.min(1, cur) : 0)))
})
export const pair = (name, v, cls = '') => `<div class="pair"><span>${esc(name)}</span><b class="${cls}">${esc(v)}</b></div>`
export const note = (text, cls = 'dim') => `<p class="small ${cls}">${esc(text)}</p>`
export const empty = (ic, text, more = '') => `<section class="card empty"><span class="badge">${icon(ic)}</span><p class="dim">${esc(text)}</p>${more}</section>`
export const submit = text => `<button class="btn main" type="submit">${esc(text)}</button>`
/** Выбор одного из нескольких: [[ключ, подпись, пояснение?]] → ключ или null. */
export function choose(title, options, text = '') {
  return new Promise(done => {
    const form = openSheet(title, `${text ? note(text) : ''}<div class="btns">${options.map(([k, l, sub]) => `<button type="button" class="btn${sub ? ' two-line' : ''}" data-opt="${esc(k)}">${esc(l)}${sub ? `<span class="dim small">${esc(sub)}</span>` : ''}</button>`).join('')}</div>`, () => {})
    const box = topSheet(); let got = null
    form.addEventListener('click', e => { const b = e.target.closest('[data-opt]'); if (b) { got = b.dataset.opt; shut(box) } })
    box.addEventListener('gone', () => done(got), { once: true })
  })
}

// ------------------------------------------------------------------ картинки
const urls = new Map()
/** <img data-file="ключ"> получает картинку из хранилища. */
export async function hydrate(root) {
  for (const img of root.querySelectorAll('img[data-file]:not([src])')) {
    const key = img.dataset.file
    if (!urls.has(key)) { const b = await file(key); if (!b) { img.replaceWith(document.createRange().createContextualFragment(icon('camera'))); continue } urls.set(key, URL.createObjectURL(new Blob([b]))) }
    img.src = urls.get(key)
  }
}
new MutationObserver(() => hydrate(document)).observe(document.body, { childList: true, subtree: true })
export const thumb = (path, ic = 'box') => (data.files[path] ? `<span class="badge pic"><img alt="" data-file="${esc(data.files[path])}"></span>` : `<span class="badge">${icon(ic)}</span>`)
/** Просит фото и уменьшает его. → Uint8Array jpeg или null. */
export function pickPhoto(max = 1600, quality = 0.82) {
  return new Promise((done, fail) => {
    const input = document.createElement('input'); input.type = 'file'; input.accept = 'image/*'
    input.style.cssText = 'position:fixed;opacity:0;pointer-events:none'; document.body.append(input)
    input.oncancel = () => { input.remove(); done(null) }
    input.onchange = async () => {
      const f = input.files[0]; input.remove()
      if (!f) return done(null)
      try { done(await shrink(f, max, quality)) } catch (e) { fail(e) }
    }
    input.click()
  })
}
export async function shrink(blob, max, quality) {
  const url = URL.createObjectURL(blob), img = new Image()
  try {
    img.src = url; await img.decode() // <img> сам учитывает поворот снимка
    const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement('canvas')
    c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k)
    const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height)
    const out = await new Promise(r => c.toBlob(r, 'image/jpeg', quality)); c.width = c.height = 0
    return new Uint8Array(await out.arrayBuffer())
  } finally { URL.revokeObjectURL(url) }
}
export const newPath = () => 'web://' + (crypto.randomUUID?.() ?? Date.now() + '-' + Math.random())
/** Текст человеку: «Поделиться» на телефоне, буфер обмена на компьютере. */
export async function sendText(text) {
  if (navigator.share && matchMedia('(pointer:coarse)').matches) { try { await navigator.share({ text }); return } catch (e) { if (e.name === 'AbortError') return } }
  try { await navigator.clipboard.writeText(text); toast(t('w_text_copied')) } catch { openSheet(t('ms_button'), `<textarea class="in" rows="7" readonly>${esc(text)}</textarea>`, () => {}) }
}
