import { useEffect, useRef } from 'react';
import type { CardDto } from '@hanji/schemas';
import { toRomaji } from 'wanakana';
import { AudioButton } from './AudioButton';

type CardIntroProps = {
  card: CardDto;
  onContinue: () => void;
};

function formatReading(readings: string[]): { kana: string; romaji: string } | null {
  if (readings.length === 0) return null;
  const kana = readings.join('、').replaceAll('.', '');
  return { kana, romaji: toRomaji(kana) };
}

export function CardIntro({ card, onContinue }: CardIntroProps) {
  const continueBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    continueBtnRef.current?.focus();
  }, [card.id]);

  const entry = card.entry;
  const kanji = card.kanji;

  const mainText = entry ? entry.script : (kanji?.glyph ?? '');
  const gloss = entry ? entry.gloss : (kanji?.gloss ?? []);

  const wordReading = entry ? entry.reading.replaceAll('.', '') : null;
  const wordRomaji = wordReading ? toRomaji(wordReading.replaceAll('・', ' · ')) : null;

  const onReading = kanji ? formatReading(kanji.onReadings) : null;
  const kunReading = kanji ? formatReading(kanji.kunReadings) : null;
  const hasKanjiReadings = Boolean(onReading || kunReading);

  return (
    <section
      aria-label="New item introduction"
      className="mx-auto flex w-full max-w-md flex-col gap-6 rounded-2xl border bg-card p-6 shadow-sm"
    >
      <div className="flex items-center justify-between text-xs font-medium uppercase tracking-wide text-muted-foreground">
        <span>New {card.kind === 'kanji' ? 'Kanji' : 'Word'}</span>
        {entry?.pos && <span>{entry.pos}</span>}
      </div>

      <div className="flex flex-col items-center gap-3 py-4 text-center">
        <div lang="ja" className="text-5xl font-semibold leading-tight tracking-wide">
          {mainText}
        </div>

        {entry && wordReading && (
          <div className="flex flex-col items-center gap-0.5">
            <div lang="ja" className="text-xl text-muted-foreground">
              {wordReading}
            </div>
            {wordRomaji && <div className="text-sm text-muted-foreground/80">{wordRomaji}</div>}
          </div>
        )}

        {kanji && hasKanjiReadings && (
          <div className="mt-1 flex w-full flex-col gap-2">
            {onReading && (
              <div className="flex items-center justify-between gap-3 rounded-lg bg-muted/40 px-3 py-2 text-left">
                <span className="shrink-0 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  On (onyomi)
                </span>
                <div className="flex flex-col items-end">
                  <span lang="ja" className="text-base text-foreground">
                    {onReading.kana}
                  </span>
                  <span className="text-xs text-muted-foreground/80">{onReading.romaji}</span>
                </div>
              </div>
            )}
            {kunReading && (
              <div className="flex items-center justify-between gap-3 rounded-lg bg-muted/40 px-3 py-2 text-left">
                <span className="shrink-0 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Kun (kunyomi)
                </span>
                <div className="flex flex-col items-end">
                  <span lang="ja" className="text-base text-foreground">
                    {kunReading.kana}
                  </span>
                  <span className="text-xs text-muted-foreground/80">{kunReading.romaji}</span>
                </div>
              </div>
            )}
            <p className="px-1 text-xs leading-relaxed text-muted-foreground">
              Onyomi is usually used in compound words; kunyomi is usually standalone or conjugated.
            </p>
          </div>
        )}
      </div>

      <div className="rounded-xl bg-muted/50 px-4 py-3 text-center text-lg font-medium">
        {gloss.join(', ')}
      </div>

      {entry && <AudioButton entry={entry} />}

      <button
        ref={continueBtnRef}
        type="button"
        onClick={onContinue}
        className="w-full rounded-xl bg-primary px-4 py-3 text-base font-semibold text-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        Got it
      </button>
    </section>
  );
}
