import type { AppNotification, NotifPrefs, NotificationType } from '@/types';

export const TYPE_TO_PREF: Record<NotificationType, keyof NotifPrefs> = {
  event_reminder:        'events',
  saved_almost_sold_out: 'events',
  offer_received:        'resale',
  listing_sold:          'resale',
  transfer_received:     'transfers',
};

export function getUnreadNotificationCount(
  notifications: AppNotification[],
  notifPrefs: NotifPrefs,
  pendingDismissedIds: ReadonlySet<string> = new Set(),
): number {
  return notifications.filter(
    n => !n.read
      && notifPrefs[TYPE_TO_PREF[n.type]] !== false
      && !pendingDismissedIds.has(n.id),
  ).length;
}