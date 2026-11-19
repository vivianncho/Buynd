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

Real Best Buy and Duffel integrations are not connected yet. Set `DEMO_MODE=true` to
use the demo provider: it generates deterministic demonstration prices, every price is
stored with `origin = demo`, and the UI shows a DEMO DATA tag and a site-wide banner.
New demo items get 45 days of labelled demo history so charts and scores can be explored.

`DEMO_MODE` is refused on a production build unless `ALLOW_DEMO_IN_PRODUCTION=true`
is also set (for a deliberately labelled demo site).

With `DEMO_MODE=false`, items can still be added, but price checks fail with
"price retrieval isn’t connected" and no price is stored.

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
