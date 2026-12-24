// Team avatar: shows the CricHeroes team logo when available, else a colored
// initial. Used on team cards and the team detail header.
export function TeamAvatar({ team, size = 44, radius = 12 }) {
  const initial = (team?.name || '?').trim().charAt(0).toUpperCase()
  const style = { width: size, height: size, borderRadius: radius }
  if (team?.logoUrl) {
    return (
      <img
        className="team-avatar-img"
        src={team.logoUrl}
        alt=""
        referrerPolicy="no-referrer"
        style={style}
      />
    )
  }
  return (
    <span className="team-avatar" style={{ ...style, backgroundColor: team?.color }}>
      {initial}
    </span>
  )
}

// Round player photo (CricHeroes), with an initial fallback.
export function PlayerAvatar({ player, size = 40 }) {
  const initial = (player?.name || '?').trim().charAt(0).toUpperCase()
  const style = { width: size, height: size }
  if (player?.photo) {
    return <img className="player-avatar-img" src={player.photo} alt="" referrerPolicy="no-referrer" style={style} />
  }
  return <span className="player-avatar-fallback" style={style}>{initial}</span>
}
