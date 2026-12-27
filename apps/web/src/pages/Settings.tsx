import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { PageShell } from '@/components/layout/PageShell';
import { Button } from '@/components/ui/button';
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from '@/components/ui/combobox';
import { clearIdentity, readIdentity, writeIdentity } from '@/lib/auth/identity';
import { currentUserQueryKey } from '@/lib/queries/auth';
import { wipeUserStorage } from '@/lib/store';
import { useDocumentTitle } from '@/lib/useDocumentTitle';
import { MIN_RETENTION, MAX_RETENTION, MAX_NEW_PER_DAY } from '@hanji/schemas';
import { DEFAULT_RETENTION, DEFAULT_NEW_PER_DAY } from '@hanji/core';

function getSupportedTimeZones(): string[] {
  const intl = Intl as typeof Intl & { supportedValuesOf?: (key: string) => string[] };
  if (typeof intl.supportedValuesOf === 'function') {
    const zones = intl.supportedValuesOf('timeZone');
    return zones.includes('UTC') ? zones : ['UTC', ...zones];
  }
  return [Intl.DateTimeFormat().resolvedOptions().timeZone, 'UTC'];
}

const TIME_ZONES = getSupportedTimeZones();
const TIME_ZONE_SET = new Set(TIME_ZONES);
const MIN_RETENTION_PCT = Math.round(MIN_RETENTION * 100);
const MAX_RETENTION_PCT = Math.round(MAX_RETENTION * 100);

export default function SettingsPage() {
  useDocumentTitle('Settings | Hanji');
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const identity = readIdentity();
  const deviceTimeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const initialSaved = {
    retentionPct: Math.round((identity?.settings?.retention ?? DEFAULT_RETENTION) * 100),
    newPerDay: identity?.settings?.newPerDay ?? DEFAULT_NEW_PER_DAY,
    timeZone: identity?.settings?.timeZone ?? deviceTimeZone,
  };

  const [saved, setSaved] = useState(initialSaved);
  const [retentionPct, setRetentionPct] = useState(String(initialSaved.retentionPct));
  const [newPerDay, setNewPerDay] = useState(String(initialSaved.newPerDay));
  const [timeZone, setTimeZone] = useState(initialSaved.timeZone);
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  const [confirmDelete, setConfirmDelete] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function loadCurrentSettings() {
      try {
        const res = await fetch('/api/v1/me', {
          method: 'GET',
          credentials: 'same-origin',
        });
        if (!res.ok || cancelled) return;
        const current = await res.json();
        if (cancelled || !current?.settings) return;

        const nextSaved = {
          retentionPct: Math.round(current.settings.retention * 100),
          newPerDay: current.settings.newPerDay,
          timeZone: current.settings.timeZone,
        };
        const cached = readIdentity();
        if (
          cached?.settings?.retention !== current.settings.retention ||
          cached?.settings?.newPerDay !== current.settings.newPerDay ||
          cached?.settings?.timeZone !== current.settings.timeZone
        ) {
          writeIdentity(current);
        }
        setSaved(nextSaved);
        setRetentionPct(String(nextSaved.retentionPct));
        setNewPerDay(String(nextSaved.newPerDay));
        setTimeZone(nextSaved.timeZone);
      } catch {
        // Keep cached identity values if /api/v1/me is unavailable.
      }
    }

    void loadCurrentSettings();
    return () => {
      cancelled = true;
    };
  }, []);

  const isDirty =
    Number(retentionPct) !== saved.retentionPct ||
    Number(newPerDay) !== saved.newPerDay ||
    timeZone.trim() !== saved.timeZone;

  const parsedNewPerDayNum = Number(newPerDay);
  const newPerDayInvalid =
    newPerDay.trim() === '' ||
    !Number.isInteger(parsedNewPerDayNum) ||
    parsedNewPerDayNum < 0 ||
    parsedNewPerDayNum > MAX_NEW_PER_DAY;

  const canDelete = confirmDelete.trim() === 'DELETE' && !deleting;

  async function handleSave(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSaveMessage(null);
    setSaveError(null);

    const parsedRetentionPct = Number(retentionPct);
    const parsedNewPerDay = Number(newPerDay);

    if (
      !Number.isFinite(parsedRetentionPct) ||
      parsedRetentionPct < MIN_RETENTION_PCT ||
      parsedRetentionPct > MAX_RETENTION_PCT
    ) {
      setSaveError(
        `Target retention must be between ${MIN_RETENTION_PCT}% and ${MAX_RETENTION_PCT}%.`
      );
      return;
    }

    if (
      !Number.isInteger(parsedNewPerDay) ||
      parsedNewPerDay < 0 ||
      parsedNewPerDay > MAX_NEW_PER_DAY
    ) {
      setSaveError(`New cards per day must be a whole number between 0 and ${MAX_NEW_PER_DAY}.`);
      return;
    }

    const trimmedTimeZone = timeZone.trim();
    if (!TIME_ZONE_SET.has(trimmedTimeZone)) {
      setSaveError('Choose a valid IANA time zone from the list.');
      return;
    }

    setSaving(true);
    try {
      const res = await fetch('/api/v1/me', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({
          retention: Number((parsedRetentionPct / 100).toFixed(2)),
          newPerDay: parsedNewPerDay,
          timeZone: trimmedTimeZone,
        }),
      });

      if (!res.ok) {
        throw new Error(`Could not save settings (${res.status}).`);
      }

      const updated = await res.json();
      writeIdentity(updated);
      queryClient.setQueryData(currentUserQueryKey, updated);
      const nextSaved = updated?.settings
        ? {
            retentionPct: Math.round(updated.settings.retention * 100),
            newPerDay: updated.settings.newPerDay,
            timeZone: updated.settings.timeZone,
          }
        : {
            retentionPct: parsedRetentionPct,
            newPerDay: parsedNewPerDay,
            timeZone: trimmedTimeZone,
          };
      setSaved(nextSaved);
      setRetentionPct(String(nextSaved.retentionPct));
      setNewPerDay(String(nextSaved.newPerDay));
      setTimeZone(nextSaved.timeZone);
      setSaveMessage('Settings saved');
      void queryClient.invalidateQueries();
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
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ confirmation: confirmDelete.trim() }),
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
          <form noValidate onSubmit={(e) => void handleSave(e)} className="mt-4 max-w-md space-y-4">
            <div>
              <label htmlFor="settings-retention" className="block text-sm font-medium">
                Target retention ({MIN_RETENTION_PCT}–{MAX_RETENTION_PCT}%)
              </label>
              <div className="mt-1 flex items-center gap-2">
                <input
                  id="settings-retention"
                  type="number"
                  step="1"
                  min={MIN_RETENTION_PCT}
                  max={MAX_RETENTION_PCT}
                  value={retentionPct}
                  onChange={(e) => setRetentionPct(e.target.value)}
                  className="w-full rounded-md border bg-background px-3 py-2 text-sm tabular-nums"
                />
                <span className="text-sm text-muted-foreground">%</span>
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                Higher means you remember more but review more often.
              </p>
            </div>

            <div>
              <label htmlFor="settings-new-per-day" className="block text-sm font-medium">
                New cards per day (0–{MAX_NEW_PER_DAY})
              </label>
              <input
                id="settings-new-per-day"
                type="number"
                step="1"
                min={0}
                max={MAX_NEW_PER_DAY}
                value={newPerDay}
                onChange={(e) => setNewPerDay(e.target.value)}
                aria-invalid={newPerDayInvalid}
                className="mt-1 w-full rounded-md border bg-background px-3 py-2 text-sm tabular-nums"
              />
              {newPerDayInvalid && (
                <p className="mt-1 text-xs text-red-600">
                  Enter a whole number between 0 and {MAX_NEW_PER_DAY}.
                </p>
              )}
            </div>

            <div>
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="time-zone" className="block text-sm font-medium">
                  Time zone
                </label>
                <button
                  type="button"
                  onClick={() => setTimeZone(deviceTimeZone)}
                  className="text-xs underline underline-offset-2 text-muted-foreground hover:text-foreground"
                >
                  Use this device&apos;s time zone
                </button>
              </div>
              <div className="mt-1">
                <Combobox
                  items={TIME_ZONES}
                  value={timeZone}
                  onValueChange={(zone) => zone && setTimeZone(zone)}
                  itemToStringLabel={(zone: string) => zone.replaceAll('_', ' ')}
                  autoHighlight
                >
                  <ComboboxInput id="time-zone" placeholder="Search by city" className="w-full" />
                  <ComboboxContent>
                    <ComboboxEmpty>No matching time zone. Try a nearby city.</ComboboxEmpty>
                    <ComboboxList>
                      {(zone: string) => (
                        <ComboboxItem key={zone} value={zone}>
                          {zone.replaceAll('_', ' ')}
                        </ComboboxItem>
                      )}
                    </ComboboxList>
                  </ComboboxContent>
                </Combobox>
              </div>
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

            <Button type="submit" disabled={saving || !isDirty || newPerDayInvalid}>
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
            Permanently deletes your account and study history, including data and audio saved on
            this device. This can&apos;t be undone.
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

            <Button
              type="submit"
              variant="destructive"
              disabled={!canDelete}
              className={
                canDelete
                  ? 'bg-red-600 text-white hover:bg-red-700'
                  : 'cursor-not-allowed bg-neutral-200 text-neutral-500 opacity-100 hover:bg-neutral-200'
              }
            >
              {deleting ? 'Deleting account…' : 'Delete account'}
            </Button>
          </form>
        </section>
      </div>
    </PageShell>
  );
}
