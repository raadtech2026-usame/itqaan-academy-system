import {
  ArrowDown,
  ArrowUp,
  BedDouble,
  BookOpen,
  Bus,
  CalendarClock,
  Check,
  CheckCircle2,
  Clock,
  Coffee,
  ExternalLink,
  Eye,
  Gamepad2,
  Globe,
  GraduationCap,
  Heart,
  HelpCircle,
  ImageIcon,
  Images,
  Info,
  LayoutTemplate,
  ListChecks,
  Moon,
  Pencil,
  Phone,
  Plus,
  RotateCcw,
  Save,
  ShieldCheck,
  Sparkles,
  Star,
  Sun,
  Sunrise,
  Trash2,
  Upload,
  UserPlus,
  Users,
  Utensils,
  Video,
  Volume2,
  type LucideIcon,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { VIDEO_MAX_BYTES, WEBSITE_DEFAULTS, WEBSITE_ICONS, mediaId, type WebsiteContent, type WebsiteIcon } from '@shared/website'
import { Alert, Button, Card, ErrorState, Field, Modal, PageHeader, Spinner, Switch } from '../components/ui'
import { api, ApiError } from '../lib/api'
import { authHeaders, serverUrl } from '../lib/app'
import { useApi } from '../lib/hooks'
import { useT } from '../lib/i18n'
import { useToast } from '../lib/toast'

export const SITE_URL = 'https://itqaanacademy.com'

/** Where a stored picture or video reference can be shown from inside the system. */
export function imageUrl(ref: string): string {
  if (!ref) return ''
  const id = mediaId(ref)
  if (id !== null) return serverUrl(`/api/public/media/${id}`)
  if (ref.startsWith('/')) return `${SITE_URL}${ref}`
  return ref
}

const ICONS: Record<WebsiteIcon, LucideIcon> = {
  book: BookOpen,
  heart: Heart,
  graduation: GraduationCap,
  sparkles: Sparkles,
  volume: Volume2,
  eye: Eye,
  gamepad: Gamepad2,
  sunrise: Sunrise,
  coffee: Coffee,
  bed: BedDouble,
  bus: Bus,
  utensils: Utensils,
  shield: ShieldCheck,
  clock: Clock,
  star: Star,
  users: Users,
  check: CheckCircle2,
  moon: Moon,
  sun: Sun,
  pencil: Pencil,
}

// ───────────── Form description ─────────────

type L = [so: string, en: string]
type FieldDef =
  | { k: string; label: L; type: 'text' | 'textarea'; hint?: L; placeholder?: string }
  | { k: string; label: L; type: 'image' | 'video' | 'icon' | 'bool'; hint?: L }
  | { k: string; label: L; type: 'strings'; hint?: L; addLabel: L }
  | { k: string; label: L; type: 'list'; hint?: L; fields: FieldDef[]; titleKey: string; addLabel: L; newItem: Record<string, unknown> }

interface SectionDef {
  id: string
  label: L
  icon: LucideIcon
  /** Top-level content keys this section edits (for "reset to default"). */
  roots: (keyof WebsiteContent)[]
  /** Key of the section's visible flag, when it can be hidden. */
  visibleKey?: string
  /** Anchor on the website, for "view on website". */
  anchor?: string
  fields: FieldDef[]
}

const STAR_HINT: L = ['Erayada aad *xiddigo* geliso midab ayaa hoostooda ka muuqanaya.', 'Words you wrap in *stars* get a coloured highlight.']

const head = (root: string): FieldDef[] => [
  { k: `${root}.badge`, label: ['Calaamadda yar (kor)', 'Small label (top)'], type: 'text' },
  { k: `${root}.title`, label: ['Cinwaanka', 'Heading'], type: 'text', hint: STAR_HINT },
  { k: `${root}.intro`, label: ['Qoraalka hordhaca', 'Intro text'], type: 'textarea' },
]

const SECTIONS: SectionDef[] = [
  {
    id: 'general',
    label: ['Guud & xiriirka', 'General & contact'],
    icon: Phone,
    roots: ['brand', 'seo', 'contact', 'topBar', 'contactSection', 'footer'],
    anchor: 'contact',
    fields: [
      { k: 'brand.name', label: ['Magaca akadeemiyadda', 'Academy name'], type: 'text' },
      { k: 'brand.nameAr', label: ['Magaca Carabiga', 'Arabic name'], type: 'text' },
      { k: 'brand.tagline', label: ['Magaca hoose (footer)', 'Sub-name (footer)'], type: 'text' },
      { k: 'seo.title', label: ['Cinwaanka tab-ka browser-ka', 'Browser tab title'], type: 'text' },
      { k: 'contact.phone', label: ['Telefoonka koowaad', 'Main phone'], type: 'text', placeholder: '+252 61X XXX XXX' },
      { k: 'contact.phoneAlt', label: ['Telefoonka labaad', 'Second phone'], type: 'text' },
      {
        k: 'contact.whatsapp',
        label: ['Lambarka WhatsApp', 'WhatsApp number'],
        type: 'text',
        hint: ['Foomka diiwaangelinta iyo badhamada WhatsApp halkan ayay u diraan.', 'The enrollment form and WhatsApp buttons send here.'],
      },
      { k: 'contact.email', label: ['Iimaylka (ikhtiyaari)', 'Email (optional)'], type: 'text' },
      { k: 'contact.address', label: ['Cinwaanka buuxa', 'Full address'], type: 'text' },
      { k: 'contact.area', label: ['Xaafadda', 'Area'], type: 'text' },
      { k: 'contact.city', label: ['Magaalada & dalka', 'City & country'], type: 'text' },
      { k: 'contact.hours', label: ['Saacadaha shaqada', 'Opening hours'], type: 'text' },
      { k: 'contact.days', label: ['Maalmaha shaqada', 'Working days'], type: 'text' },
      { k: 'contact.busArea', label: ['Meelaha baska gaaro', 'Bus service area'], type: 'text' },
      {
        k: 'contact.mapUrl',
        label: ['Xiriirka khariidadda (Google Maps)', 'Map link (Google Maps)'],
        type: 'text',
        placeholder: 'https://maps.google.com/…',
        hint: ['Hadii aad geliso, badhan "Khariidadda" ayaa ka muuqanaya xiriirka.', 'When set, a "Map" button appears in the contact section.'],
      },
      { k: 'topBar.badge', label: ['Bar-sare: ogeysiiska cagaaran', 'Top bar: green notice'], type: 'text' },
      { k: 'topBar.note', label: ['Bar-sare: qoraalka dhinaca', 'Top bar: side text'], type: 'text' },
      ...head('contactSection'),
      { k: 'footer.about', label: ['Footer: qoraalka ku saabsan', 'Footer: about text'], type: 'textarea' },
      { k: 'footer.quote', label: ['Footer: oraahda', 'Footer: quote'], type: 'text' },
      { k: 'footer.bottomLine', label: ['Footer: xariiqda hoose', 'Footer: bottom line'], type: 'text' },
    ],
  },
  {
    id: 'hero',
    label: ['Bogga hore (Hero)', 'Hero'],
    icon: LayoutTemplate,
    roots: ['hero'],
    anchor: 'home',
    fields: [
      { k: 'hero.badge', label: ['Calaamadda yar (kor)', 'Small label (top)'], type: 'text' },
      {
        k: 'hero.title',
        label: ['Cinwaanka weyn', 'Main heading'],
        type: 'textarea',
        hint: ['Eray ku dhex qor *xiddigo* si uu midab u yeesho, tusaale: *Aqoon*.', 'Wrap a word in *stars* to colour it, e.g. *Aqoon*.'],
      },
      { k: 'hero.description', label: ['Qoraalka hoose', 'Description'], type: 'textarea' },
      { k: 'hero.image', label: ['Sawirka weyn', 'Main picture'], type: 'image' },
      {
        k: 'hero.video',
        label: ['Video-ga', 'Video'],
        type: 'video',
        hint: [
          'Video-gu wuxuu ka muuqdaa bogga hore isagoo aamusan; booqduhu codka wuu shidi karaa. Hadii aad ka saarto, meeshiisu way qarsoomaysaa.',
          'Plays muted at the top of the website; visitors can turn the sound on. Remove it to hide the video.',
        ],
      },
      { k: 'hero.imageCaption', label: ['Qoraalka sawirka', 'Picture caption'], type: 'text' },
      { k: 'hero.imageCaptionSub', label: ['Qoraalka sawirka (hoose)', 'Picture caption (small)'], type: 'text' },
      {
        k: 'hero.stats',
        label: ['Tirooyinka (3 sanduuq)', 'Figures (3 boxes)'],
        type: 'list',
        titleKey: 'value',
        addLabel: ['Ku dar sanduuq', 'Add box'],
        newItem: { value: '', label: '' },
        fields: [
          { k: 'value', label: ['Qiimaha', 'Value'], type: 'text' },
          { k: 'label', label: ['Sharaxaad', 'Label'], type: 'text' },
        ],
      },
    ],
  },
  {
    id: 'about',
    label: ['Nagu saabsan', 'About'],
    icon: Info,
    roots: ['about'],
    visibleKey: 'about.visible',
    anchor: 'about',
    fields: [
      { k: 'about.badge', label: ['Calaamadda yar (kor)', 'Small label (top)'], type: 'text' },
      { k: 'about.title', label: ['Cinwaanka', 'Heading'], type: 'text', hint: STAR_HINT },
      { k: 'about.paragraphs', label: ['Faqradaha', 'Paragraphs'], type: 'strings', addLabel: ['Ku dar faqrad', 'Add paragraph'] },
      {
        k: 'about.points',
        label: ['Qodobbada (sanduuqyada)', 'Points (boxes)'],
        type: 'list',
        titleKey: 'title',
        addLabel: ['Ku dar qodob', 'Add point'],
        newItem: { title: '', text: '' },
        fields: [
          { k: 'title', label: ['Cinwaan (qoraal adag)', 'Title (bold)'], type: 'text' },
          { k: 'text', label: ['Qoraalka', 'Text'], type: 'text' },
        ],
      },
      { k: 'about.image', label: ['Sawirka', 'Picture'], type: 'image' },
      { k: 'about.imageCaption', label: ['Qoraalka sawirka', 'Picture caption'], type: 'text' },
    ],
  },
  {
    id: 'pillars',
    label: ['Saddexda tiir', 'Three pillars'],
    icon: Star,
    roots: ['pillars'],
    visibleKey: 'pillars.visible',
    anchor: 'education',
    fields: [
      ...head('pillars'),
      {
        k: 'pillars.items',
        label: ['Tiirarka', 'Pillars'],
        type: 'list',
        titleKey: 'title',
        addLabel: ['Ku dar tiir', 'Add pillar'],
        newItem: { title: '', subtitle: '', description: '', badge: '', icon: 'star' },
        fields: [
          { k: 'title', label: ['Magaca', 'Name'], type: 'text' },
          { k: 'subtitle', label: ['Cinwaan hoose', 'Subtitle'], type: 'text' },
          { k: 'description', label: ['Sharaxaad', 'Description'], type: 'textarea' },
          { k: 'badge', label: ['Calaamad', 'Badge'], type: 'text' },
          { k: 'icon', label: ['Astaanta', 'Icon'], type: 'icon' },
        ],
      },
    ],
  },
  {
    id: 'curriculum',
    label: ['Waxa la barto', 'What children learn'],
    icon: BookOpen,
    roots: ['curriculum'],
    visibleKey: 'curriculum.visible',
    fields: [
      ...head('curriculum'),
      {
        k: 'curriculum.items',
        label: ['Maaddooyinka', 'Subjects'],
        type: 'list',
        titleKey: 'title',
        addLabel: ['Ku dar maaddo', 'Add subject'],
        newItem: { title: '', desc: '', highlights: [], icon: 'book' },
        fields: [
          { k: 'title', label: ['Magaca', 'Name'], type: 'text' },
          { k: 'desc', label: ['Sharaxaad', 'Description'], type: 'textarea' },
          { k: 'highlights', label: ['Qodobbada', 'Highlights'], type: 'strings', addLabel: ['Ku dar qodob', 'Add highlight'] },
          { k: 'icon', label: ['Astaanta', 'Icon'], type: 'icon' },
        ],
      },
    ],
  },
  {
    id: 'methods',
    label: ['Habka waxbaridda', 'Teaching methods'],
    icon: Sparkles,
    roots: ['methods'],
    visibleKey: 'methods.visible',
    fields: [
      ...head('methods'),
      {
        k: 'methods.items',
        label: ['Hababka', 'Methods'],
        type: 'list',
        titleKey: 'title',
        addLabel: ['Ku dar hab', 'Add method'],
        newItem: { title: '', desc: '', tag: '', icon: 'sparkles' },
        fields: [
          { k: 'title', label: ['Magaca', 'Name'], type: 'text' },
          { k: 'desc', label: ['Sharaxaad', 'Description'], type: 'textarea' },
          { k: 'tag', label: ['Calaamad', 'Tag'], type: 'text' },
          { k: 'icon', label: ['Astaanta', 'Icon'], type: 'icon' },
        ],
      },
      { k: 'methods.image', label: ['Sawirka', 'Picture'], type: 'image' },
      { k: 'methods.imageCaption', label: ['Qoraalka sawirka', 'Picture caption'], type: 'text' },
      { k: 'methods.imageTag', label: ['Calaamadda sawirka', 'Picture tag'], type: 'text' },
    ],
  },
  {
    id: 'programs',
    label: ['Barnaamijyada da’da', 'Age programmes'],
    icon: GraduationCap,
    roots: ['programs'],
    visibleKey: 'programs.visible',
    fields: [
      ...head('programs'),
      {
        k: 'programs.items',
        label: ['Heerarka da’da', 'Age levels'],
        type: 'list',
        titleKey: 'age',
        addLabel: ['Ku dar heer', 'Add level'],
        newItem: { age: '', stage: '', subjects: [], summary: '', goals: [] },
        fields: [
          { k: 'age', label: ['Da’da (badhanka)', 'Age (button)'], type: 'text', placeholder: "Da'da 3 – 6 Sano" },
          { k: 'stage', label: ['Heerka / fasalka', 'Stage / class'], type: 'text' },
          { k: 'summary', label: ['Sharaxaad', 'Summary'], type: 'textarea' },
          { k: 'subjects', label: ['Maaddooyinka', 'Subjects'], type: 'strings', addLabel: ['Ku dar maaddo', 'Add subject'] },
          { k: 'goals', label: ['Hadafyada', 'Goals'], type: 'strings', addLabel: ['Ku dar hadaf', 'Add goal'] },
        ],
      },
      {
        k: 'programs.services',
        label: ['Sanduuqa adeegyada (dhinaca)', 'Services box (side)'],
        type: 'list',
        titleKey: 'label',
        addLabel: ['Ku dar saf', 'Add row'],
        newItem: { label: '', value: '' },
        fields: [
          { k: 'label', label: ['Magaca', 'Label'], type: 'text' },
          { k: 'value', label: ['Qiimaha', 'Value'], type: 'text' },
        ],
      },
    ],
  },
  {
    id: 'schedule',
    label: ['Jadwalka maalinta', 'Daily schedule'],
    icon: CalendarClock,
    roots: ['schedule'],
    visibleKey: 'schedule.visible',
    anchor: 'schedule',
    fields: [
      ...head('schedule'),
      {
        k: 'schedule.items',
        label: ['Waqtiyada', 'Time slots'],
        type: 'list',
        titleKey: 'time',
        addLabel: ['Ku dar waqti', 'Add time slot'],
        newItem: { time: '', period: '', activity: '', desc: '', badge: '', icon: 'clock' },
        fields: [
          { k: 'time', label: ['Waqtiga', 'Time'], type: 'text', placeholder: '07:00 AM – 09:30 AM' },
          { k: 'period', label: ['Xilliga', 'Period'], type: 'text', placeholder: 'Subax' },
          { k: 'activity', label: ['Hawsha', 'Activity'], type: 'text' },
          { k: 'desc', label: ['Sharaxaad', 'Description'], type: 'textarea' },
          { k: 'badge', label: ['Calaamad (hoose)', 'Badge (bottom)'], type: 'text' },
          { k: 'icon', label: ['Astaanta', 'Icon'], type: 'icon' },
        ],
      },
    ],
  },
  {
    id: 'safety',
    label: ['Daryeelka & badbaadada', 'Care & safety'],
    icon: ShieldCheck,
    roots: ['safety'],
    visibleKey: 'safety.visible',
    anchor: 'safety',
    fields: [
      ...head('safety'),
      {
        k: 'safety.items',
        label: ['Adeegyada', 'Services'],
        type: 'list',
        titleKey: 'title',
        addLabel: ['Ku dar adeeg', 'Add service'],
        newItem: { title: '', desc: '', icon: 'shield' },
        fields: [
          { k: 'title', label: ['Magaca', 'Name'], type: 'text' },
          { k: 'desc', label: ['Sharaxaad', 'Description'], type: 'textarea' },
          { k: 'icon', label: ['Astaanta', 'Icon'], type: 'icon' },
        ],
      },
      { k: 'safety.image', label: ['Sawirka', 'Picture'], type: 'image' },
      { k: 'safety.imageCaption', label: ['Qoraalka sawirka', 'Picture caption'], type: 'text' },
      { k: 'safety.imageCaptionSub', label: ['Qoraalka sawirka (hoose)', 'Picture caption (small)'], type: 'text' },
    ],
  },
  {
    id: 'rules',
    label: ['Nidaamka & xeerarka', 'Rules & policies'],
    icon: ListChecks,
    roots: ['rules'],
    visibleKey: 'rules.visible',
    anchor: 'rules',
    fields: [
      ...head('rules'),
      {
        k: 'rules.items',
        label: ['Xeerarka', 'Rules'],
        type: 'list',
        titleKey: 'title',
        addLabel: ['Ku dar xeer', 'Add rule'],
        newItem: { title: '', text: '' },
        fields: [
          { k: 'title', label: ['Cinwaanka', 'Title'], type: 'text' },
          { k: 'text', label: ['Faahfaahin', 'Details'], type: 'textarea' },
        ],
      },
    ],
  },
  {
    id: 'teachers',
    label: ['Macallimiinta', 'Teachers'],
    icon: Users,
    roots: ['teachers'],
    visibleKey: 'teachers.visible',
    anchor: 'teachers',
    fields: [
      ...head('teachers'),
      {
        k: 'teachers.items',
        label: ['Macallimiinta', 'Teachers'],
        type: 'list',
        titleKey: 'name',
        addLabel: ['Ku dar macallin', 'Add teacher'],
        newItem: { name: '', role: '', experience: '', desc: '', specialty: '', photo: '' },
        fields: [
          { k: 'name', label: ['Magaca', 'Name'], type: 'text' },
          { k: 'role', label: ['Doorka', 'Role'], type: 'text' },
          { k: 'experience', label: ['Khibradda', 'Experience'], type: 'text' },
          { k: 'specialty', label: ['Takhasuska', 'Specialty'], type: 'text' },
          { k: 'desc', label: ['Sharaxaad', 'Description'], type: 'textarea' },
          {
            k: 'photo',
            label: ['Sawirka (ikhtiyaari)', 'Photo (optional)'],
            type: 'image',
            hint: ['Hadii aan sawir lagu darin, xarafka hore ee magaca ayaa muuqanaya.', 'Without a photo, the first letter of the name is shown.'],
          },
        ],
      },
    ],
  },
  {
    id: 'gallery',
    label: ['Sawirrada (gallery)', 'Gallery'],
    icon: Images,
    roots: ['gallery'],
    visibleKey: 'gallery.visible',
    anchor: 'gallery',
    fields: [
      ...head('gallery'),
      {
        k: 'gallery.items',
        label: ['Sawirrada', 'Pictures'],
        type: 'list',
        titleKey: 'caption',
        addLabel: ['Ku dar sawir', 'Add picture'],
        newItem: { image: '', caption: '' },
        fields: [
          { k: 'image', label: ['Sawirka', 'Picture'], type: 'image' },
          { k: 'caption', label: ['Qoraalka sawirka', 'Caption'], type: 'text' },
        ],
      },
    ],
  },
  {
    id: 'enrollment',
    label: ['Diiwaangelinta', 'Enrollment'],
    icon: UserPlus,
    roots: ['enrollment'],
    visibleKey: 'enrollment.visible',
    anchor: 'enrollment',
    fields: [
      ...head('enrollment'),
      {
        k: 'enrollment.steps',
        label: ['Tallaabooyinka', 'Steps'],
        type: 'list',
        titleKey: 'title',
        addLabel: ['Ku dar tallaabo', 'Add step'],
        newItem: { title: '', text: '' },
        fields: [
          { k: 'title', label: ['Cinwaanka', 'Title'], type: 'text' },
          { k: 'text', label: ['Qoraalka', 'Text'], type: 'text' },
        ],
      },
      { k: 'enrollment.services', label: ['Adeegyada ardaydu helaan', 'Services students get'], type: 'strings', addLabel: ['Ku dar adeeg', 'Add service'] },
    ],
  },
  {
    id: 'faq',
    label: ['Su’aalaha (FAQ)', 'FAQ'],
    icon: HelpCircle,
    roots: ['faq'],
    visibleKey: 'faq.visible',
    fields: [
      ...head('faq'),
      {
        k: 'faq.items',
        label: ['Su’aalaha', 'Questions'],
        type: 'list',
        titleKey: 'q',
        addLabel: ['Ku dar su’aal', 'Add question'],
        newItem: { q: '', a: '' },
        fields: [
          { k: 'q', label: ['Su’aasha', 'Question'], type: 'text' },
          { k: 'a', label: ['Jawaabta', 'Answer'], type: 'textarea' },
        ],
      },
    ],
  },
]

// ───────────── Path helpers ─────────────

type Obj = Record<string, unknown>
function getPath(obj: unknown, path: string): unknown {
  return path.split('.').reduce<unknown>((o, k) => (o as Obj | undefined)?.[k], obj)
}
function setPath<T>(obj: T, path: string, value: unknown): T {
  const copy = structuredClone(obj) as Obj
  const keys = path.split('.')
  let cur = copy
  for (const k of keys.slice(0, -1)) cur = cur[k] as Obj
  cur[keys[keys.length - 1]] = value
  return copy as T
}
function move<T>(arr: T[], from: number, to: number): T[] {
  const next = [...arr]
  const [x] = next.splice(from, 1)
  next.splice(to, 0, x)
  return next
}

// ───────────── Page ─────────────

export default function WebsitePage() {
  const { lang } = useT()
  const L = (l: L) => (lang === 'so' ? l[0] : l[1])
  const toast = useToast()
  const { data, error, loading, reload } = useApi<{ content: WebsiteContent; updatedAt: string | null }>('/website')
  const [draft, setDraft] = useState<WebsiteContent | null>(null)
  const [sectionId, setSectionId] = useState(SECTIONS[0].id)
  const [saving, setSaving] = useState(false)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})

  useEffect(() => {
    if (data) setDraft(data.content)
  }, [data])

  const dirty = useMemo(() => !!data && !!draft && JSON.stringify(data.content) !== JSON.stringify(draft), [data, draft])

  // Warn before leaving with unsaved edits.
  useEffect(() => {
    if (!dirty) return
    const onUnload = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', onUnload)
    return () => window.removeEventListener('beforeunload', onUnload)
  }, [dirty])

  if (loading && !draft) return <Spinner />
  if (error && !draft) return <ErrorState message={error.message} onRetry={reload} />
  if (!draft) return null

  const section = SECTIONS.find((s) => s.id === sectionId)!
  const set = (path: string, value: unknown) => setDraft((d) => (d ? setPath(d, path, value) : d))

  const save = async () => {
    setSaving(true)
    setFieldErrors({})
    try {
      const r = await api.put<{ content: WebsiteContent; updatedAt: string }>('/website', draft)
      setDraft(r.content)
      await reload()
      toast(lang === 'so' ? 'Website-ka waa la cusboonaysiiyay. Isbeddelku wuxuu muuqanayaa hal daqiiqo gudaheed.' : 'Website updated. Changes show within a minute.')
    } catch (e) {
      const err = e as ApiError
      setFieldErrors(err.fields ?? {})
      toast(err.message, 'error')
    } finally {
      setSaving(false)
    }
  }

  const resetSection = () => {
    if (!window.confirm(lang === 'so' ? 'Qaybtan ku celi qoraalladii caadiga ahaa? (Lama kaydinayo ilaa aad riixdo Kaydi.)' : 'Reset this section to the original text? (Not saved until you press Save.)')) return
    let next = draft
    for (const r of section.roots) next = setPath(next, r, structuredClone(WEBSITE_DEFAULTS[r]))
    setDraft(next)
  }

  const errorsHere = Object.keys(fieldErrors).filter((k) => section.fields.some((f) => k === f.k || k.startsWith(`${f.k}.`)))

  return (
    <div className="space-y-5 pb-24">
      <PageHeader
        icon={<Globe className="h-5 w-5" />}
        title={lang === 'so' ? 'Website-ka' : 'Website'}
        subtitle={
          lang === 'so'
            ? 'Ka beddel qoraallada, jadwalka, macallimiinta, sawirrada iyo video-ga itqaanacademy.com'
            : 'Edit the text, schedule, teachers, pictures and video on itqaanacademy.com'
        }
        actions={
          <a href={SITE_URL} target="_blank" rel="noreferrer">
            <Button variant="secondary" icon={<ExternalLink className="h-4 w-4" />}>
              {lang === 'so' ? 'Eeg website-ka' : 'View website'}
            </Button>
          </a>
        }
      />

      <div className="grid gap-5 lg:grid-cols-[230px_1fr]">
        {/* Section list */}
        <nav className="lg:sticky lg:top-4 lg:self-start">
          <select className="input lg:hidden" value={sectionId} onChange={(e) => setSectionId(e.target.value)} aria-label="Section">
            {SECTIONS.map((s) => (
              <option key={s.id} value={s.id}>
                {L(s.label)}
              </option>
            ))}
          </select>
          <div className="hidden space-y-0.5 rounded-2xl border border-slate-200 bg-white p-2 lg:block">
            {SECTIONS.map((s) => {
              const Icon = s.icon
              const hidden = s.visibleKey && getPath(draft, s.visibleKey) === false
              const active = s.id === sectionId
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setSectionId(s.id)}
                  className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm font-medium transition ${
                    active ? 'bg-burgundy-800 text-white' : 'text-charcoal-800 hover:bg-cream-100'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className={`flex-1 truncate ${hidden && !active ? 'text-slate-400 line-through' : ''}`}>{L(s.label)}</span>
                </button>
              )
            })}
          </div>
        </nav>

        {/* Section form */}
        <Card
          title={L(section.label)}
          actions={
            <div className="flex items-center gap-2">
              {section.anchor && (
                <a href={`${SITE_URL}/#${section.anchor}`} target="_blank" rel="noreferrer" className="hidden whitespace-nowrap text-xs font-semibold text-burgundy-800 hover:underline sm:inline">
                  {lang === 'so' ? 'Ka eeg website-ka' : 'See on website'}
                </a>
              )}
              <Button size="sm" variant="ghost" icon={<RotateCcw className="h-3.5 w-3.5" />} onClick={resetSection}>
                {lang === 'so' ? 'Ku celi caadiga' : 'Reset'}
              </Button>
            </div>
          }
        >
          <div className="space-y-5">
            {section.visibleKey && (
              <div className="rounded-xl border border-slate-200 bg-cream-50/60 p-3">
                <Switch
                  checked={getPath(draft, section.visibleKey) !== false}
                  onChange={(v) => set(section.visibleKey!, v)}
                  label={lang === 'so' ? 'Qaybtan ka muuji website-ka' : 'Show this section on the website'}
                  description={
                    lang === 'so' ? 'Hadii aad damiso, qaybtan iyo xiriirkeeda menu-ga way qarsoomayaan.' : 'When off, the section and its menu link are hidden.'
                  }
                />
              </div>
            )}
            {errorsHere.length > 0 && (
              <Alert tone="red">
                {lang === 'so' ? 'Qaar ka mid ah meelaha qaybtan way khaldan yihiin:' : 'Some fields in this section are invalid:'}{' '}
                {errorsHere.map((k) => `${k} — ${fieldErrors[k]}`).join('; ')}
              </Alert>
            )}
            {section.fields.map((f) => (
              <FieldEditor key={f.k} def={f} value={getPath(draft, f.k)} onChange={(v) => set(f.k, v)} L={L} error={fieldErrors[f.k]} />
            ))}
          </div>
        </Card>
      </div>

      {/* Sticky save bar */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 px-4 py-3 backdrop-blur lg:left-64">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-slate-500">
            {dirty ? (
              <span className="font-semibold text-amberGold-700">{lang === 'so' ? 'Isbeddello aan la kaydin ayaa jira' : 'You have unsaved changes'}</span>
            ) : data?.updatedAt ? (
              <span className="inline-flex items-center gap-1">
                <Check className="h-3.5 w-3.5 text-sage-700" />
                {lang === 'so' ? 'La kaydiyay' : 'Saved'} · {new Date(data.updatedAt).toLocaleString(lang === 'so' ? 'so-SO' : 'en-GB')}
              </span>
            ) : (
              <span>{lang === 'so' ? 'Qoraallada caadiga ah ayaa hadda muuqda' : 'The original text is showing'}</span>
            )}
          </div>
          <div className="flex gap-2">
            {dirty && (
              <Button variant="secondary" onClick={() => data && setDraft(data.content)}>
                {lang === 'so' ? 'Iska daa' : 'Discard'}
              </Button>
            )}
            <Button icon={<Save className="h-4 w-4" />} onClick={save} loading={saving} disabled={!dirty}>
              {lang === 'so' ? 'Kaydi' : 'Save'}
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}

// ───────────── Field editors ─────────────

function FieldEditor({ def, value, onChange, L, error }: { def: FieldDef; value: unknown; onChange: (v: unknown) => void; L: (l: L) => string; error?: string }) {
  const hint = def.hint ? L(def.hint) : undefined
  switch (def.type) {
    case 'text':
      return (
        <Field label={L(def.label)} hint={hint} error={error}>
          <input className="input" value={String(value ?? '')} placeholder={def.placeholder} onChange={(e) => onChange(e.target.value)} />
        </Field>
      )
    case 'textarea':
      return (
        <Field label={L(def.label)} hint={hint} error={error}>
          <textarea className="input min-h-[96px]" rows={4} value={String(value ?? '')} onChange={(e) => onChange(e.target.value)} />
        </Field>
      )
    case 'bool':
      return <Switch checked={Boolean(value)} onChange={onChange} label={L(def.label)} description={hint} />
    case 'icon':
      return (
        <Field label={L(def.label)} hint={hint}>
          <IconPicker value={value as WebsiteIcon} onChange={onChange} />
        </Field>
      )
    case 'image':
      return (
        <Field label={L(def.label)} hint={hint} error={error}>
          <ImageField value={String(value ?? '')} onChange={onChange} />
        </Field>
      )
    case 'video':
      return (
        <Field label={L(def.label)} hint={hint} error={error}>
          <VideoField value={String(value ?? '')} onChange={onChange} />
        </Field>
      )
    case 'strings':
      return (
        <Field label={L(def.label)} hint={hint} error={error}>
          <StringList value={(value as string[]) ?? []} onChange={onChange} addLabel={L(def.addLabel)} />
        </Field>
      )
    case 'list':
      return <ObjectList def={def} value={(value as Obj[]) ?? []} onChange={onChange} L={L} />
  }
}

function RowTools({ index, count, onMove, onRemove }: { index: number; count: number; onMove: (to: number) => void; onRemove: () => void }) {
  const { lang } = useT()
  const btn = 'rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-charcoal-900 disabled:opacity-30 disabled:hover:bg-transparent'
  return (
    <div className="flex shrink-0 items-center">
      <button type="button" className={btn} disabled={index === 0} onClick={() => onMove(index - 1)} aria-label="Up" title={lang === 'so' ? 'Kor u qaad' : 'Move up'}>
        <ArrowUp className="h-4 w-4" />
      </button>
      <button type="button" className={btn} disabled={index === count - 1} onClick={() => onMove(index + 1)} aria-label="Down" title={lang === 'so' ? 'Hoos u dhig' : 'Move down'}>
        <ArrowDown className="h-4 w-4" />
      </button>
      <button type="button" className={`${btn} hover:!bg-red-50 hover:!text-red-600`} onClick={onRemove} aria-label="Remove" title={lang === 'so' ? 'Tirtir' : 'Remove'}>
        <Trash2 className="h-4 w-4" />
      </button>
    </div>
  )
}

function StringList({ value, onChange, addLabel }: { value: string[]; onChange: (v: string[]) => void; addLabel: string }) {
  return (
    <div className="space-y-2">
      {value.map((s, i) => (
        <div key={i} className="flex items-start gap-1.5">
          <textarea
            className="input min-h-[42px] flex-1"
            rows={s.length > 90 ? 3 : 1}
            value={s}
            onChange={(e) => onChange(value.map((x, j) => (j === i ? e.target.value : x)))}
          />
          <RowTools index={i} count={value.length} onMove={(to) => onChange(move(value, i, to))} onRemove={() => onChange(value.filter((_, j) => j !== i))} />
        </div>
      ))}
      <Button size="sm" variant="secondary" icon={<Plus className="h-3.5 w-3.5" />} onClick={() => onChange([...value, ''])}>
        {addLabel}
      </Button>
    </div>
  )
}

function ObjectList({ def, value, onChange, L }: { def: Extract<FieldDef, { type: 'list' }>; value: Obj[]; onChange: (v: Obj[]) => void; L: (l: L) => string }) {
  const { lang } = useT()
  const [open, setOpen] = useState<number | null>(null)
  return (
    <div>
      <div className="label">{L(def.label)}</div>
      <div className="space-y-2">
        {value.map((item, i) => {
          const title = String(item[def.titleKey] ?? '').trim() || (lang === 'so' ? `(Cusub ${i + 1})` : `(New ${i + 1})`)
          const isOpen = open === i
          return (
            <div key={i} className={`rounded-xl border ${isOpen ? 'border-burgundy-300 bg-cream-50/40' : 'border-slate-200 bg-white'}`}>
              <div className="flex items-center gap-2 px-3 py-2">
                <button type="button" onClick={() => setOpen(isOpen ? null : i)} className="flex min-w-0 flex-1 items-center gap-2 text-left">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-cream-100 text-[11px] font-bold text-burgundy-900">{i + 1}</span>
                  <span className="truncate text-sm font-semibold text-charcoal-900">{title}</span>
                  <span className="ml-auto shrink-0 text-xs font-medium text-burgundy-800">{isOpen ? (lang === 'so' ? 'Xir' : 'Close') : lang === 'so' ? 'Wax ka beddel' : 'Edit'}</span>
                </button>
                <RowTools
                  index={i}
                  count={value.length}
                  onMove={(to) => {
                    onChange(move(value, i, to))
                    setOpen(isOpen ? to : open)
                  }}
                  onRemove={() => {
                    if (!window.confirm(lang === 'so' ? `Tirtir "${title}"?` : `Remove "${title}"?`)) return
                    onChange(value.filter((_, j) => j !== i))
                    setOpen(null)
                  }}
                />
              </div>
              {isOpen && (
                <div className="space-y-4 border-t border-slate-100 px-3 pb-4 pt-3">
                  {def.fields.map((f) => (
                    <FieldEditor
                      key={f.k}
                      def={f}
                      value={item[f.k]}
                      onChange={(v) => onChange(value.map((x, j) => (j === i ? { ...x, [f.k]: v } : x)))}
                      L={L}
                    />
                  ))}
                </div>
              )}
            </div>
          )
        })}
      </div>
      <Button
        size="sm"
        variant="secondary"
        className="mt-2"
        icon={<Plus className="h-3.5 w-3.5" />}
        onClick={() => {
          onChange([...value, structuredClone(def.newItem)])
          setOpen(value.length)
        }}
      >
        {L(def.addLabel)}
      </Button>
    </div>
  )
}

function IconPicker({ value, onChange }: { value: WebsiteIcon; onChange: (v: WebsiteIcon) => void }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {WEBSITE_ICONS.map((k) => {
        const Icon = ICONS[k]
        const active = k === value
        return (
          <button
            key={k}
            type="button"
            onClick={() => onChange(k)}
            title={k}
            className={`flex h-9 w-9 items-center justify-center rounded-lg border transition ${
              active ? 'border-burgundy-800 bg-burgundy-800 text-white' : 'border-slate-200 bg-white text-slate-600 hover:border-burgundy-300'
            }`}
          >
            <Icon className="h-4 w-4" />
          </button>
        )
      })}
    </div>
  )
}

// ───────────── Pictures ─────────────

interface MediaItem {
  id: number
  mime: string
  ref: string
  bytes: number
  width: number | null
  height: number | null
  name: string
}

/** Shrinks a photo in the browser (max 1600px, JPEG) so uploads stay small on slow connections. */
async function prepareImage(file: File): Promise<{ data: string; width: number; height: number }> {
  const url = URL.createObjectURL(file)
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image()
      i.onload = () => resolve(i)
      i.onerror = () => reject(new Error('bad image'))
      i.src = url
    })
    const max = 1600
    const scale = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight))
    const width = Math.round(img.naturalWidth * scale)
    const height = Math.round(img.naturalHeight * scale)
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#fff' // transparent PNGs get a white background in JPEG
    ctx.fillRect(0, 0, width, height)
    ctx.drawImage(img, 0, 0, width, height)
    return { data: canvas.toDataURL('image/jpeg', 0.85), width, height }
  } finally {
    URL.revokeObjectURL(url)
  }
}

function ImageField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { lang } = useT()
  const [picking, setPicking] = useState(false)
  return (
    <div className="flex flex-wrap items-center gap-3">
      <div className="flex h-24 w-36 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
        {value ? <img src={imageUrl(value)} alt="" className="h-full w-full object-cover" /> : <ImageIcon className="h-7 w-7 text-slate-300" />}
      </div>
      <div className="flex flex-col gap-1.5">
        <Button size="sm" variant="secondary" icon={<Upload className="h-3.5 w-3.5" />} onClick={() => setPicking(true)}>
          {value ? (lang === 'so' ? 'Beddel sawirka' : 'Change picture') : lang === 'so' ? 'Dooro sawir' : 'Choose picture'}
        </Button>
        {value && (
          <Button size="sm" variant="ghost" icon={<Trash2 className="h-3.5 w-3.5" />} onClick={() => onChange('')}>
            {lang === 'so' ? 'Ka saar sawirka' : 'Remove picture'}
          </Button>
        )}
      </div>
      <MediaPicker
        open={picking}
        onClose={() => setPicking(false)}
        onPick={(ref) => {
          onChange(ref)
          setPicking(false)
        }}
      />
    </div>
  )
}

function MediaPicker({ open, onClose, onPick }: { open: boolean; onClose: () => void; onPick: (ref: string) => void }) {
  const { lang } = useT()
  const toast = useToast()
  const { data, loading, reload } = useApi<MediaItem[]>(open ? '/website/media' : null)
  const pictures = data?.filter((m) => m.mime.startsWith('image/'))
  const [uploading, setUploading] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  const upload = async (files: FileList | null) => {
    const file = files?.[0]
    if (!file) return
    if (!file.type.startsWith('image/')) {
      toast(lang === 'so' ? 'Fadlan dooro sawir (JPG ama PNG).' : 'Please choose a picture (JPG or PNG).', 'error')
      return
    }
    setUploading(true)
    try {
      const img = await prepareImage(file)
      const r = await api.post<{ ref: string }>('/website/media', { ...img, name: file.name })
      onPick(r.ref)
    } catch (e) {
      toast(e instanceof ApiError ? e.message : lang === 'so' ? 'Sawirka lama akhrin karo.' : 'Could not read the picture.', 'error')
    } finally {
      setUploading(false)
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  const remove = async (m: MediaItem) => {
    if (!window.confirm(lang === 'so' ? 'Sawirkan si joogto ah u tirtir?' : 'Delete this picture for good?')) return
    try {
      await api.del(`/website/media/${m.id}`)
      reload()
    } catch (e) {
      toast((e as ApiError).message, 'error')
    }
  }

  return (
    <Modal open={open} onClose={onClose} size="xl" title={lang === 'so' ? 'Dooro sawir' : 'Choose a picture'}>
      <div className="space-y-4">
        <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => upload(e.target.files)} />
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          disabled={uploading}
          className="flex w-full flex-col items-center gap-1.5 rounded-2xl border-2 border-dashed border-burgundy-200 bg-cream-50/60 px-4 py-6 text-burgundy-900 transition hover:border-burgundy-400 disabled:opacity-60"
        >
          {uploading ? <Spinner /> : <Upload className="h-6 w-6" />}
          <span className="text-sm font-semibold">{lang === 'so' ? 'Soo geli sawir cusub' : 'Upload a new picture'}</span>
          <span className="text-xs text-slate-500">
            {lang === 'so' ? 'Telefoonka ama kombiyuutarka · JPG, PNG · si toos ah ayaa loo yareynayaa' : 'Phone or computer · JPG, PNG · resized automatically'}
          </span>
        </button>

        <div>
          <div className="label">{lang === 'so' ? 'Sawirradii hore loo soo geliyay' : 'Pictures already uploaded'}</div>
          {loading && !data ? (
            <Spinner />
          ) : !pictures?.length ? (
            <p className="text-sm text-slate-500">{lang === 'so' ? 'Weli sawir lama soo gelin.' : 'No pictures uploaded yet.'}</p>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {pictures.map((m) => (
                <div key={m.id} className="group relative overflow-hidden rounded-xl border border-slate-200">
                  <button type="button" onClick={() => onPick(m.ref)} className="block w-full">
                    <img src={imageUrl(m.ref)} alt={m.name} className="h-28 w-full object-cover transition group-hover:scale-105" loading="lazy" />
                  </button>
                  <div className="flex items-center justify-between gap-1 px-2 py-1 text-[11px] text-slate-500">
                    <span className="truncate">{m.name || `#${m.id}`}</span>
                    <button type="button" onClick={() => remove(m)} className="rounded p-1 hover:bg-red-50 hover:text-red-600" aria-label="Delete">
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
        <SiteImages onPick={onPick} />
      </div>
    </Modal>
  )
}

/** The pictures that ship with the website, so a replaced picture can be put back. */
function SiteImages({ onPick }: { onPick: (ref: string) => void }): ReactNode {
  const { lang } = useT()
  const refs = [
    '/images/hero-islamic-learning.jpg',
    '/images/about-islamic-academy.jpg',
    '/images/sheikh-with-students.jpg',
    '/images/quran-study-madrasa.jpg',
    '/images/islamic-student-reading.jpg',
    '/images/quran-rehal-stand.jpg',
  ]
  return (
    <div>
      <div className="label">{lang === 'so' ? 'Sawirrada asalka ah ee website-ka' : 'Original website pictures'}</div>
      <div className="grid grid-cols-3 gap-3 sm:grid-cols-6">
        {refs.map((r) => (
          <button key={r} type="button" onClick={() => onPick(r)} className="overflow-hidden rounded-xl border border-slate-200">
            <img src={imageUrl(r)} alt="" className="h-24 w-full object-cover" />
          </button>
        ))}
      </div>
    </div>
  )
}

// ───────────── Video ─────────────

/** Reads the size of a video, which also proves the browser can play it (iPhone HEVC files often cannot be). */
async function readVideoSize(file: File): Promise<{ width: number; height: number }> {
  const url = URL.createObjectURL(file)
  try {
    return await new Promise((resolve, reject) => {
      const v = document.createElement('video')
      v.preload = 'metadata'
      v.muted = true
      v.onloadeddata = () => (v.videoWidth ? resolve({ width: v.videoWidth, height: v.videoHeight }) : reject(new Error('no picture')))
      v.onerror = () => reject(new Error('cannot play'))
      v.src = url
      v.load()
    })
  } finally {
    URL.revokeObjectURL(url)
  }
}

/** Sends the file itself with progress, which fetch() cannot report. Same headers as lib/api. */
function uploadVideo(file: File, size: { width: number; height: number }, onProgress: (pct: number) => void): Promise<{ ref: string }> {
  return new Promise((resolve, reject) => {
    const qs = new URLSearchParams({ name: file.name.slice(0, 200), width: String(size.width), height: String(size.height) })
    const xhr = new XMLHttpRequest()
    xhr.open('POST', serverUrl(`/api/website/media/video?${qs}`))
    for (const [k, v] of Object.entries(authHeaders())) xhr.setRequestHeader(k, v)
    xhr.setRequestHeader('Content-Type', file.type)
    xhr.setRequestHeader('X-Requested-With', 'itqaan')
    xhr.responseType = 'json'
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(Math.round((e.loaded / e.total) * 100))
    xhr.onload = () => {
      if (xhr.status === 201) return resolve(xhr.response as { ref: string })
      const e = (xhr.response as { error?: { code?: string; message?: string } } | null)?.error
      reject(new ApiError(xhr.status, e?.code ?? 'error', e?.message ?? `Request failed (${xhr.status})`))
    }
    xhr.onerror = () => reject(new ApiError(0, 'network', 'Network error'))
    xhr.send(file)
  })
}

const VIDEO_MAX_MB = VIDEO_MAX_BYTES / 1024 / 1024

function VideoField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { lang } = useT()
  const [picking, setPicking] = useState(false)
  return (
    <div className="flex flex-wrap items-center gap-3">
      <div className="flex h-40 w-36 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
        {value ? <video key={value} src={imageUrl(value)} controls muted playsInline preload="metadata" className="h-full w-full object-cover" /> : <Video className="h-7 w-7 text-slate-300" />}
      </div>
      <div className="flex flex-col gap-1.5">
        <Button size="sm" variant="secondary" icon={<Upload className="h-3.5 w-3.5" />} onClick={() => setPicking(true)}>
          {value ? (lang === 'so' ? 'Beddel video-ga' : 'Change video') : lang === 'so' ? 'Dooro video' : 'Choose video'}
        </Button>
        {value && (
          <Button size="sm" variant="ghost" icon={<Trash2 className="h-3.5 w-3.5" />} onClick={() => onChange('')}>
            {lang === 'so' ? 'Ka saar video-ga' : 'Remove video'}
          </Button>
        )}
      </div>
      <VideoPicker
        open={picking}
        onClose={() => setPicking(false)}
        onPick={(ref) => {
          onChange(ref)
          setPicking(false)
        }}
      />
    </div>
  )
}

function VideoPicker({ open, onClose, onPick }: { open: boolean; onClose: () => void; onPick: (ref: string) => void }) {
  const { lang } = useT()
  const toast = useToast()
  const { data, loading, reload } = useApi<MediaItem[]>(open ? '/website/media' : null)
  const [progress, setProgress] = useState<number | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const uploaded = data?.filter((m) => m.mime.startsWith('video/')) ?? []

  const upload = async (files: FileList | null) => {
    const file = files?.[0]
    if (!file) return
    const fail = (so: string, en: string) => toast(lang === 'so' ? so : en, 'error')
    try {
      if (!['video/mp4', 'video/webm'].includes(file.type)) return fail('Fadlan dooro video MP4 ama WebM ah.', 'Please choose an MP4 or WebM video.')
      if (file.size > VIDEO_MAX_BYTES) return fail(`Video-gu waa inuu ka yaraado ${VIDEO_MAX_MB} MB.`, `The video must be smaller than ${VIDEO_MAX_MB} MB.`)
      setProgress(0)
      const size = await readVideoSize(file).catch(() => null)
      if (!size) return fail('Video-gan browser-ku ma furi karo. Isticmaal MP4 (H.264).', 'The browser cannot play this video. Use MP4 (H.264).')
      const r = await uploadVideo(file, size, setProgress)
      onPick(r.ref)
    } catch (e) {
      toast(e instanceof ApiError && e.status ? e.message : lang === 'so' ? 'Video-ga lama soo gelin. Hubi internet-ka.' : 'The video was not uploaded. Check your connection.', 'error')
    } finally {
      setProgress(null)
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  const remove = async (m: MediaItem) => {
    if (!window.confirm(lang === 'so' ? 'Video-gan si joogto ah u tirtir?' : 'Delete this video for good?')) return
    try {
      await api.del(`/website/media/${m.id}`)
      reload()
    } catch (e) {
      toast((e as ApiError).message, 'error')
    }
  }

  const choices = [
    ...uploaded.map((m) => ({ ref: m.ref, name: m.name || `#${m.id}`, item: m as MediaItem | null })),
    { ref: WEBSITE_DEFAULTS.hero.video, name: lang === 'so' ? 'Video-ga asalka ah' : 'Original video', item: null },
  ]

  return (
    <Modal open={open} onClose={onClose} size="xl" title={lang === 'so' ? 'Dooro video' : 'Choose a video'}>
      <div className="space-y-4">
        <input ref={fileRef} type="file" accept="video/mp4,video/webm" className="hidden" onChange={(e) => upload(e.target.files)} />
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          disabled={progress !== null}
          className="flex w-full flex-col items-center gap-1.5 rounded-2xl border-2 border-dashed border-burgundy-200 bg-cream-50/60 px-4 py-6 text-burgundy-900 transition hover:border-burgundy-400 disabled:opacity-60"
        >
          {progress !== null ? <Spinner /> : <Upload className="h-6 w-6" />}
          <span className="text-sm font-semibold">
            {progress !== null ? `${lang === 'so' ? 'Waa la soo gelinayaa' : 'Uploading'}… ${progress}%` : lang === 'so' ? 'Soo geli video cusub' : 'Upload a new video'}
          </span>
          <span className="text-xs text-slate-500">
            {lang === 'so' ? `MP4 ama WebM · ugu badnaan ${VIDEO_MAX_MB} MB · video gaaban ayaa si dhakhso ah u furmaya` : `MP4 or WebM · up to ${VIDEO_MAX_MB} MB · short videos open faster`}
          </span>
        </button>

        <div>
          <div className="label">{lang === 'so' ? 'Video-yada la heli karo' : 'Available videos'}</div>
          {loading && !data ? (
            <Spinner />
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {choices.map((v) => (
                <div key={v.ref} className="overflow-hidden rounded-xl border border-slate-200">
                  <button type="button" onClick={() => onPick(v.ref)} className="block w-full" aria-label={v.name}>
                    <video src={imageUrl(v.ref)} muted playsInline preload="metadata" className="h-40 w-full bg-slate-100 object-cover" />
                  </button>
                  <div className="flex items-center justify-between gap-1 px-2 py-1 text-[11px] text-slate-500">
                    <span className="truncate">{v.name}</span>
                    {v.item && (
                      <button type="button" onClick={() => remove(v.item!)} className="rounded p-1 hover:bg-red-50 hover:text-red-600" aria-label="Delete">
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </Modal>
  )
}
