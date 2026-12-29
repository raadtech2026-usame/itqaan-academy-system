import { useEffect, useRef } from 'react'
import { useLocation } from 'react-router-dom'

/**
 * Keeps an app or tab that stays open for days on the newest version of the system. It notices when the server has
 * new pages, and loads them the next time the person moves to another page, never while they are filling one in.
 */
const mainScript = (html: Document) => html.querySelector<HTMLScriptElement>('script[type=module][src]')?.getAttribute('src')
const running = mainScript(document)
let stale = false
let checked = Date.now()

async function check() {
  if (stale || document.visibilityState !== 'visible' || Date.now() - checked < 60_000) return
  checked = Date.now()
  try {
    const res = await fetch('/', { cache: 'no-cache' })
    const now = res.ok && mainScript(new DOMParser().parseFromString(await res.text(), 'text/html'))
    if (now && running && now !== running) stale = true
  } catch {
    /* no internet: ask again later */
  }
}

/** A page whose file was replaced on the server cannot open any more: load the new version, once. */
function onMissingPage(e: Event) {
  const KEY = 'itq_reloaded'
  try {
    if (Date.now() - Number(sessionStorage.getItem(KEY) ?? 0) < 30_000) return
    sessionStorage.setItem(KEY, String(Date.now()))
  } catch {
    return
  }
  e.preventDefault()
  location.reload()
}

export function useFreshVersion() {
  const { pathname } = useLocation()
  const last = useRef(pathname)
  useEffect(() => {
    const timer = setInterval(check, 5 * 60_000)
    document.addEventListener('visibilitychange', check)
    window.addEventListener('vite:preloadError', onMissingPage)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', check)
      window.removeEventListener('vite:preloadError', onMissingPage)
    }
  }, [])
  useEffect(() => {
    if (last.current === pathname) return
    last.current = pathname
    if (stale) location.reload()
  }, [pathname])
}
