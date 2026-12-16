import { useLayoutEffect, useId, useRef, useState } from 'react'
import { CalendarDays, Check } from 'lucide-react'
import { DayPicker } from 'react-day-picker'
import 'react-day-picker/style.css'
import { dateLabel, todayAt, type Revision, type Tracker } from './model'
import { dateSpan, rangeEntries, type DateSpan } from './review-range'
import { Empty, RevisionRow } from './ui'

const fullDate = { dateStyle: 'long' } as const
export const calendarDate = (value: string) => new Date(value + 'T12:00:00')
export function dateKey(date: Date) {
  return [String(date.getFullYear()).padStart(4, '0'), String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0')].join('-')
}
export function spanLabel({ from, to }: DateSpan) {
  return from === to ? dateLabel(from, fullDate) : dateLabel(from, fullDate) + ' – ' + dateLabel(to, fullDate)
}

function fieldLabel(date: string, range?: DateSpan) {
  if (!range) return dateLabel(date, { month: '2-digit', day: '2-digit', year: 'numeric' })
  const sameYear = range.from.slice(0, 4) === range.to.slice(0, 4)
  return dateLabel(range.from, sameYear ? undefined : { month: 'short', day: 'numeric', year: 'numeric' }) +
    ' – ' + dateLabel(range.to, { month: 'short', day: 'numeric', year: 'numeric' })
}

export function ReviewDatePicker({ date, range, selectDate, selectRange }: {
  date: string; range?: DateSpan; selectDate: (date: string) => void; selectRange: (range: DateSpan) => void
}) {
  const [open, setOpen] = useState(false)
  const [mode, setMode] = useState<'single' | 'range'>('single')
  const [month, setMonth] = useState(() => calendarDate(date))
  const [first, setFirst] = useState<string>()
  const [hover, setHover] = useState<string>()
  const id = useId()
  const dialog = useRef<HTMLDialogElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const field = useRef<HTMLDivElement>(null)
  const preview = first ? dateSpan(first, hover ?? first) : range

  useLayoutEffect(() => {
    if (!open) return
    const calendar = dialog.current
    if (!calendar) return
    if (!calendar.open) calendar.show()
    function positionCalendar() {
      const anchor = trigger.current?.getBoundingClientRect()
      if (!anchor || !calendar) return
      const height = calendar.getBoundingClientRect().height
      const below = window.innerHeight - anchor.bottom - 6
      const above = anchor.top - 6
      calendar.dataset.placement = below < height && above > below ? 'above' : 'below'
      const bounds = calendar.getBoundingClientRect()
      if (bounds.top < 0 || bounds.bottom > window.innerHeight) {
        calendar.scrollIntoView({ block: 'nearest', inline: 'nearest' })
      }
    }
    positionCalendar()
    window.addEventListener('resize', positionCalendar)
    const outside = (event: PointerEvent) => {
      if (event.target instanceof Node && !field.current?.contains(event.target)) {
        calendar?.close()
        setOpen(false)
      }
    }
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        calendar?.close()
        setOpen(false)
        trigger.current?.focus()
      }
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', escape)
    return () => {
      window.removeEventListener('resize', positionCalendar)
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', escape)
    }
  }, [open])

  function close() {
    dialog.current?.close()
    setOpen(false)
    trigger.current?.focus()
  }
  function changeMode(value: 'single' | 'range') {
    setMode(value)
    setFirst(undefined)
    setHover(undefined)
  }
  function pickDay(value: string) {
    selectDate(value)
    close()
  }
  const calendarProps = {
    fixedWeeks: true,
    startMonth: calendarDate('1900-01-01'),
    endMonth: calendarDate('9999-12-01'),
    month,
    onMonthChange: setMonth,
    today: calendarDate(todayAt()),
    weekStartsOn: 1 as const,
  }

  return <div className="review-date-control" ref={field}>
    <button ref={trigger} className="button secondary compact review-date-trigger" aria-label={'Review date: ' + fieldLabel(date, range)}
      aria-haspopup="dialog" aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => {
        if (open) { close(); return }
        changeMode(range ? 'range' : 'single')
        setMonth(calendarDate(range?.from ?? date))
        setOpen(true)
      }}><span>{fieldLabel(date, range)}</span><CalendarDays size={15} aria-hidden="true" /></button>
    {open && <dialog ref={dialog} id={id} className="range-dialog" aria-label="Review date calendar">
      <div className="calendar-modes" role="group" aria-label="Date selection mode">
        <button type="button" aria-pressed={mode === 'single'} onClick={() => changeMode('single')}>Single day</button>
        <button type="button" aria-pressed={mode === 'range'} onClick={() => changeMode('range')}>Date range</button>
      </div>
      {mode === 'single' ? <DayPicker {...calendarProps} mode="single"
        selected={calendarDate(date)}
        onSelect={(_selection, day) => pickDay(dateKey(day))}
      /> : <DayPicker {...calendarProps} mode="range"
        selected={preview ? { from: calendarDate(preview.from), to: calendarDate(preview.to) } : undefined}
        onDayMouseEnter={day => { if (first) setHover(dateKey(day)) }}
        onDayFocus={day => { if (first) setHover(dateKey(day)) }}
        onSelect={(_selection, day) => {
          const value = dateKey(day)
          if (!first) {
            setFirst(value)
            setHover(undefined)
          } else {
            selectRange(dateSpan(first, value))
            close()
          }
        }}
      />}
      <footer className="range-dialog-footer">
        <span aria-live="polite">{mode === 'range' ? first ? 'Select the end date.' : 'Select the first date.' : 'Select a date.'}</span>
        <button type="button" className="button secondary compact" onClick={() => pickDay(todayAt())}>Today</button>
      </footer>
    </dialog>}
  </div>
}

export function RangeReview({ tracker, range, open }: {
  tracker: Tracker; range: DateSpan; open: (revision: Revision) => void
}) {
  const entries = rangeEntries(tracker, range)
  const groups = new Map<string, typeof entries>()
  for (const entry of entries) {
    const dayEntries = groups.get(entry.date)
    if (dayEntries) dayEntries.push(entry)
    else groups.set(entry.date, [entry])
  }
  const completed = entries.filter(entry => entry.kind === 'revision' && entry.completion).length
  const pending = entries.filter(entry => entry.kind === 'revision' && !entry.completion).length
  const solved = entries.length - completed - pending
  return <div className="range-review">
    <div className="range-counts" role="status">
      <span className="pill positive">{completed} completed</span>
      <span className="pill">{pending} pending</span>
      <span className="pill">{solved} newly solved</span>
    </div>
    {entries.length ? Array.from(groups, ([date, dayEntries]) => <div className="stack-list" key={date}>
      <h3>{dateLabel(date, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })}</h3>
      {dayEntries.map(entry => entry.kind === 'revision'
        ? <RevisionRow key={entry.revision.id} revision={entry.revision} completion={entry.completion}
          showStatus open={() => open(entry.revision)} />
        : <div className="revision-row range-registration" key={entry.problem.number}>
          <span className="row-symbol done"><Check size={16} /></span>
          <span className="row-name"><strong>{entry.problem.name}</strong><small>#{entry.problem.number}</small></span>
          <span className="pill positive">Newly solved</span>
        </div>)}
    </div>) : <Empty title="No problems in this range" detail="Choose different dates to view scheduled revisions, completions, or newly solved problems." />}
  </div>
}

