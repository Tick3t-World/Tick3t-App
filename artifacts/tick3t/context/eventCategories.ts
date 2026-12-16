export const categoryLabels = {
  music: 'Music Festival',
  arts: 'Art & Culture',
  tech: 'Tech & Networking',
  sports: 'Sports',
  food: 'Food & Drink',
  business: 'Business',
  education: 'Education',
  charity: 'Charity',
  other: 'Other',
} as const;

export type CatalogCategory = typeof categoryLabels[keyof typeof categoryLabels];

export function categoryLabel(slug?: string | null): CatalogCategory {
  return slug && Object.prototype.hasOwnProperty.call(categoryLabels, slug)
    ? categoryLabels[slug as keyof typeof categoryLabels] : 'Other';
}

export function categoryTiles<T extends string>(events: { category: T; image?: string }[]) {
  const tiles = new Map<T, { label: T; count: number; image?: string }>();
  for (const event of events) {
    const tile = tiles.get(event.category) ?? { label: event.category, count: 0, image: undefined };
    tile.count++;
    tile.image ||= event.image;
    tiles.set(event.category, tile);
  }
  return Array.from(tiles.values()).sort((a, b) => b.count - a.count);
}
