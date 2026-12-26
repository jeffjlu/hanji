import { z } from 'zod';

/**
 * Derived learner progression snapshot computed server-side (and by pure core
 * helpers) from the authoritative review_event log and user_card states.
 * Never trusted when sent by a client.
 */
export const progressSnapshotSchema = z.object({
  xp: z.int().nonnegative(),
  level: z.int().nonnegative(),
  streak: z.int().nonnegative(),
  knownCount: z.int().nonnegative(),
  tripReadiness: z.number().min(0).max(1),
});

export type ProgressSnapshot = z.infer<typeof progressSnapshotSchema>;
