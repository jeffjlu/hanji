import { z } from 'zod';
import { CARD_KINDS, PITCH_ACCENT_PATTERNS } from './constants.js';

export const entryDtoSchema = z.object({
  id: z.uuid(),
  script: z.string().min(1),
  reading: z.string().min(1),
  gloss: z.string().array().min(1),
  pos: z.string().min(1),
  freqRank: z.int().nonnegative(),
  audioUrl: z.string().min(1).nullable().optional(),
  audioUrls: z.record(z.string(), z.string().min(1)).optional(),
  noAudioReason: z.string().min(1).nullable().optional(),
  pitchAccent: z.int().nonnegative().nullable().optional(),
  pitchPattern: z.enum(PITCH_ACCENT_PATTERNS).nullable().optional(),
});

export const kanjiDtoSchema = z.object({
  id: z.uuid(),
  glyph: z.string().min(1),
  onReadings: z.string().array(),
  kunReadings: z.string().array(),
  gloss: z.string().array().min(1),
  freqRank: z.int().nonnegative(),
});

export const cardDtoSchema = z
  .object({
    id: z.uuid(),
    kind: z.enum(CARD_KINDS),
    position: z.int().nonnegative(),
    entry: entryDtoSchema.nullable(),
    kanji: kanjiDtoSchema.nullable(),
  })
  .refine(
    (card) => (card.entry === null) !== (card.kanji === null),
    'A card must have exactly one of entry or kanji'
  );

export const unitDtoSchema = z.object({
  id: z.uuid(),
  slug: z.string().min(1),
  title: z.string().min(1),
  position: z.int().nonnegative(),
});

export const unitContentSchema = z.object({
  unit: unitDtoSchema,
  cards: cardDtoSchema.array(),
});

export const manifestSchema = z.object({
  contentVersion: z.string(),
  units: unitDtoSchema.extend({ cardCount: z.int().nonnegative() }).array(),
});

export const rubySegmentSchema = z.object({
  text: z.string().min(1),
  reading: z.string().min(1).optional(),
});

export const textTokenDtoSchema = z.object({
  surface: z.string().min(1),
  reading: z.string().min(1).optional(),
  pronunciation: z.string().min(1).optional(),
  rubySegments: rubySegmentSchema.array().min(1).optional(),
  gloss: z.string().min(1).optional(),
  entryId: z.uuid().nullable().optional(),
  excludeFromCoverage: z.boolean().optional(),
});

export const textSentenceDtoSchema = z.object({
  id: z.string().min(1),
  tokens: textTokenDtoSchema.array().min(1),
  translation: z.string().min(1).optional(),
});

export const textDocDtoSchema = z.object({
  id: z.uuid(),
  slug: z.string().min(1),
  titleJa: z.string().min(1),
  titleEn: z.string().min(1),
  unitSlug: z.string().min(1),
  sentences: textSentenceDtoSchema.array().min(1),
  audioUrl: z.string().min(1).nullable().optional(),
  audioUrls: z.record(z.string(), z.string().min(1)).optional(),
  noAudioReason: z.string().min(1).nullable().optional(),
  machineDrafted: z.literal(true),
  pipelineCoverageCount: z.int().nonnegative(),
  wordCount: z.int().positive(),
});

export type EntryDto = z.infer<typeof entryDtoSchema>;
export type KanjiDto = z.infer<typeof kanjiDtoSchema>;
export type CardDto = z.infer<typeof cardDtoSchema>;
export type UnitDto = z.infer<typeof unitDtoSchema>;
export type RubySegmentDto = z.infer<typeof rubySegmentSchema>;
export type TextTokenDto = z.infer<typeof textTokenDtoSchema>;
export type TextSentenceDto = z.infer<typeof textSentenceDtoSchema>;
export type TextDocDto = z.infer<typeof textDocDtoSchema>;
