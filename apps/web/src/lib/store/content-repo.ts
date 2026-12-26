import Dexie from 'dexie';
import type { CardDto, UnitDto } from '@hanji/schemas';
import type { HanjiDb } from './db';

/** What the API gives us: each unit with its cards (cards don't carry their unit id). */
export type ContentDownload = {
  version: string;
  units: { unit: UnitDto; cards: CardDto[] }[];
};

/** What the app reads: flat, units by position, cards by unit position then card position. */
export type ContentSnapshot = { version: string; units: UnitDto[]; cards: CardDto[] };

export function contentRepo(db: HanjiDb) {
  return {
    /** Replaces content and version in one transaction. Never touches learner data. */
    async replaceContent({ version, units }: ContentDownload): Promise<void> {
      await db.transaction('rw', db.units, db.cards, db.meta, async () => {
        await db.units.clear();
        await db.cards.clear();
        await db.units.bulkPut(units.map(({ unit }) => unit));
        await db.cards.bulkPut(
          units.flatMap(({ unit, cards }) => cards.map((card) => ({ ...card, unitId: unit.id })))
        );
        await db.meta.put({ key: 'contentVersion', value: version });
      });
    },

    /** One read transaction, so a reader never sees new units with old cards. */
    async readContent(): Promise<ContentSnapshot | undefined> {
      return db.transaction('r', db.units, db.cards, db.meta, async () => {
        const version = await db.meta.get('contentVersion');
        if (version === undefined) return undefined; // never downloaded ('' is a real, empty copy)

        const units = await db.units.orderBy('position').toArray();
        const cards: CardDto[] = [];
        for (const unit of units) {
          const rows = await db.cards
            .where('[unitId+position]')
            .between([unit.id, Dexie.minKey], [unit.id, Dexie.maxKey])
            .toArray();
          for (const { unitId: _unitId, ...card } of rows) cards.push(card);
        }
        return { version: version.value as string, units, cards };
      });
    },

    /** Maps each cached card id to its unit id without changing `readContent()`. */
    async readCardUnitIds(): Promise<Record<string, string>> {
      const rows = await db.cards.toArray();
      const map: Record<string, string> = {};
      for (const row of rows) map[row.id] = row.unitId;
      return map;
    },
  };
}
