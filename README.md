# Buynd

Buynd is a purchase-timing and purchase-prioritization app. You save the flights
and electronics you're considering; Buynd collects real prices on a schedule,
scores each item against its own observed price history, and ranks your Buy List
so you can see what's worth buying now and what's worth waiting on.

It describes observed prices. It does not predict prices or give financial advice.

**Status:** Phase 1 (foundation) complete. See [PROJECT_STATUS.md](PROJECT_STATUS.md).
Docs: [requirements](docs/MVP_REQUIREMENTS.md) · [architecture](ARCHITECTURE.md) ·
[decisions](DECISIONS.md).

## Local setup

Requirements: Node.js ≥ 20.9, PostgreSQL ≥ 15.

```bash
npm install
cp .env.example .env          # used by scripts and tests
```

Create the databases (example for a local Postgres):

```bash
createuser -P buynd           # password: buynd_local_dev (local only)
createdb -O buynd buynd
createdb -O buynd buynd_test
```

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

Integration tests truncate every table in `TEST_DATABASE_URL` and refuse to run
against any other database.

## Providers and scheduler

Not implemented yet: Best Buy (Phase 5), Duffel (Phase 6), scheduled collection
(Phase 7), email alerts (Phase 8). Setup instructions will be added with each phase.

## Deployment

Any Node.js host for Next.js plus managed PostgreSQL. Build with `npm run build`,
run `npm run db:migrate`, start with `npm start`. Set `APP_URL` to the public
HTTPS origin. Not yet deployed.

## Known limitations

See [PROJECT_STATUS.md](PROJECT_STATUS.md#known-bugs--limitations).
