import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  loadStore,
  saveStore,
  normalizeStore,
  emptyStore,
  snapshotStore,
  uid,
  TEAM_COLORS,
  parseCricheroesTeamUrl,
  humanizeSlug,
} from '../lib/storage.js'
import {
  mergeCricheroesIntoStore,
  upsertTeamDetails,
} from '../../supabase/functions/_shared/cricheroes.js'
import { fetchRemoteStore, saveRemoteStore } from '../lib/remoteStore.js'
import { supabase } from '../lib/supabase.js'

// Central state hook. Holds the whole store, persists to localStorage on every
// change, and (when a userId is provided) syncs to Supabase with debounce.
// Mirrors the Budget Tracker store-hook structure (pull-once, debounced push,
// hydration gate) so the sync behaviour is identical and battle-tested.
export function useScheduleStore(userId) {
  const [store, setStore] = useState(loadStore)
  const [syncState, setSyncState] = useState('idle') // idle | loading | saving | saved | error
  const [syncError, setSyncError] = useState('')
  const saveTimer = useRef(null)
  const hydratedFor = useRef(null)
  const hydrationDone = useRef(false)
  const storeRef = useRef(store)
  storeRef.current = store

  // Reset hydration state as soon as the user changes so the persist effect
  // can't write stale/seed data before the remote pull resolves.
  if (hydratedFor.current !== userId) {
    hydrationDone.current = false
  }

  // ---- Pull remote store once when a user signs in ----------------------
  useEffect(() => {
    if (!supabase || !userId) {
      hydrationDone.current = true
      return
    }
    if (hydratedFor.current === userId) return
    hydratedFor.current = userId
    let cancelled = false
    setSyncState('loading')
    fetchRemoteStore(userId)
      .then(remote => {
        if (cancelled) return
        if (remote?.store && Object.keys(remote.store).length) {
          // Remote wins on first load (multi-device authority lives in the cloud).
          setStore(normalizeStore(remote.store))
        } else {
          // No remote row yet — a brand-new account starts EMPTY. The user adds
          // their own teams/tournaments/fixtures from the Teams tab (we don't
          // seed demo data into a real account). Persist the empty baseline.
          const fresh = emptyStore()
          setStore(fresh)
          saveRemoteStore(userId, fresh).catch(() => {})
        }
        hydrationDone.current = true
        setSyncState('saved')
      })
      .catch(err => {
        if (cancelled) return
        hydrationDone.current = true
        setSyncError(err?.message || 'Unknown error')
        setSyncState('error')
      })
    return () => {
      cancelled = true
    }
  }, [userId])

  useEffect(() => {
    if (!userId) hydratedFor.current = null
  }, [userId])

  // ---- Persist: localStorage immediately, remote debounced --------------
  useEffect(() => {
    saveStore(store)
    if (!supabase || !userId) return
    if (!hydrationDone.current) return
    if (saveTimer.current) clearTimeout(saveTimer.current)
    setSyncState('saving')
    saveTimer.current = setTimeout(() => {
      saveRemoteStore(userId, store)
        .then(() => {
          setSyncError('')
          setSyncState('saved')
        })
        .catch(err => {
          setSyncError(err?.message || 'Unknown error')
          setSyncState('error')
        })
    }, 800)
    return () => saveTimer.current && clearTimeout(saveTimer.current)
  }, [store, userId])

  // ---- Teams -------------------------------------------------------------
  const addTeam = useCallback((data = {}) => {
    setStore(prev => {
      const color = TEAM_COLORS[(prev.teams?.length || 0) % TEAM_COLORS.length]
      const team = {
        id: uid('team'),
        name: '',
        club: '',
        color,
        playerCount: 0,
        roster: [],
        ...data,
      }
      return { ...prev, teams: [...(prev.teams || []), team] }
    })
  }, [])

  const updateTeam = useCallback((id, patch) => {
    setStore(prev => ({
      ...prev,
      teams: (prev.teams || []).map(t => (t.id === id ? { ...t, ...patch } : t)),
    }))
  }, [])

  // Delete a team and every match / tournament link that references it.
  const deleteTeam = useCallback(id => {
    setStore(prev => ({
      ...prev,
      teams: (prev.teams || []).filter(t => t.id !== id),
      matches: (prev.matches || []).filter(m => m.teamId !== id),
      tournaments: (prev.tournaments || []).map(t => ({
        ...t,
        teamIds: (t.teamIds || []).filter(tid => tid !== id),
      })),
    }))
  }, [])

  // ---- Tournaments -------------------------------------------------------
  const addTournament = useCallback((data = {}) => {
    setStore(prev => {
      const color = TEAM_COLORS[((prev.tournaments?.length || 0) + 2) % TEAM_COLORS.length]
      const tour = { id: uid('tour'), name: '', color, teamIds: [], ...data }
      return { ...prev, tournaments: [...(prev.tournaments || []), tour] }
    })
  }, [])

  const updateTournament = useCallback((id, patch) => {
    setStore(prev => ({
      ...prev,
      tournaments: (prev.tournaments || []).map(t => (t.id === id ? { ...t, ...patch } : t)),
    }))
  }, [])

  const deleteTournament = useCallback(id => {
    setStore(prev => ({
      ...prev,
      tournaments: (prev.tournaments || []).filter(t => t.id !== id),
      matches: (prev.matches || []).map(m =>
        m.tournamentId === id ? { ...m, tournamentId: '' } : m
      ),
    }))
  }, [])

  // ---- Matches -----------------------------------------------------------
  const addMatch = useCallback((data = {}) => {
    const id = uid('m')
    setStore(prev => {
      const match = {
        id,
        teamId: '',
        tournamentId: '',
        opponent: '',
        date: '',
        slot: 'morning',
        venue: '',
        status: 'confirmed',
        notes: '',
        ...data,
      }
      return { ...prev, matches: [...(prev.matches || []), match] }
    })
    return id
  }, [])

  const updateMatch = useCallback((id, patch) => {
    setStore(prev => ({
      ...prev,
      matches: (prev.matches || []).map(m => (m.id === id ? { ...m, ...patch } : m)),
    }))
  }, [])

  const deleteMatch = useCallback(id => {
    setStore(prev => ({
      ...prev,
      matches: (prev.matches || []).filter(m => m.id !== id),
    }))
  }, [])

  // Create tentative holds for a team across a set of ISO dates (used by Share →
  // "Mark as Tentative"). Skips dates that already have a hold/fixture in the
  // target slot so it never double-books. Returns the number of holds created.
  const markTentative = useCallback((teamId, isoDates, slot = 'morning', tournamentId = '') => {
    let created = 0
    setStore(prev => {
      const existing = prev.matches || []
      const added = []
      for (const date of isoDates) {
        const clash = existing.some(m => m.teamId === teamId && m.date === date && m.slot === slot)
        if (clash) continue
        added.push({
          id: uid('m'),
          teamId,
          tournamentId,
          opponent: 'Offered slot',
          date,
          slot,
          venue: '',
          status: 'tentative',
          notes: 'Offered to tournament organizer — awaiting confirmation.',
        })
      }
      created = added.length
      if (!added.length) return prev
      return { ...prev, matches: [...existing, ...added] }
    })
    return created
  }, [])

  // ---- Settings ----------------------------------------------------------
  const updateSettings = useCallback(patch => {
    setStore(prev => ({ ...prev, settings: { ...(prev.settings || {}), ...patch } }))
  }, [])

  // ---- CricHeroes linked teams -------------------------------------------
  // You link a CricHeroes team by pasting its URL. Each link lives in
  // settings.cricheroes.teams = [{ teamId, slug, url, maidanTeamId }] so the
  // scheduled Edge Function can, per team, pull the squad + fixtures server-side
  // (browsers can't, due to CORS) and enrich the mapped Maidan team. Linking
  // creates the Maidan team shell immediately; the sync fills in the real name,
  // logo, players and fixtures.
  const addCricheroesTeam = useCallback(url => {
    const parsed = parseCricheroesTeamUrl(url)
    if (!parsed) return { ok: false, error: 'Paste a CricHeroes team URL (…/team-profile/<id>/<name>).' }
    const links = storeRef.current.settings?.cricheroes?.teams || []
    if (links.some(l => l.teamId === parsed.teamId)) return { ok: false, error: 'That team is already linked.' }
    const maidanTeamId = uid('team')
    const link = { teamId: parsed.teamId, slug: parsed.slug, url: String(url).trim(), maidanTeamId }
    setStore(prev => {
      const existing = prev.settings?.cricheroes?.teams || []
      const color = TEAM_COLORS[(prev.teams?.length || 0) % TEAM_COLORS.length]
      const team = {
        id: maidanTeamId, name: humanizeSlug(parsed.slug), club: '', color,
        playerCount: 0, roster: [], players: [], logoUrl: '',
        cricheroesTeamId: parsed.teamId, source: 'cricheroes',
      }
      return {
        ...prev,
        teams: [...(prev.teams || []), team],
        settings: {
          ...(prev.settings || {}),
          cricheroes: { ...(prev.settings?.cricheroes || {}), teams: [...existing, link] },
        },
      }
    })
    return { ok: true, link }
  }, [])

  // Unlink a CricHeroes team: drop the link, the mapped Maidan team, and its
  // synced matches (manual data for other teams is untouched).
  const removeCricheroesTeam = useCallback(teamId => {
    setStore(prev => {
      const links = prev.settings?.cricheroes?.teams || []
      const link = links.find(l => l.teamId === teamId)
      const maidanTeamId = link?.maidanTeamId
      return {
        ...prev,
        teams: (prev.teams || []).filter(t => t.id !== maidanTeamId),
        matches: (prev.matches || []).filter(m => m.teamId !== maidanTeamId),
        tournaments: (prev.tournaments || []).map(t => ({
          ...t, teamIds: (t.teamIds || []).filter(id => id !== maidanTeamId),
        })),
        settings: {
          ...(prev.settings || {}),
          cricheroes: { ...(prev.settings?.cricheroes || {}), teams: links.filter(l => l.teamId !== teamId) },
        },
      }
    })
  }, [])

  const [syncingCricheroes, setSyncingCricheroes] = useState(false)
  const syncCricheroesNow = useCallback(async (linksArg) => {
    if (!supabase || !userId) {
      return { ok: false, error: 'Sign in to sync (CricHeroes sync runs on the server).' }
    }
    const links = (Array.isArray(linksArg) && linksArg.length)
      ? linksArg
      : (storeRef.current.settings?.cricheroes?.teams || [])
    if (!links.length) return { ok: false, error: 'Link a CricHeroes team first.' }
    setSyncingCricheroes(true)
    try {
      // The Edge Function only FETCHES + PARSES (browsers can't, due to CORS) and
      // returns the data. We merge it into the store here, so the browser is the
      // single writer — no race with a server-side DB write.
      const { data, error } = await supabase.functions.invoke('sync-cricheroes', {
        body: { collect: true, links },
      })
      if (error) throw error
      if (data?.error) throw new Error(data.error)
      const collected = data?.collected || []
      let added = 0, updated = 0, failed = 0
      setStore(prev => {
        let working = prev
        for (const r of collected) {
          if (r.error || !r.maidanTeamId) { failed += 1; continue }
          working = upsertTeamDetails(working, r.maidanTeamId, {
            name: r.name, logo: r.logo, players: r.players, cricheroesTeamId: r.teamId, ballType: r.ballType,
          })
          const merged = mergeCricheroesIntoStore(working, r.fixtures || [], r.maidanTeamId, uid)
          working = merged.store
          added += merged.added; updated += merged.updated
        }
        return {
          ...working,
          settings: {
            ...(working.settings || {}),
            cricheroes: {
              ...(working.settings?.cricheroes || {}),
              lastSyncedAt: new Date().toISOString(),
              lastResult: { added, updated, failed, teams: collected.length },
            },
          },
        }
      })
      return { ok: true, added, updated, failed, teams: collected.length }
    } catch (e) {
      return { ok: false, error: e?.message || 'Sync failed' }
    } finally {
      setSyncingCricheroes(false)
    }
  }, [userId])

  // ---- Backup / restore --------------------------------------------------
  const exportJSON = useCallback(() => JSON.stringify(store, null, 2), [store])
  const importJSON = useCallback(text => {
    const parsed = JSON.parse(text)
    if (!parsed || typeof parsed !== 'object') throw new Error('Invalid backup file')
    setStore(normalizeStore(parsed))
  }, [])
  const resetStore = useCallback(() => setStore(emptyStore()), [])
  const restoreStore = useCallback(snapshot => {
    if (snapshot) setStore(snapshotStore(snapshot))
  }, [])

  // ---- Derived lookups ---------------------------------------------------
  const teamsById = useMemo(
    () => Object.fromEntries((store.teams || []).map(t => [t.id, t])),
    [store.teams]
  )
  const tournamentsById = useMemo(
    () => Object.fromEntries((store.tournaments || []).map(t => [t.id, t])),
    [store.tournaments]
  )

  return {
    store,
    teams: store.teams || [],
    tournaments: store.tournaments || [],
    matches: store.matches || [],
    settings: store.settings || { shareWeeks: 8, sharePreference: 'any' },
    teamsById,
    tournamentsById,
    syncState,
    syncError,
    addTeam,
    updateTeam,
    deleteTeam,
    addTournament,
    updateTournament,
    deleteTournament,
    addMatch,
    updateMatch,
    deleteMatch,
    markTentative,
    updateSettings,
    addCricheroesTeam,
    removeCricheroesTeam,
    syncCricheroesNow,
    syncingCricheroes,
    exportJSON,
    importJSON,
    resetStore,
    restoreStore,
  }
}
