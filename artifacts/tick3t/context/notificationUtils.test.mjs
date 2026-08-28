import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getUnreadNotificationCount,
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