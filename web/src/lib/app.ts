/**
 * The phone app (mobile/, Capacitor) opens this same website inside the app, so a change to the system is in the
 * app as soon as it is on the server. Everything that differs from the browser is decided here.
 */
export const isApp = (window as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.() === true

const KEY = 'itq_token'
let token: string | null = null
if (isApp) {
  try {
    token = localStorage.getItem(KEY)
  } catch {
    /* storage unavailable: sign in each time */
  }
}
/** The app signs in with a token it keeps itself, which lasts longer than a browser's session. */
export function setToken(t: string | null) {
  if (!isApp) return
  token = t
  try {
    if (t) localStorage.setItem(KEY, t)
    else localStorage.removeItem(KEY)
  } catch {
    /* storage unavailable */
  }
}
export const authHeaders = (): Record<string, string> => (isApp ? { 'X-Client': 'app', ...(token ? { Authorization: `Bearer ${token}` } : {}) } : {})

function toBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(String(r.result).split(',')[1] ?? '')
    r.onerror = () => reject(r.error)
    r.readAsDataURL(blob)
  })
}

/** Gives the person a file: a download in the browser; in the app, the phone's "open or send with…" sheet. */
export async function saveFile(blob: Blob, filename: string) {
  if (isApp) {
    const [{ Filesystem, Directory }, { Share }] = await Promise.all([import('@capacitor/filesystem'), import('@capacitor/share')])
    const name = filename.replace(/[\\/:*?"<>|]/g, '-')
    const { uri } = await Filesystem.writeFile({ path: name, data: await toBase64(blob), directory: Directory.Cache })
    // Closing the sheet without choosing anything is not an error.
    await Share.share({ files: [uri], dialogTitle: name }).catch(() => {})
    return
  }
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}

/** Android's back button: closes what is open, then goes back a page, and leaves the app from the first one. */
export async function startApp() {
  document.documentElement.classList.add('app')
  document.querySelector('meta[name=viewport]')?.setAttribute('content', 'width=device-width, initial-scale=1.0, viewport-fit=cover')
  const { App } = await import('@capacitor/app')
  await App.addListener('backButton', ({ canGoBack }) => {
    if (document.querySelector('[role="dialog"]')) window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    else if (canGoBack && location.pathname !== '/') history.back()
    else App.exitApp()
  })
}

/** The version of the app installed on this phone (null in a browser). */
export async function installedVersion(): Promise<string | null> {
  if (!isApp) return null
  const { App } = await import('@capacitor/app')
  return (await App.getInfo()).version
}
