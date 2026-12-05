# Buynd

Buynd is a purchase-timing and purchase-prioritization app. You save the flights
and electronics you're considering; Buynd collects real prices on a schedule,
scores each item against its own observed price history, and ranks your Buy List
so you can see what's worth buying now and what's worth waiting on.

It describes observed prices. It does not predict prices or give financial advice.

**Status:** working prototype with a labelled demo price provider. See [PROJECT_STATUS.md](PROJECT_STATUS.md).
Docs: [requirements](docs/MVP_REQUIREMENTS.md) · [architecture](ARCHITECTURE.md) ·
[decisions](DECISIONS.md) · [contributing rules](CONTRIBUTING.md) ·
[phase prompts](docs/PHASE_PROMPTS.md).

## Local setup

Requirements: Node.js ≥ 20.9, PostgreSQL ≥ 15.

```bash
npm install
cp .env.example .env          # used by scripts and tests
```

Start the local database (Docker). It creates both `buynd` and `buynd_test`:

```bash
docker compose up -d
```

(Without Docker: create a `buynd` role with password `buynd_local_dev` and two
databases, `buynd` and `buynd_test`, owned by it.)

Fill in `.env` — generate `BETTER_AUTH_SECRET` with `openssl rand -base64 32` —
then copy it for Next.js and run migrations:

```bash
cp .env .env.local
npm run db:migrate
DATABASE_URL=postgresql://buynd:buynd_local_dev@localhost:5432/buynd_test npm run db:migrate
npm run dev
```

Open http://localhost:3000.

## Environment variables

See `.env.example` and the table in `docs/MVP_REQUIREMENTS.md §10`. Phase 1 needs
only `DATABASE_URL`, `BETTER_AUTH_SECRET`, `APP_URL` (and `TEST_DATABASE_URL` for
tests). `.env*` files are git-ignored; never commit real values.

## Database

- Schema: `src/lib/db/schema.ts`
- Change the schema, then `npm run db:generate` to create a migration in `drizzle/`.
  Review the SQL and commit it.
- `npm run db:migrate` applies pending migrations (idempotent). Run it on deploy
  before starting the new version.

## Testing

```bash
npm run check     # typecheck + lint + all tests
npm test          # unit + integration (integration needs TEST_DATABASE_URL)
npm run build
```

CI (`.github/workflows/ci.yml`) runs migrations, `npm run check`, `npm run build`
and `npm audit` against a fresh Postgres on every push.

Integration tests truncate every table in `TEST_DATABASE_URL` and refuse to run
against any other database.

## Demo mode (prototype)

The real Best Buy integration is not connected yet. Set `DEMO_MODE=true` to
use the demo provider: it generates deterministic demonstration prices, every price is
stored with `origin = demo`, and the UI shows a DEMO DATA tag and a site-wide banner.
New demo items get 45 days of labelled demo history so charts and scores can be explored.

With demo mode on, the landing page also shows **Try the demo**: it opens a temporary,
private account with six labelled demo items and a short guide (Buy List → item chart →
Movers → Add). "End demo" deletes it; unused demo accounts are deleted after 24 hours.

`DEMO_MODE` is refused on a production build unless `ALLOW_DEMO_IN_PRODUCTION=true`
is also set (for a deliberately labelled demo site).

With `DEMO_MODE=false`, flights use Duffel (below). Best Buy items can still be added,
but price checks fail with "price retrieval isn’t connected" and no price is stored.

## Duffel flight prices (Phase 6)

1. Create a **test-mode** access token in the Duffel dashboard (Developers → Access tokens;
   copy it from the creation dialog). It starts with `duffel_test_`.
2. Put it in both `.env.local` (app) and `.env` (worker): `DUFFEL_ACCESS_TOKEN=duffel_test_…`
3. Set `DEMO_MODE=false` in both files and restart `npm run dev`.

Behaviour:
- Flights are priced with `POST /air/offer_requests` (`Duffel-Version: v2`), server-side only.
- **Cheapest comparable trip** stores the cheapest offer matching the dates, passengers, cabin,
  stops and airline, and records which itinerary it was.
- **Exact itinerary** runs a search when you add the flight and asks you to pick one itinerary.
  Later checks store a price only when that same itinerary (same flights, times, cabin, stops
  and bags; SHA-256 signature) is offered; otherwise nothing is stored.
- Test mode returns Duffel's sandbox airlines and fares. They are stored with `origin = test`
  and shown with a TEST FARE tag; they are never mixed with live prices.
- Identical searches from any user share one Duffel call per 30-minute window
  (`flight_search_cache`), and every call counts toward `DUFFEL_MONTHLY_SEARCH_BUDGET`
  (default 1000/month). When it is used up, checks pause until the next month.
- Live tokens (`duffel_live_`) are refused unless `DUFFEL_ALLOW_LIVE=true`. Duffel's Services
  Agreement limits searches without bookings and bans metasearch use; get Duffel's written
  confirmation first (see PROJECT_STATUS.md).

## Scheduled collection

- One pass: `npm run worker`
- HTTP trigger for a platform cron: `POST /api/cron/refresh` with
  `Authorization: Bearer $CRON_SECRET` (returns 401 without it; disabled if unset).
  Call it every 5–15 minutes; due items are chosen from `next_check_at`.
- Intervals live in `src/config/schedule.ts`.

## Deployment

Any Node.js host for Next.js plus managed PostgreSQL. Build with `npm run build`,
run `npm run db:migrate`, start with `npm start`. Set `APP_URL` to the public
HTTPS origin. Not yet deployed.

## Known limitations

See [PROJECT_STATUS.md](PROJECT_STATUS.md#known-bugs--limitations).
