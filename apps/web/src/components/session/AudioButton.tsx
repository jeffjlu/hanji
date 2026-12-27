import { useCallback, useEffect, useRef, useState } from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import {
  VOICES,
  playAudioUrl,
  resolveAudioUrl,
  type AudioEntryLike,
  type AudioVoice,
} from '@/lib/audio/audio-playback';
import { isAudioUrlCached } from '@/lib/audio/audio-cache';

type AudioButtonProps = {
  entry: AudioEntryLike | null | undefined;
  className?: string;
  variant?: 'default' | 'icon';
  voice?: AudioVoice;
  enableShortcut?: boolean;
  autoPlay?: boolean;
};

const VOICE_LABEL: Record<AudioVoice, string> = {
  jf_alpha: 'Female',
  jm_kumo: 'Male',
};

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

export function AudioButton({
  entry,
  className = '',
  variant = 'default',
  voice: controlledVoice,
  enableShortcut = true,
  autoPlay = false,
}: AudioButtonProps) {
  const [internalVoice, setInternalVoice] = useState<AudioVoice>('jf_alpha');
  const voice = controlledVoice ?? internalVoice;
  const [playing, setPlaying] = useState(false);
  const [offlineError, setOfflineError] = useState<string | null>(null);
  const autoPlayedUrlRef = useRef<string | null>(null);

  const { url, voice: resolvedVoice, availableVoices } = resolveAudioUrl(entry, voice);
  const canToggleVoice = !controlledVoice && availableVoices.length > 1;

  const handlePlay = useCallback(async () => {
    if (!url) return;
    setOfflineError(null);
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      const cached = await isAudioUrlCached(url);
      if (!cached) {
        setOfflineError('Audio not downloaded for offline playback.');
        return;
      }
    }
    setPlaying(true);
    try {
      await playAudioUrl(url);
    } finally {
      setPlaying(false);
    }
  }, [url]);

  useEffect(() => {
    if (!autoPlay || !url) return;
    if (autoPlayedUrlRef.current === url) return;
    autoPlayedUrlRef.current = url;
    void handlePlay();
  }, [autoPlay, url, handlePlay]);

  useEffect(() => {
    if (!enableShortcut || !url) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (isTypingTarget(event.target)) return;
      if (event.key.toLowerCase() === 'a') {
        event.preventDefault();
        void handlePlay();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [url, enableShortcut, handlePlay]);

  if (!url) {
    if (variant === 'icon') return null;
    return (
      <div className={`flex items-center justify-center ${className}`}>
        <button
          type="button"
          disabled
          aria-disabled="true"
          aria-label="Audio unavailable"
          className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-dashed px-3 py-1.5 text-sm text-muted-foreground opacity-70"
        >
          <VolumeX aria-hidden="true" className="size-4 shrink-0" />
          <span>Audio unavailable</span>
        </button>
      </div>
    );
  }

  if (variant === 'icon') {
    return (
      <div className={`inline-flex flex-col items-end gap-1 ${className}`}>
        <button
          type="button"
          onClick={() => void handlePlay()}
          aria-label={
            resolvedVoice ? `Play audio (${VOICE_LABEL[resolvedVoice]} voice)` : 'Play audio'
          }
          aria-busy={playing}
          className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg border text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Volume2 aria-hidden="true" className="size-4" />
        </button>
        {offlineError && (
          <span role="alert" className="text-xs text-red-700">
            {offlineError}
          </span>
        )}
      </div>
    );
  }

  return (
    <div className={`flex flex-col items-center gap-1.5 ${className}`}>
      <div className="flex items-center justify-center gap-2">
        <button
          type="button"
          onClick={() => void handlePlay()}
          aria-label={
            resolvedVoice
              ? `Play audio (${VOICE_LABEL[resolvedVoice]} voice, shortcut A)`
              : 'Play audio (shortcut A)'
          }
          aria-keyshortcuts="a"
          aria-busy={playing}
          className="inline-flex min-h-10 items-center gap-2 rounded-lg border px-3 py-1.5 text-sm font-medium transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Volume2 aria-hidden="true" className="size-4 shrink-0" />
          <span>Play audio</span>
        </button>

        {canToggleVoice && (
          <div
            role="group"
            aria-label="Voice"
            className="inline-flex min-h-10 items-center overflow-hidden rounded-lg border p-0.5 text-xs font-medium"
          >
            {VOICES.map((option) => {
              const selected = voice === option;
              return (
                <button
                  key={option}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => setInternalVoice(option)}
                  className={`inline-flex h-8 items-center rounded-md px-2.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                    selected
                      ? 'border border-foreground bg-muted text-foreground'
                      : 'border border-transparent text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {VOICE_LABEL[option]}
                </button>
              );
            })}
          </div>
        )}
      </div>
      {offlineError && (
        <p role="alert" className="text-xs text-red-700">
          {offlineError}
        </p>
      )}
    </div>
  );
}
