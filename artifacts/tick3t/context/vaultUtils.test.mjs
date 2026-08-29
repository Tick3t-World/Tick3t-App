import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateBalanceAfterWithdrawal,
  calculateResaleProceeds,
  canResellVaultCategory,
  normalizeVaultCategory,
  prepareVaultHydration,
} from './vaultUtils.ts';

test('legacy Vault items default to concert tickets', () => {
  assert.equal(normalizeVaultCategory(undefined), 'concert');
});

test('only concert tickets and usernames can be resold', () => {
  assert.equal(canResellVaultCategory('concert'), true);
  assert.equal(canResellVaultCategory('username'), true);
  assert.equal(canResellVaultCategory('badge'), false);
  assert.equal(canResellVaultCategory('course'), false);
  assert.equal(canResellVaultCategory('giftcard'), false);
  assert.equal(canResellVaultCategory('membership'), false);
});

test('resale proceeds deduct the five percent platform fee', () => {
  assert.equal(calculateResaleProceeds(100, 2), 190);
});

test('withdrawals reduce balance and reject invalid amounts', () => {
  assert.equal(calculateBalanceAfterWithdrawal(420, 20), 400);
  assert.throws(() => calculateBalanceAfterWithdrawal(100, 101), /exceeds/);
  assert.throws(() => calculateBalanceAfterWithdrawal(100, 0), /valid/);
});

test('seed migration runs once and does not resurrect a removed item', () => {
  const seeds = [{ id: 'ticket' }, { id: 'badge' }];
  const firstHydration = prepareVaultHydration([{ id: 'ticket' }], seeds, false);
  assert.deepEqual(firstHydration.items, seeds);
  assert.equal(firstHydration.shouldPersist, true);

  const afterRemoval = firstHydration.items.filter(item => item.id !== 'ticket');
  const reload = prepareVaultHydration(afterRemoval, seeds, true);
  assert.deepEqual(reload.items, [{ id: 'badge' }]);
  assert.equal(reload.shouldPersist, false);
});