// Local persistence + store shape for Maidan.
//
// The store is one JSON document:
//   {
//     teams:       [{ id, name, club, color, playerCount, roster: [names] }],
//     tournaments: [{ id, name, color, teamIds: [teamId] }],
//     matches:     [{ id, teamId, tournamentId, opponent, date, slot,
//                     venue, status, notes }],
//     settings:    { shareWeeks, sharePreference }
//   }
//
// It's saved to localStorage (offline cache) and, when signed in, to Supabase.

const STORAGE_KEY = 'maidan-v1'

// Small id helper that does NOT use Math.random at module load — unique enough.
let _seq = 0
export function uid(prefix = 'id') {
  _seq += 1
  return `${prefix}-${Date.now().toString(36)}-${_seq}`
}

// A palette for team/tournament accent chips (kept brand-neutral & accessible).
export const TEAM_COLORS = ['#16a34a', '#0ea5e9', '#f59e0b', '#8b5cf6', '#ec4899', '#14b8a6']

// Parse a CricHeroes team URL (or bare id) into { teamId, slug }, or null.
// Mirrors the Edge Function's parser so teams can be linked client-side.
export function parseCricheroesTeamUrl(input) {
  const str = String(input || '').trim()
  const m = str.match(/team-profile\/(\d+)\/([^/?#]+)/)
  if (m) return { teamId: m[1], slug: m[2] }
  if (/^\d+$/.test(str)) return { teamId: str, slug: 'team' }
  return null
}

// "ultimate-warriors" -> "Ultimate Warriors"
export function humanizeSlug(slug) {
  return String(slug || '').split('-').filter(Boolean)
    .map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ')
}

// ---- Seed data (demo content mirroring the concept PDF) -----------------
// Seeds three teams, five tournaments and a handful of January 2027 fixtures so
// a brand-new install shows a realistic, populated schedule to explore.
function seedStore() {
  const UW = uid('team')
  const CX = uid('team')
  const MB = uid('team')

  const CUP = uid('tour')
  const ITPL = uid('tour')
  const SMASH = uid('tour')
  const WT20 = uid('tour')
  const SUNL = uid('tour')

  // Core players. Four names are shared between MyHome Blasters and Corporate XI
  // so the hub surfaces a genuine shared-player conflict alert.
  const shared = ['Arjun Rao', 'Vikram Singh', 'Rohit Nair', 'Sameer Khan']

  return {
    teams: [
      {
        id: UW,
        name: 'Ultimate Warriors',
        club: 'Corporate Cricket Club',
        color: TEAM_COLORS[0],
        playerCount: 18,
        roster: ['Kabir Sharma', 'Dev Patel', 'Aniket Joshi', 'Yash Gupta', 'Imran Ali'],
      },
      {
        id: CX,
        name: 'Corporate XI',
        club: 'Corporate Cricket Club',
        color: TEAM_COLORS[1],
        playerCount: 16,
        roster: [...shared, 'Nikhil Menon', 'Tarun Das'],
      },
      {
        id: MB,
        name: 'MyHome Blasters',
        club: 'Corporate Cricket Club',
        color: TEAM_COLORS[2],
        playerCount: 15,
        roster: [...shared, 'Harsh Vora', 'Manoj Pillai'],
      },
    ],
    tournaments: [
      { id: CUP, name: 'Corporate Cup S4', color: TEAM_COLORS[0], teamIds: [UW, CX, MB] },
      { id: ITPL, name: 'IT Premier League', color: TEAM_COLORS[1], teamIds: [MB] },
      { id: SMASH, name: 'Weekend Smash', color: TEAM_COLORS[2], teamIds: [UW, CX] },
      { id: WT20, name: 'Winter T20 Trophy', color: TEAM_COLORS[3], teamIds: [CX] },
      { id: SUNL, name: 'Sunday League', color: TEAM_COLORS[4], teamIds: [] },
    ],
    matches: [
      // Sun Jan 3 — Corporate XI double-header → BUSY.
      {
        id: uid('m'), teamId: CX, tournamentId: CUP, opponent: 'Tech Titans',
        date: '2027-01-03', slot: 'morning', venue: 'Turf Arena Ground 1',
        status: 'confirmed', notes: '',
      },
      {
        id: uid('m'), teamId: CX, tournamentId: CUP, opponent: 'Apex CC',
        date: '2027-01-03', slot: 'afternoon', venue: 'Ground 3',
        status: 'confirmed', notes: '',
      },
      // Sat Jan 9 — Ultimate Warriors morning fixture → PARTIAL.
      {
        id: uid('m'), teamId: UW, tournamentId: CUP, opponent: 'Phoenix XI',
        date: '2027-01-09', slot: 'morning', venue: 'Phoenix Ground',
        status: 'confirmed', notes: '',
      },
      // Sun Jan 10 — clashing shared-player day (MyHome Blasters & Corporate XI).
      {
        id: uid('m'), teamId: MB, tournamentId: ITPL, opponent: 'Data Dynamos',
        date: '2027-01-10', slot: 'afternoon', venue: 'Green Oval Ground',
        status: 'confirmed', notes: '',
      },
      {
        id: uid('m'), teamId: CX, tournamentId: SMASH, opponent: 'National XI',
        date: '2027-01-10', slot: 'morning', venue: 'National Grounds',
        status: 'confirmed', notes: '',
      },
      // Sat Jan 16 — Ultimate Warriors tentative hold → TENTATIVE.
      {
        id: uid('m'), teamId: UW, tournamentId: CUP, opponent: 'TBD (hold)',
        date: '2027-01-16', slot: 'morning', venue: '',
        status: 'tentative', notes: 'Hold requested for Corporate Cup S4 — awaiting fixture confirmation.',
      },
    ],
    settings: { shareWeeks: 8, sharePreference: 'any' },
  }
}

export function defaultStore() {
  return seedStore()
}

// A blank store — used for a fresh signed-in account. Each user starts empty and
// adds their own teams/tournaments/fixtures (full control on the Teams tab).
// Distinct from defaultStore(), which seeds demo content for local-only
// (no-Supabase) exploration.
export function emptyStore() {
  return { teams: [], tournaments: [], matches: [], settings: { shareWeeks: 8, sharePreference: 'any' } }
}

// Normalize any loaded store so older/partial documents get the expected fields.
// An empty/cleared document stays empty (we no longer inject demo data here —
// the seed only appears via loadStore() in local-only mode).
export function normalizeStore(store) {
  if (!store || typeof store !== 'object') return emptyStore()
  const teams = Array.isArray(store.teams) ? store.teams : []
  const tournaments = Array.isArray(store.tournaments) ? store.tournaments : []
  const matches = Array.isArray(store.matches) ? store.matches : []
  return {
    teams: teams.map(t => ({
      id: t.id || uid('team'),
      name: t.name || '',
      club: t.club || '',
      color: t.color || TEAM_COLORS[0],
      playerCount: Number.isFinite(t.playerCount) ? t.playerCount : (t.roster?.length || 0),
      roster: Array.isArray(t.roster) ? t.roster : [],
      // Rich detail from CricHeroes (optional): full player objects, team logo,
      // the linked CricHeroes team id, and a source tag. `players` powers future
      // player management / availability; `roster` (names) stays for conflicts.
      players: Array.isArray(t.players) ? t.players : [],
      logoUrl: t.logoUrl || '',
      cricheroesTeamId: t.cricheroesTeamId || '',
      source: t.source || '',
      // Ball type the team plays (leather/tennis) — default for manual matches.
      ballType: t.ballType === 'tennis' ? 'tennis' : 'leather',
    })),
    tournaments: tournaments.map(t => ({
      id: t.id || uid('tour'),
      name: t.name || '',
      color: t.color || TEAM_COLORS[1],
      teamIds: Array.isArray(t.teamIds) ? t.teamIds : [],
      // Format is decided at the tournament level: overs (T20/T30) + ball
      // (red/white). Dress code is derived from the ball, not stored.
      overs: Number.isFinite(t.overs) ? t.overs : 30,
      ball: t.ball === 'red' ? 'red' : 'white',
      // Completed tournaments aren't shown as "active" on team cards.
      completed: t.completed === true,
      // Used to draft match invite messages (per tournament).
      matchFee: t.matchFee || '',
      groundName: t.groundName || '',
      locationUrl: t.locationUrl || '',
    })),
    matches: matches.map(m => ({
      id: m.id || uid('m'),
      teamId: m.teamId || '',
      tournamentId: m.tournamentId || '',
      opponent: m.opponent || '',
      date: m.date || '',
      slot: m.slot || 'morning',
      // Real scheduled time + format. Overs/ball are used only when the match
      // is NOT linked to a tournament (otherwise the tournament decides).
      startTime: m.startTime || '',
      overs: Number.isFinite(m.overs) ? m.overs : 20,
      ball: m.ball === 'red' ? 'red' : 'white',
      ballType: m.ballType === 'tennis' ? 'tennis' : 'leather',
      venue: m.venue || '',
      status: m.status === 'tentative' ? 'tentative' : 'confirmed',
      notes: m.notes || '',
      // Who's playing: [{ id, tentative }] (legacy string ids are migrated).
      // `imPlaying` = whether the app owner plays (personal calendar).
      lineup: Array.isArray(m.lineup)
        ? m.lineup
            .map(x => (typeof x === 'string' ? { id: x, tentative: false } : { id: x?.id, tentative: !!x?.tentative }))
            .filter(x => x.id)
        : [],
      imPlaying: m.imPlaying === true,
      // Provenance: matches pulled from CricHeroes carry source + externalId so
      // re-syncs update (not duplicate) them and manual matches stay untouched.
      source: m.source || '',
      externalId: m.externalId || '',
    })),
    settings: { shareWeeks: 8, sharePreference: 'any', ...(store.settings || {}) },
  }
}

export function loadStore() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return defaultStore()
    return normalizeStore(JSON.parse(raw))
  } catch {
    return defaultStore()
  }
}

export function saveStore(store) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(store))
  } catch {
    // Quota / private mode — ignore; app still works in-memory this session.
  }
}

// Deep copy for edit snapshots / backups.
export function snapshotStore(store) {
  return typeof structuredClone === 'function'
    ? structuredClone(store)
    : JSON.parse(JSON.stringify(store))
}

export { STORAGE_KEY }
