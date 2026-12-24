import { formatTime12, resolveMatchFormat } from './schedule.js'

// Build the WhatsApp match-invite message from a match + its team + tournament.
// Tournament supplies fee / ground / location / dress code (set in the
// tournament editor); the match supplies date, time, opponent and format.
//
// Example output:
//   *PSG Whitefield Tournament League Match*
//   ===================
//   Date: *Saturday, 02nd January*
//   Time: *07:15 AM*
//   Format: *T30 White Ball*
//   Dress Code: *Color Jersey*
//   Match fee: *₹7800/-*
//   Opponent: *Icarus XI*
//   Venue: *PSG Whitefield*
//   Location: https://maps.app.goo.gl/...
//   ———————————
//   Please confirm your availability 🙌🏻
//   ———————————

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

function ordinal(n) {
  const s = ['th', 'st', 'nd', 'rd']
  const v = n % 100
  return `${String(n).padStart(2, '0')}${s[(v - 20) % 10] || s[v] || s[0]}`
}

// "2027-01-02" -> "Saturday, 02nd January"
export function longDateOrdinal(iso) {
  const [y, m, d] = String(iso || '').split('-').map(Number)
  if (!y || !m || !d) return ''
  const dt = new Date(y, m - 1, d)
  return `${WEEKDAYS[dt.getDay()]}, ${ordinal(d)} ${MONTHS[m - 1]}`
}

// Human format label, e.g. "T30 White Ball" — resolved (tournament decides
// overs + ball when the match is linked to one).
export function inviteFormatLabel(match, team, tournament) {
  return resolveMatchFormat(match, team, tournament).formatLabel
}

// Shared header: title + match details (used by both invite + squad messages).
function inviteHeaderLines(match, team, tournament) {
  const fmt = resolveMatchFormat(match, team, tournament)
  const ground = tournament?.groundName || match?.venue || team?.name || 'Ground'
  const lines = [`*${ground} Tournament League Match*`, '===================']
  if (match?.date) lines.push(`Date: *${longDateOrdinal(match.date)}*`)
  if (match?.startTime) lines.push(`Time: *${formatTime12(match.startTime)}*`)
  lines.push(`Format: *${fmt.formatLabel}*`)
  lines.push(`Dress Code: *${fmt.dressCode}*`) // derived: red → White Jersey, white → Color Jersey
  if (tournament?.matchFee) lines.push(`Match fee: *₹${tournament.matchFee}/-*`)
  lines.push(`Opponent: *${match?.opponent || 'TBD'}*`)
  lines.push(`Venue: *${match?.venue || ground}*`)
  if (tournament?.locationUrl) lines.push(`Location: ${tournament.locationUrl}`)
  return lines
}

export function buildInviteMessage(match, team, tournament) {
  return [
    ...inviteHeaderLines(match, team, tournament),
    '———————————',
    'Please confirm your availability 🙌🏻',
    '———————————',
  ].join('\n')
}

// Same header, but lists the selected Playing XI instead of the confirm line.
// `players` = [{ name, tentative }]; tentative players get a "(T)" suffix.
export function buildSquadMessage(match, team, tournament, players) {
  const list = (players || []).map((p, i) => `${i + 1}. ${p.name}${p.tentative ? ' (T)' : ''}`)
  const body = list.length ? list : ['_Squad to be confirmed_']
  return [
    ...inviteHeaderLines(match, team, tournament),
    '———————————',
    ...body,
    '———————————',
  ].join('\n')
}
