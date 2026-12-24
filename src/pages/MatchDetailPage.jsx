import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams, useLocation } from 'react-router-dom'
import { AppHeader } from '../components/AppHeader.jsx'
import { PlayerAvatar } from '../components/TeamAvatar.jsx'
import { useStoreCtx } from '../context/StoreContext.jsx'
import {
  BALL_COLORS, OVERS_OPTIONS, bufferConflict, isWeekend, longLabel,
  slotFromTime, formatTime12, addHoursToTime, resolveMatchFormat,
} from '../lib/schedule.js'
import { buildInviteMessage } from '../lib/invite.js'

const EMPTY = {
  teamId: '', tournamentId: '', date: '', startTime: '',
  overs: 20, ball: 'white', venue: '', opponent: '',
  status: 'confirmed', notes: '', lineup: [], imPlaying: false,
}

// Full-screen match editor (replaces the old modal). All the fixture fields
// PLUS: pick who's playing from the squad, and flag whether YOU are playing
// (feeds a personal calendar). Opened for an existing match (/match/:id) or a
// new one (/match/new, with { teamId, date } passed via router state).
export function MatchDetailPage() {
  const { matchId } = useParams()
  const navigate = useNavigate()
  const location = useLocation()
  const { auth, store: s } = useStoreCtx()
  const { teams, tournaments, matches, teamsById, addMatch, updateMatch, deleteMatch } = s

  const isNew = matchId === 'new'
  const existing = isNew ? null : matches.find(m => m.id === matchId)
  const [form, setForm] = useState(EMPTY)
  const [lineupSearch, setLineupSearch] = useState('')
  const [flash, setFlash] = useState('')

  // Seed the form once (from the existing match, or router-state defaults).
  useEffect(() => {
    if (isNew) {
      const init = location.state || {}
      const team = teamsById[init.teamId] || teams[0]
      setForm({ ...EMPTY, teamId: team?.id || '', ...init })
    } else if (existing) {
      setForm({ ...EMPTY, ...existing })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [matchId])

  const set = patch => setForm(f => ({ ...f, ...patch }))

  const team = teamsById[form.teamId]
  const squad = team?.players || []
  const tournament = tournaments.find(t => t.id === form.tournamentId) || null
  const tourOptions = useMemo(
    () => (form.teamId ? tournaments.filter(t => (t.teamIds || []).includes(form.teamId)) : tournaments),
    [tournaments, form.teamId]
  )

  // Resolved format: tennis team → T20 tennis; else tournament decides overs+
  // ball when linked; else the match's own overs+ball. Dress code is derived.
  const fmt = resolveMatchFormat(form, team, tournament)
  const isTennis = team?.ballType === 'tennis'
  const inheritsFromTournament = !isTennis && !!tournament
  const canEditFormat = !isTennis && !tournament
  const endTime = form.startTime ? addHoursToTime(form.startTime, fmt.durationHours) : ''

  const conflict = useMemo(() => {
    if (!form.teamId || !form.date) return null
    return bufferConflict(matches, {
      teamId: form.teamId, date: form.date,
      slot: form.startTime ? slotFromTime(form.startTime) : 'morning',
      excludeId: existing?.id,
    })
  }, [matches, form.teamId, form.date, form.startTime, existing])

  const dateIsWeekend = form.date ? isWeekend(form.date) : true
  const canSave = form.teamId && form.date && dateIsWeekend

  function togglePlayer(id) {
    setForm(f => ({
      ...f,
      lineup: f.lineup.includes(id) ? f.lineup.filter(x => x !== id) : [...f.lineup, id],
    }))
  }

  // Players matching the Playing-XI search box.
  const filteredSquad = useMemo(() => {
    const q = lineupSearch.trim().toLowerCase()
    return q ? squad.filter(p => (p.name || '').toLowerCase().includes(q)) : squad
  }, [squad, lineupSearch])

  // Draft the WhatsApp invite from the current form + its tournament.
  const inviteMessage = () => buildInviteMessage(form, team, tournament)

  function invite() {
    window.open(`https://wa.me/?text=${encodeURIComponent(inviteMessage())}`, '_blank', 'noopener')
  }
  async function copyInvite() {
    try {
      await navigator.clipboard.writeText(inviteMessage())
      setFlash('Invite copied to clipboard')
    } catch {
      setFlash('Copy failed — long-press the WhatsApp draft to copy')
    }
    setTimeout(() => setFlash(''), 2500)
  }
  const canInvite = form.teamId && form.date

  function save() {
    const payload = {
      teamId: form.teamId,
      tournamentId: form.tournamentId,
      date: form.date,
      startTime: form.startTime,
      slot: form.startTime ? slotFromTime(form.startTime) : (form.slot || 'morning'),
      overs: form.overs,
      ball: form.ball,
      venue: form.venue.trim(),
      opponent: form.opponent.trim(),
      status: form.status,
      notes: form.notes.trim(),
      lineup: form.lineup,
      imPlaying: form.imPlaying,
    }
    if (isNew) addMatch(payload)
    else updateMatch(existing.id, payload)
    navigate(-1)
  }

  function remove() {
    if (existing && window.confirm('Delete this match?')) { deleteMatch(existing.id); navigate(-1) }
  }

  if (!isNew && !existing) {
    return (
      <div className="page">
        <AppHeader auth={auth} title="Match" onBack={() => navigate(-1)} />
        <div className="page-body"><p className="empty-note">Match not found.</p></div>
      </div>
    )
  }

  return (
    <div className="page">
      <AppHeader auth={auth} title={isNew ? 'Add Match' : 'Match Details'} onBack={() => navigate(-1)} />

      <div className="page-body">
        <div className="form">
          <label className="field">
            <span className="field-label">Team</span>
            <select className="select" value={form.teamId}
              onChange={e => set({ teamId: e.target.value, tournamentId: '', lineup: [] })}>
              <option value="">Select a team…</option>
              {teams.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </label>

          <label className="field">
            <span className="field-label">Tournament</span>
            <select className="select" value={form.tournamentId} onChange={e => set({ tournamentId: e.target.value })}>
              <option value="">No tournament / friendly</option>
              {tourOptions.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </label>

          <label className="field">
            <span className="field-label">Date (weekend)</span>
            <input className="input" type="date" value={form.date} onChange={e => set({ date: e.target.value })} />
            {form.date && !dateIsWeekend && <span className="field-warn">Pick a Saturday or Sunday.</span>}
            {form.date && dateIsWeekend && <span className="field-hint">{longLabel(form.date)}</span>}
          </label>

          {/* Format — overs + ball are decided by the tournament when linked
              (tennis teams are always T20 tennis); editable only for a
              non-tournament leather match. Dress code is derived from the ball. */}
          {canEditFormat ? (
            <>
              <div className="field">
                <span className="field-label">Overs</span>
                <div className="toggle-row">
                  {OVERS_OPTIONS.map(o => (
                    <button key={o} type="button" className={`toggle-btn ${form.overs === o ? 'active' : ''}`}
                      onClick={() => set({ overs: o })}>{o} overs</button>
                  ))}
                </div>
              </div>
              <div className="field">
                <span className="field-label">Ball</span>
                <div className="toggle-row">
                  {BALL_COLORS.map(b => (
                    <button key={b.id} type="button" className={`toggle-btn ${form.ball === b.id ? 'active' : ''}`}
                      onClick={() => set({ ball: b.id })}>{b.label}</button>
                  ))}
                </div>
                <span className="field-hint">{fmt.formatLabel} · {fmt.durationHours}-hour match · Dress: {fmt.dressCode}</span>
              </div>
            </>
          ) : (
            <div className="field">
              <span className="field-label">Format</span>
              <div className="inherit-box">
                {fmt.formatLabel} · {fmt.durationHours}h · Dress: {fmt.dressCode}
              </div>
              <span className="field-hint">
                {isTennis
                  ? 'Tennis-ball team → always T20 tennis (3h).'
                  : `Set by the tournament “${tournament?.name}”. Change overs/ball on its page.`}
              </span>
            </div>
          )}

          <label className="field">
            <span className="field-label">Start time</span>
            <input className="input" type="time" value={form.startTime} onChange={e => set({ startTime: e.target.value })} />
            {form.startTime && (
              <span className="field-hint">{formatTime12(form.startTime)} – {formatTime12(endTime)} ({fmt.durationHours}h)</span>
            )}
          </label>

          {conflict && (
            <div className="buffer-alert" role="alert">
              <strong>Buffer alert:</strong> within ~2 hrs of another fixture for this team on this day
              ({conflict.opponent || 'TBD'}). Allow travel/turnaround time.
            </div>
          )}

          <label className="field">
            <span className="field-label">Ground / Venue</span>
            <input className="input" type="text" placeholder="e.g. Greenfield Cricket Arena"
              value={form.venue} onChange={e => set({ venue: e.target.value })} />
          </label>

          <label className="field">
            <span className="field-label">Opponent</span>
            <input className="input" type="text" placeholder="e.g. Tech Strikers"
              value={form.opponent} onChange={e => set({ opponent: e.target.value })} />
          </label>

          <div className="field">
            <span className="field-label">Match status</span>
            <div className="toggle-row">
              <button type="button" className={`toggle-btn ${form.status === 'confirmed' ? 'active confirmed' : ''}`}
                onClick={() => set({ status: 'confirmed' })}>Confirmed</button>
              <button type="button" className={`toggle-btn ${form.status === 'tentative' ? 'active tentative' : ''}`}
                onClick={() => set({ status: 'tentative' })}>Tentative</button>
            </div>
          </div>

          {/* Am I playing → personal calendar */}
          <button type="button" className={`me-toggle ${form.imPlaying ? 'on' : ''}`} onClick={() => set({ imPlaying: !form.imPlaying })}>
            <span className="me-check" aria-hidden>{form.imPlaying ? '✓' : ''}</span>
            <span className="me-text">
              <strong>I'm playing this match</strong>
              <small>Adds it to your personal calendar (the “My matches” filter).</small>
            </span>
          </button>

          {/* Lineup */}
          <div className="field">
            <span className="field-label">
              Playing XI {form.lineup.length ? `(${form.lineup.length} selected)` : ''}
            </span>
            {squad.length ? (
              <>
                <input
                  className="input"
                  type="search"
                  placeholder="Search players…"
                  value={lineupSearch}
                  onChange={e => setLineupSearch(e.target.value)}
                  style={{ marginBottom: 8 }}
                />
                <div className="check-list lineup-list">
                  {filteredSquad.map(p => (
                    <label key={p.playerId} className="check-item lineup-item">
                      <input type="checkbox" checked={form.lineup.includes(p.playerId)} onChange={() => togglePlayer(p.playerId)} />
                      <PlayerAvatar player={p} size={30} />
                      <span className="lineup-name">
                        {p.name}
                        {p.isCaptain && <span className="badge badge-c" title="Captain">C</span>}
                      </span>
                    </label>
                  ))}
                  {!filteredSquad.length && <span className="field-hint">No players match “{lineupSearch}”.</span>}
                </div>
              </>
            ) : (
              <span className="field-hint">
                {team?.cricheroesTeamId ? 'Sync the team from CricHeroes to load the squad.' : 'No squad for this team yet.'}
              </span>
            )}
          </div>

          <label className="field">
            <span className="field-label">Notes (optional)</span>
            <input className="input" type="text" placeholder="Pitch number, meeting point…"
              value={form.notes} onChange={e => set({ notes: e.target.value })} />
          </label>
        </div>

        <div className="match-foot" style={{ marginTop: 16 }}>
          <button className="btn btn-primary" disabled={!canSave} onClick={save}>
            {isNew ? 'Save Match' : 'Save Changes'}
          </button>
          <button className="btn btn-blue btn-invite" disabled={!canInvite} onClick={invite}>
            📣 Invite on WhatsApp
          </button>
          <button className="btn btn-outline" disabled={!canInvite} onClick={copyInvite}>
            📋 Copy invite message
          </button>
          {isNew
            ? <button className="btn btn-ghost" onClick={() => navigate(-1)}>Cancel</button>
            : <button className="btn btn-danger-ghost" onClick={remove}>Delete Match</button>}
        </div>

        {flash && <div className="flash">{flash}</div>}
      </div>
    </div>
  )
}
