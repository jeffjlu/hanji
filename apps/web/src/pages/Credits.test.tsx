import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import seed from '../../../../packages/db/seed/seed.json';
import Credits from './Credits';

type HandWrittenSource = {
  id: string;
  kind: 'hand-written';
  author: string;
  description: string;
};

type DatasetSource = {
  id: string;
  kind: 'dataset';
  name: string;
  version: string;
  date: string;
  licence: string;
  url: string;
  attribution: string;
};

type SeedSource = HandWrittenSource | DatasetSource;

const sources = (seed.sources ?? []) as SeedSource[];

describe('Credits page', () => {
  it('renders every source entry from seed.json', () => {
    render(
      <MemoryRouter>
        <Credits />
      </MemoryRouter>
    );

    expect(screen.getByRole('heading', { name: /credits & attribution/i })).toBeTruthy();

    for (const source of sources) {
      if (source.kind === 'dataset') {
        const heading = screen.getByRole('heading', { name: source.name });
        const card = heading.closest('article');
        expect(card).toBeTruthy();
        const scope = within(card!);
        expect(scope.getAllByText(source.version).length).toBeGreaterThan(0);
        expect(scope.getAllByText(source.date).length).toBeGreaterThan(0);
        expect(scope.getByText(source.licence)).toBeTruthy();
        expect(scope.getByText(source.attribution)).toBeTruthy();
      } else {
        const heading = screen.getByRole('heading', { name: source.id });
        const card = heading.closest('article');
        expect(card).toBeTruthy();
        expect(within(card!).getByText(source.description)).toBeTruthy();
      }
    }
  });
});
