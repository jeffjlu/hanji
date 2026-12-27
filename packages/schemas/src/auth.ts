import { z } from 'zod';
import {
  DELETE_ACCOUNT_CONFIRMATION,
  EMAIL_MAX_LENGTH,
  INVITE_CODE_MAX_LENGTH,
  MAX_NEW_PER_DAY,
  MAX_RETENTION,
  MIN_NEW_PER_DAY,
  MIN_RETENTION,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
} from './constants.js';
import { timeZoneSchema } from './sync.js';

/** Emails are trimmed and lower-cased before validation, matching the unique index on lower(email). */
export const emailSchema = z.string().trim().toLowerCase().max(EMAIL_MAX_LENGTH).pipe(z.email());

/** Strength rule applied when a password is created. */
export const newPasswordSchema = z.string().min(PASSWORD_MIN_LENGTH).max(PASSWORD_MAX_LENGTH);

/**
 * Login only checks that something was sent, within the upper bound.
 * Enforcing the minimum here would leak the password policy and add nothing,
 * because the hash comparison decides the outcome.
 */
export const loginPasswordSchema = z.string().min(1).max(PASSWORD_MAX_LENGTH);

/** POST /api/v1/auth/register */
export const registerRequestSchema = z.object({
  email: emailSchema,
  password: newPasswordSchema,
  inviteCode: z.string().trim().min(1).max(INVITE_CODE_MAX_LENGTH),
  timeZone: timeZoneSchema.optional(),
});
export type RegisterRequest = z.infer<typeof registerRequestSchema>;

/** POST /api/v1/auth/login */
export const loginRequestSchema = z.object({
  email: emailSchema,
  password: loginPasswordSchema,
  /** Defaults to true so omitted values keep the persistent 30-day session. */
  rememberMe: z.boolean().optional(),
});
export type LoginRequest = z.infer<typeof loginRequestSchema>;

/** User study preferences persisted on the account. */
export const userSettingsSchema = z.object({
  retention: z.number().min(MIN_RETENTION).max(MAX_RETENTION),
  newPerDay: z.int().min(MIN_NEW_PER_DAY).max(MAX_NEW_PER_DAY),
  timeZone: timeZoneSchema,
});
export type UserSettings = z.infer<typeof userSettingsSchema>;

/**
 * GET /api/v1/me, and the body returned by register and login.
 * Settings are optional so Phase 0–3 payloads with only identity still validate.
 * Never include password_hash or last_seq.
 */
export const currentUserResponseSchema = z.object({
  id: z.uuid(),
  email: emailSchema,
  settings: userSettingsSchema.optional(),
});
export type CurrentUserResponse = z.infer<typeof currentUserResponseSchema>;

/** PATCH /api/v1/me request body: partial update of user settings. */
export const updateMeRequestSchema = userSettingsSchema
  .partial()
  .refine((data) => Object.keys(data).length > 0, 'At least one setting must be provided');
export type UpdateMeRequest = z.infer<typeof updateMeRequestSchema>;

/** PATCH /api/v1/me response body: user identity plus persisted settings. */
export const updateMeResponseSchema = z.object({
  id: z.uuid(),
  email: emailSchema,
  settings: userSettingsSchema,
});
export type UpdateMeResponse = z.infer<typeof updateMeResponseSchema>;

/** DELETE /api/v1/me request body: explicit confirmation required. */
export const deleteMeRequestSchema = z.object({
  confirmation: z.literal(DELETE_ACCOUNT_CONFIRMATION),
});
export type DeleteMeRequest = z.infer<typeof deleteMeRequestSchema>;
