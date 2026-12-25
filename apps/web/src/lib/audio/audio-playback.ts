import { unlockAudio } from './unlock-audio';

export const VOICES = ['jf_alpha', 'jm_kumo'] as const;
export type AudioVoice = (typeof VOICES)[number];

let currentAudio: HTMLAudioElement | null = null;

export function stopAudio(): void {
  if (currentAudio) {
    currentAudio.pause();
    currentAudio.currentTime = 0;
    currentAudio = null;
  }
}

export type AudioEntryLike = {
  id: string;
  audioUrl?: string | null;
  audioUrls?: Record<string, string | undefined>;
  noAudioReason?: string | null;
};

export function resolveAudioUrl(
  entry: AudioEntryLike | null | undefined,
  preferredVoice: AudioVoice = 'jf_alpha'
): { url: string | null; voice: AudioVoice | null; availableVoices: AudioVoice[] } {
  if (!entry) return { url: null, voice: null, availableVoices: [] };

  const map = entry.audioUrls ?? {};
  const availableVoices = VOICES.filter((v) => Boolean(map[v]));

  if (map[preferredVoice]) {
    return { url: map[preferredVoice]!, voice: preferredVoice, availableVoices };
  }
  const fallbackVoice = availableVoices[0];
  if (fallbackVoice && map[fallbackVoice]) {
    return { url: map[fallbackVoice]!, voice: fallbackVoice, availableVoices };
  }
  if (entry.audioUrl) {
    return { url: entry.audioUrl, voice: null, availableVoices };
  }
  return { url: null, voice: null, availableVoices: [] };
}

export async function playAudioUrl(url: string): Promise<boolean> {
  if (!url || typeof Audio === 'undefined') return false;
  try {
    unlockAudio();
    stopAudio();
    const audio = new Audio(url);
    currentAudio = audio;
    await audio.play();
    return true;
  } catch {
    return false;
  }
}
