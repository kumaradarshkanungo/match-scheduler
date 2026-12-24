import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import {
  parseTeamId,
  parseTeamSlug,
  parsePlayerId,
  parsePlayerSlug,
  parsePlayerTeamsHtml,
  parseTeamMembersHtml,
  teamInfoFromMatchesHtml,
  upsertTeamDetails,
  istDate,
  istSlot,
  parseTeamMatchesHtml,
  cricheroesFixturesToMatches,
  mergeCricheroesIntoStore,
} from '../supabase/functions/_shared/cricheroes.js'

const here = dirname(fileURLToPath(import.meta.url))
const HTML = readFileSync(join(here, 'fixtures', 'cricheroes-team-matches.html'), 'utf8')
const PLAYER_HTML = readFileSync(join(here, 'fixtures', 'cricheroes-player-teams.html'), 'utf8')
const MEMBERS_HTML = readFileSync(join(here, 'fixtures', 'cricheroes-team-members.html'), 'utf8')
const TEAM_ID = '3437637' // Ultimate Warriors

describe('CricHeroes URL helpers', () => {
  it('extracts team id from a profile URL', () => {
    expect(parseTeamId('https://cricheroes.com/team-profile/3437637/ultimate-warriors/members')).toBe('3437637')
    expect(parseTeamId('3437637')).toBe('3437637')
    expect(parseTeamId('garbage')).toBe('')
  })
  it('extracts the slug', () => {
    expect(parseTeamSlug('https://cricheroes.com/team-profile/3437637/ultimate-warriors/members')).toBe('ultimate-warriors')
  })
  it('extracts player id + slug from a player-profile URL', () => {
    expect(parsePlayerId('https://cricheroes.com/player-profile/10800540/adarsh-kanungo/teams')).toBe('10800540')
    expect(parsePlayerId('10800540')).toBe('10800540')
    expect(parsePlayerSlug('https://cricheroes.com/player-profile/10800540/adarsh-kanungo')).toBe('adarsh-kanungo')
  })
})

describe('parseTeamMembersHtml (real fixture)', () => {
  const players = parseTeamMembersHtml(MEMBERS_HTML)
  it('parses the squad with rich per-player detail', () => {
    expect(players.length).toBeGreaterThanOrEqual(10)
    const captain = players.find(p => p.name === 'Adarsh Kanungo')
    expect(captain).toBeTruthy()
    expect(captain.playerId).toBe('10800540')
    expect(captain.isCaptain).toBe(true)
    expect(captain.skill).toContain('BAT')
    expect(players.every(p => /^\d+$/.test(p.playerId) && p.name)).toBe(true)
  })
  it('de-dupes players by id', () => {
    const ids = players.map(p => p.playerId)
    expect(new Set(ids).size).toBe(ids.length)
  })
})

describe('teamInfoFromMatchesHtml + upsertTeamDetails', () => {
  it('reads the linked team name + logo from its matches', () => {
    const info = teamInfoFromMatchesHtml(HTML, TEAM_ID)
    expect(info.name).toBe('Ultimate Warriors')
    expect(info.logo).toMatch(/^https?:\/\//)
  })
  it('enriches a Maidan team with name, players and roster', () => {
    const players = parseTeamMembersHtml(MEMBERS_HTML)
    const store = { teams: [{ id: 'm1', name: 'Ultimate-warriors', roster: [] }], tournaments: [], matches: [] }
    const next = upsertTeamDetails(store, 'm1', { name: 'Ultimate Warriors', logo: 'x', players, cricheroesTeamId: TEAM_ID })
    const t = next.teams[0]
    expect(t.name).toBe('Ultimate Warriors')
    expect(t.players.length).toBe(players.length)
    expect(t.roster).toContain('Adarsh Kanungo') // roster names kept in sync for conflict detection
    expect(t.playerCount).toBe(players.length)
    expect(t.cricheroesTeamId).toBe(TEAM_ID)
  })
})

describe('parsePlayerTeamsHtml (real fixture)', () => {
  const teams = parsePlayerTeamsHtml(PLAYER_HTML)
  it('lists the player\'s teams with id + name', () => {
    expect(teams.length).toBeGreaterThanOrEqual(8)
    const names = teams.map(t => t.name)
    expect(names).toContain('Absolut Practice 1')
    expect(names).toContain('All-stars XI')
    expect(teams.every(t => /^\d+$/.test(t.teamId) && t.name)).toBe(true)
  })
  it('de-dupes by team id', () => {
    const ids = teams.map(t => t.teamId)
    expect(new Set(ids).size).toBe(ids.length)
  })
})

describe('IST time mapping', () => {
  it('converts a UTC start to an IST date', () => {
    expect(istDate('2027-01-02T01:30:24.000Z')).toBe('2027-01-02') // 07:00 IST
  })
  it('buckets start times into slots', () => {
    expect(istSlot('2027-01-02T01:30:24.000Z')).toBe('morning') // 07:00 IST
    expect(istSlot('2027-01-24T07:00:41.000Z')).toBe('midday') // 12:30 IST
    expect(istSlot('2027-01-30T13:45:36.000Z')).toBe('afternoon') // 19:15 IST
  })
})

describe('parseTeamMatchesHtml (real fixture)', () => {
  const fixtures = parseTeamMatchesHtml(HTML, TEAM_ID)

  it('finds all 12 fixtures', () => {
    expect(fixtures).toHaveLength(12)
  })

  it('never lists the user\'s own team as the opponent', () => {
    expect(fixtures.every(f => f.opponent && f.opponent !== 'Ultimate Warriors')).toBe(true)
  })

  it('parses the first fixture correctly', () => {
    const first = fixtures.find(f => f.externalId === '28814311')
    expect(first).toMatchObject({
      opponent: 'Icarus XI',
      ground: 'PSG Whitefield',
      tournament: 'PSG Whitefield T30 season-3',
      status: 'upcoming',
      start: '2027-01-02T01:30:24.000Z',
    })
  })

  it('every fixture has an id, date-able start, opponent and tournament', () => {
    for (const f of fixtures) {
      expect(f.externalId).toMatch(/^\d+$/)
      expect(Number.isNaN(Date.parse(f.start))).toBe(false)
      expect(f.opponent.length).toBeGreaterThan(0)
    }
  })
})

describe('cricheroesFixturesToMatches', () => {
  const matches = cricheroesFixturesToMatches(HTML, TEAM_ID)

  it('maps into the app match shape with source + externalId', () => {
    const first = matches.find(m => m.externalId === '28814311')
    expect(first).toMatchObject({
      source: 'cricheroes',
      date: '2027-01-02',
      startTime: '07:00', // UTC 01:30 → IST 07:00 (real scheduled time)
      slot: 'morning',
      overs: 30,
      ballType: 'leather',
      opponent: 'Icarus XI',
      venue: 'PSG Whitefield, Bengaluru',
      tournamentName: 'PSG Whitefield T30 season-3',
      status: 'confirmed',
    })
  })

  it('produces 12 unique externalIds', () => {
    const ids = new Set(matches.map(m => m.externalId))
    expect(ids.size).toBe(12)
  })
})

describe('mergeCricheroesIntoStore', () => {
  const fixtures = cricheroesFixturesToMatches(HTML, TEAM_ID)
  const baseStore = () => ({
    teams: [{ id: 'team-uw', name: 'Ultimate Warriors', roster: [] }],
    tournaments: [],
    matches: [
      // A manual fixture that must survive every sync untouched.
      { id: 'manual-1', teamId: 'team-uw', tournamentId: '', opponent: 'Friendly XI', date: '2027-01-09', slot: 'morning', status: 'confirmed', notes: 'keep me' },
    ],
    settings: {},
  })
  let seq = 0
  const makeId = p => `${p}-test-${++seq}`

  it('adds all fixtures and auto-creates tournaments, keeping manual matches', () => {
    seq = 0
    const { store, added, updated } = mergeCricheroesIntoStore(baseStore(), fixtures, 'team-uw', makeId)
    expect(added).toBe(12)
    expect(updated).toBe(0)
    // 1 manual + 12 synced
    expect(store.matches).toHaveLength(13)
    expect(store.matches.find(m => m.id === 'manual-1')).toMatchObject({ opponent: 'Friendly XI', notes: 'keep me' })
    // Tournaments auto-created and the team enrolled
    expect(store.tournaments.length).toBeGreaterThan(0)
    const psg = store.tournaments.find(t => t.name === 'PSG Whitefield T30 season-3')
    expect(psg).toBeTruthy()
    expect(psg.teamIds).toContain('team-uw')
  })

  it('is idempotent — re-syncing updates in place, no duplicates', () => {
    seq = 0
    const first = mergeCricheroesIntoStore(baseStore(), fixtures, 'team-uw', makeId)
    const second = mergeCricheroesIntoStore(first.store, fixtures, 'team-uw', makeId)
    expect(second.added).toBe(0)
    expect(second.updated).toBe(12)
    expect(second.store.matches).toHaveLength(13) // unchanged count
    // tournament count stable (not re-created)
    expect(second.store.tournaments.length).toBe(first.store.tournaments.length)
  })

  it('skips everything when the target team does not exist', () => {
    const res = mergeCricheroesIntoStore(baseStore(), fixtures, 'no-such-team', makeId)
    expect(res.added).toBe(0)
    expect(res.skipped).toBe(12)
  })
})

