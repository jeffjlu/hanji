import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { Button } from '@/components/ui/Button';
import { SyncStatusChip } from '@/components/sync/SyncStatusChip';
import { UnitOfflineControl } from '@/components/UnitOfflineControl';
import { useStore } from '@/lib/store/store-context';
import { useDocumentTitle } from '@/lib/useDocumentTitle';

type UnitSummary = {
  slug: string;
  title: string;
  position: number;
};

export default function OfflinePage() {
  useDocumentTitle('Offline audio | Hanji');
  const store = useStore();
  const [units, setUnits] = useState<UnitSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [downloadingAll, setDownloadingAll] = useState(false);
  const [downloadAllError, setDownloadAllError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    store
      .readContent()
      .then((snapshot) => {
        if (cancelled) return;
        if (!snapshot) {
          setUnits([]);
          return;
        }
        const sorted = [...snapshot.units].sort((a, b) => a.position - b.position);
        setUnits(sorted.map((u) => ({ slug: u.slug, title: u.title, position: u.position })));
      })
      .catch(() => {
        if (!cancelled) setUnits([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [store]);

  const handleDownloadAll = useCallback(async () => {
    if (units.length === 0) return;
    setDownloadingAll(true);
    setDownloadAllError(null);
    try {
      for (const unit of units) {
        const urls = await store.getUnitAudioUrls(unit.slug);
        if (urls.length === 0) continue;
        await store.downloadUnitOffline(unit.slug);
      }
      setRefreshKey((k) => k + 1);
    } catch (err) {
      setDownloadAllError(
        err instanceof Error ? err.message : 'Unable to download all offline audio.'
      );
    } finally {
      setDownloadingAll(false);
    }
  }, [store, units]);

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

      <main className="mx-auto w-full max-w-4xl px-6 pt-8 pb-16 sm:pt-12">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-3xl font-light">Offline audio</h1>
            <p className="mt-2 max-w-prose text-sm leading-relaxed text-muted-foreground">
              Download pronunciation clips per unit so you can review with audio offline. Removing
              audio never deletes your progress.
            </p>
          </div>
          {units.length > 0 && (
            <Button
              size="lg"
              disabled={downloadingAll || loading}
              onClick={() => void handleDownloadAll()}
              className="w-full shrink-0 sm:w-auto"
            >
              {downloadingAll ? 'Downloading all…' : 'Download all'}
            </Button>
          )}
        </div>

        {downloadAllError && (
          <p role="alert" className="mt-4 text-sm text-red-700">
            {downloadAllError}
          </p>
        )}

        {loading ? (
          <div role="status" aria-busy="true" className="mt-8 divide-y border-y">
            <span className="sr-only">Loading units</span>
            {[0, 1, 2, 3].map((n) => (
              <div key={n} className="flex items-center justify-between py-4">
                <div className="h-5 w-40 animate-pulse rounded bg-muted" />
                <div className="h-9 w-36 animate-pulse rounded bg-muted" />
              </div>
            ))}
          </div>
        ) : units.length === 0 ? (
          <p className="mt-8 border-t pt-6 text-sm text-muted-foreground">
            No units available yet. Connect once to download your lessons.
          </p>
        ) : (
          <ul className="mt-8 divide-y border-y">
            {units.map((unit) => (
              <li
                key={`${unit.slug}-${refreshKey}`}
                className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <span className="text-sm font-medium">{unit.title}</span>
                <UnitOfflineControl store={store} unitSlug={unit.slug} unitTitle={unit.title} />
              </li>
            ))}
          </ul>
        )}
      </main>
    </div>
  );
}
