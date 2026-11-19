/**
 * Database schema (PostgreSQL, Drizzle ORM).
 *
 * Conventions
 * - Primary keys are UUIDs.
 * - Money is stored as integer minor units (cents) + ISO-4217 currency code.
 *   Never store prices as floats.
 * - Every table has created_at; mutable tables also have updated_at.
 * - Every user-owned row is reachable from users.id via a foreign key with
 *   ON DELETE CASCADE, so deleting an account removes all of its data.
 *
 * The first four tables (users, sessions, accounts, verifications) are the
 * tables Better Auth requires. Their TypeScript property names must match
 * Better Auth's field names; column names are snake_case.
 */
import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  char,
  check,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

const createdAt = () =>
  timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const updatedAt = () =>
  timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date());

/* ------------------------------------------------------------------ */
/* Auth tables (Better Auth)                                           */
/* ------------------------------------------------------------------ */

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  // Better Auth calls this field `name`; the product calls it display name.
  name: text("display_name").notNull(),
  image: text("image"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const sessions = pgTable(
  "sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    token: text("token").notNull().unique(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("sessions_user_id_idx").on(t.userId)],
);

export const accounts = pgTable(
  "accounts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: timestamp("access_token_expires_at", {
      withTimezone: true,
    }),
    refreshTokenExpiresAt: timestamp("refresh_token_expires_at", {
      withTimezone: true,
    }),
    scope: text("scope"),
    // Password hash (scrypt) for email/password accounts. Never selected
    // outside the auth library.
    password: text("password"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("accounts_user_id_idx").on(t.userId)],
);

export const verifications = pgTable(
  "verifications",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("verifications_identifier_idx").on(t.identifier)],
);

/** Shared rate-limit counters so limits hold across server instances. */
export const rateLimits = pgTable("rate_limits", {
  id: uuid("id").primaryKey().defaultRandom(),
  key: text("key").notNull().unique(),
  count: integer("count").notNull(),
  lastRequest: bigint("last_request", { mode: "number" }).notNull(),
});

/* ------------------------------------------------------------------ */
/* Enums                                                               */
/* ------------------------------------------------------------------ */

export const itemCategory = pgEnum("item_category", ["flight", "electronics"]);

export const trackingMode = pgEnum("tracking_mode", [
  // Flights: cheapest offer that matches the user's constraints.
  "cheapest_comparable",
  // Flights: one specific combination of segments (itinerary signature).
  "exact_itinerary",
  // Electronics: one retailer SKU.
  "exact_product",
]);

export const availability = pgEnum("availability", [
  "available",
  "unavailable",
  "unknown",
]);

export const dataOrigin = pgEnum("data_origin", [
  // Retrieved from a real provider API.
  "live",
  // Seeded or produced by a mock provider. Must always be labelled DEMO DATA.
  "demo",
  // From a provider's sandbox (e.g. Duffel test mode): real API calls, but not
  // real fares. Must always be labelled TEST FARE and never mixed with live.
  "test",
]);

export const recommendation = pgEnum("recommendation", [
  "BUY",
  "GOOD_PRICE",
  "WATCH",
  "WAIT",
  "EXPENSIVE",
  "INSUFFICIENT_DATA",
]);

export const alertType = pgEnum("alert_type", [
  "price_drop_percent",
  "target_price",
  "near_tracked_low",
  "score_crosses_good_price",
  "score_crosses_buy",
  "score_increase",
]);

export const deliveryStatus = pgEnum("delivery_status", [
  "pending",
  "sent",
  "failed",
  "suppressed",
]);

export const jobStatus = pgEnum("job_status", [
  "pending",
  "processing",
  "completed",
  "failed",
  "retry_scheduled",
  "cancelled",
]);

/* ------------------------------------------------------------------ */
/* Buy List                                                            */
/* ------------------------------------------------------------------ */

export const watchlistItems = pgTable(
  "watchlist_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    category: itemCategory("category").notNull(),
    trackingMode: trackingMode("tracking_mode").notNull(),
    name: text("name").notNull(),
    /** Provider key, e.g. "bestbuy", "duffel", "mock". */
    provider: text("provider").notNull(),
    /** Stable provider identifier (Best Buy SKU). Null for flight searches. */
    externalId: text("external_id"),
    /**
     * Stable identity of what is being priced. For exact itineraries this is
     * the itinerary signature; for cheapest-comparable trips it is the search
     * signature; for products it is retailer:sku:condition.
     */
    itemSignature: text("item_signature").notNull(),
    sourceUrl: text("source_url"),
    targetPriceMinor: integer("target_price_minor"),
    currency: char("currency", { length: 3 }).notNull().default("USD"),
    /** Validated, category-specific search parameters (see domain types). */
    metadata: jsonb("metadata").notNull().default({}),
    origin: dataOrigin("origin").notNull().default("live"),
    active: boolean("active").notNull().default(true),
    nextCheckAt: timestamp("next_check_at", { withTimezone: true }),
    lastSuccessfulCheckAt: timestamp("last_successful_check_at", {
      withTimezone: true,
    }),
    lastFailedCheckAt: timestamp("last_failed_check_at", {
      withTimezone: true,
    }),
    lastErrorCode: text("last_error_code"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("watchlist_items_user_id_idx").on(t.userId, t.createdAt),
    index("watchlist_items_active_next_check_idx").on(t.active, t.nextCheckAt),
    check(
      "watchlist_items_target_price_positive",
      sql`${t.targetPriceMinor} IS NULL OR ${t.targetPriceMinor} > 0`,
    ),
  ],
);

export const priceObservations = pgTable(
  "price_observations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    watchlistItemId: uuid("watchlist_item_id")
      .notNull()
      .references(() => watchlistItems.id, { onDelete: "cascade" }),
    priceMinor: integer("price_minor").notNull(),
    currency: char("currency", { length: 3 }).notNull(),
    availability: availability("availability").notNull().default("unknown"),
    /** Human-readable source, e.g. "Best Buy", "Duffel". */
    source: text("source").notNull(),
    /** Temporary provider id (Duffel offer id, Best Buy SKU). */
    sourceExternalId: text("source_external_id"),
    /** Itinerary / product signature at the moment of observation. */
    itemSignature: text("item_signature").notNull(),
    /** Sanitized, minimal provider fields needed for display. */
    sourceMetadata: jsonb("source_metadata").notNull().default({}),
    priceIncludesTaxes: boolean("price_includes_taxes"),
    priceIncludesFees: boolean("price_includes_fees"),
    offerExpiresAt: timestamp("offer_expires_at", { withTimezone: true }),
    origin: dataOrigin("origin").notNull().default("live"),
    /**
     * Set when the price moved implausibly vs. history. Flagged observations
     * are stored and charted but never trigger alerts until reviewed.
     */
    flaggedAnomaly: boolean("flagged_anomaly").notNull().default(false),
    /**
     * Idempotency key: the price job id that produced this observation (or a
     * manual-refresh key). Prevents duplicates when a job is retried after
     * the insert succeeded but before the job was marked complete.
     */
    dedupeKey: text("dedupe_key").notNull(),
    observedAt: timestamp("observed_at", { withTimezone: true }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index("price_observations_item_observed_idx").on(
      t.watchlistItemId,
      t.observedAt.desc(),
    ),
    uniqueIndex("price_observations_item_dedupe_uq").on(
      t.watchlistItemId,
      t.dedupeKey,
    ),
    check("price_observations_price_positive", sql`${t.priceMinor} > 0`),
  ],
);

export const buyScores = pgTable(
  "buy_scores",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    watchlistItemId: uuid("watchlist_item_id")
      .notNull()
      .references(() => watchlistItems.id, { onDelete: "cascade" }),
    /** Observation the score was calculated after. */
    priceObservationId: uuid("price_observation_id").references(
      () => priceObservations.id,
      { onDelete: "set null" },
    ),
    score: integer("score").notNull(),
    recommendation: recommendation("recommendation").notNull(),
    explanation: text("explanation").notNull(),
    scoreBreakdown: jsonb("score_breakdown").notNull(),
    confidence: text("confidence").notNull(),
    observationCount: integer("observation_count").notNull(),
    /** Scoring model version, so historical scores remain interpretable. */
    modelVersion: text("model_version").notNull(),
    calculatedAt: timestamp("calculated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("buy_scores_item_calculated_idx").on(
      t.watchlistItemId,
      t.calculatedAt.desc(),
    ),
    check("buy_scores_score_range", sql`${t.score} BETWEEN 0 AND 100`),
  ],
);

/* ------------------------------------------------------------------ */
/* Alerts                                                              */
/* ------------------------------------------------------------------ */

export const alertRules = pgTable(
  "alert_rules",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    watchlistItemId: uuid("watchlist_item_id")
      .notNull()
      .references(() => watchlistItems.id, { onDelete: "cascade" }),
    alertType: alertType("alert_type").notNull(),
    /**
     * Meaning depends on alert type: percent for price_drop_percent and
     * near_tracked_low, minor units for target_price, points for
     * score_increase. Null for score-crossing alerts.
     */
    threshold: integer("threshold"),
    enabled: boolean("enabled").notNull().default(true),
    cooldownMinutes: integer("cooldown_minutes").notNull().default(1440),
    lastTriggeredAt: timestamp("last_triggered_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("alert_rules_item_idx").on(t.watchlistItemId),
    index("alert_rules_user_idx").on(t.userId),
    uniqueIndex("alert_rules_item_type_uq").on(t.watchlistItemId, t.alertType),
  ],
);

export const alertEvents = pgTable(
  "alert_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    alertRuleId: uuid("alert_rule_id")
      .notNull()
      .references(() => alertRules.id, { onDelete: "cascade" }),
    watchlistItemId: uuid("watchlist_item_id")
      .notNull()
      .references(() => watchlistItems.id, { onDelete: "cascade" }),
    priceObservationId: uuid("price_observation_id").references(
      () => priceObservations.id,
      { onDelete: "set null" },
    ),
    previousPriceMinor: integer("previous_price_minor"),
    currentPriceMinor: integer("current_price_minor").notNull(),
    previousScore: integer("previous_score"),
    currentScore: integer("current_score"),
    deliveryStatus: deliveryStatus("delivery_status")
      .notNull()
      .default("pending"),
    deliveryError: text("delivery_error"),
    /** Idempotency key: one event per rule per triggering observation. */
    dedupeKey: text("dedupe_key").notNull(),
    deliveredAt: timestamp("delivered_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    index("alert_events_item_created_idx").on(
      t.watchlistItemId,
      t.createdAt.desc(),
    ),
    uniqueIndex("alert_events_rule_dedupe_uq").on(t.alertRuleId, t.dedupeKey),
  ],
);

/* ------------------------------------------------------------------ */
/* Price collection jobs                                               */
/* ------------------------------------------------------------------ */

export const priceJobs = pgTable(
  "price_jobs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    watchlistItemId: uuid("watchlist_item_id")
      .notNull()
      .references(() => watchlistItems.id, { onDelete: "cascade" }),
    provider: text("provider").notNull(),
    /** "scheduled" or "manual". */
    trigger: text("trigger").notNull().default("scheduled"),
    status: jobStatus("status").notNull().default("pending"),
    attemptCount: integer("attempt_count").notNull().default(0),
    scheduledFor: timestamp("scheduled_for", { withTimezone: true }).notNull(),
    startedAt: timestamp("started_at", { withTimezone: true }),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    nextRetryAt: timestamp("next_retry_at", { withTimezone: true }),
    /** Worker lease: a processing job whose lease expired may be reclaimed. */
    lockedUntil: timestamp("locked_until", { withTimezone: true }),
    errorCode: text("error_code"),
    /** Never contains secrets, tokens or raw provider payloads. */
    safeErrorMessage: text("safe_error_message"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("price_jobs_status_scheduled_idx").on(t.status, t.scheduledFor),
    // At most one open job per item: prevents duplicate refreshes.
    uniqueIndex("price_jobs_one_open_per_item_uq")
      .on(t.watchlistItemId)
      .where(sql`status IN ('pending', 'processing', 'retry_scheduled')`),
  ],
);

/* ------------------------------------------------------------------ */
/* Shared flight search cache                                          */
/* ------------------------------------------------------------------ */

/**
 * One row per call to the flight provider's search endpoint. Identical
 * searches (same search key, mode and time window) from any user reuse the
 * stored result instead of searching again, and the rows double as the
 * search log for the monthly search budget. Not user data: no user id, and
 * offers are normalized and sanitized (no raw provider payloads).
 */
export const flightSearchCache = pgTable(
  "flight_search_cache",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    provider: text("provider").notNull(),
    /** Provider request parameters, e.g. CLT-MIA|2027-01-10|OW|PAX=1|CABIN=ECONOMY|MAXCONN=ANY */
    searchKey: text("search_key").notNull(),
    /** "test" or "live" (which provider environment answered). */
    mode: text("mode").notNull(),
    windowStart: timestamp("window_start", { withTimezone: true }).notNull(),
    /** false when the search call failed; failed calls still count toward the budget. */
    ok: boolean("ok").notNull(),
    errorCode: text("error_code"),
    /** Normalized offers (domain FlightOffer[]); null when the call failed. */
    offers: jsonb("offers"),
    offerCount: integer("offer_count").notNull().default(0),
    searchedAt: timestamp("searched_at", { withTimezone: true }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    // At most one successful result per search key, mode and window.
    uniqueIndex("flight_search_cache_key_window_uq")
      .on(t.provider, t.searchKey, t.mode, t.windowStart)
      .where(sql`ok`),
    index("flight_search_cache_budget_idx").on(t.provider, t.mode, t.searchedAt),
    check("flight_search_cache_mode", sql`${t.mode} IN ('test', 'live')`),
  ],
);

export type User = typeof users.$inferSelect;
export type WatchlistItem = typeof watchlistItems.$inferSelect;
export type NewWatchlistItem = typeof watchlistItems.$inferInsert;
export type PriceObservation = typeof priceObservations.$inferSelect;
export type BuyScore = typeof buyScores.$inferSelect;
export type AlertRule = typeof alertRules.$inferSelect;
export type AlertEvent = typeof alertEvents.$inferSelect;
export type PriceJob = typeof priceJobs.$inferSelect;
export type FlightSearchCacheRow = typeof flightSearchCache.$inferSelect;
