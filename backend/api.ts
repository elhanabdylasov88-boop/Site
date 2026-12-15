import express, { type Response } from 'express'
import type { DatabaseSync } from 'node:sqlite'
import { z } from 'zod'
import {
  RequestError,
  checkVersion,
  enrollmentConflict,
  prepareClub,
  validationMessage,
  booked,
  cancelled,
  closed,
  changed,
} from '../shared/rules.ts'
import { insertClub, listClubs, notify, roster, snapshot, transaction } from '../database/store.ts'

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
      const message = enrollmentConflict(club, all, req.body?.version)
      if (message) {
        notify(db, student, message)
        return { ok: false, conflict: true, message }
      }
      db.prepare('INSERT INTO enrollments VALUES (?,?)').run(student, club.id)
      notify(db, student, booked(club))
      return { ok: true }
    }),
  )

  app.delete('/enrollments/:id', (req, res) =>
    mutate(res, () => {
      const student = res.locals.student
      const club = listClubs(db, student).find((c) => c.id === Number(req.params.id))
      if (club?.joined) {
        db.prepare('DELETE FROM enrollments WHERE student=? AND club=?').run(student, club.id)
        notify(db, student, cancelled(club))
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
      if (req.method !== 'POST') checkVersion(current, req.body?.version)
      const members = current ? roster(db, current.id) : []
      if (current && req.method === 'DELETE') {
        for (const s of members) notify(db, s.id, closed(current))
        db.prepare('DELETE FROM clubs WHERE id=?').run(current.id)
        return { ok: true }
      }
      const club = prepareClub(
        req.body,
        current,
        all,
        members,
        (id) => !!db.prepare('SELECT 1 FROM coaches WHERE id=?').get(id),
        (id) => listClubs(db, id),
      )
      if (!current) return { ok: true, id: insertClub(db, club) }
      const { capacity, coachId, ...payload } = club
      db.prepare('UPDATE clubs SET capacity=?, coachId=?, details=?, version=version+1 WHERE id=?').run(
        capacity,
        coachId,
        JSON.stringify(payload),
        current.id,
      )
      for (const s of members) {
        notify(db, s.id, changed(club))
      }
      return { ok: true, id: current.id }
    })
  }

  app.use((_req, res) => res.status(404).json({ message: 'Адрес не найден' }))
  const errors: express.ErrorRequestHandler = (err, _req, res, _next) => {
    if (err instanceof z.ZodError) {
      res.status(400).json({
        message: validationMessage(err),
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
