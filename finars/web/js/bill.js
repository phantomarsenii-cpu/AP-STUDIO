// Rachunek: тот же шаблон, что в Android (img/bill.html = assets/invoice_template.html), те же правила страниц
// (InvoiceHtmlPdfGenerator.kt). Страница рисуется на холст и кладётся в PDF картинкой, как на телефоне.
// Документ всегда по-польски.
const svg = s => `<svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">${s}</svg>`
const ICON = {
  user: svg('<circle cx="12" cy="8" r="4" fill="#FFFFFF"/><path d="M4 20c0-4.4 3.6-8 8-8s8 3.6 8 8" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round"/>'),
  check: svg('<path d="M5 13l4 4L19 7" stroke="#FFFFFF" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>'),
  clock: svg('<circle cx="12" cy="12" r="8.5" stroke="#FFFFFF" stroke-width="2"/><path d="M12 7v5l3.5 2" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round"/>'),
  calendar: svg('<rect x="3" y="5" width="18" height="16" rx="2" stroke="#FFFFFF" stroke-width="1.8"/><path d="M3 9h18M8 3v4M16 3v4" stroke="#FFFFFF" stroke-width="1.8" stroke-linecap="round"/>'),
  percent: svg('<circle cx="7" cy="7" r="3" stroke="#FFFFFF" stroke-width="1.8"/><circle cx="17" cy="17" r="3" stroke="#FFFFFF" stroke-width="1.8"/><path d="M5 19L19 5" stroke="#FFFFFF" stroke-width="1.8" stroke-linecap="round"/>'),
}
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
const p2 = n => String(n).padStart(2, '0')
const date = ms => { const d = new Date(ms); return `${p2(d.getDate())}.${p2(d.getMonth() + 1)}.${d.getFullYear()}` }
const zl = v => { const a = Math.abs(Math.round(v * 100) / 100).toFixed(2).split('.'); return (v < 0 ? '-' : '') + a[0].replace(/\B(?=(\d{3})+$)/g, ' ') + ',' + a[1] + ' zł' }
export const billNumber = b => { const d = new Date(b.issueDateMillis); return `${b.invoiceNumber}/${p2(d.getMonth() + 1)}/${d.getFullYear()}` }
export const billFileName = b => { const d = new Date(b.issueDateMillis); return `Rachunek_${b.invoiceNumber}_${d.getFullYear()}_${p2(d.getMonth() + 1)}_${p2(d.getDate())}.pdf` }
export const fixFileName = c => { const d = new Date(c.issueDateMillis); return `KorektaRachunku_${c.correctionNumber}_${d.getFullYear()}_${p2(d.getMonth() + 1)}_${p2(d.getDate())}.pdf` }
const PAID = { CASH: 'payment_paid_cash', TRANSFER: 'payment_paid_transfer', BLIK: 'payment_paid_blik' }
const METHOD = { CASH: 'payment_method_cash', TRANSFER: 'payment_method_transfer', BLIK: 'payment_method_blik' }
const ROWS_COMPACT = 5

/** @param t польские тексты, img — адреса картинок, correction — запись корректы и changed: Map(номер позиции → новая сумма) */
export function billHtml(template, { bill, items, seller, t, img, correction: fix }) {
  const old = (bill.pdfFileName || '').startsWith('Faktura_') // выдан под старым названием — название не меняем
  const rows = items.length ? items : [{ name: bill.serviceName, quantity: 1, unitPrice: bill.amount }]
  const total = rows.reduce((s, r) => s + r.quantity * r.unitPrice, 0)
  const title = fix ? `${t(old ? 'correction_pdf_title' : 'bill_correction_title')} ${billNumber({ invoiceNumber: fix.correctionNumber, issueDateMillis: fix.issueDateMillis })}` : `${t(old ? 'invoice_pdf_faktura' : 'invoice_pdf_rachunek')} ${billNumber(bill)}`
  const of = `${t(old ? 'correction_pdf_to_invoice' : 'bill_correction_to')} ${billNumber(bill)}`
  const line = s => (s ? `<div class="party-line">${esc(s)}</div>` : '')
  const address = (street, code, city) => [street, [code, city].filter(Boolean).join(' ')].filter(Boolean).join(', ')
  const info = (icon, s) => `<div class="info-line"><span class="info-icon">${icon ?? ''}</span><span class="info-text">${esc(s)}</span></div>`
  const paid = bill.status === 'PAID'
  const tableOf = rows => `<table class="items"><thead><tr>
    <th class="col-lp">${esc(t('invoice_pdf_table_lp'))}</th><th class="col-name">${esc(t('invoice_pdf_table_name'))}</th>
    <th class="col-unit">${esc(t('invoice_pdf_table_unit'))}</th><th class="col-qty num">${esc(t('invoice_pdf_table_qty'))}</th>
    <th class="col-price num">${esc(t('invoice_pdf_table_price'))}</th><th class="col-total num">${esc(t('bill_table_value'))}</th></tr></thead><tbody>
    ${rows.map((r, i) => `<tr><td>${i + 1}</td><td>${esc(r.name)}</td><td>${esc(t('invoice_pdf_unit_piece'))}</td><td class="num">${esc(r.quantity)}</td><td class="num">${zl(r.unitPrice)}</td><td class="num">${zl(r.quantity * r.unitPrice)}</td></tr>`).join('')}
    </tbody></table>`
  const table = `<div class="table-with-total">${tableOf(rows)}<div class="sum-row"><div class="sum-label-wrap">${esc(t('invoice_pdf_sum_label'))} DO ZAPŁATY</div><div class="sum-amount">${zl(total)}</div></div></div>`
  const same = fix && !items.length ? [{ name: of, quantity: 1, unitPrice: fix.originalAmount }] : rows, scale = fix && fix.originalAmount ? fix.correctedAmount / fix.originalAmount : 1
  const after = fix && same.map((r, i) => ({ ...r, unitPrice: fix.changed.size ? (fix.changed.has(i) ? fix.changed.get(i) / (r.quantity || 1) : r.unitPrice) : r.unitPrice * scale }))
  const framed = (k, rows) => `<div class="table-title">${esc(t(k))}</div><div class="table-frame">${tableOf(rows)}</div>`
  const chip = (k, v, c = '', sign = '') => `<div class="delta-chip ${c}">${esc(t(k))}<b>${sign}${zl(v)}</b></div>`
  const fill = {
    DOC_TITLE: esc(title), SUBTITLE_LINE_HTML: fix ? `<div class="doc-subtitle">${esc(of)}</div>` : '', BRAND_NAME_HTML: '', CORRECTION_BLOCK_HTML: fix ? `<div class="reason-block"><div class="reason-title">${esc(t('correction_pdf_reason_label'))}</div><div class="reason-text">${esc(fix.reason)}</div></div><div class="delta-block">${chip('correction_pdf_before_label', fix.originalAmount)}${chip('correction_pdf_after_label', fix.correctedAmount)}${chip('correction_pdf_delta_label', fix.deltaAmount, fix.deltaAmount >= 0 ? 'positive' : 'negative', fix.deltaAmount >= 0 ? '+' : '')}</div>` : '', PAGE_FILLER_BG_STYLE: '',
    DOC_DATES_HTML: fix ? `<b>${t('invoice_pdf_issue_date')}:</b> ${date(fix.issueDateMillis)}` : `<div>${t('invoice_pdf_issue_date')}: ${date(bill.issueDateMillis)}</div><div>${t('invoice_pdf_sale_date')}: ${date(bill.serviceDateMillis)}</div>`,
    LOGO_IMG_TAG: `<img class="logo" src="${esc(img.logo)}">`, QR_IMG_TAG: `<img class="qr" src="${esc(img.qr)}">`,
    WAVE_TOP_IMG: `<img class="waves-top" src="${esc(img.top)}">`, WAVE_BOTTOM_LEFT_IMG: `<img class="waves-bottom-left" src="${esc(img.left)}">`, WAVE_BOTTOM_RIGHT_IMG: `<img class="waves-bottom-right" src="${esc(img.right)}">`,
    USER_ICON_SVG: ICON.user, ITEMS_TABLES_HTML: fix ? framed('correction_pdf_before_table_title', same) + framed('correction_pdf_after_table_title', after) : table, PAGE_COMPACT_CLASS: rows.length <= ROWS_COMPACT ? 'compact' : '',
    SELLER_BODY_HTML: (seller.name ? `<div class="party-name">${esc(seller.name)}</div>` : '') + line(address(seller.street, seller.postalCode, seller.city)) +
      line(seller.nip && `${t('invoice_pdf_nip')}: ${seller.nip}`) + line(seller.bankAccount && `${t('invoice_pdf_bank_account')}: ${seller.bankAccount}`) +
      `<div class="party-note">${esc(t('invoice_pdf_seller_nierejestrowana_note'))}</div>`,
    BUYER_BODY_HTML: `<div class="party-name">${esc(bill.buyerName)}</div>` + line(address(bill.buyerStreet, bill.buyerPostalCode, bill.buyerCity)) +
      line(bill.buyerNip && `${t('invoice_pdf_nip')}: ${bill.buyerNip}`) + `<div class="party-note">${esc(t('invoice_pdf_buyer_private'))}</div>`,
    PAYMENT_INFO_LINES_HTML: fix ? '' : (bill.isReceipt ? `<div style="color:#1230A8;font-weight:700;font-size:8.5pt;margin-bottom:3mm;">&#9679; ${esc(t(old ? 'invoice_pdf_receipt_label' : 'bill_pdf_receipt_label'))}</div>` : '') +
      (paid ? info(ICON.calendar, `${t('invoice_pdf_payment_date')}: ${date(bill.paymentDateMillis)}`) + info(null, t(PAID[bill.paymentMethod] ?? PAID.CASH))
        : info(ICON.calendar, `${t('invoice_due_date_label')}: ${date(bill.dueDateMillis ?? bill.paymentDateMillis)}`) + info(null, `${t('payment_method_label')}: ${t(METHOD[bill.paymentMethod] ?? METHOD.CASH)}`)),
    LEGAL_VAT_BLOCK_HTML: `<div class="info-line"><span class="info-icon">${ICON.percent}</span><span class="info-text"><div class="legal-title">${esc(t('invoice_pdf_legal_basis_title'))}</div><div class="legal-text">${esc(t('invoice_pdf_legal_basis_text'))}</div></span></div>`,
    STATUS_BOX_HTML: fix ? '' : `<div class="status-box ${paid ? 'status-paid' : 'status-pending'}"><span class="status-icon">${paid ? ICON.check : ICON.clock}</span><div><div class="status-label">STATUS</div><div class="status-text">${esc(t(paid ? 'invoice_pdf_paid_stamp' : 'invoice_pdf_pending_stamp'))}</div></div></div>`,
    SIGN_ISSUED_LABEL: esc(t('invoice_pdf_signature_issued_by')), SIGN_ISSUED_CAPTION: esc(t('invoice_pdf_signature_issued_by_caption')),
    SIGN_RECEIVED_LABEL: esc(t('invoice_pdf_signature_received_by')), SIGN_RECEIVED_CAPTION: esc(t('invoice_pdf_signature_received_by_caption')),
  }
  // Одним проходом: текст пользователя вида «{{…}}» не должен стать подстановкой.
  return template.replace(/\{\{([A-Z_]+)\}\}/g, (m, k) => fill[k] ?? '')
}

const W = 794, H = W * 297 / 210, TOP = 14 * W / 210, BOTTOM_GAP = 42

/** Рисует документ: [{ jpeg, width, height }] по страницам. */
export async function renderPages(html, scale = 2.6) {
  const css = html.match(/<style>([\s\S]*?)<\/style>/)[1].replace(/@page\s*\{[^}]*\}/, '').replace(/:root\s*\{/, '.sheet{').replace(/html,body\s*\{/, '.sheet{')
  const body = html.match(/<body>([\s\S]*?)<\/body>/)[1]
  const host = document.createElement('div')
  host.setAttribute('aria-hidden', 'true')
  host.style.cssText = `position:absolute;left:-10000px;top:0;width:${W}px;pointer-events:none`
  const root = host.attachShadow({ mode: 'open' })
  root.innerHTML = `<style>${css}.sheet{width:${W}px;text-align:left;line-height:normal;letter-spacing:0;-webkit-text-size-adjust:none;text-size-adjust:none}.page{width:${W}px!important;min-height:${H}px!important}</style><div class="sheet">${body}</div>`
  document.body.append(host)
  try {
    await Promise.all([...root.querySelectorAll('img')].map(i => i.decode()))
    const icons = new Map()
    await Promise.all([...root.querySelectorAll('svg')].map(async s => {
      const src = s.outerHTML
      if (!icons.has(src)) { const i = new Image(); icons.set(src, i); i.src = 'data:image/svg+xml,' + encodeURIComponent(src.replace('<svg ', '<svg width="96" height="96" ')) }
      await icons.get(src).decode()
    }))
    const sheet = root.querySelector('.sheet'), breaks = layout(sheet), height = sheet.getBoundingClientRect().height, out = []
    for (const [i, from] of breaks.entries()) {
      const to = breaks[i + 1] ?? height, c = document.createElement('canvas')
      c.width = Math.round(W * scale); c.height = Math.round(H * scale)
      const g = c.getContext('2d')
      g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.scale(scale, scale)
      const shift = i ? TOP : 0
      g.beginPath(); g.rect(0, shift, W, to - from); g.clip(); g.translate(0, shift - from)
      const o = sheet.getBoundingClientRect()
      paint(g, sheet, { x: o.left, y: o.top, from, to, icons })
      const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.92))
      out.push({ jpeg: new Uint8Array(await blob.arrayBuffer()), width: c.width, height: c.height })
      c.width = c.height = 0 // iPhone: память холста освобождается сразу
    }
    return out
  } finally { host.remove() }
}

/** Границы страниц: ни строка таблицы, ни карточка, ни подвал не режутся; шапка таблицы повторяется; QR внизу листа. */
function layout(sheet) {
  const top0 = () => sheet.getBoundingClientRect().top
  const r = el => { const b = el.getBoundingClientRect(), t = top0(); return [b.top - t, b.bottom - t] }
  const $ = s => sheet.querySelector(s)
  const rows = () => [...sheet.querySelectorAll('table.items tbody tr:not(.clone)')]
  const ranges = () => {
    const out = [...sheet.querySelectorAll('.party-box,.sum-row,.reason-block,.delta-block')].map(r)
    out.push([r($('.footer-info'))[0] - 2, r($('.footer-bottom'))[1]])
    rows().forEach((tr, i) => { const prev = tr.previousElementSibling; out.push([i === 0 ? r($('table.items'))[0] : prev?.classList.contains('clone') ? r(prev)[0] : r(tr)[0], r(tr)[1]]) })
    return out
  }
  const cut = () => {
    const total = sheet.getBoundingClientRect().height, rs = ranges(), out = [0]
    for (let top = 0; out.length < 200;) {
      const natural = top + (out.length === 1 ? H : H - TOP)
      if (natural >= total - 0.5) break
      let end = natural
      for (let again = true; again;) { again = false; for (const [a, b] of rs) if (a > top + 1 && a < end - 0.01 && b > end + 0.01) { end = a; again = true } }
      out.push(top = end)
    }
    return out
  }
  for (let n = 0; n < 60; n++) {
    const b = cut()
    const tr = rows().slice(1).find(x => !x.previousElementSibling?.classList.contains('clone') && b.slice(1).some(y => Math.abs(y - r(x)[0]) < 1))
    if (!tr) break
    const head = $('table.items thead tr').cloneNode(true); head.classList.add('clone'); tr.before(head)
  }
  const b = cut(), [ft, fb] = r($('.footer-bottom'))
  const page = b.findLastIndex ? b.findLastIndex(y => y <= ft + 0.5) : b.reduce((m, y, i) => (y <= ft + 0.5 ? i : m), 0)
  const gap = b[page] + (page ? H - TOP : H) - BOTTOM_GAP - fb
  if (gap > 2) { const f = $('.page-filler'); f.style.display = 'block'; f.style.height = gap + 'px' }
  return cut()
}

// ------------------------------------------------------------------ рисование DOM на холст (только то, что есть в шаблоне)
const num = s => parseFloat(s) || 0
function rounded(g, x, y, w, h, r) {
  const k = Math.min(r, w / 2, h / 2)
  g.beginPath(); g.moveTo(x + k, y); g.arcTo(x + w, y, x + w, y + h, k); g.arcTo(x + w, y + h, x, y + h, k); g.arcTo(x, y + h, x, y, k); g.arcTo(x, y, x + w, y, k); g.closePath()
}
function paint(g, el, o) {
  const s = getComputedStyle(el)
  if (s.display === 'none' || s.visibility === 'hidden') return
  const b = el.getBoundingClientRect(), x = b.left - o.x, y = b.top - o.y, w = b.width, h = b.height
  const wave = el.tagName === 'IMG' && el.className.startsWith('waves')
  if (h && (y > o.to || y + h < o.from) && !wave) return
  const radius = s.borderTopLeftRadius.endsWith('%') ? Math.min(w, h) / 2 : num(s.borderTopLeftRadius)
  if (!/^rgba\(.*, 0\)$|transparent/.test(s.backgroundColor)) { rounded(g, x, y, w, h, radius); g.fillStyle = s.backgroundColor; g.fill() }
  if (el.tagName === 'IMG') return wave ? paintWave(g, el, x, y, w, h) : paintImage(g, el, s, x, y, w, h)
  if (el.tagName === 'svg') return g.drawImage(o.icons.get(el.outerHTML), x, y, w, h)
  const clip = radius > 0 && s.overflow === 'hidden'
  if (clip) { g.save(); rounded(g, x, y, w, h, radius); g.clip() }
  for (const n of el.childNodes) n.nodeType === 1 ? paint(g, n, o) : n.nodeType === 3 && n.data.trim() && paintText(g, n, s, o)
  if (clip) g.restore()
  const bw = ['Top', 'Right', 'Bottom', 'Left'].map(k => (s['border' + k + 'Style'] === 'none' ? 0 : num(s['border' + k + 'Width'])))
  if (bw.every(v => v > 0)) { const v = bw[0]; rounded(g, x + v / 2, y + v / 2, w - v, h - v, radius - v / 2); g.lineWidth = v; g.strokeStyle = s.borderTopColor; g.stroke(); return }
  const side = (i, name, x1, y1, x2, y2) => { if (bw[i]) { g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.lineWidth = bw[i]; g.strokeStyle = s['border' + name + 'Color']; g.stroke() } }
  const cell = /^T[DH]$/.test(el.tagName) ? 0 : 0.5 // в таблице со слитыми рамками линия лежит на границе ячеек
  side(0, 'Top', x, y + bw[0] * cell, x + w, y + bw[0] * cell); side(2, 'Bottom', x, y + h - bw[2] * cell, x + w, y + h - bw[2] * cell)
  side(1, 'Right', x + w - bw[1] * cell, y, x + w - bw[1] * cell, y + h); side(3, 'Left', x + bw[3] * cell, y, x + bw[3] * cell, y + h)
}
function paintImage(g, el, s, x, y, w, h) {
  const p = num(s.paddingTop); x += p; y += p; w -= 2 * p; h -= 2 * p
  const k = Math.min(w / el.naturalWidth, h / el.naturalHeight), iw = el.naturalWidth * k, ih = el.naturalHeight * k
  g.imageSmoothingQuality = 'high'; g.drawImage(el, x + (w - iw) / 2, y + (h - ih) / 2, iw, ih)
}
function paintWave(g, el, x, y, w, h) {
  const q = 2.6, c = document.createElement('canvas'); c.width = Math.round(w * q); c.height = Math.round(h * q)
  const t = c.getContext('2d'), k = Math.max(c.width / el.naturalWidth, c.height / el.naturalHeight)
  t.imageSmoothingQuality = 'high'
  t.drawImage(el, (c.width - el.naturalWidth * k) / 2, (c.height - el.naturalHeight * k) / 2, el.naturalWidth * k, el.naturalHeight * k)
  let m
  if (el.className === 'waves-top') { m = t.createLinearGradient(0, 0, c.width, 0); m.addColorStop(0, 'transparent'); m.addColorStop(0.32, '#000') }
  else {
    const sx = el.className === 'waves-bottom-left' ? 1 : -1, l = Math.hypot(c.width, c.height), half = c.width * c.height / l, dx = sx * c.height / l * half, dy = -c.width / l * half
    m = t.createLinearGradient(c.width / 2 - dx, c.height / 2 - dy, c.width / 2 + dx, c.height / 2 + dy); m.addColorStop(0.55, '#000'); m.addColorStop(1, 'transparent')
  }
  t.globalCompositeOperation = 'destination-in'; t.fillStyle = m; t.fillRect(0, 0, c.width, c.height)
  g.drawImage(c, x, y, w, h); c.width = c.height = 0
}
function paintText(g, node, s, o) {
  g.font = `${s.fontStyle} ${s.fontWeight} ${s.fontSize} ${s.fontFamily}`; g.fillStyle = s.color; g.textBaseline = 'alphabetic'; g.textAlign = 'left'
  const m = g.measureText('Ag'), up = m.fontBoundingBoxAscent ?? num(s.fontSize) * 0.93, down = m.fontBoundingBoxDescent ?? num(s.fontSize) * 0.22
  const range = document.createRange(), spaced = num(s.letterSpacing) > 0
  const put = (from, to) => {
    range.setStart(node, from); range.setEnd(node, to)
    const rects = range.getClientRects()
    if (!rects.length) return
    if (rects.length > 1 && to - from > 1) { const half = (from + to) >> 1; put(from, half); put(half, to); return } // длинное слово перенеслось
    const r = rects[0]
    g.fillText(node.data.slice(from, to), r.left - o.x, r.top - o.y + (r.height - up - down) / 2 + up)
  }
  for (const w of node.data.matchAll(/\S+/gu)) {
    if (!spaced) put(w.index, w.index + w[0].length)
    else for (let i = w.index; i < w.index + w[0].length; i++) put(i, i + 1)
  }
}

/** Страницы-картинки → PDF A4. */
export function makePdf(pages, title) {
  const enc = new TextEncoder(), parts = [], at = []
  let size = 0
  const add = x => { const b = typeof x === 'string' ? enc.encode(x) : x; parts.push(b); size += b.length }
  const obj = (n, head, stream) => { at[n] = size; add(`${n} 0 obj\n${head}\n`); if (stream) { add('stream\n'); add(stream); add('\nendstream\n') } add('endobj\n') }
  const hex = 'FEFF' + [...Array(title.length)].map((_, i) => title.charCodeAt(i).toString(16).padStart(4, '0')).join('').toUpperCase()
  add('%PDF-1.4\n'); add(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]))
  obj(1, '<</Type/Catalog/Pages 2 0 R>>')
  obj(2, `<</Type/Pages/Count ${pages.length}/Kids[${pages.map((_, i) => `${4 + i * 3} 0 R`).join(' ')}]>>`)
  obj(3, `<</Title<${hex}>/Creator(FinArs)>>`)
  pages.forEach((p, i) => {
    const n = 4 + i * 3, draw = enc.encode('q 595.28 0 0 841.89 0 0 cm /I Do Q')
    obj(n, `<</Type/Page/Parent 2 0 R/MediaBox[0 0 595.28 841.89]/Resources<</XObject<</I ${n + 1} 0 R>>>>/Contents ${n + 2} 0 R>>`)
    obj(n + 1, `<</Type/XObject/Subtype/Image/Width ${p.width}/Height ${p.height}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${p.jpeg.length}>>`, p.jpeg)
    obj(n + 2, `<</Length ${draw.length}>>`, draw)
  })
  const start = size, n = 4 + pages.length * 3
  add(`xref\n0 ${n}\n0000000000 65535 f \n${at.slice(1).map(a => String(a).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<</Size ${n}/Root 1 0 R/Info 3 0 R>>\nstartxref\n${start}\n%%EOF\n`)
  const out = new Uint8Array(size); let p = 0
  for (const b of parts) { out.set(b, p); p += b.length }
  return out
}
