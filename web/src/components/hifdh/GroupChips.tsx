import { useApi } from '../../lib/hooks'
import { useT } from '../../lib/i18n'
import type { Group } from '../../lib/hifdh'

/**
 * Filter chips for the groups of one class: "All", each group, and the children without a group.
 * Renders nothing when the class has no groups. `value` is '' (all), 'none' or a group id.
 */
export function GroupChips({ classId, value, onChange, includeNone = true }: { classId: string; value: string; onChange: (v: string) => void; includeNone?: boolean }) {
  const { t } = useT()
  const { data } = useApi<Group[]>('/hifdh/groups', { classId })
  if (!data?.length) return null
  const chip = (v: string, label: string, n?: number) => {
    const on = value === v
    return (
      <button
        key={v}
        type="button"
        onClick={() => onChange(v)}
        className={`flex shrink-0 items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
          on ? 'border-amberGold-500 bg-amberGold-100 text-charcoal-900' : 'border-slate-200 bg-white text-slate-600 hover:border-amberGold-300'
        }`}
      >
        {label}
        {n !== undefined && <span className="rounded bg-white/70 px-1 text-[10px] text-slate-500">{n}</span>}
      </button>
    )
  }
  return (
    <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
      {chip('', t('hg.all'))}
      {data.map((g) => chip(String(g.id), g.name, g.members))}
      {includeNone && chip('none', t('hg.none'))}
    </div>
  )
}
