import { DefaultScheduler } from 'ts-fsrs';

export const FSRS_VERSION = 'FSRS-6';

export type Scheduler = Awaited<ReturnType<typeof DefaultScheduler<'FSRS-6'>>>;
export type FsrsCard = ReturnType<Scheduler['newCard']>;

const schedulerPromises = new Map<number, Promise<Scheduler>>();

export async function createScheduler(retention: number): Promise<Scheduler> {
  const existing = schedulerPromises.get(retention);
  if (existing) return existing;

  const created = DefaultScheduler({
    version: FSRS_VERSION,
    desiredRetention: retention,
    enableFuzz: false,
  });
  schedulerPromises.set(retention, created);
  return created;
}

export async function buildSchedulers(
  retentions: Iterable<number>
): Promise<(r: number) => Scheduler> {
  const cache = new Map<number, Scheduler>();
  for (const r of new Set(retentions)) cache.set(r, await createScheduler(r));
  return (r) => {
    const s = cache.get(r);
    if (!s) throw new Error(`No scheduler for retention ${r}`);
    return s;
  };
}
