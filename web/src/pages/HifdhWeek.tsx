import { brand, logoUrl } from '../lib/brand'
import { isApp } from '../lib/app'
import { ArrowLeft, ChevronLeft, ChevronRight, Printer } from 'lucide-react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { Avatar, Button, ErrorState, Spinner } from '../components/ui'
import { addDaysISO } from '../components/hifdh/Weekly'
import { date, todayISO } from '../lib/format'
import { rangeText, useDayNames } from '../lib/hifdh'
import { useApi } from '../lib/hooks'
import { useT } from '../lib/i18n'

type Result = 'excellent' | 'good' | 'weak' | 'not_done'
interface Entry { surahFrom: number | null; ayahFrom: number | null; surahTo: number | null; ayahTo: number | null; lines: number; result: Result }
interface Subac { mistakes: number; mark: number }
interface Day {
  date: string
  weekday: number
  future: boolean
  sabaq: Entry | null
  murajaca: Entry | null
  subacAm: Subac | null
  subacPm: Subac | null
  marks: { sabaq: number; murajaca: number; subacAm: number; subacPm: number; total: number }
}
interface Card {
  student: { id: number; fullName: string; admissionNo: string; className: string | null }
  weekStart: string
  weekEnd: string
  examDate: string
  marks: { sabaq: number; murajaca: number; subacAm: number; subacPm: number }
  /** False = this school takes one subac a day. */
  twoSubacs: boolean
  examParts: { key: string; so: string; en: string; max: number }[]
  days: Day[]
  daysTotal: number
  dayMax: number
  exam: { date: string; score: number; parts: Record<string, number> | null } | null
  examMax: number
  grand: number
  rank: { place: number; of: number } | null
}

/** The paper weekly card, filled in from the system: what was done each day, the marks, and Wednesday's competition. */
export default function HifdhWeek() {
  const { id } = useParams()
  const [params, setParams] = useSearchParams()
  const day = params.get('date') ?? todayISO()
  const { t, lang } = useT()
  const navigate = useNavigate()
  const dayNames = useDayNames()
  const { data, error, loading, reload } = useApi<Card>(`/hifdh/student/${id}/week`, { date: day })

  if (error) return <ErrorState message={error.message} onRetry={reload} />
  if (loading || !data) return <Spinner />

  const go = (n: number) => setParams({ date: addDaysISO(data.weekStart, n) }, { replace: true })
  const cell = 'border border-orange-300 px-2 py-1.5 text-center align-middle text-[12px]'
  const headCell = `${cell} bg-orange-50 font-semibold text-charcoal-900`

  const lesson = (e: Entry | null) => {
    if (!e) return <span className="text-slate-300">—</span>
    if (e.result === 'not_done') return <span className="text-red-600">✗</span>
    return (
      <span>
        {e.surahFrom ? rangeText(e) : '✓'}
        {e.lines ? <span className="block text-[11px] text-slate-500">{e.lines} {t('wk.lines')}</span> : null}
      </span>
    )
  }
  const subac = (s: Subac | null, max: number) => (s ? <span>{s.mark}<span className="text-slate-400">/{max}</span><span className="block text-[11px] text-slate-500">{s.mistakes ? `${s.mistakes} ✗` : '✓'}</span></span> : <span className="text-slate-400">{t('wk.notEntered')}</span>)

  return (
    <div className="space-y-5">
      <div className="no-print flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => navigate(-1)} className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-500 hover:text-charcoal-900">
          <ArrowLeft className="h-4 w-4" /> {t('common.back')}
        </button>
        <div className="ml-auto flex items-center gap-2">
          <Button variant="secondary" size="sm" icon={<ChevronLeft className="h-4 w-4" />} onClick={() => go(-7)} aria-label={t('wk.prev')} />
          <Button variant="secondary" size="sm" icon={<ChevronRight className="h-4 w-4" />} onClick={() => go(7)} disabled={addDaysISO(data.weekStart, 7) > todayISO()} aria-label={t('wk.next')} />
          {!isApp && <Button size="sm" icon={<Printer className="h-3.5 w-3.5" />} onClick={() => window.print()}>{t('common.print')}</Button>}
        </div>
      </div>

      <div className="print-area card space-y-4 p-5">
        <div className="flex items-center gap-3 border-b-4 border-burgundy-800 pb-3">
          <img src={logoUrl()} alt="" className="h-14 w-14 rounded-full object-cover" />
          <div>
            <div className="font-heading text-lg font-bold">{[brand.name.toUpperCase(), brand.nameAr].filter(Boolean).join(' · ')}</div>
            <div className="text-sm text-slate-600">{t('wk.card')}</div>
          </div>
        </div>

        <div className="grid gap-2 text-sm sm:grid-cols-2">
          <div className="flex items-center gap-2"><Avatar student={data.student.id} name={data.student.fullName} size="xl" /><span><span className="text-slate-500">{t('wk.student')}: </span><Link to={`/hifdh/student/${data.student.id}`} className="font-bold text-charcoal-900">{data.student.fullName}</Link>{data.student.className ? ` · ${data.student.className}` : ''}</span></div>
          <div><span className="text-slate-500">{t('wk.period')}: </span><span className="font-semibold">{date(data.weekStart, lang)} – {date(data.weekEnd, lang)}</span></div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse">
            <thead>
              <tr>
                <th className={headCell} rowSpan={2}>#</th>
                <th className={headCell} rowSpan={2}>{t('common.date')}</th>
                <th className={headCell}>{t('wk.lesson')} ({data.marks.sabaq})</th>
                <th className={headCell}>{t('wk.revision')} ({data.marks.murajaca})</th>
                <th className={headCell}>{t(data.twoSubacs ? 'wk.subacAm' : 'sb.title')} ({data.marks.subacAm})</th>
                {data.twoSubacs && <th className={headCell}>{t('wk.subacPm')} ({data.marks.subacPm})</th>}
                <th className={headCell}>{t('wk.result')}</th>
              </tr>
            </thead>
            <tbody>
              {data.days.map((d, i) => (
                <tr key={d.date}>
                  <td className={cell}>{i + 1}</td>
                  <td className={cell}>{dayNames[d.weekday]}<span className="block text-[11px] text-slate-500">{date(d.date, lang)}</span></td>
                  <td className={cell}>{lesson(d.sabaq)}<span className="block text-[11px] font-semibold text-burgundy-800">{d.sabaq ? `${d.marks.sabaq}/${data.marks.sabaq}` : ''}</span></td>
                  <td className={cell}>{lesson(d.murajaca)}<span className="block text-[11px] font-semibold text-burgundy-800">{d.murajaca ? `${d.marks.murajaca}/${data.marks.murajaca}` : ''}</span></td>
                  <td className={cell}>{subac(d.subacAm, data.marks.subacAm)}</td>
                  {data.twoSubacs && <td className={cell}>{subac(d.subacPm, data.marks.subacPm)}</td>}
                  <td className={`${cell} font-bold`}>{d.future ? '' : d.marks.total}<span className="text-[11px] font-normal text-slate-400"> /{data.dayMax / data.days.length}</span></td>
                </tr>
              ))}
              <tr>
                <td className={`${cell} text-right font-semibold`} colSpan={data.twoSubacs ? 6 : 5}>{t('wk.daysTotal')}</td>
                <td className={`${cell} font-bold`}>{data.daysTotal}<span className="text-[11px] font-normal text-slate-400"> /{data.dayMax}</span></td>
              </tr>
            </tbody>
          </table>
        </div>

        <div>
          <div className="mb-1.5 text-sm font-bold text-charcoal-900">{t('wk.examTitle')} · {date(data.examDate, lang)}</div>
          <table className="w-full border-collapse">
            <thead>
              <tr>
                <th className={headCell}>#</th>
                <th className={`${headCell} text-left`}>{t('wk.part')}</th>
                <th className={headCell}>{t('wk.expected')}</th>
                <th className={headCell}>{t('wk.got')}</th>
              </tr>
            </thead>
            <tbody>
              {data.examParts.map((p, i) => (
                <tr key={p.key}>
                  <td className={cell}>{i + 1}</td>
                  <td className={`${cell} text-left`}>{lang === 'so' ? p.so : p.en}</td>
                  <td className={cell}>{p.max}</td>
                  <td className={`${cell} font-semibold`}>{data.exam?.parts ? data.exam.parts[p.key] ?? 0 : ''}</td>
                </tr>
              ))}
              <tr>
                <td className={`${cell} text-right font-semibold`} colSpan={2}>{t('hif.examTotal')}</td>
                <td className={cell}>{data.examMax}</td>
                <td className={`${cell} font-bold`}>{data.exam ? data.exam.score : ''}</td>
              </tr>
            </tbody>
          </table>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-cream-50 px-4 py-3">
          <div className="font-heading text-lg font-bold text-charcoal-900">{t('wk.grand')}: {data.grand}</div>
          {data.rank && <div className="text-sm font-semibold text-burgundy-800">{t('wk.classRank', { a: data.rank.place, b: data.rank.of })}</div>}
        </div>

        <div className="grid grid-cols-2 gap-8 pt-6 text-xs text-slate-500 print:pt-10">
          <div className="border-t border-slate-400 pt-1">{t('wk.signature')}</div>
          <div className="border-t border-slate-400 pt-1">{t('wk.parent')}</div>
        </div>
      </div>
    </div>
  )
}
