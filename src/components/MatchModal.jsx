import { useEffect, useMemo, useState } from 'react'
import { Modal } from './Modal.jsx'
import { useStoreCtx } from '../context/StoreContext.jsx'
import { SLOTS, bufferConflict, isWeekend, longLabel, slotLabel } from '../lib/schedule.js'

// Add / Edit Match modal (PDF screen 4). Streamlined fixture entry: team,
// tournament, date, time slot, ground/venue, opponent, Confirmed/Tentative
// toggle and notes — plus a live buffer alert if the fixture sits within ~2h of
// another for the same team that day.
const EMPTY = {
  teamId: '', tournamentId: '', date: '', slot: 'morning',
  venue: '', opponent: '', status: 'confirmed', notes: '',
}

export function MatchModal({ open, match, initial, onClose }) {
  const { store: s } = useStoreCtx()
  const { teams, tournaments, matches, addMatch, updateMatch, deleteMatch } = s
  const editing = Boolean(match)
  const [form, setForm] = useState(EMPTY)

  // Seed the form whenever the modal opens (from an existing match, caller
  // defaults, or blanks), defaulting the team to the first one for convenience.
  useEffect(() => {
    if (!open) return
    if (match) setForm({ ...EMPTY, ...match })
    else setForm({ ...EMPTY, teamId: teams[0]?.id || '', ...(initial || {}) })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, match])

  const set = (patch) => setForm(f => ({ ...f, ...patch }))

  // Tournaments available for the chosen team (plus a blank "none"). Falls back
  // to all tournaments when no team is selected yet.
  const tourOptions = useMemo(() => {
    if (!form.teamId) return tournaments
    return tournaments.filter(t => (t.teamIds || []).includes(form.teamId))
  }, [tournaments, form.teamId])

  // Live buffer conflict for the current selection.
  const conflict = useMemo(() => {
    if (!form.teamId || !form.date) return null
    return bufferConflict(matches, {
      teamId: form.teamId,
      date: form.date,
      slot: form.slot,
      excludeId: match?.id,
    })
  }, [matches, form.teamId, form.date, form.slot, match])

  const dateIsWeekend = form.date ? isWeekend(form.date) : true

  function save() {
    const payload = {
      teamId: form.teamId,
      tournamentId: form.tournamentId,
      date: form.date,
      slot: form.slot,
      venue: form.venue.trim(),
      opponent: form.opponent.trim(),
      status: form.status,
      notes: form.notes.trim(),
    }
    if (editing) updateMatch(match.id, payload)
    else addMatch(payload)
    onClose()
  }

  function remove() {
    if (match) deleteMatch(match.id)
    onClose()
  }

  const canSave = form.teamId && form.date && dateIsWeekend

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editing ? 'Edit Match' : 'Add Match'}
      footer={
        <div className="match-foot">
          <button className="btn btn-primary" disabled={!canSave} onClick={save}>
            {editing ? 'Save Changes' : 'Save Match'}
          </button>
          {editing ? (
            <button className="btn btn-danger-ghost" onClick={remove}>Delete Match</button>
          ) : (
            <button className="btn btn-ghost" onClick={onClose}>Cancel</button>
          )}
        </div>
      }
    >
      <div className="form">
        <label className="field">
          <span className="field-label">Team</span>
          <select className="select" value={form.teamId} onChange={e => set({ teamId: e.target.value, tournamentId: '' })}>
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
          <input
            className="input"
            type="date"
            value={form.date}
            onChange={e => set({ date: e.target.value })}
          />
          {form.date && !dateIsWeekend && (
            <span className="field-warn">Maidan only schedules Saturdays &amp; Sundays — pick a weekend day.</span>
          )}
          {form.date && dateIsWeekend && <span className="field-hint">{longLabel(form.date)}</span>}
        </label>

        <div className="field">
          <span className="field-label">Time Slot</span>
          <div className="slot-row">
            {SLOTS.map(slot => (
              <button
                key={slot.id}
                type="button"
                className={`slot-chip ${form.slot === slot.id ? 'active' : ''}`}
                onClick={() => set({ slot: slot.id })}
              >
                <span className="slot-chip-label">{slot.label}</span>
                <span className="slot-chip-time">{slot.time}</span>
              </button>
            ))}
          </div>
        </div>

        {conflict && (
          <div className="buffer-alert" role="alert">
            <strong>Buffer alert:</strong> less than 2 hrs from another fixture — this team already has a{' '}
            {slotLabel(conflict.slot).toLowerCase()} match ({conflict.opponent || 'TBD'}) on this day. Allow travel/turnaround time.
          </div>
        )}

        <label className="field">
          <span className="field-label">Ground / Venue</span>
          <input
            className="input"
            type="text"
            placeholder="e.g. Greenfield Cricket Arena"
            value={form.venue}
            onChange={e => set({ venue: e.target.value })}
          />
        </label>

        <label className="field">
          <span className="field-label">Opponent</span>
          <input
            className="input"
            type="text"
            placeholder="e.g. Tech Strikers"
            value={form.opponent}
            onChange={e => set({ opponent: e.target.value })}
          />
        </label>

        <div className="field">
          <span className="field-label">Match Status</span>
          <div className="toggle-row">
            <button
              type="button"
              className={`toggle-btn ${form.status === 'confirmed' ? 'active confirmed' : ''}`}
              onClick={() => set({ status: 'confirmed' })}
            >
              Confirmed
            </button>
            <button
              type="button"
              className={`toggle-btn ${form.status === 'tentative' ? 'active tentative' : ''}`}
              onClick={() => set({ status: 'tentative' })}
            >
              Tentative
            </button>
          </div>
        </div>

        <label className="field">
          <span className="field-label">Notes (optional)</span>
          <input
            className="input"
            type="text"
            placeholder="Add match notes or pitch number…"
            value={form.notes}
            onChange={e => set({ notes: e.target.value })}
          />
        </label>
      </div>
    </Modal>
  )
}
