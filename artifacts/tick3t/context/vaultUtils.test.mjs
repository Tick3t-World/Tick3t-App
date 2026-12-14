import test from 'node:test';
import assert from 'node:assert/strict';
import {
  resaleEstimate,
  canResellVaultCategory,
  normalizeVaultCategory,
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

const listing = { currency: 'USD', resalePrice: 12.50, resaleEstimate: { platformFeeAmount: 0.63, recipientAmount: 11.87 } };

test('Vault uses the server split when the fee rounds up by half a cent', () => {
  assert.deepEqual(resaleEstimate(listing), listing.resaleEstimate);
});

test('Vault never invents a split when a fee or supported currency is missing', () => {
  assert.equal(resaleEstimate({ ...listing, resaleEstimate: null }), null);
  assert.equal(resaleEstimate({ ...listing, currency: 'EUR' }), null);
});

test('Vault rejects stale and negative fee estimates', () => {
  assert.equal(resaleEstimate({ ...listing, resalePrice: 20 }), null);
  assert.equal(resaleEstimate({ ...listing, resaleEstimate: { platformFeeAmount: -1, recipientAmount: 13.50 } }), null);
});
