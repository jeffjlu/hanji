const UNIT_TITLE_OVERRIDES: Record<string, string> = {
  'basics-and-greetings': 'Basics and greetings',
  directions: 'Directions',
  'food-and-ordering': 'Food and ordering',
  'health-and-emergencies': 'Health and emergencies',
  lodging: 'Lodging',
  'numbers-prices-time': 'Numbers, prices and time',
  'shopping-and-money': 'Shopping and money',
  transit: 'Transit',
};

export function formatUnitTitle(slug: string, fallbackTitle: string): string {
  const override = UNIT_TITLE_OVERRIDES[slug];
  if (override) return override;
  const trimmed = fallbackTitle.trim();
  if (!trimmed) return fallbackTitle;
  return trimmed.charAt(0).toUpperCase() + trimmed.slice(1).toLowerCase();
}
