# Architecture

## System overview

```
Browser ──HTTPS──▶ Next.js (App Router, Node runtime)
                    ├─ Server Components / Server Actions  (UI + mutations)
                    ├─ /api/auth/*        Better Auth (sessions, CSRF origin check)
                    ├─ /api/cron/refresh  protected scheduler entrypoint   [Phase 7]
                    └─ server layer (src/server, src/domain)
                           │
                           ├─▶ PostgreSQL (all state)
                           ├─▶ Best Buy Products API                         [Phase 5]
                           ├─▶ Duffel API                                    [Phase 6]
                           └─▶ Resend (email)                                [Phase 8]
External cron ──Bearer CRON_SECRET──▶ /api/cron/refresh                     [Phase 7]
```

No client component ever calls a provider. Provider credentials exist only in the
server environment.

## Folder layout

```
src/
  app/                 Routes only: pages, layouts, route handlers, boundaries
    (auth)/            sign-in, sign-up (redirect away if signed in)
    (app)/             authenticated area; layout calls requireUser()
    api/auth/[...all]  Better Auth handler
    api/health         DB reachability probe
  components/          Presentational React components (no data access)
  config/              Tunable constants (schedule, thresholds)
  domain/              Pure business logic, framework-free, unit-testable
    money.ts           minor-unit parsing/formatting
    providers/types.ts PriceProvider contract + error codes
    scoring/types.ts   Buy Score contract                      (impl Phase 4)
    stats/             statistics                              (Phase 3)
  server/              Server-only code with I/O
    buy-list/          ownership-scoped repository
    providers/         bestbuy/, duffel/, mock/                (Phases 2,5,6)
    jobs/              scheduler, claiming, worker             (Phase 7)
    alerts/            evaluation + delivery                   (Phase 8)
  lib/
    env.ts             lazy zod validation of environment groups
    db/                Drizzle schema + connection
    auth/              Better Auth config, session helpers, browser client
  proxy.ts             optimistic cookie redirect (not a security boundary)
drizzle/               generated SQL migrations (committed)
scripts/migrate.ts     applies migrations (used locally and in deploy)
tests/unit             pure logic tests
tests/integration      tests against a real Postgres (TEST_DATABASE_URL)
```

Rule of thumb: `domain/` never imports from `server/`, `lib/db` or Next.js;
`components/` never imports from `server/`.

## Data flow: one price check (target design, Phase 7)

```
cron → /api/cron/refresh (verify CRON_SECRET, constant-time compare)
  → enqueue: INSERT price_jobs for active items with next_check_at <= now()
             (partial unique index ⇒ at most one open job per item)
  → claim:   UPDATE price_jobs SET status='processing', locked_until=now()+lease
             WHERE id IN (SELECT id … FOR UPDATE SKIP LOCKED LIMIT n) RETURNING *
  → provider.getCurrentPrice(item)          (throws ProviderError on failure)
  → validate (price > 0, currency, identity/signature matches, anomaly check)
  → INSERT price_observations … ON CONFLICT (item, dedupe_key=job.id) DO NOTHING
  → compute stats → score → INSERT buy_scores
  → evaluate alert rules → INSERT alert_events ON CONFLICT DO NOTHING → send email
  → item.next_check_at = now() + interval(category, days to departure)
  → job completed | retry_scheduled (backoff) | failed (permanent / max attempts)
```

A crashed worker leaves a `processing` job whose `locked_until` passes; the next
run reclaims it. Because the observation's dedupe key is the job id, a retried
job cannot store a second observation.

## Provider abstraction

`src/domain/providers/types.ts` defines `PriceProvider` and
`NormalizedPriceObservation`. Each provider lives in `src/server/providers/<name>/`
and is the only code that knows its API's request/response shapes. Providers:

- validate user input (`validateItem`) and return normalized metadata to store;
- return a `NormalizedPriceObservation` or throw a `ProviderError` with a code
  that tells the worker whether to retry;
- never return a fabricated price. The mock provider exists for dev/tests,
  sets `origin: "demo"`, and is registered only when `DEMO_MODE=true` or in tests.

Future providers (multi-retailer, hotels, tickets) implement the same interface.

## Scoring design

`ScoreInput → ScoreResult` (see `src/domain/scoring/types.ts`) is a pure function:
four bounded components (vs 30-day average ≤35, distance from tracked low ≤30,
recent direction ≤20, data confidence ≤15). The breakdown is persisted with each
score together with `model_version`, so historical explanations stay accurate if
the rules change. Insufficient history short-circuits to `INSUFFICIENT_DATA`.
Category extension points are an optional `categoryContext` input; V1 ignores it.

## Security boundaries

| Boundary | Enforcement |
|---|---|
| Who is the user | `requireUser()` validates the session cookie against `sessions` on every request. `proxy.ts` only redirects early. |
| Ownership | Repositories take `userId` from the session and include it in every WHERE clause. Integration tests prove cross-user reads/writes fail. |
| CSRF | Better Auth Origin check on `/api/auth/*` (pinned on in all environments); Server Actions' built-in Origin/Host check; SameSite=Lax cookies. |
| Secrets | Server-only env, validated lazily; nothing `NEXT_PUBLIC_*`; errors print variable names, never values. |
| Scheduler | Bearer `CRON_SECRET` (Phase 7); endpoint does nothing without it. |
| Rate limiting | Auth endpoints (Postgres-backed counters); manual refresh cooldowns (Phase 7). |
| Headers | CSP, X-Frame-Options DENY, nosniff, Referrer-Policy, Permissions-Policy, HSTS (prod), no `X-Powered-By`. |
| Provider data | Sanitized minimal metadata only; no raw payloads stored or logged. |
| Money | Integer minor units with CHECK constraints (`price_minor > 0`). |

Row-level security is not used (see DECISIONS.md D-004).
