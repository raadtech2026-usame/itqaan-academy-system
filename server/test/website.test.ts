import { describe, expect, it } from 'vitest'
import { WEBSITE_DEFAULTS, mediaId, mergeWebsite } from '../../shared/website.js'
import { websiteSchema } from '../src/modules/website/schema.js'

describe('website content', () => {
  it('the defaults pass the save schema unchanged', () => {
    expect(websiteSchema.parse(WEBSITE_DEFAULTS)).toEqual(WEBSITE_DEFAULTS)
  })

  it('fills anything missing from the defaults and drops unknown keys', () => {
    const merged = mergeWebsite({ hero: { title: 'New title', bogus: 1 }, extra: true, contact: { phone: 42 } })
    expect(merged.hero.title).toBe('New title')
    expect(merged.hero.description).toBe(WEBSITE_DEFAULTS.hero.description)
    expect(merged.contact.phone).toBe(WEBSITE_DEFAULTS.contact.phone) // wrong type ignored
    expect((merged.hero as Record<string, unknown>).bogus).toBeUndefined()
    expect((merged as unknown as Record<string, unknown>).extra).toBeUndefined()
    expect(mergeWebsite(null)).toEqual(WEBSITE_DEFAULTS)
  })

  it('stored lists replace the default lists', () => {
    const merged = mergeWebsite({ faq: { items: [{ q: 'Q', a: 'A' }] } })
    expect(merged.faq.items).toEqual([{ q: 'Q', a: 'A' }])
  })

  it('accepts uploaded, site and https pictures but nothing else', () => {
    const ok = (image: string) => websiteSchema.shape.about.shape.image.safeParse(image).success
    expect(ok('media:12')).toBe(true)
    expect(ok('/images/a.jpg')).toBe(true)
    expect(ok('https://example.com/a.jpg')).toBe(true)
    expect(ok('')).toBe(true)
    expect(ok('javascript:alert(1)')).toBe(false)
    expect(ok('http://example.com/a.jpg')).toBe(false)
    expect(mediaId('media:7')).toBe(7)
    expect(mediaId('/images/x.jpg')).toBeNull()
  })
})
