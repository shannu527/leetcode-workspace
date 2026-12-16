import { expect, it } from 'vitest'
import { emptyTracker, type Completion, type Revision, type Tracker } from '../src/model'
import { dateSpan, rangeEntries } from '../src/review-range'

const revision: Revision = {
  id: 'original', number: 1, name: 'Two Sum', difficulty: 'Easy',
  date: '2028-06-12', slot: '2028-06-12', type: 'Regular', limit: 10,
}
const mock: Revision = {
  ...revision, id: 'mock', number: 20, name: 'Valid Parentheses',
  date: '2028-06-18', slot: '2028-06-18', type: 'Mock', limit: 60,
}
const carried = { ...revision, slot: '2028-06-19' }
const finished: Completion = {
  id: 'original', attempt: 'test', actualDate: '2028-06-26', predicted: 5,
  checks: Array<boolean>(8).fill(false), followups: Array<boolean>(5).fill(false),
  notes: 'Recall notes', minutes: 8, peeked: false,
}
const tracker: Tracker = {
  ...emptyTracker,
  weeks: [
    { title: 'Week 1', start: '2028-06-12', sheetId: 1, revisions: [{ ...revision, carriedTo: '2028-06-19' }, mock] },
    { title: 'Week 2', start: '2028-06-19', sheetId: 2, revisions: [carried] },
  ],
  completions: { original: finished },
  registrations: [{ number: 322, name: 'Coin Change', difficulty: 'Medium', solved: '2028-06-12' }],
}

it('includes both endpoints and deduplicates carried revisions across weeks', () => {
  expect(rangeEntries(tracker, dateSpan('2028-06-19', '2028-06-12'))).toEqual([
    { kind: 'registration', date: '2028-06-12', problem: tracker.registrations[0] },
    { kind: 'revision', date: '2028-06-18', revision: mock, completion: undefined },
    { kind: 'revision', date: '2028-06-19', revision: carried, completion: finished },
  ])
})
it('includes a late completion on its actual date and the same status under its original date', () => {
  expect(rangeEntries(tracker, dateSpan('2028-06-26', '2028-06-26'))).toEqual([
    { kind: 'revision', date: '2028-06-26', revision: carried, completion: finished },
  ])
  expect(rangeEntries(tracker, dateSpan('2028-06-12', '2028-06-12'))[0]).toEqual({
    kind: 'revision', date: '2028-06-12', revision: carried, completion: finished,
  })
  expect(rangeEntries(tracker, dateSpan('2028-06-20', '2028-06-25'))).toEqual([])
})
