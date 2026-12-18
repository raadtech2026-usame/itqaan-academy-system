import { Lock, Medal, Save } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Alert, Avatar, Badge, Button, Card, EmptyState, ErrorState, Spinner } from '../ui'
import { api, ApiError } from '../../lib/api'
import { todayISO } from '../../lib/format'
import { useDayNames, useJuzLabel, type HifdhConfig } from '../../lib/hifdh'
import { useApi } from '../../lib/hooks'
import { useT } from '../../lib/i18n'
import { useToast } from '../../lib/toast'

interface ExamRow {
  studentId: number
  fullName: string
  admissionNo: string
  gender: string
  attendance: string | null
  score: number | null
  scope: string | null
  note: string | null
  currentJuz: number | null
}
interface ExamSheet {
  class: { id: number; name: string }
  date: string
  isExamDay: boolean
  editable: boolean
  students: ExamRow[]
}
interface Draft {
  score: string
  scope: string
  note: string
}

/** The most recent exam day on or before today. */
function lastExamDay(examDay: number): string {
  const d = new Date(`${todayISO()}T00:00:00Z`)
  for (let i = 0; i < 7 && d.getUTCDay() !== examDay; i++) d.setUTCDate(d.getUTCDate() - 1)
  return d.toISOString().slice(0, 10)
}

/** Competition ranking: equal scores share a place (1, 2, 2, 4). */
function ranks(scores: (number | null)[]): (number | null)[] {
  return scores.map((s) => (s === null ? null : 1 + scores.filter((o) => o !== null && o > s).length))
}

export function Exams({ classId, config, canWrite }: { classId: string; config: HifdhConfig; canWrite: boolean }) {
  const { t } = useT()
  const toast = useToast()
  const juzLabel = useJuzLabel()
  const dayNames = useDayNames()
  const [day, setDay] = useState(() => lastExamDay(config.examDay))
  const sheet = useApi<ExamSheet>('/hifdh/exams/sheet', { classId, date: day })
  const [rows, setRows] = useState<Record<number, Draft>>({})
  const [dirty, setDirty] = useState(false)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!sheet.data) return
    setRows(Object.fromEntries(sheet.data.students.map((s) => [s.studentId, { score: s.score === null ? '' : String(s.score), scope: s.scope ?? '', note: s.note ?? '' }])))
    setDirty(false)
  }, [sheet.data])

  const students = sheet.data?.students ?? []
  const scoreList = students.map((s) => {
    const v = rows[s.studentId]?.score
    return v === undefined || v === '' ? null : Math.min(100, Number(v))
  })
  const rankList = useMemo(() => ranks(scoreList), [scoreList.join(',')]) // eslint-disable-line react-hooks/exhaustive-deps
  const scored = scoreList.filter((s): s is number => s !== null)
  const avg = scored.length ? Math.round((scored.reduce((a, b) => a + b, 0) / scored.length) * 10) / 10 : null
  const top = students
    .map((s, i) => ({ s, score: scoreList[i], rank: rankList[i] }))
    .filter((x) => x.score !== null && x.rank !== null && x.rank <= 3)
    .sort((a, b) => a.rank! - b.rank!)

  const editable = (sheet.data?.editable ?? false) && canWrite

  function patch(id: number, p: Partial<Draft>) {
    setRows((r) => ({ ...r, [id]: { ...r[id], ...p } }))
    setDirty(true)
  }

  async function save() {
    if (!sheet.data) return
    const records = sheet.data.students
      .filter((s) => {
        const r = rows[s.studentId]
        return r && (r.score !== (s.score === null ? '' : String(s.score)) || r.scope !== (s.scope ?? '') || r.note !== (s.note ?? ''))
      })
      .map((s) => {
        const r = rows[s.studentId]
        return { studentId: s.studentId, score: r.score === '' ? null : Math.min(100, Number(r.score)), scope: r.scope.trim() || null, note: r.note.trim() || null }
      })
    if (!records.length) return
    setSaving(true)
    try {
      await api.put('/hifdh/exams/sheet', { classId: Number(classId), date: day, records })
      toast(t('hif.examSaved'))
      sheet.reload()
    } catch (e) {
      toast((e as ApiError).message, 'error')
    } finally {
      setSaving(false)
    }
  }

  const medal = ['text-amberGold-500', 'text-slate-400', 'text-amberGold-800']

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <label className="text-sm font-semibold text-slate-600" htmlFor="exam-date">{t('hif.examDate')}</label>
        <input id="exam-date" type="date" className="input w-auto" value={day} max={todayISO()} onChange={(e) => e.target.value && setDay(e.target.value)} />
        {avg !== null && <Badge tone="burgundy">{t('hif.avgScore')}: {avg}</Badge>}
      </div>

      {sheet.data && !sheet.data.isExamDay && <Alert tone="blue">{t('hif.notExamDay', { day: dayNames[config.examDay] })}</Alert>}
      {sheet.data && !sheet.data.editable && (
        <Alert tone="amber" icon={<Lock className="mt-0.5 h-4 w-4 shrink-0" />}>{t('hif.locked', { n: config.teacherEditDays })}</Alert>
      )}

      {top.length > 0 && (
        <Card title={t('hif.top3')}>
          <div className="grid gap-3 sm:grid-cols-3">
            {top.map(({ s, score, rank }) => (
              <div key={s.studentId} className="flex items-center gap-3 rounded-xl border border-amberGold-200 bg-amberGold-50/60 p-3">
                <Medal className={`h-7 w-7 ${medal[(rank ?? 1) - 1]}`} />
                <div className="min-w-0">
                  <div className="truncate text-sm font-semibold text-charcoal-900">{s.fullName}</div>
                  <div className="text-xs text-slate-500">#{rank} · {score}</div>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {sheet.error ? (
        <ErrorState message={sheet.error.message} onRetry={sheet.reload} />
      ) : sheet.loading && !sheet.data ? (
        <Spinner />
      ) : !students.length ? (
        <Card><EmptyState title={t('hif.noStudents')} /></Card>
      ) : (
        <Card padded={false}>
          <ul className="divide-y divide-slate-100">
            {students.map((s, i) => {
              const r = rows[s.studentId] ?? { score: '', scope: '', note: '' }
              const absent = s.attendance === 'absent' || s.attendance === 'excused'
              return (
                <li key={s.studentId} className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:px-5">
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <Avatar name={s.fullName} size="sm" tone={s.gender === 'female' ? 'amber' : 'burgundy'} />
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold text-charcoal-900">{s.fullName}</div>
                      <div className="text-[11px] text-slate-500">{absent ? t('hif.absentToday') : s.admissionNo}</div>
                    </div>
                  </div>
                  <input
                    className="input py-2 text-sm sm:w-56"
                    placeholder={s.currentJuz ? `${t('hif.examScope')} · ${juzLabel(s.currentJuz)}` : t('hif.examScope')}
                    value={r.scope}
                    disabled={!editable}
                    maxLength={200}
                    onChange={(e) => patch(s.studentId, { scope: e.target.value })}
                  />
                  <div className="flex items-center gap-2">
                    <input
                      className="input w-20 py-2 text-center text-sm font-semibold"
                      inputMode="numeric"
                      placeholder="0–100"
                      aria-label={t('hif.score')}
                      value={r.score}
                      disabled={!editable}
                      onChange={(e) => patch(s.studentId, { score: e.target.value.replace(/\D/g, '').slice(0, 3) })}
                    />
                    <span className="w-10 text-center text-xs font-bold text-burgundy-800">{rankList[i] ? `#${rankList[i]}` : ''}</span>
                  </div>
                </li>
              )
            })}
          </ul>
        </Card>
      )}

      {sheet.data && editable && students.length > 0 && (
        <div className="no-print fixed inset-x-0 bottom-0 z-20 border-t border-slate-200 bg-white/95 backdrop-blur lg:left-64" style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}>
          <div className="mx-auto flex max-w-[1400px] items-center gap-3 px-4 py-3 sm:px-6 lg:px-8">
            <div className="flex-1 text-sm text-slate-500">{dirty ? t('att.unsaved') : ''}</div>
            <Button size="lg" onClick={save} loading={saving} disabled={!dirty} icon={<Save className="h-4 w-4" />}>
              {t('hif.examSave')}
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}
