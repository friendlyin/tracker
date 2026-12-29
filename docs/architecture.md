# Architecture and infrastructure

Status: proposed in iteration 0 (2026-11-19). Prices and limits checked in November 2026; re-check the
official pricing pages before relying on them.

## 1. Infrastructure: Cloudflare vs Supabase

### What the app needs

- Host a static React PWA.
- A small API (CRUD + aggregations) for 2–5 users.
- A relational database. Expected size: megabytes per user per year (sets, meals, water entries).
- Authentication with separate accounts.
- A remote MCP server reachable by Claude (claude.ai, Claude desktop/mobile, Claude Code) over HTTPS,
  protected with OAuth.
- Scheduled jobs (push notifications) and storage for third-party OAuth tokens (WHOOP).

### Option A: Cloudflare (Workers + D1)

One Worker serves the PWA, the API, auth and the MCP endpoint. Data is in D1 (managed SQLite).

| | |
|---|---|
| Cost for this app | **$0** on the Free plan. Optional Workers Paid is $5/month. |
| Free plan limits that matter | 100,000 requests/day; **10 ms CPU per request** (waiting on the database does not count); D1: 5 GB storage, ~5M rows read and ~100k rows written per day. We will use well under 1% of these. |
| Over the limit | Requests fail until the daily reset (00:00 UTC). No surprise bills on the Free plan. |
| Auth | **Cloudflare Access** (Zero Trust, free up to 50 users) puts a login (email one-time code, or Google/GitHub) in front of the app with no auth code in the app. Alternatively, Better Auth (a library; data stays in D1). See §3. |
| MCP | First-class: Cloudflare's Agents SDK and `workers-oauth-provider` are built for remote MCP servers with OAuth on Workers. |
| Scheduled jobs | Cron Triggers, included in Free. |
| Database | SQLite. Good for this data shape; no Postgres features such as row-level security. |
| Backups | D1 Time Travel: point-in-time restore (7 days on Free, 30 on Paid) + `wrangler d1 export`. |
| Cold starts | None in practice. Workers start in milliseconds and never "pause". |
| Ops | One deploy command, one platform, one dashboard. |

### Option B: Supabase (Postgres + Auth + Edge Functions)

| | |
|---|---|
| Cost | Free: 500 MB DB, 2 projects. **Free projects pause after 7 days without activity** and must be restored from the dashboard. Pro is **$25/month**. |
| Auth | Built in (email, magic link, OAuth), with a good admin UI. Its strongest advantage. |
| Database | Postgres with row-level security, table editor and SQL editor in the dashboard. |
| Frontend hosting | Not included. We would still need Cloudflare Pages, Vercel or similar, so it is two platforms. |
| MCP | Must be hosted in Supabase Edge Functions (Deno) or elsewhere. Building our own OAuth for Claude on top of Supabase Auth is possible but less paved than on Cloudflare. |
| Scheduled jobs | pg_cron + Edge Functions. |

Note: Supabase's own MCP server lets Claude query the database directly. That is aimed at developers
working on the database, not at a domain API like "log this meal for me". We would still write our own
tools.

### Recommendation: Cloudflare

- **Cost:** $0 instead of $0-with-pausing or $25/month.
- **One platform:** the PWA, API, auth, MCP and cron jobs all deploy from this repo with one command.
- **MCP:** Cloudflare is the best-supported place today to host a remote, OAuth-protected MCP server.
- **Fit:** SQLite is enough for a few users' personal logs. Row-level security matters less here
  because there is one API layer, and every query is scoped by `user_id` in code.
- **What Cloudflare costs us:** Supabase Auth is more polished than either Cloudflare route (see §3).
  The D1 dashboard is less pleasant than Supabase's table editor.

Plan choice: start on **Workers Free**. Move to **Workers Paid ($5/month)** if we hit the 10 ms CPU
limit (most likely from password hashing or heavy statistics) or want 30-day backups.

## 2. Application stack

| Layer | Choice | Why |
|---|---|---|
| UI | React 19 + TypeScript | Owner's experience. |
| Build | Vite + `@cloudflare/vite-plugin` | Runs the real Workers runtime and local D1 in `pnpm dev`; one build for client and Worker. |
| Routing | TanStack Router (file-based) | Type-safe routes and search params (useful for period selectors such as `?period=month`). |
| Server state | TanStack Query | Caching, optimistic updates, and offline persistence later. |
| Styling | Tailwind CSS v4 with our own tokens | Fast to build flat, custom UI. We do not use a component kit, so the app does not look generic. |
| API | Hono on Workers | Small and fast. The PWA calls it with a thin fetch wrapper; request/response types live in `shared/` (`hono/client` would pull Worker types into the browser build). |
| Validation | zod | One schema for API input, MCP tool input and forms. |
| DB | D1 + Drizzle ORM + drizzle-kit | Typed queries; SQL migrations applied by wrangler. |
| Auth | Cloudflare Access | See §3. Confirmed by a test on the iPhone in iteration 6 (deploy). |
| MCP | Agents SDK (`agents`) + `@modelcontextprotocol/sdk` + `@cloudflare/workers-oauth-provider` | Streamable-HTTP MCP endpoint at `/mcp` with OAuth 2.1, so it works as a claude.ai custom connector and in Claude Code. |
| PWA | vite-plugin-pwa (Workbox) | Manifest, service worker, app-shell caching. |
| Charts | Hand-written SVG (`src/ui/charts/`) | A few small primitives (bars against a target, line, sparkline, calendar heatmap) drawn with the design tokens: full control over the flat look, no chart library in the bundle. Tap to select, no hover. |
| Lint/format/test | Biome, Vitest | |

### Repository layout

```
src/            React PWA (routes in src/routes, generated src/routeTree.gen.ts)
worker/         Cloudflare Worker: Hono API, auth, MCP, cron
worker/db/      Drizzle schema
shared/         zod schemas, domain types, pure calculations (client + worker)
migrations/     SQL migrations for D1
public/         static files (icons)
docs/           requirements, architecture, setup guides
```

## 3. Authentication

There are two logins to solve:
- **App login:** you and the people you invite (e.g. family members), on their phones.
- **Claude login:** Claude connecting to the MCP server must obtain a token tied to one user. Claude
  requires the server to speak OAuth 2.1 with dynamic client registration.

### Option 1 (chosen): Cloudflare Access

Cloudflare Access is part of Cloudflare Zero Trust. It is **free for up to 50 users** and needs no
external identity provider.

**App login**
- Turn Access on for the Worker's `workers.dev` address. Cloudflare docs confirm Access can protect a
  Worker's `workers.dev` URL.
- Add a policy that allows only the emails of the people you invite.
- Logging in means entering your email and a 6-digit code sent to it. Google or GitHub login can be
  added instead. Emails outside the policy never get a code.
- Every request that passes Access carries a signed JWT (`Cf-Access-Jwt-Assertion`) with the user's
  email. The Worker verifies it and maps the email to an app user row.

**Claude login**
- Access does **not** do the OAuth handshake with Claude itself. The Worker is the OAuth 2.1
  authorization server (`@cloudflare/workers-oauth-provider`, `worker/oauth.ts`) and `/mcp` its only
  resource: discovery metadata, dynamic client registration and client metadata documents, PKCE,
  1-hour access tokens and a refresh grant that lives while used (30 days idle).
- **Signing in is Access itself.** `/authorize` opens in the user's browser, so it stays behind the
  app's Access application: the request arrives with the Access JWT, the Worker reads the email as
  for the app, and shows a consent page (client name, where access goes, Allow / Deny). Allow issues
  a grant for that user. The consent page is required: anyone can register a client and send a
  logged-in user an `/authorize` link.
- Only the machine endpoints bypass Access: `/mcp`, `/token`, `/register`, `/.well-known/`.
- Chosen over the original plan (Access for SaaS as an OIDC provider behind `/authorize`, from
  Cloudflare's template): same login, but no second Access application, no `/callback` and no
  secrets.
- The provider is built per request origin, so the deployment's hostname is never configured or
  committed. Grants and tokens live in KV (`OAUTH_KV`), hashed; props are encrypted.

**Pros**
- No passwords, sign-up screens, password reset or hashing (so no CPU-limit risk).
- The allowlist is managed in the dashboard.
- Brute-force protection comes from Cloudflare.
- One identity for both the app and Claude.

**Cons**
- Sessions last at most **1 month** (configurable from 15 min). After that you enter an email code
  again.
- Login happens on a Cloudflare page (`<team>.cloudflareaccess.com`). Inside an installed iOS PWA this
  redirect usually works, but iOS standalone mode has known cookie quirks. Tested in iteration 6:
  login works in the installed PWA on the iPhone.
- The MCP and OAuth paths (`/mcp`, `/authorize`, `/token`, `/register`, `/.well-known/*`) must be
  excluded from the app's Access gate with a bypass rule, because Claude cannot log in through it.
  Tested in iteration 6: a second Access application with Bypass and one destination per path works
  on `workers.dev`, because Access applies the application with the most specific path.
- More dashboard configuration (Zero Trust setup) and less code. The Zero Trust signup may ask for a
  payment method even on the free plan.
- Local development has no Access, so the dev server uses a fixed dev user.

### Option 2 (fallback): Better Auth, email + password

- Login UI in the app, sessions in D1. Sessions can last as long as we like (e.g. 90 days rolling).
- Closed sign-up: only emails in the `ALLOWED_EMAILS` secret can register.
- Claude login: the same `workers-oauth-provider` setup, with `/authorize` reusing the app session.
- **Cons:**
  - We own the password security: hashing, rate limiting, reset by hand.
  - Better Auth's default scrypt can exceed the 10 ms CPU limit on Free, so it needs a WebCrypto PBKDF2
    hasher or Workers Paid.
  - Roughly a day more work than Option 1.

### Plan

Start iteration 6 (deploy) with a **30-minute test**:
1. Deploy the blank app.
2. Enable Access with the email allowlist.
3. Install the PWA on the iPhone and check login, re-opening after a day, and that the bypass for
   `/mcp` works on `workers.dev`.

Result: login and the bypass work on `workers.dev`, so Access is used and `better-auth` was removed. Either way, MCP uses `workers-oauth-provider` and every token carries the `userId`, which
every MCP tool uses. Each invited person connects their own Claude with their own account the same way.

## 4. MCP server

- Endpoint: `https://<app-host>/mcp` (Streamable HTTP, stateless). `worker/mcp/index.ts` builds a
  server per request with `@modelcontextprotocol/sdk`, bound to the authenticated user. Tools in
  `worker/mcp/tools/` are thin wrappers over `worker/services/`. No Durable Object is needed.
- Locally (`pnpm dev`) it acts as the dev user: `claude mcp add --transport http tracker-dev
  http://localhost:5173/mcp`. A request with a bearer token goes through OAuth, so the whole flow
  can be tested locally too. In production every request needs an OAuth token (§3).
- Times are exchanged as local ISO 8601 with offset. The SDK's default schema validator (Ajv) compiles
  with `new Function`, which Workers forbid, so the server uses the `@cfworker/json-schema` validator.
- Connect from claude.ai: the app's Settings → Claude opens Claude's "Add custom connector" dialog
  prefilled through its install link (`shared/claude.ts`), or shows the URL to copy. The URL comes from
  the page's own origin. It works on Claude mobile once it is added on the web.
- Connect from Claude Code: `claude mcp add --transport http tracker https://<app-host>/mcp`.
- Tools follow the domain: `log_meal`, `get_day_summary`, `log_water`, `get_exercise_history`,
  `get_metrics`, and so on. Each iteration lists its tools in `docs/requirements.md`.
- For insights, read tools return compact aggregated data (daily totals, weekly sets per muscle group)
  so Claude can reason over months without pulling raw rows.

**Push and scheduled work.**
- The Worker also has a `scheduled` handler, run every minute by a Cron Trigger (`wrangler.jsonc`). It
  sends the push notifications that are due (`worker/services/notify.ts`). Each run reads only the
  `notify_due` rows that are due (indexed), so an idle minute costs one small query.
- Writes replan the user's next notification (a middleware on the API, a hook on MCP write tools).
- Web Push is implemented with WebCrypto (`worker/push/webpush.ts`, no library). It needs the secrets
  `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` and `VAPID_SUBJECT` (docs/cloudflare-setup.md A7). Without
  them push is off and the rest of the app works.

## 5. PWA and caching: recommendation

| Level | What | Value | When |
|---|---|---|---|
| 1 | Precache the app shell (HTML/JS/CSS/icons) with the service worker | Instant launch, the app opens without signal. Already configured. | Iteration 1 |
| 2 | Persist the TanStack Query cache to IndexedDB | Last-known data shows instantly and offline. | Iteration 1–2 ✅ |
| 3 | Offline write queue (outbox) for every write | Gyms often have poor signal. Logging a set must never fail. Writes queue locally and sync later. | Iteration 8 ✅ |
| 4 | Web Push notifications | Water and energy reminders, timer ends. iOS supports push for home-screen PWAs (16.4+). | ✅ |

**Writes (level 3).**
- `queueWrite` (`src/lib/api.ts`) puts every write in the outbox (`src/lib/outbox.ts`), an ordered
  list in IndexedDB under its own key, and the hooks update the query cache optimistically. TanStack
  mutations use `networkMode: "always"`, because they only enqueue.
- The outbox sends one write at a time, oldest first, with the timezone from when it was made
  (`x-timezone`).
  - 2xx or 404: the write is removed.
  - Other 4xx: removed and counted as refused (the header indicator shows it).
  - 401, or a redirect to the Access login: the write is kept, and the app goes to the login (below).
  - 5xx or network failure: the write is kept and retried after 2 s, 5 s, 15 s, then every 60 s.
- It also flushes when the network comes back, the app comes to the front, a write is queued or a
  read runs: `api()` sends the queue first, so a refetch includes every write made so far. Once the
  queue empties, all queries refetch.
- Replays must be safe whenever they happen. The client sets ids (UUIDv7) and times, and the server
  treats a repeated create as a no-op and a delete of something missing as success.
- Why not TanStack's paused mutations: they pause only when the browser reports offline (iOS often
  reports online with no usable signal), they are lost when a deploy clears the persisted cache, and
  they need every mutation function registered globally.
- A new build starts with an empty query cache (the persister's `buster` is the build id). After the
  restore, `warmCache` (`src/features/warm.ts`) loads the main screens' data, so they work offline
  later.

**Updates.**
- Every deploy builds new hashed chunks, and the new service worker deletes the old ones. A page
  still running the old build would then fail to load a screen it hasn't opened yet: the server
  answers the missing chunk with `index.html`.
- `src/lib/pwa.ts` registers the service worker with `skipWaiting` and `clientsClaim`, reloads the
  page as soon as a new one takes over, and checks for an update whenever the app comes to the front,
  so updates land on open.
- A chunk that still fails to load (`vite:preloadError`) triggers one reload.
- Queued writes survive these reloads.

**Expired login.**
- The Access session lasts as long as its policy says (a month in the setup guide). After that the
  cached app still opens, but every `/api/` request is redirected to the Access login.
- The app then navigates to `/api/login?to=<screen>` (`shared/login.ts`). The service worker never
  answers `/api/`, so the navigation reaches Access, which shows its login page; afterwards the Worker
  sends the browser back to the screen. A plain reload would not work: the service worker answers it
  with the cached app.
- The login ends at Cloudflare's `/cdn-cgi/access/authorized`, which sets the session cookie, so the
  service worker never answers `/cdn-cgi/` either.
- It goes to the login on its own at most once a minute, so a setup where the login does not stick
  cannot loop. Meanwhile the header shows a **Log in** button.
- A device stuck on an older build (whose service worker answers the login callback too) cannot
  log in or update while Access redirects its `sw.js`. So `/sw.js` bypasses Access and the Worker
  answers it (`worker/sw.ts`): a valid Access JWT (header or `CF_Authorization` cookie) gets the
  real service worker, anything else a reset script that removes the service worker and its caches
  and reloads the page, which then goes through the login. Without the bypass nothing changes:
  Access lets only logged-in devices through.
- **Log out** (Settings) sends queued writes if it can, then removes the service worker, the
  caches and IndexedDB (cached data and unsynced writes: they belong to this login), and opens
  Access's `/cdn-cgi/access/logout`. The next visit loads the app afresh through the login.

API responses are never served from the service-worker cache: `/api`, `/mcp` and the auth paths are
excluded. Freshness is handled by TanStack Query.

iOS notes: install from Safari → Share → Add to Home Screen. Installed PWAs keep their storage; Safari's
7-day storage eviction applies to sites that are not installed.

## 6. Data model sketch

Refined in each iteration. All user tables have `user_id`, `created_at`, `updated_at`; entries have
`occurred_at` (UTC), `tz` and `local_date`.

The three shared engines (tracking, level, metrics) are described in
[requirements.md](requirements.md#shared-engines).

- **Users**: `user` (id, email, name, timezone, wake_time, sleep_time).
- **Settings**: `user_setting` (user, feature key → JSON), validated by a zod schema per feature.
- **Tracking engine**: `entry` (tracker key, occurred_at, ended_at, tz, local_date, value, note, data
  JSON, source app/mcp). Tracker definitions (kind, unit, data schema, rollup) are code in
  `shared/tracking/trackers.ts`; a `tracker` table is added only with user-defined trackers. Tags are
  added when a tracker needs them. Meals, water, focus sessions, unfocus, sleep quality, habits and mood
  are all entries.
- **Level engine**: no tables. It is a pure simulation over entries, spans (sessions) and config in
  `shared/level/`, run on every read. The API returns the simulation's inputs, so the PWA runs the same simulation live
  (every minute and after optimistic writes).
- **Metrics engine**: `metric_daily` (user, local_date, metric, dimension, value), updated on every
  write and indexed by (user, metric, local_date). The registry (`shared/metrics/registry.ts`) says how
  each metric combines over days, what a day without a row means and which metric holds its target.
  Stats read it with one query per request, aggregated per bucket (day, Monday week, month) in SQL
  (`worker/services/stats.ts`); `shared/metrics/series.ts` turns the rows into chart values and
  `shared/metrics/progress.ts` computes strength trends. A new rollup metric is backfilled for past
  days by a SQL migration.
- **Workouts** (domain tables, more structure than entries):
  - muscle groups are 9 fixed keys in code (`shared/workouts/groups.ts`); the weekly set target of
    each group and workouts per week live in `user_setting` key `workouts`
  - `exercise` (user-owned; the seed library in `shared/workouts/seed.ts` is copied to each new user,
    `seed_key` remembers the origin; equipment, recommended sets and rep range, `archived_at`)
  - `exercise_muscle` (exercise, group, contribution 1.0 / 0.5 / 0.25)
  - `workout` (started_at, ended_at, tz, local_date)
  - `workout_set` (workout, exercise, position, kind warmup/working, reps, weight_kg, performed_at)
  - weekly volume is computed in SQL from sets (cheap at this size); `metric_daily` holds
    `workouts.count`, `workouts.working_sets` per group, `exercise.top_set_kg` and `exercise.e1rm_kg`
    per exercise for the stats engine
- **Nutrition**: meals are `meal` entries (kcal in `value`; name, the other amounts and items in `data`).
  Supplements: the user's list in `supplement` (what one dose contains, JSON); doses taken are
  `supplement` entries (doses in `value`, a copy of the contents in `data`), rolled up with the meals.
  `day_type` holds manual overrides only (local_date → workout/rest); other days follow workouts.
  Targets (per day type or daily) and their switches live in `user_setting` key `nutrition`.
  `metric_daily` holds an amount and the target that applied per nutrient (`nutrition.iron_mg`,
  `nutrition.iron_target`, …; `shared/nutrition/metrics.ts`), without rows for unknown amounts and
  targets that are off.
- **Water**: drinks are `water` entries (ml in `value`). Settings in `user_setting` key `water`; the
  day schedule comes from `user`. `metric_daily` holds `water.intake_ml`, `water.target_ml` (days with
  water) and `water.at_cap_min`. The last one is written lazily for closed days; the last finalised
  date is kept in `user_setting` key `water.finalized`.
- **Focus**: sessions are `focus` entries (kind deep / moderate / call / unfocus / relax / nap, and
  tag, in `data`). Timers
  have `occurred_at` start and `ended_at` end (null while running); minutes added afterwards have the
  minutes in `value` and no time of day. Sleep quality is one `sleep` entry per local
  date (value 3 / 2 / 1). Settings in `user_setting` key `focus`. `metric_daily` holds the minutes per
  tier and `sleep.quality` on every write. For closed days it also holds `focus.min_energy` and the
  minutes at or below each threshold, written through the same lazy finalisation as water
  (`worker/services/levels.ts`, key `focus.finalized`). The weekly deep focus goal reads
  `focus.goal_sessions` and `focus.goal_min` (written with the minutes).
- **Habits**: definitions in `habit` (weekdays bitmask, or `period` week with `week_measure` and
  `week_target`). Progress: `habit` entries, or focus sessions with `data.habitId`. `metric_daily` holds
  `habit.amount` / `habit.minutes` on every write, and for closed days `habit.due`, `habit.done` and
  `habits.attainment` (`worker/services/habitStats.ts`, key `habits.finalized`).
- **Rest timer**: `exercise.rest_sec` and `exercise.unilateral`; each set stores the rest after it in
  `workout_set.rest_sec`. The rest that is running is the active workout's last set plus its rest.
- **WHOOP**: `whoop_connection` (tokens, encrypted) and `whoop_sleep` / `whoop_recovery` /
  `whoop_cycle` / `whoop_workout` (section 7).

## 7. WHOOP

WHOOP has an official developer API (v2, OAuth 2.0, scopes `read:recovery`, `read:sleep`,
`read:workout`, `read:cycles`, `read:profile`, `offline`). There is no official WHOOP MCP server. The app
connects to WHOOP itself (each user connects their own WHOOP), stores the data in D1, and Claude sees it
through **our** MCP server next to workouts, food and water.

- **OAuth client** (`worker/whoop/client.ts`, `worker/routes/whoop.ts`): `/api/whoop/connect` stores a
  `state` (8 characters, as WHOOP requires) in `OAUTH_KV` with the user id for 10 minutes and sends the
  browser to WHOOP; `/api/whoop/callback` checks the state against the logged-in user and exchanges the
  code. Both stay behind Access: it is the user's own browser, so no bypass is needed. The redirect URI
  is built from the request origin, so no host is configured.
- **Tokens**: `whoop_connection`, encrypted with AES-GCM (WebCrypto) under the `WHOOP_TOKEN_KEY`
  secret. WHOOP refresh tokens are single-use: the update is conditional on the refresh token that was
  used, and a request that loses the race reads the winner's token.
- **Sync on demand** (`POST /api/whoop/sync`, MCP `sync_whoop`): no cron and no webhooks yet. It pages
  through sleeps, recoveries, cycles and workouts from the last sync minus 2 days (the first sync: 3
  days, to stay within 50 D1 queries per request on Workers Free) and upserts `whoop_sleep`,
  `whoop_recovery`, `whoop_cycle`, `whoop_workout` (key columns plus the raw record).
- **Effects** (`worker/services/whoop.ts`, pure parts in `shared/whoop/map.ts`): each night's wake and
  bed time and recovery go on that day's `sleep` entry (`data.wakeAt`, `bedAt`, `recovery`, `source`);
  `DaySchedule.days` carries them into the water and focus simulations. Naps become `nap` focus
  sessions (entry id = the WHOOP id, `source` whoop) unless they overlap an app session; activities
  overlapping a rest session add their heart rate to it (`data.whoop`). Daily `whoop.*` metrics and
  `focus.relax_hr_delta` go to `metric_daily`.
- Without the three WHOOP secrets the routes answer 404 and the UI hides WHOOP.
