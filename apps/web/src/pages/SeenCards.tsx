import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { AudioButton } from '@/components/session/AudioButton';
import type { AudioVoice } from '@/lib/audio/audio-playback';
import { buttonVariants } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useStudyData } from '@/lib/queries/study-data';
import { useDocumentTitle } from '@/lib/useDocumentTitle';
import { readingToRomaji } from '@/lib/romaji';
import { PageShell } from '@/components/layout/PageShell';
import { PitchContour } from '@/components/session/PitchContour';

const DEFAULT_VISIBLE_READINGS = 3;

function formatKanjiReading(reading: string): string {
  return reading.replace(/^-/, '〜').replace(/-$/, '〜');
}

function ReadingList({ label, readings }: { label: string; readings: string[] }) {
  const [expanded, setExpanded] = useState(false);
  if (readings.length === 0) return null;

  const hiddenCount = Math.max(0, readings.length - DEFAULT_VISIBLE_READINGS);
  const visible = expanded ? readings : readings.slice(0, DEFAULT_VISIBLE_READINGS);

  return (
    <div className="flex items-baseline gap-x-3 text-sm">
      <span className="w-8 shrink-0 text-xs font-medium text-muted-foreground">{label}</span>
      <div className="flex flex-wrap items-baseline gap-x-1 gap-y-0.5 text-muted-foreground">
        {visible.map((reading, index) => (
          <span key={`${reading}-${index}`} lang="ja" className="whitespace-nowrap">
            {formatKanjiReading(reading)}
            {index < visible.length - 1 ? '、' : ''}
          </span>
        ))}
        {hiddenCount > 0 && (
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className="ml-2 whitespace-nowrap text-xs font-medium text-muted-foreground underline underline-offset-2 transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {expanded ? 'Show less' : `+${hiddenCount} more`}
          </button>
        )}
      </div>
    </div>
  );
}

export default function SeenCardsPage() {
  useDocumentTitle('Seen cards | Hanji');
  const study = useStudyData();
  const [query, setQuery] = useState('');
  const [voice, setVoice] = useState<AudioVoice>('jf_alpha');

  const items = useMemo(() => {
    if (study.status !== 'ready') return [];
    const byId = new Map(study.userCards.map((u) => [u.cardId, u]));
    const grouped = new Map<
      string,
      {
        key: string;
        entry: (typeof study.content.cards)[number]['entry'];
        kanji: (typeof study.content.cards)[number]['kanji'];
        kinds: string[];
        script: string;
        reading: string;
        romaji: string;
        gloss: string[];
        pos: string | null;
      }
    >();

    for (const card of study.content.cards) {
      if (!byId.has(card.id)) continue;
      const key = card.entry ? `entry:${card.entry.id}` : `kanji:${card.kanji?.id ?? card.id}`;
      const existing = grouped.get(key);
      if (existing) {
        if (!existing.kinds.includes(card.kind)) existing.kinds.push(card.kind);
        continue;
      }
      const script = card.entry ? card.entry.script : (card.kanji?.glyph ?? '');
      const reading = card.entry
        ? card.entry.reading
        : [card.kanji?.onReadings.join('、'), card.kanji?.kunReadings.join('、')]
            .filter(Boolean)
            .join(' · ');
      const gloss = card.entry ? card.entry.gloss : (card.kanji?.gloss ?? []);
      const pos = card.entry?.pos ?? null;
      const romaji = card.entry ? readingToRomaji(card.entry.reading) : '';
      grouped.set(key, {
        key,
        entry: card.entry,
        kanji: card.kanji,
        kinds: [card.kind],
        script,
        reading,
        romaji,
        gloss,
        pos,
      });
    }
    return [...grouped.values()];
  }, [study]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      ({ script, reading, romaji, gloss }) =>
        script.toLowerCase().includes(q) ||
        reading.toLowerCase().includes(q) ||
        romaji.toLowerCase().includes(q) ||
        gloss.some((g) => g.toLowerCase().includes(q))
    );
  }, [items, query]);

  return (
    <PageShell
      title="Seen cards"
      subtitle="Read-only list of cards you've already seen on this device. Viewing them here does not affect your review schedule or XP."
    >
      {study.status === 'pending' && (
        <p role="status" className="mt-8 text-sm text-muted-foreground">
          Loading seen cards…
        </p>
      )}

      {study.status === 'error' && (
        <p role="alert" className="mt-8 text-sm text-destructive">
          {study.message}
        </p>
      )}

      {study.status === 'ready' && items.length === 0 && (
        <div className="mt-10 border-t pt-8">
          <p className="text-base text-muted-foreground">
            You haven't seen any cards yet. Start a session to begin learning.
          </p>
          <Link
            to="/app/session"
            className={buttonVariants({ size: 'xl', className: 'mt-6 min-h-12' })}
          >
            Start a session
          </Link>
        </div>
      )}

      {study.status === 'ready' && items.length > 0 && (
        <div className="mt-8 flex flex-col gap-6">
          <div className="flex flex-col gap-2">
            <Label htmlFor="seen-search">Filter by word, reading, or meaning</Label>
            <Input
              id="seen-search"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="e.g. 水, みず, water"
              className="h-11"
            />
          </div>

          <div className="flex items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
              <p className="tabular-nums">
                Showing {filtered.length} of {items.length} cards
              </p>
              <p>Line = higher pitch. Audio may differ.</p>
            </div>
            <button
              type="button"
              onClick={() => setVoice((v) => (v === 'jf_alpha' ? 'jm_kumo' : 'jf_alpha'))}
              aria-label={`Switch audio voice (currently ${voice === 'jf_alpha' ? 'Female' : 'Male'})`}
              className="inline-flex min-h-8 items-center rounded-md border px-2.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              Voice: {voice === 'jf_alpha' ? 'Female' : 'Male'}
            </button>
          </div>

          {filtered.length === 0 ? (
            <p className="text-sm text-muted-foreground">No seen cards match “{query}”.</p>
          ) : (
            <ul className="divide-y rounded-xl border bg-card">
              {filtered.map(({ key, entry, kanji, kinds, script, reading, romaji, gloss, pos }) => {
                const cleanReading = reading.replaceAll('.', '');
                const kanaOnly = Boolean(entry && script === cleanReading);
                const hasPitch = Boolean(entry && entry.pitchAccent != null);
                return (
                  <li
                    key={key}
                    className="grid grid-cols-[1fr_auto] items-center gap-x-6 gap-y-2 px-5 py-3 sm:grid-cols-[1fr_auto_14rem]"
                  >
                    <div className="min-w-0">
                      {kanji ? (
                        <div className="flex flex-col gap-1">
                          <span lang="ja" className="text-2xl font-normal">
                            {script}
                          </span>
                          <div className="flex flex-col gap-0.5">
                            <ReadingList label="On" readings={kanji.onReadings} />
                            <ReadingList label="Kun" readings={kanji.kunReadings} />
                          </div>
                        </div>
                      ) : (
                        <div className="flex flex-wrap items-baseline gap-x-3">
                          {!kanaOnly && (
                            <span lang="ja" className="text-2xl font-normal">
                              {script}
                            </span>
                          )}
                          {hasPitch && entry ? (
                            <PitchContour
                              reading={cleanReading}
                              pitchAccent={entry.pitchAccent}
                              pitchPattern={entry.pitchPattern}
                              variant="inline"
                              className={
                                kanaOnly
                                  ? 'text-2xl font-normal text-foreground'
                                  : 'text-sm font-normal text-muted-foreground'
                              }
                            />
                          ) : (
                            cleanReading && (
                              <span
                                lang="ja"
                                className={
                                  kanaOnly
                                    ? 'text-2xl font-normal text-foreground'
                                    : 'text-sm font-normal text-muted-foreground'
                                }
                              >
                                {cleanReading}
                              </span>
                            )
                          )}
                          {romaji && (
                            <span className="text-sm text-muted-foreground">{romaji}</span>
                          )}
                        </div>
                      )}
                      <p className="mt-1 text-sm text-foreground/90">{gloss.join(', ')}</p>
                    </div>
                    <div className="shrink-0">
                      {entry && (
                        <AudioButton
                          entry={entry}
                          variant="icon"
                          voice={voice}
                          enableShortcut={false}
                        />
                      )}
                    </div>
                    <div className="col-span-2 flex flex-col items-start gap-1 text-xs text-muted-foreground sm:col-span-1 sm:items-end sm:text-right">
                      <div className="flex flex-wrap gap-1 sm:flex-nowrap sm:justify-end">
                        {kinds.map((kind) => (
                          <span
                            key={kind}
                            className="rounded-md border px-2 py-0.5 text-[11px] font-medium capitalize text-muted-foreground"
                          >
                            {kind}
                          </span>
                        ))}
                      </div>
                      {pos && <span className="capitalize">{pos}</span>}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </PageShell>
  );
}
