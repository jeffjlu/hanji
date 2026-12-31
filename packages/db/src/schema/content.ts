import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';

export const unit = pgTable('unit', {
  id: uuid('id').primaryKey(),
  language: text('language').default('ja').notNull(),
  slug: text('slug').unique().notNull(),
  title: text('title').notNull(),
  position: integer('position').unique().notNull(),
});

export const entry = pgTable(
  'entry',
  {
    id: uuid('id').primaryKey(),
    script: text('script').notNull(),
    reading: text('reading').notNull(),
    gloss: text('gloss').array().notNull(),
    pos: text('pos').notNull(),
    freqRank: integer('freq_rank').notNull(),
    unitId: uuid('unit_id')
      .references(() => unit.id)
      .notNull(),
    audioUrl: text('audio_url'),
    audioUrls: jsonb('audio_urls').$type<Record<string, string>>().default({}).notNull(),
    noAudioReason: text('no_audio_reason'),
    pitchAccent: integer('pitch_accent'),
    pitchPattern: text('pitch_pattern', {
      enum: ['heiban', 'atamadaka', 'nakadaka', 'odaka'],
    }),
  },
  (t) => [
    index('entry_unit_id_idx').on(t.unitId),
    check('entry_gloss_chk', sql`CARDINALITY(${t.gloss}) >= 1`),
  ]
);

export const kanji = pgTable(
  'kanji',
  {
    id: uuid('id').primaryKey(),
    glyph: text('glyph').unique().notNull(),
    onReadings: text('on_readings').array().notNull(),
    kunReadings: text('kun_readings').array().notNull(),
    gloss: text('gloss').array().notNull(),
    freqRank: integer('freq_rank').notNull(),
  },
  (t) => [check('kanji_gloss_chk', sql`CARDINALITY(${t.gloss}) >= 1`)]
);

export const card = pgTable(
  'card',
  {
    id: uuid('id').primaryKey(),
    kind: text('kind', { enum: ['recognition', 'production', 'listening', 'kanji'] }).notNull(),
    position: integer('position').notNull(),
    entryId: uuid('entry_id').references(() => entry.id),
    kanjiId: uuid('kanji_id').references(() => kanji.id),
    unitId: uuid('unit_id')
      .references(() => unit.id)
      .notNull(),
  },
  (t) => [
    index('card_entry_id_idx').on(t.entryId),
    index('card_kanji_id_idx').on(t.kanjiId),
    unique('card_unit_id_position_uq').on(t.unitId, t.position),
    unique('card_kind_entry_uq').on(t.kind, t.entryId),
    unique('card_kind_kanji_uq').on(t.kind, t.kanjiId),
    check('card_one_target_chk', sql`(${t.entryId} IS NULL) <> (${t.kanjiId} IS NULL)`),
    check('card_kind_target_chk', sql`(${t.kind} = 'kanji') = (${t.kanjiId} IS NOT NULL)`),
  ]
);

export const contentVersion = pgTable('content_version', {
  versionHash: text('version_hash').primaryKey(),
  loadedAt: timestamp('loaded_at', { withTimezone: true }).notNull().defaultNow(),
});

export type TextDocToken = {
  surface: string;
  reading?: string;
  gloss?: string;
  entryId?: string | null;
  excludeFromCoverage?: boolean;
};

export type TextDocSentence = {
  id: string;
  tokens: TextDocToken[];
  translation?: string;
};

export const textDoc = pgTable(
  'text_doc',
  {
    id: uuid('id').primaryKey(),
    slug: text('slug').unique().notNull(),
    titleJa: text('title_ja').notNull(),
    titleEn: text('title_en').notNull(),
    unitSlug: text('unit_slug').notNull(),
    sentences: jsonb('sentences').$type<TextDocSentence[]>().default([]).notNull(),
    audioUrl: text('audio_url'),
    audioUrls: jsonb('audio_urls').$type<Record<string, string>>().default({}).notNull(),
    noAudioReason: text('no_audio_reason'),
    machineDrafted: boolean('machine_drafted').default(true).notNull(),
    pipelineCoverageCount: integer('pipeline_coverage_count').notNull(),
    wordCount: integer('word_count').notNull(),
  },
  (t) => [index('text_doc_unit_slug_idx').on(t.unitSlug)]
);
