import { useEffect, useRef, type ReactNode } from 'react'
import { AnimatePresence, motion, useReducedMotion, useSpring } from 'motion/react'
import { TbBallFootball, TbBook, TbBrush, TbCamera, TbChessKing, TbRobot, TbUsers, TbX } from 'react-icons/tb'
import { GiGuitar, GiKimono, GiTennisRacket } from 'react-icons/gi'
import type { Club, Coach } from '../shared/schedule'

export const artwork = [
  ['Футбол', TbBallFootball, '#70f3c8'],
  ['Робот', TbRobot, '#ff986a'],
  ['Теннис', GiTennisRacket, '#a7adff'],
  ['Дизайн', TbBrush, '#c9c0ff'],
  ['Шахматы', TbChessKing, '#9fb0ff'],
  ['Дзюдо', GiKimono, '#ffb361'],
  ['Английский', TbBook, '#91c4ff'],
  ['Музыка', GiGuitar, '#ffdf71'],
  ['Фото', TbCamera, '#73dde4'],
] as const

export const spring = { type: 'spring', stiffness: 420, damping: 34 } as const
export function Art({
  index,
  avatar = false,
  shared = false,
}: {
  index: number
  avatar?: boolean
  shared?: boolean
}) {
  const pos = (index % 3) * 50 + '% ' + Math.floor(index / 3) * 50 + '%'
  return (
    <motion.span
      aria-hidden="true"
      className={avatar ? 'avatar' : 'cover'}
      layoutId={shared ? 'active-cover' : undefined}
      style={{ backgroundPosition: pos }}
    />
  )
}

export function Seats({ club }: { club: Club }) {
  const ratio = club.count / club.capacity
  return (
    <span
      className={'seats' + (ratio >= 1 ? ' full' : '')}
      title={'Свободно мест: ' + (club.capacity - club.count)}
    >
      <span className="occupied">
        <TbUsers />
        <span className="counter" aria-label={'Занято ' + club.count + ' из ' + club.capacity}>
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.span key={club.count} initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '-100%' }}>
              {club.count}
            </motion.span>
          </AnimatePresence>{' '}
          / {club.capacity}
        </span>
      </span>
      <span className="bar">
        <motion.span initial={{ scaleX: 0 }} animate={{ scaleX: ratio }} transition={spring} />
      </span>
    </span>
  )
}

export function Teacher({ coach, onClick }: { coach: Coach; onClick?: () => void }) {
  const content = (
    <>
      <Art avatar index={coach.id} />
      <span>
        <small>{coach.id === 1 || coach.id === 3 || coach.id === 6 ? 'Тренер' : 'Преподаватель'}</small>
        <strong>{coach.name}</strong>
      </span>
    </>
  )
  return onClick ? (
    <button className="teacher" onClick={onClick} aria-label={'Профиль · ' + coach.name}>
      {content}
    </button>
  ) : (
    <div className="teacher">{content}</div>
  )
}

export function Action({
  children,
  onClick,
  disabled,
  submit = false,
}: {
  children: ReactNode
  onClick?: () => void
  disabled?: boolean
  submit?: boolean
}) {
  const reduce = useReducedMotion()
  const x = useSpring(0, spring)
  const y = useSpring(0, spring)
  return (
    <motion.button
      className="primary"
      disabled={disabled}
      type={submit ? 'submit' : 'button'}
      onClick={onClick}
      whileTap={{ scale: 0.96 }}
      style={{ x, y }}
      onPointerMove={(event) => {
        if (reduce || disabled || event.pointerType !== 'mouse') return
        const el = event.currentTarget
        const rect = el.getBoundingClientRect()
        x.set((event.clientX - rect.left - rect.width / 2) * 0.05)
        y.set((event.clientY - rect.top - rect.height / 2) * 0.11)
      }}
      onPointerLeave={() => {
        x.set(0)
        y.set(0)
      }}
    >
      {children}
    </motion.button>
  )
}

export function Drawer({
  title,
  close,
  children,
}: {
  title: string
  close: () => void
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = ref.current!
    el.showModal()
    return () => el.close()
  }, [])
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <motion.section
        key={title}
        className="drawer"
        initial={{ x: '100%' }}
        animate={{ x: 0 }}
        exit={{ x: '100%' }}
        transition={spring}
      >
        <div className="panelTitle">
          <h2>{title}</h2>
          <button onClick={close} aria-label="Закрыть" className="square">
            <TbX />
          </button>
        </div>
        {children}
      </motion.section>
    </dialog>
  )
}
