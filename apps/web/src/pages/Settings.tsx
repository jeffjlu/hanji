import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { PageShell } from '@/components/layout/PageShell';
import { Button } from '@/components/ui/Button';
import { clearIdentity, readIdentity, writeIdentity } from '@/lib/auth/identity';
import { wipeUserStorage } from '@/lib/store';
import { useDocumentTitle } from '@/lib/useDocumentTitle';
import { MIN_RETENTION, MAX_RETENTION } from '@hanji/schemas';
import { DEFAULT_RETENTION, DEFAULT_NEW_PER_DAY } from '@hanji/core';

export default function SettingsPage() {
  useDocumentTitle('Settings | Hanji');
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const identity = readIdentity();
  const initialRetention = identity?.settings?.retention ?? DEFAULT_RETENTION;
  const initialNewPerDay = identity?.settings?.newPerDay ?? DEFAULT_NEW_PER_DAY;
  const initialTimeZone =
    identity?.settings?.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;

  const [retention, setRetention] = useState(String(initialRetention));
  const [newPerDay, setNewPerDay] = useState(String(initialNewPerDay));
  const [timeZone, setTimeZone] = useState(initialTimeZone);
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  const [confirmDelete, setConfirmDelete] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  useEffect(() => {
    const current = readIdentity();
    if (!current?.settings) return;
    setRetention(String(current.settings.retention));
    setNewPerDay(String(current.settings.newPerDay));
    setTimeZone(current.settings.timeZone);
  }, []);

  async function handleSave(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSaveMessage(null);
    setSaveError(null);

    const parsedRetention = Number(retention);
    const parsedNewPerDay = Number(newPerDay);

    if (
      !Number.isFinite(parsedRetention) ||
      parsedRetention < MIN_RETENTION ||
      parsedRetention > MAX_RETENTION
    ) {
      setSaveError(
        `Target retention must be between ${MIN_RETENTION.toFixed(2)} and ${MAX_RETENTION.toFixed(2)}.`
      );
      return;
    }

    if (!Number.isInteger(parsedNewPerDay) || parsedNewPerDay < 0) {
      setSaveError('New cards per day must be a whole number of 0 or greater.');
      return;
    }

    setSaving(true);
    try {
      const res = await fetch('/api/v1/me', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({
          retention: parsedRetention,
          newPerDay: parsedNewPerDay,
          timeZone: timeZone.trim() || Intl.DateTimeFormat().resolvedOptions().timeZone,
        }),
      });

      if (!res.ok) {
        throw new Error(`Could not save settings (${res.status}).`);
      }

      const updated = await res.json();
      writeIdentity(updated);
      await queryClient.invalidateQueries();
      setSaveMessage('Settings saved.');
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Unable to save settings.');
    } finally {
      setSaving(false);
    }
  }

  async function handleExportCsv() {
    setExportError(null);
    setExporting(true);
    try {
      const res = await fetch('/api/v1/me/export.csv', {
        method: 'GET',
        credentials: 'same-origin',
      });
      if (!res.ok) {
        throw new Error(`Could not export data (${res.status}).`);
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'hanji-export.csv';
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Unable to export CSV.');
    } finally {
      setExporting(false);
    }
  }

  async function handleDeleteAccount(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setDeleteError(null);

    if (confirmDelete.trim().toUpperCase() !== 'DELETE') {
      setDeleteError('Type DELETE to confirm account deletion.');
      return;
    }

    const userId = readIdentity()?.id;
    setDeleting(true);
    try {
      const res = await fetch('/api/v1/me', {
        method: 'DELETE',
        credentials: 'same-origin',
      });
      if (!res.ok) {
        throw new Error(`Could not delete account (${res.status}).`);
      }

      if (userId) {
        await wipeUserStorage(userId);
      }
      clearIdentity();
      queryClient.clear();
      navigate('/', { replace: true });
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : 'Unable to delete account.');
      setDeleting(false);
    }
  }

  return (
    <PageShell
      title="Settings"
      subtitle="Manage your study targets, data export, and account."
      showStorageNotice
    >
      <div className="mt-8 space-y-10">
        <section aria-labelledby="study-settings-heading" className="rounded-xl border p-6">
          <h2 id="study-settings-heading" className="text-lg font-medium">
            Study preferences
          </h2>
          <form onSubmit={(e) => void handleSave(e)} className="mt-4 max-w-md space-y-4">
            <div>
              <label htmlFor="settings-retention" className="block text-sm font-medium">
                Target retention ({MIN_RETENTION.toFixed(2)}–{MAX_RETENTION.toFixed(2)})
              </label>
              <input
                id="settings-retention"
                type="number"
                step="0.01"
                min={MIN_RETENTION}
                max={MAX_RETENTION}
                value={retention}
                onChange={(e) => setRetention(e.target.value)}
                className="mt-1 w-full rounded-md border bg-background px-3 py-2 text-sm tabular-nums"
              />
            </div>

            <div>
              <label htmlFor="settings-new-per-day" className="block text-sm font-medium">
                New cards per day
              </label>
              <input
                id="settings-new-per-day"
                type="number"
                step="1"
                min={0}
                value={newPerDay}
                onChange={(e) => setNewPerDay(e.target.value)}
                className="mt-1 w-full rounded-md border bg-background px-3 py-2 text-sm tabular-nums"
              />
            </div>

            <div>
              <label htmlFor="settings-timezone" className="block text-sm font-medium">
                Time zone
              </label>
              <input
                id="settings-timezone"
                type="text"
                value={timeZone}
                onChange={(e) => setTimeZone(e.target.value)}
                className="mt-1 w-full rounded-md border bg-background px-3 py-2 text-sm"
              />
            </div>

            {saveError && (
              <p role="alert" className="text-sm text-red-600">
                {saveError}
              </p>
            )}
            {saveMessage && (
              <p role="status" className="text-sm text-green-700">
                {saveMessage}
              </p>
            )}

            <Button type="submit" disabled={saving}>
              {saving ? 'Saving…' : 'Save settings'}
            </Button>
          </form>
        </section>

        <section aria-labelledby="export-heading" className="rounded-xl border p-6">
          <h2 id="export-heading" className="text-lg font-medium">
            Export data
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Download a CSV copy of your account study data.
          </p>
          {exportError && (
            <p role="alert" className="mt-3 text-sm text-red-600">
              {exportError}
            </p>
          )}
          <div className="mt-4">
            <Button
              type="button"
              variant="outline"
              disabled={exporting}
              onClick={() => void handleExportCsv()}
            >
              {exporting ? 'Preparing CSV…' : 'Download CSV export'}
            </Button>
          </div>
        </section>

        <section
          aria-labelledby="danger-zone-heading"
          className="rounded-xl border border-red-200 p-6"
        >
          <h2 id="danger-zone-heading" className="text-lg font-medium text-red-700">
            Delete account
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Permanently deletes your account and wipes all local study data and cached audio on this
            device.
          </p>
          <form onSubmit={(e) => void handleDeleteAccount(e)} className="mt-4 max-w-md space-y-4">
            <div>
              <label htmlFor="delete-confirm" className="block text-sm font-medium">
                Type DELETE to confirm
              </label>
              <input
                id="delete-confirm"
                type="text"
                autoComplete="off"
                value={confirmDelete}
                onChange={(e) => setConfirmDelete(e.target.value)}
                className="mt-1 w-full rounded-md border bg-background px-3 py-2 text-sm"
              />
            </div>

            {deleteError && (
              <p role="alert" className="text-sm text-red-600">
                {deleteError}
              </p>
            )}

            <Button type="submit" variant="destructive" disabled={deleting}>
              {deleting ? 'Deleting account…' : 'Delete account'}
            </Button>
          </form>
        </section>
      </div>
    </PageShell>
  );
}
