import { test } from 'node:test';
import assert from 'node:assert/strict';
import { availableListings, collectListings, verifiedSellerCount } from './marketplaceData.ts';

test('paged listings deduplicate listings and count distinct verified sellers', async () => {
  const row = { id: 'one', sellerId: 'a', sellerVerified: true };
  const rows = await collectListings(async page => ({
    pagination: { totalPages: 2 }, listings: page === 1 ? [row] : [row, { ...row, id: 'two' },
      { id: 'three', sellerVerified: false, sellerId: 'b' }],
  }), new AbortController().signal);
  assert.equal(rows.length, 3);
  assert.equal(verifiedSellerCount(rows), 1);
});

test('a failed, malformed or cancelled page never becomes an empty or partial catalog', async () => {
  const controller = new AbortController();
  const load = fn => collectListings(fn, controller.signal);
  await assert.rejects(load(async page => {
    if (page === 2) throw new Error('Offline');
    return { listings: [{ id: 'one' }], pagination: { totalPages: 2 } };
  }), /Offline/);
  await assert.rejects(load(async () => ({ listings: [] })), /Invalid/);
  const empty = { listings: [], pagination: { totalPages: 0 } };
  assert.deepEqual(await load(async () => empty), []);
  await assert.rejects(load(async () => { controller.abort(); return empty; }), /Cancelled/);
});

test('open catalog drops listings at expiry or event start, including after resume', () => {
  const rows = [
    { id: 1, expiresAt: new Date(1000).toISOString() },
    { id: 2, expiresAt: null, eventStartsAt: new Date(2000).toISOString() },
    { id: 3, expiresAt: 'invalid' },
    { id: 4, expiresAt: new Date(9000).toISOString(), eventStartsAt: new Date(1000).toISOString() },
  ];
  assert.deepEqual(availableListings(rows, 999).map(row => row.id), [1, 2, 4]);
  assert.deepEqual(availableListings(rows, 1000).map(row => row.id), [2]);
  assert.deepEqual(availableListings(rows, 8000), []);
});
