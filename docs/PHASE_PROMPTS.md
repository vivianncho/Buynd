# Phase prompts for an AI coding assistant in VS Code

Use these one at a time, in order. Each prompt is one phase. Start a fresh
conversation for each phase. When a phase finishes, review the diff, run the
app, commit, then move to the next one.

The architecture rules that keep the app from breaking are in
`CONTRIBUTING.md`. The setup prompt creates a local, git-ignored instruction file
that points the assistant to those rules in every session, and turns off
assistant attribution, so commits show only you as the author. The prompts below
only add what is specific to each phase.

---

## 0. One-time setup on your computer

1. Install Node.js 22, Docker Desktop and VS Code with your AI assistant extension.
   Make sure git uses your own name and email:
   `git config --global user.name "Your Name"` and
   `git config --global user.email "<your GitHub noreply email>"`.
2. Clone the repo and open the folder in VS Code:
   ```bash
   git clone https://github.com/vivianncho/Buynd.git && cd Buynd
   git checkout claude/dazzling-mendel-wjn5py
   ```
3. Paste this into the assistant:

```text
Set up this project locally and confirm it works. Do not change application code.

0. Authorship rules, permanent for this project:
   - Never add Co-Authored-By, "Generated with", session links or any AI attribution
     to commit messages, PR descriptions, code comments or files. I am the only author.
   - Turn attribution off in my user-level settings (~/.claude/settings.json, not in the
     repo): set "attribution": {"commit": "", "pr": ""} and "includeCoAuthoredBy": false.
   - Create a file named CLAUDE.md in the repo root containing only:
     "Follow CONTRIBUTING.md for all work in this repo. Never add AI attribution or
     Co-Authored-By lines to commits or PRs." It is already in .gitignore; confirm
     with `git check-ignore CLAUDE.md` that it will never be committed.
   - Commit only with my existing git identity (`git config user.name/user.email`).
1. Read CONTRIBUTING.md, ARCHITECTURE.md, DECISIONS.md and PROJECT_STATUS.md, then give
   me a five-line summary of the architecture and the current state.
2. Run `npm install`.
3. Start Postgres with `docker compose up -d` and wait until it is healthy.
4. Create .env and .env.local from .env.example. Generate BETTER_AUTH_SECRET with
   `openssl rand -base64 32` and CRON_SECRET with `openssl rand -hex 24`. Set
   DEMO_MODE=true. Never print the secret values.
5. Run migrations on both databases (DATABASE_URL and TEST_DATABASE_URL).
6. Run `npm run check` and `npm run build`. Report results exactly; if anything
   fails, show the error and stop. Do not "fix" by skipping or deleting tests.
7. Start `npm run dev` and tell me the URL and the steps to try sign-up, adding
   an item, the item chart and Movers.
```

---

## 1. Best Buy live prices (Phase 5)

Before starting, get a Best Buy API key from the Best Buy developer portal.
Don't paste it into the chat. Put it in `.env.local` yourself when the assistant asks.

```text
Implement Phase 5: the real Best Buy product price provider. Follow CONTRIBUTING.md strictly.

Step 1 — verify, then plan (no code yet):
- Read Best Buy's current official Products API documentation and terms. Write down
  in PROJECT_STATUS.md exactly what you verified: base URL, how to query one SKU, auth
  parameter, the response fields for name, brand, model, condition, regular price, sale
  price, availability, URL and image, rate limits, caching/retention rules and attribution
  requirements. Mark anything you could not verify. If you can't reach the docs, stop
  and tell me.
- Show me a short plan: files to create, env var to add, tests to write. Wait for my OK.

Step 2 — build:
- src/server/providers/bestbuy/: a BestBuyProductProvider implementing PriceProvider.
  Use fetch with a timeout, server-side only. Map HTTP 429 → RATE_LIMITED (honor
  Retry-After), 5xx/timeouts → PROVIDER_UNAVAILABLE, unknown SKU → NOT_FOUND, bad key →
  AUTH_FAILED, anything malformed → INVALID_RESPONSE. Parse prices with
  parseDecimalToMinor. Store only the minimal, sanitized fields the terms allow.
- On add: fill in the real product name/brand/model from Best Buy (keep the user's name
  if lookup fails). Reject non-new conditions unless they are tracked as their own signature.
- Add BESTBUY_API_KEY as a lazily validated env group in src/lib/env.ts, add it to
  .env.example without a value, and register the provider in
  src/server/providers/registry.ts when DEMO_MODE is false and the key is set.
- Add the attribution that Best Buy's terms require on item and list pages.
- Tests: normalization tests using recorded sample responses saved as fixtures (no
  network in tests), error-code mapping tests, and an integration test proving a failed
  request stores no observation.

Step 3 — prove it:
- Ask me to add BESTBUY_API_KEY to .env.local. Then make ONE real request for a known
  SKU through `npm run worker` or the app, and show me the stored observation (price,
  source, observed_at). Don't claim success unless a real request succeeded.
- Run npm run check and npm run build. Update PROJECT_STATUS.md and README provider setup.
```

---

## 2. Duffel live flight prices (Phase 6)

Before starting, ask Duffel whether search-only price tracking with no bookings is
allowed on your plan and what it costs (see risk D1 in `docs/MVP_REQUIREMENTS.md`).
Begin in Duffel test mode.

```text
Implement Phase 6: the real Duffel flight price provider. Follow CONTRIBUTING.md strictly.

Step 1 — verify, then plan (no code yet):
- Read Duffel's current official API docs. Record in PROJECT_STATUS.md what you verified:
  how to create an offer request (endpoint, method, required headers including the API
  version header and its current value), request fields (slices, passengers, cabin class,
  max connections), offer response fields (total amount/currency, base and tax amounts,
  expires_at, owner, slices → segments with marketing/operating carrier, flight numbers,
  departing_at/arriving_at, origin/destination), baggage and conditions fields, rate-limit
  behavior, and test vs live mode. Mark anything unverified. Stop if the docs are unreachable.
- Show me a plan and wait for my OK.

Step 2 — build in src/server/providers/duffel/:
- DuffelFlightProvider implementing PriceProvider, server-side only, with a timeout.
- Normalize every offer to an internal shape, then compute an itinerary signature
  (spec in docs/MVP_REQUIREMENTS.md §7: carrier + flight number per segment, segment
  airports, local departure times, cabin, stops, baggage). Hash it with SHA-256.
- Cheapest-comparable mode: filter offers to the item's constraints (cabin, nonstop,
  airline, passengers) and store the cheapest. Save the chosen itinerary's details in
  source_metadata.
- Exact-itinerary mode: on add, run a live search and let the user pick one offer
  (new UI step). Store that itinerary signature on the item. On each check, store a
  price only if an offer with the same signature exists; otherwise return
  ITINERARY_CHANGED / NO_MATCHING_OFFER and store nothing.
- Never use a Duffel offer id as identity. Store offer_expires_at and keep the existing
  "offer expired, historical price" UI behavior. Record whether taxes are included.
- Reuse one search per identical search signature per check window across users, to
  limit search volume and cost.
- Add DUFFEL_ACCESS_TOKEN (lazy env group), .env.example entry, registry wiring.
- Tests: signature stability (same flights → same hash, different flight number/time/
  cabin → different hash), filtering, normalization from recorded fixtures, error mapping,
  "exact itinerary missing → no observation".

Step 3 — prove it:
- Ask me to add a Duffel test token. Search a real route in test mode, save it in both
  modes, and show me the stored observations. Run npm run check and npm run build.
  Update PROJECT_STATUS.md and README.
```

---

## 3. Alerts and email (Phase 8)

```text
Implement Phase 8: price alerts with email delivery. Follow CONTRIBUTING.md strictly.
Show me a plan first and wait for my OK.

Build:
- src/domain/alerts/: pure evaluation of the alert types already in the schema
  (price_drop_percent, target_price, near_tracked_low, score_crosses_good_price (70),
  score_crosses_buy (85), score_increase). Defaults: drop ≥5%, score +10, near low ≤3%.
  An alert fires only when the condition becomes true; it does not repeat while the same
  condition stays true. Cooldowns are respected. Observations flagged as anomalies never
  trigger alerts. Unit-test every rule, edge and cooldown.
- src/server/alerts/: after each new observation in the refresh pipeline, evaluate the
  item's enabled rules, insert alert_events with dedupe_key = observation id using
  onConflictDoNothing, and send email through Resend. Send only after the event row is
  claimed, so a retry can't send twice. Record sent/failed status and a safe error.
- Email verification and password reset via Better Auth + Resend. Alert emails go only
  to verified addresses.
- UI: an Alerts page listing rules per item with on/off and threshold editing, plus
  alert history with delivery status. Add the "Alerts" nav link only once the page
  works. The email copy follows the spec example (old → new price, % change, score
  change, label). No predictions.
- Env: RESEND_API_KEY and ALERT_FROM_EMAIL (lazy group). Ask me for them only when you
  reach the delivery step. Use a Resend test address first.
- Integration tests: one meaningful drop → exactly one event and one send; a repeat
  check → none; cross-user isolation on the Alerts page and its actions.
Prove it by triggering one real test email. Run check and build; update docs.
```

---

## 4. Make it an installable app (PWA)

The spec rules out native iOS/Android apps for the MVP. An installable web app
(PWA) gives you a home-screen app on phones and desktops from the same code.

```text
Make Buynd installable as a Progressive Web App without breaking anything. Follow CONTRIBUTING.md.
Plan first and wait for my OK.

- Add a web app manifest using Next.js metadata (src/app/manifest.ts): name "Buynd",
  short_name, start_url "/buy-list", display "standalone", theme/background colors
  from the existing tokens, and simple original icons (192, 512, maskable) generated
  as plain PNGs. No emoji or stock art.
- Add a minimal service worker that caches only the app shell and static assets. Never
  cache API responses, server-action responses, or pages containing prices. When
  offline, show a plain "You're offline. Prices can't be refreshed right now." page.
  Check the CSP in next.config.ts still works and update it only if needed.
- Make sure the layout works in standalone mode on a 360px phone (safe-area insets,
  no horizontal scroll, 44px tap targets).
- Test with Playwright: the manifest loads, the service worker registers, the offline
  fallback renders, and the logged-in pages still render live data.
Run check and build; add a DECISIONS.md entry.
```

---

## 5. Trust and visual polish (Phase 9)

```text
Do Phase 9: trust, accessibility and visual polish. Follow CONTRIBUTING.md. Don't add features.

- Go through every screen against the design review checklist in docs/MVP_REQUIREMENTS.md
  (§13) and the UI rules in CONTRIBUTING.md. List the problems you find
  before you fix them.
- Accessibility: keyboard paths through every flow, visible focus, labels, aria-live for
  async results, chart text alternative, WCAG AA contrast (check the tokens), reduced
  motion respected.
- Mobile: test at 360, 390 and 768px. No horizontal scroll; tables and rows stay readable.
- Formatting: consistent currency, percentages and relative times; show times in the
  user's timezone with the timezone visible on detail pages.
- Empty, loading, error, stale, paused, demo and provider-failure states all exist and
  read honestly.
- Add Playwright end-to-end tests for the main journey (sign up → add product → detail →
  dashboard ranking → pause → delete) and add an `npm run e2e` script.
Show before/after screenshots. Run check, build and e2e.
```

---

## 6. Deploy and production readiness (Phase 10)

```text
Do Phase 10: production readiness and deployment. Follow CONTRIBUTING.md. Plan first and wait for my OK.

- Recommend a host for Next.js plus a managed Postgres (for example Vercel + Neon, or
  Render/Railway), with costs and cron options. Wait for my choice.
- Deployment config, `npm run db:migrate` as a release step, APP_URL, secure cookies,
  HSTS. A scheduled call to /api/cron/refresh every 10 minutes with the CRON_SECRET header.
- Security review: run the security review on the full codebase, fix findings, run
  `npm audit`, confirm no secret reaches the client bundle (grep the .next output),
  check the rate limits on auth and manual refresh, replace 'unsafe-inline' with a
  nonce-based CSP.
- Database review: check the indexes against the real queries (EXPLAIN on the dashboard
  and worker queries) and add any that are missing through a migration.
- Monitoring: structured logs with no secrets; a health check on /api/health.
- Clearly labelled demo: a separate demo deployment (DEMO_MODE=true,
  ALLOW_DEMO_IN_PRODUCTION=true) or a demo account, and only then the landing page's
  "View Demo" button. The production site must never show demo prices.
- Privacy policy and terms placeholder pages, plus provider attribution.
- Update README (deploy steps), ARCHITECTURE.md and PROJECT_STATUS.md.
Deploy, then test the live URL end to end and report what you checked.
```

---

## When something breaks

```text
Something is broken: <describe what you did and what happened, paste the error>.

Follow CONTRIBUTING.md. First reproduce the problem and find the root cause. Explain it to me
before changing code. Fix the cause, not the symptom. Don't disable tests, loosen types,
catch-and-ignore errors, or add demo/fallback prices. Add a test that fails without the
fix. Run npm run check and npm run build, and show me the results.
```

## Rules of thumb for you

- Before you commit, check the message with `git log -1` and make sure it has no
  Co-Authored-By line. You can also run `git log --format='%an %ae' | sort -u`
  to confirm you're the only author.
- Do one phase per conversation. Don't ask for "everything" in one go.
- Before you commit, make sure `npm run check` and `npm run build` pass. CI runs
  both on every push.
- Never paste API keys into the chat. Put them in `.env.local` yourself.
- If the assistant says an integration "works", ask it to show the stored observation
  from a real request.
