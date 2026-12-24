// Maidan domain logic — pure, dependency-free functions so they're easy to
// unit-test and reuse across screens.
//
// Everything revolves around WEEKEND DAYS (Saturdays & Sundays) identified by an
// ISO date string "YYYY-MM-DD". Matches are booked into one of three time slots
// per day; a day's availability STATUS is derived from the matches booked on it.

// ---- Time slots ---------------------------------------------------------
// Three bookable slots per weekend day. `id` is stored on matches; `label` and
// `time` are display-only. Order matters (used for sorting a day's matches).
export const SLOTS = [
  { id: 'morning', label: 'Morning', time: '6:30 AM – 10:00 AM' },
  { id: 'midday', label: 'Midday', time: '10:30 AM – 2:00 PM' },
  { id: 'afternoon', label: 'Afternoon', time: '2:00 PM – 5:30 PM' },
]

const SLOT_ORDER = Object.fromEntries(SLOTS.map((s, i) => [s.id, i]))

export function slotLabel(id) {
  return SLOTS.find(s => s.id === id)?.label || id || ''
}
export function slotTime(id) {
  return SLOTS.find(s => s.id === id)?.time || ''
}

// ---- Status model -------------------------------------------------------
// The four availability states from the PDF legend, with display metadata.
export const STATUS = {
  free: { id: 'free', label: 'FREE', color: '#16a34a' },
  partial: { id: 'partial', label: 'PARTIAL', color: '#d97706' },
  busy: { id: 'busy', label: 'BUSY', color: '#dc2626' },
  tentative: { id: 'tentative', label: 'TENTATIVE', color: '#2563eb' },
}

// Derive a weekend day's status from the matches booked on it (already filtered
// to the relevant team/scope). Rules (per the PDF legend):
//   • BUSY (red)       — 2+ confirmed fixtures (full day / back-to-back).
//   • PARTIAL (amber)  — exactly one confirmed fixture (another slot still open).
//   • TENTATIVE (blue) — no confirmed fixtures but one or more tentative holds.
//   • FREE (green)     — nothing booked or held.
export function dayStatus(matches) {
  const list = matches || []
  const confirmed = list.filter(m => m.status === 'confirmed').length
  const tentative = list.filter(m => m.status === 'tentative').length
  if (confirmed >= 2) return 'busy'
  if (confirmed === 1) return 'partial'
  if (tentative >= 1) return 'tentative'
  return 'free'
}

// Whether a specific time slot is taken (confirmed OR tentatively held) on a day,
// given that day's matches. Used by Share to honour a Morning/Afternoon request.
export function slotTaken(matches, slotId) {
  return (matches || []).some(m => m.slot === slotId)
}

// ---- Date / weekend helpers --------------------------------------------
const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const MONTH_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

// Build a local Date from an ISO "YYYY-MM-DD" (no timezone surprises).
export function parseISO(iso) {
  const [y, m, d] = String(iso).split('-').map(Number)
  return new Date(y, (m || 1) - 1, d || 1)
}

// Date -> "YYYY-MM-DD" (local).
export function toISO(date) {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function isWeekend(iso) {
  const day = parseISO(iso).getDay()
  return day === 0 || day === 6
}

// "2027-01-02" -> "Sat, Jan 2"
export function shortLabel(iso) {
  const dt = parseISO(iso)
  return `${DAY_NAMES[dt.getDay()].slice(0, 3)}, ${MONTH_SHORT[dt.getMonth()]} ${dt.getDate()}`
}

// "2027-01-02" -> "Saturday, 2 January 2027"
export function longLabel(iso) {
  const dt = parseISO(iso)
  return `${DAY_NAMES[dt.getDay()]}, ${dt.getDate()} ${MONTH_LONG[dt.getMonth()]} ${dt.getFullYear()}`
}

// Compact label used inside the WhatsApp share text, e.g. "Sat, 10 Jan".
export function shareLabel(iso) {
  const dt = parseISO(iso)
  return `${DAY_NAMES[dt.getDay()].slice(0, 3)}, ${dt.getDate()} ${MONTH_SHORT[dt.getMonth()]}`
}

// Today's date as ISO (injectable for deterministic tests).
export function todayISO(today = new Date()) {
  return toISO(new Date(today.getFullYear(), today.getMonth(), today.getDate()))
}

// All weekend days (Sat & Sun) from `fromISO` (inclusive) spanning `weeks`
// calendar weeks forward. Returned sorted ascending. `today` defaults the start.
export function weekendDaysAhead(weeks = 8, today = new Date()) {
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate())
  const end = new Date(start)
  end.setDate(end.getDate() + weeks * 7)
  const out = []
  const cur = new Date(start)
  while (cur <= end) {
    const day = cur.getDay()
    if (day === 0 || day === 6) out.push(toISO(cur))
    cur.setDate(cur.getDate() + 1)
  }
  return out
}

// Group a sorted list of weekend-day ISO strings into weekends, pairing each
// Saturday with the following Sunday. A lone Sat or Sun (range edge) becomes a
// single-day weekend. Returns [{ sat, sun, days: [...], label }].
export function groupWeekends(isoDays) {
  const days = [...(isoDays || [])].sort()
  const groups = []
  let i = 0
  while (i < days.length) {
    const d = days[i]
    const dow = parseISO(d).getDay()
    if (dow === 6) {
      // Saturday — attach the next day if it's the adjacent Sunday.
      const next = days[i + 1]
      let sun = null
      if (next) {
        const diff = (parseISO(next) - parseISO(d)) / 86400000
        if (parseISO(next).getDay() === 0 && diff === 1) sun = next
      }
      const dayList = sun ? [d, sun] : [d]
      groups.push(makeGroup(d, sun, dayList))
      i += sun ? 2 : 1
    } else {
      // Lone Sunday (start of range fell on a Sunday).
      groups.push(makeGroup(null, d, [d]))
      i += 1
    }
  }
  return groups.map((g, idx) => ({ ...g, index: idx + 1 }))
}

function makeGroup(sat, sun, days) {
  const anchor = sat || sun
  const dt = parseISO(anchor)
  // "Jan 2 – 3" style range label.
  let range
  if (sat && sun) {
    const a = parseISO(sat)
    const b = parseISO(sun)
    const sameMonth = a.getMonth() === b.getMonth()
    range = sameMonth
      ? `${MONTH_SHORT[a.getMonth()]} ${a.getDate()} – ${b.getDate()}`
      : `${MONTH_SHORT[a.getMonth()]} ${a.getDate()} – ${MONTH_SHORT[b.getMonth()]} ${b.getDate()}`
  } else {
    range = `${MONTH_SHORT[dt.getMonth()]} ${dt.getDate()}`
  }
  return { sat, sun, days, range }
}

// Human month-range heading, e.g. "Jan – Feb 2027" for the dashboard title.
export function monthSpanLabel(isoDays) {
  const days = [...(isoDays || [])].sort()
  if (!days.length) return ''
  const a = parseISO(days[0])
  const b = parseISO(days[days.length - 1])
  if (a.getMonth() === b.getMonth() && a.getFullYear() === b.getFullYear()) {
    return `${MONTH_SHORT[a.getMonth()]} ${a.getFullYear()}`
  }
  if (a.getFullYear() === b.getFullYear()) {
    return `${MONTH_SHORT[a.getMonth()]} – ${MONTH_SHORT[b.getMonth()]} ${b.getFullYear()}`
  }
  return `${MONTH_SHORT[a.getMonth()]} ${a.getFullYear()} – ${MONTH_SHORT[b.getMonth()]} ${b.getFullYear()}`
}

// ---- Match selection & sorting -----------------------------------------
// Matches on a given day, optionally narrowed to one team, sorted by slot.
export function matchesOn(matches, iso, teamId = null) {
  return (matches || [])
    .filter(m => m.date === iso && (!teamId || m.teamId === teamId))
    .sort((a, b) => (SLOT_ORDER[a.slot] ?? 9) - (SLOT_ORDER[b.slot] ?? 9))
}

// Count how many of the given weekend days have each status, for a team scope.
// Returns { free, partial, busy, tentative }.
export function statusTally(matches, isoDays, teamId = null) {
  const tally = { free: 0, partial: 0, busy: 0, tentative: 0 }
  for (const iso of isoDays) {
    tally[dayStatus(matchesOn(matches, iso, teamId))] += 1
  }
  return tally
}

// ---- Shared-player conflict detection ----------------------------------
// Two teams "share players" when the same player name appears on both rosters
// (case-insensitive). A CLASH is when two teams that share one or more players
// both have a non-cancelled fixture on the SAME calendar day — those shared
// players can't be in two places at once.
function normName(n) {
  return String(n || '').trim().toLowerCase()
}

// Players shared between two teams (by name). Returns the original-cased names
// from team A.
export function sharedPlayers(teamA, teamB) {
  const setB = new Set((teamB?.roster || []).map(normName))
  return (teamA?.roster || []).filter(p => setB.has(normName(p)))
}

// All shared-player clashes affecting `teamId`: other teams it shares players
// with that are also booked on a day this team is booked. Returns
// [{ otherTeamId, date, players: [...] }], newest-first by date.
export function sharedPlayerClashes(store, teamId) {
  const teams = store.teams || []
  const team = teams.find(t => t.id === teamId)
  if (!team) return []
  const myDates = new Set((store.matches || []).filter(m => m.teamId === teamId).map(m => m.date))
  const out = []
  for (const other of teams) {
    if (other.id === teamId) continue
    const shared = sharedPlayers(team, other)
    if (!shared.length) continue
    const otherDates = new Set((store.matches || []).filter(m => m.teamId === other.id).map(m => m.date))
    for (const date of myDates) {
      if (otherDates.has(date)) out.push({ otherTeamId: other.id, date, players: shared })
    }
  }
  return out.sort((a, b) => (a.date < b.date ? 1 : -1))
}

// Number of distinct teams that have a shared-player clash on any day — used
// for the hub's "shared player conflict alert" count on a team card.
export function clashCountForTeam(store, teamId) {
  const seen = new Set(sharedPlayerClashes(store, teamId).map(c => c.otherTeamId))
  return seen.size
}

// ---- Buffer alert (Add/Edit Match) -------------------------------------
// Warn when a proposed fixture sits within 2 hours of another fixture for the
// same team on the same day. Slots are ~3.5h windows; adjacent slots (morning↔
// midday, midday↔afternoon) leave < 2h turnaround, so flag them. Returns the
// conflicting match or null.
export function bufferConflict(matches, { teamId, date, slot, excludeId }) {
  const sameDay = (matches || []).filter(
    m => m.teamId === teamId && m.date === date && m.id !== excludeId
  )
  const idx = SLOT_ORDER[slot]
  if (idx == null) return null
  for (const m of sameDay) {
    const other = SLOT_ORDER[m.slot]
    if (other == null) continue
    if (Math.abs(other - idx) <= 1) return m // same or adjacent slot
  }
  return null
}

// ---- Share message generation ------------------------------------------
// Find the weekend days in the given range where `teamId` is available for the
// requested time preference, and build a ready-to-send WhatsApp message.
//
// preference: 'morning' | 'afternoon' | 'any'
//   • 'any'        — day must be fully FREE (no confirmed or tentative anything).
//   • 'morning'    — the morning slot must be open (nothing booked/held in it).
//   • 'afternoon'  — the afternoon slot must be open.
// Returns { dates: [iso...], message }.
export function buildShareMessage(store, { teamId, weeks = 8, preference = 'any', today = new Date() }) {
  const team = (store.teams || []).find(t => t.id === teamId)
  const matches = store.matches || []
  const isoDays = weekendDaysAhead(weeks, today).filter(iso => iso > todayISO(today))

  const prefSlot = preference === 'morning' ? 'morning' : preference === 'afternoon' ? 'afternoon' : null
  const dates = isoDays.filter(iso => {
    const dayMatches = matchesOn(matches, iso, teamId)
    if (prefSlot) return !slotTaken(dayMatches, prefSlot)
    return dayStatus(dayMatches) === 'free'
  })

  const prefText = preference === 'morning' ? 'Morning' : preference === 'afternoon' ? 'Afternoon' : 'Full Day'
  const teamName = team?.name || 'our team'
  const header = `Hi! Here are our available weekend slots for ${teamName}:`
  const lines = dates.map(iso => `• ${shareLabel(iso)} (${prefText})`)
  const footer = dates.length
    ? `\nLet us know which works so we can lock it in!`
    : `\nNo open weekend slots in this range right now — we'll share updated dates soon.`
  const message = [header, '', ...lines, footer].join('\n')
  return { dates, message }
}
