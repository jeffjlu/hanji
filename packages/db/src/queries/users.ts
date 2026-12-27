import { type Executor } from './executor.js';
import { appUser, reviewEvent, session, userCard, type User } from '../schema/index.js';
import { eq } from 'drizzle-orm';

export type CreateUserInput = {
  email: string;
  passwordHash: string;
  timeZone?: string;
};

export type UpdateUserSettingsInput = Partial<Pick<User, 'retention' | 'newPerDay' | 'timeZone'>>;

export type CreateUserResult =
  { success: true; user: User } | { success: false; reason: 'duplicate_email' };

/**
 * Creates a user with the supplied email and password hash.
 *
 * Returns a duplicate-email result if another user already uses
 * the email. Other database errors are propagated.
 *
 * @param executor Database connection or transaction to execute against.
 * @param input User email and precomputed password hash.
 */
export async function createUser(
  executor: Executor,
  input: CreateUserInput
): Promise<CreateUserResult> {
  const [user] = await executor
    .insert(appUser)
    .values(input)
    .onConflictDoNothing({ target: appUser.email })
    .returning();

  if (!user) {
    return { success: false, reason: 'duplicate_email' };
  }

  return { success: true, user };
}

/**
 * Returns a user with the given email, or undefined if no user is found with email.
 */
export async function findUserByEmail(
  executor: Executor,
  email: string
): Promise<User | undefined> {
  const [user] = await executor.select().from(appUser).where(eq(appUser.email, email)).limit(1);

  return user;
}

/**
 * Returns a user with the given id, or undefined if no user is found with id.
 */
export async function findUserById(executor: Executor, id: string): Promise<User | undefined> {
  const [user] = await executor.select().from(appUser).where(eq(appUser.id, id)).limit(1);

  return user;
}

/**
 * Returns and locks the user with given id, or throws if no user is found with id.
 */
export async function lockUserById(executor: Executor, id: string): Promise<User> {
  const [user] = await executor.select().from(appUser).where(eq(appUser.id, id)).for('update');
  if (!user) throw new Error(`No user found with id ${id}`);
  return user;
}

/**
 * Updates lastSeq for user with given id and returns updated row.
 */
export async function setLastSeq(executor: Executor, id: string, lastSeq: number) {
  return await executor.update(appUser).set({ lastSeq }).where(eq(appUser.id, id)).returning();
}

/**
 * Updates persisted study settings for the user with the given id.
 * Returns the updated user, or undefined if no user exists with that id.
 */
export async function updateUserSettings(
  executor: Executor,
  id: string,
  settings: UpdateUserSettingsInput
): Promise<User | undefined> {
  const [updated] = await executor
    .update(appUser)
    .set(settings)
    .where(eq(appUser.id, id))
    .returning();
  return updated;
}

/**
 * Permanently deletes a user and all user-scoped rows.
 * Intended to be called inside a database transaction.
 * Returns the deleted user, or undefined if no user exists with that id.
 */
export async function deleteUserAndData(executor: Executor, id: string): Promise<User | undefined> {
  await executor.delete(reviewEvent).where(eq(reviewEvent.userId, id));
  await executor.delete(userCard).where(eq(userCard.userId, id));
  await executor.delete(session).where(eq(session.userId, id));
  const [deleted] = await executor.delete(appUser).where(eq(appUser.id, id)).returning();
  return deleted;
}
