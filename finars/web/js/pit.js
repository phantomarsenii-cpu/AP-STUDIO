// PIT-36 за год: цифры, данные для декларации, вспомогательный PDF и официальный бланк (Pit36Activity.kt, Pit36PdfGenerator.kt, Pit36FormFiller.kt).
import * as C from './core.js'
import { dmyhm, isoDay, zlp } from './documents.js'
import { INK, ink, paper } from './paper.js'
import { TAB, T, act, change, data, deliver, esc, field, head, note, number, openSheet, otherIncome, pair, refresh, seller, stop, t, thisYear, toast, val, view, zl } from './ui.js'
import { icon } from './icons.js'

TAB.pit = 'reports'
const OFFICIAL = 2025 // за этот год есть бланк Министерства финансов
let year = thisYear() - 1
// PESEL и адрес лежат в data.web: в копию они не попадают, как и на Android.
const person = () => data.web.pit ?? {}, ready = p => p.firstName && p.lastName && p.taxOffice
function result(y) {
  const r = C.yearRange(y), s = C.totals(C.between(T().entries, r.from, r.to)), other = otherIncome(y)
  return { ...s, other, tax: C.taxOf(s.profit, other) }
}
view.pit = () => {
  const r = result(year), p = person()
  return `${head('PIT-36', 'reports')}
  <div class="row"><button class="round" data-do="pitYear" data-by="-1" aria-label="${t('w_prev')}">${icon('back')}</button><h2 class="t grow" style="text-align:center">${year}</h2><button class="round" data-do="pitYear" data-by="1" aria-label="${t('w_next')}" ${year >= thisYear() ? 'disabled style="opacity:.3"' : ''}><span style="transform:rotate(180deg)">${icon('back')}</span></button></div>
  <section class="card">${pair(t('pit_row_przychod'), zl(r.income))}${pair(t('pit_row_koszty'), zl(r.expense))}${pair(t('pit_row_dochod'), zl(r.profit))}${r.other ? pair(t('other_income_label', year), zl(r.other)) : ''}<div class="pair sum"><span class="t">${t('pit_row_tax')}</span><b class="big" style="font-size:24px">${zl(r.tax)}</b></div></section>
  <section class="card stack"><div class="row"><span class="badge">${icon('person')}</span><p class="grow small">${ready(p) ? t('pit_data_status_ready', esc(`${p.firstName} ${p.lastName}`)) : t('pit_data_status_missing')}</p></div><button class="btn" data-do="pitData">${t('pit_edit_data_button')}</button></section>
  <button class="btn main" data-do="pitHelper">${t('pit36_generate_button')}</button>
  ${year === OFFICIAL ? `<button class="btn" data-do="pitOfficial">${t('pit36_generate_official_button')}</button><p class="dim small">${t('pit36_official_hint', 'PIT-36')}</p>` : `<p class="dim small">${t('w_pit_no_form', year)}</p>`}
  <p class="dim small">${t('pit36_disclaimer')}</p>`
}

const money = v => (v ? C.money(v) : '')
const form = after => {
  const p = person(), [first, ...rest] = seller().name.split(' '), s = seller(), f = (k, label, extra = '', v = p[k] ?? '') => field(k, label, v, extra), num = 'inputmode="decimal"'
  const box = openSheet(t('pit_data_title'), `${note(t('w_pit_data_hint'))}
    <div class="two">${f('firstName', t('pit_first_name'), 'autocomplete="given-name"', p.firstName ?? first ?? '')}${f('lastName', t('pit_last_name'), 'autocomplete="family-name"', p.lastName ?? rest.join(' '))}</div>${f('pesel', t('pit_pesel'), 'inputmode="numeric" maxlength="11" autocomplete="off"')}${f('taxOffice', t('pit_tax_office'))}
    ${f('street', t('pit_street'), '', p.street ?? s.street)}<div class="two">${f('houseNumber', t('pit_house_number'))}${f('apartmentNumber', t('pit_apartment_number'))}${f('postalCode', t('pit_postal_code'), '', p.postalCode ?? s.postalCode)}${f('city', t('pit_city'), '', p.city ?? s.city)}</div>
    ${f('voivodeship', t('pit_voivodeship'))}<div class="two">${f('county', t('pit_county'))}${f('commune', t('pit_commune'))}</div>
    <details ${p.childrenCount || p.internetRelief || p.ikzeContribution || p.donations ? 'open' : ''}><summary>${icon('right')}${t('pit_reliefs_title')}</summary><div class="stack">${f('childrenCount', t('pit_children_count'), 'inputmode="numeric"', p.childrenCount || '')}${f('internetRelief', t('pit_internet_relief'), num, money(p.internetRelief))}${f('ikzeContribution', t('pit_ikze'), num, money(p.ikzeContribution))}${f('donations', t('pit_donations'), num, money(p.donations))}</div></details>
    <label class="check"><span class="grow">${t('pit_joint_spouse')}</span><input type="checkbox" name="joint" role="switch" ${p.jointWithSpouse ? 'checked' : ''}></label>
    <div class="stack" data-spouse ${p.jointWithSpouse ? '' : 'hidden'}><h2 class="t">${t('pit_spouse_data_title')}</h2><div class="two">${f('spouseFirstName', t('pit_spouse_first_name_hint'))}${f('spouseLastName', t('pit_spouse_last_name_hint'))}</div>${f('spouseId', t('pit_spouse_id_hint'), 'inputmode="numeric" autocomplete="off"')}${f('spouseBirthDate', t('pit_spouse_birth_date_hint'))}${f('spouseIncome', t('pit_spouse_income_hint'), num, money(p.spouseIncome))}</div>
    <button class="btn main" type="submit">${t('save')}</button>`, async f => {
    const q = { jointWithSpouse: f.elements.joint.checked }
    for (const k of ['firstName', 'lastName', 'taxOffice']) if (!val(f, k)) return stop(f, f.elements[k], t('pit_data_required_error'))
    for (const k of ['firstName', 'lastName', 'pesel', 'street', 'houseNumber', 'apartmentNumber', 'voivodeship', 'county', 'commune', 'postalCode', 'city', 'taxOffice', 'spouseId', 'spouseFirstName', 'spouseLastName', 'spouseBirthDate']) q[k] = val(f, k)
    for (const k of ['childrenCount', 'internetRelief', 'ikzeContribution', 'donations', 'spouseIncome']) {
      const v = val(f, k) ? number(f, k) : 0
      if (v === null || v < 0) { f.querySelector('details').open = true; return stop(f, f.elements[k], t('amount_invalid_toast')) }
      q[k] = k === 'childrenCount' ? Math.round(v) : v
    }
    await change(d => { d.web.pit = q; d.web.changes-- }); refresh() // данные для PIT в копию не входят — и «несохранённым» это не считаем
    if (after) setTimeout(after, 60); else toast(t('saved'))
  })
  box.elements.joint.addEventListener('change', e => { box.querySelector('[data-spouse]').hidden = !e.target.checked })
}

async function helper(y, p, now = Date.now()) {
  const r = result(y), d = paper(40), key = ink(9.5, INK.muted), v = ink(9.5, INK.navy, true), w = [d.width * 0.45, d.width * 0.55]
  const table = rows => rows.forEach(([a, b], i) => d.row([{ text: a, w: w[0], st: key }, { text: b, w: w[1], st: v }], { pad: 5, step: 11, bg: i % 2 ? INK.zebra : null }))
  d.badge(`PIT-36 · ${y}`); d.gap(22)
  d.line(`FinArs — dane pomocnicze do PIT-36 za ${y} r.`, ink(16, INK.navy, true), 20)
  d.line(`Wygenerowano: ${dmyhm(now)} · dokument pomocniczy, nie jest oficjalnym formularzem`, ink(9, INK.muted), 12)
  d.section('Dane podatnika')
  table([['Imię i nazwisko', `${p.firstName} ${p.lastName}`], ...(p.pesel ? [['PESEL', p.pesel]] : []), ['Adres', [[p.street, p.houseNumber + (p.apartmentNumber ? '/' + p.apartmentNumber : '')].filter(Boolean).join(' '), [p.postalCode, p.city].filter(Boolean).join(' ')].filter(Boolean).join(', ') || '—'], ['Właściwy urząd skarbowy', p.taxOffice], ['Forma działalności', 'Działalność nierejestrowana'], ['Właściwa deklaracja', 'PIT-36'], ['Sposób rozliczenia', p.jointWithSpouse ? 'Wspólnie z małżonkiem' : 'Indywidualnie']])
  if (p.jointWithSpouse) { d.section('Dane małżonka', 'rozliczenie wspólne'); table([['NIP/PESEL', p.spouseId || '—'], ['Imię i nazwisko', `${p.spouseFirstName} ${p.spouseLastName}`.trim() || '—'], ...(p.spouseBirthDate ? [['Data urodzenia', p.spouseBirthDate]] : []), ...(p.spouseIncome > 0 ? [['Dochód małżonka (informacyjnie)', zlp(p.spouseIncome)]] : [])]) }
  d.section('Rozliczenie działalności', 'sekcja E.1, wiersz 8')
  table([['Przychód', zlp(r.income)], ['Koszty uzyskania przychodów', zlp(r.expense)], [r.profit < 0 ? 'Strata' : 'Dochód', zlp(Math.abs(r.profit))]])
  d.section('Podatek', p.jointWithSpouse ? 'dane orientacyjne, iloraz małżeński' : '')
  table([...(r.other > 0 ? [['Inne dochody (np. PIT-11 z etatu)', zlp(r.other)]] : []), ['Łączny dochód do opodatkowania', zlp(Math.max(r.profit, 0) + r.other)], ['Szacowany podatek od dochodu z FinArs', zlp(r.tax)]])
  d.gap(6); table([['do 30 000 zł', '0%'], ['30 000 – 120 000 zł', '12% od nadwyżki'], ['powyżej 120 000 zł', '32% od nadwyżki']])
  if (p.jointWithSpouse) d.note('Podatek liczony przy ilorazie małżeńskim (dochody obojga małżonków dzielone na dwa) aplikacja nie oblicza automatycznie — to wymaga pełnych danych obojga małżonków za rok. Powyższa kwota to podatek wyłącznie od dochodu z tej aplikacji; ostateczne rozliczenie wspólne najlepiej zweryfikować w usłudze Twój e-PIT.')
  const relief = [[p.childrenCount, 'Liczba dzieci uprawniających do ulgi', String(p.childrenCount)], [p.internetRelief, 'Ulga internetowa (poniesiony wydatek)', zlp(p.internetRelief)], [p.ikzeContribution, 'Wpłaty na IKZE', zlp(p.ikzeContribution)], [p.donations, 'Darowizny', zlp(p.donations)]].filter(x => x[0] > 0)
  if (relief.length) { d.section('Ulgi i odliczenia', 'załącznik PIT/O'); table(relief.map(x => x.slice(1))); d.note('Kwoty te wpisuje się w załączniku PIT/O — aplikacja nie pomniejsza automatycznie podatku o te ulgi, ponieważ każda z nich ma własne roczne limity i warunki, które warto zweryfikować przed wysyłką deklaracji.') }
  d.section('Ważne informacje')
  d.note('Przychód liczony jest według dat sprzedaży zapisanych w aplikacji, a koszty według dat zakupów.')
  d.note('Jeśli w ciągu roku otrzymałeś(-aś) PIT-11 (np. z umowy o pracę), dochody z niego należy dodać do deklaracji ręcznie lub przez kreator w portalu Twój e-PIT — ta aplikacja ich nie zawiera, chyba że zostały wpisane jako „Inne przychody” w ustawieniach.')
  d.note('Dokument ten nie jest oficjalnym formularzem ani e-Deklaracją — to wyłącznie pomocnicze zestawienie liczb do ręcznego przepisania na portalu podatki.gov.pl (Twój e-PIT) lub do papierowego formularza.')
  d.gap(8)
  d.line('Aplikacja FinArs ma charakter pomocniczy i nie stanowi oficjalnej porady księgowej ani podatkowej. W razie wątpliwości skonsultuj się z doradcą podatkowym lub urzędem skarbowym.', ink(8, INK.muted), 11)
  return d.pdf(`PIT-36 ${y}`)
}

// Официальный бланк: файл не переписываем, а дописываем в конец новые версии полей (incremental update).
// Видимый текст кладём картинкой: шрифты бланка не знают польских букв, а значение /V остаётся настоящим текстом.
const SCALE = 4, hex = s => '<FEFF' + [...s].flatMap(c => c.split('')).map(c => c.charCodeAt(0).toString(16).padStart(4, '0')).join('').toUpperCase() + '>'
function label(text, w, h, { right, comb }) {
  const c = document.createElement('canvas'); c.width = Math.ceil(w * SCALE); c.height = Math.ceil(h * SCALE)
  const g = c.getContext('2d', { willReadFrequently: true }); g.scale(SCALE, SCALE); g.fillStyle = '#000'
  let size = Math.min(10, h * 0.72)
  const font = () => { g.font = `700 ${size}px Arial, Helvetica, Roboto, sans-serif` }
  font(); while (!comb && size > 5 && g.measureText(text).width > w - 5) { size -= 0.25; font() }
  const y = h / 2 + size * 0.36
  if (comb) { g.textAlign = 'center'; [...text].forEach((x, i) => g.fillText(x, (i + 0.5) * w / comb, y)) } else { g.textAlign = right ? 'right' : 'left'; g.fillText(text, right ? w - 2.5 : 2.5, y) }
  const px = g.getImageData(0, 0, c.width, c.height).data, mask = new Uint8Array(c.width * c.height)
  for (let i = 0; i < mask.length; i++) mask[i] = px[i * 4 + 3]
  const out = { w: c.width, h: c.height, mask }; c.width = c.height = 0
  return out
}
export function fillForm(bytes, fields, checks) {
  const latin = new TextDecoder('latin1'), src = latin.decode(bytes), parts = [bytes], offsets = new Map(), enc = s => Uint8Array.from(s, c => c.charCodeAt(0)), tail = src.slice(-2000)
  let at = bytes.length, next = Number(/\/Size (\d+)/.exec(tail)[1])
  const put = b => { const x = typeof b === 'string' ? enc(b) : b; parts.push(x); at += x.length }
  const object = (n, head, stream) => { offsets.set(n, at); put(`${n} 0 obj\n${head}`); if (stream) { put('\nstream\n'); put(stream); put('\nendstream') } put('\nendobj\n') }
  const find = name => { const key = src.indexOf(`/T (${name})`) >= 0 ? src.indexOf(`/T (${name})`) : src.indexOf(`/T\n  (${name})`), start = src.lastIndexOf(' 0 obj', key), from = src.lastIndexOf('\n', start) + 1, end = src.indexOf('endobj', key); if (key < 0) throw new Error('no field ' + name); return { n: Number(src.slice(from, start)), dict: src.slice(start + 6, end).trim() } }
  put('\n')
  for (const [name, text] of Object.entries(fields)) {
    if (!text) continue
    const { n, dict } = find(name), [x0, y0, x1, y1] = /\/Rect\s*\[([^\]]+)\]/.exec(dict)[1].trim().split(/\s+/).map(Number), w = x1 - x0, h = y1 - y0
    const img = label(text, w, h, { right: /\/Q 2/.test(dict), comb: name === 'p_1' ? 11 : 0 }), mask = next++, black = next++, form = next++, draw = `/Tx BMC q ${w.toFixed(3)} 0 0 ${h.toFixed(3)} 0 0 cm /Im0 Do Q EMC`
    object(mask, `<</Type /XObject /Subtype /Image /Width ${img.w} /Height ${img.h} /ColorSpace /DeviceGray /BitsPerComponent 8 /Length ${img.mask.length}>>`, img.mask)
    object(black, `<</Type /XObject /Subtype /Image /Width 1 /Height 1 /ColorSpace /DeviceGray /BitsPerComponent 8 /SMask ${mask} 0 R /Length 1>>`, new Uint8Array(1))
    object(form, `<</Type /XObject /Subtype /Form /BBox [0 0 ${w.toFixed(3)} ${h.toFixed(3)}] /Resources <</XObject <</Im0 ${black} 0 R>>>> /Length ${draw.length}>>`, enc(draw))
    object(n, `<</AP <</N ${form} 0 R>> /V ${hex(text)} ${dict.slice(2).replace(/\/V\s*\/?\s*(?=>>$)/, '')}`)
  }
  for (const name of checks) { const { n, dict } = find(name); object(n, `<</V /Tak /AS /Tak ${dict.slice(2).replace(/\/AS\s*\/Off/, '').replace(/\/V\s*\/?\s*(?=>>$)/, '')}`) }
  const xref = at, rows = [...offsets].sort((a, b) => a[0] - b[0])
  put(`xref\n0 1\n0000000000 65535 f\r\n`); for (const [n, o] of rows) put(`${n} 1\n${String(o).padStart(10, '0')} 00000 n\r\n`)
  put(`trailer\n<<${/\/ID\s*\[[^\]]*\]/.exec(tail)?.[0] ?? ''} /Info 1 0 R /Root 2 0 R /Size ${next} /Prev ${/startxref\s+(\d+)\s+%%EOF\s*$/.exec(tail)[1]}>>\nstartxref\n${xref}\n%%EOF\n`)
  return new Blob(parts, { type: 'application/pdf' })
}
async function official(y, p) {
  const r = result(y), n = v => v.toFixed(2).replace('.', ','), res = await fetch('forms/pit36_2025.pdf')
  if (!res.ok) throw new Error('form ' + res.status)
  return fillForm(new Uint8Array(await res.arrayBuffer()), {
    p_1: p.pesel.replace(/\D/g, '').slice(0, 11), p_9: p.taxOffice, p_12: p.lastName, p_13: p.firstName, p_15: 'Polska', p_16: p.voivodeship, p_17: p.county, p_18: p.commune, p_19: p.street, p_20: p.houseNumber, p_21: p.apartmentNumber, p_22: p.city, p_23: p.postalCode,
    p_116: n(r.income), p_117: n(r.expense), ...(r.profit >= 0 ? { p_118: n(r.profit) } : { p_119: n(-r.profit) }),
  }, [p.jointWithSpouse ? 'p_6b' : 'p_6a'])
}
const make = (b, build, name, done) => {
  if (!ready(person())) { toast(t('pit_data_required_error')); return form() }
  b.disabled = true; toast(t('pit36_calculating'))
  return build(year, person()).then(blob => deliver(blob, name)).then(ok => ok && toast(done)).catch(e => { console.error(e); toast(t('w_doc_failed')) }).finally(() => { b.disabled = false })
}
Object.assign(act, {
  pitYear: b => { year = Math.min(Math.max(year + Number(b.dataset.by), 2019), thisYear()); refresh() },
  pitData: () => form(),
  pitHelper: b => make(b, helper, `${isoDay(Date.now())}_PIT36_${year}_REPORT.pdf`, t('pit36_generated')),
  pitOfficial: b => make(b, official, `${isoDay(Date.now())}_PIT36_OFFICIAL_${year}_REPORT.pdf`, t('pit36_official_generated')),
})
