import { createRoot } from 'react-dom/client'
import { useCallback, useEffect, useRef, useState } from 'react'
import { motion, MotionConfig, AnimatePresence, useReducedMotion } from 'motion/react'
import { TbArrowRight, TbBell, TbCalendarWeek, TbCheck, TbChevronDown, TbList, TbX } from 'react-icons/tb'
import {
  conflicts,
  collisionText,
  scheduleText,
  type Club,
  type Coach,
  type ClubDetails,
  type Student,
} from '../shared/schedule'
import { useSchool, request } from './client'
import { Catalog, emptyFilter, FilterForm, filterClubs } from './catalog'
import { Week } from './week'
import { Studio } from './studio'
import { Action, Art, Drawer, Seats, Teacher, spring } from './ui'
import '@fontsource-variable/onest'
import '@fontsource/ibm-plex-mono/latin-500.css'
import './style.css'

type Panel = 'filters' | 'notifications' | 'account' | 'teacher' | 'details' | 'alternatives'
type Result = { ok: boolean; message?: string; conflict?: boolean; id?: number }

function Profile({ coach }: { coach: Coach }) {
  return (
    <div className="stack profile">
      <Teacher coach={coach} />
      <b>{coach.specialty}</b>
      <p>{coach.experience}</p>
      <a href={'mailto:' + coach.email}>{coach.email}</a>
    </div>
  )
}

function Summary({ club, open }: { club: Club; open: () => void }) {
  return (
    <button className="summary" onClick={open}>
      <Art index={club.art} />
      <span>
        <strong>{club.name}</strong>
        <small>{scheduleText(club.slots)}</small>
      </span>
      <TbArrowRight />
    </button>
  )
}

function App({ student, changeStudent }: { student: number; changeStudent: (id: number) => void }) {
  const [toast, setToast] = useState('')
  const announce = useCallback((message: string) => setToast(message), [])
  const { data, offline, refresh } = useSchool(student, announce)
  const [panel, show] = useState<Panel>()
  const [admin, setAdmin] = useState(false)
  const [selected, setSelected] = useState<number | undefined>(1)
  const [hovered, hover] = useState<number>()
  const [coachId, setCoachId] = useState<number>()
  const [filters, filter] = useState(emptyFilter)
  const [search, setSearch] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [creating, create] = useState(false)
  const [editSession, setEditSession] = useState(0)
  const [mobileWeek, setMobileWeek] = useState(false)
  const [pulse, setPulse] = useState(0)
  const [rosterOpen, setRosterOpen] = useState(false)
  const flight = useRef<{ id: number; rect: DOMRect; background: string } | undefined>(undefined)
  const reduced = useReducedMotion()
  const clubs = data?.clubs ?? []
  const mine = clubs.filter((c) => c.joined)
  const club = clubs.find((c) => c.id === selected)
  const visible = data ? filterClubs(clubs, filters, search, data.coaches) : []
  const preview = visible.find((c) => c.id === hovered) || visible.find((c) => c.id === selected)
  const conflictsNow = club ? conflicts(club, mine) : []

  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(''), 4200)
    return () => clearTimeout(timer)
  }, [toast])

  useEffect(() => {
    if (panel === 'details' || panel === 'alternatives') {
      if (!club) show(undefined)
    }
    setError('')
  }, [panel, club?.id])

  useEffect(() => {
    const event = flight.current
    if (!event || !mine.some((c) => c.id === event.id) || panel) return
    flight.current = undefined
    if (reduced) return
    const target = document.querySelector<HTMLElement>('[data-booking="' + event.id + '"]')
    if (!target || target.offsetWidth === 0) return
    const end = target.getBoundingClientRect()
    const fly = document.createElement('span')
    fly.className = 'flying cover'
    Object.assign(fly.style, {
      top: event.rect.top + 'px',
      left: event.rect.left + 'px',
      backgroundPosition: event.background,
    })
    document.body.appendChild(fly)
    const animation = fly.animate(
      [
        { transform: 'scale(1)', opacity: 1 },
        {
          transform:
            'translate(' +
            (end.left - event.rect.left) +
            'px,' +
            (end.top - event.rect.top) +
            'px) scale(.45)',
          opacity: 0.1,
        },
      ],
      { duration: 520, easing: 'cubic-bezier(.28,.76,.28,1)' },
    )
    animation.onfinish = () => fly.remove()
  }, [data, panel, reduced])

  if (!data)
    return (
      <div className="loading">
        {offline ? (
          <button className="link" onClick={refresh}>
            Повторить подключение
          </button>
        ) : (
          'KutClub'
        )}
      </div>
    )
  const account = data.students.find((s) => s.id === student)!
  const unread = data.notices.filter((n) => !n.seen).length
  const teacher = data.coaches.find((t) => t.id === coachId)
  const alternatives = clubs
    .filter((c) => !c.joined && c.id !== selected && c.capacity > c.count && !conflicts(c, mine).length)
    .sort((a, b) => Number(b.category === club?.category) - Number(a.category === club?.category))

  function reset() {
    setSearch('')
    filter(emptyFilter)
  }
  function choose(c?: Club) {
    setSelected(c?.id)
    hover(undefined)
    create(false)
  }
  function openClub(c: Club) {
    choose(c)
    if (admin) {
      setMobileWeek(true)
      setEditSession((n) => n + 1)
      show(undefined)
    } else show('details')
  }
  function profile(t: Coach) {
    setCoachId(t.id)
    show('teacher')
  }
  function showAlternatives(c: Club) {
    choose(c)
    setPulse((n) => n + 1)
    show('alternatives')
  }
  async function mutate(path: string, method: string, body?: unknown) {
    setBusy(true)
    setError('')
    try {
      const result = await request<Result>(student, admin, path, method, body)
      return result
    } finally {
      await refresh()
      setBusy(false)
    }
  }
  async function enroll(c: Club) {
    try {
      const cover = document.querySelector<HTMLElement>('.detailTop .cover')
      const rect = cover?.getBoundingClientRect()
      const result = await mutate('enrollments/' + c.id, c.joined ? 'DELETE' : 'POST', { version: c.version })
      if (result.conflict) return showAlternatives(c)
      if (!result.ok) throw new Error(result.message)
      if (!c.joined && rect && cover) {
        flight.current = { id: c.id, rect, background: cover.style.backgroundPosition }
        setMobileWeek(true)
      }
      show(undefined)
      choose(c.joined ? undefined : c)
    } catch (e) {
      if (panel) setError((e as Error).message)
      else announce((e as Error).message)
    }
  }
  async function save(form: ClubDetails, version?: number) {
    const edit = club && !creating
    const result = await mutate(edit ? 'clubs/' + club.id : 'clubs', edit ? 'PUT' : 'POST', {
      ...form,
      version,
    })
    reset()
    setSelected(result.id)
    create(false)
    setEditSession((n) => n + 1)
    announce(edit ? 'Изменения сохранены' : 'Кружок создан')
  }
  async function remove(c: Club) {
    await mutate('clubs/' + c.id, 'DELETE', { version: c.version })
    choose(clubs.find((item) => item.id !== c.id))
    announce('Кружок удалён')
  }

  function switchRole(next: boolean) {
    if (admin === next) return
    setAdmin(next)
    reset()
    choose(club ?? clubs[0])
    setMobileWeek(false)
    show(undefined)
  }

  function userAvatar(s: Student) {
    return s.id === 1 ? (
      <Art avatar index={0} />
    ) : (
      <span className="initials">
        {s.name
          .split(' ')
          .map((w) => w[0])
          .join('')}
      </span>
    )
  }
  const titles = {
    filters: 'Фильтры',
    notifications: 'Уведомления',
    account: 'Профиль ученика',
    details: 'О кружке',
    alternatives: 'Свободные варианты',
    teacher: 'Преподаватель',
  }

  const notification = (
    <AnimatePresence>
      {toast && (
        <motion.div
          role="status"
          className="toast"
          initial={{ y: -10, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: -18, opacity: 0 }}
        >
          <TbBell />
          {toast}
          <button aria-label="Скрыть" onClick={() => setToast('')}>
            <TbX />
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  )
  return (
    <>
      <header>
        <div className="brand">
          <img alt="" src={import.meta.env.BASE_URL + 'wave.png'} />
          KutClub
        </div>
        <div className="subtitle">Школьные кружки</div>
        <button
          className="bell"
          aria-label={'Уведомления · непрочитано ' + unread}
          onClick={() => show('notifications')}
        >
          <TbBell />
          {unread > 0 && <motion.span key={unread} initial={{ scale: 0 }} animate={{ scale: 1 }} />}
        </button>
        <div className="roles">
          {['Ученик', 'Администратор'].map((name, i) => (
            <motion.button
              key={i}
              disabled={busy}
              aria-pressed={admin === Boolean(i)}
              onClick={() => switchRole(Boolean(i))}
              whileTap={{ scale: 0.94 }}
            >
              {admin === Boolean(i) && <motion.span layoutId="role" transition={spring} />}
              {name}
            </motion.button>
          ))}
        </div>
        <button
          className="account"
          aria-label="Профиль"
          onClick={() => {
            setRosterOpen(false)
            show('account')
          }}
        >
          {userAvatar(account)}
          <TbChevronDown />
        </button>
      </header>

      <div className={'workspace' + (mobileWeek ? ' showWeek' : '')}>
        <Catalog
          clubs={visible}
          coaches={data.coaches}
          selected={selected}
          admin={admin}
          activeFilter={
            filters.category !== '' || filters.day >= 0 || filters.available || filters.compatible
          }
          preview={(c) => hover(c?.id)}
          choose={(c) => {
            if (admin && c) openClub(c)
            else choose(c)
          }}
          details={openClub}
          teacher={profile}
          create={() => {
            choose()
            create(true)
            setMobileWeek(true)
          }}
          openFilters={() => show('filters')}
          reset={reset}
          search={search}
          setSearch={setSearch}
        />
        {admin ? (
          <Studio
            key={(creating ? 'new' : selected) + '-' + editSession}
            club={creating ? undefined : club}
            student={student}
            coaches={data.coaches}
            save={save}
            remove={remove}
            busy={busy}
          />
        ) : (
          <Week
            clubs={clubs}
            preview={preview}
            cancel={(c) => {
              if (!busy) enroll(c)
            }}
            pulse={pulse}
            select={openClub}
            alternatives={showAlternatives}
            pick={(day) => {
              setSearch('')
              filter({ ...emptyFilter, day })
              setMobileWeek(false)
              show('filters')
            }}
          />
        )}
      </div>
      <nav className="mobileTabs">
        <button aria-pressed={!mobileWeek} onClick={() => setMobileWeek(false)}>
          <TbList />
          Кружки
        </button>
        <button aria-pressed={mobileWeek} onClick={() => setMobileWeek(true)}>
          <TbCalendarWeek />
          {admin ? 'Студия' : 'Моя неделя'}
        </button>
      </nav>
      <AnimatePresence>
        {panel && (
          <Drawer title={titles[panel]} close={() => show(undefined)}>
            {panel !== 'notifications' && notification}
            {error && <p role="alert">{error}</p>}
            {panel === 'filters' && (
              <FilterForm
                filters={filters}
                apply={(f) => {
                  filter(f)
                  show(undefined)
                }}
              />
            )}
            {panel === 'notifications' && (
              <div className="stack">
                {!!unread && (
                  <button
                    className="link"
                    disabled={busy}
                    onClick={() =>
                      mutate('notices/read', 'PUT', { latest: data.notices[0].id }).catch((e) =>
                        setError(e.message),
                      )
                    }
                  >
                    <TbCheck />
                    Прочитать все ({unread})
                  </button>
                )}
                {!data.notices.length && <p>Уведомлений пока нет</p>}
                {data.notices.map((n) => (
                  <div className={'notice' + (n.seen ? '' : ' new')} key={n.id}>
                    {n.message}
                    <small>
                      {new Date(n.created).toLocaleString('ru-RU', {
                        dateStyle: 'short',
                        timeStyle: 'short',
                      })}
                    </small>
                  </div>
                ))}
              </div>
            )}
            {panel === 'account' && (
              <div className="stack">
                <div className="teacher">
                  {userAvatar(account)}
                  <div>
                    <strong>{account.name}</strong>
                    <small>{account.grade} класс</small>
                  </div>
                </div>
                <button className="link" onClick={() => setRosterOpen(!rosterOpen)}>
                  Сменить ученика
                  <TbChevronDown />
                </button>
                {rosterOpen && (
                  <div className="people">
                    {data.students.map((s) => (
                      <button
                        className="row"
                        key={s.id}
                        onClick={() => {
                          changeStudent(s.id)
                          show(undefined)
                        }}
                      >
                        {s.name}
                        <small>{s.grade}</small>
                      </button>
                    ))}
                  </div>
                )}
                <h3>Мои кружки · {mine.length}</h3>
                {!mine.length && <p>Выберите первое занятие в каталоге</p>}
                {mine.map((c) => (
                  <div key={c.id} className="booking">
                    <Summary club={c} open={() => openClub(c)} />
                    {!admin && (
                      <button className="link danger" disabled={busy} onClick={() => enroll(c)}>
                        Отменить запись
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
            {panel === 'teacher' && teacher && (
              <>
                <Profile coach={teacher} />
                {clubs
                  .filter((c) => c.coachId === teacher.id)
                  .map((c) => (
                    <Summary key={c.id} club={c} open={() => openClub(c)} />
                  ))}
              </>
            )}
            {panel === 'details' && club && (
              <div className="stack detail">
                <div className="detailTop">
                  <Art index={club.art} shared />
                  <div>
                    <small>{club.category}</small>
                    <h2>{club.name}</h2>
                  </div>
                </div>
                <Teacher
                  coach={data.coaches.find((t) => t.id === club.coachId)!}
                  onClick={() => profile(data.coaches.find((t) => t.id === club.coachId)!)}
                />
                <div className="info">
                  <h3>Программа</h3>
                  <p>{club.program}</p>
                </div>
                <dl>
                  {[
                    ['Расписание', scheduleText(club.slots)],
                    ['Место', club.room],
                    ['Уровень', club.level],
                    ['Возраст', club.ages],
                    ['Инвентарь', club.equipment],
                  ].map(([k, v]) => (
                    <div key={k}>
                      <dt>{k}</dt>
                      <dd>{v}</dd>
                    </div>
                  ))}
                </dl>
                <div className="row">
                  <Seats club={club} />
                  <span>Свободно мест · {club.capacity - club.count}</span>
                </div>
                {!club.joined &&
                  conflictsNow.map((hit) => (
                    <span className="problem" key={hit.day + hit.start}>
                      {collisionText(club, hit)}
                    </span>
                  ))}
                <div className="actions">
                  {club.joined ? (
                    <button className="secondary danger" disabled={busy} onClick={() => enroll(club)}>
                      Отменить запись
                    </button>
                  ) : (
                    <Action disabled={busy || club.capacity <= club.count} onClick={() => enroll(club)}>
                      {club.capacity <= club.count ? 'Нет мест' : 'Записаться'}
                      <TbArrowRight />
                    </Action>
                  )}
                  {!club.joined && (conflictsNow.length > 0 || club.count === club.capacity) && (
                    <button className="secondary" onClick={() => showAlternatives(club)}>
                      Найти замену
                    </button>
                  )}
                </div>
              </div>
            )}
            {panel === 'alternatives' && club && (
              <div className="stack">
                {toast !== conflictsNow.map((hit) => collisionText(club, hit)).join('. ') &&
                  conflictsNow.map((hit) => (
                    <div className="problem" key={hit.day + hit.start}>
                      {collisionText(club, hit)}
                    </div>
                  ))}
                <h3>Без пересечений, с местами</h3>
                {alternatives.length ? (
                  alternatives.map((c) => <Summary key={c.id} club={c} open={() => openClub(c)} />)
                ) : (
                  <p>Сейчас подходящих групп нет</p>
                )}
              </div>
            )}
          </Drawer>
        )}
      </AnimatePresence>
      {offline && (
        <button className="offline" onClick={refresh}>
          Нет связи · Повторить
        </button>
      )}
      {!panel && notification}
    </>
  )
}

const profileKey =
  import.meta.env.MODE === 'pages'
    ? 'kutclub-student:' + new URL('.', location.href).pathname
    : 'kutclub-student'

function School() {
  const [student, setStudent] = useState(Number(localStorage.getItem(profileKey)) || 1)
  return (
    <MotionConfig reducedMotion="user" transition={spring}>
      <App
        key={student}
        student={student}
        changeStudent={(id) => {
          localStorage.setItem(profileKey, String(id))
          setStudent(id)
        }}
      />
    </MotionConfig>
  )
}

createRoot(document.getElementById('root')!).render(<School />)
