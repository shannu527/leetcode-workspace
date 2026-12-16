import { activeRevisions, type Completion, type Registration, type Revision, type Tracker } from './model'

export type DateSpan = { from: string; to: string }

export function dateSpan(first: string, second: string): DateSpan {
  return first <= second ? { from: first, to: second } : { from: second, to: first }
}

type RangeEntry =
  | { kind: 'revision'; date: string; revision: Revision; completion?: Completion }
  | { kind: 'registration'; date: string; problem: Registration }

export function rangeEntries(tracker: Tracker, { from, to }: DateSpan): RangeEntry[] {
  const includes = (date: string) => date >= from && date <= to
  const carriedDates = new Map<string, string>()
  for (const { revisions } of tracker.weeks) {
    for (const revision of revisions) {
      const prior = carriedDates.get(revision.id)
      if (revision.carriedTo && includes(revision.slot) && (!prior || revision.slot < prior)) {
        carriedDates.set(revision.id, revision.slot)
      }
    }
  }

  const entries: RangeEntry[] = []
  for (const revision of activeRevisions(tracker)) {
    const completion = tracker.completions[revision.id]
    const date = includes(revision.slot) ? revision.slot : carriedDates.get(revision.id)
    if (date) entries.push({ kind: 'revision', date, revision, completion })
    else if (completion && includes(completion.actualDate)) {
      entries.push({ kind: 'revision', date: completion.actualDate, revision, completion })
    }
  }
  for (const problem of tracker.registrations) {
    if (includes(problem.solved)) entries.push({ kind: 'registration', date: problem.solved, problem })
  }
  return entries.sort((first, second) => first.date.localeCompare(second.date))
}
