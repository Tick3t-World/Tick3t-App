import type { VaultItemCategory } from '@/types';

export function normalizeVaultCategory(category?: VaultItemCategory): VaultItemCategory {
  return category ?? 'concert';
}

export function canResellVaultCategory(category?: VaultItemCategory): boolean {
  const normalized = normalizeVaultCategory(category);
  return normalized === 'concert' || normalized === 'username';
}

export function resaleEstimate(listing: {
  resalePrice: number;
  currency?: string;
  resaleEstimate?: { platformFeeAmount: number; recipientAmount: number } | null;
}) {
  const estimate = listing.resaleEstimate;
  if (!estimate || listing.currency !== 'USD') return null;
  const { platformFeeAmount, recipientAmount } = estimate;
  const amounts = [platformFeeAmount, recipientAmount, listing.resalePrice];
  if (!amounts.every(value => Number.isFinite(value) && value >= 0 && Number(value.toFixed(2)) === value)) return null;
  return Math.round(platformFeeAmount * 100) + Math.round(recipientAmount * 100) === Math.round(listing.resalePrice * 100)
    ? estimate : null;
}
