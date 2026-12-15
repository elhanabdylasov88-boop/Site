export const days = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб']
export const categories = ['Спорт', 'Языки', 'Технологии', 'Творчество', 'Интеллект'] as const
export type Slot = { day: number; start: string; end: string }

export type ClubDetails = {
  name: string
  category: (typeof categories)[number]
  art: number
  program: string
  level: string
  ages: string
  room: string
  equipment: string
  capacity: number
  coachId: number
  slots: Slot[]
}

export type Club = ClubDetails & {
  id: number
  version: number
  count: number
  joined: boolean
}

export type Coach = {
  id: number
  name: string
  specialty: string
  experience: string
  email: string
}
export type Student = { id: number; name: string; grade: string }
export type Notice = { id: number; message: string; created: number; seen: number }
export type Snapshot = {
  clubs: Club[]
  coaches: Coach[]
  students: Student[]
  notices: Notice[]
}

export function minutes(time: string) {
  const [hours, mins] = time.split(':').map(Number)
  return hours * 60 + mins
}

// Times are always normalized to HH:mm (24-hour school time).
export function overlaps(a: Slot, b: Slot) {
  return a.day === b.day && a.start < b.end && b.start < a.end
}

export function conflicts(candidate: Pick<ClubDetails, 'slots'>, existing: Club[]) {
  return candidate.slots.flatMap((slot) =>
    existing.flatMap((club) =>
      club.slots
        .filter((other) => overlaps(slot, other))
        .map((other) => ({
          club,
          day: slot.day,
          start: slot.start > other.start ? slot.start : other.start,
          end: slot.end < other.end ? slot.end : other.end,
        })),
    ),
  )
}

export function scheduleText(slots: Slot[]) {
  const groups = new Map<string, string[]>()
  for (const slot of slots) {
    const range = slot.start + '–' + slot.end
    if (!groups.has(range)) groups.set(range, [])
    groups.get(range)!.push(days[slot.day])
  }
  return Array.from(groups, ([range, names]) => names.join(', ') + ' ' + range).join(' · ')
}

export function collisionText(candidate: Club, hit: ReturnType<typeof conflicts>[number]) {
  return (
    days[hit.day] +
    ' · ' +
    hit.club.name +
    ' и ' +
    candidate.name +
    ' пересекаются с ' +
    hit.start +
    ' до ' +
    hit.end
  )
}
