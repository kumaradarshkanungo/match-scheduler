import { describe, it, expect } from 'vitest'
import {
  dayStatus,
  groupWeekends,
  weekendDaysAhead,
  matchesOn,
  statusTally,
  bufferConflict,
  sharedPlayers,
  sharedPlayerClashes,
  clashCountForTeam,
  buildShareMessage,
  isWeekend,
} from '../src/lib/schedule.js'

const T = '2027-01-09' // a Saturday

describe('dayStatus', () => {
  it('is free with no matches', () => {
    expect(dayStatus([])).toBe('free')
  })
  it('is partial with one confirmed fixture', () => {
    expect(dayStatus([{ status: 'confirmed', slot: 'morning' }])).toBe('partial')
  })
  it('is busy with two or more confirmed fixtures', () => {
    expect(dayStatus([
      { status: 'confirmed', slot: 'morning' },
      { status: 'confirmed', slot: 'afternoon' },
    ])).toBe('busy')
  })
  it('is tentative when only holds exist', () => {
    expect(dayStatus([{ status: 'tentative', slot: 'morning' }])).toBe('tentative')
  })
  it('prefers confirmed status over tentative', () => {
    expect(dayStatus([
      { status: 'confirmed', slot: 'morning' },
      { status: 'tentative', slot: 'afternoon' },
    ])).toBe('partial')
  })
})

describe('weekend helpers', () => {
  it('identifies weekend days', () => {
    expect(isWeekend('2027-01-09')).toBe(true) // Sat
    expect(isWeekend('2027-01-10')).toBe(true) // Sun
    expect(isWeekend('2027-01-11')).toBe(false) // Mon
  })

  it('generates only weekend days ahead', () => {
    const days = weekendDaysAhead(4, new Date(2027, 0, 1)) // Jan 1 2027 (Fri)
    expect(days.every(isWeekend)).toBe(true)
    expect(days[0]).toBe('2027-01-02') // first Saturday
  })

  it('groups Saturdays with the following Sunday', () => {
    const groups = groupWeekends(['2027-01-02', '2027-01-03', '2027-01-09', '2027-01-10'])
    expect(groups).toHaveLength(2)
    expect(groups[0].days).toEqual(['2027-01-02', '2027-01-03'])
    expect(groups[0].range).toBe('Jan 2 – 3')
    expect(groups[0].index).toBe(1)
  })
})

describe('matchesOn / statusTally', () => {
  const matches = [
    { id: 'a', teamId: 't1', date: T, slot: 'morning', status: 'confirmed' },
    { id: 'b', teamId: 't2', date: T, slot: 'afternoon', status: 'confirmed' },
  ]
  it('filters by date and team', () => {
    expect(matchesOn(matches, T, 't1')).toHaveLength(1)
    expect(matchesOn(matches, T)).toHaveLength(2)
  })
  it('tallies statuses across a scope', () => {
    const tally = statusTally(matches, [T, '2027-01-10'], 't1')
    expect(tally.partial).toBe(1) // t1 has one confirmed on T
    expect(tally.free).toBe(1) // nothing on the 10th for t1
  })
})

describe('bufferConflict', () => {
  const matches = [{ id: 'a', teamId: 't1', date: T, slot: 'morning', status: 'confirmed', opponent: 'X' }]
  it('flags an adjacent slot same day', () => {
    expect(bufferConflict(matches, { teamId: 't1', date: T, slot: 'midday' })).toBeTruthy()
  })
  it('does not flag a distant slot', () => {
    expect(bufferConflict(matches, { teamId: 't1', date: T, slot: 'afternoon' })).toBeNull()
  })
  it('excludes the match being edited', () => {
    expect(bufferConflict(matches, { teamId: 't1', date: T, slot: 'morning', excludeId: 'a' })).toBeNull()
  })
})

describe('shared-player conflicts', () => {
  const store = {
    teams: [
      { id: 't1', name: 'A', roster: ['Sam', 'Ravi', 'Jo'] },
      { id: 't2', name: 'B', roster: ['Ravi', 'Jo', 'Max'] },
      { id: 't3', name: 'C', roster: ['Nina'] },
    ],
    matches: [
      { id: 'm1', teamId: 't1', date: T },
      { id: 'm2', teamId: 't2', date: T },
      { id: 'm3', teamId: 't3', date: '2027-01-16' },
    ],
  }
  it('finds shared players by name', () => {
    expect(sharedPlayers(store.teams[0], store.teams[1]).sort()).toEqual(['Jo', 'Ravi'])
  })
  it('detects a same-day clash between teams sharing players', () => {
    const clashes = sharedPlayerClashes(store, 't1')
    expect(clashes).toHaveLength(1)
    expect(clashes[0].otherTeamId).toBe('t2')
    expect(clashes[0].date).toBe(T)
  })
  it('counts distinct clashing teams', () => {
    expect(clashCountForTeam(store, 't1')).toBe(1)
    expect(clashCountForTeam(store, 't3')).toBe(0)
  })
})

describe('buildShareMessage', () => {
  const store = {
    teams: [{ id: 't1', name: 'Ultimate Warriors', roster: [] }],
    matches: [
      // Busy the first upcoming Saturday.
      { id: 'm1', teamId: 't1', date: '2027-01-02', slot: 'morning', status: 'confirmed' },
      { id: 'm2', teamId: 't1', date: '2027-01-02', slot: 'afternoon', status: 'confirmed' },
    ],
  }
  const today = new Date(2027, 0, 1) // Fri Jan 1 2027

  it('lists only conflict-free dates for Any Slot', () => {
    const { dates, message } = buildShareMessage(store, { teamId: 't1', weeks: 2, preference: 'any', today })
    expect(dates).not.toContain('2027-01-02') // busy
    expect(dates).toContain('2027-01-03') // free Sunday
    expect(message).toContain('Ultimate Warriors')
  })

  it('honours a morning-only preference', () => {
    const store2 = {
      teams: [{ id: 't1', name: 'UW', roster: [] }],
      matches: [{ id: 'm1', teamId: 't1', date: '2027-01-02', slot: 'afternoon', status: 'confirmed' }],
    }
    const { dates } = buildShareMessage(store2, { teamId: 't1', weeks: 2, preference: 'morning', today })
    // Morning is still open on the 2nd even though the afternoon is booked.
    expect(dates).toContain('2027-01-02')
  })
})
