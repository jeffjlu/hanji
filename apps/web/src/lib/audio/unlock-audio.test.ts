import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

function fakeContext() {
  const source = { buffer: null as unknown, connect: vi.fn(), start: vi.fn() };
  const instance = {
    destination: {},
    resume: vi.fn(async () => {}),
    createBuffer: vi.fn(() => ({ silent: true })),
    createBufferSource: vi.fn(() => source),
  };
  const Ctor = vi.fn(function () {
    return instance;
  });
  return { Ctor, instance, source };
}

beforeEach(() => vi.resetModules()); // the module keeps one shared context
afterEach(() => vi.unstubAllGlobals());

const load = () => import('./unlock-audio');

describe('unlockAudio', () => {
  it('does not throw where there is no AudioContext', async () => {
    vi.stubGlobal('AudioContext', undefined);
    const { unlockAudio, getAudioContext } = await load();
    expect(() => unlockAudio()).not.toThrow();
    expect(getAudioContext()).toBeNull();
  });

  it('falls back to webkitAudioContext', async () => {
    const { Ctor } = fakeContext();
    vi.stubGlobal('AudioContext', undefined);
    vi.stubGlobal('webkitAudioContext', Ctor);
    const { getAudioContext } = await load();
    expect(getAudioContext()).not.toBeNull();
  });

  it('resumes the context and plays one silent sample', async () => {
    const { Ctor, instance, source } = fakeContext();
    vi.stubGlobal('AudioContext', Ctor);
    const { unlockAudio } = await load();

    unlockAudio();

    expect(instance.resume).toHaveBeenCalled();
    expect(instance.createBuffer).toHaveBeenCalledWith(1, 1, 22050);
    expect(source.connect).toHaveBeenCalledWith(instance.destination);
    expect(source.start).toHaveBeenCalledWith(0);
  });

  it('shares one context across taps', async () => {
    const { Ctor } = fakeContext();
    vi.stubGlobal('AudioContext', Ctor);
    const { unlockAudio } = await load();
    unlockAudio();
    unlockAudio();
    expect(Ctor).toHaveBeenCalledTimes(1);
  });

  it('survives a constructor that throws, and a resume that rejects', async () => {
    vi.stubGlobal(
      'AudioContext',
      vi.fn(function () {
        throw new Error('blocked');
      })
    );
    expect(() => void (async () => (await load()).unlockAudio())()).not.toThrow();

    vi.resetModules();
    const { Ctor, instance } = fakeContext();
    instance.resume.mockRejectedValue(new Error('suspended'));
    vi.stubGlobal('AudioContext', Ctor);
    const { unlockAudio } = await load();
    expect(() => unlockAudio()).not.toThrow();
    await Promise.resolve();
  });
});
