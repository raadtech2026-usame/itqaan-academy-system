import { saveFile } from './app'
import type { AppSettings } from './auth'
import { brand, primaryRgb } from './brand'
import { thumbsForPrint } from './photos'

/**
 * Excel (.xlsx) export. ExcelJS is loaded only when someone exports, so it never
 * slows down normal page loads.
 */
export type ColType = 'text' | 'number' | 'money' | 'percent' | 'date'

export interface SheetSpec {
  name: string
  title?: string
  columns: { header: string; type?: ColType; width?: number }[]
  rows: (string | number | null | undefined)[][]
  totals?: (string | number | null)[]
  /** The student of each row: their picture gets a column of its own at the front. */
  students?: number[]
}

/** The school's colour as Excel wants it: AARRGGBB. */
const primaryArgb = () => `FF${primaryRgb().map((v) => v.toString(16).padStart(2, '0')).join('').toUpperCase()}`
const CREAM = 'FFFAF7F0'
const LINE = 'FFE2E8F0'

export async function downloadExcel(filename: string, sheets: SheetSpec[], meta: { app: AppSettings | null; reportTitle: string; subtitle?: string; photoLabel?: string }) {
  const ExcelJS = (await import('exceljs')).default
  const wb = new ExcelJS.Workbook()
  wb.creator = meta.app?.school.name ?? brand.name
  wb.created = new Date()
  const currency = meta.app?.currency ?? 'USD'
  const moneyFmt = currency === 'USD' ? '"$"#,##0.00;[Red]-"$"#,##0.00' : `#,##0.00 "${currency}"`

  const faces = await thumbsForPrint(sheets.flatMap((s) => s.students ?? []))
  const imageIds = new Map<number, number>()

  for (const sheet of sheets) {
    const students = sheet.students?.some((id) => faces.has(id)) ? sheet.students : null
    const spec: SheetSpec = !students ? sheet : {
      ...sheet,
      columns: [{ header: meta.photoLabel ?? '', width: 8 }, ...sheet.columns],
      rows: sheet.rows.map((r) => [null, ...r]),
      totals: sheet.totals && [null, ...sheet.totals],
    }
    // Excel sheet names: max 31 chars, no []:*?/\
    const ws = wb.addWorksheet(spec.name.replace(/[[\]:*?/\\]/g, ' ').slice(0, 31), { views: [{ state: 'frozen', ySplit: 4 }] })
    const ncol = spec.columns.length

    ws.mergeCells(1, 1, 1, Math.max(ncol, 2))
    ws.getCell(1, 1).value = `${meta.app?.school.name ?? brand.name} — ${meta.reportTitle}`
    ws.getCell(1, 1).font = { bold: true, size: 14, color: { argb: primaryArgb() } }
    ws.mergeCells(2, 1, 2, Math.max(ncol, 2))
    ws.getCell(2, 1).value = [spec.title, meta.subtitle].filter(Boolean).join('  |  ')
    ws.getCell(2, 1).font = { italic: true, size: 10, color: { argb: 'FF64748B' } }

    const header = ws.getRow(4)
    spec.columns.forEach((c, i) => {
      const cell = header.getCell(i + 1)
      cell.value = c.header
      cell.font = { bold: true, color: { argb: 'FFFFFFFF' } }
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: primaryArgb() } }
      cell.alignment = { vertical: 'middle', horizontal: c.type && c.type !== 'text' ? 'right' : 'left', wrapText: true }
    })
    header.height = 22

    spec.rows.forEach((r, ri) => {
      const row = ws.getRow(5 + ri)
      r.forEach((v, ci) => {
        const col = spec.columns[ci]
        const cell = row.getCell(ci + 1)
        if (v === null || v === undefined || v === '') {
          cell.value = null
        } else if (col?.type === 'money' || col?.type === 'number') {
          cell.value = typeof v === 'number' ? v : Number(v)
          cell.numFmt = col.type === 'money' ? moneyFmt : '#,##0'
        } else if (col?.type === 'percent') {
          cell.value = typeof v === 'number' ? v / 100 : Number(v) / 100
          cell.numFmt = '0.0%'
        } else if (col?.type === 'date' && typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v)) {
          cell.value = new Date(`${v.slice(0, 10)}T00:00:00Z`)
          cell.numFmt = 'dd/mm/yyyy'
        } else {
          cell.value = String(v)
        }
        cell.border = { bottom: { style: 'thin', color: { argb: LINE } } }
        if (ri % 2 === 1) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFCFAF6' } }
        if (students) cell.alignment = { vertical: 'middle' }
      })
      const face = students && faces.get(students[ri])
      if (students) row.height = 36
      if (face) {
        const id = students[ri]
        if (!imageIds.has(id)) imageIds.set(id, wb.addImage({ base64: face, extension: 'jpeg' }))
        ws.addImage(imageIds.get(id)!, { tl: { col: 0.12, row: 4 + ri + 0.06 }, ext: { width: 42, height: 42 }, editAs: 'oneCell' })
      }
    })

    if (spec.totals) {
      const row = ws.getRow(5 + spec.rows.length)
      spec.totals.forEach((v, ci) => {
        const cell = row.getCell(ci + 1)
        const col = spec.columns[ci]
        cell.value = v === null ? null : v
        if (typeof v === 'number' && col?.type === 'money') cell.numFmt = moneyFmt
        cell.font = { bold: true }
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: CREAM } }
        cell.border = { top: { style: 'thin', color: { argb: primaryArgb() } } }
      })
    }

    spec.columns.forEach((c, i) => {
      const longest = Math.max(c.header.length, ...spec.rows.slice(0, 200).map((r) => String(r[i] ?? '').length))
      ws.getColumn(i + 1).width = c.width ?? Math.min(48, Math.max(10, longest + 2))
    })
    if (spec.rows.length) ws.autoFilter = { from: { row: 4, column: 1 }, to: { row: 4 + spec.rows.length, column: ncol } }
  }

  const buf = await wb.xlsx.writeBuffer()
  const blob = new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
  await saveFile(blob, filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`)
}
