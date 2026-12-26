import {
  bigint,
  boolean,
  check,
  doublePrecision,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { DEFAULT_NEW_PER_DAY, DEFAULT_RETENTION } from '@hanji/core';

export const appUser = pgTable(
  'app_user',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    email: text('email').notNull().unique(),
    passwordHash: text('password_hash').notNull(),
    lastSeq: bigint('last_seq', { mode: 'number' }).default(0).notNull(),
    retention: doublePrecision('retention').default(DEFAULT_RETENTION).notNull(),
    newPerDay: integer('new_per_day').default(DEFAULT_NEW_PER_DAY).notNull(),
    timeZone: text('time_zone').default('UTC').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    check('app_user_email_lowercase', sql`${t.email} = lower(${t.email})`),
    check('app_user_retention_chk', sql`${t.retention} between 0.70 and 0.97`),
    check('app_user_new_per_day_chk', sql`${t.newPerDay} between 0 and 200`),
  ]
);

export const session = pgTable(
  'session',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => appUser.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull().unique(),
    rememberMe: boolean('remember_me').default(true).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  },
  (t) => [index('session_user_id_idx').on(t.userId)]
);

export type User = typeof appUser.$inferSelect;
export type NewUser = typeof appUser.$inferInsert;
export type Session = typeof session.$inferSelect;
export type NewSession = typeof session.$inferInsert;
