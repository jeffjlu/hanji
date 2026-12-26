import { useEffect, useState } from 'react';
import { formatBytes, type UnitOfflineState } from '@/lib/audio/audio-cache';
import { type Store } from '@/lib/store/store';

export interface UnitOfflineControlProps {
  store: Store;
  unitSlug: string;
  unitTitle: string;
}

export function UnitOfflineControl({ store, unitSlug, unitTitle }: UnitOfflineControlProps) {
  const [state, setState] = useState<UnitOfflineState | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    store
      .getUnitOfflineState(unitSlug)
      .then((next) => {
        if (!cancelled) setState(next);
      })
      .catch(() => {
        if (!cancelled) {
          setState({
            unitSlug,
            status: 'error',
            totalFiles: 0,
            cachedFiles: 0,
            cachedBytes: 0,
            error: 'Could not read offline storage state.',
          });
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [store, unitSlug]);

  const handleDownload = async () => {
    await store.downloadUnitOffline(unitSlug, (next) => setState(next));
  };

  const handleRemove = async () => {
    const next = await store.removeUnitOffline(unitSlug);
    setState(next);
  };

  if (loading) {
    return (
      <div
        className="h-9 w-44 animate-pulse rounded border border-neutral-200 bg-neutral-100"
        aria-busy="true"
        aria-label={`Checking offline status for ${unitTitle}`}
      />
    );
  }

  if (!state || state.totalFiles === 0) {
    return <span className="text-xs text-neutral-500">No audio yet</span>;
  }

  if (state.status === 'downloading') {
    return (
      <div className="flex flex-wrap items-center gap-2 text-xs text-neutral-700">
        <button
          type="button"
          disabled
          className="rounded border border-neutral-300 bg-neutral-100 px-3 py-1.5 font-medium text-neutral-500"
        >
          Downloading…
        </button>
        <span className="tabular-nums">
          {state.cachedFiles} / {state.totalFiles} clips ({formatBytes(state.cachedBytes)})
        </span>
      </div>
    );
  }

  if (state.status === 'ready') {
    return (
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="tabular-nums text-neutral-500">
          Downloaded · {formatBytes(state.cachedBytes)}
        </span>
        <button
          type="button"
          onClick={handleRemove}
          aria-label={`Remove offline audio for ${unitTitle}`}
          className="rounded border border-neutral-300 bg-white px-2.5 py-1 font-medium text-neutral-700 hover:bg-neutral-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neutral-900"
        >
          Remove
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-2 text-xs">
      {state.status === 'error' && state.error ? (
        <span role="alert" className="text-red-700">
          Failed: {state.error}
        </span>
      ) : (
        <span className="tabular-nums text-neutral-500">{state.totalFiles} clips</span>
      )}
      <button
        type="button"
        onClick={handleDownload}
        aria-label={`Download offline audio for ${unitTitle}`}
        className="rounded border border-neutral-300 bg-white px-3 py-1.5 font-medium text-neutral-900 hover:bg-neutral-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neutral-900"
      >
        {state.status === 'error' ? 'Retry' : 'Download'}
      </button>
    </div>
  );
}
