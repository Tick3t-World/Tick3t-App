import type { AppNotification, NotifPrefs, NotificationType } from '@/types';

export const DEFAULT_NOTIF_PREFS: NotifPrefs = {
  events: true,
  resale: true,
  transfers: true,
  marketing: false,
};

export const TYPE_TO_PREF: Record<NotificationType, keyof NotifPrefs | null> = {
  account: null,
  offer_update: 'resale',
  event_reminder:        'events',
  saved_almost_sold_out: 'events',
  offer_received:        'resale',
  listing_sold:          'resale',
  transfer_received:     'transfers',
};

/**
 * Restore notification preferences persisted by AppContext.
 *
 * Keep this defensive because AsyncStorage may contain an older or corrupt
 * value after an app update. Missing fields retain their defaults, while
 * explicitly stored booleans (including false) survive an app restart.
 */
export function restoreNotifPrefs(raw: string | null): NotifPrefs {
  if (!raw) return { ...DEFAULT_NOTIF_PREFS };

  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ...DEFAULT_NOTIF_PREFS };
    }

    const stored = parsed as Partial<Record<keyof NotifPrefs, unknown>>;
    return {
      events: typeof stored.events === 'boolean' ? stored.events : DEFAULT_NOTIF_PREFS.events,
      resale: typeof stored.resale === 'boolean' ? stored.resale : DEFAULT_NOTIF_PREFS.resale,
      transfers: typeof stored.transfers === 'boolean' ? stored.transfers : DEFAULT_NOTIF_PREFS.transfers,
      marketing: typeof stored.marketing === 'boolean' ? stored.marketing : DEFAULT_NOTIF_PREFS.marketing,
    };
  } catch {
    return { ...DEFAULT_NOTIF_PREFS };
  }
}

export function getUnreadNotificationCount(
  notifications: AppNotification[],
  notifPrefs: NotifPrefs,
  pendingDismissedIds: ReadonlySet<string> = new Set(),
): number {
  return notifications.filter(
    n => !n.read
      && (TYPE_TO_PREF[n.type] === null || notifPrefs[TYPE_TO_PREF[n.type]!] !== false)
      && !pendingDismissedIds.has(n.id),
  ).length;
}
export type ServerNotice = {
  id: string; type: string; title: string; body: string; createdAt: string;
  readAt: string | null; dataJson?: { eventId?: string; ticketId?: string } | null;
};

export function normalizeNotice(row: ServerNotice): AppNotification {
  const type: NotificationType = row.type === 'ticket_transferred' ? 'transfer_received'
    : row.type === 'event_published' ? 'event_reminder'
    : row.type === 'offer_accepted' || row.type === 'offer_rejected' ? 'offer_update'
    : Object.prototype.hasOwnProperty.call(TYPE_TO_PREF, row.type) ? row.type as NotificationType : 'account';
  const data = row.dataJson;
  const deepLink = data?.ticketId ? '/ticket/' + encodeURIComponent(data.ticketId)
    : data?.eventId ? '/event/' + encodeURIComponent(data.eventId) : undefined;
  return { id: row.id, type, title: row.title, body: row.body, timestamp: row.createdAt, read: !!row.readAt, deepLink };
}

export function notificationBatches(ids: unknown[]) {
  const selected = [...new Set(ids.filter((id): id is string =>
    typeof id === 'string' && id.length > 0 && id.length <= 128))];
  const groups: string[][] = [];
  for (let i = 0; i < selected.length; i += 100) groups.push(selected.slice(i, i + 100));
  return groups;
}
