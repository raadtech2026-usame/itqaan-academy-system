import { Link } from 'react-router-dom'
import { Avatar, Card, EmptyState, ErrorState, Spinner, TableWrap, td, th } from '../ui'
import { LevelBar, paceText, rangeText, StatusBadge, useJuzLabel, type Progress } from '../../lib/hifdh'
import { shortDate } from '../../lib/format'
import { useApi } from '../../lib/hooks'
import { useT } from '../../lib/i18n'

interface BoardRow {
  studentId: number
  fullName: string
  admissionNo: string
  gender: string
  progress: Progress
  lastExam: { score: number; exam_date: string } | null
}

/** Class overview: where every child is, and where they should be. */
export function Board({ classId, groupId }: { classId: string; groupId?: string }) {
  const { t, lang } = useT()
  const juzLabel = useJuzLabel()
  const { data, error, loading, reload } = useApi<{ students: BoardRow[] }>('/hifdh/board', { classId, groupId: groupId || undefined })

  if (error) return <ErrorState message={error.message} onRetry={reload} />
  if (loading && !data) return <Spinner />
  if (!data?.students.length) return <Card><EmptyState title={t('hif.noStudents')} /></Card>

  const hifdh = data.students.filter((s) => s.progress.hasPlan)
  const count = (st: string) => hifdh.filter((s) => s.progress.status === st).length

  return (
    <div className="space-y-4">
      <p className="text-sm text-slate-600">{t('hif.board.summary', { a: count('on_track'), b: count('behind'), c: count('ahead') })}</p>
      <Card padded={false}>
        <TableWrap>
          <table className="w-full">
            <thead className="bg-slate-50/70">
              <tr>
                <th className={th}>{t('hif.board.student')}</th>
                <th className={th}>{t('hif.board.juz')}</th>
                <th className={`${th} min-w-[150px]`}>{t('hg.levelProgress')}</th>
                <th className={th}>{t('hif.board.average')}</th>
                <th className={th}>{t('hif.board.exam')}</th>
                <th className={th}>{t('hif.board.status')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.students.map((s) => {
                const p = s.progress
                const isHifdh = p.hasPlan
                return (
                  <tr key={s.studentId} className="hover:bg-cream-50">
                    <td className={td}>
                      <Link to={`/hifdh/student/${s.studentId}`} className="flex items-center gap-2.5">
                        <Avatar student={s.studentId} name={s.fullName} size="sm" tone={s.gender === 'female' ? 'amber' : 'burgundy'} />
                        <span>
                          <span className="block text-sm font-semibold text-charcoal-900 hover:text-burgundy-800">{s.fullName}</span>
                          <span className="block text-[11px] text-slate-500">{s.admissionNo}</span>
                        </span>
                      </Link>
                    </td>
                    <td className={td}>
                      {isHifdh ? (
                        <>
                          <span className="block font-semibold text-charcoal-900">{juzLabel(p.position.quranJuz)}</span>
                          {p.lastSabaq && <span className="block text-[11px] text-slate-500">{rangeText(p.lastSabaq)}</span>}
                        </>
                      ) : '—'}
                    </td>
                    <td className={td}>
                      {p.level ? (
                        <div title={p.level.name}>
                          <div className="mb-1 flex justify-between text-[11px] text-slate-500"><span className="truncate">{p.level.name}</span><span className="tabular font-semibold">{p.level.percent}%</span></div>
                          <LevelBar percent={p.level.percent} state={p.level.state} />
                        </div>
                      ) : '—'}
                    </td>
                    <td className={td}>
                      {p.average !== null ? (
                        <>
                          <span className="tabular block font-semibold text-charcoal-900">{t('hif.nLines', { n: p.average })}</span>
                          <span className="block text-[11px] text-slate-500">{t('hif.target')}: {paceText(t, p.pace)}</span>
                        </>
                      ) : '—'}
                    </td>
                    <td className={`${td} tabular`}>
                      {s.lastExam ? (
                        <span title={shortDate(s.lastExam.exam_date, lang)}>{s.lastExam.score}</span>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className={td}><StatusBadge status={p.status} /></td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </TableWrap>
      </Card>
    </div>
  )
}
