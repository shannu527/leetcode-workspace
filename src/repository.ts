import { type ApiError, googleRequest, type Session } from './google'
import { combinedCatalog } from './catalog'
import {
  type AssessmentMarks, type Completion, type Draft, type RecallNotes, type RevisionTimer, type SavedTimer, type SavedProgress, type Problem, type Registration, type ReviewDraft, type SavedReview, type Tracker, type Week,
  dateValid, eligible, isCodingResult, isSlow, REVISION_STAGES, score, timing, todayAt, tracked, validPartialRecall, validRecallNotes, validRevisionTiming, validateDraft, validatePlan, ZONE,
} from './model'

const DRIVE = 'https://www.googleapis.com/drive/v3'
const SHEETS = 'https://sheets.googleapis.com/v4/spreadsheets'
const MIME = 'application/vnd.google-apps.spreadsheet'
const NAME = 'LeetCode Workspace'
const TAG = 'modernSlateTracker'
const VERSION = '1'
const META = 'id,name,mimeType,shared,ownedByMe,trashed,appProperties'
const columns = [
  'Scheduled Date', 'Problem No.', 'Problem Name', 'Predicted /8', 'Brute Force', 'BF Complexity',
  'Bottleneck', 'Optimized Approach', 'Algorithm Logic', 'Correctness', 'Optimized Complexity',
  'Edge Cases', 'Actual /8', 'Q1', 'Q2', 'Q3', 'Q4', 'Q5', 'Follow-ups /5', 'Minutes', 'Actual Date',
  'Notes', 'Prediction Gap', 'Status', 'Revision Type', 'Carried To', 'Time Limit', 'Slow', 'Revision ID',
  'Active Date', 'Difficulty', 'Week Start',
]
type Value = string | number | boolean
type Row = Value[]
type GoogleFile = {
  id: string; name: string; mimeType: string; shared: boolean; ownedByMe: boolean; trashed?: boolean
  appProperties?: Record<string, string>
}
type Tab = { sheetId: number; title: string }
type ValueRange = { values?: Row[] }
type Spreadsheet = { sheets: { properties: Tab }[] }
const quoted = (title: string) => "'" + title.replaceAll("'", "''") + "'"
const post = (payload: unknown, method = 'POST') => ({ method, body: JSON.stringify(payload) })
const text = (value: Value | undefined) => value === undefined ? '' : String(value)
const bool = (value: Value | undefined) => value === true
export const sheetUrl = (id: string) => 'https://docs.google.com/spreadsheets/d/' + encodeURIComponent(id) + '/edit'
const statusOf = (error: unknown) => (error as ApiError | undefined)?.status

function cell(value: Value) {
  return { userEnteredValue: typeof value === 'number' ? { numberValue: value } :
    typeof value === 'boolean' ? { boolValue: value } : { stringValue: value } }
}
function writeCells(sheetId: number, row: number, column: number, data: Row[], formulas = false) {
  return { updateCells: {
    start: { sheetId, rowIndex: row, columnIndex: column },
    rows: data.map(values => ({ values: values.map(value =>
      formulas && typeof value === 'string' && value.startsWith('=') ? { userEnteredValue: { formulaValue: value } } : cell(value),
    ) })), fields: 'userEnteredValue',
  } }
}
const requestsForTab = (sheetId: number, title: string, width: number, hidden = true) => [
  { addSheet: { properties: { sheetId, title, hidden, gridProperties: { frozenRowCount: 1, columnCount: width } } } },
]
function checks(sheetId: number, start: number, end: number, rows: number) {
  return { setDataValidation: {
    range: { sheetId, startRowIndex: 1, endRowIndex: rows + 1, startColumnIndex: start, endColumnIndex: end },
    rule: { condition: { type: 'BOOLEAN' }, strict: true },
  } }
}
const settings = [
  { title: '_Events', header: ['Revision ID', 'Attempt', ...columns.slice(3, 24), 'Slow', 'Viewed answer', 'Recall notes (JSON)', 'Partially right (JSON)', 'Coding result', 'Initial review notes (JSON)', 'Revision timing (JSON)'] },
  { title: '_Register', header: ['Solved Date', 'Problem No.', 'Problem Name', 'Difficulty', 'Attempt'] },
  { title: '_Drills', header: ['Week Start', 'Drill Date', 'Checkpoint Index', 'Completed'] },
  { title: '_Catalog', header: ['Problem No.', 'Problem Name', 'Difficulty', 'Official Slug'] },
]
export class TrackerPrivacyError extends Error {}

function assertPrivate(file: GoogleFile) {
  if (!file.ownedByMe || file.shared || file.trashed || file.mimeType !== MIME || file.appProperties?.[TAG] !== VERSION) {
    throw new TrackerPrivacyError('Choose an owned, private LeetCode Workspace tracker. Remove file sharing in Google Drive before reconnecting.')
  }
}

export function decodeEvents(rows: Row[]) {
  const completions: Record<string, Completion> = Object.create(null)
  for (const row of rows) {
    const id = text(row[0])
    if (!id || completions[id] || !dateValid(row[19])) continue
    const predicted = Number(row[2])
    const minutes = Number(row[18])
    if (!Number.isInteger(predicted) || predicted < 0 || predicted > 8 || !Number.isInteger(minutes) || minutes < 1) {
      throw new Error('The tracker contains an invalid revision event. Review the workbook before writing.')
    }
    const recallNotes: unknown = row[25] ? JSON.parse(text(row[25])) : undefined
    if (recallNotes !== undefined && !validRecallNotes(recallNotes)) {
      throw new Error('The tracker contains invalid recall notes for a revision.')
    }
    const checks = row.slice(3, 11).map(bool)
    const followups = row.slice(12, 17).map(bool)
    const partial: unknown = row[26] ? JSON.parse(text(row[26])) : undefined
    if (partial !== undefined && !validPartialRecall(partial, checks, followups)) {
      throw new Error('The tracker contains invalid partial recall marks for a revision.')
    }
    const revisionTiming: unknown = row[29] ? JSON.parse(text(row[29])) : undefined
    if (revisionTiming !== undefined && !validRevisionTiming(revisionTiming)) throw new Error('The tracker contains invalid revision timing.')
    completions[id] = {
      id, attempt: text(row[1]), predicted, checks, followups, minutes, actualDate: row[19],
      notes: text(row[20]), peeked: bool(row[24]), recallNotes, partial, codingResult: isCodingResult(row[27]) ? row[27] : undefined,
      revisionTiming,
    }
  }
  return completions
}

// Review rows have their own ID prefix so revision formulas and older clients skip them.
const REVIEW_PREFIX = 'review:'
const AMEND_PREFIX = 'amend:'
const SUMMARY_PREFIX = 'summary:'
type AssessmentEdit = { baseVersion: string; marks: AssessmentMarks }
type RevisionEdit = { assessment?: AssessmentEdit; review?: ReviewDraft; details?: { baseVersion: string; value: Pick<Completion, 'predicted' | 'minutes' | 'actualDate' | 'notes' | 'peeked' | 'recallNotes'> } }

function validMarks(marks: AssessmentMarks) {
  const flags = (items: unknown, size: number) => Array.isArray(items) && items.length === size && items.every(item => typeof item === 'boolean')
  return flags(marks.checks, 8) && flags(marks.followups, 5) &&
    (marks.partial === undefined || validPartialRecall(marks.partial, marks.checks, marks.followups)) &&
    (marks.codingResult === undefined || isCodingResult(marks.codingResult))
}

function decodeEdits(rows: Row[], completions: Record<string, Completion>) {
  const reviews: Record<string, SavedReview> = Object.create(null)
  const assessmentVersions: Record<string, string> = Object.create(null)
  const assessmentOrder: Record<string, number> = Object.create(null)
  const detailVersions: Record<string, string> = Object.create(null)
  for (const [index, row] of rows.entries()) {
    const event = text(row[0])
    const version = text(row[1])
    if (event.startsWith(REVIEW_PREFIX)) {
      const id = event.slice(REVIEW_PREFIX.length)
      if (!completions[id] || !version || text(row[2]) !== (reviews[id]?.version ?? '')) continue
      const notes: unknown = JSON.parse(text(row[3]))
      if (!validRecallNotes(notes)) throw new Error('The tracker contains invalid review notes for a revision.')
      reviews[id] = { version, notes }
    } else if (event.startsWith(AMEND_PREFIX)) {
      const id = event.slice(AMEND_PREFIX.length)
      if (!completions[id] || !version) continue
      const { assessment, review, details } = JSON.parse(text(row[3])) as RevisionEdit
      if (assessment && (assessmentVersions[id] ?? '') !== assessment.baseVersion ||
          review && (reviews[id]?.version ?? '') !== review.baseVersion ||
          details && (detailVersions[id] ?? '') !== details.baseVersion) continue
      if (assessment) {
        if (!validMarks(assessment.marks)) throw new Error('The tracker contains invalid updated recall marks.')
        const { checks, followups, partial, codingResult } = assessment.marks
        completions[id] = { ...completions[id], checks, followups, partial, codingResult }
        assessmentVersions[id] = version
        assessmentOrder[id] = index + 1
      }
      if (details) {
        completions[id] = { ...completions[id], ...details.value }
        detailVersions[id] = version
      }
      if (review) {
        if (!validRecallNotes(review.notes)) throw new Error('The tracker contains invalid review notes for a revision.')
        reviews[id] = { version, notes: review.notes }
      }
    } else if (row[28] && completions[event]?.attempt === version && !reviews[event]) {
      const notes: unknown = JSON.parse(text(row[28]))
      if (!validRecallNotes(notes)) throw new Error('The tracker contains invalid review notes for a revision.')
      reviews[event] = { version, notes }
    }
  }
  return { reviews, assessmentVersions, assessmentOrder, detailVersions }
}

function summaryMark(row: number, snapshotColumn: number, originalColumn: number) {
  const revision = '$AC' + row
  const key = '"' + SUMMARY_PREFIX + '"&' + revision
  const latest = 'INDEX(SORT(FILTER(_Events!$B$2:$R,_Events!$A$2:$A=' + key + '),1,FALSE),1,' + snapshotColumn + ')'
  return '=IF($Z' + row + '<>"","",IFNA(' + latest + ',IFNA(VLOOKUP(' + revision +
    ',_Events!$A$2:$Y,' + originalColumn + ',FALSE),"")))'
}

const PROGRESS_PREFIX = 'progress:'
function decodeProgress(rows: Row[], completions: Record<string, Completion>) {
  const progress: Record<string, SavedProgress> = Object.create(null)
  for (const row of rows) {
    const event = text(row[0])
    if (!event.startsWith(PROGRESS_PREFIX)) continue
    const id = event.slice(PROGRESS_PREFIX.length)
    const version = text(row[1])
    if (completions[id] || !version || text(row[2]) !== (progress[id]?.version ?? '')) continue
    const draft = JSON.parse(text(row[3])) as Draft
    if (!draft || !dateValid(draft.actualDate) || draft.checks?.length !== 8 || draft.followups?.length !== 5 ||
        (draft.recallNotes && !validRecallNotes(draft.recallNotes)) || (draft.review && !validRecallNotes(draft.review.notes))) {
      throw new Error('The tracker contains invalid saved revision progress.')
    }
    progress[id] = { version, draft }
  }
  return progress
}

const TIMER_PREFIX = 'timer:'
function validTimer(timer: RevisionTimer) {
  return Number.isSafeInteger(timer.elapsedMs) && timer.elapsedMs >= 0 &&
    (timer.startedAt === null || Number.isSafeInteger(timer.startedAt) && timer.startedAt >= 0) &&
    (timer.stopped === undefined || typeof timer.stopped === 'boolean' && (!timer.stopped || timer.startedAt === null)) &&
    (timer.stage === undefined || timer.stage && Object.hasOwn(REVISION_STAGES, timer.stage.active) &&
      validRevisionTiming({ elapsedMs: timer.elapsedMs, stages: timer.stage.times }))
}
function decodeTimers(rows: Row[], completions: Record<string, Completion>) {
  const timers: Record<string, SavedTimer> = Object.create(null)
  for (const row of rows) {
    const event = text(row[0])
    if (!event.startsWith(TIMER_PREFIX)) continue
    const id = event.slice(TIMER_PREFIX.length)
    const version = text(row[1])
    if (!version || completions[id] || (timers[id]?.version ?? '') !== text(row[2])) continue
    const timer = JSON.parse(text(row[3])) as RevisionTimer
    if (!timer || !validTimer(timer)) throw new Error('The tracker contains an invalid revision timer.')
    timers[id] = { ...timer, version }
  }
  return timers
}

export class SheetsRepository {
  private request: ReturnType<typeof googleRequest>
  constructor(session: Session, invalid: () => void) { this.request = googleRequest(session, invalid) }
  async discover() {
    const files: GoogleFile[] = []
    let pageToken = ''
    do {
      const query = new URLSearchParams({
        q: "trashed=false and mimeType='" + MIME + "' and 'me' in owners and appProperties has {key='" + TAG + "' and value='" + VERSION + "'}",
        fields: 'nextPageToken,files(' + META + ')', pageSize: '100',
      })
      if (pageToken) query.set('pageToken', pageToken)
      const result = await this.request<{ files?: GoogleFile[]; nextPageToken?: string }>(DRIVE + '/files?' + query)
      files.push(...(result.files ?? []))
      pageToken = result.nextPageToken ?? ''
    } while (pageToken)
    return files
  }
  async create(): Promise<string> {
    const before = await this.discover()
    if (before.length === 1) return before[0].id
    if (before.length) throw new Error('More than one tracker exists. Sync and choose the workbook to open.')
    let file: GoogleFile
    try {
      file = await this.request(DRIVE + '/files?fields=' + META, post({
        name: NAME, mimeType: MIME, appProperties: { [TAG]: VERSION },
      }))
    } catch (error) {
      if (statusOf(error) === 0 || (statusOf(error) ?? 0) >= 500) {
        const after = await this.discover()
        if (after.length === 1) return after[0].id
      }
      throw error
    }
    assertPrivate(file)
    const after = await this.discover()
    if (after.some(other => other.id !== file.id)) throw new Error('Another tracker was created at the same time. Sync and choose the workbook to open.')
    return file.id
  }
  async open(id: string) {
    await this.privateFile(id)
    const document = await this.metadata(id)
    if (!document.sheets.some(tab => tab.properties.title === '_Config')) {
      if (document.sheets.length !== 1) throw new Error('This tracker does not have a supported schema.')
      const baseId = document.sheets[0].properties.sheetId
      const ops = [
        { updateSpreadsheetProperties: { properties: { timeZone: ZONE, locale: 'en_US' }, fields: 'timeZone,locale' } },
        { updateSheetProperties: { properties: { sheetId: baseId, title: '_Config' }, fields: 'title' } },
        writeCells(baseId, 0, 0, [['schema', VERSION], ['timezone', ZONE], ['Setup', 'Import your approved plan in the web app.']]),
        writeCells(baseId, 0, 4, [['Revision ID', 'Canonical Minutes', 'Canonical Actual Date'],
          ['=IFERROR(ARRAYFORMULA(VLOOKUP(UNIQUE(FILTER(_Events!A2:A,_Events!A2:A<>"")),_Events!A2:Y,{1,19,20},FALSE)),"")']], true),
        ...settings.flatMap((tab, i) => [
          ...requestsForTab(11001 + i, tab.title, 32),
          writeCells(11001 + i, 0, 0, [tab.header]),
        ]),
      ]
      try { await this.batch(id, ops) } catch (error) {
        if (!(await this.metadata(id)).sheets.some(tab => tab.properties.title === '_Config')) throw error
      }
    }
    return this.load(id)
  }
  private async privateFile(id: string) {
    const file = await this.request<GoogleFile>(DRIVE + '/files/' + encodeURIComponent(id) + '?fields=' + META)
    assertPrivate(file)
  }
  private metadata(id: string) {
    return this.request<Spreadsheet>(SHEETS + '/' + encodeURIComponent(id) + '?fields=sheets(properties(sheetId,title))')
  }
  private batch(id: string, requests: unknown[]) {
    return this.request(SHEETS + '/' + encodeURIComponent(id) + ':batchUpdate', post({ requests }))
  }
  private async ranges(id: string, ranges: string[]) {
    const grouped = Array.from({ length: Math.ceil(ranges.length / 30) }, (_, i) => ranges.slice(i * 30, i * 30 + 30))
    const out: ValueRange[] = []
    for (const group of grouped) {
      const params = new URLSearchParams({ valueRenderOption: 'UNFORMATTED_VALUE' })
      group.forEach(range => params.append('ranges', range))
      const result = await this.request<{ valueRanges: ValueRange[] }>(SHEETS + '/' + encodeURIComponent(id) + '/values:batchGet?' + params)
      out.push(...result.valueRanges)
    }
    return out
  }
  private async append(id: string, tab: string, width: string, values: Row) {
    return this.request(SHEETS + '/' + encodeURIComponent(id) + '/values/' + encodeURIComponent(quoted(tab) + '!A1:' + width) +
      ':append?valueInputOption=RAW&insertDataOption=INSERT_ROWS', post({ values: [values] }))
  }
  async load(id: string): Promise<Tracker> {
    const metadata = await this.metadata(id)
    const tabs = metadata.sheets.map(s => s.properties).filter(t => /^Week \d+$/.test(t.title))
    const [config, events, register, drills, catalog, ...weeks] = await this.ranges(id, [
      "'_Config'!A1:B1", "'_Events'!A2:AD", "'_Register'!A2:E", "'_Drills'!A2:D", "'_Catalog'!A2:D",
      ...tabs.map(tab => quoted(tab.title) + '!A2:AF'),
    ])
    if (text(config.values?.[0]?.[1]) !== VERSION) throw new Error('The workbook schema version is unsupported.')
    const registrations = new Map<number, Registration>()
    for (const row of register.values ?? []) {
      const number = Number(row[1])
      if (dateValid(row[0]) && number && !registrations.has(number)) {
        registrations.set(number, { solved: row[0], number, name: text(row[2]), difficulty: row[3] as Problem['difficulty'] })
      }
    }
    const eventRows = events.values ?? []
    const completions = decodeEvents(eventRows)
    return {
      catalog: (catalog.values ?? []).filter(r => r[0]).map(row => ({
        number: Number(row[0]), name: text(row[1]), difficulty: row[2] as Problem['difficulty'], slug: text(row[3]),
      })),
      completions,
      ...decodeEdits(eventRows, completions),
      progress: decodeProgress(eventRows, completions),
      timers: decodeTimers(eventRows, completions),
      registrations: [...registrations.values()],
      weeks: tabs.map((tab, index): Week => {
        const rows = weeks[index]?.values ?? []
        const start = text(rows[0]?.[31])
        if (!dateValid(start)) throw new Error('The start date is missing from ' + tab.title + '.')
        const drill = drills.values?.find(row => row[0] === start)
        return { ...tab, start, revisions: rows.filter(row => row[28]).map(row => ({
          id: text(row[28]), number: Number(row[1]), name: text(row[2]), date: text(row[0]),
          slot: text(row[29]), type: row[24] === 'Mock' ? 'Mock' : 'Regular',
          limit: Number(row[26]), carriedTo: text(row[25]) || undefined, difficulty: row[30] as Problem['difficulty'],
        })), drill: drill ? { date: text(drill[1]), checkpoint: Number(drill[2]), completed: bool(drill[3]) } : undefined }
      }).sort((a, b) => a.start.localeCompare(b.start)),
    }
  }
  async saveTimer(id: string, revisionId: string, timer: RevisionTimer, baseVersion: string, version: string) {
    await this.privateFile(id)
    const before = await this.load(id)
    if (before.completions[revisionId] || !before.weeks.some(week => week.revisions.some(revision =>
      revision.id === revisionId && !revision.carriedTo))) throw new Error('The timer is unavailable for this revision.')
    if (!validTimer(timer)) throw new Error('The revision timer is invalid.')
    const previous = before.timers?.[revisionId]
    if (previous?.version === version) return before
    if ((previous?.version ?? '') !== baseVersion) throw new Error('The timer changed on another device. Sync before trying again.')
    let failure: unknown
    try {
      await this.append(id, '_Events', 'D', [TIMER_PREFIX + revisionId, version, baseVersion, JSON.stringify(timer)])
    } catch (error) { failure = error }
    const after = await this.load(id)
    if (after.timers?.[revisionId]?.version === version) return after
    throw failure ?? new Error('Google Sheets did not confirm the timer change. Sync before retrying.')
  }

  async saveProgress(id: string, revisionId: string, draft: Draft, version: string, baseVersion: string) {
    await this.privateFile(id)
    const before = await this.load(id)
    if (before.completions[revisionId] || !before.weeks.some(week => week.revisions.some(revision =>
      revision.id === revisionId && !revision.carriedTo))) throw new Error('This revision can no longer be saved as progress.')
    const previous = before.progress?.[revisionId]
    if (previous?.version === version) return before
    if ((previous?.version ?? '') !== baseVersion) throw new Error('Progress changed on another device. Sync and reopen the revision before saving.')
    let failure: unknown
    try {
      await this.append(id, '_Events', 'D', [PROGRESS_PREFIX + revisionId, version, baseVersion, JSON.stringify(draft)])
    } catch (error) { failure = error }
    const after = await this.load(id)
    if (after.progress?.[revisionId]?.version === version) return after
    throw failure ?? new Error('Google Sheets did not confirm this progress save. Sync before retrying.')
  }

  async save(id: string, completion: Completion, expectedSlot: string, progressBase: string, initialReview?: RecallNotes, timerBase = '') {
    await this.privateFile(id)
    const before = await this.load(id)
    const previous = before.completions[completion.id]
    if (previous) {
      if (previous.attempt === completion.attempt && JSON.stringify(previous) === JSON.stringify({
        id: completion.id, attempt: completion.attempt, predicted: completion.predicted, checks: completion.checks,
        followups: completion.followups, minutes: completion.minutes, actualDate: completion.actualDate,
        notes: completion.notes, peeked: completion.peeked, recallNotes: completion.recallNotes, partial: completion.partial, codingResult: completion.codingResult,
        revisionTiming: completion.revisionTiming,
      })) return before
      throw new Error('This revision was saved elsewhere. Sync to view the confirmed revision.')
    }
    const revision = before.weeks.flatMap(w => w.revisions).find(r => r.id === completion.id && !r.carriedTo)
    if (!revision || revision.slot !== expectedSlot) throw new Error('This revision was rescheduled. Sync before saving.')
    if ((before.progress?.[completion.id]?.version ?? '') !== progressBase) {
      throw new Error('Progress changed on another device. Sync and reopen the revision before completing it.')
    }
    if ((before.timers?.[completion.id]?.version ?? '') !== timerBase) throw new Error('The timer changed on another device. Sync before completing the revision.')
    if (completion.revisionTiming && !validRevisionTiming(completion.revisionTiming)) throw new Error('The saved revision timing is invalid.')
    if (initialReview && !validRecallNotes(initialReview)) throw new Error('Use up to 1,000 characters per review note.')
    const validation = validateDraft(completion, revision, before)
    if (validation) throw new Error(validation)
    if (completion.actualDate < revision.slot && !eligible(before, completion.actualDate).some(r => r.id === revision.id)) {
      throw new Error('This revision is no longer eligible to pull forward. Sync to review your options.')
    }
    let failure: unknown
    try {
      await this.append(id, '_Events', 'AD', [
        revision.id, completion.attempt, completion.predicted, ...completion.checks, score(completion.checks),
        ...completion.followups, score(completion.followups), completion.minutes, completion.actualDate, completion.notes,
        completion.predicted - score(completion.checks), timing(completion.actualDate, revision.date), isSlow(completion, revision), completion.peeked,
        completion.recallNotes ? JSON.stringify(completion.recallNotes) : '',
        completion.partial?.length ? JSON.stringify(completion.partial) : '',
        completion.codingResult ?? '', initialReview ? JSON.stringify(initialReview) : '',
        completion.revisionTiming ? JSON.stringify(completion.revisionTiming) : '',
      ])
    } catch (error) { failure = error }
    const after = await this.load(id)
    const winner = after.completions[completion.id]
    if (winner?.attempt === completion.attempt) return after
    if (winner) throw new Error('Another device saved this revision first. Sync to view the confirmed entry.')
    throw failure ?? new Error('Google has not confirmed the save. Sync before retrying.')
  }
  async saveRevisionEdit(id: string, revisionId: string, edit: RevisionEdit, version: string) {
    const { assessment, review, details } = edit
    await this.privateFile(id)
    const before = await this.load(id)
    if (!before.completions[revisionId]) throw new Error('Save the revision before updating its results.')
    if (assessment && !validMarks(assessment.marks)) throw new Error('Review the current recall and coding results.')
    if (review && !validRecallNotes(review.notes)) throw new Error('Use up to 1,000 characters per review note.')
    if (details && (!Number.isInteger(details.value.predicted) || details.value.predicted < 0 || details.value.predicted > 8 || !Number.isInteger(details.value.minutes) || details.value.minutes < 1 || details.value.minutes > 1440 || !dateValid(details.value.actualDate) || details.value.actualDate > todayAt() || details.value.notes.length > 5000 || details.value.recallNotes && !validRecallNotes(details.value.recallNotes))) throw new Error('Check the revision details before saving.')
    const confirmed = (tracker: Tracker) =>
      (!assessment || tracker.assessmentVersions?.[revisionId] === version) &&
      (!review || tracker.reviews[revisionId]?.version === version) &&
      (!details || tracker.detailVersions?.[revisionId] === version)
    if (confirmed(before)) {
      if (assessment) await this.refreshWeekSummary(id, revisionId, before)
      return before
    }
    if (assessment && (before.assessmentVersions?.[revisionId] ?? '') !== assessment.baseVersion ||
        review && (before.reviews[revisionId]?.version ?? '') !== review.baseVersion ||
        details && (before.detailVersions?.[revisionId] ?? '') !== details.baseVersion) {
      throw new Error('This revision changed on another device. Sync and reopen it before saving.')
    }
    let failure: unknown
    try {
      await this.append(id, '_Events', 'D', [AMEND_PREFIX + revisionId, version, '', JSON.stringify(edit)])
    } catch (error) { failure = error }
    const after = await this.load(id)
    if (confirmed(after)) {
      if (assessment) await this.refreshWeekSummary(id, revisionId, after)
      return after
    }
    throw failure ?? new Error('Google Sheets did not confirm this update. Sync before retrying.')
  }
  private async refreshWeekSummary(id: string, revisionId: string, tracker: Tracker) {
    const week = tracker.weeks.find(item => item.revisions.some(revision => revision.id === revisionId && !revision.carriedTo))
    const completion = tracker.completions[revisionId]
    const order = tracker.assessmentOrder?.[revisionId]
    if (!week || !completion || !order) return
    const [metadata, [data, summaries]] = await Promise.all([
      this.metadata(id), this.ranges(id, [quoted(week.title) + '!A2:AF', "'_Events'!A2:B"]),
    ])
    const key = SUMMARY_PREFIX + revisionId
    if (summaries.values?.some(row => row[0] === key && Number(row[1]) >= order)) return
    const rowIndex = data.values?.findIndex(row => row[28] === revisionId && !row[25]) ?? -1
    const eventsSheet = metadata.sheets.find(tab => tab.properties.title === '_Events')
    if (rowIndex < 0 || !eventsSheet) throw new Error('The revision was saved, but its weekly summary row could not be found.')
    const row = rowIndex + 2
    const recall = score(completion.checks)
    // Keep the snapshot version in column B so formulas choose the confirmed edit
    // even when retries or another device write snapshots out of order.
    const snapshot = [
      key, order, ...completion.checks, recall,
      ...completion.followups, score(completion.followups), completion.predicted - recall,
    ]
    await this.batch(id, [
      { appendCells: { sheetId: eventsSheet.properties.sheetId, rows: [{ values: snapshot.map(cell) }], fields: 'userEnteredValue' } },
      writeCells(week.sheetId, row - 1, 4, [Array.from({ length: 9 }, (_, i) => summaryMark(row, 2 + i, 4 + i))], true),
      writeCells(week.sheetId, row - 1, 13, [Array.from({ length: 6 }, (_, i) => summaryMark(row, 11 + i, 13 + i))], true),
      writeCells(week.sheetId, row - 1, 22, [[summaryMark(row, 17, 22)]], true),
    ])
  }
  async register(id: string, registration: Registration, attempt: string) {
    await this.privateFile(id)
    const before = await this.load(id)
    const confirmed = combinedCatalog(before.catalog).find(problem =>
      problem.number === registration.number && problem.name === registration.name && problem.difficulty === registration.difficulty)
    if (!confirmed || !dateValid(registration.solved) || registration.solved > todayAt()) throw new Error('The selected catalog entry or solved date is invalid.')
    const existing = (await this.ranges(id, ["'_Register'!A2:E"]))[0].values?.find(row => Number(row[1]) === registration.number)
    if (existing?.[4] === attempt) return before
    if (tracked(before).has(registration.number)) throw new Error('This problem is already tracked.')
    let failure: unknown
    try {
      await this.append(id, '_Register', 'E', [registration.solved, registration.number, registration.name, registration.difficulty, attempt])
    } catch (error) { failure = error }
    const winner = (await this.ranges(id, ["'_Register'!A2:E"]))[0].values?.find(row => Number(row[1]) === registration.number)
    if (winner?.[4] === attempt) return this.load(id)
    if (winner) throw new Error('Another device already registered this problem. Sync to view it.')
    throw failure ?? new Error('Google has not confirmed the registration.')
  }
  async importPlan(id: string, input: unknown) {
    await this.privateFile(id)
    const tracker = await this.load(id)
    const { plan, revisions } = validatePlan(input, tracker, combinedCatalog(tracker.catalog))
    const title = 'Week ' + (tracker.weeks.length + 1)
    const sheetId = 20000 + tracker.weeks.length
    const rows = revisions.map((revision, i): Row => {
      const row = i + 2
      const lookup = (column: number) => '=IF(Z' + row + '<>"","",IFNA(VLOOKUP(AC' + row + ',_Events!A$2:Y,' + column + ',FALSE),""))'
      return [
        revision.date, revision.number, revision.name, ...Array.from({ length: 21 }, (_, index) => lookup(index + 3)),
        revision.type, '', revision.limit, lookup(24), revision.id, revision.slot, revision.difficulty, i === 0 ? plan.start : '',
      ]
    })
    const headerStyle = { repeatCell: {
      range: { sheetId, startRowIndex: 0, endRowIndex: 1 },
      cell: { userEnteredFormat: { backgroundColor: { red: .13, green: .19, blue: .23 }, textFormat: { bold: true, foregroundColor: { red: 1, green: 1, blue: 1 } } } },
      fields: 'userEnteredFormat',
    } }
    const summary: Row[] = [['Date', 'Actual minutes', 'Completed'], ...Array.from({ length: 7 }, (_, i) => {
      const row = i + 2
      return [
        '=DATEVALUE(AF2)+' + i,
        '=SUMIF(_Config!G2:G,TEXT(AH' + row + ',"yyyy-mm-dd"),_Config!F2:F)+10*COUNTIFS(_Drills!B:B,TEXT(AH' + row + ',"yyyy-mm-dd"),_Drills!D:D,TRUE)',
        '=COUNTIF(_Config!G2:G,TEXT(AH' + row + ',"yyyy-mm-dd"))',
      ]
    }), ['Weekly total', '=SUM(AI2:AI8)', '=SUM(AJ2:AJ8)'], ['Checkpoint', 'Hit rate'],
    ...columns.slice(4, 12).map((name, i): Row => [
      name, '=IFERROR(COUNTIFS(U2:U,"<>",' + 'EFGHIJKL'[i] + '2:' + 'EFGHIJKL'[i] + ',TRUE)/COUNTIF(U2:U,"<>"),"N/A")',
    ])]
    const carries = tracker.weeks.flatMap(week => week.revisions.flatMap((older, i) =>
      !older.carriedTo && revisions.some(r => r.id === older.id)
        ? [writeCells(week.sheetId, i + 1, 25, [[plan.start]])] : [],
    ))
    const drillCount = (await this.ranges(id, ["'_Drills'!A2:D"]))[0].values?.length ?? 0
    const assessmentColors = [true, false].map((correct, index) => ({
      addConditionalFormatRule: { index, rule: {
        ranges: [
          { sheetId, startRowIndex: 1, startColumnIndex: 4, endColumnIndex: 12 },
          { sheetId, startRowIndex: 1, startColumnIndex: 13, endColumnIndex: 18 },
        ],
        booleanRule: {
          condition: { type: 'CUSTOM_FORMULA', values: [{ userEnteredValue: '=AND($U2<>"",E2=' + (correct ? 'TRUE)' : 'FALSE)') }] },
          format: { backgroundColor: correct ? { red: .89, green: .95, blue: .91 } : { red: .98, green: .87, blue: .88 } },
        },
      } },
    }))
    const ops = [
      ...requestsForTab(sheetId, title, 38, false),
      writeCells(sheetId, 0, 0, [columns]),
      writeCells(sheetId, 1, 0, rows, true),
      writeCells(sheetId, 0, 33, summary, true),
      headerStyle, ...assessmentColors, checks(sheetId, 4, 12, rows.length), checks(sheetId, 13, 18, rows.length),
      { updateDimensionProperties: { range: { sheetId, dimension: 'COLUMNS', startIndex: 24, endIndex: 32 }, properties: { hiddenByUser: true }, fields: 'hiddenByUser' } },
      { updateDimensionProperties: { range: { sheetId, dimension: 'COLUMNS', startIndex: 2, endIndex: 3 }, properties: { pixelSize: 285 }, fields: 'pixelSize' } },
      { repeatCell: { range: { sheetId, startRowIndex: 1, endRowIndex: 8, startColumnIndex: 33, endColumnIndex: 34 }, cell: { userEnteredFormat: { numberFormat: { type: 'DATE', pattern: 'yyyy-mm-dd' } } }, fields: 'userEnteredFormat.numberFormat' } },
      ...carries,
      ...(plan.drill ? [writeCells(11003, drillCount + 1, 0, [[plan.start, plan.drill.date, plan.drill.checkpoint, false]])] : []),
      { updateSheetProperties: { properties: { sheetId: (await this.metadata(id)).sheets.find(s => s.properties.title === '_Config')!.properties.sheetId, hidden: true }, fields: 'hidden' } },
    ]
    let failure: unknown
    try { await this.batch(id, ops) } catch (error) { failure = error }
    const after = await this.load(id)
    const saved = after.weeks.find(w => w.start === plan.start)
    if (saved && saved.revisions.length === revisions.length && revisions.every((r, i) =>
      r.id === saved.revisions[i].id && r.slot === saved.revisions[i].slot && r.type === saved.revisions[i].type) &&
      saved.drill?.date === plan.drill?.date && saved.drill?.checkpoint === plan.drill?.checkpoint) return after
    throw failure ?? new Error('The approved plan could not be confirmed. Sync and review the workbook.')
  }
  async finishDrill(id: string, start: string) {
    await this.privateFile(id)
    const rows = (await this.ranges(id, ["'_Drills'!A2:D"]))[0].values ?? []
    const index = rows.findIndex(row => row[0] === start)
    if (index < 0 || !dateValid(rows[index][1]) || rows[index][1] > todayAt()) throw new Error('No drill is scheduled.')
    await this.batch(id, [writeCells(11003, index + 1, 3, [[true]])])
    return this.load(id)
  }
  async saveCatalog(id: string, catalog: Problem[]) {
    await this.privateFile(id)
    const previous = (await this.ranges(id, ["'_Catalog'!A2:D"]))[0].values?.length ?? 0
    if (catalog.length > 999) throw new Error('Import up to 999 verified entries per tracker.')
    const rows: Row[] = catalog.map(p => [p.number, p.name, p.difficulty, p.slug])
    while (rows.length < previous) rows.push(['', '', '', ''])
    await this.batch(id, [writeCells(11004, 1, 0, rows)])
    return this.load(id)
  }
}
