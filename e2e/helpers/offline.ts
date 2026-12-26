import { expect, type BrowserContext, type Page, type Route } from '@playwright/test';

export const INVITE_CODE = 'e2e-invite-code';
export const PASSWORD = 'Password123!';

const offlineContexts = new WeakSet<BrowserContext>();
const apiAbortHandler = (route: Route) => route.abort('internetdisconnected');

/** Cut network access for both the page and service-worker API fetches. */
export async function goOffline(context: BrowserContext) {
  await context.setOffline(true);
  if (!offlineContexts.has(context)) {
    await context.route('**/api/**', apiAbortHandler);
    offlineContexts.add(context);
  }
}

export async function goOnline(context: BrowserContext) {
  if (offlineContexts.has(context)) {
    await context.unroute('**/api/**', apiAbortHandler);
    offlineContexts.delete(context);
  }
  await context.setOffline(false);
}

export async function registerUser(page: Page, email: string) {
  await page.goto('/register');
  await expect(page.getByRole('heading', { name: 'Create an account' })).toBeVisible();
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByLabel('Invite code', { exact: true }).fill(INVITE_CODE);
  await page.getByRole('button', { name: 'Create an account', exact: true }).click();
  await expect(page).toHaveURL(/\/app$/);
}

export async function signInUser(page: Page, email: string) {
  await page.goto('/login');
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/\/app$/);
}

export async function waitForServiceWorker(page: Page, timeoutMs = 10_000) {
  const result = await page.evaluate(async (ms) => {
    if (!('serviceWorker' in navigator)) {
      return { ok: false, reason: 'navigator.serviceWorker is unavailable' };
    }

    const existing = await navigator.serviceWorker.getRegistrations();
    if (existing.length === 0) {
      // Give registration a short window to start
      await new Promise((r) => setTimeout(r, 1_500));
    }

    const regs = await navigator.serviceWorker.getRegistrations();
    if (regs.length === 0) {
      return {
        ok: false,
        reason: 'No service worker registrations found for ' + location.origin,
      };
    }

    const timeout = new Promise<{ ok: false; reason: string }>((resolve) =>
      setTimeout(
        () =>
          resolve({
            ok: false,
            reason: `Timed out after ${ms}ms. States: ${regs
              .map((r) =>
                JSON.stringify({
                  scope: r.scope,
                  installing: r.installing?.state,
                  waiting: r.waiting?.state,
                  active: r.active?.state,
                })
              )
              .join(', ')}`,
          }),
        ms
      )
    );

    return Promise.race([
      (async () => {
        const reg = await navigator.serviceWorker.ready;
        if (!navigator.serviceWorker.controller && reg.active) {
          await new Promise<void>((resolve) => {
            navigator.serviceWorker.addEventListener('controllerchange', () => resolve(), {
              once: true,
            });
          });
        }
        return { ok: true as const };
      })(),
      timeout,
    ]);
  }, timeoutMs);

  if (!result.ok) {
    throw new Error(`waitForServiceWorker failed: ${result.reason}`);
  }
}

export async function pullSync(page: Page) {
  const res = await page.request.post('/api/v1/sync', {
    headers: { Origin: new URL(page.url()).origin },
    data: { deviceId: crypto.randomUUID(), sinceSeq: 0, events: [] },
  });
  expect(res.ok()).toBe(true);
  return (await res.json()) as {
    serverSeq: number;
    cardStates: { cardId: string; lastSeq: number; reps: number; state: string; due: string }[];
  };
}

/** Read a store table from the first IndexedDB database whose name starts with `hanji`. */
async function readDexieTable<T>(page: Page, tableName: string): Promise<T[]> {
  return page.evaluate(async (table) => {
    const dbs = await indexedDB.databases();
    const match = dbs.find((d) => d.name && d.name.startsWith('hanji'));
    if (!match?.name) return [];
    return await new Promise<T[]>((resolve, reject) => {
      const req = indexedDB.open(match.name!);
      req.onerror = () => reject(req.error);
      req.onsuccess = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(table)) {
          db.close();
          resolve([]);
          return;
        }
        const tx = db.transaction(table, 'readonly');
        const store = tx.objectStore(table);
        const getAll = store.getAll();
        getAll.onerror = () => {
          db.close();
          reject(getAll.error);
        };
        getAll.onsuccess = () => {
          db.close();
          resolve(getAll.result as T[]);
        };
      };
    });
  }, tableName);
}

export async function readLocalMeta(page: Page) {
  const rows = await readDexieTable<{ key: string; value: unknown }>(page, 'meta');
  return Object.fromEntries(rows.map((r) => [r.key, r.value])) as Record<string, unknown>;
}

export async function readLocalUserCards(page: Page) {
  return readDexieTable<{
    cardId: string;
    lastSeq: number;
    reps: number;
    state: string;
    due: string;
  }>(page, 'userCards');
}

export async function readRejectedEvents(page: Page) {
  return readDexieTable<{ id: string; reason: string }>(page, 'rejected');
}
