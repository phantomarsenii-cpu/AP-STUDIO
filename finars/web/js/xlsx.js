// Таблица Excel (.xlsx) без сторонних библиотек: один лист, стили, формулы, объединённые ячейки, закреплённая шапка.
import { writeZip } from './zip.js'

export const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
// Управляющие знаки в XML запрещены: Excel назвал бы файл повреждённым.
const esc = s => String(s).replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\uFFFE\uFFFF]/g, '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
const col = i => String.fromCharCode(65 + i)
/** День в Excel: число дней с 30.12.1899, по местному времени. */
export const excelDate = (ms, time = false) => { const d = new Date(ms); return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), ...(time ? [d.getHours(), d.getMinutes()] : [])) / 86400000 + 25569 }

/**
 * @param s { name, widths: [..], rows: [{ h, cells: [{ v, f, s }] }], merges: ['A1:E1'], freeze: сколько строк закреплено, repeat: номер строки шапки на печати, grid, center }
 * стиль: { size, bold, italic, color, bg, align, border, fmt, wrap, indent } — цвета «RRGGBB»
 */
export function makeXlsx(s) {
  const fonts = [], fills = ['<fill><patternFill patternType="none"/></fill>', '<fill><patternFill patternType="gray125"/></fill>'], borders = ['<border><left/><right/><top/><bottom/><diagonal/></border>'], fmts = [], xfs = [], strings = new Map()
  const index = (list, x) => { const i = list.indexOf(x); return i < 0 ? list.push(x) - 1 : i }
  const style = o => {
    const font = index(fonts, `<font>${o.bold ? '<b/>' : ''}${o.italic ? '<i/>' : ''}<sz val="${o.size ?? 10}"/><color rgb="FF${o.color ?? '12162E'}"/><name val="Calibri"/><family val="2"/></font>`)
    const bg = o.bg ? index(fills, `<fill><patternFill patternType="solid"><fgColor rgb="FF${o.bg}"/><bgColor indexed="64"/></patternFill></fill>`) : 0
    const b = o.border ? index(borders, `<border>${['left', 'right', 'top', 'bottom'].map(k => `<${k} style="thin"><color rgb="FF${o.border}"/></${k}>`).join('')}<diagonal/></border>`) : 0
    const fmt = o.fmt ? 164 + index(fmts, o.fmt) : 0
    return index(xfs, `<xf numFmtId="${fmt}" fontId="${font}" fillId="${bg}" borderId="${b}" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyNumberFormat="1" applyAlignment="1"><alignment horizontal="${o.align ?? 'left'}" vertical="center"${o.wrap ? ' wrapText="1"' : ''}${o.indent ? ' indent="1"' : ''}/></xf>`)
  }
  style({})
  const cell = (c, at) => {
    if (!c) return ''
    const st = style(c.s ?? {})
    if (c.f) return `<c r="${at}" s="${st}"><f>${esc(c.f)}</f><v>${c.v}</v></c>`
    if (c.v === undefined || c.v === '') return `<c r="${at}" s="${st}"/>`
    if (typeof c.v === 'number') return `<c r="${at}" s="${st}"><v>${c.v}</v></c>`
    if (!strings.has(c.v)) strings.set(c.v, strings.size)
    return `<c r="${at}" s="${st}" t="s"><v>${strings.get(c.v)}</v></c>`
  }
  const rows = s.rows.map((r, i) => `<row r="${i + 1}"${r.h ? ` ht="${r.h}" customHeight="1"` : ''}>${(r.cells ?? []).map((c, j) => cell(c, col(j) + (i + 1))).join('')}</row>`).join('')
  const X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n', M = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main', R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', P = 'http://schemas.openxmlformats.org/package/2006'
  const sheet = `${X}<worksheet xmlns="${M}"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView workbookViewId="0"${s.grid === false ? ' showGridLines="0"' : ''}>${s.freeze ? `<pane ySplit="${s.freeze}" topLeftCell="A${s.freeze + 1}" activePane="bottomLeft" state="frozen"/>` : ''}</sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/><cols>${s.widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>${rows}</sheetData>${s.merges?.length ? `<mergeCells count="${s.merges.length}">${s.merges.map(m => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>` : ''}${s.center ? '<printOptions horizontalCentered="1"/>' : ''}<pageMargins left="0.5" right="0.5" top="0.6" bottom="0.6" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="portrait" fitToWidth="1" fitToHeight="0"/></worksheet>`
  const styles = `${X}<styleSheet xmlns="${M}"><numFmts count="${fmts.length}">${fmts.map((f, i) => `<numFmt numFmtId="${164 + i}" formatCode="${esc(f)}"/>`).join('')}</numFmts><fonts count="${fonts.length}">${fonts.join('')}</fonts><fills count="${fills.length}">${fills.join('')}</fills><borders count="${borders.length}">${borders.join('')}</borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${xfs.length}">${xfs.join('')}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`
  const files = [
    ['[Content_Types].xml', `${X}<Types xmlns="${P}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${XLSX}.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/></Types>`],
    ['_rels/.rels', `${X}<Relationships xmlns="${P}/relationships"><Relationship Id="rId1" Type="${R}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', `${X}<workbook xmlns="${M}" xmlns:r="${R}"><sheets><sheet name="${esc(s.name)}" sheetId="1" r:id="rId1"/></sheets>${s.repeat ? `<definedNames><definedName name="_xlnm.Print_Titles" localSheetId="0">'${esc(s.name)}'!$${s.repeat}:$${s.repeat}</definedName></definedNames>` : ''}<calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>`],
    ['xl/_rels/workbook.xml.rels', `${X}<Relationships xmlns="${P}/relationships"><Relationship Id="rId1" Type="${R}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${R}/styles" Target="styles.xml"/><Relationship Id="rId3" Type="${R}/sharedStrings" Target="sharedStrings.xml"/></Relationships>`],
    ['xl/worksheets/sheet1.xml', sheet], ['xl/styles.xml', styles],
    ['xl/sharedStrings.xml', `${X}<sst xmlns="${M}" count="${strings.size}" uniqueCount="${strings.size}">${[...strings.keys()].map(v => `<si><t xml:space="preserve">${esc(v)}</t></si>`).join('')}</sst>`],
  ]
  return new Blob([writeZip(files)], { type: XLSX })
}
