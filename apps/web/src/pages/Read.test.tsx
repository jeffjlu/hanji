import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TextDocDto } from '@hanji/schemas';
import { useContent } from '@/lib/queries/content';
import { useStore } from '@/lib/store/store-context';
import ReadPage from './Read';

vi.mock('@/lib/queries/content', () => ({
  useContent: vi.fn(),
}));

vi.mock('@/lib/store/store-context', () => ({
  useStore: vi.fn(),
}));

vi.mock('@/components/sync/SyncStatusChip', () => ({
  SyncStatusChip: () => <span>Sync status</span>,
}));

const mockUseContent = vi.mocked(useContent);
const mockUseStore = vi.mocked(useStore);

function makeText(
  overrides: Partial<TextDocDto> & Pick<TextDocDto, 'id' | 'slug' | 'titleJa' | 'titleEn'>
): TextDocDto {
  return {
    unitSlug: 'travel-basics',
    sentences: [
      {
        id: 's1',
        tokens: [{ surface: '駅', reading: 'えき', gloss: 'station', entryId: 'entry-station' }],
      },
    ],
    machineDrafted: true,
    pipelineCoverageCount: 1,
    wordCount: 1,
    ...overrides,
  };
}

function renderRead(texts?: readonly TextDocDto[]) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/app/read']}>
        <Routes>
          <Route path="/app/read" element={<ReadPage texts={texts} />} />
          <Route path="/app/read/:id" element={<p>Reader screen</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

describe('ReadPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUseStore.mockReturnValue({
      readUserCards: vi.fn().mockResolvedValue([]),
    } as unknown as ReturnType<typeof useStore>);
    mockUseContent.mockReturnValue({
      data: {
        version: 'v1',
        units: [],
        cards: [],
        cardsById: {},
      },
      isError: false,
      error: null,
      refetch: vi.fn(),
    });
  });

  afterEach(() => {
    cleanup();
  });

  it('shows the empty state when no texts are provided', async () => {
    renderRead([]);

    expect(await screen.findByText('No graded stories yet')).toBeTruthy();
  });

  it('sorts texts descending by known-word coverage and shows Machine-drafted labels', async () => {
    const readUserCards = vi.fn().mockResolvedValue([{ cardId: 'card-1' }, { cardId: 'card-2' }]);
    mockUseStore.mockReturnValue({ readUserCards } as unknown as ReturnType<typeof useStore>);
    mockUseContent.mockReturnValue({
      data: {
        version: 'v1',
        units: [],
        cards: [],
        cardsById: {
          'card-1': {
            id: 'card-1',
            kind: 'recognition',
            position: 0,
            entry: {
              id: 'e1',
              script: '水',
              reading: 'みず',
              gloss: ['water'],
              pos: 'noun',
              freqRank: 1,
            },
            kanji: null,
          },
          'card-2': {
            id: 'card-2',
            kind: 'recognition',
            position: 1,
            entry: {
              id: 'e2',
              script: '駅',
              reading: 'えき',
              gloss: ['station'],
              pos: 'noun',
              freqRank: 2,
            },
            kanji: null,
          },
        },
      },
      isError: false,
      error: null,
      refetch: vi.fn(),
    });

    const lowCoverage = makeText({
      id: '00000000-0000-0000-0000-000000000001',
      slug: 'low',
      titleJa: '低い話',
      titleEn: 'Low coverage story',
      sentences: [
        {
          id: 's1',
          tokens: [
            { surface: '水', entryId: 'e1' },
            { surface: '電車', entryId: 'e3' },
          ],
        },
      ],
      wordCount: 2,
    });

    const highCoverage = makeText({
      id: '00000000-0000-0000-0000-000000000002',
      slug: 'high',
      titleJa: '高い話',
      titleEn: 'High coverage story',
      sentences: [
        {
          id: 's1',
          tokens: [
            { surface: '水', entryId: 'e1' },
            { surface: '駅', entryId: 'e2' },
          ],
        },
      ],
      wordCount: 2,
    });

    renderRead([lowCoverage, highCoverage]);

    await waitFor(() => {
      const items = screen.getAllByRole('listitem');
      expect(items).toHaveLength(2);
      expect(items[0]?.textContent).toContain('High coverage story');
      expect(items[0]?.textContent).toContain('100%');
      expect(items[0]?.textContent).toContain('Machine-drafted');
      expect(items[1]?.textContent).toContain('Low coverage story');
      expect(items[1]?.textContent).toContain('50%');
      expect(items[1]?.textContent).toContain('stretch read');
    });

    expect(screen.getByText('高い話').getAttribute('lang')).toBe('ja');
  });

  it('shows an error alert when loading progress fails', async () => {
    mockUseStore.mockReturnValue({
      readUserCards: vi.fn().mockRejectedValue(new Error('Store failed')),
    } as unknown as ReturnType<typeof useStore>);

    renderRead([]);

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Store failed');
  });

  it('shows an error alert when content fails to load', async () => {
    mockUseContent.mockReturnValue({
      data: undefined,
      isError: true,
      error: new Error('Connect once to download your lessons.'),
      refetch: vi.fn(),
    });

    renderRead([]);

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Connect once to download your lessons.');
  });
});
