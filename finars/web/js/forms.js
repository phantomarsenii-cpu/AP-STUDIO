// «Какая форма выгоднее»: порт FormCalculator.kt, ставки и правила те же.
const PARAMS = {
  2026: { social: 1103.27 + 452.16 + 94.39, sick: 138.47, fp: 138.47, pref: 281.44 + 115.34 + 24.08, prefSick: 35.32, healthMin: 432.54 * 12, flat: [498.35, 830.58, 1495.04], healthCut: 14100, partner: 830.58, limit: 10813.5, estimate: false },
  2027: { social: 1904.66 - 147.49, sick: 2052.15 - 1904.66, fp: 147.49, pref: 433.47, prefSick: 469.85 - 433.47, healthMin: 432.54 + 445.5 * 11, flat: [498.35, 830.58, 1495.04], healthCut: 15100, partner: 830.58, limit: 11137.5, estimate: true },
}
export const YEARS = Object.keys(PARAMS).map(Number), RATES = [3, 5.5, 8.5, 12, 14, 15, 17]
export const paramsFor = y => PARAMS[Math.min(Math.max(y, YEARS[0]), YEARS.at(-1))]
const r2 = v => Math.round(v * 100) / 100, pos = v => Math.max(v, 0)
const scale = v => (v <= 30000 ? 0 : v <= 120000 ? (v - 30000) * 0.12 : 10800 + (v - 120000) * 0.32)

/** @param i { year, revenue, costs, other, zus: first|pref|full, sickness, rate } → пять форм с суммами за год */
export function compareForms(i) {
  const p = paramsFor(i.year), revenue = pos(i.revenue), costs = pos(Math.min(i.costs, revenue * 10)), other = pos(i.other), profit = revenue - costs
  const pref = p.pref + (i.sickness ? p.prefSick : 0), full = p.social + (i.sickness ? p.sick : 0), social = { first: pref * 6, pref: pref * 12, full: full * 12 }[i.zus], fp = i.zus === 'full' ? p.fp * 12 : 0, base = profit - social - fp
  const own = v => scale(other + pos(v)) - scale(other)
  const out = (form, tax, soc, health, extra, net, available = true) => ({ form, available, tax: r2(tax), social: r2(soc), health: r2(health), extra: r2(extra), net: r2(net) }), jdg = (form, tax, health) => out(form, tax, social + fp, health, 0, base - health - tax)
  const list = [out('dn', own(profit), 0, 0, 0, profit - own(profit), revenue <= p.limit * 4 + 0.001)]
  list.push(jdg('skala', own(base), Math.max(p.healthMin, 0.09 * pos(base))))
  const h19 = Math.max(p.healthMin, 0.049 * pos(base)); list.push(jdg('liniowy', pos(base - Math.min(h19, p.healthCut)) * 0.19, h19))
  const hr = p.flat[revenue <= 60000 ? 0 : revenue <= 300000 ? 1 : 2] * 12; list.push(jdg('ryczalt', pos(revenue - social - 0.5 * hr) * i.rate / 100, hr))
  const office = 6000, zus = full * 12 + p.fp * 12, hp = p.partner * 12, gain = pos(profit - office), cit = gain * 0.09, div = (gain - cit) * 0.19
  list.push(out('spolka', cit + div, zus, hp, Math.min(office, pos(profit)), gain - cit - div - zus - hp))
  return list
}
