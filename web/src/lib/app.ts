/**
 * The phone app (mobile/, Capacitor) is this same website packed inside the app, so its pages are not on the
 * server's own address. Everything that differs from the browser is decided here.
 */
export const isApp = import.meta.env.VITE_APP === '1'
/** Where the server is: the page's own address in a browser, the full address in the app. */
export const SERVER = isApp ? (import.meta.env.VITE_SERVER ?? 'https://app.itqaanacademy.com') : ''
/** An address the server gives ("/api/…") as something the app can load. */
export const serverUrl = (path: string) => (path.startsWith('/api/') ? SERVER + path : path)

const KEY = 'itq_token'
let token: string | null = null
if (isApp) {
  try {
    token = localStorage.getItem(KEY)
  } catch {
    /* storage unavailable: sign in each time */
  }
}
/** The app signs in with a token it keeps itself: cookies do not reach the server from inside an app. */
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
