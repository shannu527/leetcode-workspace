export const ZONE = 'America/Los_Angeles'
export const DAILY = 60
export const WEEKLY = 420
export const CHECKPOINTS = [
  'Brute Force', 'Brute Force Complexity', 'Bottleneck', 'Optimized Approach',
  'Algorithm Logic', 'Correctness', 'Optimized Complexity', 'Edge Cases',
] as const
export const LIMIT = { Easy: 10, Medium: 15, Hard: 20 } as const
export type Difficulty = keyof typeof LIMIT
export type Problem = { number: number; name: string; difficulty: Difficulty; slug: string }
export type Registration = Pick<Problem, 'number' | 'name'> & { solved: string; difficulty: Difficulty }
export type Revision = {
  id: string; number: number; name: string; difficulty: Difficulty; date: string; slot: string
  type: 'Regular' | 'Mock'; limit: number; carriedTo?: string
}
export const FOLLOW_UPS = ['Q1', 'Q2', 'Q3', 'Q4', 'Q5'] as const
export const RECALL_NOTE_LIMIT = 1000
export const CHECKPOINT_RECALL_LIMIT = 12000
export const RECALL_HIGHLIGHT_LIMIT = 200
export type RecallHighlight = [start: number, end: number]
export type RecallNotes = { checkpoints: string[]; followups: string[]; checkpointRecall?: string; checkpointHighlights?: RecallHighlight[] }
export type SavedReview = { version: string; notes: RecallNotes }
export type ReviewDraft = { baseVersion: string; attempt: string; notes: RecallNotes }

export function emptyRecallNotes(): RecallNotes {
  return { checkpoints: CHECKPOINTS.map(() => ''), followups: FOLLOW_UPS.map(() => '') }
}

export function validRecallNotes(value: unknown): value is RecallNotes {
  if (!value || typeof value !== 'object') return false
  const notes = value as Partial<RecallNotes>
  const valid = (items: unknown, size: number) => Array.isArray(items) && items.length === size &&
    items.every(item => typeof item === 'string' && item.length <= RECALL_NOTE_LIMIT)
  if (!valid(notes.checkpoints, CHECKPOINTS.length) || !valid(notes.followups, FOLLOW_UPS.length)) return false
  const { checkpointRecall, checkpointHighlights } = notes
  if (checkpointRecall !== undefined && (typeof checkpointRecall !== 'string' || checkpointRecall.length > CHECKPOINT_RECALL_LIMIT)) return false
  if (checkpointHighlights === undefined) return true
  if (!Array.isArray(checkpointHighlights) || checkpointHighlights.length > RECALL_HIGHLIGHT_LIMIT || checkpointRecall === undefined) return false
  let previousEnd = 0
  for (const range of checkpointHighlights) {
    if (!Array.isArray(range) || range.length !== 2) return false
    const [start, end] = range
    if (!Number.isInteger(start) || !Number.isInteger(end) || start < previousEnd || end <= start || end > checkpointRecall.length) return false
    previousEnd = end
  }
  return true
}

export function hasRecallNotes(notes?: RecallNotes) {
  return Boolean(notes && [notes.checkpointRecall ?? notes.checkpoints.join(' '), ...notes.followups].some(note => note.trim()))
}

export function recallPoint(kind: 'checks' | 'followups', index: number) {
  return (kind === 'checks' ? 'C' : 'Q') + (index + 1)
}
export function validPartialRecall(value: unknown, checks: boolean[], followups: boolean[]): value is string[] {
  return Array.isArray(value) && new Set(value).size === value.length && value.every(point => {
    const match = typeof point === 'string' && /^([CQ])([1-8])$/.exec(point)
    return Boolean(match && (match[1] === 'C' ? checks : followups)[Number(match[2]) - 1])
  })
}

export const CODING_RESULTS = { full: 'Fully coded', partial: 'Partially coded', missed: 'Missed' } as const
export type CodingResult = keyof typeof CODING_RESULTS
export const isCodingResult = (value: unknown): value is CodingResult =>
  typeof value === 'string' && Object.hasOwn(CODING_RESULTS, value)

export type Draft = {
  predicted: number | null; checks: boolean[]; followups: boolean[]; minutes: number | null
  actualDate: string; notes: string; peeked: boolean; recallNotes?: RecallNotes; markedMisses?: string[]; partial?: string[]; review?: ReviewDraft
  codingResult?: CodingResult
}
export type Completion = Omit<Draft, 'predicted' | 'minutes' | 'markedMisses' | 'review'> & { predicted: number; minutes: number; id: string; attempt: string; revisionTiming?: RevisionTiming }
export type AssessmentMarks = Pick<Draft, 'checks' | 'followups' | 'partial' | 'codingResult'>
export type Drill = { date: string; checkpoint: number; completed: boolean }
export type Week = { start: string; title: string; sheetId: number; revisions: Revision[]; drill?: Drill }
export type SavedProgress = { version: string; draft: Draft }
export const REVISION_STAGES = { recall: 'Recall checkpoints', coding: 'Coding', followups: 'Follow-ups' } as const
export type RevisionStage = keyof typeof REVISION_STAGES
export type RevisionStageTimes = Record<RevisionStage, number>
export type RevisionTiming = { elapsedMs: number; stages: RevisionStageTimes }
export type RevisionTimer = {
  elapsedMs: number; startedAt: number | null; stopped?: boolean
  stage?: { active: RevisionStage; times: RevisionStageTimes }
}
export type SavedTimer = RevisionTimer & { version: string }
export const timerElapsed = (timer: RevisionTimer, now = Date.now()) =>
  timer.elapsedMs + (timer.startedAt === null ? 0 : Math.max(0, now - timer.startedAt))
export const timerMinutes = (timer: RevisionTimer, now = Date.now()) => Math.ceil(timerElapsed(timer, now) / 60000) || null
export function timerStageTimes(timer?: RevisionTimer, now = Date.now()): RevisionStageTimes {
  if (!timer?.stage) return { recall: 0, coding: 0, followups: 0 }
  const { active, times } = timer.stage
  return { ...times, [active]: times[active] + timerElapsed(timer, now) - timer.elapsedMs }
}
export function validRevisionTiming(value: unknown): value is RevisionTiming {
  if (!value || typeof value !== 'object') return false
  const { elapsedMs, stages } = value as RevisionTiming
  if (!Number.isSafeInteger(elapsedMs) || elapsedMs < 0 || !stages || typeof stages !== 'object') return false
  const times = [stages.recall, stages.coding, stages.followups]
  return times.every(time => Number.isSafeInteger(time) && time >= 0) && times.reduce((sum, time) => sum + time, 0) <= elapsedMs
}
export type Tracker = {
  timers?: Record<string, SavedTimer>; assessmentVersions?: Record<string, string>; assessmentOrder?: Record<string, number>; detailVersions?: Record<string, string>
  progress?: Record<string, SavedProgress>; weeks: Week[]; completions: Record<string, Completion>
  reviews: Record<string, SavedReview>; registrations: Registration[]; catalog: Problem[]
}
export type Plan = {
  start: string
  revisions: { date: string; number: number; name?: string; difficulty?: Difficulty; mock?: boolean; carryId?: string }[]
  drill?: { date: string; checkpoint: number }
}
export const emptyTracker: Tracker = { weeks: [], completions: {}, reviews: {}, registrations: [], catalog: [] }
export const todayAt = (now = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: ZONE }).format(now)
export const dateValid = (date: unknown): date is string => {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return false
  const time = Date.parse(date + 'T00:00:00Z')
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === date
}
export function addDays(date: string, days: number) {
  const time = new Date(date + 'T00:00:00Z')
  time.setUTCDate(time.getUTCDate() + days)
  return time.toISOString().slice(0, 10)
}
export function weekStart(date: string) {
  return addDays(date, -((new Date(date + 'T00:00:00Z').getUTCDay() + 6) % 7))
}
export function daysOf(start: string) {
  return Array.from({ length: 7 }, (_, i) => addDays(start, i))
}
export function dateLabel(date: string, options: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric' }) {
  return new Intl.DateTimeFormat('en-US', { ...options, timeZone: 'UTC' }).format(new Date(date + 'T00:00:00Z'))
}
export function dateRange(start: string) {
  const end = addDays(start, 6)
  return dateLabel(start) + ' – ' + dateLabel(end, { month: 'short', day: 'numeric', year: 'numeric' })
}
export const score = (values: boolean[]) => values.filter(Boolean).length
export const timing = (actual: string, scheduled: string) => actual < scheduled ? 'Early' : actual > scheduled ? 'Late' : 'On time'
export const isSlow = (completion: Completion, revision: Revision) => completion.minutes > revision.limit
export const activeRevisions = (tracker: Tracker) => tracker.weeks.flatMap(w => w.revisions).filter(r => !r.carriedTo)
export const pending = (tracker: Tracker) => activeRevisions(tracker).filter(r => !tracker.completions[r.id])
export const tracked = (tracker: Tracker) => new Set([
  ...activeRevisions(tracker).map(r => r.number), ...tracker.registrations.map(r => r.number),
])
export function minutesUsed(tracker: Tracker, date: string) {
  const total = Object.values(tracker.completions).filter(c => c.actualDate === date).reduce((sum, c) => sum + c.minutes, 0)
  return total + (tracker.weeks.some(w => w.drill?.date === date && w.drill.completed) ? 10 : 0)
}
export function eligible(tracker: Tracker, date: string) {
  const sunday = date === addDays(weekStart(date), 6)
  const candidates = pending(tracker)
  if (sunday) return candidates.filter(r => r.type === 'Mock' && r.slot === date)
  const regular = candidates.filter(r => r.type === 'Regular' && !peekedOn(tracker, r.number, date))
    .sort((a, b) => a.slot.localeCompare(b.slot))
  const due = regular.filter(r => r.slot <= date)
  const remaining = DAILY - minutesUsed(tracker, date)
  const future = regular.find(r => r.slot > date && r.limit <= remaining)
  return due.length ? due : future ? [future] : []
}
export function peekedOn(tracker: Tracker, number: number, date: string) {
  return activeRevisions(tracker).some(r => {
    const c = tracker.completions[r.id]
    return r.number === number && c?.peeked && c.actualDate === date
  })
}
export function validateDraft(draft: Draft, revision: Revision, tracker: Tracker, today = todayAt()) {
  if (draft.predicted === null || !Number.isInteger(draft.predicted) || draft.predicted < 0 || draft.predicted > 8) return 'Choose a predicted recall score from 0 to 8.'
  if (draft.minutes === null || !Number.isInteger(draft.minutes) || draft.minutes < 1 || draft.minutes > 1440) return 'Enter whole minutes between 1 and 1,440.'
  if (!dateValid(draft.actualDate) || draft.actualDate > today) return 'Enter an actual revision date no later than today.'
  const sunday = draft.actualDate === addDays(weekStart(draft.actualDate), 6)
  if (revision.type === 'Mock' && draft.actualDate !== revision.slot) return 'Record the mock on its scheduled Sunday.'
  if (revision.type === 'Regular' && sunday) return 'Sunday is reserved for the mock.'
  if (peekedOn(tracker, revision.number, draft.actualDate)) return 'This problem was already viewed on that date. Revisit it on a later day.'
  if (draft.checks.length !== 8 || draft.followups.length !== 5) return 'The assessment is incomplete.'
  if (draft.partial && !validPartialRecall(draft.partial, draft.checks, draft.followups)) return 'Review the marks for partially right items.'
  if (draft.codingResult !== undefined && !isCodingResult(draft.codingResult)) return 'Choose a valid coding result.'
  if (draft.recallNotes && !validRecallNotes(draft.recallNotes)) return 'Use up to 12,000 characters for checkpoint recall and 1,000 per follow-up.'
  if (draft.notes.length > 5000) return 'Use up to 5,000 characters in Revision notes.'
  if (!draft.notes.trim() && !hasRecallNotes(draft.recallNotes)) return 'Add a checkpoint note, follow-up note, or general revision note.'
  return ''
}
export function aggregate(completions: Completion[]) {
  const n = completions.length
  const mean = (value: (c: Completion) => number) => n ? completions.reduce((total, c) => total + value(c), 0) / n : null
  return {
    count: n, recall: mean(c => score(c.checks)), followup: mean(c => score(c.followups)),
    gap: mean(c => c.predicted - score(c.checks)), minutes: mean(c => c.minutes),
    checkpoints: CHECKPOINTS.map((_, i) => mean(c => Number(c.checks[i]))),
    followups: Array.from({ length: 5 }, (_, i) => mean(c => Number(c.followups[i]))),
  }
}
export function completedIn(tracker: Tracker, start: string, end = start) {
  return Object.values(tracker.completions).filter(c => c.actualDate >= start && c.actualDate <= end)
}
export function weakest(completions: Completion[]) {
  const hits = aggregate(completions).checkpoints
  const min = Math.min(...hits.map(value => value ?? 1))
  return min === 1 ? null : hits.indexOf(min)
}
export function nextInterval(revision: Revision, completion: Completion, priorStreak: number) {
  const recall = score(completion.checks)
  const followup = score(completion.followups)
  const slow = isSlow(completion, revision)
  const success = recall === 8 && followup >= 4 && !slow && !completion.peeked
  const streak = success ? priorStreak + 1 : 0
  if (success) return { days: streak === 1 ? 14 : 30, streak, reason: 'Successful recall' }
  if (recall < 6) return { days: 2, streak, reason: 'Recall below 6/8' }
  if (recall < 8 || followup < 4 || completion.peeked) return { days: 3, streak, reason: completion.peeked ? 'Answer viewed' : 'Recall or follow-up misses' }
  return { days: 7, streak, reason: 'Over time limit' }
}
export function recommendations(tracker: Tracker) {
  const outstanding = new Set(pending(tracker).map(r => r.number))
  const history = activeRevisions(tracker).flatMap(revision => {
    const completion = tracker.completions[revision.id]
    return completion ? [{ revision, completion }] : []
  }).sort((a, b) => a.completion.actualDate.localeCompare(b.completion.actualDate))
  const latest = new Map<number, { number: number; name: string; date: string; streak: number; reason: string }>()
  for (const { revision, completion } of history) {
    const result = nextInterval(revision, completion, latest.get(revision.number)?.streak ?? 0)
    latest.set(revision.number, { number: revision.number, name: revision.name, date: addDays(completion.actualDate, result.days), ...result })
  }
  for (const registration of tracker.registrations) {
    if (!latest.has(registration.number)) latest.set(registration.number, { ...registration, date: addDays(registration.solved, 2), streak: 0, reason: 'First revision' })
  }
  return [...latest.values()].filter(p => !outstanding.has(p.number)).sort((a, b) => a.date.localeCompare(b.date))
}
export function mockCandidate(tracker: Tracker, sunday: string) {
  const latest = new Map<number, { number: number; name: string; date: string }>()
  for (const p of tracker.registrations) if (p.solved < sunday) latest.set(p.number, { ...p, date: '' })
  for (const revision of activeRevisions(tracker)) {
    const completion = tracker.completions[revision.id]
    if (completion && completion.actualDate < sunday && completion.actualDate > (latest.get(revision.number)?.date ?? '')) {
      latest.set(revision.number, { number: revision.number, name: revision.name, date: completion.actualDate })
    } else if (!latest.has(revision.number) && revision.slot < sunday) {
      latest.set(revision.number, { number: revision.number, name: revision.name, date: '' })
    }
  }
  const outstanding = new Set(pending(tracker).filter(r => r.type === 'Regular' || r.slot >= sunday).map(r => r.number))
  return [...latest.values()].filter(p => !outstanding.has(p.number)).sort((a, b) => a.date.localeCompare(b.date) || a.number - b.number)[0]
}

export function validatePlan(input: unknown, tracker: Tracker, catalog: Problem[]): { plan: Plan; revisions: Revision[] } {
  if (!input || typeof input !== 'object') throw new Error('Use a JSON plan object.')
  const data = input as Plan
  if (!dateValid(data.start) || weekStart(data.start) !== data.start || !Array.isArray(data.revisions) || !data.revisions.length) {
    throw new Error('The plan needs a Monday start date and at least one revision.')
  }
  const latest = tracker.weeks.at(-1)
  if (latest && data.start < addDays(latest.start, 7)) throw new Error('Import a later week. Previously approved weeks are preserved.')
  const sunday = addDays(data.start, 6)
  const known = new Map(catalog.map(problem => [problem.number, problem]))
  const outstanding = pending(tracker)
  const used = new Set<number>()
  const revisions: Revision[] = data.revisions.map(item => {
    if (!item || !dateValid(item.date) || item.date < data.start || item.date > sunday ||
      !Number.isSafeInteger(item.number) || item.number <= 0 || (item.mock !== undefined && typeof item.mock !== 'boolean')) {
      throw new Error('Each revision needs a verified problem number and a date in the approved week.')
    }
    if (Boolean(item.mock) !== (item.date === sunday)) throw new Error('Schedule the mock on Sunday and regular revisions Monday through Saturday.')
    if (used.has(item.number)) throw new Error('A problem can appear only once in an approved week.')
    used.add(item.number)
    const previous = outstanding.find(r => r.number === item.number && r.type === 'Regular')
    const historical = activeRevisions(tracker).find(r => r.number === item.number)
    const registration = tracker.registrations.find(p => p.number === item.number)
    const problem = previous ?? historical ?? registration ?? known.get(item.number)
    if (!problem || (item.name && item.name !== problem.name) || (item.difficulty && item.difficulty !== problem.difficulty)) {
      throw new Error('Verify the catalog entry for problem #' + item.number + '.')
    }
    if (previous && item.mock) throw new Error('Choose a mock without an outstanding regular revision.')
    if (item.carryId && item.carryId !== previous?.id) throw new Error('A carry-forward identifier is stale or belongs to another problem.')
    if (latest && !historical && !registration) throw new Error('Register newly solved problems before scheduling them.')
    return {
      id: previous?.id ?? data.start + ':' + item.number, number: item.number, name: problem.name, difficulty: problem.difficulty,
      date: previous?.date ?? item.date, slot: item.date, type: item.mock ? 'Mock' : 'Regular', limit: item.mock ? 60 : LIMIT[problem.difficulty],
    }
  })
  if (revisions.filter(r => r.type === 'Mock').length !== 1) throw new Error('An approved week requires exactly one Sunday mock.')
  const drillCheckpoint = weakest(Object.values(tracker.completions))
  if (data.drill || (latest && drillCheckpoint !== null)) {
    if (!latest || drillCheckpoint === null || !data.drill || data.drill.checkpoint !== drillCheckpoint ||
      !dateValid(data.drill.date) || data.drill.date < data.start || data.drill.date >= sunday) {
      throw new Error('Starting in Week 2, include one weekday drill for the weakest checkpoint when misses exist.')
    }
  }
  for (const date of daysOf(data.start)) {
    const total = revisions.filter(r => r.slot === date).reduce((sum, r) => sum + r.limit, 0) + (data.drill?.date === date ? 10 : 0)
    if (total > DAILY) throw new Error(date + ' exceeds the 60-minute budget.')
  }
  return { plan: data, revisions }
}
