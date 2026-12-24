import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getUnreadNotificationCount,
  notificationBatches, normalizeNotice,
  restoreNotifPrefs,
} from './notificationUtils.ts';

const notifications = [
  { id: 'event-1', type: 'event_reminder', read: false },
  { id: 'event-2', type: 'saved_almost_sold_out', read: false },
  { id: 'resale-1', type: 'offer_received', read: false },
  { id: 'resale-2', type: 'listing_sold', read: true },
  { id: 'transfer-1', type: 'transfer_received', read: true },
];

const defaultPrefs = {
  events: true,
  resale: true,
  transfers: true,
  marketing: false,
};

test('disabling a notification preference removes its unread notifications from the badge count', () => {
  assert.equal(getUnreadNotificationCount(notifications, defaultPrefs), 3);
  assert.equal(
    getUnreadNotificationCount(notifications, { ...defaultPrefs, resale: false }),
    2,
  );
});

test('re-enabling a notification preference restores its unread notifications to the badge count', () => {
  const resaleDisabled = { ...defaultPrefs, resale: false };
  assert.equal(getUnreadNotificationCount(notifications, resaleDisabled), 2);
  assert.equal(
    getUnreadNotificationCount(notifications, { ...resaleDisabled, resale: true }),
    3,
  );
});

test('restoring Profile notification preferences after restart keeps resale out of the badge', () => {
  const persistedPrefs = JSON.stringify({ ...defaultPrefs, resale: false });
  const restoredPrefs = restoreNotifPrefs(persistedPrefs);

  assert.equal(restoredPrefs.resale, false);
  assert.equal(getUnreadNotificationCount(notifications, restoredPrefs), 2);
});

test('restoring malformed notification preferences falls back to safe defaults', () => {
  const restoredPrefs = restoreNotifPrefs('{not valid json');

  assert.deepEqual(restoredPrefs, defaultPrefs);
});
test('server notices have safe presentation and preserve ticket and event destinations', () => {
  const row = { id: 'n', title: 'A', body: 'B', createdAt: '2026-12-13', readAt: null };
  for (const type of ['ticket_purchased', 'organizer_verified', 'payout_processed', 'scan_flagged', 'future_type', '__proto__']) {
    const item = normalizeNotice({ ...row, type });
    assert.equal(item.type, 'account');
    assert.equal(getUnreadNotificationCount([item], defaultPrefs), 1);
  }
  const offers = ['offer_accepted', 'offer_rejected'].map(type => normalizeNotice({ ...row, type }));
  assert.equal(getUnreadNotificationCount(offers, { ...defaultPrefs, resale: false }), 0);
  assert.equal(normalizeNotice({ ...row, type: 'ticket_transferred', dataJson: { ticketId: 'a/b' } }).deepLink, '/ticket/a%2Fb');
  assert.equal(normalizeNotice({ ...row, type: 'event_published', dataJson: { eventId: 'ev' } }).deepLink, '/event/ev');
});

test('legacy and current dismissal selections are deduplicated and sent in bounded batches', () => {
  const ids = Array.from({ length: 201 }, (_, i) => 'id' + i);
  const batches = notificationBatches([...ids, ...ids, null, '', 123, 'x'.repeat(129)]);
  assert.deepEqual(batches.map(batch => batch.length), [100, 100, 1]);
  assert.deepEqual(batches.flat(), ids);
});
