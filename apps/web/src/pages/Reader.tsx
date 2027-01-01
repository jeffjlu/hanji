import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { Square, Volume2, VolumeX } from 'lucide-react';
import { classifyReadingDifficulty, computeTextCoverage } from '@hanji/core';
import type { EntryDto, TextDocDto, TextTokenDto } from '@hanji/schemas';
import { PageShell } from '@/components/layout/PageShell';
import { AudioButton } from '@/components/session/AudioButton';
import { Button } from '@/components/ui/button';
import { getTexts } from '@/lib/api/client';
import { playAudioUrl, resolveAudioUrl, stopAudio } from '@/lib/audio/audio-playback';
import { useContent } from '@/lib/queries/content';
import { readingToRomaji, stripOkuriganaDot } from '@/lib/romaji';
import { canPlayAudioOffline } from '@/lib/store/store';
import { useStore } from '@/lib/store/store-context';
import { useDocumentTitle } from '@/lib/useDocumentTitle';

const SPEED_OPTIONS = [0.75, 1, 1.25] as const;
type PlaybackSpeed = (typeof SPEED_OPTIONS)[number];

const REVIEW_QUEUE_META_KEY = 'reader_review_queue';

type SelectedToken = {
  sentenceId: string;
  tokenIndex: number;
  token: TextTokenDto;
  entry: EntryDto | null;
};

function parseQueuedEntryIds(raw: unknown): Set<string> {
  if (typeof raw !== 'string') return new Set();
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.filter((item): item is string => typeof item === 'string'));
  } catch {
    return new Set();
  }
}

export default function ReaderPage() {
  const { id } = useParams<{ id: string }>();
  const store = useStore();
  const content = useContent();

  const [localDoc, setLocalDoc] = useState<TextDocDto | null | undefined>(undefined);
  const [knownCardIds, setKnownCardIds] = useState<ReadonlySet<string>>(() => new Set());
  const [queuedEntryIds, setQueuedEntryIds] = useState<Set<string>>(() => new Set());
  const [showFurigana, setShowFurigana] = useState(true);
  const [showTranslation, setShowTranslation] = useState(false);
  const [playbackRate, setPlaybackRate] = useState<PlaybackSpeed>(1);
  const [selected, setSelected] = useState<SelectedToken | null>(null);
  const [audioError, setAudioError] = useState<string | null>(null);
  const [playingStory, setPlayingStory] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLocalDoc(undefined);
    setSelected(null);
    setAudioError(null);
    setPlayingStory(false);

    if (!id) {
      setLocalDoc(null);
      return;
    }

    Promise.all([
      store.readText(id),
      store.readUserCards(),
      store.getMeta(REVIEW_QUEUE_META_KEY as never),
    ])
      .then(([doc, userCards, rawQueue]) => {
        if (cancelled) return;
        setLocalDoc(doc ?? null);
        setKnownCardIds(new Set(userCards.map((uc) => uc.cardId)));
        setQueuedEntryIds(parseQueuedEntryIds(rawQueue));
        setError(null);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setLocalDoc(null);
        setError(err instanceof Error ? err.message : 'Unable to load this story.');
      });

    return () => {
      cancelled = true;
      stopAudio();
    };
  }, [id, store]);

  const fallbackQuery = useQuery({
    queryKey: ['texts'],
    queryFn: getTexts,
    enabled: localDoc === null && Boolean(id),
  });

  const doc = useMemo<TextDocDto | null>(() => {
    if (localDoc) return localDoc;
    if (!id || !fallbackQuery.data) return null;
    return fallbackQuery.data.find((item) => item.id === id) ?? null;
  }, [localDoc, id, fallbackQuery.data]);

  useDocumentTitle(doc ? `${doc.titleEn} | Read | Hanji` : 'Read | Hanji');

  const entriesById = useMemo((): Map<string, EntryDto> => {
    const map = new Map<string, EntryDto>();
    const cards = content.data?.cards ?? [];
    for (const card of cards) {
      if (card.entry) {
        map.set(card.entry.id, card.entry);
      }
    }
    return map;
  }, [content.data]);

  const knownEntryIds = useMemo((): ReadonlySet<string> => {
    const map = content.data?.cardsById;
    if (!map) return new Set();
    const known = new Set<string>();
    for (const cardId of knownCardIds) {
      const entryId = map[cardId]?.entry?.id;
      if (entryId) known.add(entryId);
    }
    return known;
  }, [content.data, knownCardIds]);

  const coverage = useMemo(() => {
    if (!doc) return null;
    const stats = computeTextCoverage(doc, knownEntryIds);
    const difficulty = classifyReadingDifficulty(stats);
    return { ...stats, difficulty };
  }, [doc, knownEntryIds]);

  const storyAudio = useMemo(() => resolveAudioUrl(doc ?? undefined), [doc]);

  const handlePlayStory = useCallback(async () => {
    if (!storyAudio.url) return;
    if (playingStory) {
      stopAudio();
      setPlayingStory(false);
      return;
    }
    setAudioError(null);
    const check = await canPlayAudioOffline(storyAudio.url);
    if (!check.ok) {
      setAudioError('Audio not downloaded for offline playback.');
      return;
    }
    setPlayingStory(true);
    const ok = await playAudioUrl(storyAudio.url, playbackRate, () => {
      setPlayingStory(false);
    });
    if (!ok) {
      setPlayingStory(false);
      setAudioError('Unable to play story audio.');
    }
  }, [playingStory, storyAudio.url, playbackRate]);

  const handleQueueForReview = useCallback(
    async (entryId: string) => {
      const next = new Set(queuedEntryIds);
      next.add(entryId);
      setQueuedEntryIds(next);
      try {
        await store.setMeta(REVIEW_QUEUE_META_KEY as never, JSON.stringify([...next]) as never);
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : 'Unable to save word to review queue.');
      }
    },
    [queuedEntryIds, store]
  );

  const loading = localDoc === undefined || (localDoc === null && fallbackQuery.isPending);

  return (
    <PageShell
      title={
        doc ? (
          <span lang="ja" className="font-normal">
            {doc.titleJa}
          </span>
        ) : (
          'Read'
        )
      }
      subtitle={doc ? doc.titleEn : undefined}
      showStorageNotice
    >
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-b pb-4">
        <Link
          to="/app/read"
          className="rounded-sm text-sm font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
        >
          ← Back to stories
        </Link>

        {doc && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              aria-pressed={showFurigana}
              onClick={() => setShowFurigana((v) => !v)}
              className={`min-h-9 rounded-lg border px-3 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                showFurigana
                  ? 'border-foreground bg-muted text-foreground'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              Furigana
            </button>
            <button
              type="button"
              aria-pressed={showTranslation}
              onClick={() => setShowTranslation((v) => !v)}
              className={`min-h-9 rounded-lg border px-3 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                showTranslation
                  ? 'border-foreground bg-muted text-foreground'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              Translation
            </button>
            <div
              role="group"
              aria-label="Audio playback speed"
              className="inline-flex min-h-9 items-center overflow-hidden rounded-lg border p-0.5 text-xs font-medium"
            >
              {SPEED_OPTIONS.map((rate) => {
                const active = playbackRate === rate;
                return (
                  <button
                    key={rate}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setPlaybackRate(rate)}
                    className={`inline-flex h-7 items-center rounded-md px-2 tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                      active
                        ? 'border border-foreground bg-muted text-foreground'
                        : 'border border-transparent text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {rate}×
                  </button>
                );
              })}
            </div>
            {storyAudio.url ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="min-h-9 gap-1.5"
                aria-busy={playingStory}
                onClick={() => void handlePlayStory()}
              >
                {playingStory ? (
                  <Square aria-hidden="true" className="size-3.5 fill-current" />
                ) : (
                  <Volume2 aria-hidden="true" className="size-4" />
                )}
                <span>{playingStory ? 'Stop' : 'Play story'}</span>
              </Button>
            ) : (
              <button
                type="button"
                disabled
                aria-disabled="true"
                className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-dashed px-3 text-xs text-muted-foreground opacity-70"
              >
                <VolumeX aria-hidden="true" className="size-4" />
                <span>No audio</span>
              </button>
            )}
          </div>
        )}
      </div>

      {audioError && (
        <p role="alert" className="mt-3 text-xs text-red-700">
          {audioError}
        </p>
      )}

      {error && (
        <p
          role="alert"
          className="mt-6 rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          {error}
        </p>
      )}

      {loading ? (
        <div className="mt-8 space-y-4" aria-busy="true">
          <div className="h-6 w-3/4 animate-pulse rounded bg-neutral-200" />
          <div className="h-6 w-2/3 animate-pulse rounded bg-neutral-100" />
          <div className="h-6 w-4/5 animate-pulse rounded bg-neutral-200" />
        </div>
      ) : !doc ? (
        <div className="mt-8 rounded-lg border border-neutral-200 bg-neutral-50 px-6 py-10 text-center">
          <p className="text-sm font-medium text-foreground">Story not found</p>
          <p className="mt-1 text-sm text-muted-foreground">
            This story may not be available offline yet.
          </p>
        </div>
      ) : (
        <>
          {coverage && (
            <div className="mt-4 flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
              <span className="tabular-nums font-medium text-foreground">
                {coverage.coveragePercent}% known
              </span>
              <span>·</span>
              <span>{coverage.difficulty.label}</span>
              {doc.machineDrafted && (
                <>
                  <span>·</span>
                  <span className="rounded border border-neutral-200 bg-neutral-50 px-2 py-0.5 text-[11px] font-medium text-neutral-600">
                    Machine-drafted
                  </span>
                </>
              )}
            </div>
          )}

          <article className={`mt-8 space-y-6 ${selected ? 'pb-40' : ''}`}>
            {doc.sentences.map((sentence) => (
              <div key={sentence.id}>
                <p lang="ja" className="text-2xl leading-[2.6] tracking-wide">
                  {sentence.tokens.map((token, idx) => {
                    const entry = token.entryId ? (entriesById.get(token.entryId) ?? null) : null;
                    const interactive = Boolean(token.entryId || token.reading || token.gloss);
                    const isUnknown =
                      !token.excludeFromCoverage &&
                      Boolean(token.entryId) &&
                      !knownEntryIds.has(token.entryId!);
                    const isSelected =
                      selected?.sentenceId === sentence.id && selected.tokenIndex === idx;
                    const hasRuby = Boolean(token.reading) && token.reading !== token.surface;

                    const inner = token.rubySegments?.length ? (
                      <>
                        {token.rubySegments.map((seg, segIdx) =>
                          seg.reading ? (
                            <ruby key={`${sentence.id}-${idx}-${segIdx}`}>
                              {seg.text}
                              <rt
                                aria-hidden={!showFurigana}
                                className={`text-xs font-normal text-muted-foreground ${
                                  showFurigana ? '' : 'invisible'
                                }`}
                              >
                                {seg.reading}
                              </rt>
                            </ruby>
                          ) : (
                            <span key={`${sentence.id}-${idx}-${segIdx}`}>{seg.text}</span>
                          )
                        )}
                      </>
                    ) : hasRuby ? (
                      <ruby>
                        {token.surface}
                        <rt
                          aria-hidden={!showFurigana}
                          className={`text-xs font-normal text-muted-foreground ${
                            showFurigana ? '' : 'invisible'
                          }`}
                        >
                          {token.reading}
                        </rt>
                      </ruby>
                    ) : (
                      token.surface
                    );

                    if (!interactive) {
                      return <span key={`${sentence.id}-${idx}`}>{inner}</span>;
                    }

                    return (
                      <button
                        key={`${sentence.id}-${idx}`}
                        type="button"
                        onClick={() =>
                          setSelected({
                            sentenceId: sentence.id,
                            tokenIndex: idx,
                            token,
                            entry,
                          })
                        }
                        className={`inline-block rounded px-1 py-0.5 align-baseline leading-snug outline-none transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring ${
                          isSelected
                            ? 'bg-muted ring-1 ring-foreground/40'
                            : isUnknown
                              ? 'underline decoration-amber-500 decoration-dotted underline-offset-4'
                              : ''
                        }`}
                      >
                        {inner}
                      </button>
                    );
                  })}
                </p>

                {sentence.translation && (
                  <p
                    aria-hidden={!showTranslation}
                    className={`-mt-2 text-sm text-muted-foreground ${
                      showTranslation ? '' : 'invisible'
                    }`}
                  >
                    {sentence.translation}
                  </p>
                )}
              </div>
            ))}
          </article>

          {selected &&
            (() => {
              const rawReading =
                selected.token.pronunciation ?? selected.token.reading ?? selected.entry?.reading;
              const normalizedReading = rawReading ? stripOkuriganaDot(rawReading) : null;
              const displayRomaji = normalizedReading ? readingToRomaji(normalizedReading) : null;
              const showKanaReading =
                Boolean(normalizedReading) &&
                normalizedReading !== selected.token.surface &&
                !selected.token.pronunciation;
              const gloss =
                selected.token.gloss ?? selected.entry?.gloss.join(', ') ?? 'No gloss available.';

              return (
                <aside
                  aria-label="Word lookup"
                  className="fixed inset-x-0 bottom-0 z-30 border-t bg-card px-4 pt-3 pb-[calc(1rem+env(safe-area-inset-bottom))] shadow-lg sm:px-6"
                >
                  <div className="mx-auto w-full max-w-4xl">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                          <span lang="ja" className="text-xl font-medium">
                            {selected.token.surface}
                          </span>
                          {displayRomaji && (
                            <span className="text-sm text-muted-foreground">
                              {showKanaReading ? (
                                <>
                                  <span lang="ja">{normalizedReading}</span> ({displayRomaji})
                                </>
                              ) : (
                                displayRomaji
                              )}
                            </span>
                          )}
                          <span className="text-sm text-foreground/90">{gloss}</span>
                        </div>

                        {selected.token.entryId && (
                          <div className="mt-1.5 flex items-center gap-2">
                            {knownEntryIds.has(selected.token.entryId) ? (
                              <span className="text-xs text-muted-foreground">
                                Already in your reviews
                              </span>
                            ) : queuedEntryIds.has(selected.token.entryId) ? (
                              <span className="text-xs font-medium text-emerald-700">
                                Added. It will appear within your daily new-card limit.
                              </span>
                            ) : (
                              <Button
                                type="button"
                                size="sm"
                                className="h-7 px-2.5 text-xs"
                                onClick={() => void handleQueueForReview(selected.token.entryId!)}
                              >
                                Add to reviews
                              </Button>
                            )}
                          </div>
                        )}
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        {selected.entry && (
                          <AudioButton
                            enableShortcut={false}
                            entry={selected.entry}
                            variant="icon"
                          />
                        )}
                        <button
                          type="button"
                          aria-label="Close lookup"
                          onClick={() => setSelected(null)}
                          className="inline-flex size-8 items-center justify-center rounded-lg border text-sm text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          ×
                        </button>
                      </div>
                    </div>
                  </div>
                </aside>
              );
            })()}
        </>
      )}
    </PageShell>
  );
}
