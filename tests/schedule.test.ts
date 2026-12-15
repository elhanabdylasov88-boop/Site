import test from 'node:test'
import assert from 'node:assert/strict'
import { conflicts, overlaps, type Club } from '../shared/schedule.ts'

const first = { day: 0, start: '15:00', end: '16:00' }
for (const [label, day, start, end, expected] of [
  ['стык в стык', 0, '16:00', '17:00', false],
  ['разные дни', 1, '15:00', '16:00', false],
  ['раньше', 0, '12:30', '14:55', false],
  ['вложенный интервал', 0, '15:01', '15:59', true],
  ['совпадение', 0, '15:00', '16:00', true],
  ['одна минута', 0, '15:59', '16:01', true],
  ['совпадает конец', 0, '15:30', '16:00', true],
  ['совпадает начало', 0, '15:00', '15:20', true],
] as const) {
  test(label, () => {
    const b = { day, start, end }
    assert.equal(overlaps(first, b), expected)
    assert.equal(overlaps(b, first), expected)
  })
}

test('частичное пересечение многодневных занятий даёт точный день и минуты', () => {
  const judo = {
    name: 'Дзюдо',
    slots: [0, 2, 4].map((day) => ({ day, start: '15:00', end: '16:30' })),
  } as Club
  const football = { slots: [0, 3].map((day) => ({ day, start: '15:30', end: '17:00' })) }
  assert.deepEqual(conflicts(football, [judo]), [{ club: judo, day: 0, start: '15:30', end: '16:30' }])
})
