# Buynd

**A purchase-timing platform: of everything I'm thinking about buying, what should I buy now and what should I wait on?**

Price trackers answer *"did this price change?"* Buynd answers *"which of the purchases
I'm considering is the best buying opportunity right now?"* Users save the flights and
electronics they're considering. Buynd collects prices on a schedule, stores every
observation as a time series, scores each item 0–100 against its own price history,
and ranks the whole list from strongest to weakest opportunity, with the reasoning shown.

> Price trackers track prices. Buynd prioritizes purchases.

Buynd describes observed prices. It does not predict prices or give financial advice.

**Status:** working prototype. Flights run on the Duffel API (test mode); electronics run on a
clearly labelled demo data source while the Best Buy integration is pending. See
[PROJECT_STATUS.md](PROJECT_STATUS.md).

---

## Contents

- [What it does](#what-it-does)
- [How it works](#how-it-works)
- [The Buy Score](#the-buy-score)
- [Data model](#data-model)
- [Data quality and integrity](#data-quality-and-integrity)
- [Skills demonstrated](#skills-demonstrated)
- [Tech stack](#tech-stack)
- [Getting started](#getting-started)
- [Project documentation](#project-documentation)

---

## What it does

| Screen | Purpose |
|---|---|
| **My Buy List** | The user's saved purchases ranked by Buy Score, with a "Best opportunity right now" summary. Sortable by score, largest drop, current price and recency. Each row shows price, $ and % change, a 30-day trend line, the score, the recommendation and when it was last checked. |
| **Add to Buy List** | Add a flight (route, dates, passengers, cabin, nonstop, airline, tracking mode) or a Best Buy product (link or SKU, optional target price). All input is validated on the server. |
| **Item detail** | Current price, an interactive price-history chart (1W / 1M / 3M / ALL), 7- and 30-day averages, tracked low and high, observation count, source and freshness, plus a "Why this score?" breakdown and score-change history. |
| **Movers** | Biggest drops, items near their tracked lows, best Buy Scores, and recently improved scores, all calculated from the user's own tracked items. |

Recommendations: **BUY** (85–100) · **GOOD PRICE** (70–84) · **WATCH** (50–69) ·
**WAIT** (30–49) · **EXPENSIVE** (0–29) · **LIMITED DATA** when history is too thin to judge.

### Two ways to track a flight

| | Cheapest comparable trip | Exact itinerary |
|---|---|---|
| Question answered | "What is the cheapest trip matching my preferences?" | "What happened to the price of *this* itinerary?" |
| Identity | Search signature (route, dates, passengers, cabin, stops, airline) | SHA-256 hash of the carriers, flight numbers, airports, departure times, cabin, stops and bags |
| If the flights change | Expected; the observation records which itinerary was cheapest | Nothing is stored. Different flights are never compared as if they were the same. |

---

## How it works

```
                 ┌─────────────── scheduler (cron, every 5–15 min) ───────────────┐
                 ▼                                                                 │
   1. Enqueue items whose next_check_at is due  (max one open job per item)        │
   2. Claim jobs   (FOR UPDATE SKIP LOCKED + lease; parallel workers never collide)│
   3. Extract      provider API: Duffel / Best Buy / labelled demo source          │
   4. Transform    normalize to one provider-independent observation format        │
   5. Validate     price > 0, currency, item identity, outlier check               │
   6. Load         INSERT price_observations ... ON CONFLICT DO NOTHING (idempotent)│
   7. Analyze      statistics → Buy Score → stored with model version              │
   8. Schedule     next check from category rules (closer departure = more often) ─┘
                   failures: retry with exponential backoff; permanent errors stop
```

- **Collection is scheduled, not real-time.** Flight checks run every 2–12 hours, depending
  on how close departure is; electronics every 3 hours. Manual refreshes are rate-limited.
  Intervals are configuration (`src/config/schedule.ts`), not hard-coded.
- **Cost control.** Identical flight searches from different users share one API call per
  30-minute window (`flight_search_cache`), and a monthly search budget caps provider usage.
- **Provider abstraction.** Every source implements one `PriceProvider` interface, so the
  analytics, scoring and UI never depend on any provider's response format. New categories
  or retailers plug in without touching the scoring code.

---

## The Buy Score

A deterministic, explainable 0–100 score. No black-box model: every point can be traced to
a rule, and the breakdown is shown to the user.

| Component | Max | How it's calculated |
|---|---|---|
| Price vs. 30-day average | 35 | ≥15% below → 35 · 10–15% → 28 · 5–10% → 20 · 0–5% → 10 · at or above → 0 |
| Distance from tracked low | 30 | within 2% → 30 · ≤5% → 25 · ≤10% → 15 · ≤20% → 5 · more → 0 |
| Recent price direction | 20 | vs. ~7 days ago: dropped ≥15% → 20 · ≥10% → 15 · ≥5% → 10 · flat (±2%) → 5 · rising → 0 |
| Data confidence | 15 | sample size (number of observations) and tracking duration |

- **Sample-size guardrail:** fewer than 3 observations or under 1 day of history returns
  *LIMITED DATA* instead of a label. Confidence is reported as limited, moderate or strong.
- **Plain-language explanation:** e.g. *"Current price is 10.3% below its 30-day average and
  2.4% above the lowest price tracked."*
- **Model versioning:** each stored score records `model_version`, so historical scores stay
  interpretable if the rules change.
- **Descriptive, not predictive, by design.** The score compares today's price with prices
  actually observed. The product never claims to forecast prices.

---

## Data model

PostgreSQL, 12 tables, managed through versioned SQL migrations (`drizzle/`).

| Table | Role |
|---|---|
| `users`, `sessions`, `accounts`, `verifications`, `rate_limits` | Authentication and abuse protection |
| `watchlist_items` | What each user tracks: category, tracking mode, identity signature, search parameters (JSONB), scheduling state |
| `price_observations` | **Time-series fact table**: one row per successful price check (amount in integer cents, currency, source, availability, tax/fee flags, offer expiry, data origin, anomaly flag, idempotency key) |
| `buy_scores` | Score history: score, label, explanation, component breakdown (JSONB), confidence, model version |
| `price_jobs` | Collection job queue: status machine (pending → processing → completed / retry_scheduled / failed), attempts, lease, safe error codes |
| `flight_search_cache` | Shared search results per 30-minute window, to reduce API calls |
| `alert_rules`, `alert_events` | Alert configuration and history (schema in place; delivery is the next phase) |

**Design choices**
- Indexes are matched to the real access patterns: `(watchlist_item_id, observed_at DESC)` for
  history, `(active, next_check_at)` for the scheduler, `(status, scheduled_for)` for job claiming.
- Constraints enforce data rules in the database itself: `CHECK (price_minor > 0)`, score
  range 0–100, a partial unique index for one open job per item, and unique idempotency keys.
- Money is stored as **integer minor units** (cents) and parsed from provider decimal strings
  without floating-point arithmetic.
- Every user-owned row cascades from `users`. All queries are scoped to the signed-in user,
  with cross-user access tests.

---

## Data quality and integrity

| Problem | How Buynd handles it |
|---|---|
| Missing, zero or negative prices | Rejected at validation and by a database `CHECK` constraint |
| Outliers / implausible prices | Flagged if the price deviates more than 60% from the median of recent observations; stored, but excluded from statistics |
| Duplicate observations | Idempotency key per job, enforced by a unique index (safe under retries and concurrent workers) |
| Currency mismatches | Validated against the item's currency; mismatched rows are excluded from statistics and counted |
| Different items compared as the same | Itinerary/product signatures; an exact itinerary that disappears produces no price, not a substitute |
| Gaps in the data | Never interpolated. Charts draw a visible break, and stale prices carry a warning |
| Provider outages | Error recorded with a safe code; previous history stays visible; no fabricated price |
| Test vs. demo vs. live data | Every observation carries `origin` (`live` / `test` / `demo`); origins are labelled in the UI and never mixed |

---

## Skills demonstrated

What this project demonstrates, in the terms used in data, analytics and product job
descriptions. Each item points to where it lives in the code.

### Data analytics / data science

| Skill | Evidence in this project |
|---|---|
| **SQL and writing queries** | PostgreSQL queries for history, ranking inputs, job claiming (`FOR UPDATE SKIP LOCKED`), idempotent inserts (`ON CONFLICT DO NOTHING`), and raw SQL in the job worker (`src/server/jobs/worker.ts`) |
| **Data models and database design** | 12-table normalized schema with foreign keys, enums, CHECK constraints, partial unique indexes and access-pattern indexes; versioned migrations (`src/lib/db/schema.ts`, `drizzle/`) |
| **ETL / data pipelines** | Extract from the Duffel API → transform into a common observation format → validate → load into a time-series table, on a schedule (`src/server/prices/refresh.ts`, `src/server/providers/`) |
| **Data collection systems** | Scheduled collection with adaptive frequency, a job queue, leases, exponential-backoff retries and a monthly API budget (`src/server/jobs/`, `src/config/schedule.ts`) |
| **Data cleaning, structuring and data quality** | Validation, outlier flagging, deduplication, currency checks, origin labelling, no interpolation (see [Data quality](#data-quality-and-integrity)) |
| **Statistical techniques** | 7- and 30-day moving averages, absolute and % change, tracked low/high, distance from low, median-based outlier detection, confidence by sample size and duration (`src/domain/stats/stats.ts`) |
| **Trend and pattern analysis** | Price-history time series, recent-direction scoring, Movers (biggest drops, near lows, improving scores) (`src/server/buy-list/movers.ts`) |
| **Performance indicators / KPIs** | Designed the Buy Score as a 0–100 KPI with a transparent component breakdown, thresholds and versioning (`src/domain/scoring/score.ts`) |
| **Segmentation techniques** | Rule-based segmentation of items into recommendation tiers (BUY → EXPENSIVE) and Movers cohorts |
| **Data visualization and reporting** | Interactive time-series chart with honest axis scaling and gap handling, sparklines, and a ranked dashboard (`src/components/price-chart.tsx`, `src/app/(app)/buy-list/page.tsx`) |
| **Programming** | TypeScript / JavaScript (Node.js, React); JSON data handling; zod schemas for input and response validation |
| **Testing and validation** | 164 automated unit and integration tests, including every scoring threshold and statistical edge case (`tests/`) |

### Business analytics

| Skill | Evidence in this project |
|---|---|
| **Requirements analysis** | Turned a long product brief into a concise MVP requirements document with assumptions, scope and unsupported cases (`docs/MVP_REQUIREMENTS.md`) |
| **KPI and metric definition** | Defined how "a good time to buy" is measured, including thresholds, labels and when data is too thin to judge |
| **Cost and vendor analysis** | Reviewed provider pricing, rate limits and terms of service (Duffel, Best Buy); designed a shared search cache and monthly budget to control API cost (`PROJECT_STATUS.md`) |
| **Risk assessment** | Risk register for provider access, terms, cost and deployment, with mitigations |
| **Report writing and documentation** | Architecture, decision log (alternatives considered and why), and status reports (`ARCHITECTURE.md`, `DECISIONS.md`, `PROJECT_STATUS.md`) |
| **Presenting findings** | Dashboard design that leads with the answer ("best opportunity right now") and explains the evidence in plain language |

### Product

| Skill | Evidence in this project |
|---|---|
| **Product strategy and positioning** | Positioned against single-category price trackers: "Price trackers track prices. Buynd prioritizes purchases." |
| **Hypothesis-driven MVP scoping** | MVP built to test one question: *will users save several purchases and use a ranked, explainable score to decide which to buy now?* Two categories, explicit out-of-scope list |
| **User journey and UX design** | End-to-end journey from sign-up to a ranked decision; designed loading, empty, stale, failure, limited-data and demo states |
| **Prioritization and roadmapping** | Dependency-ordered phases (foundation → Buy List → observations → score → providers → scheduler → alerts → polish → launch), each with exit criteria |
| **Trust, transparency and ethics** | No fabricated prices, social proof or predictions; every price shows its source and freshness; demo/test data always labelled |
| **Accessibility** | Keyboard navigation, focus states, labelled controls, chart text alternatives, colour always paired with text |
| **Definition of Done and acceptance criteria** | 20-point MVP Definition of Done and per-phase exit criteria |

### Software development methodology

- Iterative, phase-by-phase delivery with exit criteria and a status checklist
- Version control with focused commits; CI on every push (migrations, type checks, lint,
  tests, production build, dependency audit) via GitHub Actions
- Decision records, schema migrations, environment-variable validation, security headers,
  rate limiting, and ownership tests

---

## Tech stack

| Layer | Technology |
|---|---|
| Frontend | Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS, Recharts |
| Backend | Next.js server components and server actions, Node.js |
| Database | PostgreSQL 16, Drizzle ORM, SQL migrations |
| Auth | Better Auth (email + password, database sessions, rate limiting, CSRF origin checks) |
| Data providers | Duffel Flights API (test mode); Best Buy Products API (planned); labelled demo provider |
| Scheduling | Protected cron endpoint + CLI worker with a Postgres-backed job queue |
| Testing / CI | Vitest (unit + integration tests on real Postgres), GitHub Actions |
| Local dev | Docker Compose (Postgres) |

---

## Getting started

Requirements: Node.js ≥ 20.9, Docker (or PostgreSQL ≥ 15).

```bash
npm install
cp .env.example .env
docker compose up -d          # creates the buynd and buynd_test databases
```

Fill in `.env` (generate `BETTER_AUTH_SECRET` with `openssl rand -base64 32`), then:

```bash
cp .env .env.local
npm run db:migrate
DATABASE_URL=postgresql://buynd:buynd_local_dev@localhost:5432/buynd_test npm run db:migrate
npm run dev                   # http://localhost:3000
```

| Command | What it does |
|---|---|
| `npm run check` | Type check + lint + all tests |
| `npm run build` | Production build |
| `npm run worker` | One scheduled price-collection pass |
| `npm run db:generate` | Create a migration after editing `src/lib/db/schema.ts` |

### Data sources

- **Demo mode** (`DEMO_MODE=true`): generated demonstration prices, each stored with
  `origin = demo` and shown with a DEMO DATA tag and a site-wide banner. Refused on a production
  build unless `ALLOW_DEMO_IN_PRODUCTION=true` is also set.
- **Duffel flights** (`DEMO_MODE=false`): create a test-mode token in the Duffel dashboard and
  set `DUFFEL_ACCESS_TOKEN=duffel_test_…` in `.env.local` and `.env`. Test fares are labelled
  TEST FARE. Live tokens are refused unless `DUFFEL_ALLOW_LIVE=true`. Duffel's terms limit
  searches without bookings, so get Duffel's written confirmation before going live.
  `DUFFEL_MONTHLY_SEARCH_BUDGET` (default 1000) caps usage.
- **Best Buy**: not connected yet; items can be saved, and price checks report that the
  provider isn't connected instead of inventing a price.

### Scheduled collection

Run `npm run worker`, or have a platform cron call `POST /api/cron/refresh` with
`Authorization: Bearer $CRON_SECRET` every 5–15 minutes. It returns 401 without the secret
and is disabled if `CRON_SECRET` is unset.

### Deployment

Any Node.js host plus managed PostgreSQL: `npm run build`, `npm run db:migrate`, `npm start`,
with `APP_URL` set to the public HTTPS origin. Not yet deployed.

---

## Project documentation

| Document | Contents |
|---|---|
| [docs/MVP_REQUIREMENTS.md](docs/MVP_REQUIREMENTS.md) | Requirements, assumptions, risks, Definition of Done, roadmap |
| [ARCHITECTURE.md](ARCHITECTURE.md) | System design, data flow, provider abstraction, security boundaries |
| [DECISIONS.md](DECISIONS.md) | Architecture decisions, alternatives considered, reasons |
| [PROJECT_STATUS.md](PROJECT_STATUS.md) | Progress, blockers, known limitations, provider access |
| [CONTRIBUTING.md](CONTRIBUTING.md) | Code layout rules and invariants for every change |
| [docs/PHASE_PROMPTS.md](docs/PHASE_PROMPTS.md) | Step-by-step prompts for the remaining phases |
