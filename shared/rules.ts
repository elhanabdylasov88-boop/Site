import { z } from 'zod'
import {
  categories,
  conflicts,
  collisionText,
  overlaps,
  scheduleText,
  type Club,
  type ClubDetails,
  type Student,
} from './schedule.ts'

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

export class RequestError extends Error {
  status: number
  constructor(message: string, status = 409) {
    super(message)
    this.status = status
  }
}

export function enrollmentConflict(club: Club, all: Club[], version: unknown) {
  if (club.version !== version) throw new RequestError('Кружок изменился. Проверьте расписание.')
  if (club.count >= club.capacity) throw new RequestError('В группе нет мест')
  return conflicts(
    club,
    all.filter((c) => c.joined),
  )
    .map((hit) => collisionText(club, hit))
    .join('. ')
}

export function checkVersion(current: Club | undefined, version: unknown) {
  if (!current) throw new RequestError('Кружок удалён', 404)
  if (current.version !== version) throw new RequestError('Данные изменились. Откройте форму заново.')
}

export function prepareClub(
  input: unknown,
  current: Club | undefined,
  all: Club[],
  members: Student[],
  hasCoach: (id: number) => boolean,
  schedule: (id: number) => Club[],
): ClubDetails {
  const club = details.parse(input)
  club.slots.sort((a, b) => a.day - b.day || a.start.localeCompare(b.start))
  if (!hasCoach(club.coachId)) throw new RequestError('Выберите преподавателя', 400)
  if (club.capacity < members.length) throw new RequestError('Уже записано учеников: ' + members.length)
  const other = all.filter((c) => c.id !== current?.id && c.coachId === club.coachId)
  const teacherHit = conflicts(club, other)[0]
  if (teacherHit)
    throw new RequestError(
      'Преподаватель занят. ' + scheduleText([teacherHit]) + ' · ' + teacherHit.club.name,
    )
  if (current && JSON.stringify(current.slots) !== JSON.stringify(club.slots)) {
    for (const s of members) {
      const hit = conflicts(
        club,
        schedule(s.id).filter((c) => c.joined && c.id !== current.id),
      )[0]
      if (hit)
        throw new RequestError(s.name + ' уже занимается в «' + hit.club.name + '» · ' + scheduleText([hit]))
    }
  }
  return club
}

export function validationMessage(error: z.ZodError) {
  return error.issues[0].code === 'custom' ? error.issues[0].message : 'Проверьте поля и время занятий'
}

export const booked = (club: ClubDetails) => 'Вы записаны в «' + club.name + '». ' + scheduleText(club.slots)
export const cancelled = (club: ClubDetails) => 'Запись отменена · ' + club.name
export const closed = (club: ClubDetails) => 'Кружок «' + club.name + '» закрыт. Занятия отменены.'
export const changed = (club: ClubDetails) =>
  'Администратор обновил «' + club.name + '». ' + scheduleText(club.slots) + ' · ' + club.room
