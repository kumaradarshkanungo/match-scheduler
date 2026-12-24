import { useMemo } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { AppHeader } from '../components/AppHeader.jsx'
import { useStoreCtx } from '../context/StoreContext.jsx'
import { resolveMatchFormat, matchTimeRange, shortLabel, dressCodeForBall, todayISO } from '../lib/schedule.js'

// Tournament view: details on top + every match in this tournament (across all
// teams), upcoming first then past. Edit opens the editor page.
export function TournamentViewPage() {
  const { tourId } = useParams()
  const navigate = useNavigate()
  const { auth, store: s } = useStoreCtx()
  const { tournaments, teams, matches, teamsById } = s

  const tour = tournaments.find(t => t.id === tourId)
  const enrolled = teams.filter(t => (tour?.teamIds || []).includes(t.id))

  const { upcoming, past } = useMemo(() => {
    const t = todayISO()
    const mine = matches.filter(m => m.tournamentId === tourId)
    const up = mine.filter(m => m.date && m.date >= t).sort((a, b) => (a.date < b.date ? -1 : 1))
    const pa = mine.filter(m => m.date && m.date < t).sort((a, b) => (a.date > b.date ? -1 : 1))
    return { upcoming: up, past: pa }
  }, [matches, tourId])

  if (!tour) {
    return (
      <div className="page">
        <AppHeader auth={auth} title="Tournament" onBack={() => navigate('/teams', { state: { tab: 'tours' } })} />
        <div className="page-body"><p className="empty-note">Tournament not found.</p></div>
      </div>
    )
  }

  const fmt = `T${tour.overs || 30} ${tour.ball === 'red' ? 'Red' : 'White'} Ball`

  function renderMatch(m) {
    const team = teamsById[m.teamId]
    const f = resolveMatchFormat(m, team, tour)
    const tentative = m.status === 'tentative'
    return (
      <li key={m.id}>
        <button className="tmatch-row" onClick={() => navigate(`/match/${m.id}`)}>
          <span className="tmatch-date">
            <span className="tmatch-day">{m.date ? shortLabel(m.date) : 'Date TBD'}</span>
            <span className="tmatch-slot">{matchTimeRange(m, f.durationHours)}</span>
          </span>
          <span className="tmatch-main">
            <span className="tmatch-opp">{team?.name || 'Team'}{m.opponent ? ` vs ${m.opponent}` : ''}</span>
            <span className="tmatch-meta">{m.venue || tour.groundName || ''}</span>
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
        title={tour.name || 'Tournament'}
        onBack={() => navigate('/teams', { state: { tab: 'tours' } })}
        right={<button className="head-add" aria-label="Edit tournament" onClick={() => navigate(`/tournaments/${tourId}/edit`)}>✎</button>}
      />

      <div className="page-body">
        {/* Details */}
        <section className="card">
          <div className="tour-top" style={{ marginBottom: 8 }}>
            <span className="tour-dot" style={{ background: tour.color }} />
            <h2 className="tour-name">{tour.name}</h2>
            {tour.completed && <span className="tag tag-done">Completed</span>}
          </div>
          <ul className="detail-rows">
            <li><span>Format</span><strong>{fmt}</strong></li>
            <li><span>Dress code</span><strong>{dressCodeForBall(tour.ball)}</strong></li>
            {tour.groundName && <li><span>Ground</span><strong>{tour.groundName}</strong></li>}
            {tour.matchFee && <li><span>Match fee</span><strong>₹{tour.matchFee}/-</strong></li>}
            {tour.locationUrl && <li><span>Location</span><a href={tour.locationUrl} target="_blank" rel="noopener noreferrer">Map link</a></li>}
          </ul>
          {enrolled.length > 0 && (
            <div className="tag-row" style={{ marginTop: 10 }}>
              {enrolled.map(t => <span key={t.id} className="tag" style={{ '--tag': t.color }}>{t.name}</span>)}
            </div>
          )}
        </section>

        <div className="detail-head"><h3>Upcoming matches</h3></div>
        {upcoming.length ? (
          <ul className="tmatch-list">{upcoming.map(renderMatch)}</ul>
        ) : (
          <p className="empty-note sm">No upcoming matches.</p>
        )}

        <div className="detail-head"><h3>Past &amp; completed</h3></div>
        {past.length ? (
          <ul className="tmatch-list">{past.map(renderMatch)}</ul>
        ) : (
          <p className="empty-note sm">No past matches found.</p>
        )}
      </div>
    </div>
  )
}
