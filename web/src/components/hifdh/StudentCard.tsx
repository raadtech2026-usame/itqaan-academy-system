import { BookOpenCheck } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Button, Card } from '../ui'
import { date } from '../../lib/format'
import { JuzBar, paceText, rangeText, StatusBadge, useJuzLabel, type Progress } from '../../lib/hifdh'
import { useApi } from '../../lib/hooks'
import { useT } from '../../lib/i18n'

/** Compact hifdh summary shown on the student profile. */
export function HifdhStudentCard({ studentId }: { studentId: number }) {
  const { t, lang } = useT()
  const juzLabel = useJuzLabel()
  const { data, error } = useApi<{ progress: Progress }>(`/hifdh/student/${studentId}`)
  const p = data?.progress
  if (error) return null // class does not use hifdh

  return (
    <Card
      title={<span className="inline-flex items-center gap-2"><BookOpenCheck className="h-4 w-4 text-burgundy-700" />{t('hif.progress')}</span>}
      actions={p?.hasPlan ? <StatusBadge status={p.status} /> : undefined}
    >
      {!p ? null : !p.hasPlan ? (
        <p className="text-sm text-slate-500">{t('hif.noEntries')}</p>
      ) : (
        <div className="space-y-3">
          <div>
            <div className="font-heading text-xl font-bold text-charcoal-900">{juzLabel(p.position.quranJuz)}</div>
            <div className="text-xs text-slate-500">{t('hif.page', { p: p.position.page, l: p.position.lineOnPage })} · {p.position.percent}%</div>
          </div>
          <JuzBar progress={p} />
          <div className="grid grid-cols-2 gap-3 text-sm">
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">{t('hif.actual')}</div>
              <div className="tabular font-semibold text-charcoal-900">{p.lines}</div>
            </div>
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">{t('hif.expected')}</div>
              <div className="tabular font-semibold text-charcoal-900">{p.expected ? `${p.expected.min}–${p.expected.max}` : '—'}</div>
            </div>
          </div>
          <div className="text-xs text-slate-500">{t('hif.target')}: {paceText(t, p.pace)}</div>
          {p.lastSabaq && <div className="text-xs text-slate-500">{t('hif.lastSabaq')}: {rangeText(p.lastSabaq)} · {date(p.lastSabaq.date, lang)}</div>}
        </div>
      )}
      <Link to={`/hifdh/student/${studentId}`} className="mt-4 block">
        <Button variant="secondary" size="sm" className="w-full">{t('hif.openProgress')}</Button>
      </Link>
    </Card>
  )
}
