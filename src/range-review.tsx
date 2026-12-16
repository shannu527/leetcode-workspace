import { useEffect, useRef, useState, type ReactNode } from 'react'
import { CalendarRange, Check, X } from 'lucide-react'
import { DayPicker } from 'react-day-picker'
import 'react-day-picker/style.css'
import { dateLabel, todayAt, type Revision, type Tracker } from './model'
import { dateSpan, rangeEntries, type DateSpan } from './review-range'
import { Empty, RevisionRow, Section } from './ui'

const fullDate = { dateStyle: 'long' } as const
const calendarDate = (value: string) => new Date(value + 'T12:00:00')
function dateKey(date: Date) {
  return [String(date.getFullYear()).padStart(4, '0'), String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0')].join('-')
}
function spanLabel({ from, to }: DateSpan) {
  return from === to ? dateLabel(from, fullDate) : dateLabel(from, fullDate) + ' – ' + dateLabel(to, fullDate)
}

export function RangePicker({ date, range, onSelect }: {
  date: string; range?: DateSpan; onSelect: (range: DateSpan) => void
}) {
  const [open, setOpen] = useState(false)
  const [first, setFirst] = useState<string>()
  const [hover, setHover] = useState<string>()
  const dialog = useRef<HTMLDialogElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const preview = first ? dateSpan(first, hover ?? first) : range

  useEffect(() => {
    if (open && !dialog.current?.open) dialog.current?.showModal()
  }, [open])

  function close() {
    setOpen(false)
    trigger.current?.focus()
  }

  return <>
    <button ref={trigger} className="button secondary compact" aria-haspopup="dialog" onClick={() => {
      setFirst(undefined)
      setHover(undefined)
      setOpen(true)
    }}><CalendarRange size={16} /> {range ? 'Change dates' : 'Date range'}</button>
    {open && <dialog ref={dialog} className="range-dialog" aria-labelledby="choose-range-title" aria-describedby="choose-range-help"
      onClose={close}>
      <header className="section-head">
        <div><h2 id="choose-range-title">Choose a date range</h2>
          <p id="choose-range-help">Select two dates. Both dates are included.</p></div>
        <button className="icon-button" aria-label="Close date range calendar" onClick={() => dialog.current?.close()}><X size={17} /></button>
      </header>
      <DayPicker
        mode="range"
        fixedWeeks
        startMonth={calendarDate('1900-01-01')}
        endMonth={calendarDate('9999-12-01')}
        defaultMonth={calendarDate(range?.from ?? date)}
        today={calendarDate(todayAt())}
        weekStartsOn={1}
        selected={preview ? { from: calendarDate(preview.from), to: calendarDate(preview.to) } : undefined}
        onDayMouseEnter={day => { if (first) setHover(dateKey(day)) }}
        onDayFocus={day => { if (first) setHover(dateKey(day)) }}
        onSelect={(_selection, day) => {
          const value = dateKey(day)
          if (!first) {
            setFirst(value)
            setHover(undefined)
          } else {
            onSelect(dateSpan(first, value))
            dialog.current?.close()
          }
        }}
      />
      <footer className="range-dialog-footer" aria-live="polite">
        {first ? 'Start date: ' + dateLabel(first, fullDate) + '. Select an end date.' : 'Select the first date.'}
      </footer>
    </dialog>}
  </>
}

export function RangeReview({ tracker, range, open, actions }: {
  tracker: Tracker; range: DateSpan; open: (revision: Revision) => void; actions: ReactNode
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
  return <Section title="Date range review" detail={spanLabel(range)} action={actions} className="range-review">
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
  </Section>
}
