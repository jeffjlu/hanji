/**
 * A draft is an answer whose card may still be in feedback, where Easy can
 * amend it. Only drafts with no live owner may be promoted to ready. A review
 * session holds its database's drafts for as long as it runs: counted in
 * memory for this tab, and with a shared Web Lock for the others.
 */
const holders = new Map<string, number>();
const lockName = (database: string) => `${database}-drafts`;

/** Marks drafts in `database` as owned until the returned function is called. */
export function holdDrafts(database: string): () => void {
  holders.set(database, (holders.get(database) ?? 0) + 1);
  let release!: () => void;
  const released = new Promise<void>((resolve) => (release = resolve));
  if (navigator.locks) {
    void navigator.locks.request(lockName(database), { mode: 'shared' }, () => released);
  }

  let held = true;
  return () => {
    if (!held) return;
    held = false;
    holders.set(database, holders.get(database)! - 1);
    release();
  };
}

/** Runs `recover` only if no session, in any tab, holds the drafts. Returns 0 otherwise. */
export async function recoverUnheldDrafts(
  database: string,
  recover: () => Promise<number>
): Promise<number> {
  if ((holders.get(database) ?? 0) > 0) return 0;
  if (!navigator.locks) return recover();
  return await navigator.locks.request(lockName(database), { ifAvailable: true }, async (lock) =>
    lock ? await recover() : 0
  );
}
