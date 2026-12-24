/** Turns one school colour into the full set of shades the screens use. Values are "r g b" for CSS variables. */
type Rgb = [number, number, number]
const parse = (hex: string): Rgb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb
const mix = (a: Rgb, b: Rgb, t: number): Rgb => a.map((x, i) => Math.round(x * t + b[i] * (1 - t))) as Rgb
const WHITE: Rgb = [255, 255, 255]
const BLACK: Rgb = [0, 0, 0]

function luminance(c: Rgb): number {
  const [r, g, b] = c.map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4 })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
export const contrastOnWhite = (c: Rgb) => 1.05 / (luminance(c) + 0.05)
/** Darkens a colour until white text on it (or it on white) is easy to read. */
function readable(c: Rgb, min: number): Rgb {
  let out = c
  while (contrastOnWhite(out) < min) out = mix(out, BLACK, 0.95)
  return out
}

export type Shades = Record<number, Rgb>
export function primaryShades(hex: string): Shades {
  const base = readable(parse(hex), 6)
  const tint = (t: number) => mix(base, WHITE, t)
  return {
    50: tint(0.05), 100: tint(0.1), 200: tint(0.19), 300: tint(0.35), 400: tint(0.53), 500: tint(0.7),
    600: tint(0.84), 700: tint(0.93), 800: base, 900: mix(base, BLACK, 0.84), 950: mix(base, BLACK, 0.5),
  }
}
export function accentShades(hex: string): Shades {
  const base = parse(hex)
  const tint = (t: number) => mix(base, WHITE, t)
  return {
    50: tint(0.05), 100: tint(0.12), 200: tint(0.28), 300: tint(0.5), 400: tint(0.78), 500: base,
    600: readable(base, 3.2), 700: readable(base, 5), 800: readable(base, 7),
  }
}
