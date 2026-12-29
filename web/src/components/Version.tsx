import { useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { api } from '../lib/api'
import { installedVersion } from '../lib/app'
import { dateTime } from '../lib/format'
import { useT } from '../lib/i18n'

interface Release { version: string | null; releasedAt: string | null }
// Asked for once: this page keeps the version it was opened with until the new one is loaded.
let known: Release | null = null

/** Which version of the system this is and since when, and in the phone app also the app's own version. */
export function Version({ className = '' }: { className?: string }) {
  const { t, lang } = useT()
  const { pathname } = useLocation()
  const [system, setSystem] = useState(known)
  const [app, setApp] = useState<string | null>(null)
  useEffect(() => {
    if (known) return
    api.get<Release>('/health').then((r) => r.version && setSystem((known = r))).catch(() => {})
  }, [pathname])
  useEffect(() => {
    installedVersion().then(setApp, () => {})
  }, [])
  if (!system && !app) return null
  return (
    <div className={className}>
      {system && <div>{t('version.system')} <b>{system.version}</b> · {dateTime(system.releasedAt, lang)}</div>}
      {app && <div>{t('version.app')} <b>{app}</b></div>}
    </div>
  )
}
