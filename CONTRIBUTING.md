# Contributing to Buynd — rules for every change

Buynd is a purchase-timing and purchase-prioritization web app (Next.js 16 +
PostgreSQL). Read this file, `ARCHITECTURE.md`, `DECISIONS.md` and
`PROJECT_STATUS.md` before changing code. The product spec lives in
`docs/MVP_REQUIREMENTS.md`.

## Commands

```bash
docker compose up -d          # local Postgres (buynd + buynd_test databases)
npm run db:migrate            # apply migrations to DATABASE_URL
npm run dev                   # http://localhost:3000
npm run check                 # typecheck + lint + all tests  ← must pass before every commit
npm run build                 # production build             ← must pass before every commit
npm run db:generate           # after editing src/lib/db/schema.ts
npm run worker                # one scheduled-collection pass
```

Integration tests need `TEST_DATABASE_URL` (see `.env.example`). Apply migrations
to the test database as well:
`DATABASE_URL=$TEST_DATABASE_URL npm run db:migrate`.

## Where code goes (do not blur these layers)

| Layer | Path | May import | Must not |
|---|---|---|---|
| Pure business logic | `src/domain/**` | only other `src/domain` files, zod | touch the DB, Next.js, `fetch`, `process.env` |
| Server I/O | `src/server/**` | domain, `lib/db`, `lib/env` | be imported by client components |
| Providers | `src/server/providers/<name>/` | domain/providers/types | leak provider response shapes outside their folder |
| Routes/UI | `src/app/**` | server, domain, components | contain business rules or raw SQL |
| Presentational | `src/components/**` | domain types, `lib/format` | import `src/server/**` (except server actions) |

## Invariants — breaking any of these is a bug

1. **Ownership.** Every query on user data filters by the `userId` from
   `requireUser()`. Never trust a user id, item id ownership or price sent by the
   browser. Add a cross-user test for every new user-data query or action.
2. **No fabricated prices.** A price exists only if a provider returned it and it
   is stored in `price_observations`. On failure, record the error and store
   nothing. Never interpolate, fill gaps, or fall back to demo data.
3. **Demo data is always labelled.** Only the mock provider produces
   `origin = 'demo'`; the UI shows `<DemoTag />` for demo items. Demo mode requires
   `DEMO_MODE=true` (and `ALLOW_DEMO_IN_PRODUCTION=true` on production builds).
4. **Money is integer minor units** (`price_minor`, cents) + `currency`. Parse
   provider decimals with `parseDecimalToMinor`. No floats for stored amounts.
5. **Providers are normalized.** Everything downstream of a provider consumes
   `NormalizedPriceObservation` only. Providers throw `ProviderError` with a code;
   permanent codes are never retried.
6. **Idempotency.** Observations are unique on `(watchlist_item_id, dedupe_key)`;
   jobs on one-open-job-per-item; alert events on `(alert_rule_id, dedupe_key)`.
   Use `onConflictDoNothing`, never "check then insert".
7. **Scoring is deterministic** and lives in `src/domain/scoring`. No LLM/ML. If
   the rules change, bump `MODEL_VERSION` and update tests.
8. **Secrets stay on the server.** No `NEXT_PUBLIC_*` secrets, no secrets in logs
   or error messages, no provider calls from client components. New env vars go
   in `src/lib/env.ts` (lazy, grouped), `.env.example` (no values) and the README.
9. **Schema changes go through migrations.** Edit `schema.ts` → `npm run
   db:generate` → review the SQL → commit both. Never edit an applied migration.
10. **Every visible control works.** Don't render buttons, links, filters or nav
    items for features that don't exist yet.
11. **Honest copy.** No price predictions, "guaranteed", fake reviews/stats/logos,
    or hype language. Show source, last-checked time, and limited-data warnings.
12. **Scheduler endpoints** require `Authorization: Bearer $CRON_SECRET`
    (constant-time compare). Don't add unauthenticated job triggers.

## Verifying provider integrations

Never guess an external API's endpoints, fields, auth or limits. Read the
provider's current official docs first and write down what you verified in
`PROJECT_STATUS.md`. Don't claim an integration works until a real request has
succeeded. Ask for a credential only when the phase that needs it starts.

## Definition of done for any change

- `npm run check` and `npm run build` pass. CI (`.github/workflows/ci.yml`) runs both.
- New logic has tests: unit tests for `src/domain`, integration tests (real
  Postgres) for anything touching the DB, including a cross-user case.
- `PROJECT_STATUS.md` is updated (checklist, limitations, provider status).
- A new architectural choice gets a `DECISIONS.md` entry.
- Small, focused commits; don't rewrite working code without a reason.

## Design rules (UI)

Calm, neutral, typographic. Use the tokens in `src/app/globals.css`. Green =
favorable, red = unfavorable, amber = caution, and always pair color with a
text label. Prefer dividers and spacing over cards. No gradients, glow,
glassmorphism, decorative icons or emoji. The current price is the strongest
element on a screen. Must work at 360 px wide with no horizontal scroll.
