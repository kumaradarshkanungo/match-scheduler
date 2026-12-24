import { useMemo, useState } from 'react'
import { AppHeader } from '../components/AppHeader.jsx'
import { StatusPill } from '../components/StatusPill.jsx'
import { useStoreCtx } from '../context/StoreContext.jsx'
import { useMatchModal } from '../context/MatchModalContext.jsx'
import {
  weekendDaysAhead,
  groupWeekends,
  matchesOn,
  dayStatus,
  statusTally,
  monthSpanLabel,
  shortLabel,
  slotTime,
  slotLabel,
} from '../lib/schedule.js'

// How far ahead the dashboard looks — roughly 2.5 months of weekends.
const WEEKS_AHEAD = 10

// Screen 1: Master Availability Dashboard. A weekend-only calendar grid with
// instant team filters and color-coded status pills per day.
export function Dashboard() {
  const { auth, store: s } = useStoreCtx()
  const { teams, tournamentsById, matches } = s
  const { openNew, openEdit } = useMatchModal()
  const [teamId, setTeamId] = useState(null) // null = All Teams

  const isoDays = useMemo(() => weekendDaysAhead(WEEKS_AHEAD), [])
  const weekends = useMemo(() => groupWeekends(isoDays), [isoDays])
  const tally = useMemo(() => statusTally(matches, isoDays, teamId), [matches, isoDays, teamId])
  const span = useMemo(() => monthSpanLabel(isoDays), [isoDays])

  return (
    <div className="page">
      <AppHeader auth={auth} brand title="Maidan" subtitle={`Weekend Availability · ${span}`} />

      {/* Team filter chips */}
      <div className="filter-row" role="tablist" aria-label="Team filter">
        <button
          className={`chip ${teamId === null ? 'active' : ''}`}
          onClick={() => setTeamId(null)}
        >
          All Teams
        </button>
        {teams.map(t => (
          <button
            key={t.id}
            className={`chip ${teamId === t.id ? 'active' : ''}`}
            onClick={() => setTeamId(t.id)}
            style={{ '--chip': t.color }}
          >
            {t.name}
          </button>
        ))}
      </div>

      <div className="page-body">
        <div className="grid-head">
          <h2>Weekend Calendar Grid</h2>
          <p className="tally">
            Free: {tally.free} · Partial: {tally.partial} · Busy: {tally.busy} · Tentative: {tally.tentative}
          </p>
        </div>

        {weekends.map(wk => (
          <section key={wk.days[0]} className="weekend">
            <h3 className="weekend-head">Weekend {wk.index}: {wk.range}</h3>
            {wk.days.map(iso => {
              const dayMatches = matchesOn(matches, iso, teamId)
              const status = dayStatus(dayMatches)
              return (
                <article key={iso} className={`day-card day-${status}`}>
                  <header className="day-head">
                    <span className="day-date">{shortLabel(iso)}</span>
                    <StatusPill status={status} />
                  </header>

                  {dayMatches.length === 0 ? (
                    <button className="day-empty" onClick={() => openNew({ date: iso, teamId: teamId || '' })}>
                      No matches scheduled · Fully Available
                      <span className="day-add">+ Add fixture</span>
                    </button>
                  ) : (
                    <ul className="match-list">
                      {dayMatches.map(m => {
                        const tour = tournamentsById[m.tournamentId]
                        const team = teams.find(t => t.id === m.teamId)
                        return (
                          <li key={m.id}>
                            <button className="match-row" onClick={() => openEdit(m)}>
                              <span className="match-dot" style={{ background: tour?.color || team?.color || '#94a3b8' }} />
                              <span className="match-main">
                                <span className="match-title">
                                  {team?.name}
                                  {m.opponent && <span className="match-vs"> vs {m.opponent}</span>}
                                  {m.status === 'tentative' && <span className="tag tag-tentative">Tentative</span>}
                                </span>
                                <span className="match-meta">
                                  {slotLabel(m.slot)} · {slotTime(m.slot)}
                                  {m.venue && ` · ${m.venue}`}
                                </span>
                                {tour && <span className="match-tour">{tour.name}</span>}
                                {m.notes && <span className="match-note">{m.notes}</span>}
                              </span>
                            </button>
                          </li>
                        )
                      })}
                      <li>
                        <button className="match-add" onClick={() => openNew({ date: iso, teamId: teamId || '' })}>
                          + Add another fixture
                        </button>
                      </li>
                    </ul>
                  )}
                </article>
              )
            })}
          </section>
        ))}

        {!teams.length && (
          <p className="empty-note">Add a team on the <strong>Teams</strong> tab to start scheduling fixtures.</p>
        )}
      </div>
    </div>
  )
}
