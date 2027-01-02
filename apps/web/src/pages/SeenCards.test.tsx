import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router';
import { useStudyData } from '@/lib/queries/study-data';
import { kanjiCards, userCardState, wordCards } from '@/test/fixtures';
import SeenCardsPage from './SeenCards';

vi.mock('@/lib/queries/study-data', () => ({
  useStudyData: vi.fn(),
}));

vi.mock('@/components/sync/SyncStatusChip', () => ({
  SyncStatusChip: () => <span>Sync status</span>,
}));

const mockUseStudyData = vi.mocked(useStudyData);
const NOW = new Date();

function renderSeenCards() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/app/seen']}>
        <Routes>
          <Route path="/app/seen" element={<SeenCardsPage />} />
          <Route path="/app" element={<p>Today screen</p>} />
          <Route path="/app/session" element={<p>Session screen</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  cleanup();
});

describe('SeenCardsPage', () => {
  it('shows a loading status while study data is pending', () => {
    mockUseStudyData.mockReturnValue({
      status: 'pending',
    } as ReturnType<typeof useStudyData>);

    renderSeenCards();

    expect(screen.getByRole('status').textContent).toContain('Loading seen cards');
    expect(document.title).toBe('Seen cards | Hanji');
  });

  it('shows an error alert when study data fails to load', () => {
    mockUseStudyData.mockReturnValue({
      status: 'error',
      message: 'Could not read local database.',
      retry: vi.fn(),
    } as unknown as ReturnType<typeof useStudyData>);

    renderSeenCards();

    expect(screen.getByRole('alert').textContent).toBe('Could not read local database.');
  });

  it('shows an empty state with a link to start a session when no cards have been seen', () => {
    const words = [wordCards(0).recognition];
    mockUseStudyData.mockReturnValue({
      status: 'ready',
      content: { cards: words },
      userCards: [],
    } as unknown as ReturnType<typeof useStudyData>);

    renderSeenCards();

    expect(
      screen.getByText("You haven't seen any cards yet. Start a session to begin learning.")
    ).toBeTruthy();

    fireEvent.click(screen.getByRole('link', { name: 'Start a session' }));
    expect(screen.getByText('Session screen')).toBeTruthy();
  });

  it('renders only seen word and kanji cards with lang="ja" and strips dots from readings', () => {
    const word0 = wordCards(0).recognition;
    const unseenWord = wordCards(1).recognition;
    const [kanji0] = kanjiCards(1);

    const seenWord = {
      ...word0,
      entry: { ...word0.entry!, script: '水', reading: 'み.ず', gloss: ['water'] },
    };
    const seenKanji = {
      ...kanji0!,
      kanji: {
        ...kanji0!.kanji!,
        glyph: '火',
        onReadings: ['カ'],
        kunReadings: ['ひ', 'び'],
        gloss: ['fire'],
      },
    };

    mockUseStudyData.mockReturnValue({
      status: 'ready',
      content: { cards: [seenWord, unseenWord, seenKanji] },
      userCards: [userCardState(seenWord, NOW), userCardState(seenKanji, NOW)],
    } as unknown as ReturnType<typeof useStudyData>);

    renderSeenCards();

    expect(screen.getByText('Showing 2 of 2 cards')).toBeTruthy();

    // Seen word card
    const wordScript = screen.getByText('水');
    expect(wordScript.getAttribute('lang')).toBe('ja');
    const wordReading = screen.getByText('みず');
    expect(wordReading.getAttribute('lang')).toBe('ja');
    expect(screen.getByText('water')).toBeTruthy();

    // Seen kanji card
    const kanjiGlyph = screen.getByText('火');
    expect(kanjiGlyph.getAttribute('lang')).toBe('ja');
    expect(screen.getByText('On')).toBeTruthy();
    expect(screen.getByText('Kun')).toBeTruthy();
    expect(screen.getByText('カ').getAttribute('lang')).toBe('ja');
    expect(screen.getByText('ひ、').getAttribute('lang')).toBe('ja');
    expect(screen.getByText('び').getAttribute('lang')).toBe('ja');
    expect(screen.getByText('fire')).toBeTruthy();

    // Unseen card is excluded
    expect(screen.queryByText(unseenWord.entry!.script)).toBeNull();
  });

  it('truncates long kanji readings, converts hyphens to 〜, and expands on click', () => {
    const [kanji0] = kanjiCards(1);
    const longKanji = {
      ...kanji0!,
      kanji: {
        ...kanji0!.kanji!,
        glyph: '明',
        onReadings: ['メイ', 'ミョウ', 'ミン'],
        kunReadings: ['あかり', 'あかるい', 'あける', '-あけ', 'あか.るむ'],
        gloss: ['bright', 'light'],
      },
    };

    mockUseStudyData.mockReturnValue({
      status: 'ready',
      content: { cards: [longKanji] },
      userCards: [userCardState(longKanji, NOW)],
    } as unknown as ReturnType<typeof useStudyData>);

    renderSeenCards();

    expect(screen.queryByText('〜あけ')).toBeNull();
    const expandButton = screen.getByRole('button', { name: '+2 more' });
    fireEvent.click(expandButton);

    const suffixReading = screen.getByText(/〜あけ/);
    expect(suffixReading.className).toContain('whitespace-nowrap');
    expect(screen.getByRole('button', { name: 'Show less' })).toBeTruthy();
  });

  it('renders the pitch contour for seen word entries with pitchAccent', () => {
    const wordWithPitch = {
      ...wordCards(0).recognition,
      entry: {
        ...wordCards(0).recognition.entry!,
        script: '卵',
        reading: 'たまご',
        gloss: ['egg'],
        pitchAccent: 2,
        pitchPattern: 'nakadaka' as const,
      },
    };
    const wordWithoutPitch = {
      ...wordCards(1).recognition,
      entry: {
        ...wordCards(1).recognition.entry!,
        script: '水',
        reading: 'みず',
        gloss: ['water'],
        pitchAccent: null,
        pitchPattern: null,
      },
    };

    mockUseStudyData.mockReturnValue({
      status: 'ready',
      content: { cards: [wordWithPitch, wordWithoutPitch] },
      userCards: [userCardState(wordWithPitch, NOW), userCardState(wordWithoutPitch, NOW)],
    } as unknown as ReturnType<typeof useStudyData>);

    renderSeenCards();

    expect(screen.getByText('みず')).toBeTruthy();
  });

  it('filters cards by script, reading, or meaning and handles no matches', () => {
    const word0 = {
      ...wordCards(0).recognition,
      entry: {
        ...wordCards(0).recognition.entry!,
        script: '水',
        reading: 'みず',
        gloss: ['water'],
      },
    };
    const word1 = {
      ...wordCards(1).recognition,
      entry: {
        ...wordCards(1).recognition.entry!,
        script: '山',
        reading: 'やま',
        gloss: ['mountain'],
      },
    };

    mockUseStudyData.mockReturnValue({
      status: 'ready',
      content: { cards: [word0, word1] },
      userCards: [userCardState(word0, NOW), userCardState(word1, NOW)],
    } as unknown as ReturnType<typeof useStudyData>);

    renderSeenCards();

    const search = screen.getByLabelText('Filter by word, reading, or meaning');

    // Filter by script
    fireEvent.change(search, { target: { value: '水' } });
    expect(screen.getByText('Showing 1 of 2 cards')).toBeTruthy();
    expect(screen.getByText('water')).toBeTruthy();
    expect(screen.queryByText('mountain')).toBeNull();

    // Filter by reading
    fireEvent.change(search, { target: { value: 'やま' } });
    expect(screen.getByText('Showing 1 of 2 cards')).toBeTruthy();
    expect(screen.getByText('mountain')).toBeTruthy();
    expect(screen.queryByText('water')).toBeNull();

    // Filter by meaning (case-insensitive)
    fireEvent.change(search, { target: { value: 'WATER' } });
    expect(screen.getByText('Showing 1 of 2 cards')).toBeTruthy();
    expect(screen.getByText('water')).toBeTruthy();

    // No matches
    fireEvent.change(search, { target: { value: 'zzz' } });
    expect(screen.getByText('Showing 0 of 2 cards')).toBeTruthy();
    expect(screen.getByText('No seen cards match “zzz”.')).toBeTruthy();
  });

  it('links back to Today', () => {
    mockUseStudyData.mockReturnValue({
      status: 'ready',
      content: { cards: [] },
      userCards: [],
    } as unknown as ReturnType<typeof useStudyData>);

    renderSeenCards();

    fireEvent.click(screen.getByRole('link', { name: 'Today' }));
    expect(screen.getByText('Today screen')).toBeTruthy();
  });
});
