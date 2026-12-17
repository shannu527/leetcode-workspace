import { useMemo, useState } from 'react'
import { ArrowRight, CalendarCheck, CalendarDays, CircleCheck, PlusCircle } from 'lucide-react'
import { DayPicker } from 'react-day-picker'
import { activeRevisions, addDays, dateLabel, dateValid, daysOf, score, todayAt, weekStart } from './model'
import type { Completion, Registration, Revision, Tracker } from './model'
import { calendarDate, dateKey } from './range-review'
import { DataTable, DifficultyLabel, Empty, ProblemName, Section } from './ui'

type ActivityDay = { revisions: { revision: Revision; completion: Completion }[]; solved: Registration[] }

function activityByDate(tracker: Tracker) {
  const dates = new Map<string, ActivityDay>()
  function day(date: string) {
    const existing = dates.get(date)
    if (existing) return existing
    const entry: ActivityDay = { revisions: [], solved: [] }
    dates.set(date, entry)
    return entry
  }
  for (const revision of activeRevisions(tracker)) {
    const completion = tracker.completions[revision.id]
    if (completion) day(completion.actualDate).revisions.push({ revision, completion })
  }
  for (const problem of tracker.registrations) day(problem.solved).solved.push(problem)
  return dates
}

function yearStart(end: string) {
  const lastYear = new Date(end + 'T00:00:00Z')
  lastYear.setUTCFullYear(lastYear.getUTCFullYear() - 1)
  // In a non-leap year, Mar 1 already follows the last day of February.
  const date = lastYear.toISOString().slice(0, 10)
  return end.endsWith('-02-29') ? date : addDays(date, 1)
}

const weekdayNames = ['M', 'T', 'W', 'T', 'F', 'S', 'S']
const fullDate = new Intl.DateTimeFormat('en-US', { dateStyle: 'full', timeZone: 'UTC' })
const dayName = (date: string) => fullDate.format(new Date(date + 'T00:00:00Z'))
const arrowDays: Record<string, number> = { ArrowUp: -1, ArrowDown: 1, ArrowLeft: -7, ArrowRight: 7 }

export function DailyActivity({ tracker, open }: { tracker: Tracker; open: (revision: Revision) => void }) {
  const today = todayAt()
  const start = yearStart(today)
  const [selected, setSelected] = useState(today)
  const [focusDate, setFocusDate] = useState(today)
  const [month, setMonth] = useState(() => calendarDate(today))
  const dates = useMemo(() => activityByDate(tracker), [tracker])
  const detail = dates.get(selected)
  const active = [...dates.keys()].filter(date => date >= start && date <= today)
  const weeks: string[][] = []
  for (let date = weekStart(start); date <= today; date = addDays(date, 7)) weeks.push(daysOf(date))

  function select(date: string) {
    setSelected(date)
    setFocusDate(date)
    setMonth(calendarDate(date))
  }

  return <>
    <div className="page-heading"><h1>Daily Activity</h1><span className="pill activity-period">Past 12 months</span></div>
    <Section title="Activity calendar" icon={<CalendarCheck size={20} />} className="activity-panel"
      action={<input aria-label="Activity date" type="date" value={selected} min={start} max={today}
        onChange={event => {
          const date = event.currentTarget.value
          if (dateValid(date) && date >= start && date <= today) select(date)
        }} />}>
      <div className="activity-summary">
        <strong>{active.length + (active.length === 1 ? ' active day' : ' active days')}</strong>
        <div className="activity-legend"><span><i /> No activity</span><span><i className="active" /> Active</span></div>
      </div>
      <div className="activity-year" role="group" aria-label="Past 12 months of activity">
        <div className="activity-weekdays" aria-hidden="true">{weekdayNames.map((day, index) => <span key={index}>{day}</span>)}</div>
        <div className="activity-weeks" style={{ gridTemplateColumns: 'repeat(' + weeks.length + ', var(--activity-cell-size))' }}
          onKeyDown={event => {
            const button = event.target as HTMLButtonElement
            const date = button.dataset.date
            const offset = arrowDays[event.key]
            if (!date || !offset) return
            event.preventDefault()
            const next = addDays(date, offset)
            event.currentTarget.querySelector<HTMLButtonElement>('button[data-date="' + next + '"]')?.focus()
          }}>
          {weeks.map((week, index) => {
            const monthLabel = week.find(date => date >= start && date <= today && date.endsWith('-01')) ?? (index === 0 ? start : undefined)
            return <div key={week[0]} className="activity-week">
              {week.map(date => {
                if (date < start || date > today) return <span aria-hidden="true" key={date} />
                const work = dates.get(date)
                const label = dayName(date) + (work ? ' · ' + work.revisions.length + ' completed, ' + work.solved.length + ' newly solved' : ' · No activity')
                return <button type="button" key={date} className={'activity-cell' + (work ? ' active' : '')}
                  data-date={date} title={label} aria-label={label} aria-pressed={date === selected}
                  tabIndex={date === focusDate ? 0 : -1} onFocus={() => setFocusDate(date)} onClick={() => select(date)} />
              })}
              <span className="activity-month-label" aria-hidden="true">{monthLabel ? dateLabel(monthLabel, { month: 'short' }) : ''}</span>
            </div>
          })}
        </div>
      </div>
      <div className="activity-month">
        <DayPicker mode="single" required month={month} onMonthChange={setMonth} weekStartsOn={1}
          startMonth={calendarDate(start)} endMonth={calendarDate(today)} today={calendarDate(today)}
          disabled={[{ before: calendarDate(start) }, { after: calendarDate(today) }]}
          modifiers={{ active: active.map(calendarDate) }} modifiersClassNames={{ active: 'activity-day-active' }}
          selected={calendarDate(selected)} onSelect={date => select(dateKey(date))}
          labels={{ labelDayButton: date => dayName(dateKey(date)) + (dates.has(dateKey(date)) ? ' · Active' : ' · No activity') }} />
      </div>
    </Section>
    <div className="activity-date-heading"><CalendarDays size={19} /><h2>{dayName(selected)}</h2></div>
    {detail ? <div className="two-col activity-detail">
      <Section title="Completed revisions" icon={<CircleCheck size={20} />} action={<span className="pill">{detail.revisions.length}</span>}>
        {detail.revisions.length ? <DataTable label="Completed revisions" columns={['Problem', 'Time taken', 'Recall']} className="queue-table">
          {detail.revisions.map(({ revision, completion }) => <tr key={revision.id}>
            <th scope="row"><button className="table-action" onClick={() => open(revision)}><ProblemName {...revision} /><ArrowRight size={15} /></button></th>
            <td>{completion.minutes} min</td><td className="score">{score(completion.checks)} / 8</td>
          </tr>)}
        </DataTable> : <p className="activity-empty">No completed revisions</p>}
      </Section>
      <Section title="Newly solved" icon={<PlusCircle size={20} />} action={<span className="pill">{detail.solved.length}</span>}>
        {detail.solved.length ? <DataTable label="Newly solved problems" columns={['Problem', 'Difficulty']} className="queue-table">
          {detail.solved.map(problem => <tr key={problem.number}><th scope="row"><ProblemName {...problem} /></th>
            <td><DifficultyLabel difficulty={problem.difficulty} /></td></tr>)}
        </DataTable> : <p className="activity-empty">No solved problems registered</p>}
      </Section>
    </div> : <div className="panel"><Empty title="No activity recorded for this date" /></div>}
  </>
}
