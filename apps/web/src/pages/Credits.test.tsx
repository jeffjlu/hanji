import { render, screen } from '@testing-library/react';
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
        expect(screen.getByRole('heading', { name: source.name })).toBeTruthy();
        expect(screen.getByText(source.version)).toBeTruthy();
        expect(screen.getByText(source.date)).toBeTruthy();
        expect(screen.getByText(source.licence)).toBeTruthy();
        expect(screen.getByText(source.attribution)).toBeTruthy();
      } else {
        expect(screen.getByRole('heading', { name: source.id })).toBeTruthy();
        expect(screen.getByText(source.description)).toBeTruthy();
      }
    }
  });
});
