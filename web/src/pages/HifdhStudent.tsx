import { brand, logoUrl } from '../lib/brand'
import { isApp } from '../lib/app'
import { ArrowLeft, Medal, Pencil, Printer } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Avatar, Badge, Button, Card, EmptyState, ErrorState, Field, Modal, Spinner, TableWrap, td, th } from '../components/ui'
import { api, ApiError } from '../lib/api'
import { date, shortDate, todayISO } from '../lib/format'
import { seqOfQuranJuz } from '@shared/hifdh'
import { RangeInput, rangeBody, rangeOk, toRangeText } from '../components/hifdh/RangeInput'
import { averageText, DayChips, durationText, JuzBar, LevelBar, paceText, RESULT_COLORS, rangeText, StatusBadge, subacRangeText, useDaysText, useJuzLabel, type EntryOut, type Group, type Level, type Progress, type Result } from '../lib/hifdh'
import { useApi } from '../lib/hooks'
import { useT } from '../lib/i18n'
import { SERIES } from '../lib/colors'
import { useToast } from '../lib/toast'

interface Detail {
  student: { id: number; fullName: string; admissionNo: string; gender: string; classId: number | null; className: string | null }
  progress: Progress
  juzMap: { seq: number; quranJuz: number; lines: number; total: number; current: boolean }[]
  series: { date: string; actual: number; expMin: number; expMax: number }[]
  entries: (EntryOut & { date: string; kind: 'sabaq' | 'murajaca'; recordedBy: string | null })[]
  exams: { date: string; score: number; scope: string | null; note: string | null; rank: number; participants: number }[]
  levelLog: { levelId: number | null; levelName: string | null; startedOn: string; linesAtStart: number }[]
  subac: { id: number; slot: 'am' | 'pm'; date: string; juzFrom: number; juzTo: number; surahFrom: number | null; surahTo: number | null; basePoints: number; mistakes: number; rank: number; participants: number }[]
  canWrite: boolean
}

export default function HifdhStudent() {
  const { id } = useParams()
  const { t, lang } = useT()
  const navigate = useNavigate()
  const juzLabel = useJuzLabel()
  const daysText = useDaysText()
  const { data, error, loading, reload } = useApi<Detail>(`/hifdh/student/${id}`)
  const [planOpen, setPlanOpen] = useState(false)

  if (error) return <ErrorState message={error.message} onRetry={reload} />
  if (loading || !data) return <Spinner />

  const { student: s, progress: p } = data
  const pos = p.position

  return (
    <div className="space-y-5">
      <button type="button" onClick={() => navigate(-1)} className="no-print inline-flex items-center gap-1.5 text-sm font-semibold text-slate-500 hover:text-charcoal-900">
        <ArrowLeft className="h-4 w-4" /> {t('common.back')}
      </button>

      <div className="print-area space-y-5">
        {/* Print-only letterhead */}
        <div className="hidden items-center gap-3 border-b border-slate-300 pb-3 print:flex">
          <img src={logoUrl()} alt="" className="h-14 w-14 rounded-full object-cover" />
          <div>
            <div className="font-heading text-lg font-bold">{[brand.name.toUpperCase(), brand.nameAr].filter(Boolean).join(' · ')}</div>
            <div className="text-sm">{t('hif.card')} · {date(todayISO(), lang)}</div>
          </div>
        </div>

        <div className="card flex flex-col gap-4 p-5 md:flex-row md:items-center">
          <Avatar student={s.id} name={s.fullName} size="xl" tone={s.gender === 'female' ? 'amber' : 'burgundy'} />
          <div className="flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-heading text-2xl font-bold text-charcoal-900">{s.fullName}</h1>
              <StatusBadge status={p.status} />
            </div>
            <div className="mt-1 flex flex-wrap gap-x-4 text-sm text-slate-500">
              <Link to={`/students/${s.id}`} className="font-semibold text-burgundy-800 hover:underline">{s.admissionNo}</Link>
              <span>{s.className ?? '—'}</span>
              {p.group && <span className="font-semibold text-charcoal-800">{t('hg.planGroup')}: {p.group.name}</span>}
            </div>
            {p.hasPlan && (
              <div className="mt-1 text-xs text-slate-500">
                {t('hg.quota')}: {paceText(t, p.pace)} ({t(`hg.source.${p.quotaSource}` as never)}) · {t('hg.days')}: {daysText(p.days)}
              </div>
            )}
          </div>
          <div className="no-print flex gap-2">
            <Link to={`/hifdh/student/${s.id}/week`}><Button variant="secondary" size="sm">{t('wk.card')}</Button></Link>
            {!isApp && <Button variant="secondary" size="sm" icon={<Printer className="h-3.5 w-3.5" />} onClick={() => window.print()}>{t('common.print')}</Button>}
            {data.canWrite && (
              <Button size="sm" icon={<Pencil className="h-3.5 w-3.5" />} onClick={() => setPlanOpen(true)}>{p.hasPlan ? t('hif.editPlan') : t('hif.setPlan')}</Button>
            )}
          </div>
        </div>

        {!p.hasPlan ? (
          <Card><EmptyState title={t('hif.noEntries')} /></Card>
        ) : (
          <>
            {/* The two progress bars: the level, and the whole Qur'an */}
            <div className="grid gap-5 md:grid-cols-2">
              <Card title={t('hg.levelProgress')}>
                {p.level ? (
                  <div className="space-y-2">
                    <div className="flex items-baseline justify-between gap-3">
                      <div className="font-heading text-lg font-bold text-charcoal-900">{p.level.name}</div>
                      <div className="tabular font-heading text-2xl font-bold text-charcoal-900">{p.level.percent}%</div>
                    </div>
                    <div className="text-sm text-slate-600">
                      {p.level.juzFrom === p.level.juzTo ? juzLabel(p.level.juzFrom) : `${juzLabel(p.level.juzFrom)} → ${juzLabel(p.level.juzTo)}`} · {p.level.doneLines}/{p.level.totalLines} {t('hif.lines')}
                    </div>
                    <LevelBar percent={p.level.percent} state={p.level.state} />
                    <div className="text-xs text-slate-500">
                      {p.level.state === 'done'
                        ? t('hg.levelDone')
                        : p.level.state === 'not_started'
                          ? t('hg.levelNotStarted')
                          : p.level.remaining
                            ? t('hg.levelRemaining', { d: p.level.remaining.days, m: p.level.remaining.months })
                            : null}
                    </div>
                    {p.level.duration && <div className="text-xs text-slate-400">{durationText(t, p.level.duration)}</div>}
                  </div>
                ) : (
                  <p className="text-sm text-slate-500">{t('hg.noLevel')}</p>
                )}
              </Card>
              <Card title={t('hg.quranProgress')}>
                <div className="space-y-2">
                  <div className="flex items-baseline justify-between gap-3">
                    <div className="font-heading text-lg font-bold text-charcoal-900">{juzLabel(pos.quranJuz)}</div>
                    <div className="tabular font-heading text-2xl font-bold text-charcoal-900">{pos.percent}%</div>
                  </div>
                  <div className="text-sm text-slate-600">{pos.juzDone}/{pos.juzLen} {t('hif.lines')} · {t('hif.completedJuz', { n: pos.completedJuz })}</div>
                  <JuzBar progress={p} />
                </div>
              </Card>
            </div>

            {/* Where they are vs. where they should be */}
            <Card title={t('hif.whereNow')}>
              <div className="grid gap-5 md:grid-cols-3">
                <div>
                  <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">{t('hif.whereNow')}</div>
                  <div className="mt-1 font-heading text-2xl font-bold text-charcoal-900">{juzLabel(pos.quranJuz)}</div>
                  {p.average !== null && <div className="text-sm font-semibold text-charcoal-900">{averageText(t, p.average)}</div>}
                  {p.lastSabaq && <div className="mt-1 text-sm text-slate-600">{t('hif.lastSabaq')}: {rangeText(p.lastSabaq)}</div>}
                </div>
                <div>
                  <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">{t('hif.shouldBe')}</div>
                  <div className="mt-1 font-heading text-2xl font-bold text-charcoal-900 tabular">{p.expected ? `${p.expected.min}–${p.expected.max}` : '—'}</div>
                  <div className="text-sm text-slate-600">
                    {t('hif.actual')}: <span className="font-semibold tabular">{p.lines}</span> · {t('hif.target')}: {paceText(t, p.pace)}
                  </div>
                  {p.status === 'behind' && p.gapLines < 0 && <div className="mt-1 text-sm font-medium text-red-600">{t('hif.gapBehind', { n: Math.abs(p.gapLines) })}</div>}
                  {p.status === 'ahead' && p.gapLines > 0 && <div className="mt-1 text-sm font-medium text-blue-600">{t('hif.gapAhead', { n: p.gapLines })}</div>}
                </div>
                <div>
                  <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">{t('hif.progress')}</div>
                  <div className="mt-1 font-heading text-2xl font-bold text-charcoal-900 tabular">{pos.percent}%</div>
                  <div className="text-sm text-slate-600">{t('hif.completedJuz', { n: pos.completedJuz })} · {t('hif.weekLines')}: {p.weekLines}</div>
                  {p.projection && (
                    <div className="mt-1 text-sm text-slate-600">
                      {t('hif.projection')}: {date(p.projection.from, lang)} – {date(p.projection.to, lang)}
                    </div>
                  )}
                </div>
              </div>
            </Card>

            <div className="grid gap-5 lg:grid-cols-2">
              <Card title={t('hif.chart')}>
                <ProgressChart series={data.series} />
                <div className="mt-2 flex flex-wrap gap-4 text-xs text-slate-500">
                  <span className="inline-flex items-center gap-1.5"><span className="h-0.5 w-5" style={{ background: SERIES.s1 }} /> {t('hif.actual')}</span>
                  <span className="inline-flex items-center gap-1.5"><span className="h-3 w-5 rounded-sm bg-amberGold-200" /> {t('hif.expected')}</span>
                </div>
              </Card>
              <Card title={t('hif.juzMap')}>
                <div className="grid grid-cols-5 gap-2 sm:grid-cols-6">
                  {data.juzMap.map((j) => (
                    <div key={j.seq} className={`rounded-xl border p-2 text-center ${j.current ? 'border-burgundy-400 bg-burgundy-50' : 'border-slate-200'}`} title={`${j.lines}/${j.total}`}>
                      <div className="text-[11px] font-bold text-charcoal-900">{j.quranJuz}</div>
                      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-100">
                        <div className="h-full rounded-full" style={{ width: `${Math.min(100, (j.lines / j.total) * 100)}%`, background: j.lines >= j.total - 1 ? SERIES.s3 : SERIES.s2 }} />
                      </div>
                    </div>
                  ))}
                </div>
              </Card>
            </div>
          </>
        )}

        {(data.levelLog.length > 0 || data.subac.length > 0) && (
          <div className="grid gap-5 md:grid-cols-2">
            <Card title={t('hg.levelHistory')} padded={false}>
              {!data.levelLog.length ? <EmptyState title={t('hif.noEntries')} /> : (
                <ul className="divide-y divide-slate-100">
                  {data.levelLog.map((l, i) => (
                    <li key={i} className="flex items-center justify-between gap-3 px-5 py-3 text-sm">
                      <span className="font-semibold text-charcoal-900">{l.levelName ?? '—'}</span>
                      <span className="text-slate-500">{shortDate(l.startedOn, lang)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
            <Card title={t('sb.mine')} padded={false}>
              {!data.subac.length ? <EmptyState title={t('sb.empty')} /> : (
                <ul className="divide-y divide-slate-100">
                  {data.subac.map((x) => (
                    <li key={x.id} className="flex items-center gap-3 px-5 py-3">
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-semibold text-charcoal-900">{shortDate(x.date, lang)}</div>
                        <div className="text-[11px] text-slate-500">{t(`sb.slot.${x.slot}`)} · {subacRangeText(x, juzLabel)}</div>
                      </div>
                      <Badge tone={x.rank === 1 ? 'green' : 'burgundy'}>#{x.rank}/{x.participants}</Badge>
                      <span className="tabular w-20 text-right text-sm text-slate-600">{x.mistakes ? t('sb.mistakesN', { n: x.mistakes }) : t('sb.noMistakes')}</span>
                      <span className="tabular w-14 text-right text-sm font-bold text-charcoal-900">{Math.max(0, x.basePoints - x.mistakes)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>
        )}

        <div className="grid gap-5 xl:grid-cols-3">
          <Card title={t('hif.history')} padded={false} className="xl:col-span-2">
            {!data.entries.length ? (
              <EmptyState title={t('hif.noEntries')} />
            ) : (
              <TableWrap>
                <table className="w-full">
                  <thead className="bg-slate-50/70">
                    <tr>
                      <th className={th}>{t('hif.date')}</th>
                      <th className={th}>{t('hif.kind')}</th>
                      <th className={th}>{t('hif.range')}</th>
                      <th className={th}>{t('hif.lines')}</th>
                      <th className={th}>{t('common.status')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.entries.slice(0, 40).map((e, i) => (
                      <tr key={i}>
                        <td className={td}>{shortDate(e.date, lang)}</td>
                        <td className={td}>{t(e.kind === 'sabaq' ? 'hif.sabaq' : 'hif.murajaca')}</td>
                        <td className={`${td} whitespace-normal`}>{e.result === 'not_done' ? '—' : rangeText(e)}{e.note ? <span className="block text-[11px] text-slate-400">{e.note}</span> : null}</td>
                        <td className={`${td} tabular`}>{e.lines || '—'}</td>
                        <td className={td}><ResultDot result={e.result} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </TableWrap>
            )}
          </Card>

          <Card title={t('hif.exams')} padded={false}>
            {!data.exams.length ? (
              <EmptyState title={t('hif.noEntries')} />
            ) : (
              <ul className="divide-y divide-slate-100">
                {data.exams.map((e, i) => (
                  <li key={i} className="flex items-center gap-3 px-5 py-3">
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-semibold text-charcoal-900">{shortDate(e.date, lang)}</div>
                      <div className="truncate text-[11px] text-slate-500">{e.scope ?? '—'}</div>
                    </div>
                    {e.rank <= 3 && <Medal className="h-4 w-4 text-amberGold-500" />}
                    <Badge tone="burgundy">#{e.rank}/{e.participants}</Badge>
                    <span className="tabular w-9 text-right text-sm font-bold text-charcoal-900">{e.score}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>

      {planOpen && <PlanModal detail={data} onClose={() => setPlanOpen(false)} onSaved={() => { setPlanOpen(false); reload() }} />}
    </div>
  )
}

function ResultDot({ result }: { result: Result }) {
  const { t } = useT()
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700">
      <span className="h-2 w-2 rounded-full" style={{ background: RESULT_COLORS[result] }} />
      {t(`hif.result.${result}` as never)}
    </span>
  )
}

/** Cumulative lines by week: actual line over the expected band. */
function ProgressChart({ series }: { series: Detail['series'] }) {
  const { lang } = useT()
  if (series.length < 2) return <div className="py-10 text-center text-sm text-slate-400">—</div>
  const W = 560
  const H = 220
  const pad = { l: 40, r: 10, t: 10, b: 24 }
  const maxY = Math.max(10, ...series.map((r) => Math.max(r.actual, r.expMax)))
  const niceMax = Math.ceil(maxY / 50) * 50 || 50
  const x = (i: number) => pad.l + (i / (series.length - 1)) * (W - pad.l - pad.r)
  const y = (v: number) => H - pad.b - (v / niceMax) * (H - pad.t - pad.b)
  const band = [...series.map((r, i) => `${x(i)},${y(r.expMax)}`), ...series.map((r, i) => `${x(series.length - 1 - i)},${y(series[series.length - 1 - i].expMin)}`)].join(' ')
  const line = series.map((r, i) => `${x(i)},${y(r.actual)}`).join(' ')
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img">
      {[0, 0.5, 1].map((f) => (
        <g key={f}>
          <line x1={pad.l} x2={W - pad.r} y1={y(niceMax * f)} y2={y(niceMax * f)} stroke="#e2e8f0" strokeWidth="1" />
          <text x={pad.l - 6} y={y(niceMax * f) + 4} textAnchor="end" fontSize="10" fill="#94a3b8">{Math.round(niceMax * f)}</text>
        </g>
      ))}
      <polygon points={band} fill="#fde68a" fillOpacity="0.7" />
      <polyline points={line} fill="none" stroke={SERIES.s1} strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
      <text x={pad.l} y={H - 6} fontSize="10" fill="#94a3b8">{shortDate(series[0].date, lang)}</text>
      <text x={W - pad.r} y={H - 6} textAnchor="end" fontSize="10" fill="#94a3b8">{shortDate(series[series.length - 1].date, lang)}</text>
    </svg>
  )
}

function PlanModal({ detail, onClose, onSaved }: { detail: Detail; onClose: () => void; onSaved: () => void }) {
  const { t } = useT()
  const toast = useToast()
  const p = detail.progress
  const [startDate, setStartDate] = useState(p.startDate ?? todayISO())
  const [startLines, setStartLines] = useState(String(p.startLines))
  const [target, setTarget] = useState(toRangeText(p.dailyTarget?.min, p.dailyTarget?.max))
  const [notes, setNotes] = useState(p.planNotes ?? '')
  const [busy, setBusy] = useState(false)
  const groups = useApi<Group[]>('/hifdh/groups', { classId: detail.student.classId })
  const levels = useApi<Level[]>('/hifdh/levels')
  const classLevel = useApi<{ levelId: number | null }>('/hifdh/class-level', { classId: detail.student.classId })
  const juzLabel = useJuzLabel()
  const [groupId, setGroupId] = useState(p.group ? String(p.group.id) : '')
  const config = useApi<{ juzOrder: 'desc' | 'amma_first' }>('/hifdh/config')
  const [levelId, setLevelId] = useState(p.ownLevelId ? String(p.ownLevelId) : '')
  const [days, setDays] = useState<number[] | null>(p.ownDays)
  const ownLevel = levels.data?.find((l) => String(l.id) === (levelId || String(groups.data?.find((g) => String(g.id) === groupId)?.level?.id ?? classLevel.data?.levelId ?? '')))
  const startOfLevel = () => {
    if (!ownLevel) return
    const idx = [...Array(ownLevel.juzTo - ownLevel.juzFrom + 1)].map((_, i) => seqOfQuranJuz(ownLevel.juzFrom + i, config.data?.juzOrder ?? 'desc') - 1)
    setStartLines(String(Math.min(...idx) * 300))
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    try {
      await api.put(`/hifdh/student/${detail.student.id}/plan`, {
        startDate,
        startLines: Number(startLines || 0),
        dailyTarget: rangeBody(target).min,
        dailyTargetMax: rangeBody(target).max,
        notes: notes.trim() || null,
        groupId: groupId ? Number(groupId) : null,
        levelId: levelId ? Number(levelId) : null,
        days,
      })
      toast(t('hif.planSaved'))
      onSaved()
    } catch (err) {
      toast((err as ApiError).message, 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={t('hif.editPlan')}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>{t('common.cancel')}</Button>
          <Button type="submit" form="plan-form" loading={busy} disabled={!rangeOk(target)}>{t('common.save')}</Button>
        </>
      }
    >
      <form id="plan-form" onSubmit={submit} className="space-y-4">
        <>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={t('hif.planStart')}>
                <input type="date" className="input" value={startDate} max={todayISO()} onChange={(e) => setStartDate(e.target.value)} required />
              </Field>
              <Field label={t('hif.planLines')} hint={t('hif.planLinesHint')}>
                <input className="input" inputMode="numeric" value={startLines} onChange={(e) => setStartLines(e.target.value.replace(/\D/g, '').slice(0, 4))} />
              </Field>
            </div>
            <Field label={t('hg.planGroup')}>
              <select className="input" value={groupId} onChange={(e) => setGroupId(e.target.value)}>
                <option value="">{t('hg.noGroup')}</option>
                {groups.data?.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
              </select>
            </Field>
            <Field label={t('hg.planLevel')} hint={t('hg.planLevelHint')}>
              <select className="input" value={levelId} onChange={(e) => setLevelId(e.target.value)}>
                <option value="">—</option>
                {levels.data?.map((l) => (
                  <option key={l.id} value={l.id}>{l.name} — {l.juzFrom === l.juzTo ? juzLabel(l.juzFrom) : `${juzLabel(l.juzFrom)} → ${juzLabel(l.juzTo)}`}</option>
                ))}
              </select>
              {ownLevel && (
                <button type="button" onClick={startOfLevel} className="mt-2 text-xs font-semibold text-burgundy-800 hover:underline">{t('hg.startOfLevel')}</button>
              )}
            </Field>
            <Field label={t('hg.planDays')} hint={t('hg.daysHint')}>
              <DayChips value={days ?? p.days} onChange={(v) => setDays(v.length ? v : null)} />
              {days && <button type="button" onClick={() => setDays(null)} className="mt-2 text-xs font-semibold text-burgundy-800 hover:underline">{t('hg.resetDays')}</button>}
            </Field>
            <Field label={t('hif.planTarget')} hint={t('hif.planTargetHint')}>
              <RangeInput value={target} onChange={setTarget} />
            </Field>
        </>
        <Field label={t('common.notes')}>
          <textarea className="input min-h-[70px]" value={notes} maxLength={500} onChange={(e) => setNotes(e.target.value)} />
        </Field>
      </form>
    </Modal>
  )
}
