import { ChevronLeft, ChevronRight, Medal } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Avatar, Badge, Button, Card, EmptyState, ErrorState, Spinner, TableWrap, td, th } from '../ui'
import { date, todayISO } from '../../lib/format'
import { useDayNames } from '../../lib/hifdh'
import { useApi } from '../../lib/hooks'
import { useT } from '../../lib/i18n'

interface WeekRow {
  studentId: number
  fullName: string
  groupName: string | null
  days: { date: string; weekday: number; total: number; filled: boolean }[]
  daysTotal: number
  dayMax: number
  exam: number | null
  examMax: number
  grand: number
  rank: number
}

export const addDaysISO = (iso: string, n: number) => {
  const d = new Date(`${iso}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

/** The class (or group) ranked by the week's marks: lessons, revision, subac and the Wednesday exam. */
export function Weekly({ classId, groupId }: { classId: string; groupId: string }) {
  const { t, lang } = useT()
  const dayNames = useDayNames()
  const [day, setDay] = useState(todayISO())
  const { data, error, loading, reload } = useApi<{ weekStart: string; weekEnd: string; students: WeekRow[] }>('/hifdh/week', { classId, groupId: groupId || undefined, date: day })

  if (error) return <ErrorState message={error.message} onRetry={reload} />
  const rows = data?.students ?? []
  const head = rows[0]?.days ?? []
  const medal = ['text-amberGold-500', 'text-slate-400', 'text-amberGold-800']

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="secondary" size="sm" icon={<ChevronLeft className="h-4 w-4" />} onClick={() => setDay(addDaysISO(day, -7))} aria-label={t('wk.prev')} />
        <div className="min-w-[14rem] text-center text-sm font-semibold text-charcoal-900">
          {data ? `${date(data.weekStart, lang)} – ${date(data.weekEnd, lang)}` : '…'}
        </div>
        <Button variant="secondary" size="sm" icon={<ChevronRight className="h-4 w-4" />} onClick={() => setDay(addDaysISO(day, 7))} disabled={addDaysISO(day, 7) > addDaysISO(todayISO(), 6)} aria-label={t('wk.next')} />
        <input type="date" className="input w-auto" value={day} max={todayISO()} onChange={(e) => e.target.value && setDay(e.target.value)} />
      </div>
      <p className="text-xs text-slate-500">{t('wk.hint')}</p>
      {loading && !data ? (
        <Spinner />
      ) : !rows.length ? (
        <Card><EmptyState title={t('hif.noStudents')} /></Card>
      ) : (
        <Card padded={false}>
          <TableWrap>
            <table className="w-full">
              <thead className="bg-slate-50/70">
                <tr>
                  <th className={th}>{t('wk.rank')}</th>
                  <th className={th}>{t('hif.board.student')}</th>
                  {head.map((d) => <th key={d.date} className={`${th} text-right`}>{dayNames[d.weekday]}</th>)}
                  <th className={`${th} text-right`}>{t('wk.daysTotal')}</th>
                  <th className={`${th} text-right`}>{t('wk.exam')}</th>
                  <th className={`${th} text-right`}>{t('wk.grand')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((r) => (
                  <tr key={r.studentId} className="hover:bg-cream-50">
                    <td className={td}>
                      <span className="inline-flex items-center gap-1.5 font-bold text-burgundy-800">
                        {r.rank <= 3 && r.grand > 0 && <Medal className={`h-4 w-4 ${medal[r.rank - 1]}`} />}#{r.rank}
                      </span>
                    </td>
                    <td className={td}>
                      <Link to={`/hifdh/student/${r.studentId}/week?date=${data?.weekStart}`} className="flex items-center gap-2.5">
                        <Avatar student={r.studentId} name={r.fullName} size="sm" />
                        <span>
                          <span className="block text-sm font-semibold text-charcoal-900 hover:text-burgundy-800">{r.fullName}</span>
                          {r.groupName && <span className="block text-[11px] text-slate-500">{r.groupName}</span>}
                        </span>
                      </Link>
                    </td>
                    {r.days.map((d) => <td key={d.date} className={`${td} tabular text-right ${d.filled ? '' : 'text-slate-300'}`}>{d.filled ? d.total : '—'}</td>)}
                    <td className={`${td} tabular text-right`}>{r.daysTotal}<span className="text-[11px] text-slate-400"> /{r.dayMax}</span></td>
                    <td className={`${td} tabular text-right`}>{r.exam ?? '—'}<span className="text-[11px] text-slate-400"> /{r.examMax}</span></td>
                    <td className={`${td} tabular text-right`}><Badge tone="burgundy">{r.grand}</Badge></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableWrap>
        </Card>
      )}
    </div>
  )
}
