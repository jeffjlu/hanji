import { useEffect, useRef } from 'react';
import type { CardDto } from '@hanji/schemas';
import { toRomaji } from 'wanakana';

type CardIntroProps = {
  card: CardDto;
  onContinue: () => void;
};

export function CardIntro({ card, onContinue }: CardIntroProps) {
  const continueBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    continueBtnRef.current?.focus();
  }, [card.id]);

  const entry = card.entry;
  const kanji = card.kanji;

  const mainText = entry ? entry.script : (kanji?.glyph ?? '');
  const gloss = entry ? entry.gloss : (kanji?.gloss ?? []);
  const rawReading = entry
    ? entry.reading
    : [kanji?.onReadings.join('、'), kanji?.kunReadings.join('、')].filter(Boolean).join(' · ');
  const reading = rawReading.replaceAll('.', '');
  const romaji = reading ? toRomaji(reading.replaceAll('・', ' · ')) : null;

  return (
    <section
      aria-label="New item introduction"
      className="mx-auto flex w-full max-w-md flex-col gap-6 rounded-2xl border bg-card p-6 shadow-sm"
    >
      <div className="flex items-center justify-between text-xs font-medium uppercase tracking-wide text-muted-foreground">
        <span>New {card.kind === 'kanji' ? 'Kanji' : 'Word'}</span>
        {entry?.pos && <span>{entry.pos}</span>}
      </div>

      <div className="flex flex-col items-center gap-2 py-4 text-center">
        <div lang="ja" className="text-5xl font-semibold leading-tight tracking-wide">
          {mainText}
        </div>
        {reading && (
          <div className="flex flex-col items-center gap-0.5">
            <div lang="ja" className="text-xl text-muted-foreground">
              {reading}
            </div>
            {romaji && <div className="text-sm text-muted-foreground/80">{romaji}</div>}
          </div>
        )}
      </div>

      <div className="rounded-xl bg-muted/50 px-4 py-3 text-center text-lg font-medium">
        {gloss.join(', ')}
      </div>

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
