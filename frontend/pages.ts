import { z } from 'zod'
import { coaches, initialGroups, students, welcome } from '../database/seed'
import {
  booked,
  cancelled,
  changed,
  checkVersion,
  closed,
  enrollmentConflict,
  prepareClub,
  validationMessage,
} from '../shared/rules'
import type { Club, ClubDetails, Notice, Snapshot } from '../shared/schedule'

type Group = ClubDetails & { id: number; version: number; members: number[] }
type Demo = {
  groups: Group[]
  notices: Record<number, Notice[]>
  nextClub: number
  nextNotice: number
}

function notify(db: Demo, student: number, message: string) {
  const notices = (db.notices[student] ??= [])
  notices.unshift({ id: db.nextNotice++, message, seen: 0, created: Date.now() })
}

function initialize(): Demo {
  const groups = initialGroups().map(({ club, members }, i) => ({ ...club, members, id: i + 1, version: 1 }))
  const db = { groups, notices: {}, nextClub: groups.length + 1, nextNotice: 1 }
  notify(db, 1, welcome)
  return db
}

function serve(db: Demo, student: number, admin: boolean, route: string, method: string, data: unknown) {
  const list = (id: number): Club[] =>
    db.groups.map(({ members, ...group }) => ({
      ...group,
      joined: members.includes(id),
      count: members.length,
    }))
  if (route === 'state') {
    return { clubs: list(student), coaches, students, notices: db.notices[student] ?? [] } satisfies Snapshot
  }
  if (route === 'notices/read') {
    const { latest } = z.object({ latest: z.int().positive() }).parse(data)
    for (const n of db.notices[student] ?? []) if (n.id <= latest) n.seen = 1
    return { ok: true }
  }

  const [resource, key, subroute] = route.split('/')
  const id = Number(key)
  const group = db.groups.find((c) => c.id === id)
  const all = list(student)
  const current = all.find((c) => c.id === id)
  const version = (data as { version?: number } | undefined)?.version
  if (resource === 'enrollments' && !admin) {
    if (!current || !group) throw new Error('Кружок удалён')
    if (method === 'POST' && !current.joined) {
      const message = enrollmentConflict(current, all, version)
      if (message) {
        notify(db, student, message)
        return { ok: false, conflict: true, message }
      }
      group.members.push(student)
      notify(db, student, booked(current))
    } else if (method === 'DELETE' && current.joined) {
      group.members = group.members.filter((member) => member !== student)
      notify(db, student, cancelled(current))
    }
    return { ok: true }
  }

  if (resource !== 'clubs' || !admin) throw new Error('Переключите роль')
  const members = students
    .filter((s) => group?.members.includes(s.id))
    .sort((a, b) => a.name.localeCompare(b.name, 'ru'))
  if (subroute === 'students') return members
  if (method !== 'POST') checkVersion(current, version)
  if (method === 'DELETE' && current) {
    db.groups = db.groups.filter((c) => c.id !== id)
    for (const member of members) notify(db, member.id, closed(current))
    return { ok: true }
  }
  const details = prepareClub(
    data,
    current,
    all,
    members,
    (teacher) => coaches.some((c) => c.id === teacher),
    list,
  )
  if (!group) {
    const created = { ...details, id: db.nextClub++, version: 1, members: [] }
    db.groups.push(created)
    return { ok: true, id: created.id }
  }
  Object.assign(group, details)
  group.version++
  for (const member of members) notify(db, member.id, changed(details))
  return { ok: true, id }
}

// All profiles in the Pages demo share one snapshot within this browser.
export async function pagesRequest<T>(
  key: string,
  student: number,
  admin: boolean,
  route: string,
  method: string,
  data: unknown,
) {
  function run() {
    const stored = localStorage.getItem(key)
    const db: Demo = stored ? JSON.parse(stored) : initialize()
    try {
      const result = serve(db, student, admin, route, method, data)
      if (!stored || method !== 'GET') localStorage.setItem(key, JSON.stringify(db))
      return result as T
    } catch (error) {
      if (error instanceof z.ZodError) throw new Error(validationMessage(error))
      throw error
    }
  }
  return navigator.locks ? navigator.locks.request(key, run) : run()
}
