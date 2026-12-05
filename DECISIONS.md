# Decisions

## D-001 Next.js (App Router) + TypeScript + Tailwind
Spec-recommended stack. Server Components and Server Actions keep provider and
database access on the server by default. Next.js 16 is used because 15.5.4
had a critical advisory in `npm audit` at setup time.

## D-002 Plain PostgreSQL + Drizzle, not Supabase-specific services
**Alternatives:** Supabase (Postgres + Auth + RLS + Cron + Realtime); Prisma.
**Chosen:** portable PostgreSQL accessed with Drizzle ORM and `postgres.js`.
**Why:** works on any managed Postgres (including Supabase's), runs locally and in
CI without the Supabase stack, and keeps the schema as readable SQL migrations
committed to git. Drizzle is thin (SQL-shaped queries, no query engine binary),
which makes the code easy to explain. Supabase can still host the database.

## D-003 Better Auth for authentication
**Alternatives:** Supabase Auth (requires Supabase); Auth.js (credentials flow
discourages database sessions); hand-rolled sessions (security risk).
**Why:** established library, email/password with scrypt hashing, database-backed
revocable sessions, built-in CSRF origin checks and rate limiting, stores users in
our own `users` table so foreign keys work.
**Note:** Better Auth disables its origin check when `NODE_ENV=test`; we pin
`disableOriginCheck: false` so tests verify production behaviour.

## D-004 Application-layer ownership instead of Postgres RLS
**Alternatives:** RLS policies with a per-transaction `app.user_id` setting.
**Why:** the spec requires RLS only if Supabase is selected. With a single trusted
server, scoping every query by the session's `userId` in one repository layer is
simpler to reason about, and is covered by integration tests. RLS remains a
possible Phase 10 hardening (defence in depth) if the database is ever accessed
by more than this server.

## D-005 Integer minor units for money
`integer` cents + `char(3)` currency, CHECK `> 0`. Provider decimal strings are
parsed without floating point (`parseDecimalToMinor`). Max representable ≈ $21M,
ample for consumer purchases.

## D-006 Idempotency keys for observations and alerts
Observations are unique on `(watchlist_item_id, dedupe_key)` where the key is the
price-job id (or a manual-refresh key). Alert events are unique on
`(alert_rule_id, dedupe_key)` keyed by the triggering observation. Timestamps
alone are not used for dedupe because concurrent workers start at different times.

## D-007 One open job per item via partial unique index
`price_jobs (watchlist_item_id) WHERE status IN (pending, processing, retry_scheduled)`.
Combined with `FOR UPDATE SKIP LOCKED` claiming and a lease (`locked_until`), two
workers cannot process the same item at once. No Redis or external queue needed.

## D-008 Externally triggered scheduler, internal due-date logic
A platform cron hits one protected endpoint every few minutes; which items are due
is decided by `next_check_at` in the database. This works on any host
(Vercel Cron, Supabase Cron, Replit Scheduled Deployments, GitHub Actions) and
keeps intervals in `src/config/schedule.ts` rather than in cron syntax.

## D-009 System font stack
No web-font download (faster, no third-party request, no build-time network
dependency). Tabular numerals for prices. Can switch to a self-hosted face in Phase 9.

## D-010 Lazy environment validation
Env groups are validated on first use, so `next build` runs without secrets and
features that are not configured yet (providers, email) fail with a clear error
only when used. DEMO_MODE is rejected in production.

## D-011 Landing page: "View Demo" CTA deferred
The spec suggests a secondary "View Demo" CTA. There is no demo yet, and the spec
forbids non-functional buttons, so the CTA will be added with the labelled demo
mode in Phase 10. The landing page shows a small ranked list explicitly labelled
"Illustration · not live prices" to explain the concept; it is static copy, not data.

## D-012 Labelled demo provider for the prototype
Provider docs could not be verified from the build environment, so real integrations
are not written yet (the spec forbids guessing request/response shapes). The prototype
uses a deterministic demo provider behind the same `PriceProvider` interface. It is
available only with `DEMO_MODE=true`, every observation carries `origin = demo`, and the
UI labels it. On a production build it additionally requires `ALLOW_DEMO_IN_PRODUCTION=true`.

## D-013 Recharts for the item chart; hand-drawn SVG sparklines
Recharts gives accessible, interactive tooltips for the detail chart. Sparklines are
static server-rendered SVG polylines (no JS) and are drawn in a neutral color because
they cover 30 days while the row's change figure covers the whole tracking period.

## D-014 Duffel searches go through a shared cache with a monthly budget
**Why:** Duffel counts every offer-request call as a search and treats zero orders as one
order, so a tracker that never books has roughly 1500 searches per period before excess-search
fees and possible suspension (Services Agreement 2.3, 9.2). Identical searches (same route,
dates, passengers, cabin and stops) within a 30-minute window share one call across users, and
the `flight_search_cache` rows double as the search log for `DUFFEL_MONTHLY_SEARCH_BUDGET`.
Failed calls are logged too, because Duffel counts them. The cache stores normalized offers only,
with no user ids. The airline filter is applied after the search so it doesn't split the cache.

## D-015 Sandbox prices get their own origin, `test`
Duffel test mode makes real API calls but returns sandbox fares. Storing them as `live` would
put unreal prices into history and scores; storing them as `demo` would break the rule that only
the mock provider produces demo data. A separate `data_origin` value `test` is labelled TEST FARE
in the UI, and the pipeline refuses any observation whose origin differs from its item's, so
test, demo and live histories never mix. The mode comes from Duffel's `live_mode` field and must
match the token's prefix.

## D-016 Live Duffel access is opt-in
A `duffel_live_` token is refused unless `DUFFEL_ALLOW_LIVE=true`, so switching to live (billable,
real fares, contract obligations) is an explicit decision rather than a pasted token.

## D-017 "Try the demo" uses a private, temporary account per visitor
Supersedes the deferral in D-011 now that labelled demo mode exists. The landing page shows
"Try the demo" only when `DEMO_MODE=true`. Each click creates a fresh account on the reserved
`demo.buynd.invalid` domain (random password never shown), seeds six labelled demo items with
45 days of demo history, and signs the visitor in. A shared demo login was rejected: visitors
would see and change each other's data. Demo accounts are deleted after 24 hours (checked when a
new demo starts) or on "End demo". Creation is limited to 5 per client per hour and 200 per hour
in total, using the shared `rate_limits` table. The client key comes from `x-forwarded-for`,
which is only as trustworthy as the proxy in front of the app.
