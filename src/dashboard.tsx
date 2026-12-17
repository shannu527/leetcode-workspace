import type { ReactNode } from 'react'
import { Activity, ArrowRight, CalendarCheck, CalendarDays, ChartNoAxesCombined, CheckCircle2, ChevronLeft, ChevronRight, CircleDashed, Clock3, Layers3, ListChecks, MessageSquare, PlusCircle, Target, Video } from 'lucide-react'
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import {
  type Tracker, type Revision, activeRevisions, addDays, aggregate, CHECKPOINTS,
  completedIn, dateLabel, dateRange, daysOf, minutesUsed, pending, score, todayAt, tracked, weekStart,
} from './model'
import { DataTable, DifficultyLabel, Empty, ProblemName, Section, addAction, format, percent } from './ui'
import { ReviewDatePicker, RangeReview, spanLabel } from './range-review'
import type { DateSpan } from './review-range'

type DashboardProps = {
  tracker: Tracker; start: string; selectWeek: (start: string) => void; date: string; selectDate: (date: string) => void
  range?: DateSpan; selectRange: (range?: DateSpan) => void
  open: (revision: Revision) => void; recall: () => void; add: () => void; plan: () => void; activity: () => void; connect?: ReactNode
}
const chartStyle = { background: 'var(--surface)', color: 'var(--ink)', borderColor: 'var(--border)', borderRadius: 10 }
function Metric({ icon, title, value, detail, accent }: { icon: ReactNode; title: string; value: ReactNode; detail: string; accent?: boolean }) {
  return <div className="metric"><div className="metric-label"><span className={'metric-icon ' + (accent ? 'accent' : '')}>{icon}</span>{title}</div><div className="metric-summary"><strong className="metric-value">{value}</strong><span className="metric-detail">{detail}</span></div></div>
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

  return <div className="workspace-page fit-page dashboard-page">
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
    <div className="panel metrics-grid overview-metrics">
      <Metric icon={<ListChecks />} title="Planned revisions" value={planned.length} detail={week ? week.title : 'No approved plan'} />
      <Metric icon={<CheckCircle2 />} title="Completed" value={complete.length} detail={planned.length ? Math.round(complete.length / planned.length * 100) + '% of the plan' : 'Of the weekly plan'} accent />
      <Metric icon={<CircleDashed />} title="Pending" value={outstanding.length} detail="Outstanding in this plan" />
      <Metric icon={<Clock3 />} title="Revision minutes" value={weeklyMinutes} detail="Spent this week" accent />
      <Metric icon={<Activity />} title="Average recall" value={<>{format(stats.recall)}{stats.recall !== null && <small> / 8</small>}</>} detail="Across completed revisions" />
      <Metric icon={<Target />} title="Average follow-ups" value={<>{format(stats.followup)}{stats.followup !== null && <small> / 5</small>}</>} detail="Permanent interview questions" />
      <Metric icon={<PlusCircle />} title="Newly solved" value={added.length} detail="Registered this week" />
      <Metric icon={<Layers3 />} title="Tracked problems" value={tracked(tracker).size} detail="Unique across all weeks" />
    </div>
    <DayPanel tracker={tracker} date={date} selectDate={selectDate} range={range} selectRange={selectRange} open={open} add={add}
      mock={<section className="daily-mock">
        <div className="list-heading"><h3><Video size={17} /> Sunday mock</h3>
          <span className="pill">{mockComplete ? 'Completed' : mock ? dateLabel(mock.slot) : 'Not scheduled'}</span></div>
        <button className="table-action mock-action" onClick={() => mock ? open(mock) : plan()}>
          <span><strong>{mock?.name ?? 'Open weekly planning'}</strong><small>45 min live coding · 15 min evaluation</small></span>
          <ArrowRight size={16} />
        </button>
      </section>} />
    <Section title="Revision time" icon={<ChartNoAxesCombined size={20} />} action={<span className="panel-meta">Minutes by day</span>} className="flexible-chart">
      <WeekChart tracker={tracker} start={start} />
    </Section>
  </div>
}

export function DayPanel({ tracker, date, selectDate, range, selectRange, open, add, mock }:
  Pick<DashboardProps, 'tracker' | 'date' | 'selectDate' | 'range' | 'selectRange' | 'open' | 'add'> & { mock?: ReactNode }) {
  const used = minutesUsed(tracker, date)
  const sunday = date === addDays(weekStart(date), 6)
  const due = pending(tracker).filter(r => sunday ? r.type === 'Mock' && r.slot === date : r.type === 'Regular' && r.slot <= date)
    .sort((a, b) => a.slot.localeCompare(b.slot))
  const completed = activeRevisions(tracker).filter(r => tracker.completions[r.id]?.actualDate === date)
  const solved = tracker.registrations.filter(problem => problem.solved === date)
  return <Section title="Daily review" icon={<CalendarCheck size={20} />} className="day-review" detail={range ? spanLabel(range) : dateLabel(date, { weekday: 'long', month: 'long', day: 'numeric' })}
    action={<ReviewDatePicker date={date} range={range} selectDate={selectDate} selectRange={selectRange} />}>
    {range ? <><RangeReview tracker={tracker} range={range} open={open} />{mock}</> : <>
      <div className="day-budget"><span><strong>{used}</strong> min spent today</span></div>
      <div className={'daily-queues' + (mock ? '' : ' today-queues')}>
        <section className="due-list"><h3>Due revisions <span className="pill">{due.length}</span></h3>
          {due.length ? <DataTable label="Due revisions" columns={['Problem', 'Scheduled', 'Planned time']} className="queue-table">
            {due.map(revision => <tr key={revision.id}>
              <th scope="row"><button className="table-action" onClick={() => open(revision)}><ProblemName {...revision} /><ArrowRight size={15} /></button></th>
              <td>{dateLabel(revision.slot)}</td><td>{revision.limit} min</td>
            </tr>)}
          </DataTable> : <Empty title="No revisions due" detail={sunday ? 'Sunday is reserved for the mock.' : 'Approved revisions will appear here.'} />}
        </section>
        {completed.length > 0 && <section><h3>Completed <span className="pill">{completed.length}</span></h3>
          <DataTable label="Completed revisions" columns={['Problem', 'Time taken', 'Recall']} className="queue-table">
            {completed.map(revision => {
              const completion = tracker.completions[revision.id]
              return <tr key={revision.id}>
                <th scope="row"><button className="table-action" onClick={() => open(revision)}><ProblemName {...revision} /><ArrowRight size={15} /></button></th>
                <td>{completion.minutes} min</td>
                <td className="score">{score(completion.checks)} / 8</td>
              </tr>
            })}
          </DataTable>
        </section>}
        <section><div className="list-heading"><h3>Newly solved <span className="pill">{solved.length}</span></h3>{addAction(add)}</div>
          {solved.length > 0 && <DataTable label="Newly solved problems" columns={['Problem', 'Difficulty', 'Solved']} className="queue-table">
            {solved.map(problem => <tr key={problem.number}><th scope="row"><ProblemName {...problem} /></th>
              <td><DifficultyLabel difficulty={problem.difficulty} /></td><td>{dateLabel(problem.solved)}</td></tr>)}
          </DataTable>}
        </section>
        {mock}
      </div>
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
    <div className="chart-frame"><ResponsiveContainer width="100%" height="100%">
      <BarChart data={days} margin={{ left: -24, top: 5, right: 2, bottom: 0 }}>
        <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 4" />
        <XAxis dataKey="day" axisLine={false} tickLine={false} tick={{ fill: 'var(--muted)', fontSize: 11 }} />
        <YAxis domain={[0, Math.max(60, ...days.map(day => day.minutes))]} tickCount={4} axisLine={false} tickLine={false} tick={{ fill: 'var(--muted)', fontSize: 11 }} />
        <Tooltip contentStyle={chartStyle} itemStyle={{ color: 'var(--ink)' }} cursor={{ fill: 'var(--subtle)' }} />
        <Bar dataKey="planned" name="Planned" fill="var(--mock)" stroke="var(--border)" radius={[4, 4, 0, 0]} maxBarSize={22} isAnimationActive={false} />
        <Bar dataKey="minutes" name="Minutes" fill="var(--accent)" radius={[4, 4, 0, 0]} maxBarSize={24} isAnimationActive={false} />
      </BarChart>
    </ResponsiveContainer></div>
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
  return <div className="workspace-page fit-page analytics-page">
    <div className="page-heading"><h1>Performance Analytics</h1></div>
    <div className="panel metrics-grid">
      <Metric icon={<Activity />} title="Average recall" value={<>{format(stats.recall)}{stats.recall !== null && <small> / 8</small>}</>} detail="Recall checkpoints" />
      <Metric icon={<Target />} title="Average follow-ups" value={<>{format(stats.followup)}{stats.followup !== null && <small> / 5</small>}</>} detail="Permanent questions" />
      <Metric icon={<CircleDashed />} title="Prediction gap" value={format(stats.gap)} detail="Predicted minus actual recall" />
      <Metric icon={<Clock3 />} title="Within time limit" value={percent(efficiency)} detail={format(stats.minutes) + ' average minutes'} />
    </div>
    <Section title="Historical performance" icon={<ChartNoAxesCombined size={20} />} action={<span className="panel-meta">Weekly averages</span>} className="flexible-chart">
      {trend.length ? <figure className="chart" aria-label={trend.map(point => point.date + ' recall ' + format(point.recall) + ', follow-ups ' + format(point.followup)).join('; ')}>
        <div className="chart-frame"><ResponsiveContainer width="100%" height="100%"><LineChart data={trend} margin={{ left: -24, right: 18, top: 12 }}>
          <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 4" />
          <XAxis dataKey="date" axisLine={false} tickLine={false} tick={{ fill: 'var(--muted)', fontSize: 11 }} />
          <YAxis domain={[0, 8]} axisLine={false} tickLine={false} tick={{ fill: 'var(--muted)', fontSize: 11 }} />
          <Tooltip contentStyle={chartStyle} itemStyle={{ color: 'var(--ink)' }} />
          <Line type="linear" dataKey="recall" name="Recall /8" stroke="var(--accent)" strokeWidth={2} isAnimationActive={false} />
          <Line type="linear" dataKey="followup" name="Follow-ups /5" stroke="var(--chart-alternate)" strokeDasharray="5 4" isAnimationActive={false} />
        </LineChart></ResponsiveContainer></div>
        <figcaption className="chart-legend analytics-legend"><span><i /> Recall / 8</span><span><i /> Follow-ups / 5</span></figcaption>
      </figure> : <Empty title="No performance data" detail="Complete a revision to start tracking your recall." />}
    </Section>
    <div className="rates-grid">
      <Section title="Checkpoint hit rates" icon={<ListChecks size={20} />} className="checkpoint-rates">
        <div className="rate-list">{CHECKPOINTS.map((name, i) => <Rate key={name} label={'C' + (i + 1) + '. ' + name} value={stats.checkpoints[i]} />)}</div>
      </Section>
      <Section title="Follow-up hit rates" icon={<MessageSquare size={20} />} className="followup-rates">
        <div className="rate-list">{stats.followups.map((value, i) => <Rate key={i} label={'Q' + (i + 1)} value={value} />)}</div>
      </Section>
    </div>
    {!!entries.length && <Section title="Daily performance" icon={<CalendarCheck size={20} />} action={<span className="panel-meta">Pacific time</span>}>
      <DataTable label="Daily performance" columns={['Date', 'Time taken', 'Recall', 'Follow-ups', 'Prediction gap', 'Within time limit']}>
        {[...new Set(entries.map(c => c.actualDate))].sort().reverse().map(date => {
          const daily = aggregate(completedIn(tracker, date))
          const revisions = timed.filter(r => tracker.completions[r.id].actualDate === date)
          const withinLimit = revisions.length ? revisions.filter(r => tracker.completions[r.id].minutes <= r.limit).length / revisions.length : null
          return <tr key={date}><th scope="row">{dateLabel(date)}</th><td>{minutesUsed(tracker, date)} min</td>
            <td className="score">{format(daily.recall)} / 8</td><td>{format(daily.followup)} / 5</td>
            <td>{format(daily.gap)}</td><td>{percent(withinLimit)}</td></tr>
        })}
      </DataTable>
    </Section>}
  </div>
}

function Rate({ label, value }: { label: string; value: number | null }) {
  return <div className="rate-row"><span>{label}</span>
    <span className="rate-track" aria-hidden="true"><i style={{ width: (value ?? 0) * 100 + '%' }} /></span>
    <strong>{percent(value)}</strong>
  </div>
}
