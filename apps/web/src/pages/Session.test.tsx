import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router';
import type {
  CardDto,
  SyncRequest,
  SyncResponse,
  UserCardState,
  UserSettings,
} from '@hanji/schemas';
import * as api from '@/lib/api/client';
import { StoreProvider } from '@/lib/store/store-context';
import { DAY, kanjiCards, unitOf, userCardState, wordCards } from '@/test/fixtures';
import { SyncProvider } from '@/lib/sync/sync-context';
import SessionPage from './Session';
import { openStore } from '@/lib/store';
import { stopAudio } from '@/lib/audio/audio-playback';

vi.mock('@/lib/api/client', () => ({
  getMe: vi.fn(),
  getManifest: vi.fn(),
  getUnit: vi.fn(),
  sync: vi.fn(),
}));

const NOW = new Date();
const mocked = vi.mocked(api);

type Setup = {
  cards: CardDto[];
  states?: UserCardState[];
  settings?: UserSettings;
  /** Answers every sync that carries events. The full pull is answered separately. */
  onSync?: (request: SyncRequest) => Promise<SyncResponse> | SyncResponse;
};

const ackAll = (request: SyncRequest): SyncResponse => ({
  accepted: request.events.map((event) => event.id),
  rejected: [],
  cardStates: [],
  serverSeq: request.events.length,
});

/** Events sent to the server, one array per request that carried any. */
let batches: SyncRequest['events'][] = [];

function renderSession({ cards, states = [], settings, onSync = ackAll }: Setup) {
  const userId = crypto.randomUUID();
  batches = [];
  const unit = unitOf(1, cards);
  mocked.getMe.mockResolvedValue({
    id: userId,
    email: 'learner@example.com',
    ...(settings ? { settings } : {}),
  });
  mocked.getManifest.mockResolvedValue({
    contentVersion: 'v1',
    units: [{ ...unit.unit, cardCount: cards.length }],
  });
  mocked.getUnit.mockResolvedValue(unit);
  mocked.sync.mockImplementation(async (request) => {
    if (request.events.length === 0) {
      return { accepted: [], rejected: [], cardStates: states, serverSeq: states.length };
    }
    batches.push(request.events);
    return onSync(request);
  });

  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <StoreProvider userId={userId}>
        <SyncProvider>
          <MemoryRouter initialEntries={['/app/session']}>
            <Routes>
              <Route path="/app/session" element={<SessionPage />} />
              <Route path="/app" element={<p>Home screen</p>} />
            </Routes>
          </MemoryRouter>
        </SyncProvider>
      </StoreProvider>
    </QueryClientProvider>
  );
  return { userId };
}

function setCoarsePointer(coarse: boolean) {
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({
      matches: coarse && query.includes('coarse'),
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }))
  );
}

async function continueToNext() {
  fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Continue' })).toBeNull());
}

async function dismissIntroIfPresent() {
  // Matches either an aria-labeled region or the button directly when InlineHint uses "Dismiss".
  const intro = screen.queryByRole('region', { name: 'New item introduction' });
  const introButton = intro
    ? within(intro).queryByRole('button', { name: /Got it/ })
    : screen.queryByRole('button', { name: /Got it/ });
  if (introButton) fireEvent.click(introButton);
}

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  stopAudio();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

// ---- helpers that read what is on screen ----

const prompt = () => document.querySelector<HTMLElement>('#question + p')!;
const waitForCard = async () => {
  await waitFor(() => {
    const hasIntro = screen.queryByRole('button', { name: /Got it/ });
    const hasPrompt = screen.queryByText(
      /What does this|What is this|What did you hear|Type the reading|Pick the reading/,
      {
        selector: '#question',
      }
    );
    expect(hasIntro || hasPrompt).toBeTruthy();
  });
  await dismissIntroIfPresent();
  return screen.findByText(
    /What does this|What is this|What did you hear|Type the reading|Pick the reading/,
    {
      selector: '#question',
    }
  );
};
const optionButtons = () =>
  within(screen.getByRole('group')).getAllByRole('button') as HTMLButtonElement[];
const kanjiGloss = () => `kanji ${prompt().textContent!.codePointAt(0)! - 0x4e00}`;
const wordGloss = () => `word ${prompt().textContent!.replace('語', '')}`;
const clickOption = (label: string) =>
  fireEvent.click(optionButtons().find((b) => b.textContent!.includes(label))!);

/** Answers the card on screen with the right or a wrong option, and returns its prompt. */
async function answerChoice(gloss: () => string, correct: boolean) {
  const shown = prompt().textContent!;
  const right = gloss();
  if (correct) clickOption(right);
  else fireEvent.click(optionButtons().find((b) => !b.textContent!.includes(right))!);
  await screen.findByRole('button', { name: 'Continue' });
  return shown;
}

const sentEvents = () => batches.flat();

describe('review session screen', () => {
  describe('card kinds', () => {
    it('shows a kanji with four meanings to choose from', async () => {
      renderSession({ cards: kanjiCards(6) });
      await waitForCard();

      expect(prompt().getAttribute('lang')).toBe('ja');
      expect(prompt().className).toContain('text-7xl');
      expect(screen.getByText('What does this kanji mean?')).toBeTruthy();
      expect(optionButtons()).toHaveLength(4);
      expect(optionButtons().some((b) => b.textContent!.includes(kanjiGloss()))).toBe(true);
      expect(screen.queryByLabelText('Reading in kana or romaji')).toBeNull();
    });

    it('shows a recognition word in large Japanese type with four meanings', async () => {
      const words = [0, 1, 2, 3, 4].map(wordCards);
      renderSession({ cards: words.map((w) => w.recognition) });
      await waitForCard();

      expect(prompt().getAttribute('lang')).toBe('ja');
      // 48 px or larger.
      expect(prompt().className).toContain('text-5xl');
      expect(optionButtons()).toHaveLength(4);
      expect(optionButtons().some((b) => b.textContent!.includes(wordGloss()))).toBe(true);
    });

    it('shows a disabled audio button when a word entry has no audio', async () => {
      const words = [0, 1, 2, 3, 4].map(wordCards);
      renderSession({ cards: words.map((w) => w.recognition) });
      await waitForCard();

      const btn = screen.getByRole('button', { name: 'Audio unavailable' }) as HTMLButtonElement;
      expect(btn.disabled).toBe(true);
    });

    it('shows the dictionary pitch contour in feedback when present and omits it when null', async () => {
      const withPitch: CardDto = {
        id: '00000000-0000-4000-8000-000000000101',
        kind: 'recognition',
        position: 0,
        entry: {
          id: '00000000-0000-4000-8000-000000000201',
          script: '卵',
          reading: 'たまご',
          gloss: ['egg'],
          pos: 'noun',
          freqRank: 1,
          pitchAccent: 2,
          pitchPattern: 'nakadaka',
        },
        kanji: null,
      };
      const withoutPitch: CardDto = {
        id: '00000000-0000-4000-8000-000000000102',
        kind: 'recognition',
        position: 1,
        entry: {
          id: '00000000-0000-4000-8000-000000000202',
          script: '水',
          reading: 'みず',
          gloss: ['water'],
          pos: 'noun',
          freqRank: 2,
          pitchAccent: null,
          pitchPattern: null,
        },
        kanji: null,
      };

      renderSession({ cards: [withPitch, withoutPitch] });
      await waitForCard();
      clickOption('egg');
      await screen.findByRole('button', { name: 'Continue' });
      expect(screen.getByText(/Middle-high pitch · audio may differ/)).toBeTruthy();
      expect(screen.getByText(/pitch rises after た and drops after ま/)).toBeTruthy();

      await continueToNext();
      await waitForCard();
      clickOption('water');
      await screen.findByRole('button', { name: 'Continue' });
      expect(screen.queryByText(/audio may differ/)).toBeNull();
    });

    describe('production', () => {
      const words = [0, 1, 2, 3, 4].map(wordCards);
      // Recognition cards already answered correctly, so only production cards are new.
      const known = words.map((w) =>
        userCardState(w.recognition, NOW, { due: new Date(NOW.getTime() + 30 * DAY).toISOString() })
      );
      const cards = words.flatMap((w) => [w.recognition, w.production]);

      it('asks for a typed reading on a fine pointer', async () => {
        setCoarsePointer(false);
        renderSession({ cards, states: known });
        await waitForCard();

        const input = screen.getByLabelText('Reading in kana or romaji') as HTMLInputElement;
        expect(screen.getByText('Type the reading')).toBeTruthy();
        expect(screen.queryByRole('group')).toBeNull();
        expect(document.activeElement).toBe(input);

        const n = prompt().textContent!.match(/word (\d)/)![1]!;
        fireEvent.change(input, { target: { value: words[Number(n)]!.production.entry!.reading } });
        fireEvent.submit(input.closest('form')!);

        expect(await screen.findByText('Correct')).toBeTruthy();
      });

      const ROMAJI: Record<string, string> = {
        あ: 'a',
        い: 'i',
        う: 'u',
        え: 'e',
        お: 'o',
      };
      const currentWord = () => words[Number(prompt().textContent!.match(/word (\d)/)![1])]!;

      it('accepts the reading typed in romaji', async () => {
        setCoarsePointer(false);
        renderSession({ cards, states: known });
        await waitForCard();

        const reading = currentWord().production.entry!.reading;
        const romaji = Array.from(reading)
          .map((ch) => ROMAJI[ch] ?? 'ka')
          .join(' ');
        fireEvent.change(screen.getByLabelText('Reading in kana or romaji'), {
          target: { value: romaji },
        });
        fireEvent.click(screen.getByRole('button', { name: 'Check' }));

        expect(await screen.findByText('Correct')).toBeTruthy();
      });

      it('marks a wrong reading and shows the right one, and will not check an empty box', async () => {
        setCoarsePointer(false);
        renderSession({ cards, states: known });
        await waitForCard();
        const check = screen.getByRole('button', { name: 'Check' }) as HTMLButtonElement;
        expect(check.disabled).toBe(true);

        const reading = currentWord().production.entry!.reading;
        fireEvent.change(screen.getByLabelText('Reading in kana or romaji'), {
          target: { value: 'xyz' },
        });
        fireEvent.click(check);

        expect(await screen.findByText('Not quite')).toBeTruthy();
        expect(
          (screen.getByText('Reading').nextSibling as HTMLElement).querySelector('[lang="ja"]')
            ?.textContent
        ).toBe(reading);
        expect(screen.getByText(/You typed/).textContent).toContain('xyz');
      });

      it("counts I don't know as wrong and shows the answer", async () => {
        setCoarsePointer(false);
        renderSession({ cards, states: known });
        await waitForCard();

        fireEvent.click(screen.getByRole('button', { name: "I don't know" }));

        expect(await screen.findByText('Not quite')).toBeTruthy();
        expect(screen.getByText('Reading')).toBeTruthy();
      });

      it('offers reading choices on a touch device, with no typing', async () => {
        setCoarsePointer(true);
        renderSession({ cards, states: known });
        await waitForCard();

        expect(screen.getByText('Pick the reading')).toBeTruthy();
        expect(screen.queryByLabelText('Reading in kana or romaji')).toBeNull();
        const options = optionButtons();
        expect(options).toHaveLength(4);

        const n = Number(prompt().textContent!.match(/word (\d)/)![1]);
        const reading = words[n]!.production.entry!.reading;
        fireEvent.click(options.find((b) => b.textContent!.includes(reading))!);
        expect(await screen.findByText('Correct')).toBeTruthy();
      });

      it('hides Play audio while answering a production card and shows it in feedback', async () => {
        const entry = {
          id: '00000000-0000-4000-8000-000000000002',
          script: '水',
          reading: 'みず',
          gloss: ['water'],
          pos: 'noun',
          freqRank: 1,
          audioUrl: '/audio/mizu-jf_alpha.opus',
          audioUrls: { jf_alpha: '/audio/mizu-jf_alpha.opus' },
        };
        const recognitionCard: CardDto = {
          id: '00000000-0000-4000-8000-000000000000',
          kind: 'recognition',
          position: 0,
          entry,
          kanji: null,
        };
        const productionCard: CardDto = {
          id: '00000000-0000-4000-8000-000000000001',
          kind: 'production',
          position: 1,
          entry,
          kanji: null,
        };

        renderSession({
          cards: [recognitionCard, productionCard],
          states: [
            userCardState(recognitionCard, NOW, {
              due: new Date(NOW.getTime() + 30 * DAY).toISOString(),
            }),
          ],
        });
        await waitForCard();

        expect(screen.queryByRole('button', { name: /Play audio/ })).toBeNull();

        const input = screen.queryByLabelText(/Reading in kana or romaji/);
        if (input) {
          fireEvent.change(input, { target: { value: 'みず' } });
          fireEvent.click(screen.getByRole('button', { name: 'Check' }));
        } else {
          clickOption('みず');
        }

        await screen.findByRole('button', { name: 'Continue' });
        expect(screen.getByRole('button', { name: /Play audio/ })).toBeTruthy();
      });
    });

    describe('listening', () => {
      it('hides the Japanese script while answering, shows audio, and reveals the word in feedback', async () => {
        const entry = {
          id: '00000000-0000-4000-8000-000000000002',
          script: '水',
          reading: 'みず',
          gloss: ['water'],
          pos: 'noun',
          freqRank: 1,
          audioUrl: '/audio/mizu-jf_alpha.opus',
          audioUrls: { jf_alpha: '/audio/mizu-jf_alpha.opus' },
        };
        const distractorEntries = ['火', '木', '金'].map((script, i) => ({
          id: `00000000-0000-4000-8000-00000000001${i}`,
          script,
          reading: `よみ${i}`,
          gloss: [`distractor ${i}`],
          pos: 'noun',
          freqRank: i + 2,
        }));
        const recognitionCard: CardDto = {
          id: '00000000-0000-4000-8000-000000000000',
          kind: 'recognition',
          position: 0,
          entry,
          kanji: null,
        };
        const listeningCard: CardDto = {
          id: '00000000-0000-4000-8000-000000000001',
          kind: 'listening',
          position: 1,
          entry,
          kanji: null,
        };
        const distractors: CardDto[] = distractorEntries.map((d, i) => ({
          id: `00000000-0000-4000-8000-00000000002${i}`,
          kind: 'recognition',
          position: i + 2,
          entry: d,
          kanji: null,
        }));

        renderSession({
          cards: [recognitionCard, listeningCard, ...distractors],
          states: [
            userCardState(recognitionCard, NOW, {
              due: new Date(NOW.getTime() + 30 * DAY).toISOString(),
            }),
            ...distractors.map((c) =>
              userCardState(c, NOW, {
                due: new Date(NOW.getTime() + 30 * DAY).toISOString(),
              })
            ),
          ],
        });
        await waitForCard();

        expect(screen.getByText('What did you hear?')).toBeTruthy();
        expect(screen.getByRole('button', { name: /Play audio/ })).toBeTruthy();
        expect(screen.queryByText('水')).toBeNull();
        expect(optionButtons()).toHaveLength(4);

        clickOption('water');
        expect(await screen.findByText('Correct')).toBeTruthy();
        expect(screen.getAllByText('水').length).toBeGreaterThanOrEqual(1);
        expect(screen.getByText('みず')).toBeTruthy();
      });
    });
  });

  describe('answering', () => {
    it('shows feedback with the answer, and moves focus to Continue', async () => {
      renderSession({ cards: kanjiCards(6) });
      await waitForCard();
      // New card: focus lands on the first option.
      expect(document.activeElement).toBe(optionButtons()[0]);

      clickOption(kanjiGloss());

      const statusText = await screen.findByText('Correct');
      const status = statusText.closest('[role="status"]') as HTMLElement;
      expect(status.getAttribute('aria-live')).toBe('polite');
      expect(within(status).getByText('Correct answer').closest('li')!.textContent).toContain(
        kanjiGloss()
      );
      await waitFor(() =>
        expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Continue' }))
      );
    });

    it('marks a wrong answer, offers no Easy button, and keeps the correct answer visible', async () => {
      renderSession({ cards: kanjiCards(6) });
      await waitForCard();
      const right = kanjiGloss();

      fireEvent.click(optionButtons().find((b) => !b.textContent!.includes(right))!);

      expect(await screen.findByText('Not quite')).toBeTruthy();
      expect(screen.queryByRole('button', { name: /Easy/ })).toBeNull();
      expect(screen.getByText('Correct answer').closest('li')!.textContent).toContain(right);
      expect(screen.getByText('Your answer')).toBeTruthy();
    });

    it('lets number keys pick an option', async () => {
      renderSession({ cards: kanjiCards(6) });
      await waitForCard();

      fireEvent.keyDown(window, { key: '2' });

      expect(await screen.findByRole('button', { name: 'Continue' })).toBeTruthy();
    });

    it('removes two wrong options on a hint, and then offers no Easy button', async () => {
      renderSession({ cards: kanjiCards(6) });
      await waitForCard();

      fireEvent.click(screen.getByRole('button', { name: /Hint/ }));

      expect(screen.getByText(/Two wrong options removed/)).toBeTruthy();
      expect(optionButtons().filter((b) => b.disabled)).toHaveLength(2);
      // Focus stays on the answer controls, not on a button that just vanished.
      expect(document.activeElement).toBe(optionButtons().find((b) => !b.disabled));

      clickOption(kanjiGloss());
      await screen.findByText('Correct');
      expect(screen.queryByRole('button', { name: /Easy/ })).toBeNull();
    });

    it('ends in the same session for a hint: the event is Hard and says a hint was used', async () => {
      renderSession({ cards: kanjiCards(1) });
      await waitForCard();
      fireEvent.click(screen.getByRole('button', { name: /Hint/ }));
      clickOption(kanjiGloss());
      await screen.findByText('Correct');
      await continueToNext();
      // One card, but a Hard answer is due again soon, so it comes back.
      await waitForCard();
      fireEvent.click(screen.getByRole('button', { name: 'End session' }));

      await screen.findByText('Session complete');
      await waitFor(() => expect(sentEvents().length).toBeGreaterThan(0));
      expect(sentEvents()[0]).toMatchObject({ rating: 2, hintUsed: true, correct: true });
    });
  });

  describe('events', () => {
    it('writes one event per card, and Easy changes its rating without adding another', async () => {
      renderSession({ cards: kanjiCards(5) });

      for (let i = 0; i < 5; i++) {
        await waitForCard();
        clickOption(kanjiGloss());
        fireEvent.click(await screen.findByRole('button', { name: /Easy/ }));
        await waitFor(() => expect(screen.queryByRole('button', { name: /Easy/ })).toBeNull());
        expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Continue' }));
        // Focus goes back to Continue once Easy has removed its own button.
        await waitFor(() =>
          expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Continue' }))
        );
        expect(screen.queryByRole('button', { name: /Easy/ })).toBeNull();
        await continueToNext();
      }

      await screen.findByText('Session complete');
      await waitFor(() => expect(sentEvents()).toHaveLength(5));
      expect(sentEvents().map((e) => e.rating)).toEqual([4, 4, 4, 4, 4]);
      expect(new Set(sentEvents().map((e) => e.id)).size).toBe(5);
    });

    it('brings a wrong card back in the same session', async () => {
      renderSession({ cards: kanjiCards(5) });

      const seen: string[] = [];
      let failed: string | null = null;
      for (let i = 0; i < 80 && !screen.queryByText('Session complete'); i++) {
        await waitFor(() => {
          const hasIntro = screen.queryByRole('button', { name: /Got it/ });
          const hasPrompt = screen.queryByText(
            /What does this|What is this|Type the reading|Pick the reading/,
            { selector: '#question' }
          );
          const isComplete = screen.queryByText('Session complete');
          expect(hasIntro || hasPrompt || isComplete).toBeTruthy();
        });
        if (screen.queryByText('Session complete')) break;
        await dismissIntroIfPresent();
        const glyph = prompt().textContent!;
        seen.push(glyph);
        const wrong = failed === null;
        if (wrong) failed = glyph;
        await answerChoice(kanjiGloss, !wrong);
        await continueToNext();
      }

      await screen.findByText('Session complete');
      expect(seen.filter((g) => g === failed).length).toBeGreaterThanOrEqual(2);
      // Every presentation was an event; none were lost or doubled.
      await waitFor(() => expect(sentEvents()).toHaveLength(seen.length));
    }, 15_000);
  });

  describe('finishing', () => {
    async function finishAll() {
      for (let i = 0; i < 80 && !screen.queryByText('Session complete'); i++) {
        await waitFor(() => {
          const hasIntro = screen.queryByRole('button', { name: /Got it/ });
          const hasPrompt = screen.queryByText(
            /What does this|What is this|Type the reading|Pick the reading/,
            { selector: '#question' }
          );
          const isComplete = screen.queryByText('Session complete');
          expect(hasIntro || hasPrompt || isComplete).toBeTruthy();
        });
        if (screen.queryByText('Session complete')) break;
        await dismissIntroIfPresent();
        await answerChoice(kanjiGloss, true);
        await continueToNext();
      }
      await screen.findByText('Session complete');
    }

    it('shows reviewed, accuracy and new cards, and saves the reviews', async () => {
      const { userId } = renderSession({
        cards: kanjiCards(3),
        onSync: (request) => ({ ...ackAll(request), serverSeq: 99 }),
      });
      await finishAll();

      await waitFor(() => expect(screen.queryByText('Saving your reviews…')).toBeNull());
      expect(screen.getByText('Accuracy').nextElementSibling?.textContent).toBe('100%');
      expect(screen.getByText('New cards').nextElementSibling?.textContent).toBe('3');
      fireEvent.click(screen.getByRole('button', { name: 'Back to Today' }));
      expect(await screen.findByText('Home screen')).toBeTruthy();
      // The cache moved on to the server's cursor, so Home sees the new state.
      const store = await openStore(userId);
      expect(await store.getMeta('sinceSeq')).toBe(99);
      store.close();
    }, 15_000);

    it('keeps the events when saving fails, and a retry sends the same ones once', async () => {
      let calls = 0;
      renderSession({
        cards: kanjiCards(3),
        onSync: (request) => {
          calls += 1;
          if (calls === 1) throw new Error('offline');
          return ackAll(request);
        },
      });
      await finishAll();

      const failure = await screen.findByRole('alert');
      expect(failure.textContent).toContain("We couldn't save your reviews");

      fireEvent.click(within(failure).getByRole('button', { name: 'Try again' }));
      await waitFor(() => expect(batches).toHaveLength(2));
      expect(batches[1]).toEqual(batches[0]);
      expect(new Set(batches[1]!.map((e) => e.id)).size).toBe(batches[1]!.length);
    });

    it('warns before the page closes while reviews are unsaved', async () => {
      renderSession({ cards: kanjiCards(3) });
      await waitForCard();
      clickOption(kanjiGloss());
      await screen.findByRole('button', { name: 'Continue' });

      await waitFor(() => {
        const event = new Event('beforeunload', { cancelable: true });
        window.dispatchEvent(event);
        expect(event.defaultPrevented).toBe(true);
      });
    });

    it('does not warn when nothing is waiting to be saved', async () => {
      renderSession({ cards: kanjiCards(3) });
      await waitForCard();

      const event = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(false);
    });

    it('can end early: the answered card is saved and counted', async () => {
      renderSession({ cards: kanjiCards(4) });
      await waitForCard();
      clickOption(kanjiGloss());
      await screen.findByRole('button', { name: 'Continue' });

      fireEvent.click(screen.getByRole('button', { name: 'End session' }));

      await screen.findByText('Session complete');
      expect(screen.getByText('Cards reviewed').nextElementSibling?.textContent).toBe('1');
      await waitFor(() => expect(sentEvents()).toHaveLength(1));
    });
  });

  describe('when there is nothing to show', () => {
    it('explains an empty session and links home', async () => {
      const cards = kanjiCards(3);
      const states = cards.map((card) =>
        userCardState(card, NOW, { due: new Date(NOW.getTime() + 5 * DAY).toISOString() })
      );
      renderSession({ cards, states });

      expect(await screen.findByText('Nothing to review')).toBeTruthy();
      expect(
        screen
          .getAllByRole('status')
          .some((el) => /Nothing is due right now|limit/.test(el.textContent ?? ''))
      ).toBe(true);
      expect(screen.getByRole('button', { name: 'Back to Today' })).toBeTruthy();
      fireEvent.click(screen.getByRole('button', { name: 'Back to Today' }));
      expect(await screen.findByText('Home screen')).toBeTruthy();
      expect(mocked.sync.mock.calls.filter(([r]) => r.events.length > 0)).toHaveLength(0);
    });

    it('shows an error with a retry when the content cannot load', async () => {
      mocked.getManifest.mockRejectedValueOnce(new Error('Network down'));
      mocked.sync.mockResolvedValue({ accepted: [], rejected: [], cardStates: [], serverSeq: 0 });
      const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      render(
        <QueryClientProvider client={queryClient}>
          <StoreProvider userId={crypto.randomUUID()}>
            <SyncProvider>
              <MemoryRouter>
                <SessionPage />
              </MemoryRouter>
            </SyncProvider>
          </StoreProvider>
        </QueryClientProvider>
      );

      const alert = await screen.findByRole('alert');
      expect(alert.textContent).toContain('Network down');
      expect(within(alert).getByRole('button', { name: 'Try again' })).toBeTruthy();
    });

    it('shows a loading state first', async () => {
      mocked.getManifest.mockReturnValue(new Promise(() => {}));
      mocked.sync.mockReturnValue(new Promise(() => {}));
      const queryClient = new QueryClient();
      render(
        <QueryClientProvider client={queryClient}>
          <StoreProvider userId={crypto.randomUUID()}>
            <SyncProvider>
              <MemoryRouter>
                <SessionPage />
              </MemoryRouter>
            </SyncProvider>
          </StoreProvider>
        </QueryClientProvider>
      );
      await screen.findByText('Loading your session');
    });
  });
});
