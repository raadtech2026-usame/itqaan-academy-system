import { z } from 'zod'
import { WEBSITE_ICONS, mediaId } from '../../../../shared/website.js'

// ───────────── Content schema (mirrors WebsiteContent in shared/website.ts) ─────────────

const s = (max = 300) => z.string().trim().max(max)
const long = s(3000)
/** Picture or video: a website path ("/images/x.jpg"), an uploaded file ("media:12"), an https URL or nothing. */
const image = z
  .string()
  .trim()
  .max(500)
  .refine((v) => v === '' || /^\/[\w\-./]+$/.test(v) || mediaId(v) !== null || /^https:\/\/\S+$/.test(v), 'Invalid image')
const icon = z.enum(WEBSITE_ICONS)
const list = <T extends z.ZodTypeAny>(item: T, max = 40) => z.array(item).max(max)
const head = { visible: z.boolean(), badge: s(), title: s(), intro: long }

export const websiteSchema = z.object({
  seo: z.object({ title: s(160) }),
  brand: z.object({ name: s(80), nameAr: s(80), tagline: s(120) }),
  contact: z.object({
    phone: s(40),
    phoneAlt: s(40),
    whatsapp: s(40),
    email: z.union([z.literal(''), z.string().trim().email().max(120)]),
    address: s(200),
    area: s(120),
    city: s(120),
    hours: s(80),
    days: s(80),
    busArea: s(120),
    mapUrl: z.union([z.literal(''), z.string().trim().url().max(500)]),
  }),
  topBar: z.object({ badge: s(120), note: s(200) }),
  hero: z.object({
    badge: s(),
    title: s(400),
    description: long,
    image,
    imageCaption: s(),
    imageCaptionSub: s(),
    video: image,
    stats: list(z.object({ value: s(40), label: s(80) }), 6),
  }),
  about: z.object({
    visible: z.boolean(),
    badge: s(),
    title: s(),
    paragraphs: list(long, 10),
    points: list(z.object({ title: s(), text: s(500) }), 12),
    image,
    imageCaption: s(),
  }),
  pillars: z.object({ ...head, items: list(z.object({ title: s(), subtitle: s(), description: long, badge: s(), icon }), 12) }),
  curriculum: z.object({
    ...head,
    items: list(z.object({ title: s(), desc: long, highlights: list(s(), 12), icon }), 16),
  }),
  methods: z.object({
    ...head,
    items: list(z.object({ title: s(), desc: long, tag: s(), icon }), 12),
    image,
    imageCaption: s(),
    imageTag: s(),
  }),
  programs: z.object({
    ...head,
    items: list(z.object({ age: s(80), stage: s(), subjects: list(s(), 20), summary: long, goals: list(s(500), 20) }), 12),
    services: list(z.object({ label: s(80), value: s(160) }), 12),
  }),
  schedule: z.object({
    ...head,
    items: list(z.object({ time: s(80), period: s(80), activity: s(), desc: long, badge: s(), icon }), 24),
  }),
  safety: z.object({
    ...head,
    items: list(z.object({ title: s(), desc: long, icon }), 16),
    image,
    imageCaption: s(),
    imageCaptionSub: s(),
  }),
  rules: z.object({ ...head, items: list(z.object({ title: s(), text: long }), 40) }),
  teachers: z.object({
    ...head,
    items: list(z.object({ name: s(120), role: s(120), experience: s(120), desc: long, specialty: s(160), photo: image }), 40),
  }),
  gallery: z.object({ ...head, items: list(z.object({ image, caption: s() }), 60) }),
  enrollment: z.object({
    ...head,
    steps: list(z.object({ title: s(), text: s(500) }), 10),
    services: list(s(300), 20),
  }),
  faq: z.object({ ...head, items: list(z.object({ q: s(400), a: long }), 40) }),
  contactSection: z.object({ badge: s(), title: s(), intro: long }),
  footer: z.object({ about: long, quote: s(300), bottomLine: s(300) }),
})
