import { useEffect, useState, type FormEvent } from 'react'
import { TbPlus, TbTrash, TbUsers, TbX, TbCheck } from 'react-icons/tb'
import { categories, days, type Club, type Coach, type Student, type ClubDetails } from '../shared/schedule'
import { Action, Art, artwork, Drawer } from './ui'
import { request } from './client'

type Props = {
  club?: Club
  student: number
  coaches: Coach[]
  save: (data: ClubDetails, version?: number) => Promise<void>
  remove: (club: Club) => Promise<void>
  busy: boolean
}

export function Studio({ club, student, coaches, save, remove, busy }: Props) {
  const [form, set] = useState<ClubDetails>(
    club ?? {
      name: '',
      category: 'Спорт',
      art: 0,
      program: '',
      level: 'Любой',
      ages: '10–17 лет',
      room: '',
      equipment: 'Не требуется',
      capacity: 15,
      coachId: coaches[0].id,
      slots: [{ day: 0, start: '15:00', end: '16:00' }],
    },
  )
  const [version] = useState(club?.version)
  const [mode, show] = useState<'roster' | 'delete'>()
  const [members, setMembers] = useState<Student[]>([])
  const [error, setError] = useState('')
  useEffect(() => {
    if (!club || mode !== 'roster') return
    let active = true
    request<Student[]>(student, true, 'clubs/' + club.id + '/students')
      .then((result) => {
        if (active) setMembers(result)
      })
      .catch((err) => {
        if (active) setError(err.message)
      })
    return () => {
      active = false
    }
  }, [club, mode, student])

  function field(key: 'name' | 'ages' | 'room' | 'level' | 'equipment', label: string) {
    return (
      <label>
        {label}
        <input
          required
          maxLength={key === 'name' ? 50 : key === 'equipment' ? 500 : 120}
          value={form[key]}
          onChange={(e) => set({ ...form, [key]: e.target.value })}
        />
      </label>
    )
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError('')
    try {
      await save(form, version)
    } catch (e) {
      setError((e as Error).message)
    }
  }

  return (
    <main className="studio">
      <div className="studioHead">
        <h1>{club ? 'Админ-студия' : 'Новый кружок'}</h1>
        {club && (
          <>
            <button className="secondary" onClick={() => show('roster')}>
              <TbUsers />
              Ученики · {club.count}
            </button>
            <button className="square danger" aria-label="Удалить кружок" onClick={() => show('delete')}>
              <TbTrash />
            </button>
          </>
        )}
      </div>
      <form onSubmit={submit}>
        <div className="fields">
          {field('name', 'Название')}
          <label>
            Направление
            <select
              value={form.category}
              onChange={(e) => set({ ...form, category: e.target.value as ClubDetails['category'] })}
            >
              {categories.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
        </div>
        <fieldset>
          <legend>Обложка</legend>
          <div className="artPicker">
            {artwork.map(([label], i) => (
              <button
                key={i}
                aria-label={label}
                type="button"
                aria-pressed={form.art === i}
                onClick={() => set({ ...form, art: i })}
              >
                <Art index={i} />
              </button>
            ))}
          </div>
        </fieldset>
        <div className="fields">
          <label>
            Преподаватель
            <select value={form.coachId} onChange={(e) => set({ ...form, coachId: +e.target.value })}>
              {coaches.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Мест в группе
            <input
              type="number"
              min={Math.max(1, club?.count || 0)}
              max={500}
              required
              value={form.capacity || ''}
              onChange={(e) => set({ ...form, capacity: +e.target.value })}
            />
          </label>
          {field('level', 'Уровень')}
          {field('ages', 'Возраст')}
          {field('room', 'Аудитория или зал')}
          {field('equipment', 'Инвентарь')}
        </div>
        <label>
          Программа
          <textarea
            required
            maxLength={3000}
            value={form.program}
            onChange={(e) => set({ ...form, program: e.target.value })}
          />
        </label>
        <fieldset>
          <legend>Расписание</legend>
          {form.slots.map((s, i) => {
            const change = (key: keyof typeof s, value: string | number) =>
              set({
                ...form,
                slots: form.slots.map((slot, j) => (i === j ? { ...slot, [key]: value } : slot)),
              })
            return (
              <div className="editSlot" key={i}>
                <select aria-label="День" value={s.day} onChange={(e) => change('day', +e.target.value)}>
                  {days.map((day, index) => (
                    <option key={index} value={index}>
                      {day}
                    </option>
                  ))}
                </select>
                <input
                  type="time"
                  aria-label="Начало"
                  required
                  value={s.start}
                  onChange={(e) => change('start', e.target.value)}
                />
                <input
                  type="time"
                  aria-label="Конец"
                  required
                  value={s.end}
                  onChange={(e) => change('end', e.target.value)}
                />
                <button
                  type="button"
                  className="square"
                  aria-label="Убрать занятие"
                  disabled={form.slots.length === 1}
                  onClick={() => set({ ...form, slots: form.slots.filter((_, j) => i !== j) })}
                >
                  <TbX />
                </button>
              </div>
            )
          })}
          <button
            type="button"
            className="link"
            disabled={form.slots.length >= 42}
            onClick={() => {
              const last = form.slots.at(-1)!
              set({ ...form, slots: [...form.slots, { ...last, day: (last.day + 1) % 6 }] })
            }}
          >
            <TbPlus />
            Добавить занятие
          </button>
        </fieldset>
        <div className="studioSubmit">
          {error && <p role="alert">{error}</p>}
          {club && club.version !== version && (
            <p role="alert">Другой администратор изменил кружок. Откройте его заново.</p>
          )}
          <Action disabled={busy || club?.version !== version} submit>
            <TbCheck />
            {club ? 'Сохранить' : 'Создать'}
          </Action>
        </div>
      </form>
      {mode === 'roster' && club && (
        <Drawer title={'Ученики · ' + club.name} close={() => show(undefined)}>
          <div className="stack">
            <b>
              Занято {club.count} из {club.capacity} мест
            </b>
            {members.map((s) => (
              <div className="row" key={s.id}>
                {s.name}
                <small>{s.grade}</small>
              </div>
            ))}
          </div>
        </Drawer>
      )}
      {mode === 'delete' && club && (
        <Drawer title="Удалить кружок?" close={() => show(undefined)}>
          <p>Занятия «{club.name}» исчезнут из расписания. Записавшиеся ученики получат уведомление.</p>
          <div className="actions">
            <button className="secondary" onClick={() => show(undefined)}>
              Отмена
            </button>
            <button
              className="secondary danger"
              disabled={busy}
              onClick={async () => {
                try {
                  await remove(club)
                } catch (e) {
                  setError((e as Error).message)
                  show(undefined)
                }
              }}
            >
              Удалить
            </button>
          </div>
        </Drawer>
      )}
    </main>
  )
}
