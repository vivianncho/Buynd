# Project Status

**Current state:** Working prototype. Phases 1–4 complete, Phase 6 (Duffel flights) built and
proven in **Duffel test mode**, plus the scheduled worker (Phase 7 core) and Movers (Phase 8,
without email alerts). With `DEMO_MODE=true` prices come from the labelled demo provider; with
`DEMO_MODE=false` flights use Duffel (test-mode fares are labelled TEST FARE). Best Buy is not
connected (blocked by its 72-hour storage term). Not yet deployed.
**Next:** Duffel's written confirmation before live mode; Phase 5 (Best Buy) once the storage
question is resolved and an API key is available.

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
- [x] "Try the demo" button (DEMO_MODE only): private temporary account, six seeded demo items,
      in-app guide, "End demo" deletes it; 24 h expiry; rate limited (D-017)
- [ ] Alerts + email (Phase 8) — not built; no Alerts UI is shown
- [ ] Real Best Buy provider (Phase 5) — blocked, see Blockers

### Phase 6 — Duffel flights
- [x] Duffel docs verified and recorded (below)
- [x] `DuffelFlightProvider` (`src/server/providers/duffel/`): offer request with timeouts,
      normalization from Duffel's response shape, error mapping (401/403 AUTH_FAILED,
      429 RATE_LIMITED honouring `ratelimit-reset`, 400/422 INVALID_INPUT, 5xx/timeout
      PROVIDER_UNAVAILABLE, malformed INVALID_RESPONSE)
- [x] Itinerary signature per spec §7, SHA-256 (`src/domain/flights/signature.ts`)
- [x] Cheapest-comparable mode: filter to constraints, store cheapest + its itinerary
- [x] Exact-itinerary mode: live search + itinerary picker on add; later checks store a price
      only for the same signature, otherwise ITINERARY_CHANGED / NO_MATCHING_OFFER, no price
- [x] Shared search cache (`flight_search_cache`, 30-minute window, across users) and
      monthly search budget (`DUFFEL_MONTHLY_SEARCH_BUDGET`, default 1000)
- [x] `test` data origin + TEST FARE label; origins never mixed; live tokens need
      `DUFFEL_ALLOW_LIVE=true`
- [x] Tests: signatures, filtering, normalization from a recorded fixture, error mapping,
      client, provider, env, and integration (no price on failure / missing itinerary,
      shared cache across users, budget)
- [x] Real request in test mode succeeded (2026-11-18, below)
- [ ] Live mode — needs Duffel's written OK (Blockers 1)

## Blockers
1. **Duffel live mode needs Duffel's written OK.** Docs verified 2026-11-18 (see
   "Duffel Flights API — verification notes"). The Services Agreement bans metasearch use and
   suspends accounts that exceed the search-to-order ratio repeatedly; zero orders count as one.
   Development proceeds in test mode only.
2. **Best Buy 72-hour storage limit.** The API Terms forbid storing Content longer than
   72 hours, which conflicts with keeping price history. Needs a decision (or written
   permission from Best Buy) before Phase 5 is built.
3. **Duffel business fit (risk D1).** Confirm with Duffel that search-only price
   tracking without bookings is permitted and what it costs.
4. **Deployment target** not chosen yet (Vercel/Render/Railway/Replit + Neon/Supabase).

## Known bugs / limitations
- Email verification and password reset are not implemented (need Resend, Phase 8).
- CSP uses `'unsafe-inline'` for scripts (nonce-based CSP planned for Phase 10).
- Dev-only advisory: `drizzle-kit` pulls an old `esbuild` (moderate, dev server
  only, not in the production bundle).

- Exact-itinerary flight mode with the demo provider (DEMO_MODE=true) behaves like a search
  signature; the itinerary picker needs Duffel.
- Duffel test mode returns sandbox airlines and fares (seen: Duffel Airways, British Airways,
  Iberia, Sun Country, Alaska, Copa) — not real prices, labelled TEST FARE.
- Flight segment times are shown as Duffel returns them (no offset; treated as local airport
  time, unverified in prose).
- "Any stops" sends Duffel's default `max_connections` (1). Trips with 2+ connections are not searched.
- Non-USD Duffel offers are filtered out (no FX); a route priced only in another currency gives
  NO_MATCHING_OFFER.
- Expired demo accounts are only cleaned up when someone starts a new demo (no scheduled cleanup yet).
- Two users who start the same uncached search at the same moment can both trigger a Duffel call;
  the first stored result wins and both see it.
- Data-confidence "successful-check consistency" input is fixed at 100% until check
  failures are counted per item.
- Not-found pages for other users' items return HTTP 200 (streamed layout) with a
  "Page not found" body; no data is exposed.

## Upcoming work
- Phase 5: Best Buy provider (needs verified docs + `BESTBUY_API_KEY`).
- Phase 6 live mode: after Duffel confirms the use case, a live token + `DUFFEL_ALLOW_LIVE=true`.
- Phase 8: alert rules, Resend email, cooldowns, alert history.

## Provider-access status
| Provider | Docs verified | Credentials | Live request succeeded |
|---|---|---|---|
| Best Buy Products API | Yes (2026-11-18, see below) — **terms conflict open** | Not requested | No |
| Duffel | Yes (2026-11-18, see below) — live-use terms open | Test token in local `.env*` | **Yes, test mode** (2026-11-18) — live not attempted |
| Resend | No | Not requested | No |

## Best Buy Products API — verification notes (2026-11-18)

Sources read: <https://bestbuyapis.github.io/api-documentation/> (API docs) and
<https://developer.bestbuy.com/legal> (API Terms of Service "Last updated, February 23, 2021",
API Operational Policy, Developer Branding Guidelines). Quotes are verbatim.

### Verified
- **Base URL / one SKU:** `GET https://api.bestbuy.com/v1/products/{sku}.json?apiKey=…`
  (docs example: `https://api.bestbuy.com/v1/products/8880044.json?apiKey=YourAPIKey`).
  Without `.json` (or `format=json` on collections) the API returns XML.
- **Auth:** query parameter `apiKey`.
- **Field selection:** `show=` with a comma list, e.g. `show=sku,name,salePrice`.
- **Fields:** `sku`, `name`, `manufacturer` (brand), `modelNumber`, `condition` ("new,
  refurbished or pre-owned"), `regularPrice`, `salePrice`, `onSale`, `priceUpdateDate`,
  `priceRestriction` (MAP / ICR: "actual selling price may not be shown until product is added
  to cart / until checkout"), `onlineAvailability`, `onlineAvailabilityUpdateDate`,
  `inStoreAvailability`, `orderable`, `url`, `image` (also `thumbnailImage`, `mediumImage`, `largeImage`).
  Docs show prices as JSON numbers (e.g. `"salePrice": 7.99`). Currency is not a field (US store, USD).
- **Response links:** "our response links will expire after seven days."
- **Status codes:** 200 OK; 400 malformed; **403 "The API key is not valid, or the allocated call
  limit has been exceeded"**; 404 item not found; 405 method not allowed; 500/501/503 server error.
- **Rate limits (Operational Policy):** Products API 50,000 calls/day and 5 calls/second. "If a
  request is made after the limit is reached, it results in an error response with a 403 status code."
- **Attribution (ToS):** "You must clearly and conspicuously attribute the source of all Content as
  received from Best Buy." Links in Content must not be modified, obscured or disabled.
- **Logo (Branding Guidelines):** apps "must feature the Best Buy logo on any page, screen, widget,
  or application where a Best Buy API has a presence", located where the implementation appears;
  only Best Buy-provided logo assets; not larger than our own branding; must not imply endorsement.
- **Naming:** Best Buy name must not be part of the app name; "You can say that your site uses Best Buy data."
- **License scope (ToS):** use "in connection with offers to sell or sales of our products and services".
  Must not use the Content "on behalf of or for the benefit of any third party (such as other retailers)
  for the purposes of analyzing, receiving or reviewing information regarding Best Buy pricing".

### Not verified / not documented
- **HTTP 429 and `Retry-After`:** not documented; over-limit is documented as **403**, the same status as a bad key.
- **Error response body format:** not documented, so bad key vs. quota exceeded cannot be told apart from documentation alone.
- **Currency field:** none documented; USD is an inference from the US-only store.
- **Logo asset download location:** not found on the pages read.

### Open conflict (blocks Phase 5 design)
ToS, Prohibited Uses: you may not "store or cache any Content except on a temporary basis not to
exceed seventy-two (72) hours solely as necessary to provide better response times for displaying
such Content." Buynd's core features (price history, 30-day average, tracked low, chart, Buy Score)
depend on keeping `price_observations` indefinitely. Storing Best Buy prices longer than 72 hours
appears to be prohibited unless Best Buy grants written permission. Decision needed before building.

## Duffel Flights API — verification notes (2026-11-18)

Sources read: <https://duffel.com/docs/api/offer-requests/create-offer-request>,
<https://duffel.com/docs/api/v2/offers/schema>, <https://duffel.com/docs/api/overview/errors>,
<https://duffel.com/docs/api/overview/response-handling/rate-limiting>,
<https://duffel.com/docs/api/overview/test-mode>, <https://duffel.com/pricing>,
<https://duffel.com/services-agreement> ("Last updated on Wed, 17 Jun 2026"). Quotes are verbatim.

### Verified
- **Create offer request:** `POST https://api.duffel.com/air/offer_requests`.
  Headers: `Authorization: Bearer <token>`, `Duffel-Version: v2` (marked "latest"),
  `Accept: application/json`, `Content-Type: application/json`, `Accept-Encoding: gzip`.
  Query: `return_offers` (default true), `supplier_timeout` ms (default 20000, "between 2 seconds
  and 60 seconds").
- **Request body `data`:** `slices[]` (`origin`, `destination`, `departure_date`; optional
  `departure_time`/`arrival_time`), `passengers[]` (`type: "adult"` or `age`, not both),
  `cabin_class` (nullable; `first` | `business` | `premium_economy` | `economy`),
  `max_connections` (default 1; 0 = direct).
- **Offer fields:** `total_amount` (string, "including taxes"), `total_currency` (ISO 4217),
  `base_amount` (string, "excluding taxes"), `tax_amount` (string, **nullable**), `expires_at`
  (ISO 8601), `owner` (airline), `conditions.refund_before_departure` / `change_before_departure`
  (`allowed`, `penalty_amount`, `penalty_currency`). Segments: `marketing_carrier`,
  `operating_carrier`, `marketing_carrier_flight_number`, `operating_carrier_flight_number`,
  `departing_at`, `arriving_at`, `origin`, `destination` (airport with `iata_code`); baggage at
  `segments[].passengers[].baggages[]` (`type`, `quantity`).
- **Errors:** body `errors[]` with `type`, `code`, `title`, `message`, `documentation_url`
  (`source` on validation errors), plus `meta.request_id`/`meta.status`. Types:
  `authentication_error`, `invalid_request_error`, `airline_error`, `invalid_state_error`,
  `validation_error`, `rate_limit_error`, `api_error`. 401 codes `access_token_not_found`,
  `expired_access_token`, `invalid_authorization_header`, `missing_authorization_header`;
  403 `insufficient_permissions`; 404 `not_found`; 429 `rate_limit_exceeded`; 502 `airline_*`;
  503/504 "Please retry later". (500/502 "You should not retry" — stated for orders/bookings.)
- **Rate limiting:** HTTP 429. Headers `ratelimit-limit`, `ratelimit-remaining`,
  `ratelimit-reset` ("in an RFC 2616 compliant human readable format", i.e. an HTTP date, not
  seconds). Window "currently set to 60 seconds but is subject to change without notice".
- **Test mode:** tokens "start with `duffel_test_`" and only see test-mode resources. Test
  searches return the sandbox airline Duffel Airways (`owner.iata_code` `ZZ`); "you won't see
  realistic flight schedules or prices."
- **Pricing (Flights):** $3.00 per confirmed order + 1% Managed Content; **excess search fee
  $0.005 per search above a 1500:1 search-to-book ratio**, charged monthly.
- **Services Agreement:**
  - 2.3: Searches = "calls to the Offer Request end-points"; "zero Orders shall be treated as one
    Order"; "Duffel reserves the right to monitor and apply a cap on your usage".
  - 9.2(b): Duffel may suspend access if "you fail to reduce your volume of Searches to the
    Search-to-Order Ratio within twenty-four (24) hours of Duffel's written notice … or if you
    exceed the Search-to-Order Ratio on multiple occasions".
  - 2.5(d): you shall not "access or use the Services for metasearch purposes (including to build
    a metasearch on top of the Duffel Platform and/or to redistribute to a metasearch platform)".
  - 2.5(e): no making the Services available to third parties "except … to offer the Travel
    Services to your customers as envisaged by this Agreement".

### Not verified
- Whether `departing_at`/`arriving_at` are local airport time (examples have no offset, e.g.
  `2020-06-13T16:38:02`; no prose says so).
- `operating_carrier` nullability; the full list of `baggages[].type` values (only `checked` seen).
- Per-endpoint rate limits. A Duffel help-centre article reportedly gives 10 searches / 60 s in
  live mode, but it returned 403 when fetched, so it is unverified.
- Whether test-mode searches count toward the search-to-order ratio or are billed.
- Whether a price-tracking app that never books counts as "metasearch" under 2.5(d) — ask Duffel.

### Observed in test mode (2026-11-18)
- Token check: `GET /air/airlines?limit=1` → 200 (not a search). A bad token gives 401
  `authentication_error/access_token_not_found`.
- `POST /air/offer_requests` CLT⇄MIA (recorded as `tests/fixtures/duffel/offer-request-round-trip.json`)
  → 201, 3 offers. Headers: `ratelimit-limit: 30`, `ratelimit-remaining`, `ratelimit-reset` as an HTTP
  date. Response includes `data.live_mode` (false), airport `time_zone`, `departing_at` without offset
  (e.g. `2027-01-20T14:42:00`), `baggages` types `checked` and `carry_on`; base + tax = total on all offers.
- End-to-end proof (JFK→LAX, 15 Jan 2027, 1 adult, economy; one search shared by both items):
  cheapest comparable stored $165.08 USD (Iberia IB 3167, source "Duffel (test mode)", origin `test`,
  observed_at 2026-11-19T04:10:14Z, taxes included); exact itinerary (Copa CM 0807 + CM 0360) stored
  $1,923.44 USD with a signature equal to the item's. 19 itineraries matched.

### Consequence for design
With no bookings, about 1500 searches per period are within the ratio. At the current schedule
(one check every 2–12 h) that is roughly 4–25 tracked flights in total, so live mode needs a hard
monthly search budget, a shared search cache, and Duffel's written confirmation of the use case.
