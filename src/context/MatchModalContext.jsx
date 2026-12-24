import { createContext, useCallback, useContext } from 'react'
import { useNavigate } from 'react-router-dom'

// Match editing lives on a full page (/match/:id) now, not a modal — so we can
// show lineup selection + "am I playing" alongside the edit fields. This context
// keeps the familiar openNew/openEdit API (used across the app) but navigates.
const MatchModalContext = createContext(null)

export function MatchModalProvider({ children }) {
  const navigate = useNavigate()
  const openNew = useCallback((initial = null) => navigate('/match/new', { state: initial || {} }), [navigate])
  const openEdit = useCallback(match => navigate(`/match/${match.id}`), [navigate])
  return (
    <MatchModalContext.Provider value={{ openNew, openEdit }}>
      {children}
    </MatchModalContext.Provider>
  )
}

export function useMatchModal() {
  const ctx = useContext(MatchModalContext)
  if (!ctx) throw new Error('useMatchModal must be used within MatchModalProvider')
  return ctx
}
