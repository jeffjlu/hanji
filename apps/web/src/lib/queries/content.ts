import { useQuery } from '@tanstack/react-query';
import type { CardDto, UnitDto } from '@hanji/schemas';
import { getManifest, getUnit } from '@/lib/api/client';

export const contentQueryKey = ['content'] as const;

/** Everything the session needs from the content API, in one place. */
export type ContentMap = {
  version: string;
  units: UnitDto[];
  /** Ordered by unit position, then card position. */
  cards: CardDto[];
  cardsById: Record<string, CardDto>;
};

/** Fetches the manifest, then every unit it lists, and joins them. */
export async function loadContent(): Promise<ContentMap> {
  const manifest = await getManifest();
  const units = [...manifest.units].sort((a, b) => a.position - b.position);
  const contents = await Promise.all(units.map((unit) => getUnit(unit.id)));
  const cards = contents.flatMap((content) => content.cards);

  return {
    version: manifest.contentVersion,
    units: units.map(({ cardCount: _cardCount, ...unit }) => unit),
    cards,
    cardsById: Object.fromEntries(cards.map((card) => [card.id, card])),
  };
}

export function useContent() {
  return useQuery({
    queryKey: contentQueryKey,
    queryFn: loadContent,
    // The API revalidates with ETag, so a stale read is cheap. Content rarely changes.
    staleTime: 5 * 60_000,
  });
}
