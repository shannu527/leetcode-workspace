import type { ReactNode } from 'react'
import { ArrowUpRight, CalendarDays, Check, Clock3, CircleAlert, Inbox, Plus } from 'lucide-react'
import { type Completion, type Difficulty, type Revision, dateLabel, score, timing } from './model'

export type Destination = 'Overview' | "Today’s Revisions" | 'Quick Revision' | 'New Problems' | 'Daily Activity' | 'Performance Analytics' | 'Revision History' | 'Weekly Planning' | 'Settings'
export const format = (value: number | null, digits = 1) => value === null ? 'N/A' : Number(value.toFixed(digits)).toString()
export const percent = (value: number | null) => value === null ? 'N/A' : Math.round(value * 100) + '%'
export function DifficultyLabel({ difficulty }: { difficulty: Difficulty }) {
  return <span className={'pill difficulty ' + difficulty.toLowerCase()}>{difficulty}</span>
}
export function Empty({ title, detail, action }: { title: string; detail?: string; action?: ReactNode }) {
  return <div className="empty"><span className="empty-icon"><Inbox size={21} /></span><strong>{title}</strong>{detail && <p>{detail}</p>}{action}</div>
}
export function Notice({ children, kind = 'info' }: { children: ReactNode; kind?: 'info' | 'success' | 'error' }) {
  return <div className={'notice ' + kind} role={kind === 'error' ? 'alert' : 'status'}>
    {kind === 'success' ? <Check size={17} /> : <CircleAlert size={17} />}<div>{children}</div>
  </div>
}
export function Section({ title, icon, detail, action, children, className = '' }: {
  title: string; icon?: ReactNode; detail?: string; action?: ReactNode; children: ReactNode; className?: string
}) {
  return <section className={'panel ' + className}>
    <header className="section-head"><div><h2>{icon}{title}</h2>{detail && <p>{detail}</p>}</div>{action}</header>{children}
  </section>
}
export function DataTable({ label, columns, children, className = '' }: {
  label: string; columns: readonly string[]; children: ReactNode; className?: string
}) {
  return <div className="table-scroll">
    <table className={'data-table ' + className} aria-label={label}>
      <thead><tr>{columns.map((column, index) => <th key={index} scope="col">{column}</th>)}</tr></thead>
      <tbody>{children}</tbody>
    </table>
  </div>
}
export function ProblemName({ number, name }: { number: number; name: string }) {
  return <span className="problem-name"><small>#{number}</small><strong>{name}</strong></span>
}
export function RevisionRow({ revision, completion, open, showStatus }: {
  revision: Revision; completion?: Completion; open: () => void; showStatus?: boolean
}) {
  return <button className="revision-row" onClick={open}>
    <span className={'row-symbol ' + (completion ? 'done' : revision.type === 'Mock' ? 'mock' : '')}>
      {completion ? <Check size={16} /> : <CalendarDays size={16} />}
    </span>
    <span className="row-name"><strong>{revision.name}</strong><small>#{revision.number} · {showStatus ? 'Scheduled ' : ''}{dateLabel(showStatus ? revision.date : revision.slot)}{revision.type === 'Mock' ? ' · Sunday mock' : ''}</small>
      {showStatus && revision.slot !== revision.date && <small>Moved to {dateLabel(revision.slot)}</small>}
      {showStatus && completion && <small>Completed {dateLabel(completion.actualDate)} · {score(completion.checks)}/8 recall</small>}
    </span>
    {showStatus ? <span className={completion ? 'pill positive' : 'pill'}>{completion ? 'Completed' : 'Pending'}</span> : <span className="row-result">{completion ? score(completion.checks) + '/8' : <><Clock3 size={14} />{revision.limit} min</>}</span>}
    <ArrowUpRight size={15} className="row-arrow" />
  </button>
}
export const addAction = (open: () => void) => <button className="button secondary compact" onClick={open}><Plus size={16} /> Add problem</button>
export function CompletionStatus({ revision, completion }: { revision: Revision; completion?: Completion }) {
  return completion ? <span className="pill positive"><Check size={13} /> Completed · {timing(completion.actualDate, revision.date)}</span>
    : <span className="pill"><Clock3 size={13} /> Pending</span>
}
