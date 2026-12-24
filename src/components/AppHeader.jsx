import { ProfileMenu } from './ProfileMenu.jsx'

// Sticky top app bar used by every page. Two modes:
//   • brand   — logo + "Maidan" + optional subtitle (the dashboard).
//   • titled  — a back chevron (optional) + page title (inner screens).
// The profile menu (avatar → sign out) shows on the right whenever signed in.
export function AppHeader({ auth, brand, title, subtitle, onBack, right }) {
  const signedIn = auth?.configured && !!auth?.user
  return (
    <header className="app-head">
      <div className="app-head-left">
        {onBack && (
          <button type="button" className="icon-ghost back-btn" aria-label="Back" onClick={onBack}>
            ‹
          </button>
        )}
        {brand && <img className="head-logo" src="logo.svg" alt="" />}
        <div className="head-titles">
          <h1 className="head-title">{title}</h1>
          {subtitle && <div className="head-sub">{subtitle}</div>}
        </div>
      </div>
      <div className="app-head-right">
        {right}
        {signedIn && <ProfileMenu auth={auth} />}
      </div>
    </header>
  )
}
