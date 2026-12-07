import type { Manifest, UnitContent } from '@/lib/api/client';
import type { Store } from '@/lib/store';

export type ContentApi = {
  getManifest: () => Promise<Manifest>;
  getUnit: (unitId: string) => Promise<UnitContent>;
};

export class ContentChangedError extends Error {
  override name = 'ContentChangedError';
  constructor() {
    super('The lessons changed while downloading. Please try again.');
  }
}

/**
 * Makes the local content copy match the server's. Writes nothing unless the
 * version differs, and writes everything or nothing.
 */
export async function syncContent(store: Store, api: ContentApi): Promise<'unchanged' | 'updated'> {
  const manifest = await api.getManifest(); // the browser revalidates this with the ETag
  if ((await store.getMeta('contentVersion')) === manifest.contentVersion) return 'unchanged';

  const listed = [...manifest.units].sort((a, b) => a.position - b.position);
  const units = await Promise.all(listed.map((u) => api.getUnit(u.id)));

  // A reseed between the manifest and a unit request would leave a mixed copy. Refuse it.
  listed.forEach((u, i) => {
    if (units[i]!.cards.length !== u.cardCount) throw new ContentChangedError();
  });

  await store.replaceContent({ version: manifest.contentVersion, units });
  return 'updated';
}
