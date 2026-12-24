// Supabase Edge Function: sync-cricheroes
// ---------------------------------------------------------------------------
// Pulls a user's upcoming fixtures from their CricHeroes team page and upserts
// them into their Maidan schedule (schedules.data JSONB). Runs two ways:
//
//   • Manually  — the browser calls supabase.functions.invoke('sync-cricheroes')
//     with the signed-in user's JWT. We sync just that user.
//   • Scheduled — pg_cron calls it with the service-role key and body
//     { "scheduled": true }. We sync every user who has configured CricHeroes.
//
// Config lives per user at data.settings.cricheroes = { teamUrl, maidanTeamId }.
// CricHeroes has no public API, so we parse their server-rendered matches page
// (see _shared/cricheroes.js). Best-effort, personal-use; their page can change.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import {
  parseTeamId,
  parseTeamSlug,
  teamMatchesUrl,
  teamMembersUrl,
  teamInfoFromMatchesHtml,
  parseTeamMembersHtml,
  cricheroesFixturesToMatches,
  mergeCricheroesIntoStore,
  upsertTeamDetails,
  majorityBallType,
  uid,
} from '../_shared/cricheroes.js'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const SERVICE_ROLE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36'

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, 'Content-Type': 'application/json' },
  })
}

async function fetchText(url: string) {
  const res = await fetch(url, { headers: { 'User-Agent': UA, 'Accept': 'text/html' } })
  if (!res.ok) throw new Error(`CricHeroes fetch ${res.status} for ${url}`)
  return res.text()
}

// Sync one user: for each linked CricHeroes team, pull its squad + fixtures and
// enrich the mapped Maidan team, then upsert everything back in one write.
async function syncUser(admin: ReturnType<typeof createClient>, userId: string) {
  const { data: row, error } = await admin
    .from('schedules').select('data').eq('user_id', userId).maybeSingle()
  if (error) throw error
  const store = (row?.data ?? {}) as Record<string, any>
  const cfg = store?.settings?.cricheroes

  // Collect team links (support the legacy single-team config too).
  let links: Array<{ teamId?: string; slug?: string; url?: string; maidanTeamId?: string }> =
    Array.isArray(cfg?.teams) ? cfg.teams : []
  if (!links.length && cfg?.teamUrl && cfg?.maidanTeamId) {
    links = [{ url: cfg.teamUrl, maidanTeamId: cfg.maidanTeamId }]
  }
  if (!links.length) return { userId, skipped: true, reason: 'no teams linked' }

  let working: Record<string, any> = store
  const perTeam: unknown[] = []

  for (const link of links) {
    const teamId = parseTeamId(link.teamId || link.url || '')
    if (!teamId || !link.maidanTeamId) { perTeam.push({ maidanTeamId: link.maidanTeamId, skipped: true }); continue }
    const slug = link.slug || parseTeamSlug(link.url || '') || 'team'
    try {
      const matchesHtml = await fetchText(teamMatchesUrl(teamId, slug))
      const info = teamInfoFromMatchesHtml(matchesHtml, teamId)
      // Squad is best-effort — a fetch failure here shouldn't block fixtures.
      let players: unknown[] = []
      try { players = parseTeamMembersHtml(await fetchText(teamMembersUrl(teamId, slug))) } catch { /* ignore */ }

      const fixtures = cricheroesFixturesToMatches(matchesHtml, teamId)
      working = upsertTeamDetails(working, link.maidanTeamId, {
        name: info.name, logo: info.logo, players, cricheroesTeamId: teamId, ballType: majorityBallType(fixtures),
      })
      const merged = mergeCricheroesIntoStore(working, fixtures, link.maidanTeamId, uid)
      working = merged.store
      perTeam.push({ teamId, maidanTeamId: link.maidanTeamId, name: info.name, players: players.length, found: fixtures.length, added: merged.added, updated: merged.updated })
    } catch (e) {
      perTeam.push({ teamId, maidanTeamId: link.maidanTeamId, error: String((e as Error)?.message || e) })
    }
  }

  const syncedAt = new Date().toISOString()
  working.settings = {
    ...(working.settings || {}),
    cricheroes: { ...(cfg || {}), teams: links, lastSyncedAt: syncedAt, lastResult: perTeam },
  }

  const { error: upErr } = await admin
    .from('schedules')
    .upsert({ user_id: userId, data: working, updated_at: syncedAt }, { onConflict: 'user_id' })
  if (upErr) throw upErr

  return { userId, teams: perTeam, syncedAt }
}

// Manual "collect" mode: fetch + parse each linked team and RETURN the data (no
// DB writes). The browser then merges it into its own store and persists — so
// there's a single writer and no clobber/race. Returns one entry per link.
async function collectLinks(links: Array<Record<string, any>>) {
  const out: unknown[] = []
  for (const link of links || []) {
    const teamId = parseTeamId(link.teamId || link.url || '')
    if (!teamId) { out.push({ maidanTeamId: link.maidanTeamId, error: 'bad team url' }); continue }
    const slug = link.slug || parseTeamSlug(link.url || '') || 'team'
    try {
      const matchesHtml = await fetchText(teamMatchesUrl(teamId, slug))
      const info = teamInfoFromMatchesHtml(matchesHtml, teamId)
      let players: unknown[] = []
      try { players = parseTeamMembersHtml(await fetchText(teamMembersUrl(teamId, slug))) } catch { /* squad optional */ }
      const fixtures = cricheroesFixturesToMatches(matchesHtml, teamId)
      out.push({ maidanTeamId: link.maidanTeamId, teamId, name: info.name, logo: info.logo, ballType: majorityBallType(fixtures), players, fixtures })
    } catch (e) {
      out.push({ maidanTeamId: link.maidanTeamId, teamId, error: String((e as Error)?.message || e) })
    }
  }
  return out
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405)

  const admin = createClient(SUPABASE_URL, SERVICE_ROLE, { auth: { persistSession: false } })

  let body: Record<string, unknown> = {}
  try { body = await req.json() } catch { /* empty body is fine */ }

  try {
    // Scheduled run (service-role caller): sync everyone who's configured.
    if (body?.scheduled) {
      const auth = req.headers.get('Authorization') || ''
      if (!auth.includes(SERVICE_ROLE)) return json({ error: 'unauthorized' }, 401)
      const { data: rows, error } = await admin
        .from('schedules').select('user_id, data')
      if (error) throw error
      const targets = (rows || []).filter(r => {
        const c = r.data?.settings?.cricheroes
        return (Array.isArray(c?.teams) && c.teams.length) || c?.teamUrl
      })
      const results = []
      for (const r of targets) {
        try { results.push(await syncUser(admin, r.user_id)) }
        catch (e) { results.push({ userId: r.user_id, error: String(e?.message || e) }) }
      }
      return json({ scheduled: true, users: results.length, results })
    }

    // Authenticated caller (the app). Verify the user's JWT.
    const authHeader = req.headers.get('Authorization') || ''
    const token = authHeader.replace(/^Bearer\s+/i, '')
    if (!token) return json({ error: 'missing auth' }, 401)
    const { data: userData, error: userErr } = await admin.auth.getUser(token)
    if (userErr || !userData?.user) return json({ error: 'invalid token' }, 401)

    // Manual "collect": return parsed data for the browser to apply (no DB write).
    if (body?.collect) {
      const collected = await collectLinks((body.links as Array<Record<string, any>>) || [])
      return json({ collected })
    }

    // Fallback: server-side DB sync for this user (used if ever called directly).
    const result = await syncUser(admin, userData.user.id)
    return json(result)
  } catch (e) {
    return json({ error: String(e?.message || e) }, 500)
  }
})
