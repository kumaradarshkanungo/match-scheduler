import { createContext, useCallback, useContext, useState } from 'react'
import { MatchModal } from '../components/MatchModal.jsx'

// Lets any page open the Add/Edit Match modal (the one shared modal lives here,
// rendered once at the app root). openNew(initial) prefills a blank form (e.g.
// with a chosen date); openEdit(match) edits an existing fixture.
const MatchModalContext = createContext(null)

export function MatchModalProvider({ children }) {
  const [state, setState] = useState({ open: false, match: null, initial: null })

  const openNew = useCallback((initial = null) => setState({ open: true, match: null, initial }), [])
  const openEdit = useCallback(match => setState({ open: true, match, initial: null }), [])
  const close = useCallback(() => setState(s => ({ ...s, open: false })), [])

  return (
    <MatchModalContext.Provider value={{ openNew, openEdit }}>
      {children}
      <MatchModal open={state.open} match={state.match} initial={state.initial} onClose={close} />
    </MatchModalContext.Provider>
  )
}

export function useMatchModal() {
  const ctx = useContext(MatchModalContext)
  if (!ctx) throw new Error('useMatchModal must be used within MatchModalProvider')
  return ctx
}
