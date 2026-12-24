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
  monthSpanLabel,
  shortLabel,
  matchTimeRange,
  resolveMatchFormat,
} from '../lib/schedule.js'

// How far ahead the dashboard looks — roughly 2.5 months of weekends.
const WEEKS_AHEAD = 10

// Screen 1: Master Availability Dashboard. A weekend-only calendar grid with
// instant filters (All Teams / My matches / each team) and color-coded status
// pills per day.
export function Dashboard() {
  const { auth, store: s } = useStoreCtx()
  const { teams, tournamentsById, matches } = s
  const { openNew, openEdit } = useMatchModal()
  const [filter, setFilter] = useState(null) // null = All, 'mine' = my matches, else teamId

  const isoDays = useMemo(() => weekendDaysAhead(WEEKS_AHEAD), [])
  const weekends = useMemo(() => groupWeekends(isoDays), [isoDays])
  const span = useMemo(() => monthSpanLabel(isoDays), [isoDays])

  // Matches on a given day under the active filter.
  function dayMatchesFor(iso) {
    if (filter === 'mine') return matchesOn(matches, iso).filter(m => m.imPlaying)
    return matchesOn(matches, iso, filter) // filter = teamId or null (all)
  }

  const tally = useMemo(() => {
    const t = { free: 0, partial: 0, busy: 0, tentative: 0 }
    for (const iso of isoDays) t[dayStatus(dayMatchesFor(iso))] += 1
    return t
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [matches, isoDays, filter])

  const addInitial = iso => ({ date: iso, teamId: filter && filter !== 'mine' ? filter : '' })

  return (
    <div className="page">
      <AppHeader auth={auth} brand title="Maidan" subtitle={`Weekend Availability · ${span}`} />

      {/* Filter chips */}
      <div className="filter-row" role="tablist" aria-label="Team filter">
        <button className={`chip ${filter === null ? 'active' : ''}`} onClick={() => setFilter(null)}>
          All Teams
        </button>
        <button className={`chip chip-mine ${filter === 'mine' ? 'active' : ''}`} onClick={() => setFilter('mine')}>
          My matches
        </button>
        {teams.map(t => (
          <button
            key={t.id}
            className={`chip ${filter === t.id ? 'active' : ''}`}
            onClick={() => setFilter(t.id)}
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
              const dayMatches = dayMatchesFor(iso)
              const status = dayStatus(dayMatches)
              return (
                <article key={iso} className={`day-card day-${status}`}>
                  <header className="day-head">
                    <span className="day-date">{shortLabel(iso)}</span>
                    <StatusPill status={status} />
                  </header>

                  {dayMatches.length === 0 ? (
                    <button className="day-empty" onClick={() => openNew(addInitial(iso))}>
                      {filter === 'mine' ? 'Not playing this day' : 'No matches scheduled · Fully Available'}
                      <span className="day-add">+ Add fixture</span>
                    </button>
                  ) : (
                    <ul className="match-list">
                      {dayMatches.map(m => {
                        const tour = tournamentsById[m.tournamentId]
                        const team = teams.find(t => t.id === m.teamId)
                        const fmt = resolveMatchFormat(m, team, tour)
                        return (
                          <li key={m.id}>
                            <button className="match-row" onClick={() => openEdit(m)}>
                              <span className="match-dot" style={{ background: tour?.color || team?.color || '#94a3b8' }} />
                              <span className="match-main">
                                <span className="match-title">
                                  {team?.name}
                                  {m.opponent && <span className="match-vs"> vs {m.opponent}</span>}
                                  {m.status === 'tentative' && <span className="tag tag-tentative">Tentative</span>}
                                  {m.imPlaying && <span className="tag tag-mine">Playing</span>}
                                </span>
                                <span className="match-meta">
                                  {matchTimeRange(m, fmt.durationHours)}
                                  {m.venue && ` · ${m.venue}`}
                                </span>
                                {tour && <span className="match-tour">{tour.name} · {fmt.formatLabel}</span>}
                                {m.notes && <span className="match-note">{m.notes}</span>}
                              </span>
                            </button>
                          </li>
                        )
                      })}
                      <li>
                        <button className="match-add" onClick={() => openNew(addInitial(iso))}>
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
          <p className="empty-note">Link a team in <strong>Settings → CricHeroes Teams</strong> to start scheduling fixtures.</p>
        )}
      </div>
    </div>
  )
}
