# Project Status

**Current phase:** Phase 1 (Foundation) — complete locally, not yet deployed.
**Next phase:** Phase 2 (Buy List CRUD).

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

## Upcoming work (Phase 2)
- Add-item flow (Flight / Electronic Product) with server-side zod validation.
- Mock provider, labelled DEMO DATA, registered only when `DEMO_MODE=true`.
- Item detail shell, disable/enable, delete with confirmation, edit preferences.

## Provider-access status
| Provider | Docs verified | Credentials | Live request succeeded |
|---|---|---|---|
| Best Buy Products API | No | Not requested | No |
| Duffel | No | Not requested | No |
| Resend | No | Not requested | No |
