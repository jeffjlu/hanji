import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { AudioButton } from './AudioButton';
import { stopAudio } from '@/lib/audio/audio-playback';

const playMock = vi.fn().mockResolvedValue(undefined);
const pauseMock = vi.fn();

class FakeAudio {
  src: string;
  currentTime = 0;
  constructor(src: string) {
    this.src = src;
  }
  play = () => playMock(this.src);
  pause = () => pauseMock(this.src);
  addEventListener = vi.fn();
  removeEventListener = vi.fn();
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal('Audio', FakeAudio);
});

afterEach(() => {
  stopAudio();
  cleanup();
  vi.unstubAllGlobals();
});

describe('AudioButton', () => {
  it('renders a disabled button when the entry has no audio', () => {
    render(
      <AudioButton
        entry={{
          id: '11111111-1111-1111-1111-111111111111',
          audioUrl: null,
          audioUrls: {},
          noAudioReason: 'missing_audio_backend:jf_alpha,jm_kumo',
        }}
      />
    );

    const button = screen.getByRole('button', { name: 'Audio unavailable' }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    expect(button.getAttribute('aria-disabled')).toBe('true');
  });

  it('plays audio on click and switches between Female and Male voices', async () => {
    render(
      <AudioButton
        entry={{
          id: '11111111-1111-1111-1111-111111111111',
          audioUrl: '/audio/water_jf_alpha.mp3',
          audioUrls: {
            jf_alpha: '/audio/water_jf_alpha.mp3',
            jm_kumo: '/audio/water_jm_kumo.mp3',
          },
        }}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /Play audio/ }));
    await waitFor(() => expect(playMock).toHaveBeenCalledWith('/audio/water_jf_alpha.mp3'));

    fireEvent.click(screen.getByRole('button', { name: 'Male' }));
    fireEvent.click(screen.getByRole('button', { name: /Play audio/ }));
    await waitFor(() => expect(playMock).toHaveBeenLastCalledWith('/audio/water_jm_kumo.mp3'));
  });

  it('plays on shortcut A outside inputs, and ignores A inside an input', async () => {
    render(
      <div>
        <input aria-label="Reading" />
        <AudioButton
          entry={{
            id: '11111111-1111-1111-1111-111111111111',
            audioUrl: '/audio/water_jf_alpha.mp3',
            audioUrls: { jf_alpha: '/audio/water_jf_alpha.mp3' },
          }}
        />
      </div>
    );

    const input = screen.getByLabelText('Reading');
    fireEvent.keyDown(input, { key: 'a' });
    expect(playMock).not.toHaveBeenCalled();

    fireEvent.keyDown(window, { key: 'a' });
    await waitFor(() => expect(playMock).toHaveBeenCalledWith('/audio/water_jf_alpha.mp3'));
  });

  it('ignores shortcut A when enableShortcut is false', () => {
    render(
      <AudioButton
        enableShortcut={false}
        entry={{
          id: '11111111-1111-1111-1111-111111111111',
          audioUrl: '/audio/water_jf_alpha.ogg',
          audioUrls: { jf_alpha: '/audio/water_jf_alpha.ogg' },
        }}
      />
    );

    fireEvent.keyDown(window, { key: 'a' });
    expect(playMock).not.toHaveBeenCalled();
  });
});
