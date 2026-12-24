import { useEffect, useMemo, useState } from 'react'
import { AppHeader } from '../components/AppHeader.jsx'
import { Modal } from '../components/Modal.jsx'
import { useStoreCtx } from '../context/StoreContext.jsx'
import { useMatchModal } from '../context/MatchModalContext.jsx'
import { TEAM_COLORS } from '../lib/storage.js'
import { shortLabel, slotLabel, sharedPlayerClashes, todayISO } from '../lib/schedule.js'

// Screen 3: Teams & Tournaments Hub. Lists managed teams with active tournament
// tags, next fixture and roster counts, and surfaces shared-player conflict
// alerts. A second tab manages the tournament list.
export function TeamsPage() {
  const { auth, store: s } = useStoreCtx()
  const { teams, tournaments, matches, store, addTeam, addTournament } = s
  const { openNew } = useMatchModal()
  const [tab, setTab] = useState('teams')
  const [editTeam, setEditTeam] = useState(null)
  const [editTour, setEditTour] = useState(null)

  // Teams are linked from Settings → CricHeroes Teams, so only the Tournaments
  // tab offers a manual "+".
  const addRight = tab === 'tours' ? (
    <button className="head-add" aria-label="Add tournament" onClick={() => setEditTour({})}>+</button>
  ) : null

  return (
    <div className="page">
      <AppHeader auth={auth} title="Teams & Tournaments" right={addRight} />

      <div className="tabbar">
        <button className={`tab ${tab === 'teams' ? 'active' : ''}`} onClick={() => setTab('teams')}>
          Teams ({teams.length})
        </button>
        <button className={`tab ${tab === 'tours' ? 'active' : ''}`} onClick={() => setTab('tours')}>
          Tournaments ({tournaments.length})
        </button>
      </div>

      <div className="page-body">
        {tab === 'teams' ? (
          <>
            {teams.map(team => (
              <TeamCard
                key={team.id}
                team={team}
                store={store}
                tournaments={tournaments}
                matches={matches}
                onEdit={() => setEditTeam(team)}
                onAddMatch={() => openNew({ teamId: team.id })}
              />
            ))}
            {teams.length === 0 ? (
              <p className="empty-note">
                No teams yet. Link your CricHeroes teams in <strong>Settings → CricHeroes Teams</strong> —
                Maidan imports each squad and its fixtures automatically.
              </p>
            ) : (
              <p className="hint-tile">Teams are managed from <strong>Settings → CricHeroes Teams</strong>.</p>
            )}
          </>
        ) : (
          <>
            {tournaments.map(tour => (
              <TournamentCard key={tour.id} tour={tour} teams={teams} onEdit={() => setEditTour(tour)} />
            ))}
            <button className="add-tile" onClick={() => setEditTour({})}>+ Add New Tournament</button>
          </>
        )}
      </div>

      <TeamEditor team={editTeam} onClose={() => setEditTeam(null)} store={s} />
      <TournamentEditor tour={editTour} onClose={() => setEditTour(null)} store={s} teams={teams} />
    </div>
  )
}

function TeamCard({ team, store, tournaments, matches, onEdit, onAddMatch }) {
  const active = tournaments.filter(t => (t.teamIds || []).includes(team.id))
  const clashes = useMemo(() => sharedPlayerClashes(store, team.id), [store, team.id])
  const clashTeams = new Set(clashes.map(c => c.otherTeamId))
  const clashPlayers = new Set(clashes.flatMap(c => c.players))
  const next = matches
    .filter(m => m.teamId === team.id && m.date >= todayISO())
    .sort((a, b) => (a.date < b.date ? -1 : 1))[0]
  const nextTour = next && tournaments.find(t => t.id === next.tournamentId)
  const initial = (team.name || '?').trim().charAt(0).toUpperCase()

  return (
    <article className="team-card" onClick={onEdit}>
      <div className="team-top">
        <span className="team-avatar" style={{ background: team.color }}>{initial}</span>
        <div className="team-id">
          <h3 className="team-name">{team.name || 'Untitled team'}</h3>
          <p className="team-sub">{team.club || 'Club'} · {team.playerCount} Players</p>
        </div>
        <span className="team-chevron" aria-hidden>›</span>
      </div>

      {active.length > 0 && (
        <div className="tag-row">
          <span className="tag-label">Active Tournaments:</span>
          {active.map(t => (
            <span key={t.id} className="tag" style={{ '--tag': t.color }}>{t.name}</span>
          ))}
        </div>
      )}

      {clashTeams.size > 0 && (
        <div className="conflict-alert" onClick={e => e.stopPropagation()}>
          ⚠ Shared player conflict alert ({clashPlayers.size} player{clashPlayers.size === 1 ? '' : 's'} also booked with{' '}
          {[...clashTeams].map(id => store.teams.find(t => t.id === id)?.name).filter(Boolean).join(', ')})
        </div>
      )}

      <div className="team-foot">
        <div className="next-match">
          {next ? (
            <>
              <strong>Next Match:</strong> {shortLabel(next.date)} · {slotLabel(next.slot)}
              {next.opponent && ` · vs ${next.opponent}`}
              {nextTour && <div className="next-sub">{nextTour.name}{next.venue ? ` · ${next.venue}` : ''}</div>}
            </>
          ) : (
            <span className="muted">No upcoming fixtures</span>
          )}
        </div>
        <div className="team-foot-meta">
          <span className="enrolled">{active.length} Tournament{active.length === 1 ? '' : 's'} Enrolled</span>
          <button className="mini-btn" onClick={e => { e.stopPropagation(); onAddMatch() }}>+ Fixture</button>
        </div>
      </div>
    </article>
  )
}

function TournamentCard({ tour, teams, onEdit }) {
  const enrolled = teams.filter(t => (tour.teamIds || []).includes(t.id))
  return (
    <article className="tour-card" onClick={onEdit}>
      <div className="tour-top">
        <span className="tour-dot" style={{ background: tour.color }} />
        <h3 className="tour-name">{tour.name || 'Untitled tournament'}</h3>
        <span className="team-chevron" aria-hidden>›</span>
      </div>
      <div className="tag-row">
        {enrolled.length ? (
          enrolled.map(t => <span key={t.id} className="tag" style={{ '--tag': t.color }}>{t.name}</span>)
        ) : (
          <span className="muted">No teams enrolled yet</span>
        )}
      </div>
    </article>
  )
}

// ---- Editors ------------------------------------------------------------
function TeamEditor({ team, onClose, store }) {
  const open = team != null
  const editing = Boolean(team && team.id)
  const [form, setForm] = useState({ name: '', club: '', playerCount: 0, color: TEAM_COLORS[0], roster: '' })

  useEffect(() => {
    if (!open) return
    setForm({
      name: team.name || '',
      club: team.club || '',
      playerCount: team.playerCount || 0,
      color: team.color || TEAM_COLORS[0],
      roster: (team.roster || []).join('\n'),
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  function save() {
    const roster = form.roster.split('\n').map(x => x.trim()).filter(Boolean)
    const payload = {
      name: form.name.trim(),
      club: form.club.trim(),
      playerCount: Number(form.playerCount) || roster.length,
      color: form.color,
      roster,
    }
    if (editing) store.updateTeam(team.id, payload)
    else store.addTeam(payload)
    onClose()
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editing ? 'Edit Team' : 'Add Team'}
      footer={
        <div className="match-foot">
          <button className="btn btn-primary" disabled={!form.name.trim()} onClick={save}>
            {editing ? 'Save Changes' : 'Add Team'}
          </button>
          {editing && (
            <button className="btn btn-danger-ghost" onClick={() => { store.deleteTeam(team.id); onClose() }}>
              Delete Team
            </button>
          )}
        </div>
      }
    >
      <div className="form">
        <label className="field">
          <span className="field-label">Team Name</span>
          <input className="input" value={form.name} placeholder="e.g. Ultimate Warriors"
            onChange={e => setForm(f => ({ ...f, name: e.target.value }))} />
        </label>
        <label className="field">
          <span className="field-label">Club</span>
          <input className="input" value={form.club} placeholder="e.g. Corporate Cricket Club"
            onChange={e => setForm(f => ({ ...f, club: e.target.value }))} />
        </label>
        <label className="field">
          <span className="field-label">Squad Size</span>
          <input className="input" type="number" min="0" value={form.playerCount}
            onChange={e => setForm(f => ({ ...f, playerCount: e.target.value }))} />
        </label>
        <div className="field">
          <span className="field-label">Accent Colour</span>
          <div className="color-row">
            {TEAM_COLORS.map(c => (
              <button key={c} type="button" className={`color-dot ${form.color === c ? 'active' : ''}`}
                style={{ background: c }} aria-label={`Colour ${c}`}
                onClick={() => setForm(f => ({ ...f, color: c }))} />
            ))}
          </div>
        </div>
        <label className="field">
          <span className="field-label">Core Players (one per line)</span>
          <textarea className="input textarea" rows={5} value={form.roster}
            placeholder={'Arjun Rao\nVikram Singh\n…'}
            onChange={e => setForm(f => ({ ...f, roster: e.target.value }))} />
          <span className="field-hint">Shared names across teams trigger conflict alerts when both play the same day.</span>
        </label>
      </div>
    </Modal>
  )
}

function TournamentEditor({ tour, onClose, store, teams }) {
  const open = tour != null
  const editing = Boolean(tour && tour.id)
  const [form, setForm] = useState({ name: '', color: TEAM_COLORS[1], teamIds: [] })

  useEffect(() => {
    if (!open) return
    setForm({ name: tour.name || '', color: tour.color || TEAM_COLORS[1], teamIds: tour.teamIds || [] })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  function toggleTeam(id) {
    setForm(f => ({
      ...f,
      teamIds: f.teamIds.includes(id) ? f.teamIds.filter(x => x !== id) : [...f.teamIds, id],
    }))
  }

  function save() {
    const payload = { name: form.name.trim(), color: form.color, teamIds: form.teamIds }
    if (editing) store.updateTournament(tour.id, payload)
    else store.addTournament(payload)
    onClose()
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editing ? 'Edit Tournament' : 'Add Tournament'}
      footer={
        <div className="match-foot">
          <button className="btn btn-primary" disabled={!form.name.trim()} onClick={save}>
            {editing ? 'Save Changes' : 'Add Tournament'}
          </button>
          {editing && (
            <button className="btn btn-danger-ghost" onClick={() => { store.deleteTournament(tour.id); onClose() }}>
              Delete Tournament
            </button>
          )}
        </div>
      }
    >
      <div className="form">
        <label className="field">
          <span className="field-label">Tournament Name</span>
          <input className="input" value={form.name} placeholder="e.g. Corporate Cup S4"
            onChange={e => setForm(f => ({ ...f, name: e.target.value }))} />
        </label>
        <div className="field">
          <span className="field-label">Accent Colour</span>
          <div className="color-row">
            {TEAM_COLORS.map(c => (
              <button key={c} type="button" className={`color-dot ${form.color === c ? 'active' : ''}`}
                style={{ background: c }} aria-label={`Colour ${c}`}
                onClick={() => setForm(f => ({ ...f, color: c }))} />
            ))}
          </div>
        </div>
        <div className="field">
          <span className="field-label">Enrolled Teams</span>
          <div className="check-list">
            {teams.map(t => (
              <label key={t.id} className="check-item">
                <input type="checkbox" checked={form.teamIds.includes(t.id)} onChange={() => toggleTeam(t.id)} />
                <span>{t.name}</span>
              </label>
            ))}
            {!teams.length && <span className="muted">Add a team first.</span>}
          </div>
        </div>
      </div>
    </Modal>
  )
}
