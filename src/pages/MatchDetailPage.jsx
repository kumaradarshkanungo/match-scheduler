import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams, useLocation } from 'react-router-dom'
import { AppHeader } from '../components/AppHeader.jsx'
import { Modal } from '../components/Modal.jsx'
import { PlayerAvatar } from '../components/TeamAvatar.jsx'
import { useStoreCtx } from '../context/StoreContext.jsx'
import {
  BALL_COLORS, OVERS_OPTIONS, bufferConflict, isWeekend, longLabel,
  slotFromTime, formatTime12, addHoursToTime, resolveMatchFormat,
} from '../lib/schedule.js'
import { buildInviteMessage, buildSquadMessage } from '../lib/invite.js'

const EMPTY = {
  teamId: '', tournamentId: '', date: '', startTime: '',
  overs: 20, ball: 'white', venue: '', opponent: '',
  status: 'confirmed', notes: '', lineup: [], imPlaying: false,
}

// Selected players first (in squad order), then the rest — applied on load/save
// only, so the list doesn't reshuffle (and jump the scroll) while you tick boxes.
function selectedFirst(players, lineup) {
  const sel = new Set((lineup || []).map(x => x.id))
  const ids = players.map(p => p.playerId)
  return [...ids.filter(id => sel.has(id)), ...ids.filter(id => !sel.has(id))]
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
  const [copyOpen, setCopyOpen] = useState(false)
  const [order, setOrder] = useState([]) // stable player display order (playerIds)

  // Seed the form once (from the existing match, or router-state defaults), and
  // snapshot the player order selected-first at that moment.
  useEffect(() => {
    let seeded = null, t = null
    if (isNew) {
      const init = location.state || {}
      t = teamsById[init.teamId] || teams[0]
      seeded = { ...EMPTY, teamId: t?.id || '', ...init }
    } else if (existing) {
      t = teamsById[existing.teamId]
      seeded = { ...EMPTY, ...existing }
    }
    if (seeded) {
      setForm(seeded)
      setOrder(selectedFirst(t?.players || [], seeded.lineup || []))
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

  // --- Lineup (array of { id, tentative }) --------------------------------
  const inLineup = id => form.lineup.some(x => x.id === id)
  const isTentativePlayer = id => form.lineup.find(x => x.id === id)?.tentative === true
  function togglePlayer(id) {
    setForm(f => ({
      ...f,
      lineup: f.lineup.some(x => x.id === id)
        ? f.lineup.filter(x => x.id !== id)
        : [...f.lineup, { id, tentative: false }],
    }))
  }
  function toggleTentative(id) {
    setForm(f => ({
      ...f,
      lineup: f.lineup.map(x => (x.id === id ? { ...x, tentative: !x.tentative } : x)),
    }))
  }

  // Squad in the stable display order (selected-first is applied only on
  // load/save, not on every toggle), filtered by the search box.
  const filteredSquad = useMemo(() => {
    const byId = new Map(squad.map(p => [p.playerId, p]))
    const ordered = order.map(id => byId.get(id)).filter(Boolean)
    for (const p of squad) if (!order.includes(p.playerId)) ordered.push(p)
    const q = lineupSearch.trim().toLowerCase()
    return q ? ordered.filter(p => (p.name || '').toLowerCase().includes(q)) : ordered
  }, [squad, order, lineupSearch])

  // Selected players (in lineup order) with names, for the squad message.
  const lineupPlayers = form.lineup
    .map(x => ({ name: squad.find(p => p.playerId === x.id)?.name || 'Player', tentative: x.tentative }))

  // --- Messaging ----------------------------------------------------------
  function invite() {
    window.open(`https://wa.me/?text=${encodeURIComponent(buildInviteMessage(form, team, tournament))}`, '_blank', 'noopener')
  }
  function sendSquad() {
    const msg = buildSquadMessage(form, team, tournament, lineupPlayers)
    window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, '_blank', 'noopener')
  }
  async function copyText(text, label) {
    try {
      await navigator.clipboard.writeText(text)
      setFlash(`${label} copied to clipboard`)
    } catch {
      setFlash('Copy failed — open WhatsApp and copy there')
    }
    setCopyOpen(false)
    setTimeout(() => setFlash(''), 2500)
  }
  const copyInvite = () => copyText(buildInviteMessage(form, team, tournament), 'Invite')
  const copySquad = () => copyText(buildSquadMessage(form, team, tournament, lineupPlayers), 'Squad')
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
    if (isNew) {
      const id = addMatch(payload)
      navigate(`/match/${id}`, { replace: true }) // become the saved match, stay here
    } else {
      updateMatch(existing.id, payload)
    }
    setOrder(selectedFirst(squad, form.lineup)) // now float selected to the top
    setFlash('Saved ✓')
    setTimeout(() => setFlash(''), 1800)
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
              onChange={e => {
                const t = teamsById[e.target.value]
                set({ teamId: e.target.value, tournamentId: '', lineup: [] })
                setOrder((t?.players || []).map(p => p.playerId))
              }}>
              <option value="">Select a team…</option>
              {teams.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </label>

          <label className="field">
            <span className="field-label">Tournament</span>
            <select className="select" value={form.tournamentId} onChange={e => set({ tournamentId: e.target.value })}>
              <option value="">No tournament / friendly</option>
              {tourOptions.map(t => <option key={t.id} value={t.id}>{t.name}{t.completed ? ' (completed)' : ''}</option>)}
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
                  {filteredSquad.map(p => {
                    const sel = inLineup(p.playerId)
                    return (
                      <div key={p.playerId} className={`lineup-item ${sel ? 'is-sel' : ''}`}>
                        <label className="lineup-pick">
                          <input type="checkbox" checked={sel} onChange={() => togglePlayer(p.playerId)} />
                          <PlayerAvatar player={p} size={30} />
                          <span className="lineup-name">
                            {p.name}
                            {p.isCaptain && <span className="badge badge-c" title="Captain">C</span>}
                          </span>
                        </label>
                        {sel && (
                          <button
                            type="button"
                            className={`tent-btn ${isTentativePlayer(p.playerId) ? 'on' : ''}`}
                            onClick={() => toggleTentative(p.playerId)}
                            title="Mark tentative"
                          >
                            {isTentativePlayer(p.playerId) ? 'Tentative' : 'Confirm'}
                          </button>
                        )}
                      </div>
                    )
                  })}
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

        <div className="icon-bar" style={{ marginTop: 16 }}>
          <IconAct label="Save" variant="primary" disabled={!canSave} onClick={save} icon={<SaveIcon />} />
          <IconAct label="Invite" variant="blue" disabled={!canInvite} onClick={invite} icon={<SendIcon />} />
          <IconAct label="Squad" variant="blue" disabled={!canInvite || !form.lineup.length} onClick={sendSquad} icon={<SquadIcon />} />
          <IconAct label="Copy" disabled={!canInvite} onClick={() => setCopyOpen(true)} icon={<CopyIcon />} />
          {!isNew && <IconAct label="Delete" variant="danger" onClick={remove} icon={<TrashIcon />} />}
        </div>

        {flash && <div className="flash">{flash}</div>}

        <Modal open={copyOpen} onClose={() => setCopyOpen(false)} title="Copy message">
          <div className="btn-stack">
            <button className="btn btn-primary" onClick={copyInvite}>Copy invite message</button>
            <button className="btn btn-outline" disabled={!form.lineup.length} onClick={copySquad}>
              Copy squad list {form.lineup.length ? `(${form.lineup.length})` : ''}
            </button>
          </div>
        </Modal>
      </div>
    </div>
  )
}

// Compact icon action for the Match-page toolbar (icon + micro label, one line).
function IconAct({ label, icon, onClick, disabled, variant = '' }) {
  return (
    <button type="button" className={`icon-act ${variant}`} onClick={onClick} disabled={disabled} aria-label={label} title={label}>
      <span className="icon-act-glyph">{icon}</span>
      <span className="icon-act-label">{label}</span>
    </button>
  )
}

const sv = { width: 22, height: 22, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true }
function SaveIcon() { return (<svg {...sv}><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z" /><path d="M17 21v-8H7v8M7 3v5h8" /></svg>) }
function SendIcon() { return (<svg {...sv}><path d="M22 2 11 13M22 2l-7 20-4-9-9-4 20-7z" /></svg>) }
function SquadIcon() { return (<svg {...sv}><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M23 21v-2a4 4 0 0 0-3-3.87M16 3.13A4 4 0 0 1 16 11" /></svg>) }
function CopyIcon() { return (<svg {...sv}><rect x="9" y="9" width="13" height="13" rx="2" /><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" /></svg>) }
function TrashIcon() { return (<svg {...sv}><path d="M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6M10 11v6M14 11v6" /></svg>) }
