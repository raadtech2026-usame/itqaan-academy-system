import { describe, expect, it } from 'vitest'
import { WEBSITE_DEFAULTS, mediaId, mergeWebsite } from '../../shared/website.js'
import { parseByteRange } from '../src/lib/range.js'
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

  it('the hero video can be the site video, an upload or nothing, and older saved content gets the default', () => {
    const ok = (video: string) => websiteSchema.shape.hero.shape.video.safeParse(video).success
    expect(ok('/videos/hero.mp4')).toBe(true)
    expect(ok('media:3')).toBe(true)
    expect(ok('')).toBe(true)
    expect(ok('javascript:alert(1)')).toBe(false)
    expect(mergeWebsite({ hero: { title: 'Saved before videos existed' } }).hero.video).toBe('/videos/hero.mp4')
    expect(mergeWebsite({ hero: { video: '' } }).hero.video).toBe('')
  })
})

describe('parseByteRange', () => {
  it('reads the forms browsers send', () => {
    expect(parseByteRange('bytes=0-', 100)).toEqual({ start: 0, end: 99 })
    expect(parseByteRange('bytes=0-1', 100)).toEqual({ start: 0, end: 1 })
    expect(parseByteRange('bytes=90-500', 100)).toEqual({ start: 90, end: 99 })
    expect(parseByteRange('bytes=-10', 100)).toEqual({ start: 90, end: 99 })
  })
  it('sends everything without a usable range and rejects one past the end', () => {
    for (const h of [undefined, '', 'bytes=-', 'bytes=5-2', 'bytes=0-1,5-6', 'items=0-1']) expect(parseByteRange(h, 100)).toBeNull()
    expect(parseByteRange('bytes=100-', 100)).toBe('invalid')
    expect(parseByteRange('bytes=-0', 100)).toBe('invalid')
  })
})
