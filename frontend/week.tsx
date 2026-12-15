import { useState } from 'react'
import { motion, AnimatePresence } from 'motion/react'
import { TbX, TbArrowUpRight, TbCalendar, TbChevronDown, TbCheck, TbPlus } from 'react-icons/tb'
import { PiWaveformBold } from 'react-icons/pi'
import { collisionText, conflicts, days, minutes, overlaps, type Club, type Slot } from '../shared/schedule'
import { Action, artwork, spring } from './ui'

type WeekProps = {
  clubs: Club[]
  preview?: Club
  cancel: (club: Club) => void
  select: (club: Club) => void
  alternatives: (club: Club) => void
  pick: (day: number) => void
  pulse: number
}

type Placement = (s: Slot) => { left: string; width: string }

function Clip({
  club,
  slot,
  ghost,
  place,
  open,
  warning,
  pulse,
  label,
}: {
  club: Club
  slot: Slot
  ghost?: boolean
  place: Placement
  open: () => void
  warning?: boolean
  pulse: number
  label?: { left: string; width: string }
}) {
  const [, Icon, color] = artwork[club.art]
  return (
    <motion.button
      className={'clip' + (ghost ? ' ghost' : '') + (warning ? ' collision' : '')}
      style={{ ...place(slot), backgroundColor: ghost ? undefined : color }}
      data-booking={ghost ? undefined : club.id}
      title={club.name + ' · ' + slot.start + '–' + slot.end}
      aria-label={
        (ghost ? 'Примерка · ' : '') + club.name + ' ' + days[slot.day] + ' ' + slot.start + '–' + slot.end
      }
      onClick={open}
      initial={{ scale: 0.95, opacity: 0 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={spring}
      layoutId={ghost ? undefined : 'slot-' + club.id + '-' + slot.day + '-' + slot.start}
    >
      <motion.span
        key={warning ? pulse : 0}
        className="clipBody"
        style={label}
        initial={{ x: 0 }}
        animate={warning ? { x: [0, -4, 3, -2, 0] } : { x: 0 }}
        transition={{ duration: 0.36 }}
      >
        <Icon className="instrument" />
        <span className="clipText">
          <b>{club.name}</b>
          <span>
            {slot.start} – {slot.end}
          </span>
        </span>
        <PiWaveformBold className="wave" />
      </motion.span>
    </motion.button>
  )
}

// Keep the dashed outline on the real interval. Move only the caption away from occupied time.
function caption(slot: Slot, existing: Slot[], first: number, end: number) {
  const busy = existing.filter((e) => overlaps(e, slot))
  if (!busy.length) return
  const right = Math.max(...busy.map((s) => minutes(s.end)))
  const left = Math.min(...busy.map((s) => minutes(s.start)))
  const roomAfter =
    Math.min(end * 60, ...existing.map((s) => minutes(s.start)).filter((t) => t >= right)) - right
  const roomBefore =
    left - Math.max(first * 60, ...existing.map((s) => minutes(s.end)).filter((t) => t <= left))
  const after = roomAfter >= 60 || roomAfter >= roomBefore
  const width = Math.min(70, after ? roomAfter : roomBefore)
  const scale = 100 / (minutes(slot.end) - minutes(slot.start))
  return {
    left: ((after ? right : left - width) - minutes(slot.start)) * scale + '%',
    width: width * scale + '%',
  }
}

export function Week({ clubs, preview, cancel, select, alternatives, pick, pulse }: WeekProps) {
  const [day, setDay] = useState(-1)
  const [opened, setOpened] = useState<number>()
  const mine = clubs.filter((c) => c.joined)
  const ghost = preview && !preview.joined ? preview : undefined
  const hits = ghost ? conflicts(ghost, mine) : []
  const all = [...mine, ...(ghost ? [ghost] : [])].flatMap((c) => c.slots)
  const first = Math.min(14, ...all.map((s) => Math.floor(minutes(s.start) / 60)))
  const end = Math.max(19, ...all.map((s) => Math.ceil(minutes(s.end) / 60)))
  const hours = end - first
  const place: Placement = (s) => ({
    left: ((minutes(s.start) / 60 - first) / hours) * 100 + '%',
    width: ((minutes(s.end) - minutes(s.start)) / (hours * 60)) * 100 + '%',
  })
  const isConflict = !!ghost && hits.length > 0
  const notice = isConflict
    ? collisionText(ghost, hits[0]) + (hits.length > 1 ? ' (+' + (hits.length - 1) + ')' : '')
    : preview
      ? preview.name +
        ' · ' +
        (preview.joined
          ? 'Вы уже записаны'
          : preview.count === preview.capacity
            ? 'Нет свободных мест'
            : 'Время свободно')
      : 'Выберите кружок, чтобы примерить его к неделе'

  return (
    <main className="week">
      <div className="weekHead">
        <h1>Моя неделя</h1>
        <label className="when">
          <TbCalendar />
          <select aria-label="Показать день" value={day} onChange={(e) => setDay(+e.target.value)}>
            <option value={-1}>Каждую неделю</option>
            {['Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница', 'Суббота'].map((s, i) => (
              <option key={s} value={i}>
                {s}
              </option>
            ))}
          </select>
          <TbChevronDown />
        </label>
      </div>
      <div className="gridScroll">
        <div className="timeline" style={{ minWidth: hours * 98 + 78 }}>
          <div className="ruler">
            {Array.from({ length: hours * 8 + 1 }, (_, i) => (
              <span
                key={i}
                className={i % 8 === 0 ? 'hour' : i % 4 === 0 ? 'half' : 'minor'}
                style={{ left: (i / (hours * 8)) * 100 + '%' }}
              >
                {i % 8 === 0 && <span>{String(first + i / 8).padStart(2, '0')}:00</span>}
              </span>
            ))}
          </div>
          <div className="tracks">
            <div className="guides">
              {Array.from({ length: hours * 2 + 1 }, (_, i) => (
                <span
                  key={i}
                  className={i % 2 ? 'half' : ''}
                  style={{ left: (i / (hours * 2)) * 100 + '%' }}
                />
              ))}
            </div>
            {days.map((name, i) => {
              if (day !== -1 && day !== i) return null
              const entries = mine.flatMap((club) =>
                club.slots.filter((s) => s.day === i).map((slot) => ({ club, slot })),
              )
              const proposed = ghost?.slots.filter((s) => s.day === i) ?? []
              const overlap = hits.filter((hit) => hit.day === i)
              return (
                <motion.div
                  className="track"
                  key={name}
                  initial={{ y: 10, opacity: 0 }}
                  animate={{ y: 0, opacity: 1 }}
                  transition={{ ...spring, delay: i * 0.05 }}
                >
                  <button className="weekday" onClick={() => pick(i)} title={'Кружки · ' + name}>
                    {name}
                  </button>
                  <div className="lane">
                    <button className="free" onClick={() => pick(i)} aria-label={'Найти кружок · ' + name}>
                      <TbPlus />
                    </button>
                    {entries.map(({ club, slot }) => (
                      <div className="bookingClip" key={slot.start}>
                        <Clip
                          club={club}
                          slot={slot}
                          place={place}
                          open={() => select(club)}
                          pulse={pulse}
                          warning={overlap.some((h) => h.club.id === club.id)}
                        />
                        <button
                          className="cancel"
                          aria-label={'Отменить запись · ' + club.name + ' · ' + name}
                          title="Отменить запись на весь кружок"
                          style={{ left: ((minutes(slot.end) / 60 - first) / hours) * 100 + '%' }}
                          onClick={() => cancel(club)}
                        >
                          <TbX />
                        </button>
                      </div>
                    ))}
                    {ghost &&
                      proposed.map((slot) => {
                        const label = caption(
                          slot,
                          entries.map((e) => e.slot),
                          first,
                          end,
                        )
                        return (
                          <Clip
                            key={'ghost-' + slot.start}
                            club={ghost}
                            slot={slot}
                            ghost
                            place={place}
                            open={() => select(ghost)}
                            pulse={pulse}
                            warning={!!label}
                            label={label}
                          />
                        )
                      })}
                    {overlap.map((hit) => (
                      <span key={hit.start} className="hit" style={place(hit)} />
                    ))}
                  </div>
                </motion.div>
              )
            })}
          </div>
        </div>
      </div>
      <div className="agenda">
        {days.map((name, i) => {
          if (day !== -1 && day !== i) return null
          const meetings = [...mine, ...(ghost ? [ghost] : [])]
            .flatMap((c) => c.slots.filter((s) => s.day === i).map((s) => ({ ...s, club: c })))
            .sort((a, b) => a.start.localeCompare(b.start))
          return (
            <section key={i}>
              <button
                className="agendaTitle"
                aria-expanded={opened === i}
                onClick={() => setOpened(opened === i ? undefined : i)}
              >
                {name}
                <TbChevronDown />
              </button>
              <div>
                {meetings.map((s) => (
                  <button
                    key={s.club.id + s.start}
                    className={'meeting' + (s.club === ghost ? ' testing' : '')}
                    style={{
                      color:
                        s.club === ghost && hits.some((h) => h.day === i)
                          ? 'var(--red)'
                          : artwork[s.club.art][2],
                    }}
                    onClick={() => select(s.club)}
                  >
                    {s.club.name} · {s.start}–{s.end}
                    {opened === i && (
                      <small>
                        {s.club.room} · {s.club === ghost ? 'Примерка' : 'Вы записаны'}
                      </small>
                    )}
                  </button>
                ))}
                {(!meetings.length || opened === i) && (
                  <button className="link" onClick={() => pick(i)}>
                    Подобрать кружок
                  </button>
                )}
              </div>
            </section>
          )
        })}
      </div>
      <div className={'dock' + (isConflict ? ' alert' : '')}>
        <PiWaveformBold className="dockIcon" />
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.span
            className="message"
            key={notice}
            initial={{ opacity: 0, y: 5 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
          >
            {notice}
          </motion.span>
        </AnimatePresence>
        {preview && (
          <Action onClick={() => (isConflict ? alternatives(preview) : select(preview))}>
            {isConflict ? 'Найти замену' : preview.joined ? 'Моя запись' : 'Подробнее'}
            {preview.joined ? <TbCheck /> : <TbArrowUpRight />}
          </Action>
        )}
      </div>
    </main>
  )
}
