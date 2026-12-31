import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import {
  classifyReadingDifficulty,
  computeTextCoverage,
  type ReadingDifficultyBand,
} from '@hanji/core';
import type { TextDocDto } from '@hanji/schemas';
import { PageShell } from '@/components/layout/PageShell';
import { getTexts } from '@/lib/api/client';
import { useContent } from '@/lib/queries/content';
import { useStore } from '@/lib/store/store-context';

type ReadPageProps = {
  /** Optional graded texts list; when omitted, shows the empty state until a texts source is wired. */
  texts?: readonly TextDocDto[];
};

type RankedText = {
  doc: TextDocDto;
  coveragePercent: number;
  newWordCount: number;
  difficultyBand: ReadingDifficultyBand;
  difficultyLabel: string;
};

function difficultyTextClass(band: ReadingDifficultyBand): string {
  if (band === 'stretch') return 'text-amber-700';
  return 'text-muted-foreground';
}

export default function ReadPage({ texts }: ReadPageProps) {
  const store = useStore();
  const content = useContent();
  const textsQuery = useQuery({
    queryKey: ['texts'],
    queryFn: getTexts,
    enabled: texts === undefined,
  });
  const resolvedTexts = texts ?? textsQuery.data;

  const [loadingCards, setLoadingCards] = useState(true);
  const [offline, setOffline] = useState(
    () => typeof navigator !== 'undefined' && !navigator.onLine
  );
  const [knownCardIds, setKnownCardIds] = useState<ReadonlySet<string>>(() => new Set());
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    function handleOnline() {
      setOffline(false);
    }
    function handleOffline() {
      setOffline(true);
    }
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;

    store
      .readUserCards()
      .then((userCards) => {
        if (!cancelled) {
          setKnownCardIds(new Set(userCards.map((uc) => uc.cardId)));
          setError(null);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Unable to load reading progress.');
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoadingCards(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [store]);

  const knownEntryIds = useMemo<ReadonlySet<string>>(() => {
    const map = content.data?.cardsById;
    if (!map) return new Set();
    const known = new Set<string>();
    for (const cardId of knownCardIds) {
      const entryId = map[cardId]?.entry?.id;
      if (entryId) known.add(entryId);
    }
    return known;
  }, [content.data, knownCardIds]);

  const rankedTexts = useMemo<RankedText[]>(() => {
    const source = resolvedTexts ?? [];
    return source
      .map((doc) => {
        const coverage = computeTextCoverage(doc, knownEntryIds);
        const difficulty = classifyReadingDifficulty(coverage);
        return {
          doc,
          coveragePercent: coverage.coveragePercent,
          newWordCount: coverage.newWordCount,
          difficultyBand: difficulty.band,
          difficultyLabel: difficulty.label,
        };
      })
      .sort(
        (a, b) =>
          b.coveragePercent - a.coveragePercent ||
          a.newWordCount - b.newWordCount ||
          a.doc.titleEn.localeCompare(b.doc.titleEn)
      );
  }, [resolvedTexts, knownEntryIds]);

  const loading =
    loadingCards ||
    (!content.data && !content.isError) ||
    (texts === undefined && textsQuery.isPending);
  const displayError =
    error ??
    (content.isError ? (content.error?.message ?? 'Unable to load content.') : null) ??
    (texts === undefined && textsQuery.isError
      ? textsQuery.error instanceof Error
        ? textsQuery.error.message
        : 'Unable to load graded stories.'
      : null);

  return (
    <PageShell
      title="Read"
      subtitle="Short graded stories sorted by how many words you already know."
      showStorageNotice
    >
      {offline && (
        <p
          role="status"
          className="mt-4 rounded-md border border-neutral-200 bg-neutral-50 px-3 py-2 text-xs text-muted-foreground"
        >
          You are offline. Coverage is calculated from your locally cached progress.
        </p>
      )}

      {displayError && (
        <p
          role="alert"
          className="mt-6 rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          {displayError}
        </p>
      )}

      {loading ? (
        <div
          className="mt-8 divide-y divide-neutral-200 border-y border-neutral-200"
          aria-busy="true"
        >
          {[0, 1, 2].map((i) => (
            <div key={i} className="flex items-center justify-between gap-4 py-5">
              <div className="min-w-0 flex-1 space-y-2">
                <div className="h-5 w-40 animate-pulse rounded bg-neutral-200" />
                <div className="h-4 w-56 max-w-full animate-pulse rounded bg-neutral-100" />
              </div>
              <div className="flex shrink-0 flex-col items-end space-y-2">
                <div className="h-5 w-12 animate-pulse rounded bg-neutral-200" />
                <div className="h-3 w-20 animate-pulse rounded bg-neutral-100" />
              </div>
            </div>
          ))}
        </div>
      ) : rankedTexts.length === 0 ? (
        <div className="mt-8 rounded-lg border border-neutral-200 bg-neutral-50 px-6 py-10 text-center">
          <p className="text-sm font-medium text-foreground">No graded stories yet</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Once graded texts are loaded for your account, they will appear here sorted by
            known-word coverage.
          </p>
        </div>
      ) : (
        <ul className="mt-8 divide-y divide-neutral-200 border-y border-neutral-200">
          {rankedTexts.map(({ doc, coveragePercent, difficultyBand, difficultyLabel }) => (
            <li key={doc.id}>
              <Link
                to={`/app/read/${doc.id}`}
                className="flex min-w-0 items-center justify-between gap-4 py-5 outline-none transition-colors hover:bg-neutral-50 focus-visible:ring-2 focus-visible:ring-neutral-900 focus-visible:ring-offset-2"
              >
                <div className="min-w-0 flex-1">
                  <p lang="ja" className="truncate text-lg font-medium text-foreground">
                    {doc.titleJa}
                  </p>
                  <p className="mt-0.5 truncate text-sm text-muted-foreground">{doc.titleEn}</p>
                  {doc.machineDrafted && (
                    <span className="mt-2 inline-block rounded border border-neutral-200 bg-neutral-50 px-2 py-0.5 text-[11px] font-medium text-neutral-600">
                      Machine-drafted
                    </span>
                  )}
                </div>

                <div className="shrink-0 text-right">
                  <p className="text-xl font-medium tabular-nums text-foreground">
                    {coveragePercent}%
                  </p>
                  <p
                    className={`mt-0.5 text-xs tabular-nums ${difficultyTextClass(difficultyBand)}`}
                  >
                    {difficultyLabel}
                  </p>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </PageShell>
  );
}
