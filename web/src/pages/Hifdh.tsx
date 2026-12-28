import { BarChart3, BookOpenCheck, ClipboardList, Settings2, Trophy } from 'lucide-react'
import { useEffect } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Card, EmptyState, ErrorState, PageHeader, Spinner, Tabs } from '../components/ui'
import { Board } from '../components/hifdh/Board'
import { DailySheet } from '../components/hifdh/DailySheet'
import { Exams } from '../components/hifdh/Exams'
import { GroupChips } from '../components/hifdh/GroupChips'
import { Groups } from '../components/hifdh/Groups'
import { Levels } from '../components/hifdh/Levels'
import { Scoring } from '../components/hifdh/Scoring'
import { Subac } from '../components/hifdh/Subac'
import { Weekly } from '../components/hifdh/Weekly'
import { PaceTable } from '../components/hifdh/PaceTable'
import { useAuth } from '../lib/auth'
import type { HifdhConfig } from '../lib/hifdh'
import { useApi } from '../lib/hooks'
import { useT } from '../lib/i18n'

type Tab = 'daily' | 'groups' | 'board' | 'week' | 'exams' | 'subac' | 'pace'

/** The four tabs, and the views inside each. The view is what the URL (?tab=) holds. */
const SECTIONS: { key: 'daily' | 'results' | 'exams' | 'setup'; views: Tab[] }[] = [
  { key: 'daily', views: ['daily'] },
  { key: 'results', views: ['board', 'week', 'subac'] },
  { key: 'exams', views: ['exams'] },
  { key: 'setup', views: ['groups', 'pace'] },
]
const ICONS = { daily: ClipboardList, results: BarChart3, exams: Trophy, setup: Settings2 }

export default function Hifdh() {
  const { t } = useT()
  const { can } = useAuth()
  const [params, setParams] = useSearchParams()
  const tab = (params.get('tab') as Tab) || 'daily'
  const classes = useApi<{ id: number; name: string; student_count: number; hifdh_enabled: boolean }[]>('/classes')
  const config = useApi<HifdhConfig>('/hifdh/config')
  // Only Qur'an classes (Xanaano / Higgaad are kept out of this section).
  const hifdhClasses = classes.data?.filter((c) => c.hifdh_enabled)
  const classId = params.get('classId') ?? ''
  const groupId = params.get('groupId') ?? ''

  useEffect(() => {
    if (!classId && hifdhClasses?.length) {
      const next = new URLSearchParams(params)
      next.set('classId', String(hifdhClasses[0].id))
      setParams(next, { replace: true })
    }
  }, [classId, hifdhClasses, params, setParams])

  const setParam = (k: string, v: string) => {
    const next = new URLSearchParams(params)
    next.set(k, v)
    setParams(next)
  }

  const section = SECTIONS.find((x) => x.views.includes(tab)) ?? SECTIONS[0]

  const needsClass = tab !== 'pace'

  return (
    <div className="pb-28">
      <PageHeader icon={<BookOpenCheck className="h-5 w-5" />} title={t('hif.title')} subtitle={t('hif.subtitle')} />
      <Tabs
        value={section.key}
        onChange={(v) => setParam('tab', SECTIONS.find((x) => x.key === v)!.views[0])}
        tabs={SECTIONS.map((x) => {
          const Icon = ICONS[x.key]
          return { value: x.key, label: t(`hif.sec.${x.key}`), icon: <Icon className="h-4 w-4" /> }
        })}
      />
      {section.views.length > 1 && (
        <div className="no-print mb-5 inline-flex flex-wrap gap-1 rounded-xl bg-slate-100 p-1">
          {section.views.map((v) => (
            <button
              key={v}
              type="button"
              aria-pressed={v === tab}
              onClick={() => setParam('tab', v)}
              className={`rounded-lg px-4 py-1.5 text-sm font-semibold transition ${v === tab ? 'bg-white text-burgundy-800 shadow-sm' : 'text-slate-600 hover:text-charcoal-900'}`}
            >
              {t(`hif.tab.${v}`)}
            </button>
          ))}
        </div>
      )}

      {config.error ? (
        <ErrorState message={config.error.message} onRetry={config.reload} />
      ) : !config.data || !hifdhClasses ? (
        <Spinner />
      ) : tab === 'pace' ? (
        <div className="space-y-6">
          <Levels canManage={config.data.canManage} />
          <Scoring config={config.data} onSaved={config.reload} />
          <PaceTable config={config.data} onSaved={config.reload} />
        </div>
      ) : !hifdhClasses.length ? (
        <Card><EmptyState title={t('dash.teacher.noClasses')} /></Card>
      ) : (
        <>
          <div className="-mx-1 mb-5 flex gap-2 overflow-x-auto px-1 pb-1">
            {hifdhClasses.map((c) => {
              const active = String(c.id) === classId
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    const next = new URLSearchParams(params)
                    next.set('classId', String(c.id))
                    next.delete('groupId')
                    setParams(next)
                  }}
                  className={`flex shrink-0 items-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-semibold transition ${
                    active ? 'border-burgundy-800 bg-burgundy-800 text-white shadow-sm' : 'border-slate-200 bg-white text-charcoal-800 hover:border-burgundy-300'
                  }`}
                >
                  {c.name}
                  <span className={`rounded-md px-1.5 text-[11px] ${active ? 'bg-white/15' : 'bg-slate-100 text-slate-500'}`}>{c.student_count}</span>
                </button>
              )
            })}
          </div>
          {classId && (tab === 'daily' || tab === 'board' || tab === 'subac' || tab === 'week') && (
            <div className="mb-4">
              <GroupChips classId={classId} value={groupId} includeNone={tab !== 'subac'} onChange={(v) => { const next = new URLSearchParams(params); if (v) next.set('groupId', v); else next.delete('groupId'); setParams(next) }} />
            </div>
          )}
          {needsClass && classId && tab === 'daily' && <DailySheet classId={classId} groupId={groupId} config={config.data} canWrite={can('hifdh.write')} />}
          {tab === 'groups' && classId && <Groups classId={classId} canWrite={can('hifdh.write')} />}
          {tab === 'board' && classId && <Board classId={classId} groupId={groupId} />}
          {tab === 'week' && classId && <Weekly classId={classId} groupId={groupId} />}
          {tab === 'subac' && classId && <Subac classId={classId} groupId={groupId} juzOrder={config.data.juzOrder} mode={config.data.subacMode} canWrite={can('hifdh.write')} />}
          {tab === 'exams' && classId && <Exams classId={classId} config={config.data} canWrite={can('hifdh.write')} />}
        </>
      )}
    </div>
  )
}

