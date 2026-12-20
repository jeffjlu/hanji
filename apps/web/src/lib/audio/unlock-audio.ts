type AudioGlobals = {
  AudioContext?: typeof AudioContext;
  webkitAudioContext?: typeof AudioContext;
};

let shared: AudioContext | null = null;

/** The one AudioContext the app uses. Null where the browser has none (or refuses to make one). */
export function getAudioContext(): AudioContext | null {
  if (shared) return shared;
  const g = globalThis as AudioGlobals;
  const Ctor = g.AudioContext ?? g.webkitAudioContext;
  if (!Ctor) return null;
  try {
    shared = new Ctor();
  } catch {
    return null;
  }
  return shared;
}

/**
 * Call synchronously from a tap handler (Start session). iOS only lets audio
 * play after a user gesture has resumed a context and played something through it.
 * Never throws.
 */
export function unlockAudio(): void {
  const audio = getAudioContext();
  if (!audio) return;
  try {
    void audio.resume().catch(() => {});
    const source = audio.createBufferSource();
    source.buffer = audio.createBuffer(1, 1, 22050); // one silent sample
    source.connect(audio.destination);
    source.start(0);
  } catch {
    /* audio is optional in Phase 2 */
  }
}
