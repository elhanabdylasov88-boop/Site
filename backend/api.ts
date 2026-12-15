import express, { type Response } from 'express'
import type { DatabaseSync } from 'node:sqlite'
import { z } from 'zod'
import { categories, conflicts, collisionText, overlaps, scheduleText } from '../shared/schedule.ts'
import { insertClub, listClubs, notify, roster, snapshot, transaction } from '../database/store.ts'

const text = z.string().trim().min(1).max(120)
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)
const slot = z
  .object({ day: z.int().min(0).max(5), start: time, end: time })
  .refine((s) => s.start < s.end, 'Окончание занятия должно быть позже начала')
const details = z.object({
  name: text.max(50),
  category: z.enum(categories),
  art: z.int().min(0).max(8),
  program: z.string().trim().min(1).max(3000),
  level: text,
  ages: text,
  room: text,
  equipment: z.string().trim().min(1).max(500),
  capacity: z.int().min(1).max(500),
  coachId: z.int().positive(),
  slots: z
    .array(slot)
    .min(1)
    .max(42)
    .refine(
      (slots) => !slots.some((a, i) => slots.slice(i + 1).some((b) => overlaps(a, b))),
      'Занятия кружка пересекаются между собой',
    ),
})

class RequestError extends Error {
  status: number
  constructor(message: string, status = 409) {
    super(message)
    this.status = status
  }
}

export function api(db: DatabaseSync) {
  const app = express()
  const streams = new Set<Response>()
  app.use(express.json({ limit: '64kb' }))
  app.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store')
    next()
  })
  app.get('/events', (req, res) => {
    res.set({ 'Content-Type': 'text/event-stream', 'X-Accel-Buffering': 'no' })
    res.write('retry: 2000\ndata: refresh\n\n')
    streams.add(res)
    const heartbeat = setInterval(() => res.write(': ping\n\n'), 20000)
    req.on('close', () => {
      clearInterval(heartbeat)
      streams.delete(res)
    })
  })

  // The role switch and profile picker are for a shared demo school.
  app.use((req, res, next) => {
    const student = Number(req.get('X-Student'))
    if (!Number.isSafeInteger(student) || !db.prepare('SELECT 1 FROM students WHERE id=?').get(student)) {
      throw new RequestError('Выберите ученика', 400)
    }
    res.locals.student = student
    const admin = req.get('X-Role') === 'admin'
    if ((req.path.startsWith('/clubs') && !admin) || (req.path.startsWith('/enrollments') && admin)) {
      throw new RequestError('Переключите роль', 403)
    }
    next()
  })

  function mutate(res: Response, operation: () => object) {
    const result = transaction(db, operation)
    res.json(result)
    for (const stream of streams) stream.write('data: refresh\n\n')
  }

  app.get('/state', (_, res) => res.json(snapshot(db, res.locals.student)))
  app.put('/notices/read', (req, res) =>
    mutate(res, () => {
      const latest = z.int().positive().parse(req.body?.latest)
      db.prepare('UPDATE notices SET seen=1 WHERE student=? AND id<=?').run(res.locals.student, latest)
      return { ok: true }
    }),
  )

  app.post('/enrollments/:id', (req, res) =>
    mutate(res, () => {
      const student = res.locals.student
      const all = listClubs(db, student)
      const club = all.find((c) => c.id === Number(req.params.id))
      if (!club) throw new RequestError('Кружок удалён', 404)
      if (club.joined) return { ok: true }
      if (club.version !== req.body?.version)
        throw new RequestError('Кружок изменился. Проверьте расписание.')
      if (club.count >= club.capacity) throw new RequestError('В группе нет мест')
      const hits = conflicts(
        club,
        all.filter((c) => c.joined),
      )
      if (hits.length) {
        const message = hits.map((hit) => collisionText(club, hit)).join('. ')
        notify(db, student, message)
        return { ok: false, conflict: true, message }
      }
      db.prepare('INSERT INTO enrollments VALUES (?,?)').run(student, club.id)
      notify(db, student, 'Вы записаны в «' + club.name + '». ' + scheduleText(club.slots))
      return { ok: true }
    }),
  )

  app.delete('/enrollments/:id', (req, res) =>
    mutate(res, () => {
      const student = res.locals.student
      const club = listClubs(db, student).find((c) => c.id === Number(req.params.id))
      if (club?.joined) {
        db.prepare('DELETE FROM enrollments WHERE student=? AND club=?').run(student, club.id)
        notify(db, student, 'Запись отменена · ' + club.name)
      }
      return { ok: true }
    }),
  )

  app.get('/clubs/:id/students', (req, res) => res.json(roster(db, Number(req.params.id))))
  app.post('/clubs', saveClub)
  app.route('/clubs/:id').put(saveClub).delete(saveClub)

  function saveClub(req: express.Request, res: Response) {
    mutate(res, () => {
      const all = listClubs(db, res.locals.student)
      const current = all.find((c) => c.id === Number(req.params.id))
      if (req.method !== 'POST') {
        if (!current) throw new RequestError('Кружок удалён', 404)
        if (current.version !== req.body?.version)
          throw new RequestError('Данные изменились. Откройте форму заново.')
      }
      const members = current ? roster(db, current.id) : []
      if (current && req.method === 'DELETE') {
        for (const s of members) notify(db, s.id, 'Кружок «' + current.name + '» закрыт. Занятия отменены.')
        db.prepare('DELETE FROM clubs WHERE id=?').run(current.id)
        return { ok: true }
      }
      const club = details.parse(req.body)
      club.slots.sort((a, b) => a.day - b.day || a.start.localeCompare(b.start))
      if (!db.prepare('SELECT 1 FROM coaches WHERE id=?').get(club.coachId)) {
        throw new RequestError('Выберите преподавателя', 400)
      }
      if (club.capacity < members.length) throw new RequestError('Уже записано учеников: ' + members.length)
      const other = all.filter((c) => c.id !== current?.id)
      const teacherHit = conflicts(
        club,
        other.filter((c) => c.coachId === club.coachId),
      )[0]
      if (teacherHit)
        throw new RequestError(
          'Преподаватель занят. ' + scheduleText([teacherHit]) + ' · ' + teacherHit.club.name,
        )
      if (!current) return { ok: true, id: insertClub(db, club) }
      if (JSON.stringify(current.slots) !== JSON.stringify(club.slots)) {
        for (const s of members) {
          const hit = conflicts(
            club,
            listClubs(db, s.id).filter((c) => c.joined && c.id !== current.id),
          )[0]
          if (hit)
            throw new RequestError(
              s.name + ' уже занимается в «' + hit.club.name + '» · ' + scheduleText([hit]),
            )
        }
      }
      const { capacity, coachId, ...payload } = club
      db.prepare('UPDATE clubs SET capacity=?, coachId=?, details=?, version=version+1 WHERE id=?').run(
        capacity,
        coachId,
        JSON.stringify(payload),
        current.id,
      )
      for (const s of members) {
        notify(
          db,
          s.id,
          'Администратор обновил «' + club.name + '». ' + scheduleText(club.slots) + ' · ' + club.room,
        )
      }
      return { ok: true, id: current.id }
    })
  }

  app.use((_req, res) => res.status(404).json({ message: 'Адрес не найден' }))
  const errors: express.ErrorRequestHandler = (err, _req, res, _next) => {
    if (err instanceof z.ZodError) {
      res
        .status(400)
        .json({
          message: err.issues[0].code === 'custom' ? err.issues[0].message : 'Проверьте поля и время занятий',
        })
    } else if (err instanceof RequestError) {
      res.status(err.status).json({ message: err.message })
    } else if (err.type === 'entity.parse.failed' || err.type === 'entity.too.large') {
      res.status(400).json({ message: 'Некорректный запрос' })
    } else {
      console.error(err)
      res.status(500).json({ message: 'Не удалось выполнить запрос' })
    }
  }
  app.use(errors)
  return app
}
