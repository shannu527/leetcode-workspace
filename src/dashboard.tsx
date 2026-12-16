import type { ReactNode } from 'react'
import { Activity, ArrowRight, CalendarCheck, CalendarDays, Check, CheckCircle2, ChevronLeft, ChevronRight, CircleDashed, Clock3, Layers3, ListChecks, PlusCircle, Target, Video } from 'lucide-react'
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import {
  type Tracker, type Revision, activeRevisions, addDays, aggregate, CHECKPOINTS,
  completedIn, dateLabel, dateRange, daysOf, minutesUsed, pending, todayAt, tracked, weekStart,
} from './model'
import { DifficultyLabel, Empty, Section, RevisionRow, addAction, format, percent } from './ui'
import { ReviewDatePicker, RangeReview, spanLabel } from './range-review'
import type { DateSpan } from './review-range'

type DashboardProps = {
  tracker: Tracker; start: string; selectWeek: (start: string) => void; date: string; selectDate: (date: string) => void
  range?: DateSpan; selectRange: (range?: DateSpan) => void
  open: (revision: Revision) => void; recall: () => void; add: () => void; plan: () => void; activity: () => void; connect?: ReactNode
}
const chartStyle = { background: 'var(--surface)', color: 'var(--ink)', borderColor: 'var(--border)', borderRadius: 10 }
function Metric({ icon, title, value, detail, accent }: { icon: ReactNode; title: string; value: ReactNode; detail: string; accent?: boolean }) {
  return <div className="metric panel"><div className="metric-label"><span className={'metric-icon ' + (accent ? 'accent' : '')}>{icon}</span>{title}</div><div className="metric-value">{value}</div><div className="metric-detail">{detail}</div></div>
}
function Progress({ value, max = 60 }: { value: number; max?: number }) {
  return <div className="progress" role="progressbar" aria-label="Revision minutes" aria-valuemin={0} aria-valuemax={max} aria-valuenow={Math.min(max, value)}><span style={{ width: Math.min(100, value / max * 100) + '%' }} /></div>
}
export function Dashboard({ tracker, start, selectWeek, date, selectDate, range, selectRange, open, recall, add, plan, activity, connect }: DashboardProps) {
  const current = weekStart(todayAt())
  const end = addDays(start, 6)
  const week = tracker.weeks.find(item => item.start === start)
  const planned = week?.revisions ?? []
  const complete = planned.filter(r => tracker.completions[r.id] && !r.carriedTo)
  const outstanding = planned.filter(r => !tracker.completions[r.id] && !r.carriedTo)
  const stats = aggregate(completedIn(tracker, start, end))
  const added = tracker.registrations.filter(problem => problem.solved >= start && problem.solved <= end)
  const weeklyMinutes = daysOf(start).reduce((sum, day) => sum + minutesUsed(tracker, day), 0)
  const mock = planned.find(r => r.type === 'Mock')
  const mockComplete = mock && tracker.completions[mock.id]
  const choices = [...new Set([start, current, ...tracker.weeks.map(item => item.start)])].sort()
  const index = choices.indexOf(start)

  return <>
    <div className="page-heading"><h1>Weekly overview</h1><div className="form-actions">
      <button className="button secondary" onClick={activity}><Activity size={16} /> Daily Activity</button>
      <button className="button primary" onClick={recall}><CalendarCheck size={17} /> Start revision <ArrowRight size={16} /></button>
    </div></div>
    {connect}
    <div className="week-heading panel">
      <div className="week-title"><span className="week-icon"><CalendarDays size={19} /></span><div><h2>{dateRange(start)}</h2><p>{week?.title ?? 'Weekly cycle'}{start === current ? ' · Current week' : ''}</p></div></div>
      <div className="week-controls">
        <button className="icon-button" aria-label="Previous week" disabled={index < 1} onClick={() => selectWeek(choices[index - 1])}><ChevronLeft size={17} /></button>
        <select aria-label="Review week" className="week-select" value={start} onChange={event => selectWeek(event.target.value)}>{choices.map(week => <option key={week} value={week}>{dateRange(week)}</option>)}</select>
        <button className="icon-button" aria-label="Next week" disabled={index >= choices.length - 1} onClick={() => selectWeek(choices[index + 1])}><ChevronRight size={17} /></button>
      </div>
    </div>
    <div className="overview-metrics">
      <div className="panel metric-group">
      <Metric icon={<ListChecks />} title="Planned revisions" value={planned.length} detail={week ? week.title : 'No approved plan'} />
      <Metric icon={<CheckCircle2 />} title="Completed" value={complete.length} detail={planned.length ? Math.round(complete.length / planned.length * 100) + '% of the plan' : 'Of the weekly plan'} accent />
      <Metric icon={<CircleDashed />} title="Pending" value={outstanding.length} detail="Outstanding in this plan" />
      <Metric icon={<Clock3 />} title="Revision minutes" value={<>{weeklyMinutes}<small> / 420</small></>} detail={Math.max(0, 420 - weeklyMinutes) + ' min remaining this week'} accent />
      </div>
      <div className="panel metric-group">
      <Metric icon={<Activity />} title="Average recall" value={<>{format(stats.recall)}{stats.recall !== null && <small> / 8</small>}</>} detail="Across completed revisions" />
      <Metric icon={<Target />} title="Average follow-ups" value={<>{format(stats.followup)}{stats.followup !== null && <small> / 5</small>}</>} detail="Permanent interview questions" />
      <Metric icon={<PlusCircle />} title="Newly solved" value={added.length} detail="Registered this week" />
      <Metric icon={<Layers3 />} title="Tracked problems" value={tracked(tracker).size} detail="Unique across all weeks" />
      </div>
    </div>
    <div className="overview-grid">
      <DayPanel tracker={tracker} date={date} selectDate={selectDate} range={range} selectRange={selectRange} open={open} add={add} />
      <div className="overview-aside">
        <Section title="Revision time" detail="Planned and actual minutes by day">
          <WeekChart tracker={tracker} start={start} />
        </Section>
        <section className="panel mock-card">
          <span className="mock-icon"><Video size={20} /></span><div><h2>Sunday mock</h2><p>45 min live coding · 15 min evaluation</p>
          <span className="pill">{mockComplete ? 'Completed' : mock ? 'Scheduled · ' + dateLabel(mock.slot) : 'No mock scheduled'}</span></div>
          <button className="icon-button" aria-label={mock ? 'View mock' : 'Open weekly planning'} onClick={() => mock ? open(mock) : plan()}><ArrowRight size={16} /></button>
        </section>
      </div>
    </div>
  </>
}

export function DayPanel({ tracker, date, selectDate, range, selectRange, open, add }: Pick<DashboardProps, 'tracker' | 'date' | 'selectDate' | 'range' | 'selectRange' | 'open' | 'add'>) {
  const used = minutesUsed(tracker, date)
  const sunday = date === addDays(weekStart(date), 6)
  const due = pending(tracker).filter(r => sunday ? r.type === 'Mock' && r.slot === date : r.type === 'Regular' && r.slot <= date)
    .sort((a, b) => a.slot.localeCompare(b.slot))
  const completed = activeRevisions(tracker).filter(r => tracker.completions[r.id]?.actualDate === date)
  const solved = tracker.registrations.filter(problem => problem.solved === date)
  return <Section title="Daily review" className="day-review" detail={range ? spanLabel(range) : dateLabel(date, { weekday: 'long', month: 'long', day: 'numeric' })}
    action={<ReviewDatePicker date={date} range={range} selectDate={selectDate} selectRange={selectRange} />}>
    {range ? <RangeReview tracker={tracker} range={range} open={open} /> : <>
      <div className="day-budget"><span><strong>{used}</strong> / 60 min</span><span>{Math.max(0, 60 - used)} min remaining</span><Progress value={used} /></div>
      <div className="stack-list"><h3>Due revisions <span>{due.length}</span></h3>
        {due.length ? due.map(r => <RevisionRow key={r.id} revision={r} open={() => open(r)} />) : <Empty title="No revisions due" detail={sunday ? 'Sunday is reserved for the mock.' : 'Approved revisions will appear here.'} />}
      </div>
      {completed.length > 0 && <div className="stack-list"><h3>Completed <span>{completed.length}</span></h3>{completed.map(r =>
        <RevisionRow key={r.id} revision={r} completion={tracker.completions[r.id]} open={() => open(r)} />)}</div>}
      <div className="stack-list solved-list"><div className="section-head"><h3>Newly solved <span>{solved.length}</span></h3>{addAction(add)}</div>
      {solved.map(problem => <div key={problem.number} className="revision-row">
        <span className="row-symbol done"><Check size={16} /></span>
        <span className="row-name"><strong>{problem.name}</strong><small>#{problem.number}</small></span>
        <DifficultyLabel difficulty={problem.difficulty} />
      </div>)}</div>
    </>}
  </Section>
}

function WeekChart({ tracker, start }: { tracker: Tracker; start: string }) {
  const week = tracker.weeks.find(w => w.start === start)
  const days = daysOf(start).map(date => ({
    day: dateLabel(date, { weekday: 'short' }),
    minutes: minutesUsed(tracker, date),
    planned: (week?.revisions.filter(r => r.slot === date && !r.carriedTo).reduce((total, r) => total + r.limit, 0) ?? 0) +
      (week?.drill?.date === date ? 10 : 0),
  }))
  return <figure className="chart" aria-label={days.map(day => day.day + ' ' + day.minutes + ' minutes used, ' + day.planned + ' planned').join(', ')}>
    <ResponsiveContainer width="100%" height={172}>
      <BarChart data={days} margin={{ left: -24, top: 5, right: 2, bottom: 0 }}>
        <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 4" />
        <XAxis dataKey="day" axisLine={false} tickLine={false} tick={{ fill: 'var(--muted)', fontSize: 11 }} />
        <YAxis domain={[0, Math.max(60, ...days.map(day => day.minutes))]} tickCount={4} axisLine={false} tickLine={false} tick={{ fill: 'var(--muted)', fontSize: 11 }} />
        <Tooltip contentStyle={chartStyle} itemStyle={{ color: 'var(--ink)' }} cursor={{ fill: 'var(--subtle)' }} />
        <Bar dataKey="planned" name="Planned" fill="var(--mock)" stroke="var(--border)" radius={[4, 4, 0, 0]} maxBarSize={22} isAnimationActive={false} />
        <Bar dataKey="minutes" name="Minutes" fill="var(--accent)" radius={[4, 4, 0, 0]} maxBarSize={24} isAnimationActive={false} />
      </BarChart>
    </ResponsiveContainer>
    <figcaption className="chart-legend"><span><i /> Planned</span><span><i /> Actual</span></figcaption>
  </figure>
}

export function Analytics({ tracker }: { tracker: Tracker }) {
  const entries = Object.values(tracker.completions)
  const stats = aggregate(entries)
  const timed = activeRevisions(tracker).filter(r => tracker.completions[r.id])
  const efficiency = timed.length ? timed.filter(r => tracker.completions[r.id].minutes <= r.limit).length / timed.length : null
  const trend = [...new Set(entries.map(c => weekStart(c.actualDate)))].sort().map(start => ({
    date: dateLabel(start), ...aggregate(completedIn(tracker, start, addDays(start, 6))),
  }))
  return <>
    <div className="page-heading"><h1>Performance Analytics</h1></div>
    <div className="metrics-grid">
      <Metric icon={<Activity />} title="Average recall" value={format(stats.recall)} detail="Out of 8 checkpoints" />
      <Metric icon={<Target />} title="Average follow-ups" value={format(stats.followup)} detail="Out of 5 questions" />
      <Metric icon={<CircleDashed />} title="Prediction gap" value={format(stats.gap)} detail="Predicted minus actual recall" />
      <Metric icon={<Clock3 />} title="Within time limit" value={percent(efficiency)} detail={format(stats.minutes) + ' average minutes'} />
    </div>
    <Section title="Historical performance" detail="Weekly mean scores, weighted across revision records">
      {trend.length ? <figure className="chart" aria-label={trend.map(point => point.date + ' recall ' + format(point.recall) + ', follow-ups ' + format(point.followup)).join('; ')}>
        <ResponsiveContainer width="100%" height={245}><LineChart data={trend} margin={{ left: -24, right: 18, top: 12 }}>
          <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 4" />
          <XAxis dataKey="date" stroke="var(--muted)" /><YAxis domain={[0, 8]} stroke="var(--muted)" />
          <Tooltip contentStyle={chartStyle} itemStyle={{ color: 'var(--ink)' }} />
          <Line type="linear" dataKey="recall" name="Recall /8" stroke="var(--accent)" strokeWidth={2} isAnimationActive={false} />
          <Line type="linear" dataKey="followup" name="Follow-ups /5" stroke="var(--chart-alternate)" strokeDasharray="5 4" isAnimationActive={false} />
        </LineChart></ResponsiveContainer></figure> : <Empty title="No performance data" detail="Complete a revision to start tracking your recall." />}
    </Section>
    <div className="two-col">
      <Section title="Checkpoint hit rates">{CHECKPOINTS.map((name, i) => <div className="stat-row" key={name}><span>C{i + 1}. {name}</span><strong>{percent(stats.checkpoints[i])}</strong></div>)}</Section>
      <Section title="Follow-up hit rates">{stats.followups.map((value, i) => <div className="stat-row" key={i}><span>Q{i + 1}</span><strong>{percent(value)}</strong></div>)}</Section>
    </div>
    {!!entries.length && <Section title="Daily performance" detail="Actual revision dates in Pacific time">
      {[...new Set(entries.map(c => c.actualDate))].sort().reverse().map(date => {
        const daily = aggregate(completedIn(tracker, date))
        const revisions = timed.filter(r => tracker.completions[r.id].actualDate === date)
        const withinLimit = revisions.length ? revisions.filter(r => tracker.completions[r.id].minutes <= r.limit).length / revisions.length : null
        return <div className="daily-stat stat-row" key={date}><strong>{dateLabel(date)}</strong><span>{minutesUsed(tracker, date)} min</span>
          <span>Recall {format(daily.recall)}/8</span><span>Follow-ups {format(daily.followup)}/5</span><span>Gap {format(daily.gap)}</span><span>Within limit {percent(withinLimit)}</span></div>
      })}
    </Section>}
  </>
}

