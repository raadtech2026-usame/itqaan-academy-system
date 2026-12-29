import { jsPDF } from 'jspdf'
import * as autoTableModule from 'jspdf-autotable'
import type { RowInput, UserOptions } from 'jspdf-autotable'
import { api } from './api'
import { isApp, saveFile } from './app'
import { accentRgb, brand, logoUrl, primaryDarkRgb } from './brand'
import type { AppSettings } from './auth'
import { date as fmtDate, money } from './format'
import { fieldModes, formNumbers, isUnanswered, type FieldSection, type FormFieldKey } from '@shared/constants'
import type { EnrollmentField } from '../components/CustomFields'
import { photoForPrint, thumbsForPrint } from './photos'
import type { TKey } from './i18n'

// jspdf-autotable's package "exports" points bundlers at its UMD/CommonJS build, so the default
// export can arrive wrapped one level deep. Resolve the callable once, whichever shape we get.
type AutoTableFn = (doc: jsPDF, options: UserOptions) => void
const autoTableAny = autoTableModule as unknown as { default?: unknown }
const autoTable: AutoTableFn = (
  typeof autoTableAny.default === 'function'
    ? autoTableAny.default
    : (autoTableAny.default as { default?: unknown } | undefined)?.default
) as AutoTableFn
if (typeof autoTable !== 'function') throw new Error('PDF table plugin failed to load')

type T = (key: TKey, vars?: Record<string, string | number>) => string
type RGB = [number, number, number]

const INK: RGB = [30, 41, 59]
const MUTED: RGB = [100, 116, 139]
const LINE: RGB = [221, 226, 233]
/** Colour belongs to the letterhead; charts and tables below it are drawn in greys. */
const BAR: RGB = [71, 85, 105]
const SOFT: RGB = [160, 172, 188]
const TRACK: RGB = [234, 238, 243]
const GREYS: RGB[] = [[51, 65, 85], [100, 116, 139], [148, 163, 184], [186, 197, 210], [214, 221, 230], [235, 239, 244]]

/** A table cell: plain text, a line with a smaller one under it, or a progress bar (0–1; null = nothing to show). */
export type Cell = string | number | null | undefined | { text: string; sub?: string | null } | { bar: number | null; text: string }

/** The built-in PDF fonts cover Latin-1/WinAnsi only: normalise anything else. */
export function clean(v: unknown): string {
  if (v === null || v === undefined) return ''
  return String(v)
    .replace(/[‘’ʼ]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, '-')
    .replace(/…/g, '...')
    .replace(/[♂]/g, 'M')
    .replace(/[♀]/g, 'F')
    .replace(/→/g, '-')
    .replace(/[^\x09\x0a\x0d\x20-\x7e\xa0-\xff]/g, '')
}

/** A round number at or above `n` for the top of a chart. */
function niceMax(n: number): number {
  if (n <= 0) return 0
  const p = 10 ** Math.floor(Math.log10(n))
  return ([1, 2, 3, 4, 5, 6, 8, 10].find((k) => k * p >= n) ?? 10) * p
}

let logoCache: { url: string; data: string } | null = null
async function logo(): Promise<string | null> {
  const url = logoUrl()
  if (logoCache?.url === url) return logoCache.data
  try {
    // The source logo is 2560px; embed a 240px copy so PDFs stay small (~30 KB instead of ~400 KB).
    const img = new Image()
    if (isApp) img.crossOrigin = 'anonymous' // the server is another address there
    img.src = url
    await img.decode()
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 240
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, 240, 240)
    ctx.drawImage(img, 0, 0, 240, 240)
    logoCache = { url, data: canvas.toDataURL('image/jpeg', 0.85) }
    return logoCache.data
  } catch {
    return null
  }
}

export class PdfReport {
  doc: jsPDF
  y = 0
  readonly margin = 14
  readonly width: number
  readonly height: number

  private constructor(
    private app: AppSettings | null,
    private title: string,
    private subtitle: string,
    private footerNote: string,
  ) {
    this.doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait', compress: true })
    this.width = this.doc.internal.pageSize.getWidth()
    this.height = this.doc.internal.pageSize.getHeight()
  }

  static async create(opts: { app: AppSettings | null; title: string; subtitle?: string; footerNote?: string }) {
    const r = new PdfReport(opts.app, clean(opts.title), clean(opts.subtitle ?? ''), clean(opts.footerNote ?? ''))
    await r.header()
    return r
  }

  private async header() {
    const d = this.doc
    d.setFillColor(...primaryDarkRgb())
    d.rect(0, 0, this.width, 34, 'F')
    d.setFillColor(...accentRgb())
    d.rect(0, 34, this.width, 1.2, 'F')
    const img = await logo()
    if (img) {
      d.setFillColor(255, 255, 255)
      d.circle(this.margin + 10, 17, 10.5, 'F')
      d.addImage(img, 'JPEG', this.margin + 2.7, 9.7, 14.6, 14.6) // its corners stay inside the circle
    }
    const x = this.margin + (img ? 26 : 0)
    d.setTextColor(255, 255, 255)
    d.setFont('helvetica', 'bold')
    d.setFontSize(16)
    d.text(clean(this.app?.school.name ?? brand.name).toUpperCase(), x, 15)
    d.setFont('helvetica', 'normal')
    d.setFontSize(8.5)
    d.setTextColor(253, 234, 197)
    d.text(clean(this.app?.school.tagline ?? ''), x, 20.5)
    d.setTextColor(230, 220, 210)
    d.text(clean([this.app?.school.address, this.app?.school.phone].filter(Boolean).join('  |  ')), x, 25.5)

    this.y = 46
    const w = this.width - this.margin * 2
    this.fit(this.title, this.margin, this.y, w, 16, { bold: true, min: 11 })
    if (this.subtitle) this.fit(this.subtitle, this.margin, (this.y += 6), w, 9.5, { color: MUTED, min: 8 })
    this.y += 8
  }

  ensure(space: number) {
    if (this.y + space > this.height - 18) {
      this.doc.addPage()
      this.y = 22
    }
  }

  private font(size: number, bold = false, color: RGB = INK) {
    this.doc.setFont('helvetica', bold ? 'bold' : 'normal')
    this.doc.setFontSize(size)
    this.doc.setTextColor(...color)
  }
  private lines = (text: string, w: number): string[] => this.doc.splitTextToSize(clean(text), w) as string[]
  /** One line that always fits: smaller first, then cut short. */
  private fit(text: string, x: number, y: number, w: number, size: number, opts: { bold?: boolean; color?: RGB; align?: 'left' | 'right' | 'center'; min?: number } = {}) {
    let str = clean(text)
    this.font(size, opts.bold, opts.color)
    for (let z = size; this.doc.getTextWidth(str) > w && z > (opts.min ?? 6.5); ) this.doc.setFontSize((z -= 0.5))
    if (this.doc.getTextWidth(str) > w) {
      while (str.length > 1 && this.doc.getTextWidth(`${str}...`) > w) str = str.slice(0, -1)
      str = `${str.trimEnd()}...`
    }
    this.doc.text(str, x, y, { align: opts.align ?? 'left' })
  }

  /** A heading keeps room for the first lines of what follows it. */
  section(text: string, keep = 48) {
    this.ensure(keep)
    const d = this.doc
    this.y += 2
    this.fit(text, this.margin, this.y + 4, this.width - this.margin * 2, 11.5, { bold: true })
    d.setDrawColor(...LINE)
    d.setLineWidth(0.3)
    d.line(this.margin, this.y + 6.8, this.width - this.margin, this.y + 6.8)
    d.setLineWidth(0.2)
    this.y += 11
  }

  /** The key figures, side by side in one thin frame (wraps every `perRow`). */
  kpis(items: { label: string; value: string; note?: string }[], perRow = 4) {
    const d = this.doc
    const h = 19
    for (let i = 0; i < items.length; i += perRow) {
      const row = items.slice(i, i + perRow)
      const w = (this.width - this.margin * 2) / row.length
      this.ensure(h + 4)
      d.setDrawColor(...LINE)
      d.setLineWidth(0.3)
      d.roundedRect(this.margin, this.y, w * row.length, h, 1.5, 1.5, 'S')
      row.forEach((it, j) => {
        const x = this.margin + j * w
        if (j) d.line(x, this.y + 3.5, x, this.y + h - 3.5)
        this.fit(it.label, x + 4, this.y + 5.8, w - 8, 8, { color: MUTED })
        this.fit(it.value, x + 4, this.y + 12.3, w - 8, 14, { bold: true, min: 8 })
        if (it.note) this.fit(it.note, x + 4, this.y + 16.4, w - 8, 7, { color: MUTED })
      })
      d.setLineWidth(0.2)
      this.y += h + 4
    }
    this.y += 1
  }

  /** Horizontal proportion bars (label, value text, share 0–1). */
  bars(rows: { label: string; value: string; share: number }[]) {
    const d = this.doc
    this.font(8.5)
    const widest = (xs: string[]) => Math.max(0, ...xs.map((x) => d.getTextWidth(clean(x))))
    const labelW = Math.min(62, widest(rows.map((r) => r.label)) + 5)
    d.setFont('helvetica', 'bold')
    const valueW = Math.min(55, widest(rows.map((r) => r.value)) + 4)
    const barW = this.width - this.margin * 2 - labelW - valueW
    for (const r of rows) {
      this.ensure(7)
      this.fit(r.label, this.margin, this.y + 3.2, labelW - 3, 8.5)
      this.bar(this.margin + labelW, this.y + 0.7, barW, 3, r.share)
      this.fit(r.value, this.width - this.margin, this.y + 3.2, valueW - 2, 8.5, { bold: true, align: 'right' })
      this.y += 6.8
    }
    this.y += 3
  }

  private bar(x: number, y: number, w: number, h: number, share: number) {
    const d = this.doc
    d.setFillColor(...TRACK)
    d.roundedRect(x, y, w, h, h / 2, h / 2, 'F')
    const fill = Math.max(0, Math.min(1, share)) * w
    if (fill <= 0.3) return
    d.setFillColor(...BAR)
    // Narrower than its own rounding, the fill would bulge out of the track.
    d.roundedRect(x, y, Math.max(fill, h), h, h / 2, h / 2, 'F')
  }

  /** One bar divided into its parts, with the parts named underneath. */
  split(all: { label: string; value: number }[]) {
    const parts = all.filter((p) => p.value > 0)
    const total = parts.reduce((a, p) => a + p.value, 0)
    if (!total) return
    const d = this.doc
    const full = this.width - this.margin * 2
    this.ensure(18)
    let x = this.margin
    parts.forEach((p, i) => {
      const w = (p.value / total) * full
      if (!w) return
      d.setFillColor(...GREYS[i % GREYS.length])
      d.rect(x, this.y, w, 5, 'F')
      x += w
      d.setFillColor(255, 255, 255)
      if (x < this.margin + full - 0.5) d.rect(x - 0.25, this.y, 0.5, 5, 'F')
    })
    this.y += 9.5
    x = this.margin
    parts.forEach((p, i) => {
      const label = clean(`${p.label}: ${p.value} (${Math.round((p.value / total) * 100)}%)`)
      this.font(8)
      const w = d.getTextWidth(label) + 10
      if (x > this.margin && x + w > this.margin + full) {
        x = this.margin
        this.y += 5
      }
      d.setFillColor(...GREYS[i % GREYS.length])
      d.rect(x, this.y - 2.4, 2.8, 2.8, 'F')
      d.text(label, x + 4.2, this.y)
      x += w
    })
    this.y += 7
  }

  /** The frame both charts share: light rules with their values on the left, the labels that fit underneath. */
  private chart(labels: string[], max: number, fmt: (n: number) => string, legend: string[] | undefined, draw: (x: (i: number) => number, y: (v: number) => number, slot: number) => void) {
    const d = this.doc
    const H = 38
    this.ensure(H + 18)
    if (legend) {
      let x = this.margin
      legend.forEach((l, i) => {
        d.setFillColor(...(i ? SOFT : BAR))
        d.rect(x, this.y - 0.4, 2.8, 2.8, 'F')
        this.font(8)
        d.text(clean(l), x + 4.2, this.y + 2)
        x += d.getTextWidth(clean(l)) + 11
      })
      this.y += 6
    }
    const ticks = [0, 0.5, 1].map((k) => ({ k, text: clean(fmt(max * k)) }))
    this.font(7, false, MUTED)
    const axis = Math.max(...ticks.map((k) => d.getTextWidth(k.text))) + 3
    const left = this.margin + axis
    const slot = (this.width - this.margin - left) / labels.length
    const top = this.y + 1
    const y = (v: number) => top + H - (Math.max(0, Math.min(max, v)) / max) * H
    d.setLineWidth(0.2)
    d.setDrawColor(...LINE)
    for (const k of ticks) {
      d.line(left, y(max * k.k), this.width - this.margin, y(max * k.k))
      d.text(k.text, left - 2, y(max * k.k) + 1, { align: 'right' })
    }
    const x = (i: number) => left + slot * (i + 0.5)
    draw(x, y, slot)
    this.font(7, false, MUTED)
    const each = Math.max(1, Math.ceil((Math.max(...labels.map((l) => d.getTextWidth(clean(l)))) + 3) / slot))
    labels.forEach((l, i) => {
      if (i % each) return
      const w = d.getTextWidth(clean(l)) / 2
      d.text(clean(l), Math.min(x(i), this.width - this.margin - w), top + H + 4, { align: 'center' })
    })
    d.setLineWidth(0.2)
    this.y = top + H + 10
  }

  /** Upright bars; a second value stands beside the first in a lighter grey. */
  columns(points: { label: string; value: number; second?: number }[], fmt: (n: number) => string = String, legend?: string[]) {
    const max = niceMax(Math.max(0, ...points.flatMap((p) => [p.value, p.second ?? 0])))
    if (!max) return
    const two = points.some((p) => p.second !== undefined)
    this.chart(points.map((p) => p.label), max, fmt, legend, (x, y, slot) => {
      const w = Math.min(two ? 9 : 14, slot * (two ? 0.36 : 0.62))
      points.forEach((p, i) => {
        const one = (v: number, at: number, c: RGB) => {
          if (v <= 0) return
          this.doc.setFillColor(...c)
          this.doc.rect(at, y(v), w, y(0) - y(v), 'F')
        }
        one(p.value, x(i) - (two ? w + 0.3 : w / 2), BAR)
        if (two) one(p.second ?? 0, x(i) + 0.3, SOFT)
      })
    })
  }

  /** A line over time, with an optional band it is measured against. */
  line(points: { label: string; value: number; lo?: number; hi?: number }[], opts: { fmt?: (n: number) => string; max?: number; legend?: string[] } = {}) {
    if (points.length < 2) return
    const d = this.doc
    const max = opts.max ?? niceMax(Math.max(1, ...points.flatMap((p) => [p.value, p.hi ?? 0])))
    this.chart(points.map((p) => p.label), max, opts.fmt ?? String, opts.legend, (x, y) => {
      for (let i = 1; i < points.length; i++) {
        const [a, b] = [points[i - 1], points[i]]
        if (a.hi === undefined || b.hi === undefined) continue
        const [x1, x2] = [x(i - 1), x(i)]
        d.setFillColor(...GREYS[4])
        d.triangle(x1, y(a.lo ?? 0), x1, y(a.hi), x2, y(b.hi), 'F')
        d.triangle(x1, y(a.lo ?? 0), x2, y(b.hi), x2, y(b.lo ?? 0), 'F')
      }
      d.setDrawColor(...BAR)
      d.setLineWidth(0.6)
      for (let i = 1; i < points.length; i++) d.line(x(i - 1), y(points[i - 1].value), x(i), y(points[i].value))
      d.setFillColor(...BAR)
      if (points.length <= 35) points.forEach((p, i) => d.circle(x(i), y(p.value), 0.7, 'F'))
    })
  }

  private faces = new Map<number, string>()
  /** Reads the students' pictures, so the tables after this can show them. */
  async loadFaces(ids: readonly number[]) {
    this.faces = await thumbsForPrint(ids)
  }

  /**
   * A table with thin rules only. Columns nobody has anything in are left out, and each of the others is made
   * wide enough for its longest word, so words are never broken or run into each other.
   * `students` = the student of each row; the picture stands beside the name (column `nameCol`).
   */
  table(head: string[], body: Cell[][], opts: { align?: ('left' | 'right' | 'center')[]; foot?: (string | number)[]; fontSize?: number; students?: number[]; nameCol?: number } = {}) {
    const d = this.doc
    const rich = (c: Cell) => (typeof c === 'object' && c !== null ? c : null)
    const textOf = (c: Cell) => clean(rich(c)?.text ?? (c as string | number | null | undefined))
    const empty = (c: Cell) => ['', '-'].includes(textOf(c)) && !(rich(c) as { sub?: string } | null)?.sub
    const cols = head.map((_, i) => i).filter((i) => !body.length || body.some((r) => !empty(r[i])) || (opts.foot && opts.foot[i] !== '' && opts.foot[i] !== undefined))
    const nameAt = cols.indexOf(opts.nameCol ?? 0)
    const rows = body.map((r) => cols.map((i) => r[i]))
    const heads = cols.map((i) => clean(head[i]))
    const foot = opts.foot && cols.map((i) => clean(opts.foot![i]))
    const align = cols.map((i) => opts.align?.[i] ?? 'left')
    const faces = opts.students?.some((id) => this.faces.has(id)) ? opts.students : null
    const FACE = 8
    const PAD = 1.8
    const indent = (i: number) => (faces && i === nameAt ? FACE + 2 : 0)

    // Column widths, at the largest letters that leave every word whole.
    const room = this.width - this.margin * 2
    let size = opts.fontSize ?? 8.5
    let widths: number[] = []
    const measure = (str: string, z: number, bold: boolean) => {
      d.setFont('helvetica', bold ? 'bold' : 'normal')
      d.setFontSize(z)
      return d.getTextWidth(str)
    }
    const words = (str: string, z: number, bold: boolean) => Math.max(0, ...str.split(/\s+/).map((w) => measure(w, z, bold)))
    for (; ; size -= 0.5) {
      const min: number[] = []
      const want: number[] = []
      cols.forEach((_, i) => {
        let lo = Math.max(words(heads[i], size - 0.5, true), foot ? measure(foot[i], size, true) : 0)
        let hi = lo
        for (const r of rows) {
          const c = rich(r[i])
          if (c && 'bar' in c) lo = Math.max(lo, 28)
          else {
            const bold = !!c
            lo = Math.max(lo, words(textOf(r[i]), size, bold), c?.sub ? words(clean(c.sub), size - 1.3, false) : 0)
            hi = Math.max(hi, measure(textOf(r[i]), size, bold), c?.sub ? measure(clean(c.sub), size - 1.3, false) : 0)
          }
        }
        const pad = PAD * 2 + indent(i) + 0.8
        min.push(Math.min(lo, 70) + pad)
        want.push(Math.min(Math.max(hi, lo), 78) + pad)
      })
      const sum = (a: number[]) => a.reduce((x, y) => x + y, 0)
      if (sum(min) > room && size > 6) continue
      const spare = room - sum(min)
      const extra = sum(want) - sum(min)
      const k = spare < 0 ? 0 : Math.min(1, extra ? spare / extra : 1)
      widths = min.map((m, i) => m + (want[i] - m) * k)
      const scale = room / sum(widths)
      widths = widths.map((w) => w * scale)
      break
    }

    const lh = (z: number) => z * 0.3528 * 1.18
    /** The two texts of a rich cell, already broken into lines. */
    const parts = (c: { text: string; sub?: string | null }, i: number) => {
      const w = widths[i] - PAD * 2 - indent(i)
      this.font(size, true)
      const main = this.lines(c.text, w)
      this.font(size - 1.3)
      return { main, sub: c.sub ? this.lines(c.sub, w) : [] }
    }

    this.ensure(26)
    autoTable(d, {
      startY: this.y,
      margin: { left: this.margin, right: this.margin, top: 22, bottom: 18 },
      head: [heads],
      body: rows.map((r) => r.map((c) => (rich(c) ? '' : textOf(c)))) as RowInput[],
      foot: foot ? [foot] : undefined,
      showFoot: 'lastPage',
      theme: 'plain',
      rowPageBreak: 'avoid',
      styles: { font: 'helvetica', fontSize: size, cellPadding: PAD, textColor: INK, lineColor: LINE, lineWidth: { bottom: 0.2 }, valign: 'middle' },
      headStyles: { fontSize: size - 0.5, fontStyle: 'bold', textColor: MUTED, lineColor: BAR, lineWidth: { bottom: 0.4 }, valign: 'bottom' },
      footStyles: { fontStyle: 'bold', lineColor: BAR, lineWidth: { top: 0.4 } },
      columnStyles: Object.fromEntries(widths.map((w, i) => [i, { cellWidth: w, halign: align[i] }])),
      didParseCell: (c) => {
        const i = c.column.index
        c.cell.styles.halign = align[i]
        if (c.section !== 'body') return
        const r = rich(rows[c.row.index][i])
        if (indent(i)) {
          c.cell.styles.minCellHeight = FACE + 2
          c.cell.styles.cellPadding = { top: PAD, bottom: PAD, right: PAD, left: PAD + indent(i) }
        }
        if (r && !('bar' in r)) {
          const p = parts(r, i)
          c.cell.styles.minCellHeight = Math.max(indent(i) ? FACE + 2 : 0, p.main.length * lh(size) + p.sub.length * lh(size - 1.3) + PAD * 2)
        }
      },
      didDrawCell: (c) => {
        if (c.section !== 'body') return
        const i = c.column.index
        const { x, y, width, height } = c.cell
        const img = indent(i) ? this.faces.get(faces![c.row.index]) : undefined
        if (img) d.addImage(img, 'JPEG', x + PAD - 0.8, y + (height - FACE) / 2, FACE, FACE, `face${faces![c.row.index]}`)
        const r = rich(rows[c.row.index][i])
        if (!r) return
        if ('bar' in r) {
          if (r.bar === null) return
          const textW = 11
          this.bar(x + PAD, y + height / 2 - 1.1, width - PAD * 2 - textW, 2.2, r.bar)
          this.fit(r.text, x + width - PAD, y + height / 2 + 1.05, textW - 1, size, { align: 'right' })
          return
        }
        const p = parts(r, i)
        const right = align[i] === 'right'
        const at = right ? x + width - PAD : x + PAD + indent(i)
        let top = y + (height - p.main.length * lh(size) - p.sub.length * lh(size - 1.3)) / 2
        const put = (list: string[], z: number, bold: boolean, color: RGB) => {
          this.font(z, bold, color)
          for (const line of list) {
            d.text(line, at, top + lh(z) * 0.78, { align: right ? 'right' : 'left' })
            top += lh(z)
          }
        }
        put(p.main, size, true, INK)
        put(p.sub, size - 1.3, false, MUTED)
      },
    })
    this.y = (d as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 7
  }

  /** Two-column label/value grid (used by the student form). */
  fields(pairs: [string, string | null | undefined][]) {
    const d = this.doc
    const colW = (this.width - this.margin * 2 - 6) / 2
    for (let i = 0; i < pairs.length; i += 2) {
      const row = pairs.slice(i, i + 2)
      const heights = row.map(([, v]) => d.splitTextToSize(clean(v) || '-', colW - 2).length)
      const h = 6 + Math.max(...heights) * 4.2
      this.ensure(h + 2)
      row.forEach(([label, v], j) => {
        if (!label) return // spacer cell
        const x = this.margin + j * (colW + 6)
        d.setFont('helvetica', 'bold')
        d.setFontSize(7.5)
        d.setTextColor(...MUTED)
        d.text(clean(label), x, this.y + 3)
        d.setFont('helvetica', 'normal')
        d.setFontSize(9.5)
        d.setTextColor(...INK)
        d.text(d.splitTextToSize(clean(v) || '-', colW - 2), x, this.y + 7.5)
        d.setDrawColor(...LINE)
        d.line(x, this.y + h, x + colW, this.y + h)
      })
      this.y += h + 2.5
    }
    this.y += 1
  }

  /** The student's picture (when there is one) with the name and a line or two beside it. */
  person(img: string | null, name: string, ...info: string[]) {
    const d = this.doc
    const S = 27
    this.ensure(S + 6)
    if (img) {
      d.addImage(img, 'JPEG', this.margin, this.y - 2, S, S)
      d.setDrawColor(...LINE)
      d.rect(this.margin, this.y - 2, S, S)
    }
    const x = this.margin + (img ? S + 6 : 0)
    const w = this.width - this.margin - x
    let y = this.y + (img ? 8 : 3)
    this.fit(name, x, y, w, 15, { bold: true, min: 10 })
    for (const line of info.filter(Boolean)) this.fit(line, x, (y += 5.8), w, 9.5, { color: MUTED })
    this.y = Math.max(img ? this.y + S + 3 : 0, y + 6)
  }

  checkbox(checked: boolean, text: string) {
    const d = this.doc
    const lines = d.splitTextToSize(clean(text), this.width - this.margin * 2 - 8)
    this.ensure(lines.length * 4.5 + 3)
    d.setDrawColor(...INK)
    d.setLineWidth(0.3)
    d.rect(this.margin, this.y, 3.6, 3.6)
    if (checked) {
      d.setDrawColor(...INK)
      d.setLineWidth(0.7)
      d.line(this.margin + 0.7, this.y + 1.9, this.margin + 1.6, this.y + 3)
      d.line(this.margin + 1.6, this.y + 3, this.margin + 3.1, this.y + 0.6)
      d.setLineWidth(0.2)
    }
    d.setFont('helvetica', 'normal')
    d.setFontSize(9)
    d.setTextColor(...INK)
    d.text(lines, this.margin + 6, this.y + 3)
    this.y += lines.length * 4.5 + 2.5
  }

  paragraph(text: string, size = 9) {
    const d = this.doc
    this.font(size, false, MUTED) // before measuring: the lines are broken for these letters
    const lines = d.splitTextToSize(clean(text), this.width - this.margin * 2)
    this.ensure(lines.length * 4.5)
    this.font(size, false, MUTED)
    d.text(lines, this.margin, this.y)
    this.y += lines.length * 4.5 + 2
  }

  /** Signature boxes printed at the bottom of a form (signed by hand on paper). */
  signatures(labels: string[]) {
    const d = this.doc
    const gap = 8
    const w = (this.width - this.margin * 2 - gap * (labels.length - 1)) / labels.length
    this.ensure(30)
    this.y += 4
    labels.forEach((label, i) => {
      const x = this.margin + i * (w + gap)
      d.setDrawColor(...INK)
      d.setLineWidth(0.3)
      d.line(x, this.y + 16, x + w, this.y + 16)
      d.setFont('helvetica', 'bold')
      d.setFontSize(8)
      d.setTextColor(...MUTED)
      d.text(clean(label), x, this.y + 21)
      d.setFont('helvetica', 'normal')
      d.text(clean('Taariikh / Date: ____ / ____ / ________'), x, this.y + 26)
    })
    d.setLineWidth(0.2)
    this.y += 32
  }

  /** Adds the page footers (once) before the document is shown or saved. */
  private finalized = false
  private finalize() {
    if (this.finalized) return
    this.finalized = true
    const d = this.doc
    const pages = d.getNumberOfPages()
    const stamp = new Date().toLocaleString('en-GB', { timeZone: 'Africa/Mogadishu' })
    for (let p = 1; p <= pages; p++) {
      d.setPage(p)
      d.setLineWidth(0.2)
      if (p > 1) {
        // Later pages say whose report this is without repeating the letterhead.
        d.setDrawColor(...LINE)
        d.line(this.margin, 14.5, this.width - this.margin, 14.5)
        this.fit(this.title, this.margin, 11.5, 110, 8.5, { bold: true })
        this.fit(this.app?.school.name ?? brand.name, this.width - this.margin, 11.5, 65, 8.5, { color: MUTED, align: 'right' })
      }
      d.setDrawColor(...LINE)
      d.line(this.margin, this.height - 12, this.width - this.margin, this.height - 12)
      d.setFont('helvetica', 'normal')
      d.setFontSize(7.5)
      d.setTextColor(...MUTED)
      d.text(clean(`${this.app?.school.name ?? brand.name}  |  ${this.footerNote || this.title}  |  ${stamp}`), this.margin, this.height - 7)
      d.text(`${p} / ${pages}`, this.width - this.margin, this.height - 7, { align: 'right' })
    }
  }

  save(filename: string) {
    this.finalize()
    void saveFile(this.doc.output('blob'), filename)
  }

  /**
   * Shows the PDF in a preview tab (opened beforehand with openPreviewTab, inside the
   * click, so pop-up blockers allow it). Falls back to a download if no tab is available.
   */
  preview(win: Window | null, filename: string, labels: { title: string; download: string; hint: string }) {
    this.finalize()
    if (!win || win.closed) {
      void saveFile(this.doc.output('blob'), filename)
      return
    }
    showPdfInTab(win, this.doc.output('blob'), filename, labels)
  }
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)

/** Opens an empty tab synchronously (must be called directly inside the user's click). */
export function openPreviewTab(loadingText: string): Window | null {
  if (isApp) return null // shown with the phone's own PDF viewer instead
  const win = window.open('', '_blank')
  if (!win) return null
  win.document.write(
    `<!doctype html><html><head><meta charset="utf-8"><title>${esc(loadingText)}</title></head>` +
      `<body style="margin:0;display:grid;place-items:center;height:100vh;font-family:system-ui,sans-serif;color:#64748b;background:#faf7f0">` +
      `${esc(loadingText)}</body></html>`,
  )
  win.document.close()
  return win
}

/** Fills a preview tab: branded toolbar with a real-filename download link + the PDF viewer. */
export function showPdfInTab(win: Window, blob: Blob, filename: string, labels: { title: string; download: string; hint: string }) {
  const url = URL.createObjectURL(blob)
  win.document.open()
  win.document.write(
    `<!doctype html><html lang="so"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">` +
      `<title>${esc(filename)}</title></head>` +
      `<body style="margin:0;height:100vh;display:flex;flex-direction:column;font-family:system-ui,-apple-system,sans-serif;background:#f1f5f9">` +
      `<header style="display:flex;flex-wrap:wrap;align-items:center;gap:12px;padding:10px 16px;background:#34121d;color:#fff">` +
      `<strong style="font-size:15px">${esc(labels.title)}</strong>` +
      `<span style="font-size:12px;color:#fdeac5;flex:1;min-width:160px">${esc(filename)} · ${esc(labels.hint)}</span>` +
      `<a href="${url}" download="${esc(filename)}" style="background:#d97706;color:#fff;text-decoration:none;font-weight:600;font-size:14px;padding:8px 14px;border-radius:10px">${esc(labels.download)}</a>` +
      `</header>` +
      `<iframe src="${url}" title="${esc(filename)}" style="flex:1;border:0;width:100%;background:#fff"></iframe>` +
      `</body></html>`,
  )
  win.document.close()
}

// ───────────── Student enrollment form (mirrors the paper form) ─────────────

interface StudentDetailForPdf {
  admission_no: string
  full_name: string
  gender: string
  date_of_birth: string | null
  class_name: string | null
  enrollment_date: string
  status: string
  guardian_name: string | null
  guardian_relation: string | null
  guardian_phone: string | null
  guardian_phone_alt: string | null
  address?: string | null
  pickup_name: string | null
  pickup_relation: string | null
  pickup_phone: string | null
  emergency_contact_name: string | null
  emergency_contact_phone: string | null
  quran_level: string | null
  current_surahs: string | null
  can_read_quran: boolean | null
  temperament: string[]
  likes: string | null
  dislikes: string | null
  medical_notes: string | null
  regular_medication: string | null
  things_to_avoid: string | null
  allergies: string | null
  notes?: string | null
  custom_fields?: Record<string, unknown>
  consent_info_accurate: boolean
  consent_notify_changes: boolean
  consent_data_use: boolean
  consent_media: boolean
  signed_by: string | null
  signed_on: string | null
  feePlan?: {
    billingCycle: string
    tuitionAmount: number
    busEnabled: boolean
    busAmount: number
    foodEnabled: boolean
    foodAmount: number
    discountType: string
    discountValue: number
    discountReason: string | null
    overrideTotal: number | null
  } | null
}

/** Builds the enrollment form PDF and shows it in a preview tab (opened in the click), ready to print & sign. */
export async function previewStudentFormPdf(win: Window | null, studentId: number, app: AppSettings | null, t: T) {
  const [s, defs, photo] = await Promise.all([
    api.get<StudentDetailForPdf>(`/students/${studentId}`),
    api.get<EnrollmentField[]>('/settings/enrollment-fields', { active: 1 }).catch(() => []),
    photoForPrint(studentId),
  ])
  const modes = app?.fieldModes ?? fieldModes({ hidden: app?.hiddenSections ?? [] })
  /** A question that is not on the form is printed only where it was answered before. */
  const ask = (k: FormFieldKey, label: string, v: string | null | undefined): [string, string | null | undefined][] => (modes[k] !== 'off' || !isUnanswered(k, v) ? [[label, v]] : [])
  const added = (section: FieldSection): [string, string][] =>
    !s.custom_fields ? [] : defs.filter((f) => f.section === section).map((f) => {
      const v = s.custom_fields![f.field_key]
      return [f.label_so, typeof v === 'boolean' ? yesNo(v) : String(v ?? '')]
    })
  const cur = app?.currency ?? 'USD'
  const yesNo = (v: boolean | null) => (v === null ? '-' : v ? t('common.yes') : t('common.no'))
  const nums = formNumbers(app?.hiddenSections ?? [])
  const pdf = await PdfReport.create({
    app,
    title: `${t('enroll.title')} - ${s.full_name}`,
    subtitle: `${t('students.admissionNo')}: ${s.admission_no}   |   ${t('common.class')}: ${s.class_name ?? '-'}   |   ${t('enroll.date')}: ${fmtDate(s.enrollment_date, 'so')}`,
    footerNote: s.admission_no,
  })

  if (photo) pdf.person(photo, s.full_name, `${s.admission_no}   |   ${s.class_name ?? '-'}`)
  pdf.section(`1. ${t('form.s1')}`, 30)
  pdf.fields([
    [t('form.childName'), s.full_name],
    ...ask('dateOfBirth', t('form.dob'), s.date_of_birth ? fmtDate(s.date_of_birth, 'so') : null),
    [t('enroll.gender'), s.gender === 'male' ? t('students.male') : t('students.female')],
    [t('common.class'), s.class_name],
    [t('form.parentName'), [s.guardian_name, s.guardian_relation && `(${s.guardian_relation})`].filter(Boolean).join(' ')],
    [t('form.parentPhone'), [s.guardian_phone, s.guardian_phone_alt].filter(Boolean).join('  /  ')],
    ...ask('address', t('enroll.address'), s.address),
    ...added('child'),
  ])

  if (nums.pickup) {
    pdf.section(`${nums.pickup}. ${t('form.s2')}`, 30)
    pdf.fields([
      ...ask('pickupName', t('form.pickupName'), s.pickup_name),
      ...ask('pickupRelation', t('form.pickupRelation'), s.pickup_relation),
      ...ask('pickupPhone', t('form.pickupPhone'), s.pickup_phone),
      ...ask(modes.emergencyContactName === 'off' ? 'emergencyContactPhone' : 'emergencyContactName', t('form.emergencyName'), [s.emergency_contact_name, s.emergency_contact_phone].filter(Boolean).join('  -  ')),
      ...added('pickup'),
    ])
  }

  if (nums.learning) {
    pdf.section(`${nums.learning}. ${t('form.s3')}`, 30)
    pdf.fields([
      ...ask('quranLevel', t('form.quranLevel'), s.quran_level),
      ...ask('currentSurahs', t('form.currentSurahs'), s.current_surahs),
      ...ask('canReadQuran', t('form.canReadQuran'), s.can_read_quran === null ? null : yesNo(s.can_read_quran)),
      ...added('learning'),
    ])
  }

  if (nums.character) {
    pdf.section(`${nums.character}. ${t('form.s4')}`, 30)
    pdf.fields([
      ...ask('temperament', t('form.temperament'), (s.temperament ?? []).map((k) => t(`form.temp.${k}` as TKey)).join(', ')),
      ...ask('likes', t('form.likes'), s.likes),
      ...ask('dislikes', t('form.dislikes'), s.dislikes),
      ...added('character'),
    ])
  }

  if (nums.health) {
    pdf.section(`${nums.health}. ${t('form.s5')}`, 30)
    pdf.fields([
      ...ask('medicalNotes', t('form.illness'), s.medical_notes),
      ...ask('regularMedication', t('form.medication'), s.regular_medication),
      ...ask('thingsToAvoid', t('form.avoid'), s.things_to_avoid),
      ...ask('allergies', t('form.allergies'), s.allergies),
      ...added('health'),
    ])
  }

  if (nums.other) {
    pdf.section(`${nums.other}. ${t('form.s6')}`, 30)
    if (modes.notes !== 'off' || s.notes) pdf.paragraph(s.notes || '-', 9.5)
    pdf.fields(added('other'))
  }

  if (s.feePlan) {
    const p = s.feePlan
    pdf.section(t('form.s8'), 30)
    const rows: (string | number)[][] = [[t('enroll.tuition'), t('enroll.mandatory'), p.tuitionAmount === 0 ? t('enroll.free') : money(p.tuitionAmount, cur)]]
    rows.push([t('enroll.bus'), p.busEnabled ? t('common.yes') : t('common.no'), p.busEnabled ? money(p.busAmount, cur) : '-'])
    rows.push([t('enroll.food'), p.foodEnabled ? t('common.yes') : t('common.no'), p.foodEnabled ? money(p.foodAmount, cur) : '-'])
    if (p.discountType !== 'none') rows.push([t('enroll.discount'), p.discountReason ?? '', p.discountType === 'percent' ? `${p.discountValue}%` : money(p.discountValue, cur)])
    if (p.overrideTotal !== null) rows.push([t('enroll.override'), '', p.overrideTotal === 0 ? t('enroll.free') : money(p.overrideTotal, cur)])
    pdf.table(['', '', t('fees.amount')], rows, { align: ['left', 'left', 'right'], fontSize: 9 })
  }

  if (nums.consent) {
    pdf.section(`${nums.consent}. ${t('form.s7')}`, 30)
    if (modes.consentInfoAccurate !== 'off') pdf.checkbox(s.consent_info_accurate, t('form.c1'))
    if (modes.consentNotifyChanges !== 'off') pdf.checkbox(s.consent_notify_changes, t('form.c2'))
    if (modes.consentDataUse !== 'off') pdf.checkbox(s.consent_data_use, t('form.c3'))
    if (modes.consentMedia !== 'off') pdf.checkbox(s.consent_media, `${t('form.media')}, ${t('form.mediaSub')}`)
    pdf.y += 2
    pdf.fields([
      ...added('consent'),
      ...ask('signedBy', t('form.signedBy'), s.signed_by),
      ...ask('signedOn', t('form.signedOn'), s.signed_on ? fmtDate(s.signed_on, 'so') : null),
    ])
  }
  // Handwritten signatures on the printed copy.
  pdf.signatures([t('print.parentSign'), t('print.schoolSign'), t('print.stamp')])

  pdf.preview(win, `foomka-${s.admission_no}.pdf`, { title: t('preview.title'), download: t('preview.download'), hint: t('preview.hint') })
}
