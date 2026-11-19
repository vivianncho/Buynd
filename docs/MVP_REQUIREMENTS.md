# Buynd — MVP Requirements (Phase 0)

Condensed from the product specification. This is the working requirements
document; the full spec remains the source of truth for wording and design rules.

## 1. Product in one sentence

A purchase-timing and purchase-prioritization app: users save the flights and
electronics they are considering, Buynd collects real prices on a schedule,
scores each item 0–100 against its own observed history, and ranks the list so
the user can see what is worth buying now and what is worth waiting on.

**Price trackers track prices. Buynd prioritizes purchases.**

## 2. Question the MVP must answer

> Will users save several purchases and use a ranked, explainable score to
> decide which to buy now?

## 3. Scope

| In scope (MVP) | Explicitly out of scope |
|---|---|
| Flights via Duffel | Hotels, tickets, sneakers, cars, other categories |
| Electronics via Best Buy Products API | Amazon, multi-retailer, scraping |
| Email + password accounts | Social login, mobile apps, extensions |
| Buy List, Item Detail, Movers, Alerts screens | Booking, purchasing, payments, affiliate links |
| Scheduled price collection + manual refresh (throttled) | Every-second polling, global market scanning |
| Deterministic, explainable Buy Score | ML/LLM predictions of any kind |
| Email alerts (Resend) | Push / SMS |

## 4. Functional requirements

**Accounts**
- R1 Register, sign in, sign out with email + password (≥10 chars).
- R2 A user can read or change only their own items, alerts and history.

**Buy List**
- R3 Add a flight (origin, destination, depart date, optional return, passengers,
  cabin, nonstop-only, optional airline, tracking mode) or a Best Buy product (URL
  or SKU, optional target price). All validation server-side.
- R4 Unsupported retailers are rejected with a clear explanation.
- R5 Edit supported preferences, disable tracking, delete (with confirmation).
- R6 Dashboard ranks active items by Buy Score with a "Best opportunity right now"
  summary; sortable by Buy Score, largest drop, current price, recently updated.
- R7 Each row: rank, name, category, price + currency, $ and % change, score,
  recommendation, sparkline, last checked, stale warning.

**Prices**
- R8 Every price is a stored, timestamped `PriceObservation` from a real provider
  (or the labelled mock provider in demo/dev). No synthetic fill-in, ever.
- R9 Collection on a configurable schedule (see `src/config/schedule.ts`); manual
  refresh only if the latest observation is ≥30 min old, no job is running, and
  per-user/per-item cooldowns allow it.
- R10 UI shows source, last checked, tracking start, observation count, currency,
  tax/fee inclusion, offer expiry, stale warning.

**Analytics**
- R11 Statistics: current, previous, $/% change, 7d/30d averages, tracked low/high,
  observation count, tracking duration, % above low, % below average, staleness,
  confidence.
- R12 Buy Score per spec §12 (35/30/20/15 points), labels BUY ≥85, GOOD PRICE 70–84,
  WATCH 50–69, WAIT 30–49, EXPENSIVE <30, INSUFFICIENT DATA when history is too thin.
- R13 "Why this score?" breakdown and score-change explanation.
- R14 Item detail chart (1W / 1M / 3M / ALL) of actual observations only.

**Movers & alerts**
- R15 Movers computed from the user's own tracked items: Biggest Drops, Near Tracked
  Lows, Best Buy Scores, Recently Improved.
- R16 Alert rules: % drop, target price, near tracked low, score crosses 70 / 85,
  score increase ≥ N. Cooldowns; one email per triggering observation (idempotent).

## 5. Non-functional requirements

- Provider calls only on the server; no secrets in the browser bundle.
- Money as integer minor units; ratios computed from integers.
- Concurrency-safe job claiming; retries with exponential backoff; permanent
  errors are not retried.
- Demo data is always labelled DEMO DATA and is impossible in production
  (`DEMO_MODE` is rejected when `NODE_ENV=production`).
- Accessible (WCAG AA contrast, keyboard, labels), responsive down to 360 px.
- Every visible control works. No fabricated social proof or predictions.

## 6. Assumptions

1. **Hosting:** a Node.js host for Next.js (Vercel, Render, Fly, Railway or a Replit
   Reserved VM) plus any managed PostgreSQL 15+ (Neon, Supabase Postgres, RDS).
   Not tied to Supabase-specific services (see DECISIONS.md D-002).
2. **Scheduler:** an external cron (Vercel Cron, Supabase Cron, GitHub Actions, or a
   Replit Scheduled Deployment) calls a protected endpoint every 5–15 min; the
   worker decides which items are due. Sub-minute precision is not needed.
3. **Currency:** USD for the MVP. Observations in another currency are stored but
   excluded from statistics for that item (no FX conversion).
4. **Flights:** adults only for the MVP (passenger count = adults). Child/infant
   fares deferred.
5. **Best Buy:** US catalogue, new condition by default; open-box/refurbished are
   tracked as different signatures and never mixed with new.
6. **Email verification** is deferred until Resend is configured (Phase 8). Until
   then, accounts are usable without verifying email; alert emails will require a
   verified address.
7. **Timezone:** stored in UTC; displayed in the browser's timezone. Flight dates are
   airport-local calendar dates.
8. Users accept that a score built from a few observations is weak; the UI says so.

## 7. Flight tracking modes

| | Cheapest comparable trip | Exact itinerary |
|---|---|---|
| Question answered | "What is the cheapest trip matching my preferences?" | "What happened to the price of *this* itinerary?" |
| Identity | **Search signature**: `ORIG-DEST|depart|return|pax|cabin|maxStops|airline?` | **Itinerary signature** (below) |
| Each check | Search, filter offers to the constraints, store the cheapest | Search, find the offer whose itinerary signature matches; store its price |
| When the flight changes | Expected: a different flight may be cheapest next time; the observation stores which itinerary it was | If no offer matches → `ITINERARY_CHANGED`/`NO_MATCHING_OFFER`, **no price stored**; UI says the itinerary isn't currently offered |
| Comparisons | Compared as "cheapest matching trip", never labelled an exact-flight drop | True like-for-like history |

Itinerary signature (deterministic, provider-independent):

```
<slice>:<marketing carrier>-<flight no>/<operating carrier>|<orig>-<dest>|<local departure ISO>
… one line per segment, slices in order …
CABIN=<cabin>|STOPS=<n>|BAGS=<checked bag count or UNKNOWN>
```

Hashing (SHA-256) of the canonical string gives the stored `item_signature`.
Provider offer ids are stored only as `source_external_id` and never used as identity.
Expired offers (past `offer_expires_at`) are shown as "This offer has expired; the
price is historical" and never as bookable.

## 8. Unsupported cases (MVP)

- Any retailer other than Best Buy (clear message, no scraping).
- Multi-city / open-jaw flights; more than 9 passengers; child/infant pricing.
- Non-USD display currencies; FX conversion.
- Marketplace (third-party seller) listings on Best Buy.
- Price predictions, "price will rise" messaging.

## 9. Provider access, terms, limits and costs — RISKS

> **Update 2026-11-18:** Best Buy and Duffel docs and terms have now been verified; see the
> verification notes in `PROJECT_STATUS.md`, which supersede the hypotheses below.
>
> ⚠️ **Original note (Phase 0).** The official documentation hosts (`duffel.com`,
> `bestbuyapis.github.io`, `developer.bestbuy.com`) were blocked by this build
> environment's network policy, so nothing below has been checked against current
> docs. The spec forbids guessing; each item is a hypothesis to verify at the
> start of Phase 5 / Phase 6 before any code depends on it.

**Duffel (flights)** — highest product risk
- D1 *Business-model fit.* Duffel is a booking API. Its pricing has historically
  included per-order fees and charges when searches greatly exceed bookings
  (search-to-book ratio). A price-tracking product that never books may incur
  search charges or fall outside acceptable use. **Must confirm with Duffel
  before enabling live mode.** Mitigations: test mode for development; low
  default check frequency; one search per item per check; dedupe identical
  searches across users (shared search cache keyed by search signature).
- D2 *Live access* likely requires account verification; test mode uses a
  sandbox airline, so "real price" exit criteria need live access.
- D3 *Offers expire* within minutes–hours; store a normalized observation
  immediately; never show an expired offer as bookable.
- D4 *Rate limits* likely signalled via HTTP 429 and rate-limit headers — the
  worker must honour them (verify header names).
- D5 *API versioning* via a version header — pin it and verify the value.
- D6 *Display terms* — check whether fares may be shown without a booking flow.

**Best Buy Products API (electronics)**
- B1 *Key availability.* Keys are issued through the Best Buy developer portal;
  approval policies may have tightened (e.g. business email requirements).
  Confirm a key can be obtained before Phase 5.
- B2 *Rate limits* (historically per-second and per-day caps) — confirm and set
  worker concurrency accordingly. At 3-hour checks, 1,000 items ≈ 8,000 calls/day.
- B3 *Caching / retention terms* may limit how long product data (names, images,
  prices) can be stored or require refreshing. We store minimal fields and a
  price history; confirm price history retention is allowed.
- B4 *Attribution* requirements (logo/text/link back) — implement as specified.
- B5 *URL formats* — confirm SKU location in current product URLs (`skuId=` query
  and/or path segment) and support both if present.

**Other**
- O1 Resend: requires a verified sending domain; free tier caps daily sends.
- O2 Hosting cron granularity differs by platform (some free tiers allow daily only).

## 10. Environment variables (values are not requested yet)

| Variable | Phase | Purpose | Secret |
|---|---|---|---|
| `DATABASE_URL` | 1 | PostgreSQL connection | yes |
| `BETTER_AUTH_SECRET` | 1 | Signs session/auth tokens (≥32 chars) | yes |
| `APP_URL` | 1 | Public base URL; CSRF origin | no |
| `DEMO_MODE` | 1 | Enables labelled demo data (never in production) | no |
| `TEST_DATABASE_URL` | 1 | Integration-test database | yes (local) |
| `BESTBUY_API_KEY` | 5 | Best Buy Products API | yes |
| `DUFFEL_ACCESS_TOKEN` | 6 | Duffel API (test or live) | yes |
| `CRON_SECRET` | 7 | Bearer token for the scheduler endpoint | yes |
| `RESEND_API_KEY` | 8 | Transactional email | yes |
| `ALERT_FROM_EMAIL` | 8 | Verified sender address | no |

None are `NEXT_PUBLIC_*`; nothing is exposed to the browser.

## 11. Definition of Done (MVP)

- [ ] 1 Authentication works (register, sign in, sign out) — *Phase 1 ✓ locally*
- [ ] 2 User data is private (ownership tests pass) — *Phase 1 ✓ for items*
- [ ] 3 User can add a supported Best Buy product
- [ ] 4 App retrieves and stores its real current price
- [ ] 5 User can search and save a Duffel-supported flight
- [ ] 6 App retrieves and stores a real flight-price observation
- [ ] 7 Scheduled jobs collect additional observations
- [ ] 8 Historical charts use real stored observations
- [ ] 9 Statistics calculate correctly (unit-tested)
- [ ] 10 Buy Scores calculate correctly (all thresholds unit-tested)
- [ ] 11 Insufficient data is clearly identified
- [ ] 12 Dashboard ranks the user's items
- [ ] 13 Alerts can be configured and delivered
- [ ] 14 Provider failures display honestly
- [ ] 15 Prices show source and last-checked time
- [ ] 16 Every visible interactive control functions
- [ ] 17 Works on desktop and mobile
- [ ] 18 Deployed app exposes no secrets
- [ ] 19 No production page presents demo prices as real
- [ ] 20 Automated tests cover critical business logic

Each phase is "done" only when its exit criteria in §12 are met **and**
`npm run check` (typecheck + lint + tests) and `npm run build` pass.

## 12. Implementation plan (dependency order)

| Phase | Deliverable | Depends on | Exit criteria |
|---|---|---|---|
| 0 | This document, ARCHITECTURE, DECISIONS, STATUS | — | Reviewed |
| 1 | Foundation: Next.js, env validation, Postgres, migrations, auth, ownership layer, nav, boundaries | 0 | Register/login works; cross-user access denied in tests; migrations run; builds |
| 2 | Buy List CRUD (add/view/edit/disable/delete), validation, empty state; mock provider labelled DEMO | 1 | Private list fully manageable; every control works |
| 3 | Observations, statistics module, chart, staleness, insufficient-data state | 2 | Repeated observations form a valid history; stats unit-tested |
| 4 | Buy Score module, breakdown, score history, ranking | 3 | Threshold tests; ranking correct; honest low-data state |
| 5 | Best Buy provider (verify docs + key first) | 4 | Real price stored; failures never create prices |
| 6 | Duffel provider, both tracking modes, signatures (verify docs + terms first) | 4 | Real trip searched/saved; unlike itineraries never compared |
| 7 | Scheduler endpoint, job claiming (`FOR UPDATE SKIP LOCKED`), retries, manual refresh limits | 5, 6 | Two workers can't duplicate; retries safe; limits respected |
| 8 | Alert rules, evaluation, Resend delivery, cooldowns, Movers | 7 | One alert per meaningful change; no spam |
| 9 | Trust & visual polish, a11y, mobile, formatting, timezones | 8 | Design checklist (spec §25) passes |
| 10 | Security/index/cost review, E2E, deploy, monitoring, docs, demo mode | 9 | DoD §11 complete |

Credentials are requested only when a phase needs them (Best Buy key at Phase 5,
Duffel token at Phase 6, cron secret at 7, Resend at 8).

## 13. Design review checklist (from the spec)

Before considering any screen complete:

1. Does it resemble a generic AI-generated dashboard?
2. Are there too many cards?
3. Are there unnecessary gradients, shadows, pills, icons, or animations?
4. Does every visible element serve a purpose?
5. Can a first-time user understand the screen within five seconds?
6. Is the current price immediately identifiable?
7. Is BUY / GOOD PRICE / WATCH / WAIT clear?
8. Can the user understand why the recommendation was made?
9. Does the interface communicate uncertainty honestly?
10. Are the data source and freshness visible?
11. Would a user trust this screen before making a $500 purchase?
12. Does every button, filter, and control function?
13. Is any social proof fabricated?
14. Is any language making an unsupported prediction?
15. Is the mobile experience usable?

If a problem is found, simplify before adding anything else.
