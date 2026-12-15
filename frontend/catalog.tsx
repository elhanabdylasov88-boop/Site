import { useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import {
  TbAdjustmentsHorizontal,
  TbArrowRight,
  TbCalendar,
  TbCheck,
  TbChevronUp,
  TbClock,
  TbPlus,
  TbSearch,
  TbX,
} from 'react-icons/tb'
import { categories, conflicts, days, scheduleText, type Club, type Coach } from '../shared/schedule'
import { Action, Art, Seats, Teacher, spring } from './ui'

export const emptyFilter = { category: '', day: -1, available: false, compatible: false }
export type Filters = typeof emptyFilter

export function filterClubs(clubs: Club[], f: Filters, search: string, coaches: Coach[]) {
  const mine = clubs.filter((c) => c.joined)
  return clubs.filter(
    (c) =>
      (!f.category || c.category === f.category) &&
      (f.day < 0 || c.slots.some((s) => s.day === f.day)) &&
      (!f.available || c.capacity > c.count) &&
      (!f.compatible || (!c.joined && conflicts(c, mine).length === 0)) &&
      [c.name, c.category, coaches.find((t) => t.id === c.coachId)?.name]
        .join(' ')
        .toLowerCase()
        .includes(search.trim().toLowerCase()),
  )
}

export function FilterForm({ filters, apply }: { filters: Filters; apply: (f: Filters) => void }) {
  const [form, set] = useState(filters)
  return (
    <div className="stack">
      <label>
        Направление
        <select value={form.category} onChange={(e) => set({ ...form, category: e.target.value })}>
          <option value="">Все направления</option>
          {categories.map((item) => (
            <option key={item}>{item}</option>
          ))}
        </select>
      </label>
      <div>День занятий</div>
      <div className="dayPicker">
        {days.map((day, i) => (
          <button
            key={day}
            aria-pressed={i === form.day}
            onClick={() => set({ ...form, day: i === form.day ? -1 : i })}
          >
            {day}
          </button>
        ))}
      </div>
      <label className="check">
        <input
          type="checkbox"
          checked={form.compatible}
          onChange={(e) => set({ ...form, compatible: e.target.checked })}
        />
        Только без конфликтов
      </label>
      <label className="check">
        <input
          type="checkbox"
          checked={form.available}
          onChange={(e) => set({ ...form, available: e.target.checked })}
        />
        Есть свободные места
      </label>
      <div className="actions">
        <button className="secondary" onClick={() => apply(emptyFilter)}>
          Сбросить
        </button>
        <Action onClick={() => apply(form)}>Применить</Action>
      </div>
    </div>
  )
}

type CatalogProps = {
  clubs: Club[]
  coaches: Coach[]
  selected?: number
  admin: boolean
  activeFilter: boolean
  preview: (club?: Club) => void
  choose: (club?: Club) => void
  details: (club: Club) => void
  teacher: (coach: Coach) => void
  openFilters: () => void
  reset: () => void
  create: () => void
  search: string
  setSearch: (text: string) => void
}

export function Catalog(p: CatalogProps) {
  const [searching, setSearching] = useState(false)
  return (
    <aside className="library" aria-label="Каталог кружков">
      <div className="libraryHead">
        {searching ? (
          <input
            autoFocus
            type="search"
            value={p.search}
            onChange={(e) => p.setSearch(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                setSearching(false)
                p.setSearch('')
              }
            }}
            placeholder="Кружок или тренер"
            aria-label="Поиск кружка"
          />
        ) : (
          <h1>Кружки</h1>
        )}
        <button
          className="square"
          aria-label={searching ? 'Закрыть поиск' : 'Поиск'}
          onClick={() => {
            setSearching(!searching)
            p.setSearch('')
          }}
        >
          {searching ? <TbX /> : <TbSearch />}
        </button>
        <button className="square" aria-pressed={p.activeFilter} aria-label="Фильтры" onClick={p.openFilters}>
          <TbAdjustmentsHorizontal />
        </button>
      </div>
      {p.admin && (
        <button className="addClub" onClick={p.create}>
          <TbPlus />
          Создать кружок
        </button>
      )}
      <div
        className="feed"
        onMouseLeave={() => p.preview()}
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget)) p.preview()
        }}
      >
        {!p.clubs.length && (
          <div className="empty">
            Нет подходящих кружков<button onClick={p.reset}>Сбросить фильтры</button>
          </div>
        )}
        <AnimatePresence mode="popLayout">
          {p.clubs.map((club, i) => {
            const current = p.selected === club.id
            const coach = p.coaches.find((t) => t.id === club.coachId)!
            const same = club.slots.every(
              (s) => s.start === club.slots[0].start && s.end === club.slots[0].end,
            )
            return (
              <motion.article
                layout="position"
                key={club.id}
                className={'entry' + (current ? ' selected' : '')}
                initial={{ y: 14, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ ...spring, delay: Math.min(i, 6) * 0.035, layout: spring }}
                onMouseEnter={() => p.preview(club)}
                onFocus={() => p.preview(club)}
              >
                <div className="line">
                  <button
                    className="clubMain"
                    onClick={() => p.details(club)}
                    aria-label={'Открыть · ' + club.name}
                  >
                    <Art index={club.art} shared={current} />
                    <span className="clubInfo">
                      <strong>
                        {club.name}
                        {club.joined && <TbCheck className="tick" aria-label="Вы записаны" />}
                      </strong>
                      <span className="facts">
                        <span className="times">
                          {same ? (
                            <>
                              <span>
                                <TbCalendar />
                                {club.slots.map((s) => days[s.day]).join('  ')}
                              </span>
                              <span>
                                <TbClock />
                                {club.slots[0].start} – {club.slots[0].end}
                              </span>
                            </>
                          ) : (
                            <span className="varied">{scheduleText(club.slots)}</span>
                          )}
                        </span>
                        <Seats club={club} />
                      </span>
                    </span>
                  </button>
                  <button
                    className={current ? 'collapse' : 'arrow'}
                    aria-label={
                      (p.admin ? 'Изменить · ' : current ? 'Свернуть · ' : 'Примерить · ') + club.name
                    }
                    onClick={() => {
                      p.preview()
                      p.choose(current && !p.admin ? undefined : club)
                    }}
                  >
                    {current && !p.admin ? <TbChevronUp /> : <TbArrowRight />}
                  </button>
                </div>
                {current && (
                  <motion.div
                    className="expanded"
                    initial={{ opacity: 0, y: -6 }}
                    animate={{ opacity: 1, y: 0 }}
                  >
                    <Teacher coach={coach} onClick={() => p.teacher(coach)} />
                    <button
                      className="arrow"
                      onClick={() => p.details(club)}
                      aria-label={'Подробнее · ' + club.name}
                    >
                      <TbArrowRight />
                    </button>
                  </motion.div>
                )}
              </motion.article>
            )
          })}
        </AnimatePresence>
      </div>
    </aside>
  )
}
