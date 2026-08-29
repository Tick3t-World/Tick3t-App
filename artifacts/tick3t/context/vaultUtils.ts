import type { VaultItemCategory } from '@/types';

export function normalizeVaultCategory(category?: VaultItemCategory): VaultItemCategory {
  return category ?? 'concert';
}

export function canResellVaultCategory(category?: VaultItemCategory): boolean {
  const normalized = normalizeVaultCategory(category);
  return normalized === 'concert' || normalized === 'username';
}

export function calculateResaleProceeds(resalePrice: number, quantity: number, feeRate = 0.05): number {
  return Math.round(resalePrice * quantity * (1 - feeRate) * 100) / 100;
}

export function calculateBalanceAfterWithdrawal(balance: number, amount: number): number {
  if (!Number.isFinite(amount) || amount <= 0) throw new Error('Enter a valid withdrawal amount.');
  if (amount > balance) throw new Error('Withdrawal amount exceeds your available balance.');
  return Math.round((balance - amount) * 100) / 100;
}

export function prepareVaultHydration<T extends { id: string }>(
  storedItems: T[] | null,
  seedItems: T[],
  seedMigrationComplete: boolean,
): { items: T[]; shouldPersist: boolean } {
  if (storedItems === null) return { items: seedItems, shouldPersist: true };
  if (seedMigrationComplete) return { items: storedItems, shouldPersist: false };

  const storedIds = new Set(storedItems.map(item => item.id));
  return {
    items: [...storedItems, ...seedItems.filter(item => !storedIds.has(item.id))],
    shouldPersist: true,
  };
}