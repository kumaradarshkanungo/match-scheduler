// Login screen shown when Supabase is configured but the user isn't signed in.
export function Login({ onGoogle }) {
  return (
    <div className="login-screen">
      <div className="login-card">
        <img className="login-logo" src="logo.svg" alt="" />
        <h1>Maidan</h1>
        <p className="login-sub">Weekend Cricket Scheduler</p>
        <p>Sign in to sync your teams, tournaments and weekend fixtures across devices.</p>
        <button className="google-btn" onClick={onGoogle}>
          <span className="g-logo" aria-hidden>G</span>
          Sign in with Google
        </button>
        <p className="hint">Your schedule is stored privately in your own account.</p>
      </div>
    </div>
  )
}
