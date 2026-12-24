import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { AppHeader } from '../components/AppHeader.jsx'
import { useStoreCtx } from '../context/StoreContext.jsx'
import { TEAM_COLORS } from '../lib/storage.js'
import { OVERS_OPTIONS, BALL_COLORS, dressCodeForBall } from '../lib/schedule.js'

const EMPTY = {
  name: '', color: TEAM_COLORS[1], teamIds: [],
  overs: 30, ball: 'white', completed: false, matchFee: '', groundName: '', locationUrl: '',
}

// Full-screen tournament editor (replaces the modal). Format (T20/T30 + ball) is
// set here and applies to every match linked to this tournament; dress code is
// derived from the ball. Ground / location / fee feed the match invite message.
export function TournamentDetailPage() {
  const { tourId } = useParams()
  const navigate = useNavigate()
  const { auth, store: s } = useStoreCtx()
  const { teams, tournaments, addTournament, updateTournament, deleteTournament } = s

  const isNew = tourId === 'new'
  const existing = isNew ? null : tournaments.find(t => t.id === tourId)
  const [form, setForm] = useState(EMPTY)

  useEffect(() => {
    if (!isNew && existing) setForm({ ...EMPTY, ...existing })
    else if (isNew) setForm(EMPTY)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tourId])

  const set = patch => setForm(f => ({ ...f, ...patch }))
  function toggleTeam(id) {
    setForm(f => ({ ...f, teamIds: f.teamIds.includes(id) ? f.teamIds.filter(x => x !== id) : [...f.teamIds, id] }))
  }

  // Where to go when leaving the editor: back to the tournament view for an
  // existing one, or the Tournaments list when creating / after delete.
  const toList = () => navigate('/teams', { state: { tab: 'tours' } })
  const toView = () => (isNew ? toList() : navigate(`/tournaments/${tourId}`))

  function save() {
    const payload = {
      name: form.name.trim(), color: form.color, teamIds: form.teamIds,
      overs: Number(form.overs) || 30, ball: form.ball === 'red' ? 'red' : 'white',
      completed: form.completed,
      matchFee: String(form.matchFee).trim(), groundName: form.groundName.trim(), locationUrl: form.locationUrl.trim(),
    }
    if (isNew) addTournament(payload)
    else updateTournament(existing.id, payload)
    toView()
  }

  function remove() {
    if (existing && window.confirm(`Delete "${existing.name}"? Matches keep their fixtures but lose the tournament link.`)) {
      deleteTournament(existing.id)
      toList()
    }
  }

  if (!isNew && !existing) {
    return (
      <div className="page">
        <AppHeader auth={auth} title="Tournament" onBack={toList} />
        <div className="page-body"><p className="empty-note">Tournament not found.</p></div>
      </div>
    )
  }

  return (
    <div className="page">
      <AppHeader auth={auth} title={isNew ? 'Add Tournament' : 'Edit Tournament'} onBack={toView} />
      <div className="page-body">
        <div className="form">
          <label className="field">
            <span className="field-label">Tournament name</span>
            <input className="input" value={form.name} placeholder="e.g. Corporate Cup S4"
              onChange={e => set({ name: e.target.value })} />
          </label>

          {/* Format: applies to all matches in this tournament */}
          <div className="field">
            <span className="field-label">Overs</span>
            <div className="toggle-row">
              {OVERS_OPTIONS.map(o => (
                <button key={o} type="button" className={`toggle-btn ${Number(form.overs) === o ? 'active' : ''}`}
                  onClick={() => set({ overs: o })}>T{o}</button>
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
            <span className="field-hint">
              Format: <strong>T{form.overs} {form.ball === 'red' ? 'Red' : 'White'} Ball</strong> ·
              Dress code: <strong>{dressCodeForBall(form.ball)}</strong> (auto).
            </span>
          </div>

          <div className="field">
            <span className="field-label">Status</span>
            <div className="toggle-row">
              <button type="button" className={`toggle-btn ${!form.completed ? 'active' : ''}`}
                onClick={() => set({ completed: false })}>Active</button>
              <button type="button" className={`toggle-btn ${form.completed ? 'active' : ''}`}
                onClick={() => set({ completed: true })}>Completed</button>
            </div>
            <span className="field-hint">Completed tournaments are hidden from a team's active tournaments.</span>
          </div>

          <p className="section-eyebrow" style={{ margin: '4px 0 0' }}>Invite details</p>
          <label className="field">
            <span className="field-label">Ground name</span>
            <input className="input" value={form.groundName} placeholder="e.g. PSG Whitefield"
              onChange={e => set({ groundName: e.target.value })} />
          </label>
          <label className="field">
            <span className="field-label">Location link (Google Maps)</span>
            <input className="input" type="url" value={form.locationUrl} placeholder="https://maps.app.goo.gl/…"
              onChange={e => set({ locationUrl: e.target.value })} />
          </label>
          <label className="field">
            <span className="field-label">Match fee (₹)</span>
            <input className="input" inputMode="numeric" value={form.matchFee} placeholder="e.g. 7800"
              onChange={e => set({ matchFee: e.target.value })} />
          </label>

          <div className="field">
            <span className="field-label">Accent colour</span>
            <div className="color-row">
              {TEAM_COLORS.map(c => (
                <button key={c} type="button" className={`color-dot ${form.color === c ? 'active' : ''}`}
                  style={{ background: c }} aria-label={`Colour ${c}`} onClick={() => set({ color: c })} />
              ))}
            </div>
          </div>

          <div className="field">
            <span className="field-label">Enrolled teams</span>
            <div className="check-list">
              {teams.map(t => (
                <label key={t.id} className="check-item">
                  <input type="checkbox" checked={form.teamIds.includes(t.id)} onChange={() => toggleTeam(t.id)} />
                  <span>{t.name}</span>
                </label>
              ))}
              {!teams.length && <span className="muted">Link a team first (Settings → CricHeroes Teams).</span>}
            </div>
          </div>
        </div>

        <div className="match-foot" style={{ marginTop: 16 }}>
          <button className="btn btn-primary" disabled={!form.name.trim()} onClick={save}>
            {isNew ? 'Add Tournament' : 'Save Changes'}
          </button>
          {isNew
            ? <button className="btn btn-ghost" onClick={toList}>Cancel</button>
            : <button className="btn btn-danger-ghost" onClick={remove}>Delete Tournament</button>}
        </div>
      </div>
    </div>
  )
}
