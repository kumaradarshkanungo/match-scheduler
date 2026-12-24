# Maidan — Weekend Cricket Scheduler

A mobile-first, multi-team, multi-tournament **weekend cricket scheduler** that eliminates double-booking and speeds up weekend availability sharing. It strips out weekday clutter and focuses strictly on **Saturday and Sunday** slots across all your managed teams.

Runs as a **static web app (no custom server)**. Data is cached locally and, when you sign in, **synced to your own Supabase account so you can access it on multiple devices**. The UI is designed to look like a native mobile app even in a desktop browser (it renders inside a centered phone-width column).

## Screens

1. **Master Availability Dashboard** (Calendar tab) — a weekend-only calendar grid with instant team filters. Color-coded status pills mark each day FREE / PARTIAL / BUSY / TENTATIVE.
2. **Share Available Dates** (Share tab) — pick a team, date range and time preference to auto-generate a ready-to-send WhatsApp message of conflict-free dates, with a **Mark as Tentative** button to lock offered slots.
3. **Teams & Tournaments Hub** (Teams tab) — manage teams with active tournament tags, next fixture and roster counts. Automatically surfaces **shared-player conflict alerts** when two teams sharing core players are booked on the same day.
4. **Add / Edit Match** (＋ / tap a day) — streamlined fixture entry: team, tournament, date, time slot, ground/venue, opponent, Confirmed/Tentative toggle and notes, with a **buffer alert** when a match is within ~2 hours of another.

## Status colour legend

- **Green (FREE):** No confirmed matches or tentative holds on that weekend day.
- **Amber (PARTIAL):** One time slot booked (e.g. morning), leaving the afternoon/evening open.
- **Red (BUSY):** Full day blocked or multiple back-to-back fixtures scheduled.
- **Blue (TENTATIVE):** Slot offered to a tournament organizer and awaiting final confirmation.

## Two ways to run

### A) Local-only (zero setup)
No accounts, no cloud. Data lives in this browser's localStorage. Use **Settings → Export/Import** to move between devices manually.

```bash
cd match-scheduler
npm install
npm run dev        # open the printed URL (e.g. http://localhost:5173)
```

If no Supabase keys are present, the app automatically runs in this mode (no login gate).

### B) Multi-device sync (Supabase + Google sign-in)
You don't run a server — Supabase is the hosted backend. ~15 min one-time setup:

1. Create a free project at [supabase.com](https://supabase.com).
2. **Database:** open SQL editor → paste and run [`supabase-schema.sql`](./supabase-schema.sql). This creates the `schedules` table with Row-Level Security (each user sees only their own data).
3. **Google auth:** Dashboard → Authentication → Providers → enable **Google**. Add your site URL (and `http://localhost:5173` for dev) to Authentication → URL Configuration → Redirect URLs.
4. **Keys:** copy `.env.example` to `.env` and fill in:
   ```
   VITE_SUPABASE_URL=https://YOUR-PROJECT.supabase.co
   VITE_SUPABASE_ANON_KEY=YOUR-ANON-PUBLIC-KEY
   ```
   (from Dashboard → Project Settings → API). The anon key is safe to ship in a static site — RLS is what protects the data.
5. `npm run dev`. You'll get a Google sign-in screen; after signing in, your data syncs to the cloud.

### Build & host as a static site
```bash
npm run build      # outputs dist/
npm run preview    # preview the build locally
```
Deploy the `dist/` folder to any static host (Netlify, Vercel, GitHub Pages, Cloudflare Pages…). Set the two `VITE_SUPABASE_*` env vars in the host's build settings so sync works. Add your deployed URL to Supabase's redirect URLs.

Run tests:
```bash
npm test
```

## How availability is derived

Each weekend day has three bookable slots — **Morning**, **Midday**, **Afternoon**. A day's status for a team (or for *All Teams*) is computed from the fixtures booked on it:

- **BUSY** — 2+ confirmed fixtures (full day / back-to-back).
- **PARTIAL** — exactly one confirmed fixture.
- **TENTATIVE** — no confirmed fixtures but one or more tentative holds.
- **FREE** — nothing booked or held.

**Shared-player conflicts** are detected by matching player names across team rosters (edit a team's *Core Players* list). If two teams share a name and both have a fixture on the same calendar day, a conflict alert appears on the Teams hub.

## CricHeroes auto-sync (optional)

Maidan can pull your **teams and their upcoming fixtures from CricHeroes automatically** so you never type them in. CricHeroes has no public API, so a **Supabase Edge Function** fetches each linked team's public *matches* + *members* pages server-side, parses them, and upserts into your schedule. A nightly `pg_cron` job keeps it hands-off; you can also trigger it from **Settings → CricHeroes Teams → Sync all now**.

You **link teams by URL** (CricHeroes only publicly exposes the first 10 teams on a profile, alphabetically, so auto-listing *all* teams isn't reliable — pasting a team URL works for every team). For each linked team Maidan imports:
- the **team** (real name + logo),
- the full **squad** (player name, photo, skill, captain/admin flags, batting/bowling category — stored for future player management & availability),
- **upcoming fixtures** (opponent, date, venue, tournament; start time UTC→IST→slot).

Synced data is tagged `source: 'cricheroes'` + `externalId`, so re-syncs **update** (never duplicate) and your **manual** matches stay untouched. Tournaments are auto-created by name.

> ⚠️ This parses public web pages — best-effort, personal-use, and it may break if CricHeroes changes their site. It's a gray area under their ToS; for a real multi-user product, pursue an official CricHeroes data partnership.

### One-time setup
1. **Deploy the function** (needs the [Supabase CLI](https://supabase.com/docs/guides/cli)):
   ```bash
   supabase login
   supabase link --project-ref <YOUR_PROJECT_REF>
   supabase functions deploy sync-cricheroes
   ```
   `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are injected automatically — no secrets to set.
2. **Schedule the nightly sync:** open `supabase/schedule-cricheroes.sql`, replace `<PROJECT_REF>` and `<SERVICE_ROLE_KEY>`, and run it in the Supabase **SQL Editor**.
3. In the app: **Settings → CricHeroes Teams** → paste a team URL (e.g. `https://cricheroes.com/team-profile/3437637/ultimate-warriors`) → **Link & import team**. Repeat for each team. The nightly job then keeps them all current.

Code: parser + merge in [`supabase/functions/_shared/cricheroes.js`](./supabase/functions/_shared/cricheroes.js) (unit-tested against a real page fixture in [`test/cricheroes.test.js`](./test/cricheroes.test.js)); the function handler is [`supabase/functions/sync-cricheroes/index.ts`](./supabase/functions/sync-cricheroes/index.ts).

## Where data lives

- **Local:** one `localStorage` key `maidan-v1` (offline cache).
- **Cloud (if configured):** one JSON row per user in Supabase `schedules`, protected by RLS. Last write wins; on sign-in, the cloud copy is authoritative.

New signed-in accounts start empty — add your own teams on the Teams tab. (Demo content only appears in local-only mode, i.e. when no Supabase keys are set.) **Settings → Clear all data** wipes everything.
