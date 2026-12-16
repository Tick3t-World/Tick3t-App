import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, AppState } from 'react-native';
import DeviceStorage from '@react-native-async-storage/async-storage';
import { useInfiniteQuery } from '@tanstack/react-query';
import { authenticatedGet, authenticatedRequest } from './AuthContext';
import { normalizeNotice, notificationBatches, type ServerNotice } from './notificationUtils';

const path = '/users/me/notifications';
type Page = { notifications: ServerNotice[]; unreadCount: number; page: number; hasMore: boolean };

async function batch(expectedAccount: string, action: 'read' | 'dismiss', ids: string[]) {
  for (const group of notificationBatches(ids)) {
    await authenticatedRequest(path + '/batch', { expectedAccount, action, ids: group });
  }
}

// Only migrate the previous account-scoped cache. Never attribute guest data
// to the next user, or remove a legacy entry before the server acknowledges it.
async function migrateDismissals(account: string) {
  const slot = 'tick3t.scoped.v1.account.' + encodeURIComponent(account) + '.tick3t.notifications.dismissedIds';
  const raw = await DeviceStorage.getItem(slot);
  if (!raw) return;
  let ids: unknown;
  try { ids = JSON.parse(raw); } catch { return; }
  if (!Array.isArray(ids)) return;
  await batch(account, 'dismiss', ids);
  await DeviceStorage.removeItem(slot);
}

export function useNotificationInbox(account?: string) {
  const migrated = useRef(false);
  const [saving, setSaving] = useState<Set<string>>(new Set());
  const [pending, setPendingDismissedIds] = useState<Set<string>>(new Set());
  const query = useInfiniteQuery({
    queryKey: ['notification-inbox', account], enabled: !!account,
    initialPageParam: 1, retry: false, gcTime: 0,
    queryFn: async ({ pageParam }) => {
      if (account && !migrated.current) {
        await migrateDismissals(account);
        migrated.current = true;
      }
      return authenticatedGet<Page>(path + '?limit=100&page=' + pageParam);
    },
    getNextPageParam: page => page.hasMore ? page.page + 1 : undefined,
  });
  const { refetch } = query;
  const refreshNotifications = useCallback(() => {
    if (account) void refetch();
  }, [account, refetch]);
  useEffect(() => {
    if (!account) return;
    const listener = AppState.addEventListener('change', state => { if (state === 'active') refreshNotifications(); });
    const timer = setInterval(() => { if (AppState.currentState === 'active') refreshNotifications(); }, 60000);
    return () => { listener.remove(); clearInterval(timer); };
  }, [account, refreshNotifications]);

  const rows = useMemo(() => [...new Map(query.data?.pages.flatMap(page =>
    page.notifications.map(row => [row.id, normalizeNotice(row)] as const))).values()], [query.data]);
  const update = useCallback(async (action: 'read' | 'dismiss', ids: string[]) => {
    if (!account || !ids.length) return;
    const selected = new Set(ids);
    if (action === 'dismiss') setSaving(previous => new Set([...previous, ...selected]));
    try {
      await batch(account, action, ids);
    } catch {
      Alert.alert('Notification update unconfirmed', 'Check your connection and refresh the inbox.');
    } finally {
      await refetch();
      if (action === 'dismiss') setSaving(previous => new Set([...previous].filter(id => !selected.has(id))));
    }
  }, [account, refetch]);
  const hiddenUnread = rows.filter(n => !n.read && (pending.has(n.id) || saving.has(n.id))).length;
  return {
    notifications: rows.filter(n => !saving.has(n.id)),
    unreadCount: Math.max(0, (query.data?.pages[0]?.unreadCount ?? 0) - hiddenUnread),
    notificationStatus: query.isError ? 'error' as const : query.isPending ? 'loading' as const : 'ready' as const,
    moreNotifications: !!query.hasNextPage,
    loadOlderNotifications: () => { if (!query.isFetching) void query.fetchNextPage(); },
    refreshNotifications, setPendingDismissedIds,
    markAllRead: () => void update('read', rows.filter(row => !row.read).map(row => row.id)),
    markNotifRead: (id: string) => void update('read', [id]),
    dismissNotifications: (ids: string[]) => void update('dismiss', ids),
  };
}
