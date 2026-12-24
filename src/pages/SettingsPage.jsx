import { useRef, useState } from 'react'
import { AppHeader } from '../components/AppHeader.jsx'
import { StatusPill } from '../components/StatusPill.jsx'
import { useStoreCtx } from '../context/StoreContext.jsx'

const LEGEND = [
  { status: 'free', text: 'No confirmed matches or tentative holds on that weekend day.' },
  { status: 'partial', text: 'One time slot booked (e.g. morning), leaving the afternoon/evening open.' },
  { status: 'busy', text: 'Full day blocked or multiple back-to-back fixtures scheduled.' },
  { status: 'tentative', text: 'Slot offered to a tournament organizer and awaiting final confirmation.' },
]

const SYNC_TEXT = {
  idle: 'Ready', loading: 'Loading…', saving: 'Saving…', saved: 'All changes synced', error: 'Sync error',
}

export function SettingsPage() {
  const { auth, store: s } = useStoreCtx()
  const {
    teams, settings, syncState, syncError, exportJSON, importJSON, resetStore,
    addCricheroesTeam, removeCricheroesTeam, syncCricheroesNow, syncingCricheroes,
  } = s
  const fileRef = useRef(null)
  const [flash, setFlash] = useState('')
  const [teamUrl, setTeamUrl] = useState('')

  const ch = settings.cricheroes || {}
  const linked = ch.teams || []

  function teamName(maidanTeamId) {
    return teams.find(t => t.id === maidanTeamId)?.name || 'Linked team'
  }

  async function addTeam() {
    const res = addCricheroesTeam(teamUrl)
    if (!res.ok) { setFlash(res.error); setTimeout(() => setFlash(''), 3000); return }
    setTeamUrl('')
    setFlash('Team linked — syncing squad & fixtures…')
    // Pass the combined link list so the sync sees the just-added team (state
    // hasn't re-rendered yet).
    const links = [...(ch.teams || []), res.link]
    const sync = await syncCricheroesNow(links)
    setFlash(sync.ok
      ? `Synced from CricHeroes (${sync.added ?? 0} added)`
      : (sync.error || 'Linked, but sync failed — try Sync all now'))
    setTimeout(() => setFlash(''), 4000)
  }

  async function doCricheroesSync() {
    if (!linked.length) {
      setFlash('Link a CricHeroes team first')
      setTimeout(() => setFlash(''), 2500)
      return
    }
    setFlash('Syncing from CricHeroes…')
    const res = await syncCricheroesNow()
    setFlash(res.ok ? 'Synced from CricHeroes' : (res.error || 'Sync failed'))
    setTimeout(() => setFlash(''), 4000)
  }

  function doExport() {
    const blob = new Blob([exportJSON()], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `maidan-backup-${new Date().toISOString().slice(0, 10)}.json`
    a.click()
    URL.revokeObjectURL(url)
  }

  function onFile(e) {
    const file = e.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => {
      try {
        importJSON(String(reader.result))
        setFlash('Backup imported')
      } catch {
        setFlash('Could not import — invalid file')
      }
      setTimeout(() => setFlash(''), 2500)
    }
    reader.readAsText(file)
    e.target.value = ''
  }

  function doReset() {
    if (window.confirm('Clear all data? This permanently removes every team, tournament and fixture from your account.')) {
      resetStore()
      setFlash('All data cleared')
      setTimeout(() => setFlash(''), 2500)
    }
  }

  return (
    <div className="page">
      <AppHeader auth={auth} title="Settings" />

      <div className="page-body">
        <section className="card">
          <h2 className="card-title">Status Colour Legend</h2>
          <ul className="legend-list">
            {LEGEND.map(l => (
              <li key={l.status} className="legend-item">
                <StatusPill status={l.status} size="sm" />
                <span className="legend-text">{l.text}</span>
              </li>
            ))}
          </ul>
        </section>

        <section className="card">
          <h2 className="card-title">Key Rules</h2>
          <ul className="rules-list">
            <li>Maidan only tracks <strong>Saturday &amp; Sunday</strong> slots — weekday clutter is stripped out.</li>
            <li>Each weekend day has three slots: <strong>Morning</strong>, <strong>Midday</strong> and <strong>Afternoon</strong>.</li>
            <li>A buffer alert warns when a fixture is within <strong>~2 hours</strong> of another for the same team.</li>
            <li>Teams sharing core players raise a conflict alert when both are booked the same day.</li>
          </ul>
        </section>

        <section className="card">
          <h2 className="card-title">CricHeroes Teams</h2>
          <p className="card-note">
            Link a team by pasting its CricHeroes URL. Maidan pulls the squad and upcoming fixtures,
            creates the team for you, and keeps it synced every night — no manual entry.
          </p>

          {linked.length > 0 && (
            <ul className="linked-list">
              {linked.map(l => (
                <li key={l.teamId} className="linked-item">
                  <div className="linked-main">
                    <span className="linked-name">{teamName(l.maidanTeamId)}</span>
                    <span className="linked-sub">CricHeroes team #{l.teamId}</span>
                  </div>
                  <button
                    className="mini-btn danger"
                    onClick={() => {
                      if (window.confirm(`Unlink "${teamName(l.maidanTeamId)}"? This removes the team and its synced fixtures from Maidan.`)) {
                        removeCricheroesTeam(l.teamId)
                      }
                    }}
                  >
                    Unlink
                  </button>
                </li>
              ))}
            </ul>
          )}

          <label className="field" style={{ marginTop: linked.length ? 12 : 0 }}>
            <span className="field-label">Add a team</span>
            <input
              className="input"
              type="url"
              placeholder="https://cricheroes.com/team-profile/3437637/ultimate-warriors"
              value={teamUrl}
              onChange={e => setTeamUrl(e.target.value)}
            />
            <span className="field-hint">Open your team on cricheroes.com and paste the page URL.</span>
          </label>

          <div className="btn-stack" style={{ marginTop: 10 }}>
            <button className="btn btn-primary" disabled={!auth.configured || syncingCricheroes || !teamUrl.trim()} onClick={addTeam}>
              {syncingCricheroes ? 'Working…' : 'Link & import team'}
            </button>
            {linked.length > 0 && (
              <button className="btn btn-outline" disabled={syncingCricheroes} onClick={doCricheroesSync}>
                {syncingCricheroes ? 'Syncing…' : 'Sync all now'}
              </button>
            )}
          </div>

          {ch.lastSyncedAt && (
            <p className="card-note" style={{ marginTop: 10, marginBottom: 0 }}>
              Last synced {new Date(ch.lastSyncedAt).toLocaleString()}.
            </p>
          )}
          {!auth.configured && (
            <p className="field-warn" style={{ marginTop: 8 }}>Sign in to enable server-side sync.</p>
          )}
        </section>

        <section className="card">
          <h2 className="card-title">Backup &amp; Restore</h2>
          <p className="card-note">
            {auth.configured
              ? 'Your schedule syncs to your account across devices. A local copy is kept for offline use.'
              : 'Your schedule is stored locally in this browser. Export to move it between devices.'}
          </p>
          <div className="btn-stack">
            <button className="btn btn-outline" onClick={doExport}>Export backup (.json)</button>
            <button className="btn btn-outline" onClick={() => fileRef.current?.click()}>Import backup</button>
            <input ref={fileRef} type="file" accept="application/json" hidden onChange={onFile} />
            <button className="btn btn-danger-ghost" onClick={doReset}>Clear all data</button>
          </div>
        </section>

        {auth.configured && (
          <section className="card">
            <h2 className="card-title">Account &amp; Sync</h2>
            <p className="card-note">
              Signed in as <strong>{auth.user?.email || 'your account'}</strong>.
            </p>
            <p className={`sync-line sync-${syncState}`}>
              {SYNC_TEXT[syncState] || syncState}
              {syncState === 'error' && syncError ? ` — ${syncError}` : ''}
            </p>
            <button className="btn btn-outline" onClick={auth.signOut}>Sign out</button>
          </section>
        )}

        <p className="foot-note">Maidan · Weekend Cricket Scheduler</p>
        {flash && <div className="flash">{flash}</div>}
      </div>
    </div>
  )
}
