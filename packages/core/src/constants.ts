/**
 * Default number of new cards per day. 20 is chosen, as it is the largest
 * candidate value that keeps the average load under 30 minutes per day
 * in simulations.
 *
 * See docs/simulations/review-load.md for details.
 * */
export const DEFAULT_NEW_PER_DAY = 20;

/**
 * Target retention for scheduling. A constant until Phase 4 adds the Settings
 * screen; each review event records the value in force when it happened.
 */
export const DEFAULT_RETENTION = 0.9;
