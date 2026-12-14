export type ListingPage<T> = { listings: T[]; pagination: { totalPages: number } };

export async function collectListings<T extends { id: string }>(
  load: (page: number) => Promise<ListingPage<T>>, signal: AbortSignal,
) {
  const records = new Map<string, T>();
  for (let page = 1; ; page++) {
    if (signal.aborted) throw new Error('Cancelled');
    const result = await load(page);
    if (signal.aborted) throw new Error('Cancelled');
    const pages = result?.pagination?.totalPages;
    if (!Array.isArray(result?.listings) || !Number.isSafeInteger(pages) || pages < 0 ||
        (page < pages && !result.listings.length)) throw new Error('Invalid marketplace response');
    for (const listing of result.listings) {
      if (!listing?.id) throw new Error('Invalid listing');
      records.set(listing.id, listing);
    }
    if (page >= pages) return [...records.values()];
  }
}

export function verifiedSellerCount(rows: { sellerId?: string; sellerVerified: boolean }[]) {
  return new Set(rows.filter(row => row.sellerVerified && row.sellerId).map(row => row.sellerId)).size;
}

type ListingWindow = { expiresAt?: string | null; eventStartsAt?: string | null };

export function listingDeadline(row: ListingWindow) {
  return Math.min(row.expiresAt ? Date.parse(row.expiresAt) : Infinity,
    row.eventStartsAt ? Date.parse(row.eventStartsAt) : Infinity);
}

export function availableListings<T extends ListingWindow>(rows: T[], now: number) {
  return rows.filter(row => listingDeadline(row) > now);
}

export function suggestedOffer(price: number, percentage: 85 | 90 | 95) {
  const cents = Math.round(price * 100);
  return (Math.max(1, Math.round(cents * percentage / 100)) / 100).toFixed(2);
}

export function validOffer(value: string) {
  return /^\d+(?:\.\d{1,2})?$/.test(value.trim()) && Number(value) >= 0.01 && Number(value) <= 99999999.99;
}
