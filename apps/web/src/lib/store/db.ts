import Dexie, { type Table } from 'dexie';
import type { CardState } from '@hanji/core';
import type {
  CardDto,
  ProgressSnapshot,
  ReviewEventIn,
  TextDocDto,
  UnitDto,
  UserSettings,
} from '@hanji/schemas';

export type MetaValues = {
  deviceId: string;
  sinceSeq: number;
  contentVersion: string;
  persisted: boolean | null;
  divergences: number;
  progress: ProgressSnapshot;
  settings: UserSettings;
};
export type MetaKey = keyof MetaValues;

export type MetaRow = { key: MetaKey; value: MetaValues[MetaKey] };
export type CardRow = CardDto & { unitId: string };
export type UserCardRow = CardState & { lastSeq: number; dirty: 0 | 1 };
export type OutboxRow = {
  n?: number; // auto-increment, assigned on add
  id: string;
  status: 'draft' | 'ready';
  cardId: string;
  event: ReviewEventIn;
  createdAt: string;
};
export type RejectedRow = {
  id: string;
  event: ReviewEventIn;
  reason: 'future' | 'unknown_card' | 'invalid';
  rejectedAt: string;
};
export type ResponseTimesRow = { kind: string; values: number[] };

/** Exported so the migration test can reopen a database at exactly this version. */
export const SCHEMA_V1 = {
  meta: 'key',
  units: 'id, position',
  cards: 'id, unitId, [unitId+position]',
  userCards: 'cardId, dirty, due',
  outbox: '++n, &id, status, cardId, [status+n]',
  rejected: 'id, reason, rejectedAt',
  responseTimes: 'kind',
} as const;

export const SCHEMA_V2 = {
  ...SCHEMA_V1,
  texts: 'id, slug, unitSlug',
} as const;

type DexieOptions = ConstructorParameters<typeof Dexie>[1];

export class HanjiDb extends Dexie {
  meta!: Table<MetaRow, string>;
  units!: Table<UnitDto, string>;
  cards!: Table<CardRow, string>;
  userCards!: Table<UserCardRow, string>;
  outbox!: Table<OutboxRow, number>;
  rejected!: Table<RejectedRow, string>;
  responseTimes!: Table<ResponseTimesRow, string>;
  texts!: Table<TextDocDto, string>;

  constructor(name: string, options?: DexieOptions) {
    super(name, options);
    this.version(1).stores(SCHEMA_V1);
    this.version(2).stores(SCHEMA_V2);
  }
}
