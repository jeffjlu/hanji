/** Minimum FSRS stability (in days) for a Review card to count as known. */
export const KNOWN_MIN_STABILITY_DAYS = 21;

/** Minimum current FSRS retrievability for a Review card to count as known. */
export const KNOWN_MIN_RETRIEVABILITY = 0.8;

/** Maximum XP awarded for a single review event. */
export const MAX_XP_PER_REVIEW = 30;

/** Minimum deduplicated reviews in a local day to qualify as a streak day. */
export const STREAK_MIN_REVIEWS_PER_DAY = 10;

/** Highest achievable learner level. */
export const MAX_LEVEL = 30;

/** Base known-word equivalents for the level curve: 50 * 1.2^(n - 1). */
export const LEVEL_BASE_EQUIVALENTS = 50;

/** Geometric growth factor per level. */
export const LEVEL_GROWTH_FACTOR = 1.2;

/** Milliseconds in a 24-hour day. */
export const MS_PER_DAY = 86_400_000;

/** Minimum number of days of history required before projecting a trip-readiness date. */
export const TRIP_PROJECTION_MIN_DAYS = 14;

/** Default trip-readiness target ratio (80%). */
export const DEFAULT_TRIP_TARGET_RATIO = 0.8;

/** The eight curated travel-scenario unit slugs from seed.json. */
export const TRAVEL_SCENARIO_SLUGS = [
  'basics-and-greetings',
  'directions',
  'food-and-ordering',
  'health-and-emergencies',
  'lodging',
  'numbers-prices-time',
  'shopping-and-money',
  'transit',
] as const;

export type TravelScenarioSlug = (typeof TRAVEL_SCENARIO_SLUGS)[number];
