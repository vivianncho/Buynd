# Project Status

**Current state:** Working prototype. Phases 1–4 complete, plus the scheduled
worker (Phase 7 core) and Movers (Phase 8, without email alerts). Prices come from a
clearly labelled **demo provider**; real Best Buy / Duffel integrations are not
connected (docs unverified). Not yet deployed.
**Next:** Phase 5 (Best Buy) once docs + API key are available.

## Checklist

### Phase 0 — Requirements and risks
- [x] MVP requirements document (`docs/MVP_REQUIREMENTS.md`)
- [x] Assumptions, unsupported cases, flight tracking-mode definitions
- [x] Folder architecture, schema, PriceProvider + Buy Score interfaces, job design
- [x] Environment variable list (values not requested)
- [x] Definition of Done + dependency-ordered plan
- [ ] **Verify Duffel docs, terms, pricing and limits** — blocked (see Blockers)
- [ ] **Verify Best Buy API docs, key access, terms and limits** — blocked

### Phase 1 — Foundation
- [x] Next.js 16 + TypeScript + Tailwind project structure
- [x] Lazy environment validation (`src/lib/env.ts`), DEMO_MODE refused in production
- [x] PostgreSQL connection (Drizzle + postgres.js)
- [x] Full schema + initial migration (`drizzle/0000_initial_schema.sql`), migration runner
- [x] Email/password auth (Better Auth), DB sessions, rate-limited sign-in/up
- [x] Ownership-scoped repository + integration tests
- [x] Base navigation, landing page, sign-in/up, empty Buy List
- [x] Loading, error, global-error and not-found boundaries
- [x] Security headers, optimistic route guard
- [ ] Deployed — needs a hosting target and managed Postgres (see Blockers)

Exit criteria: register/login ✓ (integration tests + browser smoke test) ·
cross-user access denied ✓ (tests) · migrations run ✓ · production build ✓ ·
**deploy: not yet done**.

### Prototype (Phases 2–4, 7 core, Movers)
- [x] Add flight / Best Buy product with server-side zod validation; unsupported retailers explained
- [x] Best Buy URL / SKU parsing (`skuId=` and `/<sku>.p`), look-alike hosts rejected
- [x] Item detail: price, change, stats, interactive chart (1W/1M/3M/ALL, real points only,
      gaps shown as breaks), "Why this score?", score change, flight tax/expiry notes
- [x] Pause/resume, target price, delete with confirmation, manual refresh with cooldowns
- [x] Statistics module + Buy Score V1 module (all thresholds unit-tested)
- [x] Ranked dashboard with Best Opportunity, working sorts, stale/unavailable states
- [x] Movers: biggest drops, near tracked lows, best scores, recently improved
- [x] Price pipeline: validate → idempotent observation → score → next check
- [x] Worker: enqueue (one open job per item), `FOR UPDATE SKIP LOCKED` claiming with lease,
      exponential backoff, permanent errors not retried; `/api/cron/refresh` (Bearer CRON_SECRET)
      and `npm run worker`
- [x] Demo provider (DEMO_MODE only, every price labelled DEMO DATA); unconnected providers fail
      honestly with NOT_CONFIGURED and store nothing
- [ ] Alerts + email (Phase 8) — not built; no Alerts UI is shown
- [ ] Real Best Buy (Phase 5) / Duffel (Phase 6) providers

## Blockers
1. **Provider docs unreachable from the build environment.** `duffel.com`,
   `bestbuyapis.github.io` and `developer.bestbuy.com` are blocked by the session's
   network policy. Allow them (or verify manually) before Phase 5/6.
2. **Duffel business fit (risk D1).** Confirm with Duffel that search-only price
   tracking without bookings is permitted and what it costs.
3. **Deployment target** not chosen yet (Vercel/Render/Railway/Replit + Neon/Supabase).

## Known bugs / limitations
- Email verification and password reset are not implemented (need Resend, Phase 8).
- CSP uses `'unsafe-inline'` for scripts (nonce-based CSP planned for Phase 10).
- Dev-only advisory: `drizzle-kit` pulls an old `esbuild` (moderate, dev server
  only, not in the production bundle).

- Exact-itinerary flight mode is accepted and stored, but selecting a specific itinerary
  needs real Duffel offers (Phase 6); in demo mode it behaves like a search signature.
- Data-confidence "successful-check consistency" input is fixed at 100% until check
  failures are counted per item.
- Not-found pages for other users' items return HTTP 200 (streamed layout) with a
  "Page not found" body; no data is exposed.

## Upcoming work
- Phase 5: Best Buy provider (needs verified docs + `BESTBUY_API_KEY`).
- Phase 6: Duffel provider, exact-itinerary selection.
- Phase 8: alert rules, Resend email, cooldowns, alert history.

## Provider-access status
| Provider | Docs verified | Credentials | Live request succeeded |
|---|---|---|---|
| Best Buy Products API | No | Not requested | No |
| Duffel | No | Not requested | No |
| Resend | No | Not requested | No |
