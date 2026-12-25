import { accentShades, primaryShades, type Shades } from '@shared/brand'
import { serverUrl } from './app'
import { DEFAULT_SCHOOL_CODE } from '@shared/schools'

/** What a device remembers about its school, so the sign-in page already shows it next time. */
export interface Brand {
  code: string
  name: string
  nameAr: string
  color: string | null
  accent: string | null
  logo: string | null
}
const KEY = 'itq_school'
const ITQAAN: Brand = { code: DEFAULT_SCHOOL_CODE, name: 'Itqaan Academy', nameAr: 'أكاديمية إتقان', color: null, accent: null, logo: null }

/** The school on screen. Also read by the PDF and Excel makers, which are not React components. */
export let brand: Brand = ITQAAN
export const isDefaultSchool = () => brand.code === DEFAULT_SCHOOL_CODE
export const logoUrl = () => (brand.logo && serverUrl(brand.logo)) ?? (isDefaultSchool() ? '/logo.jpg' : initialsLogo())

/** A plain badge with the school's initials, until the owner uploads a logo. */
function initialsLogo(): string {
  const letters = brand.name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('').replace(/[<>&"]/g, '')
  const c = primaryRgb().join(',')
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="240"><rect width="240" height="240" fill="rgb(${c})"/><text x="120" y="124" font-family="Arial,sans-serif" font-size="96" font-weight="700" fill="#fff" text-anchor="middle" dominant-baseline="middle">${letters}</text></svg>`
  return `data:image/svg+xml,${encodeURIComponent(svg)}`
}

const ITQAAN_PRIMARY: [number, number, number] = [105, 45, 64]
const ITQAAN_DARK: [number, number, number] = [52, 18, 29]
export const primaryRgb = () => (brand.color ? primaryShades(brand.color)[800] : ITQAAN_PRIMARY)
export const primaryDarkRgb = () => (brand.color ? primaryShades(brand.color)[950] : ITQAAN_DARK)
export const accentRgb = (): [number, number, number] => (brand.accent ? accentShades(brand.accent)[600] : [217, 119, 6])

function setShades(name: string, shades: Shades | null, keys: number[]) {
  const s = document.documentElement.style
  for (const k of keys) shades ? s.setProperty(`--${name}-${k}`, shades[k].join(' ')) : s.removeProperty(`--${name}-${k}`)
}

/** Puts a school's colours, name and icon on the page. Without its own colours the original look stays. */
export function applyBrand(b: Brand | null) {
  brand = b ?? ITQAAN
  setShades('primary', brand.color ? primaryShades(brand.color) : null, [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950])
  setShades('accent', brand.accent ? accentShades(brand.accent) : null, [50, 100, 200, 300, 400, 500, 600, 700, 800])
  document.title = `${brand.name} — Nidaamka Maamulka`
  document.querySelectorAll<HTMLLinkElement>('link[rel="icon"], link[rel="apple-touch-icon"]').forEach((l) => { l.href = logoUrl() })
  try {
    if (isDefaultSchool() && !brand.color && !brand.accent && !brand.logo) localStorage.removeItem(KEY)
    else localStorage.setItem(KEY, JSON.stringify(brand))
  } catch {
    /* storage unavailable */
  }
}

/** Before anything is drawn: the look this device used last. */
export function restoreBrand() {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) applyBrand(JSON.parse(raw) as Brand)
  } catch {
    /* damaged or unavailable: keep the original look */
  }
}
