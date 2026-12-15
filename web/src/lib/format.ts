import type { Lang } from './i18n'

export function money(n: number | null | undefined, currency = 'USD') {
  const v = Number(n ?? 0)
  try {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency, minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v)
  } catch {
    return `${currency} ${v.toFixed(2)}`
  }
}

/** Compact money for axis ticks: $1.2k */
export function moneyShort(n: number, currency = 'USD') {
  const symbol = currency === 'USD' ? '$' : `${currency} `
  if (Math.abs(n) >= 1000) return `${symbol}${(n / 1000).toFixed(n % 1000 === 0 ? 0 : 1)}k`
  return `${symbol}${Math.round(n)}`
}

const SO_MONTHS = ['Jan', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Lul', 'Ogo', 'Seb', 'Okt', 'Nof', 'Dis']
const EN_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

export function date(iso: string | null | undefined, lang: Lang = 'so') {
  if (!iso) return '—'
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number)
  const months = lang === 'so' ? SO_MONTHS : EN_MONTHS
  return `${d} ${months[m - 1]} ${y}`
}

export function shortDate(iso: string, lang: Lang = 'so') {
  const [, m, d] = iso.slice(0, 10).split('-').map(Number)
  return `${d} ${(lang === 'so' ? SO_MONTHS : EN_MONTHS)[m - 1]}`
}

export function periodLabel(period: string, lang: Lang = 'so') {
  const m = /^(\d{4})-(\d{2})$/.exec(period)
  if (m) return `${(lang === 'so' ? SO_MONTHS : EN_MONTHS)[Number(m[2]) - 1]} ${m[1]}`
  const t = /^(\d{4})-T(\d)$/.exec(period)
  if (t) return `${lang === 'so' ? 'Termiska' : 'Term'} ${t[2]} · ${t[1]}`
  return period
}

export function dateTime(iso: string | null | undefined, lang: Lang = 'so') {
  if (!iso) return '—'
  const d = new Date(iso)
  return `${date(new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString(), lang)} · ${d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
}

export function relativeTime(iso: string, lang: Lang = 'so') {
  const diff = (Date.now() - new Date(iso).getTime()) / 1000
  const rtf = new Intl.RelativeTimeFormat(lang === 'so' ? 'en' : 'en', { numeric: 'auto' })
  if (diff < 60) return lang === 'so' ? 'hadda' : 'just now'
  if (diff < 3600) return lang === 'so' ? `${Math.floor(diff / 60)} daqiiqo kahor` : rtf.format(-Math.floor(diff / 60), 'minute')
  if (diff < 86400) return lang === 'so' ? `${Math.floor(diff / 3600)} saac kahor` : rtf.format(-Math.floor(diff / 3600), 'hour')
  return lang === 'so' ? `${Math.floor(diff / 86400)} maalin kahor` : rtf.format(-Math.floor(diff / 86400), 'day')
}

export function ageFrom(dob: string | null | undefined) {
  if (!dob) return null
  const b = new Date(`${dob}T00:00:00`)
  const now = new Date()
  let a = now.getFullYear() - b.getFullYear()
  if (now.getMonth() < b.getMonth() || (now.getMonth() === b.getMonth() && now.getDate() < b.getDate())) a--
  return a
}

/** Today's date (YYYY-MM-DD) in Africa/Mogadishu, matching the server. */
export function todayISO() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Mogadishu', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
}

export function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join('')
}

export function downloadCsv(filename: string, rows: (string | number | null | undefined)[][]) {
  const csv = rows
    .map((r) => r.map((c) => (c === null || c === undefined ? '' : `"${String(c).replaceAll('"', '""')}"`)).join(','))
    .join('\r\n')
  const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
