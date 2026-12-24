// CricHeroes integration — pure parser (no network, no deps) so it can run in a
// Supabase Edge Function AND be unit-tested in the repo against a saved fixture.
//
// There is no public CricHeroes API. Their team "matches" page (Next.js) embeds
// the fixture list as escaped JSON inside the server-rendered HTML. We fetch that
// page server-side (browsers can't, due to CORS) and extract the fixtures by
// parsing the embedded JSON fields. This is deliberately tolerant: it scans for
// per-match fields rather than assuming an exact object shape, so small changes
// to CricHeroes' payload are less likely to break it.
//
// NOTE: scraping is a gray area under CricHeroes' ToS and the page structure can
// change without notice — this is a best-effort personal-use integration, not a
// supported API.

// Build a CricHeroes team "matches" URL. `pagesize=100` makes the public page
// return BOTH upcoming fixtures AND past results (the default page only returns
// ~12 upcoming), so past matches sync too — no auth / server-action needed.
export function teamMatchesUrl(teamId, slug = 'team') {
  return `https://cricheroes.com/team-profile/${teamId}/${slug}/matches?pagesize=100`
}

// Build a CricHeroes team "members" URL (the squad roster).
export function teamMembersUrl(teamId, slug = 'team') {
  return `https://cricheroes.com/team-profile/${teamId}/${slug}/members`
}

// Build a CricHeroes player "teams" URL from a player id (and optional slug).
export function playerTeamsUrl(playerId, slug = 'player') {
  return `https://cricheroes.com/player-profile/${playerId}/${slug}/teams`
}

// Pull a numeric player id out of a CricHeroes player-profile URL or bare id.
// "https://cricheroes.com/player-profile/10800540/adarsh-kanungo" -> "10800540"
export function parsePlayerId(input) {
  const str = String(input || '').trim()
  if (/^\d+$/.test(str)) return str
  const m = str.match(/player-profile\/(\d+)/)
  return m ? m[1] : ''
}
export function parsePlayerSlug(input) {
  const m = String(input || '').match(/player-profile\/\d+\/([^/?#]+)/)
  return m ? m[1] : 'player'
}

// "ultimate-warriors" -> "Ultimate Warriors" (fallback team name before a sync
// learns the exact CricHeroes name).
export function humanizeSlug(slug) {
  return String(slug || '')
    .split('-')
    .filter(Boolean)
    .map(w => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ')
}

// Pull a numeric team id out of a CricHeroes team URL or a bare id string.
// "https://cricheroes.com/team-profile/3437637/ultimate-warriors/members" -> "3437637"
export function parseTeamId(input) {
  const str = String(input || '').trim()
  if (/^\d+$/.test(str)) return str
  const m = str.match(/team-profile\/(\d+)/)
  return m ? m[1] : ''
}

// Also recover the URL slug ("ultimate-warriors") if present, for building the
// canonical matches URL; falls back to "team".
export function parseTeamSlug(input) {
  const m = String(input || '').match(/team-profile\/\d+\/([^/]+)/)
  return m ? m[1] : 'team'
}

// --- Time mapping (CricHeroes stores UTC; this app is India-facing) ---------
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000

// UTC ISO timestamp -> IST calendar date "YYYY-MM-DD".
export function istDate(iso) {
  const t = Date.parse(iso)
  if (Number.isNaN(t)) return ''
  return new Date(t + IST_OFFSET_MS).toISOString().slice(0, 10)
}

// UTC ISO timestamp -> IST clock time "HH:MM" (24h).
export function istTime(iso) {
  const t = Date.parse(iso)
  if (Number.isNaN(t)) return ''
  const d = new Date(t + IST_OFFSET_MS)
  return `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`
}

// UTC ISO timestamp -> this app's slot id, bucketed by IST start hour.
// < 11:00 → morning, 11:00–14:59 → midday, ≥ 15:00 → afternoon.
export function istSlot(iso) {
  const t = Date.parse(iso)
  if (Number.isNaN(t)) return 'morning'
  const d = new Date(t + IST_OFFSET_MS)
  const h = d.getUTCHours() + d.getUTCMinutes() / 60
  if (h < 11) return 'morning'
  if (h < 15) return 'midday'
  return 'afternoon'
}

// Extract one string field ("key":"value") from a match chunk, handling escapes.
function strField(chunk, key) {
  const m = chunk.match(new RegExp(`"${key}":"((?:[^"\\\\]|\\\\.)*)"`))
  return m ? m[1].replace(/\\\//g, '/').trim() : ''
}
// Extract one numeric field ("key":123).
function numField(chunk, key) {
  const m = chunk.match(new RegExp(`"${key}":(-?\\d+)`))
  return m ? Number(m[1]) : null
}

// Parse a CricHeroes team "matches" page into raw fixtures for `teamId`.
// Returns [{ externalId, start, opponent, ground, city, tournament, status }].
export function parseTeamMatchesHtml(html, teamId) {
  // The embedded JSON is backslash-escaped inside the RSC payload; unescape the
  // quotes so the field regexes see normal JSON.
  const text = String(html || '').replace(/\\"/g, '"')
  const id = Number(teamId)
  const chunks = text.split('"match_id":').slice(1)
  const out = []
  const seen = new Set()
  for (const chunk of chunks) {
    const idMatch = chunk.match(/^(\d+)/)
    if (!idMatch) continue
    const externalId = idMatch[1]
    if (seen.has(externalId)) continue

    const teamAId = numField(chunk, 'team_a_id')
    const teamBId = numField(chunk, 'team_b_id')
    // Only keep matches that actually involve the requested team.
    if (teamAId !== id && teamBId !== id) continue

    const opponent = teamAId === id ? strField(chunk, 'team_b') : strField(chunk, 'team_a')
    out.push({
      externalId,
      start: strField(chunk, 'match_start_time'),
      opponent,
      ground: strField(chunk, 'ground_name'),
      city: strField(chunk, 'city_name'),
      tournament: strField(chunk, 'tournament_name'),
      status: strField(chunk, 'status'),
      overs: numField(chunk, 'overs') || 20,
      ballType: /tennis/i.test(strField(chunk, 'ball_type')) ? 'tennis' : 'leather',
    })
    seen.add(externalId)
  }
  return out
}

// Map parsed CricHeroes fixtures into this app's match shape (minus teamId /
// tournamentId, which the caller resolves against the user's own teams/
// tournaments). Venue combines ground + city; CricHeroes "upcoming" → confirmed.
export function cricheroesFixturesToMatches(html, teamId) {
  return parseTeamMatchesHtml(html, teamId).map(f => {
    const cityShort = f.city.replace(/\s*\(.*\)\s*/, '').trim() // "Bengaluru (Bangalore)" → "Bengaluru"
    const venue = [f.ground, cityShort].filter(Boolean).join(', ')
    return {
      externalId: f.externalId,
      source: 'cricheroes',
      date: istDate(f.start),
      startTime: istTime(f.start), // real IST clock time (fixes the timing)
      slot: istSlot(f.start), // coarse bucket for the dashboard grid
      overs: f.overs,
      ballType: f.ballType,
      opponent: f.opponent,
      venue,
      tournamentName: f.tournament,
      status: f.status === 'upcoming' ? 'confirmed' : 'confirmed',
    }
  })
}

// The majority ball type across a set of parsed fixtures (default 'leather').
export function majorityBallType(fixtures) {
  let tennis = 0, leather = 0
  for (const f of fixtures || []) (f.ballType === 'tennis' ? tennis++ : leather++)
  return tennis > leather ? 'tennis' : 'leather'
}

// The team's own display name as it appears in its matches payload (the side
// whose id is `teamId`). '' if no match reveals it.
export function teamNameFromMatchesHtml(html, teamId) {
  const text = String(html || '').replace(/\\"/g, '"')
  const id = Number(teamId)
  for (const chunk of text.split('"match_id":').slice(1)) {
    if (numField(chunk, 'team_a_id') === id) return strField(chunk, 'team_a')
    if (numField(chunk, 'team_b_id') === id) return strField(chunk, 'team_b')
  }
  return ''
}

// Team name + logo for `teamId`, read from its matches payload.
export function teamInfoFromMatchesHtml(html, teamId) {
  const text = String(html || '').replace(/\\"/g, '"')
  const id = Number(teamId)
  for (const chunk of text.split('"match_id":').slice(1)) {
    if (numField(chunk, 'team_a_id') === id) {
      return { name: strField(chunk, 'team_a'), logo: strField(chunk, 'team_a_logo') }
    }
    if (numField(chunk, 'team_b_id') === id) {
      return { name: strField(chunk, 'team_b'), logo: strField(chunk, 'team_b_logo') }
    }
  }
  return { name: '', logo: '' }
}

// Parse a CricHeroes team "members" page into the full squad. Returns
// [{ playerId, name, photo, skill, isCaptain, isAdmin, isPro, batterCategory,
//    bowlerCategory }] — rich detail for future player management / availability.
export function parseTeamMembersHtml(html) {
  const text = String(html || '').replace(/\\"/g, '"')
  const chunks = text.split('"player_id":').slice(1)
  const out = []
  const seen = new Set()
  for (const chunk of chunks) {
    const idMatch = chunk.match(/^(\d+)/)
    if (!idMatch) continue
    const playerId = idMatch[1]
    const name = strField(chunk, 'name')
    if (!name) continue
    if (seen.has(playerId)) continue
    out.push({
      playerId,
      name,
      photo: strField(chunk, 'profile_photo'),
      skill: strField(chunk, 'player_skill'),
      batterCategory: strField(chunk, 'batter_category'),
      bowlerCategory: strField(chunk, 'bowler_category'),
      isCaptain: numField(chunk, 'is_captain') === 1,
      isAdmin: numField(chunk, 'is_admin') === 1,
      isPro: numField(chunk, 'is_player_pro') === 1,
    })
    seen.add(playerId)
  }
  return out
}

// Parse a CricHeroes player "teams" page into the list of teams the player
// belongs to. Returns [{ teamId, name, logo, matchesPlayed }], de-duped.
export function parsePlayerTeamsHtml(html) {
  const text = String(html || '').replace(/\\"/g, '"')
  const chunks = text.split('"team_id":').slice(1)
  const out = []
  const seen = new Set()
  for (const chunk of chunks) {
    const idMatch = chunk.match(/^(\d+)/)
    if (!idMatch) continue
    const teamId = idMatch[1]
    // A real team object carries a team_name right after the id.
    const nameMatch = chunk.match(/^\d+,"team_name":"((?:[^"\\]|\\.)*)"/)
    if (!nameMatch) continue
    if (seen.has(teamId)) continue
    const logoMatch = chunk.match(/"logo":"((?:[^"\\]|\\.)*)"/)
    const playedMatch = chunk.match(/"matches_played":(\d+)/)
    out.push({
      teamId,
      name: nameMatch[1].trim(),
      logo: logoMatch ? logoMatch[1].replace(/\\\//g, '/') : '',
      matchesPlayed: playedMatch ? Number(playedMatch[1]) : 0,
    })
    seen.add(teamId)
  }
  return out
}

// --- Merge into the app store ----------------------------------------------
// Accent palette for auto-created tournaments (kept in step with storage.js).
const PALETTE = ['#16a34a', '#0ea5e9', '#f59e0b', '#8b5cf6', '#ec4899', '#14b8a6']

// Minimal id generator (self-contained so this module works in Deno too).
let _seq = 0
export function uid(prefix = 'id') {
  _seq += 1
  return `${prefix}-${Date.now().toString(36)}-${_seq}-${Math.floor(Math.random() * 1e6).toString(36)}`
}

// Pure: upsert CricHeroes fixtures into the user's store, attaching them to the
// chosen Maidan team (`maidanTeamId`). Returns { store, added, updated, skipped }.
//
// Rules:
//  • Synced matches are keyed by (source:'cricheroes', externalId). A re-sync
//    UPDATES the existing synced row in place (CricHeroes is the source of truth
//    for date/slot/opponent/venue/status) and keeps its stable id + any notes.
//  • Manual matches (no source) are NEVER touched.
//  • Tournaments are auto-created by name (case-insensitive) and the team is
//    enrolled in them, so they show up on the Teams hub too.
//  • Fixtures without a resolvable date are skipped.
//  • `makeId` lets callers inject an id generator (defaults to uid).
export function mergeCricheroesIntoStore(store, fixtures, maidanTeamId, makeId = uid) {
  const base = store && typeof store === 'object' ? store : {}
  const teams = Array.isArray(base.teams) ? base.teams : []
  if (!teams.some(t => t.id === maidanTeamId)) {
    return { store: base, added: 0, updated: 0, skipped: (fixtures || []).length }
  }

  let tournaments = Array.isArray(base.tournaments) ? base.tournaments.slice() : []
  const tourByName = new Map(tournaments.map(t => [String(t.name || '').trim().toLowerCase(), t.id]))

  // Resolve (or create) a tournament by name; ensure the team is enrolled.
  // On creation, seed overs from CricHeroes (ball defaults to white — CricHeroes
  // doesn't expose red/white, the user sets it in the tournament page).
  function resolveTournamentId(name, overs) {
    const nm = String(name || '').trim()
    if (!nm) return ''
    const key = nm.toLowerCase()
    let id = tourByName.get(key)
    if (!id) {
      id = makeId('tour')
      tournaments.push({
        id, name: nm, color: PALETTE[tournaments.length % PALETTE.length], teamIds: [maidanTeamId],
        overs: Number(overs) || 30, ball: 'white',
      })
      tourByName.set(key, id)
      return id
    }
    tournaments = tournaments.map(t => {
      if (t.id !== id) return t
      const ids = Array.isArray(t.teamIds) ? t.teamIds : []
      return ids.includes(maidanTeamId) ? t : { ...t, teamIds: [...ids, maidanTeamId] }
    })
    return id
  }

  const existing = Array.isArray(base.matches) ? base.matches : []
  const byExt = new Map(
    existing.filter(m => m.source === 'cricheroes' && m.externalId).map(m => [String(m.externalId), m])
  )

  let added = 0, updated = 0, skipped = 0
  // Start from everything that ISN'T a cricheroes-synced row (manual rows kept as-is).
  const nextMatches = existing.filter(m => !(m.source === 'cricheroes' && m.externalId))
  // Carry forward synced rows whose externalId is NOT in this fixture set (e.g.
  // a tournament page we didn't re-read) so a partial sync never deletes them.
  const incomingIds = new Set((fixtures || []).map(f => String(f.externalId)))
  for (const [ext, m] of byExt) if (!incomingIds.has(ext)) nextMatches.push(m)

  for (const fx of fixtures || []) {
    if (!fx.date) { skipped++; continue }
    const tournamentId = resolveTournamentId(fx.tournamentName, fx.overs)
    const prev = byExt.get(String(fx.externalId))
    const row = {
      id: prev?.id || makeId('m'),
      teamId: maidanTeamId,
      tournamentId,
      opponent: fx.opponent || '',
      date: fx.date,
      slot: fx.slot || 'morning',
      startTime: fx.startTime || '',
      overs: fx.overs || 20,
      ball: prev?.ball === 'red' ? 'red' : 'white',
      ballType: fx.ballType || 'leather',
      venue: fx.venue || '',
      status: fx.status || 'confirmed',
      notes: prev?.notes || '',
      // Preserve USER data across re-syncs (CricHeroes doesn't own these):
      lineup: Array.isArray(prev?.lineup) ? prev.lineup : [],
      imPlaying: prev?.imPlaying ?? false,
      source: 'cricheroes',
      externalId: String(fx.externalId),
    }
    nextMatches.push(row)
    if (prev) updated++; else added++
  }

  return { store: { ...base, tournaments, matches: nextMatches }, added, updated, skipped }
}


// Pure: enrich a Maidan team with details pulled from CricHeroes (real name,
// logo, full player list). `roster` (plain names) is kept in sync for the
// shared-player conflict detection; `players` holds the rich per-player data for
// future player management / availability. No-op if the team isn't present.
export function upsertTeamDetails(store, maidanTeamId, details = {}) {
  const base = store && typeof store === 'object' ? store : {}
  const teams = Array.isArray(base.teams) ? base.teams : []
  if (!teams.some(t => t.id === maidanTeamId)) return base
  const players = Array.isArray(details.players) ? details.players : null
  const teamsNext = teams.map(t => {
    if (t.id !== maidanTeamId) return t
    const next = { ...t, source: 'cricheroes' }
    if (details.name) next.name = details.name
    if (details.logo) next.logoUrl = details.logo
    if (details.cricheroesTeamId) next.cricheroesTeamId = String(details.cricheroesTeamId)
    // Set ball type from CricHeroes only if the user hasn't chosen one.
    if (details.ballType && !t.ballType) next.ballType = details.ballType
    if (players) {
      next.players = players
      next.roster = players.map(p => p.name).filter(Boolean)
      next.playerCount = players.length
    }
    return next
  })
  return { ...base, teams: teamsNext }
}
