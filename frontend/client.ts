import { useCallback, useEffect, useRef, useState } from 'react'
import type { Snapshot } from '../shared/schedule'

const pagesKey = import.meta.env.MODE === 'pages' ? 'kutclub-v1:' + new URL('.', location.href).pathname : ''

export async function request<T>(
  student: number,
  admin: boolean,
  route: string,
  method = 'GET',
  data?: unknown,
): Promise<T> {
  if (pagesKey) {
    const { pagesRequest } = await import('./pages')
    return pagesRequest<T>(pagesKey, student, admin, route, method, data)
  }
  const response = await fetch('/api/' + route, {
    method,
    headers: {
      'Content-Type': 'application/json',
      'X-Student': String(student),
      'X-Role': admin ? 'admin' : 'student',
    },
    body: data !== undefined ? JSON.stringify(data) : undefined,
  })
  const body = await response.json()
  if (!response.ok) throw new Error(body.message || 'Ошибка сервера')
  return body
}

export function useSchool(student: number, announce: (message: string) => void) {
  const [data, setData] = useState<Snapshot>()
  const [offline, setOffline] = useState(false)
  const version = useRef(0)
  const lastNotice = useRef<number>(undefined)
  const refresh = useCallback(async () => {
    const id = ++version.current
    try {
      const result = await request<Snapshot>(student, false, 'state')
      if (id !== version.current) return
      setData(result)
      setOffline(false)
      const newest = result.notices[0]
      if (newest && lastNotice.current !== undefined && newest.id > lastNotice.current)
        announce(newest.message)
      lastNotice.current = newest?.id ?? 0
    } catch {
      if (id === version.current) setOffline(true)
    }
  }, [student, announce])
  useEffect(() => {
    if (pagesKey) {
      const sync = (event: StorageEvent) => {
        if (event.key === pagesKey || event.key === null) refresh()
      }
      window.addEventListener('storage', sync)
      refresh()
      return () => {
        version.current++
        window.removeEventListener('storage', sync)
      }
    }
    const events = new EventSource('/api/events')
    // Keep the planner usable if a proxy buffers server-sent events.
    let poll: number | undefined
    const initial = window.setTimeout(() => {
      refresh()
      poll = window.setInterval(refresh, 15000)
    }, 1500)
    events.onmessage = () => {
      clearTimeout(initial)
      clearInterval(poll)
      refresh()
    }
    events.onerror = () => setOffline(true)
    window.addEventListener('online', refresh)
    return () => {
      version.current++
      clearTimeout(initial)
      clearInterval(poll)
      events.close()
      window.removeEventListener('online', refresh)
    }
  }, [refresh])
  return { data, refresh, offline }
}
