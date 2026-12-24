import { authHeaders, SERVER } from './app'

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public fields: Record<string, string> = {},
  ) {
    super(message)
  }
}

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'

let onUnauthorized: (() => void) | null = null
export const setUnauthorizedHandler = (fn: () => void) => {
  onUnauthorized = fn
}

let onForbidden: (() => void) | null = null
export const setForbiddenHandler = (fn: (() => void) | null) => {
  onForbidden = fn
}

async function request<T>(method: Method, url: string, body?: unknown): Promise<T> {
  const res = await fetch(`${SERVER}/api${url}`, {
    method,
    credentials: 'same-origin',
    headers: {
      ...authHeaders(),
      Accept: 'application/json',
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      // CSRF guard header expected by the API for state-changing requests.
      'X-Requested-With': 'itqaan',
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  })
  if (res.status === 204) return undefined as T
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    const e = data?.error ?? {}
    if (res.status === 401 && !url.startsWith('/auth/login')) onUnauthorized?.()
    if (res.status === 403) onForbidden?.()
    throw new ApiError(res.status, e.code ?? 'error', e.message ?? `Request failed (${res.status})`, e.fields ?? e.details?.fields ?? {})
  }
  return data as T
}

export const api = {
  get: <T>(url: string, params?: Record<string, unknown>) => {
    const qs = params
      ? new URLSearchParams(
          Object.entries(params)
            .filter(([, v]) => v !== undefined && v !== null && v !== '')
            .map(([k, v]) => [k, String(v)]),
        ).toString()
      : ''
    return request<T>('GET', qs ? `${url}?${qs}` : url)
  },
  post: <T>(url: string, body?: unknown) => request<T>('POST', url, body ?? {}),
  put: <T>(url: string, body?: unknown) => request<T>('PUT', url, body ?? {}),
  patch: <T>(url: string, body?: unknown) => request<T>('PATCH', url, body ?? {}),
  del: <T>(url: string) => request<T>('DELETE', url),
}
