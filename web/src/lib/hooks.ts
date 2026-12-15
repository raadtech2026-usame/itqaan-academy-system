import { useCallback, useEffect, useRef, useState } from 'react'
import { api, ApiError } from './api'

/** Small data-fetching hook: GET with params, loading/error state, and reload(). */
export function useApi<T>(url: string | null, params?: Record<string, unknown>) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<ApiError | null>(null)
  const [loading, setLoading] = useState(Boolean(url))
  const key = url ? `${url}?${JSON.stringify(params ?? {})}` : null
  const seq = useRef(0)

  const load = useCallback(async () => {
    if (!url) return
    const id = ++seq.current
    setLoading(true)
    try {
      const d = await api.get<T>(url, params)
      if (id === seq.current) {
        setData(d)
        setError(null)
      }
    } catch (e) {
      if (id === seq.current) setError(e as ApiError)
    } finally {
      if (id === seq.current) setLoading(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  useEffect(() => {
    load()
  }, [load])

  return { data, error, loading, reload: load, setData }
}

export function useDebounced<T>(value: T, ms = 300): T {
  const [v, setV] = useState(value)
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms)
    return () => clearTimeout(t)
  }, [value, ms])
  return v
}
