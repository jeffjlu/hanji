import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { useAppUpdate } from '@/lib/pwa/use-app-update';

export type UpdatePromptViewProps = {
  ready: boolean;
  busy?: boolean;
  failed?: boolean;
  onReload: () => void;
};

export function UpdatePromptView({
  ready,
  busy = false,
  failed = false,
  onReload,
}: UpdatePromptViewProps) {
  return (
    <div role="status" aria-live="polite">
      {ready && (
        <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-y py-4">
          <p className="text-sm">
            New version ready.
            {failed && <span className="text-destructive"> Couldn’t reload. Try again.</span>}
          </p>
          <Button variant="outline" className="min-h-11 px-4" disabled={busy} onClick={onReload}>
            {busy ? 'Reloading…' : 'Reload'}
          </Button>
        </div>
      )}
    </div>
  );
}

/** Home only. A session in progress never renders this, so it is never reloaded. */
export function UpdatePrompt() {
  const { updateReady, applyUpdate } = useAppUpdate();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function reload() {
    setBusy(true);
    setFailed(false);
    try {
      await applyUpdate(); // the page reloads once the new worker controls it
    } catch {
      setBusy(false);
      setFailed(true);
    }
  }

  return (
    <UpdatePromptView
      ready={updateReady}
      busy={busy}
      failed={failed}
      onReload={() => void reload()}
    />
  );
}
