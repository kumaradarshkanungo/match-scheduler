import { useState } from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import { AppHeader } from '../components/AppHeader.jsx'
import { TeamAvatar } from '../components/TeamAvatar.jsx'
import { useStoreCtx } from '../context/StoreContext.jsx'
import { useMatchModal } from '../context/MatchModalContext.jsx'
import { shortLabel, slotLabel, todayISO } from '../lib/schedule.js'

// Screen 3: Teams & Tournaments Hub. Teams are linked from Settings → CricHeroes
// Teams; tapping one opens its detail screen. Tournaments open a full edit page.
export function TeamsPage() {
  const { auth, store: s } = useStoreCtx()
  const { teams, tournaments, matches, store } = s
  const { openNew } = useMatchModal()
  const navigate = useNavigate()
  const location = useLocation()
  // Land on the tab requested by the caller (e.g. returning from a tournament).
  const [tab, setTab] = useState(() => (location.state?.tab === 'tours' ? 'tours' : 'teams'))

  // Teams come from CricHeroes, so only Tournaments offers a manual "+".
  const addRight = tab === 'tours' ? (
    <button className="head-add" aria-label="Add tournament" onClick={() => navigate('/tournaments/new')}>+</button>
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
                onOpen={() => navigate(`/teams/${team.id}`)}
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
            {(() => {
              const activeTours = tournaments.filter(t => !t.completed)
              const doneTours = tournaments.filter(t => t.completed)
              return (
                <>
                  {activeTours.length > 0 && <h3 className="list-head">Active ({activeTours.length})</h3>}
                  {activeTours.map(tour => (
                    <TournamentCard key={tour.id} tour={tour} teams={teams} onEdit={() => navigate(`/tournaments/${tour.id}`)} />
                  ))}
                  <button className="add-tile" onClick={() => navigate('/tournaments/new')}>+ Add New Tournament</button>
                  {doneTours.length > 0 && (
                    <>
                      <h3 className="list-head">Completed ({doneTours.length})</h3>
                      {doneTours.map(tour => (
                        <TournamentCard key={tour.id} tour={tour} teams={teams} done onEdit={() => navigate(`/tournaments/${tour.id}`)} />
                      ))}
                    </>
                  )}
                </>
              )
            })()}
          </>
        )}
      </div>
    </div>
  )
}

function TeamCard({ team, store, tournaments, matches, onOpen, onAddMatch }) {
  const active = tournaments.filter(t => (t.teamIds || []).includes(team.id) && !t.completed)
  const next = matches
    .filter(m => m.teamId === team.id && m.date >= todayISO())
    .sort((a, b) => (a.date < b.date ? -1 : 1))[0]
  const nextTour = next && tournaments.find(t => t.id === next.tournamentId)
  const count = team.playerCount || (team.players || []).length

  return (
    <article className="team-card" onClick={onOpen}>
      <div className="team-top">
        <TeamAvatar team={team} />
        <div className="team-id">
          <h3 className="team-name">{team.name || 'Untitled team'}</h3>
          <p className="team-sub">{count ? `${count} players` : 'No players synced yet'}</p>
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

function TournamentCard({ tour, teams, onEdit, done }) {
  const enrolled = teams.filter(t => (tour.teamIds || []).includes(t.id))
  const fmt = `T${tour.overs || 30} ${tour.ball === 'red' ? 'Red' : 'White'} Ball`
  return (
    <article className={`tour-card ${done ? 'is-done' : ''}`} onClick={onEdit}>
      <div className="tour-top">
        <span className="tour-dot" style={{ background: tour.color }} />
        <h3 className="tour-name">{tour.name || 'Untitled tournament'}</h3>
        {done && <span className="tag tag-done">Completed</span>}
        <span className="team-chevron" aria-hidden>›</span>
      </div>
      <p className="tour-fmt">{fmt}{tour.groundName ? ` · ${tour.groundName}` : ''}</p>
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
