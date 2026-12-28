import { jsPDF } from 'jspdf'
import * as autoTableModule from 'jspdf-autotable'
import type { RowInput, UserOptions } from 'jspdf-autotable'
import { api } from './api'
import { isApp, saveFile } from './app'
import { accentRgb, brand, logoUrl, primaryDarkRgb, primaryRgb } from './brand'
import type { AppSettings } from './auth'
import { date as fmtDate, money } from './format'
import { fieldModes, formNumbers, isUnanswered, type FieldSection, type FormFieldKey } from '@shared/constants'
import type { EnrollmentField } from '../components/CustomFields'
import { photoForPrint } from './photos'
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
const LINE: RGB = [226, 232, 240]
const CREAM: RGB = [250, 247, 240]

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
    .replace(/→/g, '->')
    .replace(/[^\x09\x0a\x0d\x20-\x7e\xa0-\xff]/g, '')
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
    d.setTextColor(...INK)
    d.setFont('helvetica', 'bold')
    d.setFontSize(15)
    d.text(this.title, this.margin, this.y)
    if (this.subtitle) {
      this.y += 6
      d.setFont('helvetica', 'normal')
      d.setFontSize(9.5)
      d.setTextColor(...MUTED)
      d.text(this.subtitle, this.margin, this.y)
    }
    this.y += 8
  }

  ensure(space: number) {
    if (this.y + space > this.height - 18) {
      this.doc.addPage()
      this.y = 18
    }
  }

  section(text: string) {
    this.ensure(16)
    const d = this.doc
    d.setFillColor(...primaryRgb())
    d.roundedRect(this.margin, this.y, this.width - this.margin * 2, 8, 1.5, 1.5, 'F')
    d.setTextColor(255, 255, 255)
    d.setFont('helvetica', 'bold')
    d.setFontSize(10)
    d.text(clean(text).toUpperCase(), this.margin + 3.5, this.y + 5.5)
    this.y += 12
  }

  /** A row of KPI tiles (wraps every `perRow`). */
  kpis(items: { label: string; value: string; note?: string }[], perRow = 4) {
    const d = this.doc
    const gap = 3
    const w = (this.width - this.margin * 2 - gap * (perRow - 1)) / perRow
    const h = 18
    items.forEach((it, i) => {
      if (i % perRow === 0) this.ensure(h + 3)
      const col = i % perRow
      const x = this.margin + col * (w + gap)
      d.setFillColor(...CREAM)
      d.setDrawColor(...LINE)
      d.roundedRect(x, this.y, w, h, 1.5, 1.5, 'FD')
      d.setFont('helvetica', 'normal')
      d.setFontSize(7.5)
      d.setTextColor(...MUTED)
      // A long label takes two smaller lines above the value instead of running into it.
      let label = d.splitTextToSize(clean(it.label), w - 6) as string[]
      if (label.length > 1) {
        d.setFontSize(6.5)
        label = (d.splitTextToSize(clean(it.label), w - 6) as string[]).slice(0, 2)
      }
      d.text(label, x + 3, this.y + (label.length > 1 ? 4 : 5.5))
      d.setFont('helvetica', 'bold')
      d.setFontSize(12.5)
      d.setTextColor(...INK)
      d.text(clean(it.value), x + 3, this.y + 12.5)
      if (it.note) {
        d.setFont('helvetica', 'normal')
        d.setFontSize(6.5)
        d.setTextColor(...MUTED)
        d.text(clean(it.note), x + 3, this.y + 16, { maxWidth: w - 6 })
      }
      if (col === perRow - 1 || i === items.length - 1) this.y += h + gap
    })
    this.y += 2
  }

  /** Horizontal proportion bars (label, value text, share 0–1). */
  bars(rows: { label: string; value: string; share: number; color?: RGB }[]) {
    const d = this.doc
    const labelW = 48
    const valueW = 34
    const barW = this.width - this.margin * 2 - labelW - valueW - 4
    for (const r of rows) {
      this.ensure(7)
      d.setFont('helvetica', 'normal')
      d.setFontSize(8.5)
      d.setTextColor(...INK)
      d.text(clean(r.label), this.margin, this.y + 3.2, { maxWidth: labelW - 2 })
      d.setFillColor(241, 245, 249)
      d.roundedRect(this.margin + labelW, this.y, barW, 4, 1, 1, 'F')
      const fill = Math.max(0, Math.min(1, r.share)) * barW
      if (fill > 0.5) {
        d.setFillColor(...(r.color ?? primaryRgb()))
        d.roundedRect(this.margin + labelW, this.y, fill, 4, 1, 1, 'F')
      }
      d.setFont('helvetica', 'bold')
      d.text(clean(r.value), this.width - this.margin, this.y + 3.2, { align: 'right' })
      this.y += 6.5
    }
    this.y += 2
  }

  table(head: string[], body: (string | number | null | undefined)[][], opts: { align?: ('left' | 'right' | 'center')[]; foot?: (string | number)[]; fontSize?: number } = {}) {
    this.ensure(20)
    const columnStyles = Object.fromEntries((opts.align ?? []).map((a, i) => [i, { halign: a }]))
    autoTable(this.doc, {
      startY: this.y,
      margin: { left: this.margin, right: this.margin, top: 18, bottom: 18 },
      head: [head.map(clean)],
      body: body.map((r) => r.map((c) => clean(c))) as RowInput[],
      foot: opts.foot ? [opts.foot.map(clean)] : undefined,
      theme: 'grid',
      styles: { font: 'helvetica', fontSize: opts.fontSize ?? 8, cellPadding: 1.8, textColor: INK, lineColor: LINE, lineWidth: 0.2 },
      headStyles: { fillColor: primaryRgb(), textColor: [255, 255, 255], fontStyle: 'bold' },
      footStyles: { fillColor: CREAM, textColor: INK, fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [252, 250, 246] },
      columnStyles,
      // Totals line up with the numbers above them.
      didParseCell: (c) => {
        const a = c.section === 'foot' && opts.align?.[c.column.index]
        if (a) c.cell.styles.halign = a
      },
    })
    this.y = (this.doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 6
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

  /** The student's picture with the name beside it. */
  person(img: string, name: string, line: string) {
    const d = this.doc
    this.ensure(32)
    d.addImage(img, 'JPEG', this.margin, this.y - 2, 27, 27)
    d.setDrawColor(...LINE)
    d.rect(this.margin, this.y - 2, 27, 27)
    d.setFont('helvetica', 'bold')
    d.setFontSize(14)
    d.setTextColor(...INK)
    d.text(d.splitTextToSize(clean(name), this.width - this.margin * 2 - 34).slice(0, 2), this.margin + 33, this.y + 9)
    d.setFont('helvetica', 'normal')
    d.setFontSize(9.5)
    d.setTextColor(...MUTED)
    d.text(clean(line), this.margin + 33, this.y + 22)
    this.y += 30
  }

  checkbox(checked: boolean, text: string) {
    const d = this.doc
    const lines = d.splitTextToSize(clean(text), this.width - this.margin * 2 - 8)
    this.ensure(lines.length * 4.5 + 3)
    d.setDrawColor(...INK)
    d.setLineWidth(0.3)
    d.rect(this.margin, this.y, 3.6, 3.6)
    if (checked) {
      d.setDrawColor(...primaryRgb())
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
    const lines = d.splitTextToSize(clean(text), this.width - this.margin * 2)
    this.ensure(lines.length * 4.5)
    d.setFont('helvetica', 'normal')
    d.setFontSize(size)
    d.setTextColor(...MUTED)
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
  pdf.section(`1. ${t('form.s1')}`)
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
    pdf.section(`${nums.pickup}. ${t('form.s2')}`)
    pdf.fields([
      ...ask('pickupName', t('form.pickupName'), s.pickup_name),
      ...ask('pickupRelation', t('form.pickupRelation'), s.pickup_relation),
      ...ask('pickupPhone', t('form.pickupPhone'), s.pickup_phone),
      ...ask(modes.emergencyContactName === 'off' ? 'emergencyContactPhone' : 'emergencyContactName', t('form.emergencyName'), [s.emergency_contact_name, s.emergency_contact_phone].filter(Boolean).join('  -  ')),
      ...added('pickup'),
    ])
  }

  if (nums.learning) {
    pdf.section(`${nums.learning}. ${t('form.s3')}`)
    pdf.fields([
      ...ask('quranLevel', t('form.quranLevel'), s.quran_level),
      ...ask('currentSurahs', t('form.currentSurahs'), s.current_surahs),
      ...ask('canReadQuran', t('form.canReadQuran'), s.can_read_quran === null ? null : yesNo(s.can_read_quran)),
      ...added('learning'),
    ])
  }

  if (nums.character) {
    pdf.section(`${nums.character}. ${t('form.s4')}`)
    pdf.fields([
      ...ask('temperament', t('form.temperament'), (s.temperament ?? []).map((k) => t(`form.temp.${k}` as TKey)).join(', ')),
      ...ask('likes', t('form.likes'), s.likes),
      ...ask('dislikes', t('form.dislikes'), s.dislikes),
      ...added('character'),
    ])
  }

  if (nums.health) {
    pdf.section(`${nums.health}. ${t('form.s5')}`)
    pdf.fields([
      ...ask('medicalNotes', t('form.illness'), s.medical_notes),
      ...ask('regularMedication', t('form.medication'), s.regular_medication),
      ...ask('thingsToAvoid', t('form.avoid'), s.things_to_avoid),
      ...ask('allergies', t('form.allergies'), s.allergies),
      ...added('health'),
    ])
  }

  if (nums.other) {
    pdf.section(`${nums.other}. ${t('form.s6')}`)
    if (modes.notes !== 'off' || s.notes) pdf.paragraph(s.notes || '-', 9.5)
    pdf.fields(added('other'))
  }

  if (s.feePlan) {
    const p = s.feePlan
    pdf.section(t('form.s8'))
    const rows: (string | number)[][] = [[t('enroll.tuition'), t('enroll.mandatory'), p.tuitionAmount === 0 ? t('enroll.free') : money(p.tuitionAmount, cur)]]
    rows.push([t('enroll.bus'), p.busEnabled ? t('common.yes') : t('common.no'), p.busEnabled ? money(p.busAmount, cur) : '-'])
    rows.push([t('enroll.food'), p.foodEnabled ? t('common.yes') : t('common.no'), p.foodEnabled ? money(p.foodAmount, cur) : '-'])
    if (p.discountType !== 'none') rows.push([t('enroll.discount'), p.discountReason ?? '', p.discountType === 'percent' ? `${p.discountValue}%` : money(p.discountValue, cur)])
    if (p.overrideTotal !== null) rows.push([t('enroll.override'), '', p.overrideTotal === 0 ? t('enroll.free') : money(p.overrideTotal, cur)])
    pdf.table(['', '', t('fees.amount')], rows, { align: ['left', 'left', 'right'], fontSize: 9 })
  }

  if (nums.consent) {
    pdf.section(`${nums.consent}. ${t('form.s7')}`)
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
