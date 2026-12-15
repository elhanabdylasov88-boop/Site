import { DatabaseSync } from 'node:sqlite'
import { clubs, coaches, students } from './seed.ts'
import {
  overlaps,
  type Club,
  type ClubDetails,
  type Coach,
  type Student,
  type Notice,
} from '../shared/schedule.ts'

export function transaction<T>(db: DatabaseSync, fn: () => T): T {
  db.exec('BEGIN IMMEDIATE')
  try {
    const result = fn()
    db.exec('COMMIT')
    return result
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}

export function openDatabase(path: string) {
  const db = new DatabaseSync(path)
  db.exec(`
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 5000;
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS students (
      id INTEGER PRIMARY KEY, name TEXT NOT NULL, grade TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS coaches (
      id INTEGER PRIMARY KEY, name TEXT NOT NULL, specialty TEXT NOT NULL,
      experience TEXT NOT NULL, email TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS clubs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      coachId INTEGER NOT NULL REFERENCES coaches,
      capacity INTEGER NOT NULL CHECK(capacity > 0),
      details TEXT NOT NULL CHECK(json_valid(details)),
      version INTEGER NOT NULL DEFAULT 1
    );
    CREATE TABLE IF NOT EXISTS enrollments (
      student INTEGER NOT NULL REFERENCES students,
      club INTEGER NOT NULL REFERENCES clubs ON DELETE CASCADE,
      PRIMARY KEY(student, club)
    );
    CREATE INDEX IF NOT EXISTS by_club ON enrollments(club);
    CREATE TABLE IF NOT EXISTS notices (
      id INTEGER PRIMARY KEY, student INTEGER NOT NULL REFERENCES students,
      message TEXT NOT NULL, created INTEGER NOT NULL, seen INTEGER NOT NULL DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS by_student ON notices(student, id);
  `)
  transaction(db, () => {
    if (db.prepare('SELECT id FROM students LIMIT 1').get()) return
    for (const s of students) db.prepare('INSERT INTO students VALUES (?,?,?)').run(s.id, s.name, s.grade)
    for (const c of coaches) {
      db.prepare('INSERT INTO coaches VALUES (?,?,?,?,?)').run(
        c.id,
        c.name,
        c.specialty,
        c.experience,
        c.email,
      )
    }
    const assigned = students.map(() => [] as ClubDetails[])
    for (const { count, joined, ...club } of clubs) {
      const id = insertClub(db, club)
      let remaining = count
      for (const [index, student] of students.entries()) {
        if (index === 0 && !joined) continue
        if (assigned[index].some((c) => c.slots.some((a) => club.slots.some((b) => overlaps(a, b))))) continue
        assigned[index].push(club)
        db.prepare('INSERT INTO enrollments VALUES (?,?)').run(student.id, id)
        if (--remaining === 0) break
      }
      if (remaining) throw new Error('Не удалось заполнить группу ' + club.name)
    }
    notify(db, 1, 'Вы записаны на дзюдо. Занятия в зале единоборств по понедельникам, средам и пятницам.')
  })
  return db
}

export function insertClub(db: DatabaseSync, { capacity, coachId, ...details }: ClubDetails) {
  return Number(
    db
      .prepare('INSERT INTO clubs (coachId, capacity, details) VALUES (?,?,?)')
      .run(coachId, capacity, JSON.stringify(details)).lastInsertRowid,
  )
}

export function listClubs(db: DatabaseSync, student: number): Club[] {
  return db
    .prepare(
      `
    SELECT c.*, COUNT(e.student) AS count, MAX(e.student = ?) AS joined
    FROM clubs c LEFT JOIN enrollments e ON c.id = e.club GROUP BY c.id ORDER BY c.id
  `,
    )
    .all(student)
    .map(({ details, joined, ...row }) => ({
      ...JSON.parse(String(details)),
      ...row,
      joined: Boolean(joined),
    }))
}

export function roster(db: DatabaseSync, club: number) {
  return db
    .prepare(
      `
    SELECT s.* FROM students s JOIN enrollments e ON s.id=e.student
    WHERE e.club=? ORDER BY s.name
  `,
    )
    .all(club) as Student[]
}

export function notify(db: DatabaseSync, student: number, message: string) {
  db.prepare('INSERT INTO notices (student,message,created) VALUES (?,?,?)').run(student, message, Date.now())
}

export function snapshot(db: DatabaseSync, student: number) {
  return {
    clubs: listClubs(db, student),
    coaches: db.prepare('SELECT * FROM coaches').all() as Coach[],
    students: db.prepare('SELECT * FROM students').all() as Student[],
    notices: db
      .prepare('SELECT id, message, created, seen FROM notices WHERE student=? ORDER BY id DESC')
      .all(student) as Notice[],
  }
}
