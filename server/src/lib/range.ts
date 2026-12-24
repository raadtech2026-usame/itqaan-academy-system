/**
 * Parses a single "Range: bytes=…" header for a file of `size` bytes (end is inclusive).
 * null = send the whole file (no, malformed or multi-part range), 'invalid' = 416.
 * Browsers, Safari above all, need ranges to play and seek a video.
 */
export function parseByteRange(header: string | undefined, size: number): { start: number; end: number } | 'invalid' | null {
  const m = /^bytes=(\d*)-(\d*)$/.exec(header?.trim() ?? '')
  if (!m || (!m[1] && !m[2])) return null
  if (!m[1]) {
    const last = Number(m[2])
    return last === 0 ? 'invalid' : { start: Math.max(0, size - last), end: size - 1 }
  }
  const start = Number(m[1])
  const end = m[2] ? Math.min(Number(m[2]), size - 1) : size - 1
  if (m[2] && Number(m[2]) < start) return null
  return start >= size ? 'invalid' : { start, end }
}
