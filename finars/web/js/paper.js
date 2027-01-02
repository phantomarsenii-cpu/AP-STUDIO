// Документы A4 (ewidencja, PIT, инвентаризация): строки таблиц кладутся в список, потом страницы рисуются по одной —
// на iPhone память холстов маленькая. Размеры и цвета — как в EwidencjaPdfGenerator.kt и Pit36PdfGenerator.kt.
import { makePdf } from './bill.js'

const W = 595, H = 842, SCALE = 3
export const INK = { navy: '#12162E', soft: '#1F2547', accent: '#2F6FED', line: '#D8DCE6', zebra: '#F5F7FB', muted: '#6B7280', head: '#EEF2FB', total: '#EAF1FE', warn: '#D32F2F', note: '#F7F9FD', hint: '#33384A', up: '#1B7F3C', down: '#CC3232' }
/** Стиль текста: размер, цвет, жирность. */
export const ink = (size, color = INK.navy, bold = false) => ({ size, color, font: `${bold ? 700 : 400} ${size}px Arial, Helvetica, Roboto, sans-serif` })

export function paper(margin = 40) {
  const ruler = document.createElement('canvas').getContext('2d'), pages = [[]], width = W - 2 * margin
  let y = margin
  const put = op => pages.at(-1).push(op)
  const measure = (s, st) => { ruler.font = st.font; return ruler.measureText(s).width }
  const draw = (s, x, base, st, right = false) => put(g => { g.font = st.font; g.fillStyle = st.color; g.textAlign = right ? 'right' : 'left'; g.fillText(s, x, base) })
  const fill = (x, top, w, h, color, radius = 0) => put(g => { g.fillStyle = color; if (radius) { g.beginPath(); g.roundRect ? g.roundRect(x, top, w, h, radius) : g.rect(x, top, w, h); g.fill() } else g.fillRect(x, top, w, h) })
  const need = h => { if (y + h > H - margin) { pages.push([]); y = margin; return true } return false }
  /** По словам; слово длиннее строки режется. */
  const wrap = (text, st, max) => {
    const out = []; let cur = ''
    for (let w of String(text ?? '').split(/\s+/)) {
      if (cur && measure(cur + ' ' + w, st) <= max) { cur += ' ' + w; continue }
      if (cur) out.push(cur)
      while (w.length > 1 && measure(w, st) > max) { let n = w.length - 1; while (n > 1 && measure(w.slice(0, n), st) > max) n--; out.push(w.slice(0, n)); w = w.slice(n) }
      cur = w
    }
    if (cur || !out.length) out.push(cur)
    return out
  }
  const doc = {
    width, margin, wrap, measure, need, draw, fill,
    get y() { return y }, set y(v) { y = v },
    gap(h) { y += h },
    /** Строка текста, при нужде в несколько строк. */
    line(text, st, step = st.size * 1.35) { const all = wrap(text, st, width); need(Math.min(all.length, 4) * step); for (const l of all) { need(step); draw(l, margin, y + st.size, st); y += step } },
    /** Строка таблицы: [{ text, w, st, right }], ширины в пунктах. Целиком переходит на новую страницу. */
    row(cols, { bg, pad = 5, step = 11, onBreak } = {}) {
      const cells = cols.map(c => wrap(c.text, c.st, c.w - 2 * pad)), h = Math.max(...cells.map(c => c.length)) * step + 2 * pad
      if (need(h)) onBreak?.()
      const top = y, bottom = y + h
      if (bg) fill(margin, top, width, h, bg)
      let x = margin
      cols.forEach((c, i) => { cells[i].forEach((l, n) => draw(l, c.right ? x + c.w - pad : x + pad, top + pad + step - 3 + n * step, c.st, c.right)); x += c.w })
      put(g => {
        g.strokeStyle = INK.line; g.lineWidth = 0.8; g.strokeRect(margin, top, width, h)
        let v = margin; g.beginPath(); for (const c of cols.slice(0, -1)) { v += c.w; g.moveTo(v, top); g.lineTo(v, bottom) } g.stroke()
      })
      y = bottom
    },
    section(title, ref) {
      need(42); y += 6
      fill(margin, y, width, 18, INK.soft); draw(title, margin + 8, y + 12.5, ink(10.5, '#fff', true))
      if (ref) draw(ref, margin + width - 8, y + 12.5, ink(8.5, '#C7D2FE', true), true)
      y += 18
    },
    note(text) {
      const st = ink(9, INK.hint), lines = wrap(text, st, width - 26), h = lines.length * 11.5 + 12
      need(h + 6); y += 4
      fill(margin, y, width, h, INK.note); fill(margin, y, 3, h, INK.accent)
      lines.forEach((l, i) => draw(l, margin + 14, y + 14.5 + i * 11.5, st)); y += h
    },
    badge(text) { const st = ink(9, '#fff', true), w = measure(text, st) + 16; fill(margin + width - w, y, w, 16, INK.accent, 3); draw(text, margin + width - w + 8, y + 11.5, st) },
    async pdf(title) {
      const out = []
      for (const [i, ops] of pages.entries()) {
        const c = document.createElement('canvas'); c.width = W * SCALE; c.height = H * SCALE
        const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.scale(SCALE, SCALE)
        for (const op of ops) op(g)
        if (pages.length > 1) { g.font = ink(8).font; g.fillStyle = INK.muted; g.textAlign = 'right'; g.fillText(`${i + 1} / ${pages.length}`, W - margin, H - margin / 2) }
        const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.92))
        out.push({ jpeg: new Uint8Array(await blob.arrayBuffer()), width: c.width, height: c.height }); c.width = c.height = 0
      }
      return new Blob([makePdf(out, title)], { type: 'application/pdf' })
    },
  }
  return doc
}
