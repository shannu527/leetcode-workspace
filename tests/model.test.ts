import { describe, expect, it } from 'vitest'
import { combinedCatalog, parseCatalog, searchCatalog } from '../src/catalog'
import { decodeEvents } from '../src/repository'
import {
  type Completion, type Revision, type Tracker, addDays, aggregate, dateValid, eligible, emptyTracker,
  minutesUsed, nextInterval, timing, todayAt, validateDraft, validatePlan, weakest, weekStart,
} from '../src/model'

const date = '2028-06-12'
const revision: Revision = {
  id: 'fixture', number: 1, name: 'Two Sum', difficulty: 'Easy',
  date, slot: date, type: 'Regular', limit: 10,
}
const full: Completion = {
  id: revision.id, attempt: 'fixture', predicted: 7, checks: Array(8).fill(true),
  followups: Array(5).fill(true), actualDate: date, minutes: 7, notes: 'Recall trigger', peeked: false,
}
function tracker(revisions = [revision]): Tracker {
  return { ...emptyTracker, weeks: [{ title: 'Week 1', sheetId: 1, start: date, revisions }] }
}
const catalog = combinedCatalog([])

describe('date and revision model', () => {
  it('handles Pacific midnight, DST, weekly boundaries and invalid dates', () => {
    expect(todayAt(new Date('2028-03-13T06:59:59Z'))).toBe('2028-03-12')
    expect(todayAt(new Date('2028-03-13T07:00:00Z'))).toBe('2028-03-13')
    expect(weekStart('2028-01-01')).toBe('2027-12-27')
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29')
    expect(dateValid('2027-02-29')).toBe(false)
    expect(timing('2028-06-11', date)).toBe('Early')
    expect(timing(date, date)).toBe('On time')
    expect(timing('2028-06-13', date)).toBe('Late')
  })
  it('distinguishes zero scores from a pending revision and weights scores by sample size', () => {
    const zero = { ...full, checks: Array(8).fill(false), followups: Array(5).fill(false), predicted: 0 }
    expect(aggregate([]).recall).toBeNull()
    expect(aggregate([zero]).followup).toBe(0)
    const metrics = aggregate([zero, { ...full, actualDate: addDays(date, 1) }, { ...full, actualDate: addDays(date, 1) }])
    expect(metrics.recall).toBeCloseTo(16 / 3)
    expect(metrics.followup).toBeCloseTo(10 / 3)
    expect(metrics.gap).toBeCloseTo(-2 / 3)
    expect(weakest([zero])).toBe(0)
    expect(weakest([full])).toBeNull()
  })
  it('uses shortest intervals and resets the success streak', () => {
    expect(nextInterval(revision, full, 0)).toMatchObject({ days: 14, streak: 1 })
    expect(nextInterval(revision, full, 1)).toMatchObject({ days: 30, streak: 2 })
    expect(nextInterval(revision, full, 2)).toMatchObject({ days: 30, streak: 3 })
    expect(nextInterval(revision, { ...full, minutes: 11 }, 2)).toMatchObject({ days: 7, streak: 0 })
    expect(nextInterval(revision, { ...full, peeked: true }, 2)).toMatchObject({ days: 3, streak: 0 })
    expect(nextInterval(revision, { ...full, followups: [true, true, true, false, false] }, 2)).toMatchObject({ days: 3, streak: 0 })
    expect(nextInterval(revision, { ...full, checks: Array(8).fill(false), minutes: 15 }, 2)).toMatchObject({ days: 2, streak: 0 })
  })
  it('prioritizes due work and only pulls forward work that fits the remaining budget', () => {
    const future = { ...revision, id: 'next', date: addDays(date, 1), slot: addDays(date, 1) }
    const mock: Revision = { ...revision, id: 'mock', type: 'Mock', slot: addDays(date, 6), limit: 60 }
    const data = tracker([revision, future, mock])
    expect(eligible(data, date)).toEqual([revision])
    expect(eligible(data, mock.slot)).toEqual([mock])
    data.completions = { fixture: { ...full, minutes: 50 } }
    expect(eligible(data, date)).toEqual([future])
    data.completions.fixture.minutes = 51
    expect(eligible(data, date)).toEqual([])
    expect(minutesUsed(data, date)).toBe(51)
  })
  it('requires the four revision fields and restricts Sunday and re-solving after a peek', () => {
    expect(validateDraft({ ...full, predicted: null }, revision, tracker(), date)).toMatch(/predicted/)
    expect(validateDraft({ ...full, notes: '' }, revision, tracker(), date)).toMatch(/trigger/)
    expect(validateDraft({ ...full, actualDate: addDays(date, 6) }, revision, tracker(), addDays(date, 6))).toMatch(/Sunday/)
    const data = { ...tracker(), completions: { fixture: { ...full, peeked: true } } }
    expect(validateDraft(full, revision, data, date)).toMatch(/already viewed/)
  })
})

describe('week import, catalog and event storage', () => {
  it('preserves original dates and IDs on carry-forward and enforces the drill', () => {
    const data = tracker([revision, { ...revision, id: 'older', number: 20, name: 'Valid Parentheses' }])
    data.completions = { older: { ...full, id: 'older', checks: Array(8).fill(false) } }
    const day = addDays(date, 7)
    const input = { start: day, revisions: [{ date: day, number: 1 }, { date: addDays(day, 6), number: 20, mock: true }] }
    expect(() => validatePlan(input, data, catalog)).toThrow(/drill/)
    const planned = validatePlan({ ...input, drill: { date: day, checkpoint: 0 } }, data, catalog)
    expect(planned.revisions[0]).toMatchObject({ id: revision.id, date, slot: day })
    expect(planned.revisions[1].limit).toBe(60)
    expect(() => validatePlan(input, emptyTracker, catalog)).not.toThrow()
    expect(() => validatePlan({ ...input, revisions: [{ date: day, number: 1 }] }, emptyTracker, catalog)).toThrow(/mock/)
  })
  it('avoids inventing or ambiguously selecting problem IDs', () => {
    expect(searchCatalog(catalog, 'two sum')[0].number).toBe(1)
    expect(searchCatalog(catalog, 'unlikely unknown')).toEqual([])
    expect(() => parseCatalog([catalog[0], catalog[0]])).toThrow(/unique/)
  })
  it('uses actual date as completion marker and keeps the first confirmed append', () => {
    const row = [revision.id, 'first', 0, ...Array<boolean>(8).fill(false), 0,
      ...Array<boolean>(5).fill(false), 0, 7, date, '=RAW note', 0, 'On time', false, false]
    const parsed = decodeEvents([[revision.id], row, [...row.slice(0, 1), 'second', ...row.slice(2)]])
    expect(parsed[revision.id]).toMatchObject({ attempt: 'first', predicted: 0, notes: '=RAW note' })
    expect(aggregate(Object.values(parsed)).recall).toBe(0)
  })
})
