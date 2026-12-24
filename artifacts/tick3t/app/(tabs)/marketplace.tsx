import { useResaleRefresh } from '@/context/useResaleRefresh';
import { suggestedOffer, validOffer, availableListings, listingDeadline, verifiedSellerCount } from '@/context/marketplaceData';
import { categoryLabels } from '@/context/eventCategories';
import { useQuery } from '@tanstack/react-query';
import { openBrowserAsync } from 'expo-web-browser';
import { TICK3T_API_URL } from '@/constants/api';
import { clearCheckoutKey, durableCheckoutKey } from '@/components/retailCheckoutKey';
import { authenticatedRequest } from "@/context/AuthContext";
import React, { useState, useMemo } from 'react';
import {
  View, Text, ScrollView, StyleSheet, Pressable, Image, Alert,
  Modal, TextInput, KeyboardAvoidingView, Platform, ActivityIndicator, Share,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useTheme } from '@/context/ThemeContext';
import { useAuth } from '@/context/AuthContext';
import { useApp } from '@/context/AppContext';
import { MarketplaceListing } from '@/context/AppContext';

const CATEGORIES = ['All', ...Object.values(categoryLabels), 'Username'];
const PRICE_RANGES = [
  { label: 'Any price', value: 'all' },
  { label: 'Under $100', value: 'under100' },
  { label: '$100–$200', value: '100-200' },
  { label: 'Over $200', value: 'over200' },
];
const SORT_OPTIONS = [
  { label: 'Newest', value: 'newest' },
  { label: 'Price ↑', value: 'price-asc' },
  { label: 'Price ↓', value: 'price-desc' },
];

interface ResaleCheckout {
  paymentId: string;
  listingId: string;
  offerId: string | null;
  eventTitle: string;
  status: 'pending' | 'completed' | 'failed' | 'reconciliation_required';
  amount: string;
  currency: string;
  redirectUrl: string | null;
}

const resalePath = '/payments/smilepay/resale';
const resaleScope = (id: string, minor: number, offerId?: string | null) =>
  offerId ? `smilepay-resale-offer:${offerId}:${minor}` : `smilepay-resale:${id}:${minor}`;

interface MarketplaceOffer {
  id: string;
  listingId: string;
  eventTitle: string;
  amount: string;
  currency: string;
  note: string | null;
  direction: 'sent' | 'received';
  status: string;
  canAccept: boolean;
  canReject: boolean;
  canRelease: boolean;
  canPay: boolean;
}

type MarketplaceViewMode = 'cards' | 'compact';

function getPriceChange(listing: MarketplaceListing) {
  if (listing.originalPrice <= 0) return { percentage: 0, isPremium: false };
  const percentage = Math.round(((listing.resalePrice - listing.originalPrice) / listing.originalPrice) * 100);
  return { percentage, isPremium: percentage > 0 };
}

export default function MarketplaceScreen() {
  const { colors: C } = useTheme();
  const { isAuthenticated, user } = useAuth();
  const { marketplace: catalog, marketplaceStatus, refreshMarketplace, syncMarketplace, refreshVault, cancelListing } = useApp();
  const nextDeadline = catalog.reduce((next, row) => {
    const end = listingDeadline(row);
    return end > Date.now() ? Math.min(next, end) : next;
  }, Infinity);
  const now = useResaleRefresh(syncMarketplace, nextDeadline);
  const marketplace = useMemo(() => availableListings(catalog, now), [catalog, now]);
  const router = useRouter();

  const { data: availability } = useQuery({
    queryKey: ['smilepay-availability'],
    queryFn: async () => {
      const response = await fetch(TICK3T_API_URL + '/payments/smilepay/availability');
      return response.ok ? await response.json() as { sandbox: boolean } : { sandbox: false };
    },
    staleTime: 60_000,
  });
  const sandbox = availability?.sandbox === true;
  const pending = useQuery({
    queryKey: ['smile-resale-checkouts', user?.id], enabled: !!user && sandbox,
    queryFn: () => authenticatedRequest<{ checkouts: ResaleCheckout[] }>(resalePath),
  });

  const offers = useQuery({
    queryKey: ['marketplace-offers', user?.id], enabled: !!user,
    queryFn: () => authenticatedRequest<{ offers: MarketplaceOffer[] }>('/marketplace/offers/mine'),
    refetchInterval: 30_000,
  });
  const [offersExpanded, setOffersExpanded] = useState(false);
  const [responding, setResponding] = useState(false);

  // Filters
  const [active, setActive] = useState('All');
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState('newest');
  const [priceRange, setPriceRange] = useState('all');
  const [filterOpen, setFilterOpen] = useState(false);
  const [viewMode, setViewMode] = useState<MarketplaceViewMode>('cards');
  const [authPromptVisible, setAuthPromptVisible] = useState(false);

  // Staged filter values (applied only on "Apply")
  const [stagedCategory, setStagedCategory] = useState('All');
  const [stagedSort, setStagedSort] = useState('newest');
  const [stagedPrice, setStagedPrice] = useState('all');

  // Buy modal
  const [buyTarget, setBuyTarget] = useState<MarketplaceListing | null>(null);
  const [buyDone, setBuyDone] = useState(false);
  const [buying, setBuying] = useState(false);

  // Offer modal
  const [offerItem, setOfferItem] = useState<MarketplaceListing | null>(null);
  const [offerAmount, setOfferAmount] = useState('');
  const [offerNote, setOfferNote] = useState('');
  const [offerSent, setOfferSent] = useState(false);
  const [sendingOffer, setSendingOffer] = useState(false);

  React.useEffect(() => {
    if (marketplaceStatus === 'loading') return;
    const current = (target: MarketplaceListing) => marketplace.some(row =>
      row.id === target.id && row.createdAt === target.createdAt && row.resalePrice === target.resalePrice);
    if (buyTarget && !buying && !buyDone && !current(buyTarget)) setBuyTarget(null);
    if (offerItem && !sendingOffer && !offerSent && !current(offerItem)) setOfferItem(null);
  }, [marketplaceStatus, marketplace, buyTarget, buying, buyDone, offerItem, sendingOffer, offerSent]);

  const filtered = useMemo(() => {
    let list = active === 'All' ? marketplace : marketplace.filter(l => l.eventCategory === active);

    // Search
    if (search.trim()) {
      const q = search.toLowerCase();
      list = list.filter(l =>
        l.eventTitle.toLowerCase().includes(q) ||
        l.eventLocation.toLowerCase().includes(q) ||
        l.seller.toLowerCase().includes(q)
      );
    }

    // Price range
    if (priceRange === 'under100') list = list.filter(l => l.resalePrice < 100);
    else if (priceRange === '100-200') list = list.filter(l => l.resalePrice >= 100 && l.resalePrice <= 200);
    else if (priceRange === 'over200') list = list.filter(l => l.resalePrice > 200);

    // Sort
    return [...list].sort((a, b) =>
      sortBy === 'price-asc' ? a.resalePrice - b.resalePrice :
      sortBy === 'price-desc' ? b.resalePrice - a.resalePrice : 0
    );
  }, [marketplace, active, search, priceRange, sortBy]);

  const activeFilterCount =
    (active !== 'All' ? 1 : 0) +
    (sortBy !== 'newest' ? 1 : 0) +
    (priceRange !== 'all' ? 1 : 0);
  const verifiedListingCount = verifiedSellerCount(marketplace);
  const currentSortLabel = SORT_OPTIONS.find(option => option.value === sortBy)?.label ?? 'Newest';
  const currentPriceLabel = PRICE_RANGES.find(option => option.value === priceRange)?.label ?? 'Any price';

  const openFilters = () => {
    setStagedCategory(active);
    setStagedSort(sortBy);
    setStagedPrice(priceRange);
    setFilterOpen(true);
  };

  const applyFilters = () => {
    setActive(stagedCategory);
    setSortBy(stagedSort);
    setPriceRange(stagedPrice);
    setFilterOpen(false);
  };

  const clearAllFilters = () => {
    setActive('All'); setSearch('');
    setSortBy('newest'); setPriceRange('all');
    setStagedCategory('All'); setStagedSort('newest'); setStagedPrice('all');
    setFilterOpen(false);
  };

  const requireAuth = (action: () => void) => {
    if (!isAuthenticated) {
      setAuthPromptVisible(true);
      return;
    }
    action();
  };

  const handleBuy = (listing: MarketplaceListing) => {
    if (listing.ticketId) {
      Alert.alert('Your listing', 'Manage or cancel this listing from your Vault.');
      return;
    }
    if (!sandbox || !listing.sandboxResaleEligible) {
      Alert.alert('Paid checkout unavailable', 'This listing is unavailable for Smile&Pay sandbox checkout.');
      return;
    }
    requireAuth(() => setBuyTarget(listing));
  };

  const handleCancelListing = async (listing: MarketplaceListing) => {
    try {
      await cancelListing(listing.id);
    } catch (error) {
      Alert.alert('Listing could not be cancelled', error instanceof Error ? error.message : 'Please try again.');
    }
  };

  const closeBuyModal = () => { setBuyTarget(null); setBuyDone(false); };

  const checkResale = (paymentId: string) => authenticatedRequest<ResaleCheckout>(
    resalePath + '/' + encodeURIComponent(paymentId) + '/check', {},
  );

  const runCheckout = async (action: () => Promise<ResaleCheckout>, openHosted: boolean, fromModal = false) => {
    if (!user) return;
    setBuying(true);
    try {
      let checkout = await action();
      if (openHosted && checkout.redirectUrl) {
        await openBrowserAsync(checkout.redirectUrl);
        checkout = await checkResale(checkout.paymentId);
      }
      if (checkout.status === 'completed' || checkout.status === 'failed') {
        await clearCheckoutKey(user.id, resaleScope(checkout.listingId, Math.round(Number(checkout.amount) * 100), checkout.offerId)).catch(() => {});
      }
      if (checkout.status === 'completed') {
        void refreshVault().catch(() => {});
        if (fromModal) setBuyDone(true);
        else router.push('/(tabs)/vault');
      } else {
        if (fromModal) closeBuyModal();
        if (checkout.status === 'reconciliation_required') Alert.alert('Payment verified', 'Ticket transfer requires review.');
        else if (checkout.status === 'failed') Alert.alert('Checkout ended', 'Payment failed or was cancelled.');
        else Alert.alert('Payment pending', 'Return to Marketplace to check the payment.');
      }
    } catch (error) {
      Alert.alert('Checkout unavailable', error instanceof Error ? error.message : 'Please try again.');
    } finally {
      refreshMarketplace();
      void pending.refetch();
      void offers.refetch();
      setBuying(false);
    }
  };

  const startResale = async (listingId: string, amount: number, offerId?: string) => {
    if (!user) return;
    const priceMinor = Math.round(amount * 100);
    await runCheckout(async () => {
      const checkoutKey = await durableCheckoutKey(user.id, resaleScope(listingId, priceMinor, offerId));
      return authenticatedRequest(resalePath, { listingId, offerId, priceMinor, checkoutKey });
    }, true, !offerId);
  };

  const confirmBuy = () => {
    if (buyTarget) void startResale(buyTarget.id, buyTarget.resalePrice);
  };

  const respondToOffer = async (offer: MarketplaceOffer, action: 'accept' | 'reject' | 'release') => {
    setResponding(true);
    try {
      const id = encodeURIComponent(offer.id);
      if (action === 'reject') {
        await authenticatedRequest(`/marketplace/${encodeURIComponent(offer.listingId)}/offers/${id}`, { action }, 'PATCH');
      } else {
        await authenticatedRequest(`/payments/smilepay/offers/${id}/${action}`, {});
      }
    } catch (error) {
      Alert.alert('Offer could not be updated', error instanceof Error ? error.message : 'Please try again.');
    } finally {
      refreshMarketplace();
      void offers.refetch();
      setResponding(false);
    }
  };

  const handleSharePurchase = async () => {
    if (!buyTarget) return;
    try {
      await Share.share({
        message: `🎟️ I'm going to ${buyTarget.eventTitle}!\n📅 ${buyTarget.eventDate} · 📍 ${buyTarget.eventLocation}\n\nGet your ticket on Tick3t → https://tick3t.club/event/${encodeURIComponent(buyTarget.eventId)}`,
        title: `I'm attending ${buyTarget.eventTitle}`,
      });
    } catch { /* dismissed */ }
  };

  const handleOffer = (listing: MarketplaceListing) => {
    requireAuth(() => {
      setOfferItem(listing);
      setOfferAmount(suggestedOffer(listing.resalePrice, 90));
      setOfferNote('');
      setOfferSent(false);
    });
  };

  const submitOffer = async () => {
    const amount = Number(offerAmount);
    if (!validOffer(offerAmount)) {
      Alert.alert('Invalid amount', 'Enter a positive USD amount with up to two decimal places.');
      return;
    }
    if (!offerItem) return;
    setSendingOffer(true);
    try {
      await authenticatedRequest('/marketplace/' + encodeURIComponent(offerItem.id) + '/offer', {
        offerAmount: amount, note: offerNote.trim() || undefined,
      });
      setOfferSent(true);
      void offers.refetch();
    } catch (error) {
      Alert.alert('Offer could not be sent', error instanceof Error ? error.message : 'Please try again.');
    } finally {
      setSendingOffer(false);
    }
  };

  const closeOfferModal = () => {
    setOfferItem(null);
    setOfferAmount('');
    setOfferNote('');
    setOfferSent(false);
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: C.background }]} edges={['top']}>
      <Pressable accessibilityRole="button" onPress={() => router.push({ pathname: '/gift-cards', params: { section: 'gift' } })} style={{ marginHorizontal: 16, marginTop: 8, padding: 12, borderRadius: 14, borderWidth: 1, borderColor: C.border, backgroundColor: C.card, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Ionicons name="gift-outline" size={22} color={C.primary} />
        <Text style={{ flex: 1, color: C.text, fontWeight: '700' }}>Gift Cards & Vouchers</Text>
        <Ionicons name="chevron-forward" size={18} color={C.textSecondary} />
      </Pressable>
      {/* Header */}
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <View style={styles.eyebrow}>
            <Ionicons name="shield-checkmark-outline" size={12} color={C.primary} />
            <Text style={[styles.eyebrowText, { color: C.primary }]}>TICKET RESALE</Text>
          </View>
          <Text style={[styles.title, { color: C.text }]}>Marketplace</Text>
          <Text style={[styles.subtitle, { color: C.textSecondary }]}>
            Browse tickets listed for resale.
          </Text>
        </View>
        <Pressable accessibilityRole="button" onPress={refreshMarketplace} disabled={marketplaceStatus === 'loading'}>
          <Text style={{ color: C.primary }}>{marketplaceStatus === 'loading' ? 'Loading…' : 'Refresh'}</Text>
        </Pressable>
      </View>

      {marketplaceStatus === 'ready' && <View style={[styles.marketStats, { backgroundColor: C.card, borderColor: C.border }]}>
        <View style={styles.marketStat}>
          <Text style={[styles.marketStatValue, { color: C.text }]}>{marketplace.length}</Text>
          <Text style={[styles.marketStatLabel, { color: C.textMuted }]}>ACTIVE LISTINGS</Text>
        </View>
        <View style={[styles.marketStatDivider, { backgroundColor: C.border }]} />
        <View style={styles.marketStat}>
          <Text style={[styles.marketStatValue, { color: C.text }]}>{verifiedListingCount}</Text>
          <Text style={[styles.marketStatLabel, { color: C.textMuted }]}>VERIFIED SELLERS</Text>
        </View>
      </View>}

      {sandbox && user && (pending.data?.checkouts.length || pending.isError) ? (
        <View style={[styles.marketStats, { backgroundColor: C.card, borderColor: C.border, flexDirection: 'column', gap: 8 }]}>
          <Text style={{ color: C.text, fontWeight: '700' }}>Sandbox resale checkouts</Text>
          {pending.isError && <Pressable onPress={() => void pending.refetch()}>
            <Text style={{ color: C.primary }}>Could not load checkouts. Retry</Text>
          </Pressable>}
          <ScrollView style={{ maxHeight: 170 }}>
            {pending.data?.checkouts.map(checkout => <View key={checkout.paymentId} style={{ gap: 6, marginVertical: 4 }}>
              <Text style={{ color: C.text }}>{checkout.eventTitle} · {checkout.currency} {checkout.amount}</Text>
              {checkout.status === 'reconciliation_required' ? <Text style={{ color: C.textMuted }}>Ticket transfer requires review.</Text> :
                <View style={{ flexDirection: 'row', gap: 14 }}>
                  {checkout.redirectUrl && <Pressable disabled={buying} onPress={() => void runCheckout(async () => checkout, true)}>
                    <Text style={{ color: C.primary }}>Open Smile&Pay</Text>
                  </Pressable>}
                  <Pressable disabled={buying} onPress={() => void runCheckout(() => checkResale(checkout.paymentId), false)}>
                    <Text style={{ color: C.primary }}>Check payment</Text>
                  </Pressable>
                </View>}
            </View>)}
          </ScrollView>
        </View>
      ) : null}
      {user && (offers.isError || !!offers.data?.offers.length) && (
        <View style={[styles.marketStats, { backgroundColor: C.card, borderColor: C.border, flexDirection: 'column', gap: 8 }]}>
          <Pressable accessibilityRole="button" accessibilityState={{ expanded: offersExpanded }}
            onPress={() => setOffersExpanded(value => !value)}>
            <Text style={{ color: C.text, fontWeight: '700' }}>My offers</Text>
          </Pressable>
          {offersExpanded && offers.isError && <Pressable onPress={() => void offers.refetch()}>
            <Text style={{ color: C.primary }}>Could not load offers. Retry</Text>
          </Pressable>}
          {offersExpanded && <ScrollView nestedScrollEnabled style={{ maxHeight: 280 }}>
            {offers.data?.offers.map(offer => <View key={offer.id} style={{ gap: 6, marginVertical: 6 }}>
              <Text style={{ color: C.text }}>{offer.eventTitle} · {offer.currency} {offer.amount}</Text>
              <Text style={{ color: C.textMuted, textTransform: 'capitalize' }}>{offer.direction} · {offer.status.replace(/_/g, ' ')}</Text>
              {!!offer.note && <Text style={{ color: C.text }}>{offer.note}</Text>}
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14 }}>
                {sandbox && offer.canAccept && <Pressable accessibilityRole="button" disabled={responding} onPress={() => void respondToOffer(offer, 'accept')}>
                  <Text style={{ color: C.primary }}>Accept offer</Text>
                </Pressable>}
                {offer.canReject && <Pressable accessibilityRole="button" disabled={responding} onPress={() => void respondToOffer(offer, 'reject')}>
                  <Text style={{ color: C.primary }}>Reject offer</Text>
                </Pressable>}
                {offer.canRelease && <Pressable accessibilityRole="button" disabled={responding} onPress={() => void respondToOffer(offer, 'release')}>
                  <Text style={{ color: C.primary }}>Release reservation</Text>
                </Pressable>}
                {sandbox && offer.canPay && <Pressable accessibilityRole="button" disabled={buying} onPress={() => {
                  Alert.alert('Pay in sandbox', `${offer.eventTitle} · ${offer.currency} ${offer.amount}`, [
                    { text: 'Cancel', style: 'cancel' },
                    { text: 'Continue', onPress: () => void startResale(offer.listingId, Number(offer.amount), offer.id) },
                  ]);
                }}>
                  <Text style={{ color: C.primary }}>Review accepted offer</Text>
                </Pressable>}
              </View>
            </View>)}
          </ScrollView>}
        </View>
      )}
      {/* Search bar + Filter button */}
      <View style={styles.searchRow}>
        <View style={[styles.searchWrap, { backgroundColor: C.card, borderColor: C.border }]}>
          <Ionicons name="search-outline" size={16} color={C.textMuted} />
          <TextInput
            style={[styles.searchInput, { color: C.text }]}
            placeholder="Events, sellers, places…"
            placeholderTextColor={C.textMuted}
            value={search}
            onChangeText={setSearch}
            returnKeyType="search"
            autoCorrect={false}
          />
          {search.length > 0 && (
            <Pressable onPress={() => setSearch('')}>
              <Ionicons name="close-circle" size={16} color={C.textMuted} />
            </Pressable>
          )}
        </View>
        <Pressable
          style={[styles.filterBtn, {
            backgroundColor: activeFilterCount > 0 ? C.primary + '18' : C.card,
            borderColor: activeFilterCount > 0 ? C.primary : C.border,
          }]}
          onPress={openFilters}
        >
          <Ionicons name="options-outline" size={18} color={activeFilterCount > 0 ? C.primary : C.textSecondary} />
          {activeFilterCount > 0 && (
            <View style={[styles.filterBadge, { backgroundColor: C.primary }]}>
              <Text style={styles.filterBadgeText}>{activeFilterCount}</Text>
            </View>
          )}
        </Pressable>
        <View style={[styles.viewToggle, { backgroundColor: C.card, borderColor: C.border }]}>
          {([
            { value: 'cards' as const, icon: 'grid-outline' as const },
            { value: 'compact' as const, icon: 'list-outline' as const },
          ]).map(option => (
            <Pressable
              key={option.value}
              style={[styles.viewToggleBtn, viewMode === option.value && { backgroundColor: C.primary }]}
              onPress={() => setViewMode(option.value)}
              accessibilityLabel={`${option.value} view`}
            >
              <Ionicons
                name={option.icon}
                size={16}
                color={viewMode === option.value ? '#fff' : C.textMuted}
              />
            </Pressable>
          ))}
        </View>
      </View>

      <ScrollView style={styles.list} contentContainerStyle={styles.listContent} showsVerticalScrollIndicator={false}>
        {activeFilterCount > 0 && (
          <View style={styles.activeChips}>
            {active !== 'All' && (
              <Pressable style={[styles.activeChip, { backgroundColor: C.primary + '18', borderColor: C.primary + '44' }]} onPress={() => setActive('All')}>
                <Text style={[styles.activeChipText, { color: C.primary }]}>{active}</Text>
                <Ionicons name="close" size={12} color={C.primary} />
              </Pressable>
            )}
            {priceRange !== 'all' && (
              <Pressable style={[styles.activeChip, { backgroundColor: C.primary + '18', borderColor: C.primary + '44' }]} onPress={() => setPriceRange('all')}>
                <Text style={[styles.activeChipText, { color: C.primary }]}>{currentPriceLabel}</Text>
                <Ionicons name="close" size={12} color={C.primary} />
              </Pressable>
            )}
            {sortBy !== 'newest' && (
              <Pressable style={[styles.activeChip, { backgroundColor: C.primary + '18', borderColor: C.primary + '44' }]} onPress={() => setSortBy('newest')}>
                <Text style={[styles.activeChipText, { color: C.primary }]}>{currentSortLabel}</Text>
                <Ionicons name="close" size={12} color={C.primary} />
              </Pressable>
            )}
            <Pressable onPress={clearAllFilters}>
              <Text style={[styles.clearInlineText, { color: C.textMuted }]}>Clear all</Text>
            </Pressable>
          </View>
        )}

        {/* Info banner */}
        <View style={[styles.banner, { backgroundColor: C.primary + '15', borderColor: C.primary + '40' }]}>
          <Ionicons name="shield-checkmark-outline" size={15} color={C.primary} />
          <Text style={[styles.bannerText, { color: C.primary }]}>
            Check the event date, ticket type and asking price before buying.
          </Text>
        </View>

        {marketplaceStatus !== 'ready' ? (
          <View style={styles.empty}>
            <Text accessibilityLiveRegion="polite" style={{ color: C.text }}>
              {marketplaceStatus === 'loading' ? 'Loading listings…' : 'Could not load resale listings.'}
            </Text>
            {marketplaceStatus === 'error' && <Pressable onPress={refreshMarketplace}>
              <Text style={{ color: C.primary, padding: 12 }}>Retry</Text>
            </Pressable>}
          </View>
        ) : filtered.length === 0 ? (
          <View style={styles.empty}>
            <Ionicons name="pricetag-outline" size={48} color={C.textMuted} />
            <Text style={[styles.emptyTitle, { color: C.text }]}>No listings found</Text>
            <Text style={[styles.emptyText, { color: C.textMuted }]}>
              {search ? `No results for "${search}"` : 'No resale tickets in this category right now.'}
            </Text>
            {(search || active !== 'All' || priceRange !== 'all') && (
              <Pressable
                style={[styles.clearFiltersBtn, { borderColor: C.border }]}
                onPress={() => { setSearch(''); setActive('All'); setPriceRange('all'); }}
              >
                <Text style={[styles.clearFiltersText, { color: C.textSecondary }]}>Clear filters</Text>
              </Pressable>
            )}
          </View>
        ) : (
          filtered.map(listing => {
            const { percentage, isPremium } = getPriceChange(listing);
            const priceChangeColor = isPremium ? C.warning : C.primary;

            if (viewMode === 'compact') {
              return (
                <View key={listing.id} style={[styles.compactCard, { backgroundColor: C.card, borderColor: C.border }]}>
                  <Image source={{ uri: listing.eventImage }} style={styles.compactImage} />
                  <View style={styles.compactBody}>
                    <View style={styles.compactTitleRow}>
                      <Text style={[styles.compactTitle, { color: C.text }]} numberOfLines={1}>{listing.eventTitle}</Text>
                      {listing.sellerVerified && <Ionicons name="shield-checkmark" size={14} color={C.primary} />}
                    </View>
                    <Text style={[styles.compactMeta, { color: C.textMuted }]} numberOfLines={1}>
                      {listing.eventDate} · {listing.city ?? listing.eventLocation}
                    </Text>
                    <Text style={[styles.compactMeta, { color: C.textSecondary }]} numberOfLines={1}>
                      {listing.tierName} · {listing.seller}
                    </Text>
                    <View style={styles.compactBottom}>
                      <View style={styles.compactPriceRow}>
                        <Text style={[styles.compactPrice, { color: C.text }]}>${listing.resalePrice}</Text>
                        <Text style={[styles.compactDelta, { color: priceChangeColor }]}>
                          {percentage > 0 ? '+' : ''}{percentage}%
                        </Text>
                      </View>
                      {listing.ticketId ? (
                        <Pressable style={[styles.compactAction, { backgroundColor: C.warning + '18' }]} onPress={() => handleCancelListing(listing)}>
                          <Text style={[styles.compactActionText, { color: C.warning }]}>Cancel</Text>
                        </Pressable>
                      ) : sandbox && listing.sandboxResaleEligible ? (
                        <View style={styles.compactActions}>
                          <Pressable style={[styles.compactIconAction, { borderColor: C.border }]} onPress={() => handleOffer(listing)} accessibilityRole="button" accessibilityLabel="Make an offer">
                            <Ionicons name="chatbubble-outline" size={14} color={C.textSecondary} />
                          </Pressable>
                          <Pressable style={[styles.compactAction, { backgroundColor: C.primary }]} onPress={() => handleBuy(listing)}>
                            <Text style={styles.compactActionText}>Buy</Text>
                            <Ionicons name="arrow-forward" size={13} color="#fff" />
                          </Pressable>
                        </View>
                      ) : null}
                    </View>
                  </View>
                </View>
              );
            }

            return (
              <View key={listing.id} style={[styles.card, { backgroundColor: C.card, borderColor: C.border }]}>
                <View style={styles.cardImageWrap}>
                  <Image source={{ uri: listing.eventImage }} style={styles.cardImage} />
                  <View style={[styles.imageCategoryBadge, { backgroundColor: C.card + 'EE' }]}>
                    <Text style={[styles.imageCategoryText, { color: C.text }]}>{listing.eventCategory}</Text>
                  </View>
                  <View style={[styles.timeLeftBadge, { backgroundColor: C.card + 'EE' }]}>
                    <Ionicons name="time-outline" size={11} color={C.textSecondary} />
                    <Text style={[styles.timeLeftText, { color: C.textSecondary }]}>{listing.timeLeft ?? listing.listed}</Text>
                  </View>
                </View>
                <View style={styles.cardBody}>
                  <View style={styles.sellerRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.cardTitle, { color: C.text }]} numberOfLines={2}>{listing.eventTitle}</Text>
                      <Text style={[styles.listedAge, { color: C.textMuted }]}>Listed {listing.listed}</Text>
                    </View>
                    {listing.sellerVerified && (
                      <View style={[styles.sellerTrust, { backgroundColor: C.primary + '15' }]}>
                        <Ionicons name="shield-checkmark" size={13} color={C.primary} />
                        <View>
                          <Text style={[styles.sellerTrustLabel, { color: C.primary }]}>VERIFIED ORGANISER</Text>
                        </View>
                      </View>
                    )}
                  </View>

                  <View style={styles.eventFacts}>
                    <View style={styles.factRow}>
                      <Ionicons name="calendar-outline" size={13} color={C.textSecondary} />
                      <Text style={[styles.cardMeta, { color: C.textSecondary }]}>{listing.eventDate}{listing.eventTime ? ` · ${listing.eventTime}` : ''}</Text>
                    </View>
                    <View style={styles.factRow}>
                      <Ionicons name="location-outline" size={13} color={C.textSecondary} />
                      <Text style={[styles.cardMeta, { color: C.textSecondary }]} numberOfLines={1}>{listing.eventLocation}</Text>
                    </View>
                  </View>

                  <View style={[styles.marketValueRow, { borderTopColor: C.border }]}>
                    <View>
                      <Text style={[styles.resalePrice, { color: C.primary }]}>${listing.resalePrice}</Text>
                      <View style={styles.priceContext}>
                        <Text style={[styles.originalPrice, { color: C.textMuted }]}>Original ${listing.originalPrice}</Text>
                        <View style={[styles.priceChangeBadge, { backgroundColor: priceChangeColor + '18' }]}>
                          <Ionicons name={isPremium ? 'trending-up' : 'trending-down'} size={11} color={priceChangeColor} />
                          <Text style={[styles.priceChangeText, { color: priceChangeColor }]}>{percentage > 0 ? '+' : ''}{percentage}%</Text>
                        </View>
                      </View>
                    </View>
                    <View style={styles.sellerSummary}>
                      <Text style={[styles.sellerName, { color: C.text }]}>{listing.seller}</Text>
                      <Text style={[styles.ticketTier, { color: C.textMuted }]}>{listing.tierName} · Qty {listing.quantity}</Text>
                    </View>
                  </View>

                  {listing.ticketId ? (
                    <Pressable
                      style={[styles.manageListingBtn, { backgroundColor: C.warning + '18', borderColor: C.warning + '55' }]}
                      onPress={() => handleCancelListing(listing)}
                    >
                      <Ionicons name="person-circle-outline" size={15} color={C.warning} />
                      <Text style={[styles.manageListingText, { color: C.warning }]}>Cancel listing</Text>
                    </Pressable>
                  ) : sandbox && listing.sandboxResaleEligible ? (
                    <View style={styles.cardActions}>
                        <Pressable
                          style={[styles.offerBtn, { borderColor: C.border, backgroundColor: C.surface }]}
                          onPress={() => handleOffer(listing)}
                        >
                          <Ionicons name="chatbubble-outline" size={13} color={C.textSecondary} />
                          <Text style={[styles.offerBtnText, { color: C.textSecondary }]}>Make Offer</Text>
                        </Pressable>
                        <Pressable
                          style={[styles.buyBtn, { backgroundColor: C.primary }]}
                          onPress={() => handleBuy(listing)}
                        >
                          <Text style={styles.buyBtnText}>Buy Now</Text>
                          <Ionicons name="arrow-forward" size={14} color="#fff" />
                        </Pressable>
                    </View>
                  ) : <Text style={{ color: C.textMuted }}>Paid checkout unavailable</Text>}
                </View>
              </View>
            );
          })
        )}
        <View style={{ height: 24 }} />
      </ScrollView>

      {/* ── Sign-in Prompt ──────────────────────────────────────────────────────── */}
      <Modal
        visible={authPromptVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setAuthPromptVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <Pressable style={StyleSheet.absoluteFillObject} onPress={() => setAuthPromptVisible(false)} />
          <View style={[styles.modalSheet, { backgroundColor: C.card, borderColor: C.border }]}>
            <View style={[styles.handle, { backgroundColor: C.border }]} />
            <View style={[styles.authPromptIcon, { backgroundColor: C.primary + '18' }]}>
              <Ionicons name="person-circle-outline" size={34} color={C.primary} />
            </View>
            <Text style={[styles.modalTitle, styles.authPromptTitle, { color: C.text }]}>Sign in to continue</Text>
            <Text style={[styles.authPromptText, { color: C.textMuted }]}>
              Create a free Tick3t account to buy verified resale tickets and make offers to sellers.
            </Text>
            <View style={styles.modalActions}>
              <Pressable style={[styles.cancelBtn, { borderColor: C.border }]} onPress={() => setAuthPromptVisible(false)}>
                <Text style={[styles.cancelBtnText, { color: C.textSecondary }]}>Not now</Text>
              </Pressable>
              <Pressable
                style={[styles.confirmBuyBtn, { backgroundColor: C.primary }]}
                onPress={() => {
                  setAuthPromptVisible(false);
                  router.push('/(auth)/sign-in');
                }}
              >
                <Text style={styles.confirmBuyText}>Sign In</Text>
                <Ionicons name="arrow-forward" size={15} color="#fff" />
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* ── Filter Sheet ─────────────────────────────────────────────────────────── */}
      <Modal visible={filterOpen} transparent animationType="slide" onRequestClose={() => setFilterOpen(false)}>
        <KeyboardAvoidingView style={styles.modalOverlay} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <Pressable style={StyleSheet.absoluteFillObject} onPress={() => setFilterOpen(false)} />
          <View style={[styles.modalSheet, { backgroundColor: C.card, borderColor: C.border }]}>
            <View style={[styles.handle, { backgroundColor: C.border }]} />

            {/* Sheet header */}
            <View style={styles.filterSheetHeader}>
              <Text style={[styles.modalTitle, { color: C.text, marginBottom: 0 }]}>Filters</Text>
              <Pressable onPress={clearAllFilters}>
                <Text style={[styles.filterClearText, { color: C.primary }]}>Clear all</Text>
              </Pressable>
            </View>

            {/* Category */}
            <Text style={[styles.filterSectionLabel, { color: C.textMuted }]}>CATEGORY</Text>
            <View style={styles.filterChipGroup}>
              {CATEGORIES.map(f => (
                <Pressable
                  key={f}
                  style={[styles.filterChip, {
                    backgroundColor: stagedCategory === f ? C.primary : C.surface,
                    borderColor: stagedCategory === f ? C.primary : C.border,
                  }]}
                  onPress={() => setStagedCategory(f)}
                >
                  <Text style={[styles.filterChipText, { color: stagedCategory === f ? '#fff' : C.textSecondary }]}>{f}</Text>
                </Pressable>
              ))}
            </View>

            {/* Sort */}
            <Text style={[styles.filterSectionLabel, { color: C.textMuted }]}>SORT BY</Text>
            <View style={styles.filterChipGroup}>
              {SORT_OPTIONS.map(opt => (
                <Pressable
                  key={opt.value}
                  style={[styles.filterChip, {
                    backgroundColor: stagedSort === opt.value ? C.primary + '22' : C.surface,
                    borderColor: stagedSort === opt.value ? C.primary : C.border,
                  }]}
                  onPress={() => setStagedSort(opt.value)}
                >
                  <Text style={[styles.filterChipText, { color: stagedSort === opt.value ? C.primary : C.textSecondary }]}>{opt.label}</Text>
                </Pressable>
              ))}
            </View>

            {/* Price range */}
            <Text style={[styles.filterSectionLabel, { color: C.textMuted }]}>PRICE RANGE</Text>
            <View style={styles.filterChipGroup}>
              {PRICE_RANGES.map(opt => (
                <Pressable
                  key={opt.value}
                  style={[styles.filterChip, {
                    backgroundColor: stagedPrice === opt.value ? '#F59E0B22' : C.surface,
                    borderColor: stagedPrice === opt.value ? '#F59E0B' : C.border,
                  }]}
                  onPress={() => setStagedPrice(opt.value)}
                >
                  <Text style={[styles.filterChipText, { color: stagedPrice === opt.value ? '#F59E0B' : C.textSecondary }]}>{opt.label}</Text>
                </Pressable>
              ))}
            </View>

            <Pressable style={[styles.applyBtn, { backgroundColor: C.primary }]} onPress={applyFilters}>
              <Text style={styles.applyBtnText}>Apply Filters</Text>
            </Pressable>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* ── Buy Confirmation Modal ──────────────────────────────────────────────── */}
      <Modal
        visible={!!buyTarget}
        transparent
        animationType="slide"
        onRequestClose={() => !buying && closeBuyModal()}
      >
        <KeyboardAvoidingView style={styles.modalOverlay} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <Pressable style={StyleSheet.absoluteFillObject} onPress={() => !buying && closeBuyModal()} />
          <View style={[styles.modalSheet, { backgroundColor: C.card, borderColor: C.border }]}>
            <View style={[styles.handle, { backgroundColor: C.border }]} />

            {buyDone ? (
              /* ── Success screen ── */
              <View style={styles.successWrap}>
                <View style={[styles.successIcon, { backgroundColor: '#22c55e20' }]}>
                  <Ionicons name="checkmark-circle" size={52} color="#22c55e" />
                </View>
                <Text style={[styles.successTitle, { color: C.text }]}>You're Going! 🎉</Text>
                <Text style={[styles.successDesc, { color: C.textMuted }]}>
                  Your ticket for{' '}
                  <Text style={{ color: C.text, fontWeight: '700' }}>{buyTarget?.eventTitle}</Text>
                  {' '}is in your Vault.
                </Text>
                <Pressable
                  style={[styles.shareBtn, { backgroundColor: '#22c55e' }]}
                  onPress={handleSharePurchase}
                >
                  <Ionicons name="share-social-outline" size={18} color="#fff" />
                  <Text style={styles.shareBtnText}>Share to Socials</Text>
                </Pressable>
                <View style={styles.modalActions}>
                  <Pressable
                    style={[styles.cancelBtn, { borderColor: C.border }]}
                    onPress={closeBuyModal}
                  >
                    <Text style={[styles.cancelBtnText, { color: C.textSecondary }]}>Done</Text>
                  </Pressable>
                  <Pressable
                    style={[styles.confirmBuyBtn, { backgroundColor: C.primary }]}
                    onPress={() => { closeBuyModal(); router.push('/(tabs)/vault'); }}
                  >
                    <Ionicons name="wallet-outline" size={16} color="#fff" />
                    <Text style={styles.confirmBuyText}>View Vault</Text>
                  </Pressable>
                </View>
              </View>
            ) : (
              /* ── Confirmation screen ── */
              <>
                <Text style={[styles.modalTitle, { color: C.text }]}>Confirm Purchase</Text>

                {buyTarget && (
                  <>
                    <View style={[styles.buyEventRow, { backgroundColor: C.surface, borderColor: C.border }]}>
                      <Image source={{ uri: buyTarget.eventImage }} style={styles.buyThumb} />
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.buyEventTitle, { color: C.text }]} numberOfLines={2}>
                          {buyTarget.eventTitle}
                        </Text>
                        <Text style={[styles.buyEventMeta, { color: C.textMuted }]}>
                          {buyTarget.tierName} · ×{buyTarget.quantity}
                        </Text>
                        <Text style={[styles.buyEventMeta, { color: C.textMuted }]}>
                          {buyTarget.eventDate} · {buyTarget.eventLocation}
                        </Text>
                      </View>
                    </View>

                    <View style={[styles.buyPriceRow, { backgroundColor: C.surface, borderColor: C.border }]}>
                      <View style={styles.buyPriceItem}>
                        <Text style={[styles.buyPriceLabel, { color: C.textMuted }]}>Resale Price</Text>
                        <Text style={[styles.buyPriceValue, { color: C.primary }]}>${buyTarget.resalePrice}</Text>
                      </View>
                      <View style={[styles.buyPriceDivider, { backgroundColor: C.border }]} />
                      <View style={styles.buyPriceItem}>
                        <Text style={[styles.buyPriceLabel, { color: C.textMuted }]}>Original</Text>
                        <Text style={[styles.buyPriceValue, { color: C.textSecondary }]}>${buyTarget.originalPrice}</Text>
                      </View>
                      <View style={[styles.buyPriceDivider, { backgroundColor: C.border }]} />
                      <View style={styles.buyPriceItem}>
                        <Text style={[styles.buyPriceLabel, { color: C.textMuted }]}>Seller</Text>
                        <Text style={[styles.buyPriceValue, { color: C.text }]}>{buyTarget.seller}</Text>
                      </View>
                    </View>

                    <View style={[styles.buyTrustRow, { backgroundColor: '#6366F115', borderColor: '#6366F140' }]}>
                      <Ionicons name="shield-checkmark-outline" size={14} color="#818CF8" />
                      <Text style={[styles.buyTrustText, { color: '#818CF8' }]}>
                        Smile&Pay sandbox · Ticket transfers after payment verification
                      </Text>
                    </View>
                  </>
                )}

                <View style={styles.modalActions}>
                  <Pressable
                    style={[styles.cancelBtn, { borderColor: C.border }]}
                    onPress={closeBuyModal}
                    disabled={buying}
                  >
                    <Text style={[styles.cancelBtnText, { color: C.textSecondary }]}>Cancel</Text>
                  </Pressable>
                  <Pressable
                    style={[styles.confirmBuyBtn, { backgroundColor: buying ? C.primary + 'aa' : C.primary }]}
                    onPress={confirmBuy}
                    disabled={buying}
                  >
                    {buying
                      ? <ActivityIndicator size="small" color="#fff" />
                      : <>
                          <Ionicons name="bag-check-outline" size={16} color="#fff" />
                          <Text style={styles.confirmBuyText}>Pay in sandbox · {buyTarget?.currency ?? 'USD'} {buyTarget?.resalePrice.toFixed(2)}</Text>
                        </>
                    }
                  </Pressable>
                </View>
              </>
            )}
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* ── Make Offer Modal ─────────────────────────────────────────────────────── */}
      <Modal
        visible={!!offerItem}
        transparent
        animationType="slide"
        onRequestClose={closeOfferModal}
      >
        <KeyboardAvoidingView
          style={styles.modalOverlay}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <Pressable style={StyleSheet.absoluteFillObject} onPress={closeOfferModal} />
          <View style={[styles.modalSheet, { backgroundColor: C.card, borderColor: C.border }]}>
            <View style={[styles.handle, { backgroundColor: C.border }]} />

            {offerSent ? (
              <View style={styles.successWrap}>
                <View style={[styles.successIcon, { backgroundColor: C.primary + '20' }]}>
                  <Ionicons name="checkmark-circle" size={48} color={C.primary} />
                </View>
                <Text style={[styles.successTitle, { color: C.text }]}>Offer Sent!</Text>
                <Text style={[styles.successDesc, { color: C.textMuted }]}>
                  Your offer of{' '}
                  <Text style={{ color: C.primary, fontWeight: '700' }}>${offerAmount}</Text>
                  {' '}has been sent to {offerItem?.seller}. Check My offers for updates.
                </Text>
                <Pressable style={[styles.doneBtn, { backgroundColor: C.primary }]} onPress={closeOfferModal}>
                  <Text style={styles.doneBtnText}>Done</Text>
                </Pressable>
              </View>
            ) : (
              <>
                <Text style={[styles.modalTitle, { color: C.text }]}>Make an Offer</Text>
                {offerItem && (
                  <View style={[styles.offerEventRow, { backgroundColor: C.surface, borderColor: C.border }]}>
                    <Image source={{ uri: offerItem.eventImage }} style={styles.offerThumb} />
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.offerEventTitle, { color: C.text }]} numberOfLines={1}>
                        {offerItem.eventTitle}
                      </Text>
                      <Text style={[styles.offerEventMeta, { color: C.textMuted }]}>
                        {offerItem.tierName} · Asking ${offerItem.resalePrice}
                      </Text>
                    </View>
                  </View>
                )}

                <Text style={[styles.offerLabel, { color: C.textSecondary }]}>Your offer amount (USD)</Text>
                <View style={[styles.offerInputWrap, { borderColor: C.border, backgroundColor: C.surface }]}>
                  <Text style={[styles.dollarSign, { color: C.primary }]}>$</Text>
                  <TextInput
                    style={[styles.offerInput, { color: C.text }]}
                    placeholder="0"
                    placeholderTextColor={C.textMuted}
                    keyboardType="decimal-pad"
                    value={offerAmount}
                    onChangeText={setOfferAmount}
                    autoFocus
                  />
                </View>

                {offerItem && (
                  <Text style={[styles.offerHint, { color: C.textMuted }]}>
                    Suggested: ${suggestedOffer(offerItem.resalePrice, 85)}–${suggestedOffer(offerItem.resalePrice, 95)}
                  </Text>
                )}

                <Text style={[styles.offerLabel, { color: C.textSecondary, marginTop: 12 }]}>Message (optional)</Text>
                <View style={[styles.offerNoteWrap, { borderColor: C.border, backgroundColor: C.surface }]}>
                  <TextInput
                    style={[styles.offerNote, { color: C.text }]}
                    placeholder="Hi, would you accept this price?"
                    placeholderTextColor={C.textMuted}
                    value={offerNote}
                    onChangeText={setOfferNote}
                    multiline
                    maxLength={200}
                  />
                </View>

                <View style={styles.modalActions}>
                  <Pressable style={[styles.cancelBtn, { borderColor: C.border }]} onPress={closeOfferModal}>
                    <Text style={[styles.cancelBtnText, { color: C.textSecondary }]}>Cancel</Text>
                  </Pressable>
                  <Pressable
                    style={[styles.sendBtn, { backgroundColor: C.primary, opacity: sendingOffer ? 0.7 : 1 }]}
                    onPress={submitOffer}
                    disabled={sendingOffer}
                  >
                    {sendingOffer
                      ? <ActivityIndicator size="small" color="#fff" />
                      : <Text style={styles.sendBtnText}>Send Offer</Text>
                    }
                  </Pressable>
                </View>
              </>
            )}
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingTop: 16, paddingBottom: 10 },
  eyebrow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginBottom: 3 },
  eyebrowText: { fontSize: 9, fontWeight: '900', letterSpacing: 1.4 },
  title: { fontSize: 26, fontWeight: '800', letterSpacing: -0.5 },
  subtitle: { fontSize: 13, marginTop: 2 },
  liveBadge: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 20, borderWidth: 1 },
  liveDot: { width: 6, height: 6, borderRadius: 3 },
  liveText: { fontSize: 11, fontWeight: '800', letterSpacing: 1 },
  marketStats: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: 14, marginHorizontal: 20, marginBottom: 10, paddingVertical: 10 },
  marketStat: { flex: 1, alignItems: 'center' },
  marketStatValue: { fontSize: 19, fontWeight: '900', lineHeight: 22 },
  marketStatLabel: { fontSize: 8, fontWeight: '800', letterSpacing: 0.8, marginTop: 2 },
  marketStatDivider: { width: 1, height: 28 },

  searchRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 20, paddingBottom: 10 },
  searchWrap: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 12, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 10 },
  searchInput: { flex: 1, fontSize: 14 },
  filterBtn: { width: 44, height: 44, borderRadius: 12, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  filterBadge: { position: 'absolute', top: -5, right: -5, width: 16, height: 16, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  filterBadgeText: { color: '#fff', fontSize: 9, fontWeight: '800' },
  viewToggle: { height: 44, flexDirection: 'row', borderWidth: 1, borderRadius: 12, padding: 3 },
  viewToggleBtn: { width: 31, alignItems: 'center', justifyContent: 'center', borderRadius: 8 },

  filterSheetHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20 },
  filterClearText: { fontSize: 14, fontWeight: '700' },
  filterSectionLabel: { fontSize: 10, fontWeight: '800', letterSpacing: 1, marginBottom: 10 },
  filterChipGroup: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 20 },
  filterChip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20, borderWidth: 1 },
  filterChipText: { fontSize: 13, fontWeight: '600' },
  applyBtn: { height: 52, borderRadius: 50, alignItems: 'center', justifyContent: 'center', marginTop: 4 },
  applyBtnText: { color: '#fff', fontSize: 15, fontWeight: '800' },

  list: { flex: 1 },
  listContent: { padding: 20, gap: 16 },
  activeChips: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 7 },
  activeChip: { flexDirection: 'row', alignItems: 'center', gap: 4, borderWidth: 1, borderRadius: 18, paddingHorizontal: 9, paddingVertical: 6 },
  activeChipText: { fontSize: 10, fontWeight: '800' },
  clearInlineText: { fontSize: 10, fontWeight: '700', textDecorationLine: 'underline' },

  banner: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 12, padding: 14, borderWidth: 1 },
  bannerText: { fontSize: 13, fontWeight: '600', lineHeight: 19, flex: 1 },

  empty: { alignItems: 'center', paddingTop: 60, gap: 10 },
  emptyTitle: { fontSize: 18, fontWeight: '700' },
  emptyText: { fontSize: 14, textAlign: 'center' },
  clearFiltersBtn: { borderWidth: 1, paddingHorizontal: 20, paddingVertical: 10, borderRadius: 20, marginTop: 4 },
  clearFiltersText: { fontSize: 13, fontWeight: '600' },

  card: { borderRadius: 16, borderWidth: 1, overflow: 'hidden' },
  cardImageWrap: { position: 'relative' },
  cardImage: { width: '100%', height: 160 },
  imageCategoryBadge: { position: 'absolute', left: 10, top: 10, borderRadius: 14, paddingHorizontal: 9, paddingVertical: 6 },
  imageCategoryText: { fontSize: 9, fontWeight: '900', letterSpacing: 0.4 },
  timeLeftBadge: { position: 'absolute', right: 10, top: 10, flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: 14, paddingHorizontal: 8, paddingVertical: 6 },
  timeLeftText: { fontSize: 9, fontWeight: '800' },
  cardBody: { padding: 14 },
  cardBadgeRow: { flexDirection: 'row', gap: 6, marginBottom: 8, flexWrap: 'wrap' },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 20, borderWidth: 1 },
  badgeText: { fontSize: 11, fontWeight: '700' },
  sellerRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  cardTitle: { fontSize: 17, lineHeight: 21, fontWeight: '900', letterSpacing: -0.2 },
  listedAge: { fontSize: 9, fontWeight: '600', marginTop: 3 },
  sellerTrust: { flexDirection: 'row', alignItems: 'center', gap: 5, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 6 },
  sellerTrustLabel: { fontSize: 8, fontWeight: '900', letterSpacing: 0.6 },
  eventFacts: { gap: 5, marginTop: 12 },
  factRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginBottom: 3 },
  cardMeta: { fontSize: 12, flex: 1 },

  priceRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 12 },
  marketValueRow: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', borderTopWidth: 1, marginTop: 13, paddingTop: 12, gap: 10 },
  resalePrice: { fontSize: 22, fontWeight: '900', letterSpacing: -0.5 },
  originalPrice: { fontSize: 11, marginTop: 2 },
  priceContext: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 3 },
  priceChangeBadge: { flexDirection: 'row', alignItems: 'center', gap: 2, borderRadius: 10, paddingHorizontal: 5, paddingVertical: 2 },
  priceChangeText: { fontSize: 9, fontWeight: '900' },
  sellerSummary: { alignItems: 'flex-end', flex: 1 },
  sellerName: { fontSize: 12, fontWeight: '800' },
  ticketTier: { fontSize: 10, marginTop: 3 },
  demandRow: { flexDirection: 'row', justifyContent: 'space-between', borderTopWidth: 1, marginTop: 11, paddingTop: 10 },
  demandItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  demandText: { fontSize: 10, fontWeight: '600' },
  cardActions: { flexDirection: 'row', gap: 9, marginTop: 13 },
  actionButtons: { flexDirection: 'row', gap: 8 },
  offerBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, paddingHorizontal: 12, paddingVertical: 11, borderRadius: 10, borderWidth: 1 },
  offerBtnText: { fontSize: 13, fontWeight: '600' },
  buyBtn: { flex: 1.3, flexDirection: 'row', gap: 6, paddingHorizontal: 16, paddingVertical: 11, borderRadius: 10, minWidth: 80, alignItems: 'center', justifyContent: 'center' },
  buyBtnText: { color: '#fff', fontSize: 13, fontWeight: '700' },
  manageListingBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderWidth: 1, borderRadius: 10, paddingVertical: 11, marginTop: 13 },
  manageListingText: { fontSize: 12, fontWeight: '900' },
  yourListingPill: { flexDirection: 'row', alignItems: 'center', gap: 5, borderWidth: 1, borderRadius: 20, paddingHorizontal: 11, paddingVertical: 8 },
  yourListingText: { color: '#F59E0B', fontSize: 12, fontWeight: '800' },

  compactCard: { flexDirection: 'row', borderWidth: 1, borderRadius: 14, padding: 10, gap: 11 },
  compactImage: { width: 78, height: 96, borderRadius: 10 },
  compactBody: { flex: 1, minWidth: 0 },
  compactTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  compactTitle: { flex: 1, fontSize: 14, fontWeight: '900' },
  compactMeta: { fontSize: 9, marginTop: 4 },
  compactBottom: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', marginTop: 9, gap: 7 },
  compactPriceRow: { flexDirection: 'row', alignItems: 'baseline', gap: 5 },
  compactPrice: { fontSize: 17, fontWeight: '900' },
  compactDelta: { fontSize: 9, fontWeight: '900' },
  compactActions: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  compactIconAction: { width: 32, height: 32, borderWidth: 1, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  compactAction: { height: 32, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, borderRadius: 9, paddingHorizontal: 11 },
  compactActionText: { color: '#fff', fontSize: 10, fontWeight: '900' },

  // Modals
  modalOverlay: { flex: 1, justifyContent: 'flex-end' },
  modalSheet: { borderTopLeftRadius: 28, borderTopRightRadius: 28, borderWidth: 1, paddingTop: 12, paddingHorizontal: 24, paddingBottom: 44 },
  handle: { width: 40, height: 4, borderRadius: 2, alignSelf: 'center', marginBottom: 20 },
  modalTitle: { fontSize: 22, fontWeight: '900', letterSpacing: -0.4, marginBottom: 16 },
  modalActions: { flexDirection: 'row', gap: 10, marginTop: 20 },
  cancelBtn: { flex: 1, height: 50, borderRadius: 50, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  cancelBtnText: { fontSize: 15, fontWeight: '600' },
  authPromptIcon: { width: 64, height: 64, borderRadius: 20, alignItems: 'center', justifyContent: 'center', alignSelf: 'center', marginBottom: 14 },
  authPromptTitle: { textAlign: 'center', marginBottom: 8 },
  authPromptText: { fontSize: 14, lineHeight: 21, textAlign: 'center', maxWidth: 310, alignSelf: 'center' },

  // Buy modal
  buyEventRow: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 14, borderWidth: 1, padding: 12, marginBottom: 14 },
  buyThumb: { width: 64, height: 64, borderRadius: 10 },
  buyEventTitle: { fontSize: 15, fontWeight: '700', marginBottom: 4, lineHeight: 20 },
  buyEventMeta: { fontSize: 12, marginBottom: 2 },
  buyPriceRow: { flexDirection: 'row', borderRadius: 12, borderWidth: 1, padding: 14, marginBottom: 14 },
  buyPriceItem: { flex: 1, alignItems: 'center', gap: 4 },
  buyPriceDivider: { width: 1, marginHorizontal: 6 },
  buyPriceLabel: { fontSize: 10, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.6 },
  buyPriceValue: { fontSize: 16, fontWeight: '800' },
  buyTrustRow: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 10, padding: 12, borderWidth: 1 },
  buyTrustText: { flex: 1, fontSize: 12, fontWeight: '600' },
  confirmBuyBtn: { flex: 2, height: 50, borderRadius: 50, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  confirmBuyText: { color: '#fff', fontSize: 15, fontWeight: '800' },
  shareBtn: { width: '100%', height: 52, borderRadius: 50, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, marginBottom: 12 },
  shareBtnText: { color: '#fff', fontSize: 15, fontWeight: '800' },

  // Offer modal
  offerEventRow: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 14, borderWidth: 1, padding: 12, marginBottom: 20 },
  offerThumb: { width: 52, height: 52, borderRadius: 8 },
  offerEventTitle: { fontSize: 14, fontWeight: '700', marginBottom: 4 },
  offerEventMeta: { fontSize: 12 },
  offerLabel: { fontSize: 13, fontWeight: '600', marginBottom: 8 },
  offerInputWrap: { flexDirection: 'row', alignItems: 'center', borderRadius: 14, borderWidth: 1.5, paddingHorizontal: 16, height: 58, marginBottom: 8 },
  dollarSign: { fontSize: 22, fontWeight: '800', marginRight: 4 },
  offerInput: { flex: 1, fontSize: 28, fontWeight: '800', letterSpacing: -0.5 },
  offerHint: { fontSize: 12, marginBottom: 4 },
  offerNoteWrap: { borderRadius: 12, borderWidth: 1, paddingHorizontal: 14, paddingVertical: 10, minHeight: 72 },
  offerNote: { fontSize: 14, lineHeight: 20 },
  sendBtn: { flex: 2, height: 50, borderRadius: 50, alignItems: 'center', justifyContent: 'center' },
  sendBtnText: { color: '#fff', fontSize: 15, fontWeight: '800' },

  // Success
  successWrap: { alignItems: 'center', paddingVertical: 16 },
  successIcon: { width: 90, height: 90, borderRadius: 45, alignItems: 'center', justifyContent: 'center', marginBottom: 16 },
  successTitle: { fontSize: 24, fontWeight: '900', marginBottom: 10 },
  successDesc: { fontSize: 14, lineHeight: 21, textAlign: 'center', marginBottom: 28, maxWidth: 300 },
  doneBtn: { width: '100%', height: 52, borderRadius: 50, alignItems: 'center', justifyContent: 'center' },
  doneBtnText: { color: '#fff', fontSize: 16, fontWeight: '800' },
});
