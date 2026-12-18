import { currentUserResponseSchema, type CurrentUserResponse } from '@hanji/schemas';

/** Outside the per-user database, which needs the id to open. Not a credential. */
const KEY = 'hanji.identity';

export function readIdentity(): CurrentUserResponse | null {
  try {
    const parsed = currentUserResponseSchema.safeParse(
      JSON.parse(localStorage.getItem(KEY) ?? 'null')
    );
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export function writeIdentity({ id, email }: CurrentUserResponse): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ id, email }));
  } catch {
    /* storage blocked: offline sign-in is unavailable */
  }
}

export function clearIdentity(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* storage blocked */
  }
}
