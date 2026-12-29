import { useEffect, useState, useSyncExternalStore } from 'react'
import { api } from './api'
import { authHeaders, SERVER } from './app'

/**
 * Students' pictures. One small list (student → key) is read after signing in; every place that shows a
 * student looks the picture up by id, so name and picture always go together. Pictures are fetched with the
 * person's own sign-in (an <img> address would not carry it in the phone app) and only once each.
 */
type Size = 'photo' | 'thumb'
let keys: Record<number, string> = {}
let loadedAt = 0
/** Changes on every sign-out, so an answer for the previous account is thrown away. */
let session = 0
const listeners = new Set<() => void>()
const blobs = new Map<string, Promise<string>>()

const set = (next: Record<number, string>) => {
  keys = next
  listeners.forEach((l) => l())
}

export async function loadPhotos(maxAgeMs = 0) {
  if (maxAgeMs && Date.now() - loadedAt < maxAgeMs) return
  loadedAt = Date.now()
  const mine = session
  try {
    const next = await api.get<Record<number, string>>('/photos')
    if (mine === session) set(next)
  } catch {
    /* no access to students, or offline: initials are shown */
  }
}

export function clearPhotos() {
  session++
  loadedAt = 0
  for (const b of blobs.values()) b.then((u) => URL.revokeObjectURL(u)).catch(() => {})
  blobs.clear()
  set({})
}

function fetchPhoto(id: number, key: string, size: Size): Promise<string> {
  const at = `${id}/${key}?size=${size}`
  let p = blobs.get(at)
  if (!p) {
    p = fetch(`${SERVER}/api/photos/${at}`, { credentials: 'same-origin', headers: authHeaders() }).then(async (r) => {
      if (!r.ok) throw new Error(String(r.status))
      return URL.createObjectURL(await r.blob())
    })
    p.catch(() => blobs.delete(at))
    blobs.set(at, p)
  }
  return p
}

export const useHasPhoto = (id: number | undefined) =>
  useSyncExternalStore((l) => (listeners.add(l), () => listeners.delete(l)), () => (id === undefined ? undefined : keys[id]))

/** An address for <img>, or null while loading and when there is no picture. */
export function usePhoto(id: number | undefined, size: Size): string | null {
  const key = useHasPhoto(id)
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    setUrl(null)
    if (id === undefined || !key) return
    let on = true
    fetchPhoto(id, key, size).then((u) => on && setUrl(u)).catch(() => {})
    return () => {
      on = false
    }
  }, [id, key, size])
  return url
}

export interface NewPhoto { photo: string; thumb: string }

export async function uploadPhoto(id: number, p: NewPhoto) {
  const { key } = await api.put<{ key: string }>(`/photos/${id}`, p)
  set({ ...keys, [id]: key })
}
export async function removePhoto(id: number) {
  await api.del(`/photos/${id}`)
  const { [id]: _, ...rest } = keys
  set(rest)
}

/** The picture for a printed form or report (JPEG as a data address), or null. */
export async function photoForPrint(id: number, size: Size = 'photo'): Promise<string | null> {
  const key = keys[id]
  if (!key) return null
  try {
    const img = new Image()
    img.src = await fetchPhoto(id, key, size)
    await img.decode()
    const px = size === 'photo' ? 420 : 128
    const c = document.createElement('canvas')
    c.width = c.height = px
    c.getContext('2d')!.drawImage(img, 0, 0, px, px)
    return c.toDataURL('image/jpeg', 0.88)
  } catch {
    return null
  }
}

/** Small pictures for the rows of a report; only the students who have one. */
export async function thumbsForPrint(ids: readonly number[]): Promise<Map<number, string>> {
  await loadPhotos(60_000)
  const out = new Map<number, string>()
  await Promise.all([...new Set(ids)].map(async (id) => {
    const p = await photoForPrint(id, 'thumb')
    if (p) out.set(id, p)
  }))
  return out
}
