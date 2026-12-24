import React from 'react'
import ReactDOM from 'react-dom/client'
import { createHashRouter, RouterProvider, Navigate } from 'react-router-dom'
import App from './App.jsx'
import { Dashboard } from './pages/Dashboard.jsx'
import { SharePage } from './pages/SharePage.jsx'
import { TeamsPage } from './pages/TeamsPage.jsx'
import { TeamDetailPage } from './pages/TeamDetailPage.jsx'
import { MatchDetailPage } from './pages/MatchDetailPage.jsx'
import { TournamentDetailPage } from './pages/TournamentDetailPage.jsx'
import { TournamentViewPage } from './pages/TournamentViewPage.jsx'
import { SettingsPage } from './pages/SettingsPage.jsx'
import { StoreProvider } from './context/StoreContext.jsx'
import './styles.css'

// HashRouter (URLs like /#/share) so the app works on any static host without
// server-side rewrite rules — refreshing a deep link never 404s.
const router = createHashRouter([
  {
    path: '/',
    element: <App />,
    children: [
      { index: true, element: <Dashboard /> },
      { path: 'share', element: <SharePage /> },
      { path: 'teams', element: <TeamsPage /> },
      { path: 'teams/:teamId', element: <TeamDetailPage /> },
      { path: 'match/:matchId', element: <MatchDetailPage /> },
      { path: 'tournaments/new', element: <TournamentDetailPage /> },
      { path: 'tournaments/:tourId/edit', element: <TournamentDetailPage /> },
      { path: 'tournaments/:tourId', element: <TournamentViewPage /> },
      { path: 'settings', element: <SettingsPage /> },
      { path: '*', element: <Navigate to="/" replace /> },
    ],
  },
])

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <StoreProvider>
      <RouterProvider router={router} />
    </StoreProvider>
  </React.StrictMode>
)
