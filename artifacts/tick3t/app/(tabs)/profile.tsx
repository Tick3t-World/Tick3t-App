import Constants from 'expo-constants';
import SupportConversation from '@/components/SupportConversation';
import { TICK3T_API_URL } from '@/constants/api';
import React, { useState, useRef, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { customFetch } from '@workspace/api-client-react';
import {
  View, Text, ScrollView, StyleSheet, Pressable, TextInput, Alert, Image,
  Modal, KeyboardAvoidingView, Platform, Switch, Linking, Animated,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { useRouter } from 'expo-router';
import { useTheme } from '@/context/ThemeContext';
import { requestPasswordReset, useAuth } from '@/context/AuthContext';
import { useApp } from '@/context/AppContext';
import AuthPrompt from '@/components/AuthPrompt';

// ── Shared bottom-sheet wrapper ───────────────────────────────────────────────

function BottomSheet({
  visible, onClose, title, children,
}: { visible: boolean; onClose: () => void; title: string; children: React.ReactNode }) {
  const { colors: C } = useTheme();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView style={{ flex: 1, justifyContent: 'flex-end' }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Pressable style={StyleSheet.absoluteFillObject} onPress={onClose} />
        <View style={[bs.sheet, { backgroundColor: C.card, borderColor: C.border }]}>
          <View style={[bs.handle, { backgroundColor: C.border }]} />
          <View style={bs.sheetHeader}>
            <Text style={[bs.sheetTitle, { color: C.text }]}>{title}</Text>
            <Pressable onPress={onClose} style={[bs.closeBtn, { backgroundColor: C.surface }]}>
              <Ionicons name="close" size={18} color={C.textSecondary} />
            </Pressable>
          </View>
          {children}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const bs = StyleSheet.create({
  sheet: { borderTopLeftRadius: 28, borderTopRightRadius: 28, borderWidth: 1, paddingTop: 12, paddingHorizontal: 24, paddingBottom: 44 },
  handle: { width: 40, height: 4, borderRadius: 2, alignSelf: 'center', marginBottom: 16 },
  sheetHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20 },
  sheetTitle: { fontSize: 20, fontWeight: '900', letterSpacing: -0.3 },
  closeBtn: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
});

// ── Buzzing avatar for ongoing events ────────────────────────────────────────

function BuzzingRing({ color, initials }: { color: string; initials: string }) {
  const [pulse] = useState(() => new Animated.Value(1));

  useEffect(() => {
    const anim = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1.3, duration: 600, useNativeDriver: false }),
        Animated.timing(pulse, { toValue: 1, duration: 600, useNativeDriver: false }),
      ])
    );
    anim.start();
    return () => anim.stop();
  }, [pulse]);

  return (
    <View style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
      <Animated.View style={{
        position: 'absolute', width: 44, height: 44, borderRadius: 22,
        borderWidth: 2.5, borderColor: color,
        opacity: pulse.interpolate({ inputRange: [1, 1.3], outputRange: [0.85, 0] }),
        transform: [{ scale: pulse.interpolate({ inputRange: [1, 1.3], outputRange: [1, 1.3] }) }],
      }} />
      <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: color + '28',
        alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: color }}>
        <Text style={{ color, fontSize: 13, fontWeight: '900' }}>{initials}</Text>
      </View>
    </View>
  );
}

// ── Date helpers ─────────────────────────────────────────────────────────────

function parseDateStr(s: string): Date {
  const d = new Date(s); d.setHours(0, 0, 0, 0); return d;
}
function todayDate(): Date {
  const d = new Date(); d.setHours(0, 0, 0, 0); return d;
}
function formatSocialHandle(handle: string): string {
  return '@' + handle.replace(/^@+/, '').trim();
}

// ── Main screen ───────────────────────────────────────────────────────────────

export default function ProfileScreen() {
  const { colors: C, isDark, toggleTheme } = useTheme();
  const { user: authUser, signOut, isAuthenticated } = useAuth();
  const { events, tickets, updateUser, updateBanner, user, marketplace, listedTicketIds, followState, followedOrganizers, organizers, toggleFollowOrganizer, profileStatus, reloadProfile, socialBusy, connectedSocials, connectSocial, disconnectSocial, getOrganizerEvents, primarySocial, setPrimarySocial, notifPrefs, setNotifPrefs } = useApp();
  const router = useRouter();
  const voucherAccess = useQuery({ queryKey: ['organizer-voucher-access', authUser?.id], queryFn: () => customFetch<{ vouchers: unknown[] }>(TICK3T_API_URL + '/organizers/me/vouchers', { responseType: 'json' }), enabled: isAuthenticated && !!authUser && !authUser.id.startsWith('user-'), retry: false, gcTime: 0 });

  // Profile edit
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(authUser?.name ?? user?.name ?? '');

  // Modal visibility
  const [notifModal, setNotifModal] = useState(false);
  const [securityModal, setSecurityModal] = useState(false);
  const [helpModal, setHelpModal] = useState(false);
  const [socialModal, setSocialModal] = useState<string | null>(null);
  const [socialHandle, setSocialHandle] = useState('');
  const [activeOrgSheet, setActiveOrgSheet] = useState<string | null>(null);
  const [settingsModal, setSettingsModal] = useState(false);
  const [expandedFriend, setExpandedFriend] = useState<string | null>(null);
  const [bannerSheet, setBannerSheet] = useState(false);
  const [bannerPicking, setBannerPicking] = useState(false);

  if (!isAuthenticated) {
    return (
      <SafeAreaView style={[{ flex: 1 }, { backgroundColor: C.background }]} edges={['top']}>
        <AuthPrompt
          screen="Your Profile"
          description="Sign in to manage your account and view your tickets."
          icon="person-circle-outline"
          perks={[
            'Update your display name and profile banner',
            'Track upcoming & attended events',
          ]}
        />
      </SafeAreaView>
    );
  }

  const upcoming = tickets.filter(t => t.status === 'upcoming').length;
  const past = tickets.filter(t => t.status === 'past').length;
  const totalSpent = tickets.reduce((s, t) => s + t.totalPaid, 0);
  const activeListings = [...listedTicketIds].length;
  const displayName = user?.name ?? authUser?.name ?? 'Guest';
  const displayEmail = authUser?.email ?? user?.email ?? '';
  const initials = displayName.split(' ').map((w: string) => w[0]).join('').toUpperCase().slice(0, 2);
  const handleSave = () => { void updateUser({ name }).then(() => setEditing(false)).catch(error => Alert.alert("Could not save profile", error.message)); };

  const handlePickBanner = async () => {
    setBannerPicking(true);
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        Alert.alert('Photo access needed', 'Allow Tick3t to access your photos to choose a profile banner.');
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: true,
        aspect: [3, 1],
        quality: 0.85,
      });

      if (!result.canceled && result.assets[0]?.uri) {
        await updateBanner(result.assets[0]);
        setBannerSheet(false);
      }
    } catch {
      Alert.alert('Could not choose image', 'Please try selecting a different photo.');
    } finally {
      setBannerPicking(false);
    }
  };

  const handleRemoveBanner = () => {
    void updateBanner(null).then(() => setBannerSheet(false)).catch(() => Alert.alert("Could not remove the profile banner"));
  };

  const handleSignOut = () => {
    Alert.alert('Sign Out', 'Are you sure you want to sign out?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Sign Out', style: 'destructive', onPress: async () => { await signOut(); router.replace('/(auth)/sign-in'); } },
    ]);
  };

  const menuItems = [
    { icon: 'people-outline' as const, label: 'Party Animals', value: 'Friends and shared events', onPress: () => router.push('/party-animals') },
    ...(voucherAccess.isSuccess ? [{ icon: 'pricetag-outline' as const, label: 'Organizer vouchers', value: 'Manage promotions', onPress: () => router.push('/organizer-vouchers') }] : []),
    { icon: 'gift-outline' as const, label: 'Gift Cards & Vouchers', value: 'Manage gifts', onPress: () => router.push('/gift-cards') },
    {
      icon: 'ticket-outline' as const, label: 'My Tickets', value: `${tickets.length} total`,
      onPress: () => router.push('/(tabs)/vault'),
      chevronColor: C.primary,
    },
    {
      icon: 'notifications-outline' as const, label: 'Notifications',
      value: profileStatus === 'ready' ? Object.values(notifPrefs).filter(Boolean).length + ' active' : profileStatus === 'loading' ? 'Loading…' : 'Unavailable',
      onPress: () => setNotifModal(true),
    },
    {
      icon: 'shield-checkmark-outline' as const, label: 'Security',
      value: '', onPress: () => setSecurityModal(true),
    },
    {
      icon: 'help-circle-outline' as const, label: 'Help & Support',
      value: '', onPress: () => setHelpModal(true),
    },
  ];

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: C.background }]} edges={['top']}>
      <ScrollView showsVerticalScrollIndicator={false}>
        {/* Header */}
        <View style={styles.header}>
          <Text style={[styles.screenTitle, { color: C.text }]}>Profile</Text>
          <View style={styles.headerRight}>
            <Pressable
              style={[styles.cogBtn, { borderColor: C.border, backgroundColor: C.card }]}
              onPress={() => { reloadProfile(); setSettingsModal(true); }}
            >
              <Ionicons name="settings-outline" size={18} color={C.textSecondary} />
            </Pressable>
            <Pressable
              style={[styles.editBtn, { borderColor: C.border }]}
              disabled={profileStatus !== 'ready'}
              onPress={() => { if (editing) handleSave(); else { setName(displayName); setEditing(true); } }}
            >
              <Text style={[styles.editBtnText, { color: editing ? C.primary : C.textSecondary }]}>
                {editing ? 'Save' : 'Edit'}
              </Text>
            </Pressable>
          </View>
        </View>

        {/* Profile hero: banner sits behind the avatar and identity */}
        <View style={styles.profileHero}>
          <Pressable
            testID="profile-banner-button"
            style={[styles.banner, { backgroundColor: C.surface, borderColor: C.border }]}
            onPress={() => setBannerSheet(true)}
            accessibilityRole="button"
            accessibilityLabel={user?.bannerImage ? 'Edit profile banner' : 'Add profile banner'}
          >
            {user?.bannerImage ? (
              <Image source={{ uri: user.bannerImage }} style={styles.bannerImage} resizeMode="cover" />
            ) : (
              <View style={styles.bannerEmpty}>
                <View style={[styles.bannerEmptyIcon, { backgroundColor: C.primary + '18' }]}>
                  <Ionicons name="image-outline" size={24} color={C.primary} />
                </View>
                <Text style={[styles.bannerEmptyTitle, { color: C.text }]}>Add a profile banner</Text>
                <Text style={[styles.bannerEmptySubtitle, { color: C.textSecondary }]}>
                  Make your profile feel like yours
                </Text>
              </View>
            )}
            <View style={[styles.bannerEditButton, { backgroundColor: C.card, borderColor: C.border }]}>
              <Ionicons name={user?.bannerImage ? 'pencil' : 'add'} size={16} color={C.text} />
            </View>
          </Pressable>

        {/* Avatar + info */}
        {(() => {
          const BRAND: Record<string, { color: string; bg: string; label: string; ionicon?: string }> = {
            instagram: { color: '#E1306C', bg: '#E1306C22', label: 'Instagram', ionicon: 'logo-instagram' },
            twitter:   { color: '#1A8CD8', bg: '#1A8CD822', label: 'X / Twitter' },
          };
          const active = primarySocial && connectedSocials[primarySocial] ? primarySocial : null;
          const brand = active ? BRAND[active] : null;
          const ringColor  = brand ? brand.color : C.primary;
          const avatarBg   = brand ? brand.bg    : C.primary + '22';
          const accentText = brand ? brand.color  : C.primary;
          const socialHandle = active ? formatSocialHandle(connectedSocials[active]) : null;

          return (
            <View style={styles.avatarSection}>
              <View style={{ position: 'relative' }}>
                <View style={[styles.avatarRing, { borderColor: ringColor + '70' }]}>
                  <View style={[styles.avatar, { backgroundColor: avatarBg }]}>
                    {brand?.ionicon
                      ? <Ionicons name={brand.ionicon as any} size={34} color={brand.color} />
                      : brand
                        ? <Text style={{ fontSize: 28, fontWeight: '900', color: brand.color }}>𝕏</Text>
                        : <Text style={[styles.initials, { color: C.primary }]}>{initials}</Text>
                    }
                  </View>
                </View>
                {brand && (
                  <View style={[styles.socialBadge, { backgroundColor: brand.color, borderColor: C.card }]}>
                    {brand.ionicon
                      ? <Ionicons name={brand.ionicon as any} size={11} color="#fff" />
                      : <Text style={{ fontSize: 10, fontWeight: '900', color: '#fff' }}>𝕏</Text>
                    }
                  </View>
                )}
              </View>
              {editing ? (
                <View style={styles.editFields}>
                  <TextInput style={[styles.editInput, { color: C.text, borderColor: C.border, backgroundColor: C.card }]} value={name} onChangeText={setName} placeholder="Display name" placeholderTextColor={C.textMuted} />
                  <TextInput style={[styles.editInput, { color: C.text, borderColor: C.border, backgroundColor: C.card }]} value={displayEmail} editable={false} placeholder="Email" placeholderTextColor={C.textMuted} keyboardType="email-address" />
                </View>
              ) : (
                <View style={styles.userInfo}>
                  <Text style={[styles.userName, { color: C.text }]}>{displayName}</Text>
                  {socialHandle
                    ? <Text style={[styles.userEmail, { color: accentText, fontWeight: '700' }]}>{socialHandle}</Text>
                    : <Text style={[styles.userEmail, { color: C.textSecondary }]}>{displayEmail}</Text>
                  }
                  <View style={styles.roleBadgeRow}>
                    {profileStatus === 'ready' && user && <View style={[styles.roleBadge, { backgroundColor: C.primary + '22', borderColor: C.primary + '44' }]}>
                      <Ionicons name="ticket-outline" size={11} color={C.primary} />
                      <Text style={[styles.roleBadgeText, { color: C.primary }]}>{user.role === 'organizer' ? 'Organizer' : user.role === 'admin' ? 'Admin' : 'Attendee'}</Text>
                    </View>}
                    {brand && (
                      <View style={[styles.roleBadge, { backgroundColor: brand.color + '22', borderColor: brand.color + '44' }]}>
                        {brand.ionicon
                          ? <Ionicons name={brand.ionicon as any} size={11} color={brand.color} />
                          : <Text style={{ fontSize: 11, color: brand.color, fontWeight: '900' }}>𝕏</Text>
                        }
                        <Text style={[styles.roleBadgeText, { color: brand.color }]}>{brand.label}</Text>
                      </View>
                    )}
                  </View>
                </View>
              )}
            </View>
          );
        })()}
        </View>

        {/* Following — Instagram/X stories row */}
        {followState.status !== 'ready' && (
          <Pressable disabled={followState.status === 'loading'} onPress={followState.retry} style={{ padding: 16 }}>
            <Text style={{ color: C.text }}>{followState.status === 'error' ? 'Could not load followed organizers. Tap to retry.' : 'Loading followed organizers…'}</Text>
          </Pressable>
        )}
        {followedOrganizers.size > 0 && (
          <View style={styles.followingSection}>
            <View style={styles.followingHeader}>
              <Text style={[styles.followingTitle, { color: C.text }]}>Following</Text>
              <Text style={[styles.followingCount, { color: C.textMuted }]}>{followedOrganizers.size} organizer{followedOrganizers.size !== 1 ? 's' : ''}</Text>
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.storiesRow}>
              {organizers.map(org => {
                const name = org.name || 'Organizer';
                const color = C.primary;
                const initials = name.split(' ').map((w: string) => w[0]).join('').toUpperCase().slice(0, 2);
                const shortName = name.split(' ')[0];
                return (
                  <Pressable
                    key={org.id}
                    style={styles.storyItem}
                    onPress={() => setActiveOrgSheet(org.id)}
                  >
                    <View style={[styles.storyRing, { borderColor: color }]}>
                      <View style={[styles.storyAvatar, { backgroundColor: color + '25' }]}>
                        <Text style={[styles.storyInitials, { color }]}>{initials}</Text>
                      </View>
                    </View>
                    <Text style={[styles.storyName, { color: C.textSecondary }]} numberOfLines={1}>{shortName}</Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        )}

        {/* Social connect modal */}
        {socialModal !== null && (
          <BottomSheet
            visible
            onClose={() => { setSocialModal(null); setSocialHandle(''); }}
            title={`${socialModal === 'instagram' ? 'Instagram' : 'X (Twitter)'} handle`}
          >
            <Text style={[styles.sheetDesc, { color: C.textMuted }]}>
              Save your public handle to your Tick3t profile.
            </Text>
            {profileStatus === 'error' && <Pressable onPress={reloadProfile}><Text style={{ color: C.text }}>Profile unavailable. Tap to retry.</Text></Pressable>}
            <View style={styles.formField}>
              <Text style={[styles.fieldLabel, { color: C.textSecondary }]}>Your handle</Text>
              <View style={[styles.fieldInput, { borderColor: C.border, backgroundColor: C.surface }]}>
                <Text style={{ color: C.textMuted, fontSize: 14, paddingRight: 2 }}>@</Text>
                <TextInput
                  style={[styles.fieldText, { color: C.text }]}
                  placeholder={socialModal === 'instagram' ? 'yourhandle' : 'yourhandle'}
                  placeholderTextColor={C.textMuted}
                  value={socialHandle}
                  onChangeText={setSocialHandle}
                  autoCapitalize="none"
                  autoCorrect={false}
                />
              </View>
            </View>
            <Pressable
              disabled={socialBusy || profileStatus !== 'ready' || !socialHandle.trim()}
              style={[styles.sheetBtn, { backgroundColor: C.primary, opacity: socialHandle.trim() ? 1 : 0.45 }]}
              onPress={() => {
                if (!socialHandle.trim()) return;
                const handle = socialHandle.trim().replace(/^@/, '');
                if (!(socialModal === 'instagram' ? /^[a-zA-Z0-9_.]{1,30}$/ : /^[a-zA-Z0-9_]{1,15}$/).test(handle)) {
                  Alert.alert('Invalid handle', socialModal === 'instagram' ? 'Use up to 30 letters, numbers, periods or underscores.' : 'Use up to 15 letters, numbers or underscores.');
                  return;
                }
                void connectSocial(socialModal!, handle).then(() => {
                  setSocialModal(null);
                  setSocialHandle('');
                }).catch(() => Alert.alert('Could not save the social handle'));
              }}
            >
              <Text style={styles.sheetBtnText}>{socialBusy ? 'Saving…' : 'Save handle'}</Text>
            </Pressable>
          </BottomSheet>
        )}

        <View style={{ height: 100 }} />
      </ScrollView>

      {/* ── Organizer detail sheet ───────────────────────────────── */}
      {activeOrgSheet !== null && (() => {
        const org = organizers.find(item => item.id === activeOrgSheet);
        const name = org?.name || 'Organizer';
        const color = C.primary;
        const initials = name.split(' ').map((w: string) => w[0]).join('').toUpperCase().slice(0, 2);
        const isFollowing = followedOrganizers.has(activeOrgSheet);
        const orgEvents = getOrganizerEvents(activeOrgSheet).slice(0, 4);
        return (
          <Modal visible transparent animationType="slide" onRequestClose={() => setActiveOrgSheet(null)}>
            <KeyboardAvoidingView style={{ flex: 1, justifyContent: 'flex-end' }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
              <Pressable style={StyleSheet.absoluteFillObject} onPress={() => setActiveOrgSheet(null)} />
              <View style={[bs.sheet, { backgroundColor: C.card, borderColor: C.border, maxHeight: '82%' }]}>
                <View style={[bs.handle, { backgroundColor: C.border }]} />
                {/* Organizer header */}
                <View style={[styles.orgSheetHeader, { borderColor: color + '33', backgroundColor: color + '0C' }]}>
                  <View style={[styles.orgSheetAvatar, { backgroundColor: color + '22', borderColor: color }]}>
                    <Text style={[styles.orgSheetInitials, { color }]}>{initials}</Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <Text style={[styles.orgSheetName, { color: C.text }]} numberOfLines={1}>{name}</Text>
                      {org?.verified && <Ionicons name="checkmark-circle" size={16} color="#22c55e" />}
                    </View>
                    <Text style={[styles.orgSheetStats, { color: C.textMuted }]}>
                      {org ? `${org.followerCount.toLocaleString()} followers` : 'Organizer'}
                    </Text>
                  </View>
                  <Pressable
                    style={[styles.orgSheetFollowBtn, isFollowing
                      ? { backgroundColor: '#22c55e15', borderColor: '#22c55e55' }
                      : { backgroundColor: color + '18', borderColor: color + '66' }]}
                    disabled={followState.status === 'loading'}
                    onPress={() => followState.status === 'error' ? followState.retry() : void toggleFollowOrganizer(activeOrgSheet).catch(() => Alert.alert("Could not update follow"))}
                  >
                    <Ionicons name={isFollowing ? 'checkmark' : 'add'} size={14} color={isFollowing ? '#22c55e' : color} />
                    <Text style={[styles.orgSheetFollowText, { color: isFollowing ? '#22c55e' : color }]}>
                      {followState.status === 'error' ? 'Retry' : followState.status === 'loading' ? 'Checking…' : isFollowing ? 'Following' : 'Follow'}
                    </Text>
                  </Pressable>
                </View>
                <ScrollView showsVerticalScrollIndicator={false} style={{ marginTop: 4 }}>
                  {orgEvents.length > 0 && (
                    <View style={styles.orgSheetEventsSection}>
                      <Text style={[styles.orgSheetSectionTitle, { color: C.textMuted }]}>Upcoming Events</Text>
                      {orgEvents.map(ev => (
                        <Pressable
                          key={ev.id}
                          style={[styles.orgSheetEventRow, { backgroundColor: C.surface, borderColor: C.border }]}
                          onPress={() => { setActiveOrgSheet(null); router.push(`/event/${ev.id}` as never); }}
                        >
                          <View style={[styles.orgSheetEventDot, { backgroundColor: color }]} />
                          <View style={{ flex: 1 }}>
                            <Text style={[styles.orgSheetEventName, { color: C.text }]} numberOfLines={1}>{ev.title}</Text>
                            <Text style={[styles.orgSheetEventMeta, { color: C.textMuted }]} numberOfLines={1}>
                              {ev.date} · {ev.location.split(',')[0]}
                            </Text>
                          </View>
                          <Text style={[styles.orgSheetEventPrice, { color: C.primary }]}>${ev.tiers[0]?.price ?? '?'}</Text>
                        </Pressable>
                      ))}
                    </View>
                  )}
                  {isFollowing && (
                    <Pressable
                      style={[styles.orgSheetUnfollow, { borderColor: '#EF444430' }]}
                      onPress={() => { void toggleFollowOrganizer(activeOrgSheet).then(() => setActiveOrgSheet(null)).catch(() => Alert.alert("Could not update follow")); }}
                    >
                      <Ionicons name="person-remove-outline" size={16} color="#F87171" />
                      <Text style={styles.orgSheetUnfollowText}>Unfollow Organizer</Text>
                    </Pressable>
                  )}
                  <View style={{ height: 20 }} />
                </ScrollView>
              </View>
            </KeyboardAvoidingView>
          </Modal>
        );
      })()}

      {/* ── Settings sheet ────────────────────────────────────────── */}
      {settingsModal && (
        <Modal visible transparent animationType="slide" onRequestClose={() => setSettingsModal(false)}>
          <KeyboardAvoidingView style={{ flex: 1, justifyContent: 'flex-end' }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
            <Pressable style={StyleSheet.absoluteFillObject} onPress={() => setSettingsModal(false)} />
            <View style={[bs.sheet, { backgroundColor: C.card, borderColor: C.border, maxHeight: '90%' }]}>
              <View style={[bs.handle, { backgroundColor: C.border }]} />
              <View style={bs.sheetHeader}>
                <Text style={[bs.sheetTitle, { color: C.text }]}>Settings</Text>
                <Pressable onPress={() => setSettingsModal(false)} style={[bs.closeBtn, { backgroundColor: C.surface }]}>
                  <Ionicons name="close" size={18} color={C.textSecondary} />
                </Pressable>
              </View>
              <ScrollView showsVerticalScrollIndicator={false}>
                {/* Theme */}
                <View style={[styles.themeCard, { backgroundColor: C.surface, borderColor: C.border, marginHorizontal: 0, marginBottom: 0 }]}>
                  <View style={styles.themeRow}>
                    <View style={[styles.themeIconBox, { backgroundColor: isDark ? '#1a2a4a' : '#f0f9ff' }]}>
                      <Ionicons name={isDark ? 'moon' : 'sunny'} size={20} color={isDark ? '#60A5FA' : '#F59E0B'} />
                    </View>
                    <View style={{ flex: 1, marginLeft: 14 }}>
                      <Text style={[styles.themeLabel, { color: C.text }]}>{isDark ? 'Dark Mode' : 'Light Mode'}</Text>
                      <Text style={[styles.themeDesc, { color: C.textMuted }]}>{isDark ? 'Switch to light theme' : 'Switch to dark theme'}</Text>
                    </View>
                    <Pressable onPress={toggleTheme} style={[styles.togglePill, { backgroundColor: isDark ? C.primary : C.border }]}>
                      <View style={[styles.toggleKnob, { transform: [{ translateX: isDark ? 20 : 0 }] }]} />
                    </Pressable>
                  </View>
                </View>
                {/* Social handles */}
                <View style={[styles.socialCard, { backgroundColor: C.surface, borderColor: C.border, marginHorizontal: 0, marginTop: 14 }]}>
                  <View style={styles.socialCardHeader}>
                    <Text style={[styles.socialCardTitle, { color: C.text }]}>Social handles</Text>
                    <Text style={[styles.socialCardSubtitle, { color: C.textMuted }]}>The primary handle appears on your profile. Handles are unverified.</Text>
                  </View>
                  {profileStatus !== 'ready' ? (
                    <Pressable disabled={profileStatus === 'loading'} onPress={reloadProfile}>
                      <Text style={{ color: C.text }}>{profileStatus === 'loading' ? 'Loading profile…' : 'Profile unavailable. Tap to retry.'}</Text>
                    </Pressable>
                  ) : ([
                    { platform: 'instagram', icon: '📸', label: 'Instagram', color: '#E1306C' },
                    { platform: 'twitter', icon: '𝕏', label: 'X (Twitter)', color: '#1DA1F2' },
                  ] as const).map((s, i) => {
                    const connected = !!connectedSocials[s.platform];
                    const isPrimary = primarySocial === s.platform;
                    return (
                      <View key={s.platform} style={[styles.socialRow, i > 0 && { borderTopWidth: 1, borderTopColor: C.border }]}>
                        <View style={[styles.socialIconBox, { backgroundColor: s.color + '18' }]}>
                          <Text style={styles.socialIconText}>{s.icon}</Text>
                        </View>
                        <View style={{ flex: 1 }}>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                            <Text style={[styles.socialLabel, { color: C.text }]}>{s.label}</Text>
                            {isPrimary && (
                              <View style={[styles.primaryChip, { backgroundColor: s.color + '22', borderColor: s.color + '55' }]}>
                                <Text style={[styles.primaryChipText, { color: s.color }]}>Primary</Text>
                              </View>
                            )}
                          </View>
                          <Text style={[styles.socialHandleText, { color: connected ? s.color : C.textMuted }]}>
                            {connected ? formatSocialHandle(connectedSocials[s.platform]) : 'No handle saved'}
                          </Text>
                        </View>
                        <View style={{ gap: 6 }}>
                          {connected && (
                            <Pressable
                              disabled={socialBusy} onPress={() => setPrimarySocial(isPrimary ? null : s.platform)}
                              style={[styles.primaryBtn, isPrimary
                                ? { backgroundColor: s.color + '22', borderColor: s.color + '55' }
                                : { backgroundColor: C.card, borderColor: C.border }]}
                            >
                              <Text style={[styles.primaryBtnText, { color: isPrimary ? s.color : C.textMuted }]}>
                                {isPrimary ? '★ Primary' : '☆ Set Primary'}
                              </Text>
                            </Pressable>
                          )}
                          {connected && (
                            <Pressable disabled={socialBusy} onPress={() => disconnectSocial(s.platform)} style={styles.socialDisconnect}>
                              <Text style={styles.socialDisconnectText}>Remove</Text>
                            </Pressable>
                          )}
                            <Pressable disabled={socialBusy}
                              onPress={() => { setSocialModal(s.platform); setSocialHandle(connectedSocials[s.platform] ?? ''); setSettingsModal(false); }}
                              style={[styles.socialConnect, { backgroundColor: s.color + '18', borderColor: s.color + '44' }]}
                            >
                              <Text style={[styles.socialConnectText, { color: s.color }]}>{connected ? 'Edit' : 'Add'}</Text>
                            </Pressable>
                        </View>
                      </View>
                    );
                  })}
                </View>
                {/* Menu items */}
                <View style={[styles.menuCard, { backgroundColor: C.surface, borderColor: C.border, marginHorizontal: 0, marginTop: 14 }]}>
                  {menuItems.map((item, i) => (
                    <Pressable
                      key={i}
                      style={[styles.menuRow, i > 0 && { borderTopWidth: 1, borderTopColor: C.border }]}
                      onPress={() => { setSettingsModal(false); item.onPress(); }}
                    >
                      <View style={[styles.menuIconBox, { backgroundColor: C.card }]}>
                        <Ionicons name={item.icon} size={18} color={C.textSecondary} />
                      </View>
                      <Text style={[styles.menuLabel, { color: C.text }]}>{item.label}</Text>
                      <View style={styles.menuRight}>
                        {item.value ? <Text style={[styles.menuValue, { color: C.textMuted }]} numberOfLines={1}>{item.value}</Text> : null}
                        <Ionicons name="chevron-forward" size={16} color={item.chevronColor ?? C.textMuted} />
                      </View>
                    </Pressable>
                  ))}
                </View>
                {/* Become Organizer */}
                <Pressable
                  style={[styles.upgradeBanner, { backgroundColor: C.primary + '12', borderColor: C.primary + '35', marginTop: 14 }]}
                  onPress={() => {
                    setSettingsModal(false);
                    Alert.alert('Organizer applications', 'Apply from your account on tick3t.club.', [
                      { text: 'Cancel', style: 'cancel' },
                      { text: 'Open Tick3t', onPress: () => void Linking.openURL('https://tick3t.club/upgrade-to-organizer') },
                    ]);
                  }}
                >
                  <View style={[styles.upgradeIcon, { backgroundColor: C.primary + '20' }]}>
                    <Ionicons name="megaphone-outline" size={20} color={C.primary} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.upgradeTitle, { color: C.primary }]}>Become an Organizer</Text>
                    <Text style={[styles.upgradeDesc, { color: C.textSecondary }]}>Create events, sell tickets, track analytics</Text>
                  </View>
                  <Ionicons name="chevron-forward" size={18} color={C.primary} />
                </Pressable>
                {/* Sign out */}
                <Pressable
                  style={[styles.signOutBtn, { backgroundColor: '#EF444415', borderColor: '#EF444430', marginHorizontal: 0, marginTop: 14 }]}
                  onPress={() => { setSettingsModal(false); handleSignOut(); }}
                >
                  <Ionicons name="log-out-outline" size={18} color="#F87171" />
                  <Text style={[styles.signOutText, { color: '#F87171' }]}>Sign Out</Text>
                </Pressable>
                {/* Footer */}
                <View style={[styles.footer, { paddingTop: 16 }]}>
                  <Text style={[styles.footerText, { color: C.textMuted }]}>Tick3t · Life happens live</Text>
                  {Constants.expoConfig?.version && <Text style={[styles.footerText, { color: C.textMuted }]}>v{Constants.expoConfig.version}</Text>}
                </View>
                <View style={{ height: 20 }} />
              </ScrollView>
            </View>
          </KeyboardAvoidingView>
        </Modal>
      )}

      {/* ── Notifications Modal ──────────────────────────────────── */}
      <BottomSheet visible={notifModal} onClose={() => setNotifModal(false)} title="Notifications">
        {profileStatus !== 'ready' ? <Pressable disabled={profileStatus === 'loading'} onPress={reloadProfile}>
          <Text style={{ color: C.text }}>{profileStatus === 'loading' ? 'Loading preferences…' : 'Preferences unavailable. Tap to retry.'}</Text>
        </Pressable> : ([
          { label: 'Upcoming events', desc: 'Reminders before your events', key: 'events' as const },
          { label: 'Resale activity', desc: 'When your listings get offers or sell', key: 'resale' as const },
          { label: 'Ticket transfers', desc: 'When tickets are sent or received', key: 'transfers' as const },
          { label: 'Promotions', desc: 'New events, deals, and announcements', key: 'marketing' as const },
        ]).map((item, i) => (
          <View key={i} style={[styles.settingRow, i > 0 && { borderTopWidth: 1, borderTopColor: C.border }]}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.settingLabel, { color: C.text }]}>{item.label}</Text>
              <Text style={[styles.settingDesc, { color: C.textMuted }]}>{item.desc}</Text>
            </View>
            <Switch
              testID={`notification-preference-${item.key}`}
              accessibilityLabel={item.label}
              value={notifPrefs[item.key]}
              onValueChange={v => setNotifPrefs({ [item.key]: v })}
              trackColor={{ false: C.border, true: C.primary + '88' }}
              thumbColor={notifPrefs[item.key] ? C.primary : C.textMuted}
            />
          </View>
        ))}
      </BottomSheet>

      {/* ── Security Modal ───────────────────────────────────────── */}
      <BottomSheet visible={securityModal} onClose={() => setSecurityModal(false)} title="Security">
        <Pressable
          style={[styles.settingRow, { borderTopWidth: 1, borderTopColor: C.border }]}
          onPress={() => void requestPasswordReset(displayEmail).then(() => Alert.alert('Password reset requested', 'Check your account email for the reset link.')).catch(() => Alert.alert('Could not request a password reset'))}
        >
          <View style={{ flex: 1 }}>
            <Text style={[styles.settingLabel, { color: C.text }]}>Change password</Text>
            <Text style={[styles.settingDesc, { color: C.textMuted }]}>Send a reset link to your email</Text>
          </View>
          <Ionicons name="chevron-forward" size={16} color={C.textMuted} />
        </Pressable>
      </BottomSheet>

      {/* ── Help & Support Modal ─────────────────────────────────── */}
      <BottomSheet visible={helpModal} onClose={() => setHelpModal(false)} title="Help & Support">
        {helpModal && authUser && <SupportConversation key={authUser.id} account={authUser.id} />}
      </BottomSheet>

      <BottomSheet visible={bannerSheet} onClose={() => setBannerSheet(false)} title="Profile banner">
        <Text style={[styles.sheetDesc, { color: C.textSecondary }]}>
          Add a wide photo to personalize the top of your profile.
        </Text>
        <Pressable
          testID="choose-banner-button"
          style={[styles.bannerAction, { backgroundColor: C.primary }]}
          onPress={handlePickBanner}
          disabled={bannerPicking}
        >
          <Ionicons name="images-outline" size={19} color="#fff" />
          <Text style={styles.bannerActionText}>{bannerPicking ? 'Opening photos…' : 'Choose from photo library'}</Text>
        </Pressable>
        {user?.bannerImage && (
          <Pressable
            testID="remove-banner-button"
            style={[styles.removeBannerButton, { borderColor: C.border }]}
            onPress={handleRemoveBanner}
          >
            <Ionicons name="trash-outline" size={18} color={C.destructive} />
            <Text style={[styles.removeBannerText, { color: C.destructive }]}>Remove banner</Text>
          </Pressable>
        )}
      </BottomSheet>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingTop: 16, paddingBottom: 12 },
  screenTitle: { fontSize: 26, fontWeight: '800', letterSpacing: -0.5 },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  cogBtn: { width: 36, height: 36, borderRadius: 12, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  editBtn: { paddingHorizontal: 16, paddingVertical: 8, borderRadius: 20, borderWidth: 1 },
  editBtnText: { fontSize: 14, fontWeight: '600' },

  profileHero: { marginHorizontal: 20, marginTop: 4, position: 'relative' },
  banner: { height: 156, borderRadius: 20, borderWidth: 1, overflow: 'hidden', position: 'relative' },
  bannerImage: { width: '100%', height: '100%' },
  bannerEmpty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 5 },
  bannerEmptyIcon: { width: 48, height: 48, borderRadius: 16, alignItems: 'center', justifyContent: 'center', marginBottom: 3 },
  bannerEmptyTitle: { fontSize: 15, fontWeight: '800' },
  bannerEmptySubtitle: { fontSize: 12 },
  bannerEditButton: { position: 'absolute', top: 12, right: 12, width: 34, height: 34, borderRadius: 17, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },

  // Organizer sheet
  orgSheetHeader: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 16, borderWidth: 1 },
  orgSheetAvatar: { width: 52, height: 52, borderRadius: 26, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  orgSheetInitials: { fontSize: 18, fontWeight: '900' },
  orgSheetName: { fontSize: 16, fontWeight: '800', letterSpacing: -0.2 },
  orgSheetStats: { fontSize: 12, marginTop: 2 },
  orgSheetFollowBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 20, borderWidth: 1 },
  orgSheetFollowText: { fontSize: 13, fontWeight: '700' },
  orgSheetBio: { fontSize: 14, lineHeight: 21, marginTop: 14, marginBottom: 20 },
  orgSheetEventsSection: { marginBottom: 18 },
  orgSheetSectionTitle: { fontSize: 11, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 1, marginBottom: 10 },
  orgSheetEventRow: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 12, borderWidth: 1, marginBottom: 8 },
  orgSheetEventDot: { width: 8, height: 32, borderRadius: 4 },
  orgSheetEventName: { fontSize: 14, fontWeight: '700', marginBottom: 2 },
  orgSheetEventMeta: { fontSize: 11 },
  orgSheetEventPrice: { fontSize: 14, fontWeight: '800' },
  orgSheetUnfollow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderWidth: 1, borderRadius: 16, paddingVertical: 13, marginBottom: 4 },
  orgSheetUnfollowText: { fontSize: 14, fontWeight: '700', color: '#F87171' },

  avatarSection: { alignItems: 'center', paddingTop: 0, paddingBottom: 20, marginTop: -52 },
  avatarRing: { width: 100, height: 100, borderRadius: 50, borderWidth: 2, padding: 4, marginBottom: 14 },
  avatar: { flex: 1, borderRadius: 50, alignItems: 'center', justifyContent: 'center' },
  initials: { fontSize: 32, fontWeight: '900', letterSpacing: -1 },
  editFields: { width: '100%', paddingHorizontal: 24, gap: 10 },
  editInput: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, fontSize: 15 },
  userInfo: { alignItems: 'center' },
  userName: { fontSize: 22, fontWeight: '800', letterSpacing: -0.3, marginBottom: 4 },
  userEmail: { fontSize: 14, marginBottom: 12 },
  roleBadgeRow: { flexDirection: 'row', gap: 8 },
  roleBadge: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 12, paddingVertical: 5, borderRadius: 20, borderWidth: 1 },
  roleBadgeText: { fontSize: 12, fontWeight: '700' },

  statsGrid: { flexDirection: 'row', marginHorizontal: 20, borderRadius: 16, borderWidth: 1, overflow: 'hidden' },
  statItem: { flex: 1, alignItems: 'center', paddingVertical: 14, gap: 3 },
  statValue: { fontSize: 20, fontWeight: '800' },
  statLabel: { fontSize: 9, textTransform: 'uppercase', letterSpacing: 0.8 },

  // Party Animals
  partySection: { marginHorizontal: 20, marginTop: 14 },
  partyHeader: { flexDirection: 'row', alignItems: 'baseline', gap: 8, marginBottom: 14 },
  partyTitle: { fontSize: 16, fontWeight: '800', letterSpacing: -0.2 },
  partySub: { fontSize: 12 },
  partyFeed: { gap: 8 },
  partyRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, paddingHorizontal: 12, borderRadius: 16, borderWidth: 1 },
  partyFriendName: { fontSize: 14, fontWeight: '800', letterSpacing: -0.1 },
  partyHandle: { fontSize: 12, marginTop: 1 },
  partyLiveChip: { paddingHorizontal: 7, paddingVertical: 2, borderRadius: 8, borderWidth: 1 },
  partyLiveText: { fontSize: 10, fontWeight: '800', letterSpacing: 0.4 },
  partyCountChip: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 10, borderWidth: 1 },
  partyCountText: { fontSize: 11, fontWeight: '600' },
  partyExpanded: { marginTop: 4, marginLeft: 18, gap: 4, marginBottom: 4 },
  partyEventRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 9, paddingHorizontal: 12, borderRadius: 12, borderWidth: 1 },
  partyEventTitle: { flex: 1, fontSize: 13, fontWeight: '600' },
  partyDateChip: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8, borderWidth: 1 },
  partyDateText: { fontSize: 10, fontWeight: '600' },

  // Avatar social badge
  socialBadge: { position: 'absolute', bottom: 2, right: 2, width: 22, height: 22, borderRadius: 11, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },

  // Primary social chips & buttons (Settings sheet)
  primaryChip: { paddingHorizontal: 7, paddingVertical: 2, borderRadius: 8, borderWidth: 1 },
  primaryChipText: { fontSize: 10, fontWeight: '800' },
  primaryBtn: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 10, borderWidth: 1, alignItems: 'center' },
  primaryBtnText: { fontSize: 11, fontWeight: '700' },

  // Party Animal — socials row in expanded view
  partySocialsRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6, paddingTop: 8, marginTop: 4, borderTopWidth: StyleSheet.hairlineWidth },
  partySocialsLabel: { fontSize: 11 },
  partySocialChip: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 10, borderWidth: 1 },
  partySocialHandle: { fontSize: 11, fontWeight: '700' },

  socialCard: { marginHorizontal: 20, marginTop: 14, borderRadius: 16, borderWidth: 1, overflow: 'hidden' },
  socialCardHeader: { paddingHorizontal: 14, paddingTop: 14, paddingBottom: 10 },
  socialCardTitle: { fontSize: 15, fontWeight: '800', letterSpacing: -0.2, marginBottom: 2 },
  socialCardSubtitle: { fontSize: 12 },
  socialRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 12 },
  socialIconBox: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  socialIconText: { fontSize: 18 },
  socialLabel: { fontSize: 14, fontWeight: '600', marginBottom: 2 },
  socialHandleText: { fontSize: 12 },
  socialConnect: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 20, borderWidth: 1 },
  socialConnectText: { fontSize: 12, fontWeight: '700' },
  socialDisconnect: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 20, borderWidth: 1, borderColor: '#EF444444' },
  socialDisconnectText: { fontSize: 12, fontWeight: '700', color: '#F87171' },

  followingSection: { marginHorizontal: 20, marginTop: 14 },
  followingHeader: { flexDirection: 'row', alignItems: 'baseline', gap: 8, marginBottom: 14 },
  followingTitle: { fontSize: 16, fontWeight: '800', letterSpacing: -0.2 },
  followingCount: { fontSize: 12 },
  storiesRow: { gap: 18, paddingBottom: 4 },
  storyItem: { alignItems: 'center', width: 62 },
  storyRing: { width: 62, height: 62, borderRadius: 31, borderWidth: 2, padding: 3, marginBottom: 6 },
  storyAvatar: { flex: 1, borderRadius: 28, alignItems: 'center', justifyContent: 'center' },
  storyInitials: { fontSize: 18, fontWeight: '900' },
  storyName: { fontSize: 11, fontWeight: '600', textAlign: 'center' },

  spendCard: { marginHorizontal: 20, marginTop: 12, borderRadius: 14, borderWidth: 1, padding: 14 },
  spendRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  spendIcon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  spendLabel: { fontSize: 11, marginBottom: 2 },
  spendValue: { fontSize: 18, fontWeight: '800' },
  spendLink: { fontSize: 13, fontWeight: '700' },

  upgradeBanner: { flexDirection: 'row', alignItems: 'center', gap: 14, margin: 20, borderRadius: 16, padding: 14, borderWidth: 1 },
  upgradeIcon: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
  upgradeTitle: { fontSize: 14, fontWeight: '800', marginBottom: 2 },
  upgradeDesc: { fontSize: 12 },

  themeCard: { marginHorizontal: 20, marginBottom: 14, borderRadius: 16, borderWidth: 1, overflow: 'hidden' },
  themeRow: { flexDirection: 'row', alignItems: 'center', padding: 14 },
  themeIconBox: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
  themeLabel: { fontSize: 15, fontWeight: '700', marginBottom: 2 },
  themeDesc: { fontSize: 12 },
  togglePill: { width: 46, height: 26, borderRadius: 13, justifyContent: 'center', paddingHorizontal: 3 },
  toggleKnob: { width: 20, height: 20, borderRadius: 10, backgroundColor: '#fff' },

  menuCard: { marginHorizontal: 20, borderRadius: 16, borderWidth: 1, overflow: 'hidden' },
  menuRow: { flexDirection: 'row', alignItems: 'center', padding: 14, gap: 12 },
  menuIconBox: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  menuLabel: { flex: 1, fontSize: 15, fontWeight: '600' },
  menuRight: { flexDirection: 'row', alignItems: 'center', gap: 6, maxWidth: 120 },
  menuValue: { fontSize: 12, flex: 1, textAlign: 'right' },

  signOutBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginHorizontal: 20, marginTop: 14, borderRadius: 16, borderWidth: 1, paddingVertical: 14 },
  signOutText: { fontSize: 15, fontWeight: '700' },

  footer: { alignItems: 'center', paddingTop: 20, gap: 6 },
  footerText: { fontSize: 11 },

  // Sheet content
  sheetDesc: { fontSize: 13, lineHeight: 19, marginBottom: 20 },
  sheetNote: { fontSize: 11, lineHeight: 17, marginBottom: 16 },
  formField: { marginBottom: 14 },
  fieldLabel: { fontSize: 12, fontWeight: '700', letterSpacing: 0.5, marginBottom: 8, textTransform: 'uppercase' },
  fieldInput: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12 },
  fieldText: { flex: 1, fontSize: 15 },
  sheetBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, height: 52, borderRadius: 50, marginTop: 4 },
  sheetBtnText: { color: '#fff', fontSize: 15, fontWeight: '800' },
  bannerAction: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, height: 52, borderRadius: 50, marginTop: 4 },
  bannerActionText: { color: '#fff', fontSize: 15, fontWeight: '800' },
  removeBannerButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, height: 48, borderRadius: 50, borderWidth: 1, marginTop: 10 },
  removeBannerText: { fontSize: 14, fontWeight: '700' },

  tonInfoRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, borderRadius: 12, borderWidth: 1, padding: 12, marginBottom: 18 },
  tonInfoText: { flex: 1, fontSize: 13, lineHeight: 18, fontWeight: '600' },

  settingRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 14, gap: 12 },
  settingLabel: { fontSize: 15, fontWeight: '600', marginBottom: 2 },
  settingDesc: { fontSize: 12 },

  referCodeBox: { borderWidth: 1.5, borderRadius: 16, padding: 20, alignItems: 'center', marginBottom: 16 },
  referCodeLabel: { fontSize: 11, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 1, marginBottom: 8 },
  referCode: { fontSize: 22, fontWeight: '900', letterSpacing: 2 },
  referPerks: { gap: 10, marginBottom: 20 },
  referPerk: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  referPerkText: { fontSize: 13, flex: 1 },

  helpRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 14, gap: 12 },
  helpIcon: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  helpTitle: { fontSize: 15, fontWeight: '600', marginBottom: 2 },
  helpDesc: { fontSize: 12 },
});
