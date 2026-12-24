import { useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { AppHeader } from '../components/AppHeader.jsx'
import { Modal } from '../components/Modal.jsx'
import { TeamAvatar, PlayerAvatar } from '../components/TeamAvatar.jsx'
import { useStoreCtx } from '../context/StoreContext.jsx'
import { useMatchModal } from '../context/MatchModalContext.jsx'
import { TEAM_COLORS } from '../lib/storage.js'
import { orderedTeamMatches, shortLabel, matchTimeRange, resolveMatchFormat, BALL_TYPES } from '../lib/schedule.js'

// Full-screen team view (opened by tapping a team). Shows the squad pulled from
// CricHeroes and the team's matches — upcoming first (today, then future), then
// past/completed (most recent first).
export function TeamDetailPage() {
  const { teamId } = useParams()
  const navigate = useNavigate()
  const { auth, store: s } = useStoreCtx()
  const { teams, tournaments, matches, updateTeam, deleteTeam, removeCricheroesTeam } = s
  const { openNew, openEdit } = useMatchModal()
  const [editing, setEditing] = useState(false)

  const team = teams.find(t => t.id === teamId)
  const enrolled = useMemo(
    () => tournaments.filter(t => (t.teamIds || []).includes(teamId)),
    [tournaments, teamId]
  )
  const { upcoming, past } = useMemo(
    () => orderedTeamMatches(matches, teamId),
    [matches, teamId]
  )

  if (!team) {
    return (
      <div className="page">
        <AppHeader auth={auth} title="Team" onBack={() => navigate('/teams')} />
        <div className="page-body"><p className="empty-note">Team not found.</p></div>
      </div>
    )
  }

  const players = team.players || []
  const tourById = Object.fromEntries(tournaments.map(t => [t.id, t]))

  function renderMatch(m) {
    const tour = tourById[m.tournamentId]
    const tentative = m.status === 'tentative'
    const fmt = resolveMatchFormat(m, team, tour)
    return (
      <li key={m.id}>
        <button className="tmatch-row" onClick={() => openEdit(m)}>
          <span className="tmatch-date">
            <span className="tmatch-day">{m.date ? shortLabel(m.date) : 'Date TBD'}</span>
            <span className="tmatch-slot">{matchTimeRange(m, fmt.durationHours)}</span>
          </span>
          <span className="tmatch-main">
            <span className="tmatch-opp">{m.opponent ? `vs ${m.opponent}` : 'Opponent TBD'}</span>
            <span className="tmatch-meta">
              {tour ? tour.name : 'Friendly'}{m.venue ? ` · ${m.venue}` : ''}
            </span>
            <span className="tmatch-fmt">{fmt.formatLabel}{m.imPlaying ? ' · You’re playing' : ''}</span>
          </span>
          <span className={`status-pill status-sm ${tentative ? 'status-tentative' : 'status-confirmed'}`}>
            {tentative ? 'TENTATIVE' : 'CONFIRMED'}
          </span>
        </button>
      </li>
    )
  }

  return (
    <div className="page">
      <AppHeader
        auth={auth}
        title={team.name || 'Team'}
        onBack={() => navigate('/teams')}
        right={<button className="head-add" aria-label="Edit team" onClick={() => setEditing(true)}>✎</button>}
      />

      <div className="page-body">
        {/* Team header */}
        <section className="team-hero">
          <TeamAvatar team={team} size={64} radius={16} />
          <div className="team-hero-id">
            <h2 className="team-hero-name">{team.name}</h2>
            <p className="team-hero-sub">
              {players.length} player{players.length === 1 ? '' : 's'}
              {enrolled.length ? ` · ${enrolled.length} tournament${enrolled.length === 1 ? '' : 's'}` : ''}
            </p>
            {team.cricheroesTeamId && <span className="chip-ch">Synced from CricHeroes</span>}
          </div>
        </section>

        {enrolled.length > 0 && (
          <div className="tag-row" style={{ marginBottom: 6 }}>
            {enrolled.map(t => <span key={t.id} className="tag" style={{ '--tag': t.color }}>{t.name}</span>)}
          </div>
        )}

        {/* Matches */}
        <div className="detail-head">
          <h3>Upcoming matches</h3>
          <button className="mini-btn" onClick={() => openNew({ teamId })}>+ Fixture</button>
        </div>
        {upcoming.length ? (
          <ul className="tmatch-list">{upcoming.map(renderMatch)}</ul>
        ) : (
          <p className="empty-note sm">No upcoming matches.</p>
        )}

        <div className="detail-head"><h3>Past &amp; completed</h3></div>
        {past.length ? (
          <ul className="tmatch-list">{past.map(renderMatch)}</ul>
        ) : (
          <p className="empty-note sm">No past matches yet.</p>
        )}

        {/* Squad */}
        <div className="detail-head"><h3>Squad ({players.length})</h3></div>
        {players.length ? (
          <ul className="player-list">
            {players.map(p => (
              <li key={p.playerId} className="player-row">
                <PlayerAvatar player={p} />
                <span className="player-main">
                  <span className="player-name">
                    {p.name}
                    {p.isCaptain && <span className="badge badge-c" title="Captain">C</span>}
                    {p.isAdmin && !p.isCaptain && <span className="badge" title="Admin">Admin</span>}
                  </span>
                  {(p.skill || p.batterCategory) && (
                    <span className="player-meta">
                      {p.skill}{p.skill && p.batterCategory ? ' · ' : ''}{p.batterCategory}
                    </span>
                  )}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="empty-note sm">
            No players synced yet. {team.cricheroesTeamId ? 'Run a CricHeroes sync from Settings.' : ''}
          </p>
        )}
      </div>

      <EditTeam
        open={editing}
        team={team}
        onClose={() => setEditing(false)}
        onSave={patch => { updateTeam(team.id, patch); setEditing(false) }}
        onRemove={() => {
          if (!window.confirm(`Remove "${team.name}" and its synced fixtures?`)) return
          if (team.cricheroesTeamId) removeCricheroesTeam(team.cricheroesTeamId)
          else deleteTeam(team.id)
          navigate('/teams')
        }}
      />
    </div>
  )
}

// Trimmed team editor — just display name + accent colour (squad, logo and
// players all come from CricHeroes and aren't hand-edited).
function EditTeam({ open, team, onClose, onSave, onRemove }) {
  const [name, setName] = useState(team.name)
  const [color, setColor] = useState(team.color)
  const [ballType, setBallType] = useState(team.ballType || 'leather')
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Edit Team"
      footer={
        <div className="match-foot">
          <button className="btn btn-primary" disabled={!name.trim()} onClick={() => onSave({ name: name.trim(), color, ballType })}>
            Save Changes
          </button>
          <button className="btn btn-danger-ghost" onClick={onRemove}>Remove Team</button>
        </div>
      }
    >
      <div className="form">
        <label className="field">
          <span className="field-label">Display name</span>
          <input className="input" value={name} onChange={e => setName(e.target.value)} />
        </label>
        <div className="field">
          <span className="field-label">Ball type (default for new matches)</span>
          <div className="toggle-row">
            {BALL_TYPES.map(b => (
              <button key={b.id} type="button" className={`toggle-btn ${ballType === b.id ? 'active' : ''}`}
                onClick={() => setBallType(b.id)}>{b.label}</button>
            ))}
          </div>
        </div>
        <div className="field">
          <span className="field-label">Accent colour</span>
          <div className="color-row">
            {TEAM_COLORS.map(c => (
              <button key={c} type="button" className={`color-dot ${color === c ? 'active' : ''}`}
                style={{ background: c }} aria-label={`Colour ${c}`} onClick={() => setColor(c)} />
            ))}
          </div>
        </div>
        <p className="field-hint">Logo, squad and players are synced from CricHeroes and can't be edited here.</p>
      </div>
    </Modal>
  )
}
