import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { AudioButton } from '@/components/session/AudioButton';
import type { AudioVoice } from '@/lib/audio/audio-playback';
import { buttonVariants } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Label } from '@/components/ui/Label';
import { SyncStatusChip } from '@/components/sync/SyncStatusChip';
import { useStudyData } from '@/lib/queries/study-data';
import { useDocumentTitle } from '@/lib/useDocumentTitle';
import { readingToRomaji } from '@/lib/romaji';

export default function SeenCardsPage() {
  useDocumentTitle('Seen cards | Hanji');
  const study = useStudyData();
  const [query, setQuery] = useState('');
  const [voice, setVoice] = useState<AudioVoice>('jf_alpha');

  const items = useMemo(() => {
    if (study.status !== 'ready') return [];
    const byId = new Map(study.userCards.map((u) => [u.cardId, u]));
    return study.content.cards
      .filter((card) => byId.has(card.id))
      .map((card) => {
        const state = byId.get(card.id)!;
        const script = card.entry ? card.entry.script : (card.kanji?.glyph ?? '');
        const reading = card.entry
          ? card.entry.reading
          : [card.kanji?.onReadings.join('、'), card.kanji?.kunReadings.join('、')]
              .filter(Boolean)
              .join(' · ');
        const gloss = card.entry ? card.entry.gloss : (card.kanji?.gloss ?? []);
        const pos = card.entry?.pos ?? null;
        const romaji = card.entry ? readingToRomaji(card.entry.reading) : '';
        return { card, state, script, reading, romaji, gloss, pos };
      });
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
    <div className="min-h-screen">
      <header className="mx-auto flex w-full max-w-4xl flex-wrap items-center justify-between gap-4 px-6 py-4">
        <Link
          to="/app"
          className="rounded-sm text-sm font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          ← Back to Today
        </Link>
        <SyncStatusChip />
      </header>

      <main className="mx-auto w-full max-w-3xl px-6 pt-4 pb-16 sm:pt-8">
        <h1 className="text-3xl font-light">Seen cards</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Read-only list of cards you've already seen on this device. Viewing them here does not
          affect your FSRS schedule or XP.
        </p>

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
              <p className="text-xs text-muted-foreground tabular-nums">
                Showing {filtered.length} of {items.length} cards
              </p>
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
                {filtered.map(({ card, script, reading, romaji, gloss, pos }) => (
                  <li key={card.id} className="flex items-center justify-between gap-4 px-4 py-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-baseline gap-x-2.5">
                        <span lang="ja" className="text-xl font-medium">
                          {script}
                        </span>
                        {reading && (
                          <span lang="ja" className="text-sm text-muted-foreground">
                            {reading.replaceAll('.', '')}
                          </span>
                        )}
                        {romaji && (
                          <span className="text-sm text-muted-foreground/80">({romaji})</span>
                        )}
                      </div>
                      <p className="mt-0.5 text-sm text-foreground/90">{gloss.join(', ')}</p>
                    </div>
                    <div className="flex shrink-0 items-center gap-4">
                      {card.entry && (
                        <AudioButton
                          entry={card.entry}
                          variant="icon"
                          voice={voice}
                          enableShortcut={false}
                        />
                      )}
                      <div className="flex w-20 shrink-0 flex-col items-end gap-0.5 text-right text-xs text-muted-foreground">
                        <span className="capitalize">{card.kind}</span>
                        {pos && <span className="capitalize">{pos}</span>}
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
