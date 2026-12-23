import { useState } from 'react';
import { Button } from '@/components/ui/Button';

export type HintKey = 'intro' | 'answering-typed' | 'answering-choice' | 'feedback';

function storageKey(userId: string, key: HintKey): string {
  return `hanji:hint-seen:v1:${userId}:${key}`;
}

function readSeen(userId: string, key: HintKey): boolean {
  try {
    return window.localStorage.getItem(storageKey(userId, key)) === '1';
  } catch {
    return false;
  }
}

function writeSeen(userId: string, key: HintKey): void {
  try {
    window.localStorage.setItem(storageKey(userId, key), '1');
  } catch {
    // Ignore storage errors (e.g. private browsing restrictions).
  }
}

export function InlineHint({
  userId,
  hintKey,
  text,
}: {
  userId: string;
  hintKey: HintKey;
  text: string;
}) {
  const [dismissed, setDismissed] = useState(() => readSeen(userId, hintKey));

  if (dismissed) return null;

  return (
    <div
      role="note"
      className="mb-4 flex items-center justify-between gap-3 rounded-lg border bg-muted/50 px-3.5 py-2.5 text-sm text-muted-foreground"
    >
      <span>{text}</span>
      <Button
        variant="ghost"
        size="sm"
        className="shrink-0"
        onClick={() => {
          writeSeen(userId, hintKey);
          setDismissed(true);
        }}
      >
        Dismiss
      </Button>
    </div>
  );
}
