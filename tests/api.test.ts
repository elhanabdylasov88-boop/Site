import test, { type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { api } from '../backend/api.ts'
import { openDatabase, roster, snapshot } from '../database/store.ts'
import { conflicts } from '../shared/schedule.ts'

async function fixture(t: TestContext) {
  const db = openDatabase(':memory:')
  const server = api(db).listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => {
    server.close()
    db.close()
  })
  const address = server.address()
  assert(address && typeof address === 'object')
  const base = 'http://127.0.0.1:' + address.port + '/'
  async function send(
    path: string,
    method = 'POST',
    data: unknown = { version: 1 },
    id = 1,
    role = 'student',
  ) {
    const res = await fetch(base + path, {
      method,
      body: method === 'GET' ? undefined : JSON.stringify(data),
      headers: { 'X-Student': String(id), 'X-Role': role, 'Content-Type': 'application/json' },
    })
    return { status: res.status, body: await res.json() }
  }
  const admin = (path: string, method: string, data?: unknown) => send(path, method, data, 1, 'admin')
  return { db, send, admin, state: (id = 1) => snapshot(db, id) }
}

test('начальные группы заполнены реальными записями без накладок', async (t) => {
  const { db, state } = await fixture(t)
  for (const club of state().clubs) assert.equal(roster(db, club.id).length, club.count)
  for (const s of state().students) {
    const mine = state(s.id).clubs.filter((c) => c.joined)
    mine.forEach((c, i) => assert.deepEqual(conflicts(c, mine.slice(i + 1)), []))
  }
})

test('конфликт API не меняет число мест, создаёт уведомление, есть отметка прочтения', async (t) => {
  const { send, state } = await fixture(t)
  const denied = await send('enrollments/1')
  assert.equal(denied.body.ok, false)
  assert.equal(denied.body.conflict, true)
  assert.match(denied.body.message, /Пн · Дзюдо и Футбол.*15:30.*16:30/)
  assert.equal(state().clubs[0].count, 12)
  assert.equal(state().notices[0].message, denied.body.message)
  await send('notices/read', 'PUT', { latest: state().notices[0].id })
  assert(state().notices.every((n) => n.seen))
  assert.equal((await send('enrollments/8')).status, 409)
})

test('из двух запросов на последнее место проходит один, отмена освобождает место', async (t) => {
  const { admin, send, state } = await fixture(t)
  const club = state().clubs[8]
  assert.equal((await admin('clubs/9', 'PUT', { ...club, capacity: 5 })).status, 200)
  const book = (id: number) => send('enrollments/9', 'POST', { version: 2 }, id)
  const results = await Promise.all([book(1), book(35)])
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 409])
  const winner = results[0].status === 200 ? 1 : 35
  assert.equal(state().clubs[8].count, 5)
  await book(winner)
  assert.equal(state().clubs[8].count, 5)
  await send('enrollments/9', 'DELETE', {}, winner)
  assert.equal(state().clubs[8].count, 4)
  assert.equal((await book(winner === 1 ? 35 : 1)).status, 200)
})

test('параллельные записи одного ученика на пересекающиеся кружки', async (t) => {
  const { send, state } = await fixture(t)
  const results = await Promise.all([1, 6].map((id) => send('enrollments/' + id, 'POST', { version: 1 }, 35)))
  assert.equal(results.filter((r) => r.body.ok).length, 1)
  assert.equal(state(35).clubs.filter((c) => c.joined).length, 1)
})

test('студия проверяет поля, преподавателя, версию и расписание каждого ученика', async (t) => {
  const { admin, send, state } = await fixture(t)
  const club = state().clubs[3]
  const edit = (updates: object) => admin('clubs/4', 'PUT', { ...club, ...updates })
  assert.equal((await send('clubs', 'POST', club)).status, 403)
  assert.equal((await edit({ capacity: 8 })).status, 409)
  assert.equal((await edit({ slots: [] })).status, 400)
  assert.equal((await edit({ slots: [{ day: 1, start: '16:00', end: '16:00' }] })).status, 400)
  assert.equal((await edit({ slots: [...club.slots, ...club.slots] })).status, 400)
  assert.equal((await edit({ slots: [{ day: 2, start: '15:10', end: '16:00' }] })).status, 409)
  assert.equal((await admin('clubs', 'POST', club)).status, 409)
  assert.equal((await edit({ slots: [{ day: 1, start: '18:00', end: '19:00' }] })).status, 200)
  assert.equal((await edit({ room: '11' })).status, 409)
  const roster = await admin('clubs/4/students', 'GET')
  assert.equal(roster.body.length, 9)
  for (const s of roster.body) assert.match(state(s.id).notices[0].message, /18:00–19:00/)
  assert.equal(state(35).notices.length, 0)
})

test('создание, запись, удаление с уведомлением', async (t) => {
  const { admin, send, state } = await fixture(t)
  const created = await admin('clubs', 'POST', {
    ...state().clubs[0],
    name: 'Бег',
    slots: [{ day: 0, start: '16:30', end: '17:00' }],
    coachId: 5,
  })
  const id = created.body.id
  assert.ok(id)
  assert.equal((await send('enrollments/' + id)).body.ok, true)
  assert.equal((await admin('clubs/' + id, 'DELETE')).status, 200)
  assert.equal(
    state().clubs.some((c) => c.id === id),
    false,
  )
  assert.match(state().notices[0].message, /«Бег» закрыт/)
})
