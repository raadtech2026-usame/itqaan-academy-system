/**
 * Validated categorical palette for charts & status marks (light surface):
 * burgundy, amber, green, blue — passes lightness, chroma, CVD-separation and
 * contrast checks. Status colours always ship with an icon + label, never colour alone.
 */
export const SERIES = { s1: '#94445e', s2: '#d97706', s3: '#16936b', s4: '#3b82f6' } as const
export const STATUS_COLORS = { present: SERIES.s3, late: SERIES.s2, absent: SERIES.s1, excused: SERIES.s4 } as const
