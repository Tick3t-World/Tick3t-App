import { useQuery } from '@tanstack/react-query';
import { TICK3T_API_URL } from '@/constants/api';
import { Linking } from 'react-native';
import { categoryTiles } from '@/context/eventCategories';
import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  View, Text, ScrollView, StyleSheet, Pressable, TextInput,
  StatusBar, Image, Animated, Dimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { useTheme } from '@/context/ThemeContext';
import { useApp } from '@/context/AppContext';
import EventCard from '@/components/EventCard';
import Logo from '@/components/Logo';
import FilterModal, { FilterState } from '@/components/FilterModal';
import NotificationCenter from '@/components/NotificationCenter';
import { EventCategory } from '@/types';

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const CARD_W = (SCREEN_WIDTH - 36 - 10) / 2;

const DEFAULT_FILTERS: FilterState = { location: '', categories: [], dateFilter: 'Any time', minPrice: '', maxPrice: '' };

type Place = { id: string; city: string; country: string };
type ExternalEvent = { id: string; title: string; url: string; when: string; venue: string; image: string | null; startsAt: string };
async function discoveryRequest<T>(path: string): Promise<T> {
  const response = await fetch(TICK3T_API_URL + path);
  if (!response.ok) throw new Error('Discovery unavailable');
  return response.json();
}
function ExternalDiscovery() {
  const { colors: C } = useTheme();
  const [selected, setSelected] = useState('');
  const places = useQuery({ queryKey: ['external-discovery-places'], queryFn: () => discoveryRequest<{ places: Place[] }>('/discovery/places'), staleTime: 600000, retry: false });
  const rows = places.data?.places ?? [];
  const place = rows.find(p => p.id === selected) ?? rows[0];
  const feed = useQuery({ queryKey: ['external-discovery-events', place?.id], enabled: !!place, retry: false, staleTime: 600000, queryFn: () => discoveryRequest<{ status: 'ready' | 'unavailable'; events: ExternalEvent[] }>('/discovery/external-events?place=' + encodeURIComponent(place!.id)) });
  if (!place) return null;
  const events = (feed.data?.events ?? []).filter(e => Date.parse(e.startsAt) > Date.now());
  return <View style={styles.section}>
    <Text style={[styles.sectionTitle, { color: C.text }]}>What's happening nearby</Text>
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingVertical: 12 }}>
      {rows.map(p => <Pressable accessibilityRole="button" accessibilityState={{ selected: p.id === place.id }} key={p.id} onPress={() => setSelected(p.id)} style={{ borderWidth: 1, borderColor: p.id === place.id ? C.primary : C.border, borderRadius: 18, padding: 10 }}>
        <Text style={{ color: C.text }}>{p.city}, {p.country}</Text>
      </Pressable>)}
    </ScrollView>
    {feed.isLoading ? <Text style={{ color: C.textMuted }}>Loading local events…</Text> : feed.isError || feed.data?.status === 'unavailable' ? <Pressable accessibilityRole="button" onPress={() => feed.refetch()}><Text style={{ color: C.textMuted }}>Local discovery unavailable. Tap to retry.</Text></Pressable> : !events.length ? <Text style={{ color: C.textMuted }}>No upcoming external events found for this location.</Text> : <View style={styles.twoCol}>
      {events.map(e => <Pressable key={e.id} accessibilityRole="link" onPress={() => { Linking.openURL(e.url).catch(() => {}); }} style={{ width: CARD_W, backgroundColor: C.card, borderWidth: 1, borderColor: C.border, borderRadius: 12, overflow: 'hidden' }}>
        {!!e.image && <Image source={{ uri: e.image }} style={{ width: '100%', aspectRatio: 2 }} resizeMode="cover" />}
        <View style={{ padding: 10, gap: 5 }}><Text style={{ color: C.textMuted, fontSize: 11 }}>External listing</Text><Text numberOfLines={2} style={{ color: C.text, fontWeight: '700' }}>{e.title}</Text><Text style={{ color: C.textMuted, fontSize: 12 }}>{e.when} · {e.venue}</Text><Text style={{ color: C.primary, fontSize: 12 }}>View on AllEvents ↗</Text></View>
      </Pressable>)}
    </View>}
    <Text style={{ color: C.textMuted, fontSize: 11, marginTop: 10 }}>Data from <Text accessibilityRole="link" onPress={() => { Linking.openURL('https://allevents.in').catch(() => {}); }} style={{ color: C.primary }}>AllEvents</Text>. Tickets are not sold by Tick3t for these listings.</Text>
  </View>;
}

export default function DiscoverScreen() {
  const { colors: C, isDark } = useTheme();
  const router = useRouter();
  const { events, discoveryStatus, retryDiscovery, watchlist, savedState, unreadCount } = useApp();
  const tiles = useMemo(() => categoryTiles(events), [events]);
  const savedCount = watchlist.size;
  const [showingSaved, setShowingSaved] = useState(false);
  const [notifVisible, setNotifVisible] = useState(false);
  const scrollRef = useRef<ScrollView>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState<EventCategory | null>(null);
  const [filterVisible, setFilterVisible] = useState(false);
  const [activeFilters, setActiveFilters] = useState<FilterState>(DEFAULT_FILTERS);

  // Hero slider
  const featured = useMemo(() => events.filter(event => event.featured).slice(0, 5), [events]);
  const slideCount = featured.length + 2;
  const [slide, setSlide] = useState(0);
  const fadeAnim = useRef(new Animated.Value(1)).current;

  const goTo = (next: number) => setSlide(next);
  useEffect(() => { setSlide(0); }, [slideCount]);
  useEffect(() => {
    const id = setInterval(() => setSlide(value => (value + 1) % slideCount), 6000);
    return () => clearInterval(id);
  }, [slideCount]);

  const almostSoldOut = useMemo(() => events.filter(e => e.available > 0 && e.available * 10 <= (e.activeCapacity ?? e.total) * 3), [events]);
  const trending = useMemo(() => events.filter(e => e.available > 0 && e.attendees >= 800), [events]);

  // Apply all filters
  const searchResults = useMemo(() => {
    let pool = events;
    const q = searchQuery.toLowerCase();
    if (q) pool = pool.filter(e =>
      e.title.toLowerCase().includes(q) ||
      e.location.toLowerCase().includes(q) ||
      e.organizer.toLowerCase().includes(q)
    );
    if (activeCategory && activeCategory !== 'All') pool = pool.filter(e => e.category === activeCategory);
    if (activeFilters.location) pool = pool.filter(e => e.location.toLowerCase().includes(activeFilters.location.toLowerCase()));
    if (activeFilters.categories.length) pool = pool.filter(e => activeFilters.categories.includes(e.category));
    if (activeFilters.minPrice || activeFilters.maxPrice) {
      pool = pool.filter(e => e.saleStatus !== 'scheduled' && e.saleStatus !== 'closed');
    }
    if (activeFilters.minPrice) pool = pool.filter(e => e.price >= Number(activeFilters.minPrice));
    if (activeFilters.maxPrice) pool = pool.filter(e => e.price <= Number(activeFilters.maxPrice));
    // Date filter
    if (activeFilters.dateFilter !== 'Any time') {
      const now = new Date();
      const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      pool = pool.filter(e => {
        const parsed = new Date(e.date);
        if (isNaN(parsed.getTime())) return true;
        const eventDay = new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate());
        switch (activeFilters.dateFilter) {
          case 'Today':
            return eventDay.getTime() === today.getTime();
          case 'This week': {
            // End of current week = the coming Sunday (or today if today is Sunday)
            const dayOfWeek = today.getDay(); // 0=Sun … 6=Sat
            const daysUntilSunday = dayOfWeek === 0 ? 0 : 7 - dayOfWeek;
            const weekEnd = new Date(today);
            weekEnd.setDate(today.getDate() + daysUntilSunday);
            return eventDay >= today && eventDay <= weekEnd;
          }
          case 'This weekend': {
            // Saturday and Sunday of the current week.
            // If today is Sunday (0), Saturday was yesterday (-1 day).
            // Otherwise, days until Saturday = 6 - dayOfWeek.
            const dayOfWeek = today.getDay(); // 0=Sun … 6=Sat
            const daysToSaturday = dayOfWeek === 0 ? -1 : 6 - dayOfWeek;
            const saturday = new Date(today);
            saturday.setDate(today.getDate() + daysToSaturday);
            const sunday = new Date(saturday);
            sunday.setDate(saturday.getDate() + 1);
            // Only show dates >= today (yesterday's Saturday is excluded when today is Sunday)
            return eventDay >= today &&
              (eventDay.getTime() === saturday.getTime() || eventDay.getTime() === sunday.getTime());
          }
          case 'This month':
            return eventDay.getFullYear() === today.getFullYear() &&
              eventDay.getMonth() === today.getMonth() &&
              eventDay >= today;
          case 'Next 3 months': {
            const threeMonthsOut = new Date(today);
            threeMonthsOut.setMonth(today.getMonth() + 3);
            return eventDay >= today && eventDay <= threeMonthsOut;
          }
          default:
            return true;
        }
      });
    }
    return pool;
  }, [events, searchQuery, activeCategory, activeFilters]);

  const hasActiveFilters =
    activeFilters.location !== '' ||
    activeFilters.categories.length > 0 ||
    activeFilters.dateFilter !== 'Any time' ||
    activeFilters.minPrice !== '' ||
    activeFilters.maxPrice !== '';

  const activeFilterCount =
    (activeFilters.location ? 1 : 0) +
    activeFilters.categories.length +
    (activeFilters.dateFilter !== 'Any time' ? 1 : 0) +
    (activeFilters.minPrice || activeFilters.maxPrice ? 1 : 0);

  const showingResults = (searchQuery.length > 0 || activeCategory !== null || hasActiveFilters) && !showingSaved;
  const current = featured[slide];
  const giftSlide = slide === featured.length + 1;

  // Saved events list
  function browseAll() {
    setShowingSaved(false);
    setSearchQuery('');
    setActiveFilters(DEFAULT_FILTERS);
    setActiveCategory('All');
    scrollRef.current?.scrollTo({ y: 360, animated: true });
  }
  const savedEvents = useMemo(() => events.filter(e => watchlist.has(e.id)), [events, watchlist]);

  return (
    <View style={{ flex: 1, backgroundColor: C.background }}>
      <StatusBar barStyle="light-content" translucent backgroundColor="transparent" />

      <ScrollView ref={scrollRef} showsVerticalScrollIndicator={false}>

        {/* ── Hero slideshow (full-bleed, search bar is sticky outside) ──── */}
        <View style={styles.heroWrap}>
          {/* Background images */}
          {featured.map((s, i) => !!s.image && (
            <Image key={s.id} source={{ uri: s.image }}
              style={[StyleSheet.absoluteFillObject, { opacity: i === slide ? 1 : 0 }]}
              resizeMode="cover"
            />
          ))}

          {giftSlide && <View accessible={false} pointerEvents="none" style={{ position: 'absolute', top: 152, right: 24, width: 172, height: 104, borderRadius: 12, borderWidth: 1, borderColor: '#60a5fa', backgroundColor: '#102d4a', padding: 14, justifyContent: 'space-between', transform: [{ rotate: '-6deg' }] }}>
            <Text style={{ color: '#fff', fontWeight: '800', fontSize: 20 }}>Tick3t</Text>
            <Text style={{ color: '#c4e3ff', fontSize: 11, letterSpacing: 2 }}>GIFT CARD</Text>
          </View>}
          {/* Gradient scrims */}
          <View style={StyleSheet.absoluteFillObject} pointerEvents="none">
            <LinearGradient
              colors={['rgba(5,12,24,0.6)', 'transparent']}
              style={{ height: 180 }}
            />
            <View style={{ flex: 1 }} />
            <LinearGradient
              colors={['transparent', 'rgba(5,12,24,0.88)']}
              style={{ height: 280 }}
            />
          </View>

          {/* ── Slide event info ─────────────────────────────────────────── */}
          {current ? <Animated.View style={[styles.slideInfo, { opacity: fadeAnim }]}>
            <View style={styles.heroCategoryBadge}>
              <Text style={styles.heroCategoryText}>{current.category}</Text>
            </View>
            <Text style={styles.heroTitle} numberOfLines={2}>{current.title}</Text>
            <Text style={styles.heroDesc} numberOfLines={2}>{current.description}</Text>
            <View style={styles.heroMeta}>
              <View style={styles.heroMetaItem}>
                <Ionicons name="calendar-outline" size={12} color="rgba(255,255,255,0.6)" />
                <Text style={styles.heroMetaText}>{current.date} · {current.time}</Text>
              </View>
              <View style={styles.heroMetaItem}>
                <Ionicons name="location-outline" size={12} color="rgba(255,255,255,0.6)" />
                <Text style={styles.heroMetaText}>{current.location}</Text>
              </View>
            </View>
            <View style={styles.heroCTAs}>
              <Pressable style={styles.ctaWhite} onPress={() => router.push(`/event/${current.id}`)}>
                <Text style={styles.ctaWhiteText}>Get Tickets</Text>
              </Pressable>
              <Pressable
                style={styles.ctaOutline}
                onPress={browseAll}
              >
                <Text style={styles.ctaOutlineText}>Browse Events</Text>
              </Pressable>
            </View>
          </Animated.View> : <View style={styles.slideInfo}>
            <Text style={styles.heroTitle}>{giftSlide ? "Give an experience." : "Life happens live."}</Text>
            <Text style={styles.heroDesc}>{giftSlide ? "Explore gift cards and vouchers." : "Find your next experience."}</Text>
            <Pressable style={[styles.ctaWhite, { alignSelf: "flex-start" }]} onPress={giftSlide ? () => router.push({ pathname: "/gift-cards", params: { section: "gift" } }) : browseAll}>
              <Text style={styles.ctaWhiteText}>{giftSlide ? "Explore gift cards" : "Browse Events"}</Text>
            </Pressable>
          </View>}

          {/* Controls */}
          {slideCount > 1 && <View style={styles.slideControls}>
            <View style={styles.slideArrows}>
              <Pressable style={styles.arrowBtn} onPress={() => goTo((slide - 1 + slideCount) % slideCount)}>
                <Ionicons name="chevron-back" size={18} color="rgba(255,255,255,0.8)" />
              </Pressable>
              <Pressable style={styles.arrowBtn} onPress={() => goTo((slide + 1) % slideCount)}>
                <Ionicons name="chevron-forward" size={18} color="rgba(255,255,255,0.8)" />
              </Pressable>
            </View>
            <View style={styles.dotsRow}>
              {Array.from({ length: slideCount }, (_, i) => (
                <Pressable key={i} onPress={() => goTo(i)}>
                  <View style={[styles.dot, i === slide && styles.dotActive]} />
                </Pressable>
              ))}
              <Text style={styles.slideCounter}>{String(slide + 1).padStart(2, '0')} / {String(slideCount).padStart(2, '0')}</Text>
            </View>
          </View>}
        </View>

        {!showingSaved && !showingResults && <>
          <View style={[styles.section, { gap: 8 }]}>
            {[
              { title: 'Make plans', label: 'Discover events', onPress: browseAll },
              { title: 'Give an experience', label: 'Gift cards & vouchers', onPress: () => router.push({ pathname: '/gift-cards', params: { section: 'gift' } }) },
              { title: 'Find a ticket', label: 'Ticket resale marketplace', onPress: () => router.push('/(tabs)/marketplace') },
            ].map(item => <Pressable key={item.title} accessibilityRole="button" onPress={item.onPress} style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderWidth: 1, borderColor: C.border, borderRadius: 12, backgroundColor: C.card, padding: 14 }}>
              <View><Text style={{ color: C.text, fontSize: 17, fontWeight: '700' }}>{item.title}</Text><Text style={{ color: C.textMuted, fontSize: 12 }}>{item.label}</Text></View><Text style={{ color: C.primary, fontSize: 20 }}>↗</Text>
            </Pressable>)}
          </View>
          <ExternalDiscovery />
        </>}
        {discoveryStatus !== 'ready' && !showingSaved ? (
          <View style={styles.section}>
            <Text accessibilityLiveRegion="polite" style={{ color: C.text }}>
              {discoveryStatus === 'error' ? 'Could not load events.' : discoveryStatus === 'loading' ? 'Loading events…' : 'No upcoming events yet.'}
            </Text>
            {discoveryStatus !== 'loading' && (
              <Pressable accessibilityRole="button" onPress={retryDiscovery}>
                <Text style={{ color: C.primary, paddingVertical: 14 }}>{discoveryStatus === 'error' ? 'Retry' : 'Refresh'}</Text>
              </Pressable>
            )}
          </View>
        ) : <>
        {/* ── Saved events ──────────────────────────────────────────────────── */}
        {showingSaved && (
          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Text style={[styles.sectionTitle, { color: C.text }]}>Saved Events</Text>
                {savedCount > 0 && (
                  <View style={[styles.limitedPill, { backgroundColor: '#F8717120', borderColor: '#F8717150' }]}>
                    <Ionicons name="heart" size={10} color="#F87171" />
                    <Text style={[styles.limitedText, { color: '#F87171' }]}>{savedCount}</Text>
                  </View>
                )}
              </View>
              {savedCount > 0 && (
                <Pressable onPress={() => setShowingSaved(false)}>
                  <Text style={{ color: C.primary, fontSize: 13, fontWeight: '600' }}>Done</Text>
                </Pressable>
              )}
            </View>
            {savedState.status !== 'ready' ? (
              <Pressable style={styles.savedEmptyBox} disabled={savedState.status === 'loading'} onPress={savedState.retry}>
                <Text style={{ color: C.text }}>{savedState.status === 'error' ? 'Saved events unavailable. Tap to retry.' : 'Checking saved events…'}</Text>
              </Pressable>
            ) : savedEvents.length === 0 ? (
              <View style={styles.savedEmptyBox}>
                <Ionicons name="heart-outline" size={52} color={C.textMuted} />
                <Text style={[styles.savedEmptyTitle, { color: C.text }]}>No saved events yet</Text>
                <Text style={[styles.savedEmptyText, { color: C.textMuted }]}>
                  Tap the ♥ on any event to save it here for easy access.
                </Text>
                <Pressable
                  style={[styles.savedExploreCta, { backgroundColor: C.primary }]}
                  onPress={() => setShowingSaved(false)}
                >
                  <Ionicons name="compass-outline" size={16} color="#fff" />
                  <Text style={styles.savedExploreCtaText}>Explore Events</Text>
                </Pressable>
              </View>
            ) : (
              <View style={styles.twoCol}>
                {savedEvents.map(e => <EventCard key={e.id} event={e} variant="grid" />)}
              </View>
            )}
          </View>
        )}

        {/* ── Search / filter results ─────────────────────────────────────── */}
        {!showingSaved && showingResults ? (
          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <Text style={[styles.sectionTitle, { color: C.text }]}>
                {searchQuery ? `"${searchQuery}"` : activeCategory ?? 'Filtered'}
                <Text style={{ color: C.textMuted, fontSize: 14 }}> ({searchResults.length})</Text>
              </Text>
              <Pressable onPress={() => { setSearchQuery(''); setActiveCategory(null); setActiveFilters(DEFAULT_FILTERS); }}>
                <Text style={{ color: C.primary, fontSize: 13, fontWeight: '600' }}>Clear ✕</Text>
              </Pressable>
            </View>
            {activeFilters.dateFilter !== 'Any time' && (
              <View style={styles.dateChipRow}>
                <Text style={[styles.dateChipLabel, { color: C.textMuted }]}>Showing:</Text>
                <View style={[styles.dateChip, { backgroundColor: C.primary + '22', borderColor: C.primary + '55' }]}>
                  <Ionicons name="calendar-outline" size={12} color={C.primary} />
                  <Text style={[styles.dateChipText, { color: C.primary }]}>{activeFilters.dateFilter}</Text>
                  <Pressable
                    onPress={() => setActiveFilters(f => ({ ...f, dateFilter: 'Any time' }))}
                    hitSlop={8}
                  >
                    <Ionicons name="close" size={12} color={C.primary} />
                  </Pressable>
                </View>
              </View>
            )}
            {searchResults.length === 0 ? (
              <View style={styles.emptyBox}>
                <Ionicons name="search-outline" size={48} color={C.textMuted} />
                <Text style={[styles.emptyTitle, { color: C.text, marginTop: 12 }]}>No events found</Text>
                <Text style={[styles.emptyText, { color: C.textMuted }]}>Try adjusting your search or filters.</Text>
              </View>
            ) : (
              <View style={styles.twoCol}>
                {searchResults.map(e => <EventCard key={e.id} event={e} variant="grid" />)}
              </View>
            )}
          </View>
        ) : !showingSaved && (
          <>
            {/* ── Browse by Category ── */}
            {tiles.length > 0 && <View style={styles.section}>
              <Text style={[styles.sectionTitle, { color: C.text }]}>Browse by Category</Text>
              <View style={[styles.catGrid, { marginTop: 14 }]}>
                {tiles.map(cat => (
                  <Pressable key={cat.label} style={[styles.catTile, { backgroundColor: C.primary }]} onPress={() => setActiveCategory(cat.label)}>
                    {!!cat.image && <Image source={{ uri: cat.image }} style={StyleSheet.absoluteFillObject} resizeMode="cover" />}
                    <View style={styles.catBottomScrim} />
                    <View style={styles.catContent}>
                      <Text style={styles.catLabel}>{cat.label}</Text>
                      <Text style={styles.catTagline}>{cat.count} {cat.count === 1 ? 'event' : 'events'}</Text>
                    </View>
                  </Pressable>
                ))}
              </View>
            </View>}

            {events.length === 0 && <View style={styles.section}><Text style={{ color: C.textMuted }}>No upcoming Tick3t events yet.</Text><Pressable onPress={retryDiscovery}><Text style={{ color: C.primary, paddingVertical: 12 }}>Refresh</Text></Pressable></View>}
            {/* ── Almost Sold Out ── */}
            {almostSoldOut.length > 0 && (
              <View style={styles.section}>
                <View style={styles.sectionHeader}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <Text style={[styles.sectionTitle, { color: C.text }]}>Almost Sold Out</Text>
                    <View style={[styles.limitedPill, { backgroundColor: '#EF444420', borderColor: '#EF444450' }]}>
                      <Ionicons name="time-outline" size={10} color="#F87171" />
                      <Text style={[styles.limitedText, { color: '#F87171' }]}>Limited</Text>
                    </View>
                  </View>
                </View>
                <View style={styles.twoCol}>
                  {almostSoldOut.map(e => (
                    <View key={e.id} style={{ position: 'relative' }}>
                      <EventCard event={e} variant="grid" />
                      <View style={styles.leftBadge}>
                        <Text style={styles.leftBadgeText}>{e.available} left</Text>
                      </View>
                    </View>
                  ))}
                </View>
              </View>
            )}

            {/* ── Trending Events ── */}
            {trending.length > 0 && <View style={styles.section}>
              <View style={styles.sectionHeader}>
                <Text style={[styles.sectionTitle, { color: C.text }]}>Trending Events</Text>
              <Pressable
                  style={[styles.viewAllPill, { borderColor: C.border }]}
                  onPress={browseAll}
                >
                  <Text style={[styles.viewAllText, { color: C.textSecondary }]}>View all</Text>
                </Pressable>
              </View>
              <View style={styles.twoCol}>
                {trending.map(e => <EventCard key={e.id} event={e} variant="grid" />)}
              </View>
            </View>}

            {/* ── See All CTA ── */}
            <View style={styles.ctaRow}>
              <Pressable
                style={[styles.seeAllBtn, { backgroundColor: C.primary }]}
                onPress={browseAll}
              >
                <Ionicons name="calendar-outline" size={16} color="#fff" />
                <Text style={styles.seeAllText}>See All Events</Text>
              </Pressable>
            </View>

            {/* ── Why Tick3t ── */}
            <View style={styles.whySection}>
              <Text style={[styles.sectionTitle, { color: C.text, marginBottom: 4 }]}>Why Tick3t?</Text>
              <Text style={[styles.whySubtitle, { color: C.textMuted }]}>The smarter way to experience events</Text>

              <View style={styles.whyGrid}>
                {[
                  {
                    icon: 'cube-outline' as const,
                    title: 'Ticket Vault',
                    desc: 'Open your tickets and retrieve admission codes in your Vault.',
                    gradColors: ['#1a2a4a', '#0f1e35'] as [string, string],
                    accent: '#60A5FA',
                  },
                  {
                    icon: 'shield-checkmark-outline' as const,
                    title: 'Saved Events',
                    desc: 'Save events to find them again when you sign in.',
                    gradColors: ['#1a3a2a', '#0f2820'] as [string, string],
                    accent: '#34d399',
                  },
                  {
                    icon: 'storefront-outline' as const,
                    title: 'Ticket Resale',
                    desc: 'Browse resale listings and make offers on available tickets.',
                    gradColors: ['#2a1a3a', '#1f1030'] as [string, string],
                    accent: '#a78bfa',
                  },
                  {
                    icon: 'color-palette-outline' as const,
                    title: 'Custom Keys',
                    desc: 'Personalised digital ticket designs that are as unique as the event.',
                    gradColors: ['#3a2a1a', '#2a1a0f'] as [string, string],
                    accent: '#fb923c',
                  },
                ].map((item, i) => (
                  <LinearGradient
                    key={i}
                    colors={isDark ? item.gradColors : ['#f8fafc', '#f1f5f9']}
                    style={[styles.whyCard, { borderColor: isDark ? item.accent + '30' : C.border }]}
                  >
                    <View style={[styles.whyIconCircle, { backgroundColor: item.accent + '20' }]}>
                      <Ionicons name={item.icon} size={22} color={item.accent} />
                    </View>
                    <Text style={[styles.whyTitle, { color: C.text }]}>{item.title}</Text>
                    <Text style={[styles.whyDesc, { color: C.textMuted }]}>{item.desc}</Text>
                  </LinearGradient>
                ))}
              </View>
            </View>

            <View style={{ height: 110 }} />
          </>
        )}
        </>}
      </ScrollView>

      {/* ── Sticky search header (floats above ScrollView) ──────────────── */}
      <SafeAreaView edges={['top']} style={styles.stickyHeader}>
        <View style={styles.stickyLogoRow}>
          <Logo size="md" light />
        </View>
        <View style={styles.stickySearchRow}>
          {/* Bell */}
          <Pressable
            style={[styles.stickyBellBtn, unreadCount > 0 && { borderColor: 'rgba(239,68,68,0.5)' }]}
            onPress={() => setNotifVisible(true)}
          >
            <Ionicons name={unreadCount > 0 ? 'notifications' : 'notifications-outline'} size={18} color="#fff" />
            {unreadCount > 0 && (
              <View style={styles.bellBadge}>
                <Text style={styles.bellBadgeText}>{unreadCount > 9 ? '9+' : unreadCount}</Text>
              </View>
            )}
          </Pressable>
          <View style={[styles.stickySearchBar, { flex: 1 }]}>
            <Ionicons name="search" size={16} color="rgba(255,255,255,0.55)" style={{ marginRight: 8 }} />
            <TextInput
              style={styles.stickySearchInput}
              placeholder="Search events, artists or venues…"
              placeholderTextColor="rgba(255,255,255,0.4)"
              value={searchQuery}
              onChangeText={t => { setSearchQuery(t); setActiveCategory(null); setShowingSaved(false); }}
              returnKeyType="search"
            />
            {searchQuery.length > 0 && (
              <Pressable onPress={() => setSearchQuery('')} hitSlop={8}>
                <Ionicons name="close-circle" size={16} color="rgba(255,255,255,0.45)" />
              </Pressable>
            )}
          </View>
          <Pressable
            style={[styles.stickyHeartBtn, showingSaved && { backgroundColor: '#F87171', borderColor: '#F87171' }]}
            onPress={() => { setShowingSaved(s => !s); setSearchQuery(''); setActiveCategory(null); setActiveFilters(DEFAULT_FILTERS); }}
          >
            <Ionicons name={showingSaved ? 'heart' : 'heart-outline'} size={18} color="#fff" />
            {savedCount > 0 && !showingSaved && (
              <View style={styles.savedBadge}>
                <Text style={styles.savedBadgeText}>{savedCount}</Text>
              </View>
            )}
          </Pressable>
          <Pressable
            style={[styles.stickyFilterBtn, hasActiveFilters && { backgroundColor: C.primary, borderColor: C.primary }]}
            onPress={() => { setFilterVisible(true); setShowingSaved(false); }}
          >
            <Ionicons name="options-outline" size={18} color="#fff" />
            {activeFilterCount > 0 && (
              <View style={styles.filterBadge}>
                <Text style={styles.filterBadgeText}>{activeFilterCount}</Text>
              </View>
            )}
          </Pressable>
        </View>
        {hasActiveFilters && (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={{ marginBottom: 8 }}
            contentContainerStyle={{ gap: 6, paddingHorizontal: 16 }}
          >
            {activeFilters.location ? (
              <View style={styles.stickyChip}>
                <Ionicons name="location-outline" size={11} color="#fff" />
                <Text style={styles.stickyChipText}>{activeFilters.location}</Text>
              </View>
            ) : null}
            {activeFilters.categories.map(cat => (
              <View key={cat} style={styles.stickyChip}>
                <Text style={styles.stickyChipText}>{cat}</Text>
              </View>
            ))}
            {activeFilters.dateFilter !== 'Any time' && (
              <View style={styles.stickyChip}>
                <Ionicons name="calendar-outline" size={11} color="#fff" />
                <Text style={styles.stickyChipText}>{activeFilters.dateFilter}</Text>
              </View>
            )}
            <Pressable
              style={[styles.stickyChip, { backgroundColor: 'rgba(239,68,68,0.55)', borderColor: 'rgba(239,68,68,0.7)' }]}
              onPress={() => { setActiveFilters(DEFAULT_FILTERS); setActiveCategory(null); setSearchQuery(''); }}
            >
              <Text style={styles.stickyChipText}>Clear all</Text>
              <Ionicons name="close" size={11} color="#fff" />
            </Pressable>
          </ScrollView>
        )}
      </SafeAreaView>

      {/* Filter modal */}
      <FilterModal
        visible={filterVisible}
        onClose={() => setFilterVisible(false)}
        onApply={setActiveFilters}
        activeFilters={activeFilters}
      />

      {/* Notification center */}
      <NotificationCenter visible={notifVisible} onClose={() => setNotifVisible(false)} />
    </View>
  );
}

const styles = StyleSheet.create({
  // ── Sticky header (sits above ScrollView, absolute positioned) ──────────
  stickyHeader: {
    position: 'absolute', top: 0, left: 0, right: 0, zIndex: 30,
    backgroundColor: 'rgba(5,12,24,0.78)',
  },
  stickyLogoRow: { paddingHorizontal: 16, paddingTop: 4, paddingBottom: 8 },
  stickySearchRow: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingBottom: 10 },
  stickySearchBar: {
    flex: 1, flexDirection: 'row', alignItems: 'center', height: 44,
    borderRadius: 50, borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.18)',
    backgroundColor: 'rgba(255,255,255,0.08)',
    paddingHorizontal: 14,
  },
  stickySearchInput: { flex: 1, fontSize: 14, paddingVertical: 0, color: '#fff' },
  stickyBellBtn: {
    width: 34, height: 34, borderRadius: 17, borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.25)', backgroundColor: 'rgba(255,255,255,0.12)',
    alignItems: 'center', justifyContent: 'center', position: 'relative',
  },
  bellBadge: {
    position: 'absolute', top: -4, right: -4, minWidth: 16, height: 16,
    borderRadius: 8, backgroundColor: '#EF4444', alignItems: 'center', justifyContent: 'center',
    paddingHorizontal: 3,
  },
  bellBadgeText: { color: '#fff', fontSize: 9, fontWeight: '900' },
  stickyHeartBtn: {
    width: 42, height: 42, borderRadius: 12, borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.25)', backgroundColor: 'rgba(255,255,255,0.12)',
    alignItems: 'center', justifyContent: 'center', position: 'relative',
  },
  savedBadge: {
    position: 'absolute', top: -5, right: -5, minWidth: 16, height: 16,
    borderRadius: 8, backgroundColor: '#F87171', alignItems: 'center', justifyContent: 'center',
    paddingHorizontal: 3,
  },
  savedBadgeText: { color: '#fff', fontSize: 9, fontWeight: '900' },
  savedEmptyBox: { alignItems: 'center', paddingVertical: 48, gap: 10 },
  savedEmptyTitle: { fontSize: 18, fontWeight: '800', letterSpacing: -0.3 },
  savedEmptyText: { fontSize: 13, textAlign: 'center', maxWidth: 240, lineHeight: 19 },
  savedExploreCta: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 20, paddingVertical: 12, borderRadius: 24, marginTop: 8 },
  savedExploreCtaText: { color: '#fff', fontSize: 14, fontWeight: '700' },
  stickyFilterBtn: {
    width: 44, height: 44, borderRadius: 50, borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.18)',
    backgroundColor: 'rgba(255,255,255,0.08)',
    alignItems: 'center', justifyContent: 'center', position: 'relative',
  },
  filterBadge: { position: 'absolute', top: -4, right: -4, width: 16, height: 16, borderRadius: 8, backgroundColor: '#EF4444', alignItems: 'center', justifyContent: 'center' },
  filterBadgeText: { color: '#fff', fontSize: 9, fontWeight: '800' },
  stickyChip: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    paddingHorizontal: 10, paddingVertical: 5, borderRadius: 20,
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.2)',
    backgroundColor: 'rgba(255,255,255,0.1)',
  },
  stickyChipText: { fontSize: 11, fontWeight: '600', color: '#fff' },

  // ── Hero ─────────────────────────────────────────────────────────────────
  heroWrap: { width: '100%', height: 480, position: 'relative', backgroundColor: '#050c18' },

  slideInfo: { position: 'absolute', bottom: 52, left: 0, right: 0, paddingHorizontal: 20 },
  heroCategoryBadge: { alignSelf: 'flex-start', backgroundColor: 'rgba(22,163,74,0.9)', paddingHorizontal: 12, paddingVertical: 5, borderRadius: 50, marginBottom: 10 },
  heroCategoryText: { color: '#fff', fontSize: 11, fontWeight: '700', letterSpacing: 0.5 },
  heroTitle: { color: '#fff', fontSize: 26, fontWeight: '900', letterSpacing: -0.5, marginBottom: 8, lineHeight: 32 },
  heroDesc: { color: 'rgba(255,255,255,0.72)', fontSize: 13, lineHeight: 18, marginBottom: 10 },
  heroMeta: { gap: 4, marginBottom: 14 },
  heroMetaItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  heroMetaText: { color: 'rgba(255,255,255,0.68)', fontSize: 12 },
  heroCTAs: { flexDirection: 'row', gap: 10 },
  ctaWhite: { backgroundColor: '#fff', borderRadius: 50, paddingHorizontal: 22, paddingVertical: 11 },
  ctaWhiteText: { color: '#050C18', fontSize: 14, fontWeight: '800' },
  ctaOutline: { borderRadius: 50, borderWidth: 1, borderColor: 'rgba(255,255,255,0.35)', paddingHorizontal: 22, paddingVertical: 11, backgroundColor: 'rgba(255,255,255,0.10)' },
  ctaOutlineText: { color: '#fff', fontSize: 14, fontWeight: '600' },

  slideControls: { position: 'absolute', bottom: 12, left: 0, right: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20 },
  slideArrows: { flexDirection: 'row', gap: 8 },
  arrowBtn: { width: 32, height: 32, borderRadius: 16, borderWidth: 1, borderColor: 'rgba(255,255,255,0.25)', alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.10)' },
  dotsRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: 'rgba(255,255,255,0.35)' },
  dotActive: { width: 20, borderRadius: 4, backgroundColor: '#fff' },
  slideCounter: { color: 'rgba(255,255,255,0.45)', fontSize: 11, fontFamily: 'monospace', marginLeft: 4 },

  section: { paddingHorizontal: 18, paddingTop: 26 },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 },
  dateChipRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 14 },
  dateChipLabel: { fontSize: 13 },
  dateChip: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 20, borderWidth: 1 },
  dateChipText: { fontSize: 13, fontWeight: '600' },
  sectionTitle: { fontSize: 18, fontWeight: '800', letterSpacing: -0.3 },
  limitedPill: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 20, borderWidth: 1 },
  limitedText: { fontSize: 10, fontWeight: '700' },
  viewAllPill: { paddingHorizontal: 12, paddingVertical: 5, borderRadius: 20, borderWidth: 1 },
  viewAllText: { fontSize: 12, fontWeight: '600' },

  catGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  catTile: { width: CARD_W, aspectRatio: 4 / 3, borderRadius: 14, overflow: 'hidden', position: 'relative' },
  catBottomScrim: { position: 'absolute', bottom: 0, left: 0, right: 0, height: '60%', backgroundColor: 'rgba(5,12,24,0.72)' },
  catContent: { position: 'absolute', bottom: 0, left: 0, right: 0, padding: 10 },
  catLabel: { color: '#fff', fontSize: 13, fontWeight: '700', marginBottom: 2 },
  catTagline: { color: 'rgba(255,255,255,0.65)', fontSize: 10, lineHeight: 13 },

  twoCol: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  leftBadge: { position: 'absolute', top: -4, right: -4, zIndex: 5, backgroundColor: '#EF4444', borderRadius: 12, paddingHorizontal: 8, paddingVertical: 3 },
  leftBadgeText: { color: '#fff', fontSize: 10, fontWeight: '800' },

  ctaRow: { alignItems: 'center', paddingTop: 26, paddingHorizontal: 18 },
  seeAllBtn: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 50, paddingVertical: 14, width: '100%', justifyContent: 'center' },
  seeAllText: { color: '#fff', fontSize: 15, fontWeight: '800' },

  // Why Tick3t
  whySection: { paddingHorizontal: 18, paddingTop: 32 },
  whySubtitle: { fontSize: 13, marginBottom: 18, marginTop: 2 },
  whyGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  whyCard: { width: CARD_W, borderRadius: 16, borderWidth: 1, padding: 16 },
  whyIconCircle: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
  whyTitle: { fontSize: 14, fontWeight: '800', marginBottom: 6, letterSpacing: -0.2 },
  whyDesc: { fontSize: 11, lineHeight: 16 },

  emptyBox: { alignItems: 'center', paddingVertical: 48 },
  emptyTitle: { fontSize: 18, fontWeight: '700', marginBottom: 8 },
  emptyText: { fontSize: 14 },

});
