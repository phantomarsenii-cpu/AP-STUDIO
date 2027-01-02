// Разбор надиктованной фразы: сумма, приход или расход, день, клиент, количество. То же, что VoiceEntryParser.kt (PL/EN/RU/UK).
const EXPENSE = 'kupi|wyda|zapłaci|zaplaci|koszt|wydatek|opłat|oplat|zakup|rachunek za|bought|spent|paid for|expense|purchase|cost|купил|потратил|заплатил|расход|покупк|оплатил|купив|витратив|витратила|заплатив|витрат|оплатив'.split('|')
const INCOME = 'sprzeda|zarobi|dostał|dostal|przychód|przychod|wpłat|wplat|usług|uslug|za zlecenie|sold|earned|received|income|got paid|продал|заработал|получил|доход|оплата от|продав|заробив|заробила|отримав|отримала|дохід'.split('|')
const VERBS = 'sprzeda|kupi|wyda|zapłaci|zaplaci|zarobi|dostał|dostal|opłaci|oplaci|sold|bought|spent|paid|earned|received|got|продал|купил|потратил|заплатил|заработал|получил|оплатил|продав|купив|витратив|заплатив|заробив|отримав|оплатив'.split('|')
const B0 = '(?<![\\p{L}\\p{N}_])', B1 = '(?![\\p{L}\\p{N}_])'
const TODAY = new RegExp(`${B0}(dziś|dzisiaj|today|сегодня|сьогодні)${B1}`, 'giu')
const YESTERDAY = ['przedwczoraj', 'day before yesterday', 'позавчера', 'позавчора', 'wczoraj', 'yesterday', 'вчера', 'вчора']
const CURRENCY = new RegExp(`${B0}(złotych|złote|złoty|zlotych|zlote|zloty|zł|zl|pln|zlotys?|polish zloty|злотых|злотый|злотые|злотих|злотий|злоті|grosz[ya]?|groszy|gr|копеек|грошей|грошів)${B1}\\.?`, 'giu')
const AMOUNT = /(?<![\d,.])(\d{1,3}(?:[ \u00a0]\d{3})+|\d+)(?:[.,](\d{1,2}))?(?!\d)/gu
const GROSZE = new RegExp(`(\\d{1,2})\\s*(?:gr|grosz[ya]?|groszy|копеек|копейки|грошей|грошів)${B1}`, 'iu')
const CLIENT = new RegExp(`${B0}(?:dla|od|u|for|from|to|для|от|від|у)\\s+(?:(?:[Pp]ani|[Pp]ana|[Pp]aństwa|[Pp]anu|[Mm]rs?\\.?|[Mm]s\\.?)\\s+)?(\\p{Lu}[\\p{L}\\-]+(?:\\s+\\p{Lu}[\\p{L}\\-]+)?)`, 'u')
const PRICE_WORD = new RegExp(`${B0}(za|for|за|na kwotę|na kwote|на сумму|на суму)\\s*$`, 'iu'), MONEY_AFTER = /^\s*(złotych|złote|złoty|zlotych|zlote|zloty|zł|zl|pln|злот)/iu
const WORDS = new Map(['jeden jedną jedna jedno one один одну одна одно', 'dwa dwie dwóch two два две дві', 'trzy trzech three три', 'cztery czterech four четыре чотири', "pięć piec five пять п'ять п’ять", 'sześć szesc six шесть шість', 'siedem seven семь сім', 'osiem eight восемь вісім', "dziewięć dziewiec nine девять дев'ять дев’ять", 'dziesięć dziesiec ten десять'].flatMap((w, i) => w.split(' ').map(x => [x, i + 1])))
const PIECES = new RegExp(`${B0}(szt\\.?|sztuk[iaę]?|pcs|pieces?|штук[иау]?|шт\\.?)${B1}\\.?`, 'giu')
const FILLER = new RegExp(`${B0}(za|na kwotę|na kwote|kwota|kwotę|for|of|за|на сумму|на суму|сумма|сума|i|и|та|oraz|and)${B1}`, 'giu')
const digits = s => s.replace(/[ \u00a0]/g, ''), cut = (s, m) => s.slice(0, m.index) + ' ' + s.slice(m.index + m[0].length)

export function parseVoice(raw) {
  let text = raw.trim(), dayOffset = null, client = null, grosze = 0, amount = null, quantity = null, m
  const lower = text.toLowerCase(), isIncome = EXPENSE.some(w => lower.includes(w)) ? false : INCOME.some(w => lower.includes(w)) ? true : null
  const y = YESTERDAY.find(w => lower.includes(w))
  if (y) { dayOffset = /^(przed|day before|поза)/.test(y) ? -2 : -1; text = text.replace(new RegExp(y, 'giu'), ' ') } else if (text.search(TODAY) >= 0) { dayOffset = 0; text = text.replace(TODAY, ' ') }
  if ((m = CLIENT.exec(text))) { client = m[1].trim(); text = cut(text, m) }
  if ((m = GROSZE.exec(text))) { grosze = Number(m[1]); text = cut(text, m) }
  // Сумма — число у валюты или после «за»; только если ничего не подсказывает — самое длинное.
  const list = [...text.matchAll(AMOUNT)], longest = list.reduce((a, b) => (!a || digits(b[1]).length > digits(a[1]).length ? b : a), null)
  m = list.find(n => MONEY_AFTER.test(text.slice(n.index + n[0].length))) ?? list.find(n => PRICE_WORD.test(text.slice(0, n.index))) ?? longest
  if (m) { const f = m[2] ?? ''; amount = Number(digits(m[1])) + (f.length === 1 ? Number(f) * 10 : f.length === 2 ? Number(f) : grosze) / 100; text = cut(text, m) }
  m = text.matchAll(AMOUNT).next().value // второе число во фразе — количество
  if (m && Number(digits(m[0]).replace(',', '.')) > 0) { quantity = Number(digits(m[0]).replace(',', '.')); text = cut(text, m) }
  if (quantity === null) for (const w of text.matchAll(/[\p{L}'’]+/gu)) if (WORDS.has(w[0].toLowerCase())) { quantity = WORDS.get(w[0].toLowerCase()); text = cut(text, w); break }
  if (quantity !== null) text = text.replace(PIECES, ' ')
  text = text.replace(CURRENCY, ' ').replace(FILLER, ' ')
  text = text.split(/\s+/).filter(w => { const l = w.toLowerCase().replace(/^[,.!?]+|[,.!?]+$/g, ''); return !(l && VERBS.some(v => l.startsWith(v))) }).join(' ').replace(/[\s,.;:!?]+/g, ' ').trim()
  return { amount, isIncome, dayOffset, client, quantity, description: text.charAt(0).toUpperCase() + text.slice(1) }
}
const stems = s => [...s.toLowerCase().matchAll(/[\p{L}\p{N}]+/gu)].map(m => m[0]).filter(w => w.length >= 3)
/** Та же вещь в другой форме: «świece» ~ «świeca», «банки» ~ «банка». */
function sameWord(a, b) {
  const n = Math.min(a.length, b.length); let c = 0
  while (c < n && a[c] === b[c]) c++
  return c === n || (c >= 3 && c >= n - 2 && Math.max(a.length, b.length) - c <= 3)
}
/** Товар, все слова которого прозвучали; при нескольких — с самым точным названием. Неоднозначно → null. */
export function matchProduct(description, items) {
  const said = stems(description), hits = []
  for (const i of said.length ? items : []) { const n = stems(i.name), k = n.filter(w => said.some(s => sameWord(s, w))).length; if (k > 0 && (k === n.length || k === said.length)) hits.push([i, k, n.length]) }
  hits.sort((a, b) => b[1] - a[1] || a[2] - b[2])
  return hits.length && !(hits[1] && hits[1][1] === hits[0][1] && hits[1][2] === hits[0][2]) ? hits[0][0] : null
}
