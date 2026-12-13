import { collectListings, type ListingPage } from './marketplaceData';
import { categoryLabel } from '@/context/eventCategories';
import { TICK3T_API_URL } from '@/constants/api';
import { Alert, Platform } from "react-native";
import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { useAuth, authenticatedGet, authenticatedRequest, uploadProfileBanner } from './AuthContext';
import DeviceStorage from '@react-native-async-storage/async-storage';
import { Event, PurchasedTicket, User, AppNotification, NotifPrefs } from '@/types';
import { DEFAULT_NOTIF_PREFS, getUnreadNotificationCount } from './notificationUtils';
import { clearCheckoutKey, durableCheckoutKey } from '@/components/retailCheckoutKey';

const NOTIF_DISMISSED_KEY = 'tick3t.notifications.dismissedIds';

export type EventCategory = import('./eventCategories').CatalogCategory | 'Username';

export type MarketplaceListing = {
  expiresAt?: string | null;
  eventStartsAt?: string | null;
  createdAt?: string;
  id: string;
  eventId: string;
  eventTitle: string;
  eventDate: string;
  eventTime?: string;
  eventLocation: string;
  city?: string;
  eventImage: string;
  eventCategory: EventCategory;
  tierName: string;
  originalPrice: number;
  resalePrice: number;
  currency?: string;
  sandboxResaleEligible?: boolean;
  seller: string;
  sellerVerified: boolean;
  sellerId?: string;
  quantity: number;
  listed: string;
  timeLeft?: string;
  views?: number;
  ticketsSold?: number;
  totalTickets?: number;
  description?: string;
  ticketId?: string; // vault ticket this was listed from (user listings only)
  vaultCategory?: PurchasedTicket['category'];
  vaultAsset?: Pick<PurchasedTicket, 'description' | 'issuer' | 'expiresAt' | 'serialNumber' | 'isNFT' | 'keyCode'>;
};

type PayoutReceipt = {
  id: string; currency: string; amount: string; status: string; requestedAt: string; requestKey: string | null;
};
type Balance = { requestKey: string; available: number; earned: number; pending: number; currency: string };

// ── Context interface ─────────────────────────────────────────────────────────

type Organizer = { id: string; name: string | null; verified: boolean; followerCount: number };

interface AppContextValue {
  events: Event[];
  discoveryStatus: 'loading' | 'ready' | 'error';
  retryDiscovery: () => void;
  tickets: PurchasedTicket[];
  user: User | null;
  marketplace: MarketplaceListing[];
  marketplaceStatus: 'loading' | 'ready' | 'error';
  listedTicketIds: Set<string>;
  followedOrganizers: Set<string>;
  organizers: Organizer[];
  connectedSocials: Record<string, string>;
  primarySocial: string | null;
  setPrimarySocial: (platform: string | null) => void;
  joinedWaitlist: Set<string>;
  watchlist: Set<string>;
  connectSocial: (platform: string, handle: string) => Promise<void>;
  disconnectSocial: (platform: string) => void;
  toggleWaitlist: (eventId: string) => Promise<void>;
  toggleWatchlist: (eventId: string) => Promise<void>;
  getWaitlistCount: (eventId: string) => number | undefined;
  refreshVault: () => Promise<void>;
  purchaseTicket: (event: Event, tierId: string, quantity: number) => Promise<PurchasedTicket>;
  refreshMarketplace: () => void;
  syncMarketplace: () => void;
  vaultFailed: boolean;
  getTicketById: (id: string) => PurchasedTicket | undefined;
  getEventById: (id: string) => Event | undefined;
  getOrganizerEvents: (organizerId: string) => Event[];
  updateUser: (u: Partial<User>) => Promise<void>;
  updateBanner: (file: { uri: string; mimeType?: string; fileName?: string | null } | null) => Promise<void>;
  addMarketplaceListing: (ticket: PurchasedTicket, resalePrice: number) => Promise<void>;
  cancelListing: (listingId: string) => Promise<void>;
  transferTicket: (ticketId: string, recipientEmail: string) => Promise<void>;
  toggleFollowOrganizer: (organizerId: string) => Promise<void>;
  // Notifications
  notifications: AppNotification[];
  unreadCount: number;
  markAllRead: () => void;
  markNotifRead: (id: string) => void;
  dismissNotif: (id: string) => void;
  dismissAllNotifs: () => void;
  notifPrefs: NotifPrefs;
  setNotifPrefs: (prefs: Partial<NotifPrefs>) => void;
  setPendingDismissedIds: (ids: Set<string>) => void;
  resaleBalance: number;
  vaultBalanceHydrated: boolean;
  balanceFailed: boolean;
  refreshBalance: () => void;
  earned: number | undefined;
  pending: number | undefined;
  recentPayouts: PayoutReceipt[];
  withdrawResaleFunds: (amount: number, payoutDetails: string) => Promise<PayoutReceipt>;
}

const AppContext = createContext<AppContextValue | null>(null);

// ── Provider ──────────────────────────────────────────────────────────────────

export function AppProvider({ children }: { children: React.ReactNode }) {
  const {user, isLoading} = useAuth();
  if (isLoading) return null;
  return <AccountAppProvider key={user ? 'account:'+user.id : 'guest'} identity={user}>{children}</AccountAppProvider>;
}

function AccountAppProvider({ children, identity }: { children: React.ReactNode; identity: ReturnType<typeof useAuth>['user'] }) {
  const prefix = 'tick3t.scoped.v1.' + (identity ? 'account.' + encodeURIComponent(identity.id) : 'guest') + '.';
  const AsyncStorage = React.useMemo(() => ({
    getItem: (key: string) => DeviceStorage.getItem(prefix + key),
    setItem: (key: string, value: string) => DeviceStorage.setItem(prefix + key, value),
    multiSet: (pairs: [string,string][]) => DeviceStorage.multiSet(pairs.map(([key,value]) => [prefix+key,value] as [string,string])),
  }), [prefix]);
  const [discoveryStatus, setDiscoveryStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [discoveryRevision, setDiscoveryRevision] = useState(0);
  const [events, setEvents] = useState<Event[]>([]);
  useEffect(() => {
    const controller = new AbortController();
    setDiscoveryStatus('loading');
    async function loadEvents() {
      const all: Event[] = [];
      for (let page=1; ;page++) {
        const response = await fetch(TICK3T_API_URL + '/events?limit=100&page='+page, {signal:controller.signal});
        if (!response.ok) throw new Error('Event discovery unavailable');
        const result = await response.json() as {events: Array<Omit<Partial<Event>,'category'> & {id:string; title:string; category:string}>; pagination:{totalPages:number}};
        for (const row of result.events) {
          all.push({...row, category:categoryLabel(row.category), date:row.date ?? '',time:row.time ?? '',location:row.location ?? '',fullAddress:row.fullAddress ?? '',image:row.image ?? '',description:row.description ?? '',organizer:row.organizer ?? '',isVerifiedOrganizer:!!row.isVerifiedOrganizer,price:Number(row.price ?? 0),attendees:Number(row.attendees ?? 0),available:Number(row.available ?? 0),total:Number(row.total ?? 0),tags:row.tags ?? [],amenities:row.amenities ?? [],tiers:(row.tiers ?? []).map(t=>({...t,price:Number(t.price)}))});
        }
        if (page >= result.pagination.totalPages) break;
      }
      if (!controller.signal.aborted) {
        setEvents(all);
        setDiscoveryStatus('ready');
      }
    }
    loadEvents().catch(() => { if (!controller.signal.aborted) setDiscoveryStatus('error'); });
    return () => controller.abort();
  }, [discoveryRevision]);
  const [tickets, setTickets] = useState<PurchasedTicket[]>([]);
  const [balanceRevision, setBalanceRevision] = useState(0);
  const [marketSnapshot, setMarketSnapshot] = useState<{
    owner?: string; revision: number; status: 'ready' | 'error'; rows: MarketplaceListing[]; ids: Set<string>;
  }>();
  const [marketSync, setMarketSync] = useState(0);
  const syncMarketplace = useCallback(() => setMarketSync(current => current + 1), []);
  const [vaultFailed, setVaultFailed] = useState(false);
  const vaultRequest = React.useRef(0);
  const [marketplaceRevision, setMarketplaceRevision] = useState(0);
  const snapshot = marketSnapshot?.owner === identity?.id && marketSnapshot?.revision === marketplaceRevision
    ? marketSnapshot : undefined;
  const marketplaceStatus = snapshot?.status ?? 'loading';
  const marketplace = snapshot?.rows ?? [];
  const listedTicketIds = snapshot?.ids ?? new Set<string>();
  const [organizers, setOrganizers] = useState<Organizer[]>([]);
  const followedOrganizers = new Set(organizers.map(organizer => organizer.id));
  const [connectedSocials, setConnectedSocials] = useState<Record<string, string>>({});
  const [primarySocial, setPrimarySocialState] = useState<string | null>(null);
  const [joinedWaitlist, setJoinedWaitlist] = useState<Set<string>>(new Set());
  const [watchlist, setWatchlist] = useState<Set<string>>(new Set());
  const [waitlistCounts, setWaitlistCounts] = useState<Record<string, number>>({});
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [dismissedNotifIds, setDismissedNotifIds] = useState<Set<string>>(new Set());
  const [notifPrefs, setNotifPrefsState] = useState<NotifPrefs>(DEFAULT_NOTIF_PREFS);
  // IDs optimistically hidden during the undo window in NotificationCenter
  const [pendingDismissedIds, setPendingDismissedIds] = useState<Set<string>>(new Set());
  const [balanceResult, setBalanceResult] = useState<{ revision: number; data?: Balance; payouts?: PayoutReceipt[] }>();
  const payoutBusy = React.useRef(false);
  const balance = balanceResult?.revision === balanceRevision ? balanceResult.data : undefined;
  const balanceFailed = balanceResult?.revision === balanceRevision && !balance;
  const vaultBalanceHydrated = Boolean(balance);
  const resaleBalance = balance?.available ?? 0;
  const refreshBalance = useCallback(() => setBalanceRevision(current => current + 1), []);
  const [user, setUser] = useState<User>({
    id: identity?.id ?? 'guest',
    name: identity?.name ?? 'Guest User',
    email: identity?.email ?? '',
    role: 'user',
    isVerified: false,
  });

  const loadVault = useCallback(async () => {
    const owned: PurchasedTicket[] = [];
    for (let page = 1; ; page++) {
      const result = await authenticatedGet<{
        tickets: Array<Omit<Partial<PurchasedTicket>, 'status'> & {
          id: string; vaultStatus: PurchasedTicket['status']; status: string; purchasePrice?: number;
        }>;
        pagination: { totalPages: number };
      }>('/tickets/vault?limit=100&page=' + page);
      for (const row of result.tickets) {
        if (row.status === 'transferred') continue;
        owned.push({
          ...row, admissionStatus: row.status, status: row.vaultStatus, quantity: 1, totalPaid: row.purchasePrice ?? 0,
          keyCode: '', eventId: row.eventId ?? '', eventTitle: row.eventTitle ?? '',
          eventDate: row.eventDate ?? '', eventTime: row.eventTime ?? '', eventLocation: row.eventLocation ?? '',
          eventImage: row.eventImage ?? '', tierName: row.tierName ?? '', tierPrice: row.tierPrice ?? 0,
          purchasedAt: row.purchasedAt ?? '', holderName: row.holderName ?? '', isNFT: !!row.isNFT,
        });
      }
      if (page >= result.pagination.totalPages) return owned;
    }
  }, []);

  const refreshVault = useCallback(async () => {
    const request = ++vaultRequest.current;
    try {
      const rows = await loadVault();
      if (request === vaultRequest.current) {
        setTickets(rows);
        setVaultFailed(false);
      }
    } catch (error) {
      if (request === vaultRequest.current) setVaultFailed(true);
      throw error;
    }
  }, [loadVault]);

  useEffect(() => {
    if (!identity) return;
    let active = true;
    void refreshVault().catch(() => {});
    authenticatedGet<{ notifications: Array<{
      id: string; type: string; title: string; body: string; createdAt: string;
      readAt: string | null; dataJson?: { eventId?: string; ticketId?: string };
    }> }>('/users/me/notifications?limit=100').then(result => {
      if (!active) return;
      setNotifications(result.notifications.map(row => ({
        id: row.id, type: row.type === 'ticket_transferred' ? 'transfer_received' : row.type === 'event_published' ? 'event_reminder' : row.type,
        title: row.title, body: row.body, timestamp: row.createdAt, read: Boolean(row.readAt),
        deepLink: row.dataJson?.eventId ? '/event/' + row.dataJson.eventId : undefined,
      } as AppNotification)));
    }).catch(() => {});
    authenticatedGet<Organizer[]>('/users/me/following')
      .then(rows => { if (active) setOrganizers(rows); })
      .catch(() => {});
    authenticatedGet<string[]>('/users/me/saved-events')
      .then(ids => { if (active) setWatchlist(new Set(ids)); })
      .catch(() => {});
    authenticatedGet<{ eventId: string }[]>('/events/waitlist')
      .then(entries => { if (active) setJoinedWaitlist(new Set(entries.map(entry => entry.eventId))); })
      .catch(() => {});
    authenticatedGet<{ profile?: {
      displayName?: string; bannerUrl?: string; notificationPreferences?: Partial<NotifPrefs>;
      socialHandles?: Record<string, string>; primarySocial?: string;
    }; emailVerifiedAt?: string; role?: { role: string } }>('/users/me')
      .then(account => {
        if (!active) return;
        setConnectedSocials(account.profile?.socialHandles ?? {});
        setPrimarySocialState(account.profile?.primarySocial ?? null);
        setNotifPrefsState({ ...DEFAULT_NOTIF_PREFS, ...account.profile?.notificationPreferences });
        setUser(current => ({
          ...current, name: account.profile?.displayName || current.name, bannerImage: account.profile?.bannerUrl,
          isVerified: !!account.emailVerifiedAt, role: account.role?.role === 'organizer' ? 'organizer' : 'user',
        }));
      }).catch(() => {});
    return () => { active = false; };
  }, [identity?.id, refreshVault]);

  useEffect(() => {
    if (!identity) return;
    let active = true;
    authenticatedGet<{ balance: Balance; payouts: PayoutReceipt[] }>('/account/payouts')
      .then(({ balance: data, payouts }) => {
        if (!/^[a-f0-9]{64}$/.test(data.requestKey) || data.currency !== 'USD' ||
            ![data.available, data.earned, data.pending].every(Number.isFinite) || !Array.isArray(payouts)) {
          throw new Error('Invalid account balance');
        }
        if (active) setBalanceResult({ revision: balanceRevision, data, payouts });
      })
      .catch(() => { if (active) setBalanceResult({ revision: balanceRevision }); });
    return () => { active = false; };
  }, [identity?.id, balanceRevision]);

  useEffect(() => {
    const marketController = new AbortController();
    (async () => {
      type Row = Omit<Partial<MarketplaceListing>, 'eventCategory'> & { id: string; eventCategory?: string; eventCity?: string };
      const rows = await collectListings<Row>(async page => {
        const response = await fetch(TICK3T_API_URL + '/marketplace?limit=100&page=' + page, { signal: marketController.signal });
        if (!response.ok) throw new Error('Marketplace unavailable');
        return response.json() as Promise<ListingPage<Row>>;
      }, marketController.signal);
      const ids = new Set<string>();
      const listings = rows.map((row): MarketplaceListing => {
        const own = !!identity && row.sellerId === identity.id;
        if (own && row.ticketId) ids.add(row.ticketId);
        if (!row.eventId || !row.eventTitle || !row.sellerId || row.resalePrice == null || row.originalPrice == null ||
            !Number.isFinite(Number(row.resalePrice)) || !Number.isFinite(Number(row.originalPrice))) throw new Error('Incomplete listing');
        return { ...row, eventId: row.eventId, eventTitle: row.eventTitle, eventDate: row.eventDate ?? '',
          eventLocation: row.eventLocation ?? '', city: row.eventCity ?? undefined, eventImage: row.eventImage ?? '',
          eventCategory: categoryLabel(row.eventCategory), tierName: row.tierName ?? '', originalPrice: Number(row.originalPrice),
          resalePrice: Number(row.resalePrice), seller: row.seller || 'Seller', sellerVerified: row.sellerVerified === true,
          quantity: row.quantity ?? 1, listed: row.listed ? new Date(row.listed).toLocaleDateString() : '',
          ticketId: own ? row.ticketId : undefined };
      });
      if (!marketController.signal.aborted) setMarketSnapshot({ owner: identity?.id, revision: marketplaceRevision, status: 'ready', rows: listings, ids });
    })().catch(() => {
      if (!marketController.signal.aborted) setMarketSnapshot({ owner: identity?.id, revision: marketplaceRevision, status: 'error', rows: [], ids: new Set() });
    });
    return () => marketController.abort();
  }, [identity?.id, marketplaceRevision, marketSync]);

  useEffect(() => {
    // Restore notification dismissed + read state
    AsyncStorage.getItem(NOTIF_DISMISSED_KEY).then(raw => {
      if (raw) {
        try {
          const ids: string[] = JSON.parse(raw);
          if (ids.length) {
            const idSet = new Set(ids);
            setDismissedNotifIds(idSet);
            setNotifications(prev => prev.filter(n => !idSet.has(n.id)));
          }
        } catch { /* ignore */ }
      }
    });
  }, []);

  const purchaseTicket = useCallback(async (event: Event, tierId: string, quantity: number) => {
    if (!identity) throw new Error('Sign in first');
    if (event.tiers.find(tier => tier.id === tierId)?.price !== 0) {
      throw new Error('Paid checkout is currently unavailable for this event');
    }
    const scope = `free-ticket:${event.id}:${tierId}:${quantity}`;
    const checkoutKey = await durableCheckoutKey(identity.id, scope);
    const result = await authenticatedRequest<{ tickets: string[] }>(
      '/events/' + encodeURIComponent(event.id) + '/claim', { ticketTierId: tierId, quantity, checkoutKey },
    );
    const owned = await loadVault();
    vaultRequest.current++;
    setVaultFailed(false);
    setTickets(owned);
    const ticket = owned.find(item => item.id === result.tickets[0]);
    if (!ticket) throw new Error('Your ticket was issued. Open your Vault to retrieve it.');
    await clearCheckoutKey(identity.id, scope).catch(() => {});
    return ticket;
  }, [identity?.id, loadVault]);

  const refreshMarketplace = useCallback(() => setMarketplaceRevision(revision => revision + 1), []);

  const addMarketplaceListing = useCallback(async (ticket: PurchasedTicket, resalePrice: number) => {
    await authenticatedRequest('/marketplace/listings', { ticketId: ticket.id, askingPrice: resalePrice });
    setMarketplaceRevision(revision => revision + 1);
    void refreshVault().catch(() => {});
  }, [refreshVault]);

  const cancelListing = useCallback(async (listingId: string) => {
    await authenticatedRequest('/marketplace/' + encodeURIComponent(listingId), undefined, 'DELETE');
    setMarketplaceRevision(revision => revision + 1);
    void refreshVault().catch(() => {});
  }, [refreshVault]);

  const transferTicket = useCallback(async (ticketId: string, recipientEmail: string) => {
    await authenticatedRequest('/tickets/' + encodeURIComponent(ticketId) + '/transfer', { toEmail: recipientEmail });
    vaultRequest.current++;
    setTickets(owned => owned.filter(ticket => ticket.id !== ticketId));
  }, []);

  const getTicketById = useCallback((id: string) => tickets.find(t => t.id === id), [tickets]);
  const getEventById = useCallback((id: string) => events.find(e => e.id === id), [events]);
  const getOrganizerEvents = useCallback((organizerId: string) =>
    events.filter(e => e.organizerId === organizerId), [events]);

  const connectSocial = useCallback(async (platform: string, handle: string) => {
    const next = { ...connectedSocials, [platform]: handle.replace(/^@/, '') };
    await authenticatedRequest('/users/me', { socialHandles: next }, 'PATCH');
    setConnectedSocials(next);
  }, [connectedSocials]);

  const disconnectSocial = useCallback((platform: string) => {
    const next = { ...connectedSocials };
    delete next[platform];
    const primary = primarySocial === platform ? null : primarySocial;
    void authenticatedRequest('/users/me', { socialHandles: next, primarySocial: primary }, 'PATCH').then(() => {
      setConnectedSocials(next);
      setPrimarySocialState(primary);
    }).catch(() => Alert.alert('Could not remove the social handle'));
  }, [connectedSocials, primarySocial]);

  const setPrimarySocial = useCallback((platform: string | null) => {
    void authenticatedRequest('/users/me', { primarySocial: platform }, 'PATCH')
      .then(() => setPrimarySocialState(platform))
      .catch(() => Alert.alert('Could not update the primary social handle'));
  }, []);

  const toggleWaitlist = useCallback(async (eventId: string) => {
    const joined = joinedWaitlist.has(eventId);
    const path = '/events/' + encodeURIComponent(eventId) + '/waitlist/member';
    await authenticatedRequest(path, joined ? undefined : {}, joined ? 'DELETE' : 'POST');
    setJoinedWaitlist(current => {
      const next = new Set(current);
      if (joined) next.delete(eventId);
      else next.add(eventId);
      return next;
    });
    const response = await fetch(TICK3T_API_URL + '/events/' + encodeURIComponent(eventId));
    if (response.ok) {
      const event = await response.json() as { waitlistCount: number };
      setWaitlistCounts(current => ({ ...current, [eventId]: event.waitlistCount }));
    }
  }, [joinedWaitlist]);

  const toggleWatchlist = useCallback(async (eventId: string) => {
    const saved = watchlist.has(eventId);
    await authenticatedRequest('/users/me/saved-events/' + encodeURIComponent(eventId), undefined, saved ? 'DELETE' : 'PUT');
    setWatchlist(current => {
      const next = new Set(current);
      if (saved) next.delete(eventId);
      else next.add(eventId);
      return next;
    });
  }, [watchlist]);

  const getWaitlistCount = useCallback((eventId: string) => (
    waitlistCounts[eventId] ?? events.find(event => event.id === eventId)?.waitlistCount
  ), [events, waitlistCounts]);

  const markAllRead = useCallback(() => {
    void authenticatedRequest('/users/me/notifications/read-all', {}).then(() => {
      setNotifications(current => current.map(row => ({ ...row, read: true })));
    }).catch(() => {});
  }, []);

  const markNotifRead = useCallback((id: string) => {
    void authenticatedRequest('/users/me/notifications/' + encodeURIComponent(id) + '/read', undefined, 'PATCH').then(() => {
      setNotifications(current => current.map(row => row.id === id ? { ...row, read: true } : row));
    }).catch(() => {});
  }, []);

  const dismissNotif = useCallback((id: string) => {
    setDismissedNotifIds(prev => {
      const next = new Set([...prev, id]);
      AsyncStorage.setItem(NOTIF_DISMISSED_KEY, JSON.stringify([...next]));
      return next;
    });
    setNotifications(prev => prev.filter(n => n.id !== id));
  }, []);

  const dismissAllNotifs = useCallback(() => {
    setNotifications(prev => {
      const ids = prev.map(n => n.id);
      setDismissedNotifIds(existing => {
        const next = new Set([...existing, ...ids]);
        AsyncStorage.setItem(NOTIF_DISMISSED_KEY, JSON.stringify([...next]));
        return next;
      });
      return [];
    });
  }, []);

  const setNotifPrefs = useCallback((prefs: Partial<NotifPrefs>) => {
    const next = { ...notifPrefs, ...prefs };
    void authenticatedRequest('/users/me', { notificationPreferences: next }, 'PATCH')
      .then(() => setNotifPrefsState(next))
      .catch(() => Alert.alert('Could not save notification preferences'));
  }, [notifPrefs]);

  const withdrawResaleFunds = useCallback(async (amount: number, payoutDetails: string) => {
    if (payoutBusy.current || !balance || amount > balance.available) throw new Error('Review your payout balance.');
    payoutBusy.current = true;
    try {
      const receipt = await authenticatedRequest<PayoutReceipt>('/account/payouts', {
        requestKey: balance.requestKey, amount, method: 'bank_transfer', notes: payoutDetails,
      });
      if (receipt.requestKey !== balance.requestKey) throw new Error('Unconfirmed payout');
      return receipt;
    } finally {
      payoutBusy.current = false;
      refreshBalance();
    }
  }, [balance, refreshBalance]);

  const toggleFollowOrganizer = useCallback(async (organizerId: string) => {
    const following = organizers.some(organizer => organizer.id === organizerId);
    await authenticatedRequest('/users/me/following/' + encodeURIComponent(organizerId), undefined, following ? 'DELETE' : 'PUT');
    setOrganizers(await authenticatedGet<Organizer[]>('/users/me/following'));
  }, [organizers]);

  const updateUser = useCallback(async (updates: Partial<User>) => {
    if (!updates.name) return;
    await authenticatedRequest('/users/me', { displayName: updates.name }, 'PATCH');
    setUser(current => ({ ...current, name: updates.name! }));
  }, []);

  const updateBanner = useCallback(async (file: { uri: string; mimeType?: string; fileName?: string | null } | null) => {
    if (!file) {
      await authenticatedRequest('/users/me', { bannerUrl: null }, 'PATCH');
      setUser(current => ({ ...current, bannerImage: undefined }));
      return;
    }
    const body = new FormData();
    const filename = file.fileName || 'profile-banner.jpg';
    if (Platform.OS === 'web') {
      const blob = await fetch(file.uri).then(response => response.blob());
      body.append('file', blob, filename);
    } else {
      const nativeFile = { uri: file.uri, type: file.mimeType || 'image/jpeg', name: filename };
      body.append('file', nativeFile as unknown as Blob);
    }
    const { bannerUrl } = await uploadProfileBanner(body);
    setUser(current => ({ ...current, bannerImage: bannerUrl }));
  }, []);

  const unreadCount = getUnreadNotificationCount(notifications, notifPrefs, pendingDismissedIds);

  return (
    <AppContext.Provider value={{
      discoveryStatus, retryDiscovery: () => setDiscoveryRevision(n => n + 1),
      events, tickets, user, marketplace, marketplaceStatus, listedTicketIds, followedOrganizers, organizers,
      connectedSocials, primarySocial, setPrimarySocial, joinedWaitlist, watchlist,
      connectSocial, disconnectSocial, toggleWaitlist, toggleWatchlist,
      getWaitlistCount,
      refreshVault, vaultFailed, purchaseTicket, refreshMarketplace, syncMarketplace, getTicketById, getEventById, getOrganizerEvents,
      updateUser, updateBanner, addMarketplaceListing, cancelListing, transferTicket, toggleFollowOrganizer,
      notifications, unreadCount, markAllRead, markNotifRead, dismissNotif, dismissAllNotifs, notifPrefs, setNotifPrefs, setPendingDismissedIds,
      resaleBalance, vaultBalanceHydrated, withdrawResaleFunds, balanceFailed, refreshBalance,
      earned: balance?.earned, pending: balance?.pending,
      recentPayouts: balance ? balanceResult?.payouts ?? [] : [],
    }}>
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
