import { Outlet, useLocation } from 'react-router-dom'
import { useStoreCtx } from './context/StoreContext.jsx'
import { MatchModalProvider, useMatchModal } from './context/MatchModalContext.jsx'
import { BottomNav } from './components/BottomNav.jsx'
import { Login } from './components/Login.jsx'

// Floating action button → open a blank Add Match form. Hidden on Settings and
// the Share screen, which have their own primary actions.
function Fab() {
  const { openNew } = useMatchModal()
  const { pathname } = useLocation()
  if (pathname.startsWith('/settings') || pathname.startsWith('/share')) return null
  return (
    <button className="fab" aria-label="Add match" onClick={() => openNew()}>+</button>
  )
}

// Shared layout: auth gate + routed page (in <Outlet>) + bottom nav + FAB.
export default function App() {
  const { auth } = useStoreCtx()

  // Auth is only enforced when Supabase is configured.
  if (auth.configured) {
    if (auth.loading) return <div className="app center-msg">Loading…</div>
    if (!auth.user) return <Login onGoogle={auth.signInWithGoogle} />
  }

  return (
    <MatchModalProvider>
      <div className="app">
        <main className="app-main">
          <Outlet />
        </main>
        <Fab />
        <BottomNav />
      </div>
    </MatchModalProvider>
  )
}
