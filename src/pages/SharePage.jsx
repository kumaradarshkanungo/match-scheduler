import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { AppHeader } from '../components/AppHeader.jsx'
import { useStoreCtx } from '../context/StoreContext.jsx'
import { buildShareMessage } from '../lib/schedule.js'

const RANGES = [
  { weeks: 4, label: 'Next 4 Weeks' },
  { weeks: 8, label: 'Next 8 Weeks' },
  { weeks: 12, label: 'Next 12 Weeks' },
]
const PREFS = [
  { id: 'morning', label: 'Morning' },
  { id: 'afternoon', label: 'Afternoon' },
  { id: 'any', label: 'Any Slot' },
]
// Share holds are created in the slot matching the chosen preference.
const PREF_SLOT = { morning: 'morning', afternoon: 'afternoon', any: 'morning' }

// Screen 2: Share Available Dates. Picks a team + range + time preference,
// auto-builds a WhatsApp-ready message of conflict-free weekend dates, and can
// lock those offered slots as Tentative.
export function SharePage() {
  const { auth, store: s } = useStoreCtx()
  const { teams, store, markTentative } = s
  const navigate = useNavigate()

  const [teamId, setTeamId] = useState(teams[0]?.id || '')
  const [weeks, setWeeks] = useState(8)
  const [preference, setPreference] = useState('any')
  const [flash, setFlash] = useState('')

  const { dates, message } = useMemo(
    () => buildShareMessage(store, { teamId, weeks, preference }),
    [store, teamId, weeks, preference]
  )

  const team = teams.find(t => t.id === teamId)
  const ready = Boolean(teamId && dates.length)

  async function copyShare() {
    try {
      await navigator.clipboard.writeText(message)
      setFlash('Message copied to clipboard')
    } catch {
      setFlash('Copy failed — select and copy manually')
    }
    // Open WhatsApp with the prefilled text (new tab / app).
    window.open(`https://wa.me/?text=${encodeURIComponent(message)}`, '_blank', 'noopener')
    setTimeout(() => setFlash(''), 2500)
  }

  function markHolds() {
    if (!teamId || !dates.length) return
    const n = markTentative(teamId, dates, PREF_SLOT[preference])
    setFlash(n ? `${n} date${n === 1 ? '' : 's'} marked tentative` : 'Those dates already have holds')
    setTimeout(() => setFlash(''), 2500)
  }

  return (
    <div className="page">
      <AppHeader auth={auth} title="Share Available Dates" onBack={() => navigate('/')} />

      <div className="page-body">
        <p className="section-eyebrow">Quick Share · Team Availability</p>

        <label className="field">
          <span className="field-label">Team</span>
          <select className="select" value={teamId} onChange={e => setTeamId(e.target.value)}>
            <option value="">Select a team…</option>
            {teams.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </label>

        <label className="field">
          <span className="field-label">Date Range</span>
          <select className="select" value={weeks} onChange={e => setWeeks(Number(e.target.value))}>
            {RANGES.map(r => <option key={r.weeks} value={r.weeks}>{r.label}</option>)}
          </select>
        </label>

        <div className="field">
          <span className="field-label">Time Preference</span>
          <div className="toggle-row">
            {PREFS.map(p => (
              <button
                key={p.id}
                type="button"
                className={`toggle-btn ${preference === p.id ? 'active' : ''}`}
                onClick={() => setPreference(p.id)}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        <div className="preview-head">
          <span className="section-eyebrow">Preview Message</span>
          {ready && <span className="ready-chip">● Ready to share</span>}
        </div>

        <div className="wa-preview">
          <div className="wa-bar">
            <span className="wa-logo" aria-hidden>WhatsApp</span>
            <span className="wa-found">{dates.length} slot{dates.length === 1 ? '' : 's'} found</span>
          </div>
          <pre className="wa-body">{teamId ? message : 'Select a team to generate a shareable message.'}</pre>
        </div>

        <div className="share-actions">
          <button className="btn btn-primary btn-block" disabled={!ready} onClick={copyShare}>
            Copy &amp; Share on WhatsApp
          </button>
          <button className="btn btn-blue btn-block" disabled={!ready} onClick={markHolds}>
            Mark as Tentative
          </button>
          <p className="share-hint">
            Marking as tentative flags {team ? team.name : 'the team'}&rsquo;s offered dates on the calendar to
            prevent overlapping tournament requests.
          </p>
        </div>

        {flash && <div className="flash">{flash}</div>}
      </div>
    </div>
  )
}
