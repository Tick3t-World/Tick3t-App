import { useResaleRefresh } from '@/context/useResaleRefresh';
import { availableListings, listingDeadline } from '@/context/marketplaceData';
import { TicketArtwork } from '@/components/TicketArtwork';
import React, { useState, useMemo, useEffect } from 'react';
import {
  View, Text, StyleSheet, Pressable, Image, FlatList, Alert,
  Modal, TextInput, ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, Share,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useRouter, useFocusEffect } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Clipboard from 'expo-clipboard';
import { useTheme } from '@/context/ThemeContext';
import { useAuth } from '@/context/AuthContext';
import { MarketplaceListing, useApp } from '@/context/AppContext';
import { PurchasedTicket } from '@/types';
import ListForResaleModal from '@/components/ListForResaleModal';
import AuthPrompt from '@/components/AuthPrompt';
import { calculateResaleProceeds } from '@/context/vaultUtils';

type SortKey = 'date-desc' | 'date-asc' | 'price-desc' | 'price-asc' | 'name';
type VaultCategoryFilter = 'all' | 'concert' | 'membership' | 'course' | 'giftcard' | 'badge' | 'username';
type StatusFilter = 'all' | 'upcoming' | 'past' | 'cancelled';

const VAULT_VIEW_KEY = 'tick3t.vault.activeView';
const VAULT_PREFERENCES_KEY = 'tick3t.vault.preferences';

const SORT_OPTIONS: { label: string; value: SortKey }[] = [
  { label: 'Newest', value: 'date-desc' },
  { label: 'Oldest', value: 'date-asc' },
  { label: 'Price ↑', value: 'price-asc' },
  { label: 'Price ↓', value: 'price-desc' },
  { label: 'A → Z', value: 'name' },
];

const CATEGORY_OPTIONS: { label: string; shortLabel: string; value: VaultCategoryFilter; icon: React.ComponentProps<typeof Ionicons>['name']; color: string }[] = [
  { label: 'All items', shortLabel: 'All', value: 'all', icon: 'sparkles-outline', color: '#818CF8' },
  { label: 'Tickets', shortLabel: 'Tickets', value: 'concert', icon: 'ticket-outline', color: '#38BDF8' },
  { label: 'Memberships', shortLabel: 'Memberships', value: 'membership', icon: 'people-outline', color: '#A78BFA' },
  { label: 'Credentials', shortLabel: 'Credentials', value: 'course', icon: 'school-outline', color: '#22C55E' },
  { label: 'Gift Cards', shortLabel: 'Gift Cards', value: 'giftcard', icon: 'gift-outline', color: '#F59E0B' },
  { label: 'Badges', shortLabel: 'Badges', value: 'badge', icon: 'ribbon-outline', color: '#EC4899' },
  { label: 'Usernames', shortLabel: 'Usernames', value: 'username', icon: 'at-outline', color: '#06B6D4' },
];

const getVaultCategory = (item: PurchasedTicket): VaultCategoryFilter => item.category ?? 'concert';

const getItemStatusLabel = (item: PurchasedTicket) => {
  if (item.status === 'cancelled') return 'Cancelled';
  if (item.status === 'past') return item.admissionStatus === 'used' ? 'Attended' : 'Past';
  return 'Upcoming';
};

const getItemStatusColor = (item: PurchasedTicket) => {
  if (item.status === 'cancelled') return '#EF4444';
  if (item.status === 'past') return '#64748B';
  return '#38BDF8';
};

const isExpiringSoon = (item: PurchasedTicket) => {
  if (!item.expiresAt) return false;
  const expiry = Date.parse(item.expiresAt);
  if (!Number.isFinite(expiry)) return false;
  const daysUntilExpiry = (expiry - Date.now()) / (1000 * 60 * 60 * 24);
  return daysUntilExpiry >= 0 && daysUntilExpiry <= 45;
};

// ── Transfer Modal ────────────────────────────────────────────────────────────

function TransferModal({
  visible,
  ticket,
  onClose,
  onConfirm,
}: {
  visible: boolean;
  ticket: PurchasedTicket | null;
  onClose: () => void;
  onConfirm: (ticketId: string, recipient: string) => Promise<void>;
}) {
  const { colors: C } = useTheme();
  const [recipient, setRecipient] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleClose = () => {
    if (loading) return;
    setRecipient('');
    setError('');
    onClose();
  };

  const handleSend = async () => {
    if (loading || !ticket) return;
    const email = recipient.trim();
    if (!/^\S+@\S+\.\S+$/.test(email)) {
      setError('Enter the email address on the recipient’s Tick3t account.');
      return;
    }
    setError('');
    setLoading(true);
    try {
      await onConfirm(ticket.id, email);
      setRecipient('');
      onClose();
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Could not transfer this ticket.');
    } finally {
      setLoading(false);
    }
  };

  if (!ticket) return null;

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={handleClose}>
      <Pressable style={styles.backdrop} onPress={handleClose} />
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.sheetWrap}>
        <View style={[styles.sheet, { backgroundColor: C.card }]}>
          <View style={[styles.handle, { backgroundColor: C.border }]} />

          <Text style={[styles.modalTitle, { color: C.text }]}>Transfer Ticket</Text>
          <Text style={[styles.modalSub, { color: C.textMuted }]}>
            Send your ticket to another Tick3t account using its email address.
          </Text>

          <View style={[styles.ticketSummary, { backgroundColor: C.background, borderColor: C.border }]}>
            <Image source={{ uri: ticket.eventImage }} style={styles.summaryImage} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.summaryTitle, { color: C.text }]} numberOfLines={1}>
                {ticket.eventTitle}
              </Text>
              <Text style={[styles.summarySub, { color: C.textMuted }]}>
                {ticket.tierName} · ×{ticket.quantity}
              </Text>
            </View>
          </View>

          <Text style={[styles.inputLabel, { color: C.textMuted }]}>Recipient</Text>
          <View style={[styles.inputWrap, { borderColor: error ? '#EF4444' : C.border, backgroundColor: C.background }]}>
            <Ionicons name="person-outline" size={16} color={C.textMuted} style={{ marginRight: 8 }} />
            <TextInput
              style={[styles.input, { color: C.text }]}
              placeholder="Email address"
              editable={!loading}
              placeholderTextColor={C.textMuted}
              value={recipient}
              onChangeText={t => { setRecipient(t); setError(''); }}
              autoCapitalize="none"
              keyboardType="email-address"
              autoCorrect={false}
            />
          </View>
          {error ? <Text style={styles.errorText}>{error}</Text> : null}

          <View style={[styles.warnBox, { backgroundColor: '#F59E0B15', borderColor: '#F59E0B40' }]}>
            <Ionicons name="warning-outline" size={14} color="#F59E0B" />
            <Text style={[styles.warnText, { color: '#F59E0B' }]}>
              Transferred tickets are permanently removed from your Vault.
            </Text>
          </View>

          <View style={styles.modalActions}>
            <Pressable style={[styles.cancelBtn, { borderColor: C.border }]} onPress={handleClose}>
              <Text style={[styles.cancelBtnText, { color: C.textSecondary }]}>Cancel</Text>
            </Pressable>
            <Pressable
              style={[styles.transferBtn, loading && { opacity: 0.7 }]}
              onPress={handleSend}
              disabled={loading}
            >
              {loading
                ? <ActivityIndicator color="#fff" size="small" />
                : <Text style={styles.transferBtnText}>Transfer →</Text>
              }
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

// ── Vault Ticket Card ─────────────────────────────────────────────────────────

function VaultTicketCard({
  ticket,
  isListed,
  listedListingId,
  onListResale,
  onCancelListing,
  onTransfer,
}: {
  ticket: PurchasedTicket;
  isListed: boolean;
  listedListingId?: string;
  onListResale: (t: PurchasedTicket) => void;
  onCancelListing: (listingId: string) => void;
  onTransfer: (t: PurchasedTicket) => void;
}) {
  const { colors: C } = useTheme();
  const router = useRouter();
  const { marketplaceStatus, refreshMarketplace, vaultFailed, refreshVault } = useApp();
  const reserved = ticket.listing?.status === 'reserved';
  const beforeStart = listingDeadline({ eventStartsAt: ticket.eventStartsAt }) > Date.now();
  const unlock = ticket.transferUnlockAt ? Date.parse(ticket.transferUnlockAt) : 0;
  const checkCooldown = (action: () => void) => {
    if (unlock > Date.now()) {
      Alert.alert('Ticket cooldown', 'Transfers and resale unlock on ' + new Date(unlock).toLocaleString());
      return;
    }
    action();
  };
  const upcoming = ticket.status === 'upcoming';
  const cancelled = ticket.status === 'cancelled';
  const statusColor = getItemStatusColor(ticket);

  const handleCancelListing = () => {
    Alert.alert(
      'Cancel Listing',
      'Remove this ticket from the Marketplace? You can relist it any time.',
      [
        { text: 'Keep Listed', style: 'cancel' },
        {
          text: 'Cancel Listing',
          style: 'destructive',
          onPress: () => listedListingId && onCancelListing(listedListingId),
        },
      ]
    );
  };

  const handleShare = async () => {
    try {
      await Share.share({
        message: `🎟️ I'm going to ${ticket.eventTitle}!\n📅 ${ticket.eventDate}${ticket.eventTime ? ` · ${ticket.eventTime}` : ''} · 📍 ${ticket.eventLocation}\n\nGet your ticket on Tick3t → https://tick3t.club`,
        title: `I'm attending ${ticket.eventTitle}`,
      });
    } catch { /* dismissed */ }
  };

  return (
    <View style={[styles.card, { backgroundColor: C.card, borderColor: C.border }]}>
      {/* Top: event image */}
      <Pressable onPress={() => router.push(`/ticket/${ticket.id}`)}>
        <TicketArtwork path={ticket.ticketArtworkPath} />
        <View style={styles.imageWrap}>
          <Image source={{ uri: ticket.eventImage }} style={styles.image} />
          <View style={styles.imageOverlay} />
          <View style={styles.imageBadges}>
            <View style={[styles.badge, { backgroundColor: statusColor + 'CC' }]}>
              <Text style={styles.badgeText}>{upcoming ? '🎟 Upcoming' : cancelled ? '× Cancelled' : ticket.admissionStatus === 'used' ? '✓ Attended' : 'Past'}</Text>
            </View>
            {ticket.isNFT && (
              <View style={[styles.badge, { backgroundColor: '#6366F1CC' }]}>
                <Text style={styles.badgeText}>⬡ NFT</Text>
              </View>
            )}
            {(isListed || reserved) && (
              <View style={[styles.badge, { backgroundColor: '#F59E0BCC' }]}>
                <Text style={styles.badgeText}>{reserved ? 'Reserved' : 'Listed'}</Text>
              </View>
            )}
          </View>
          <View style={styles.imageContent}>
            <Text style={styles.eventTitle} numberOfLines={1}>{ticket.eventTitle}</Text>
            <Text style={styles.eventSub}>{ticket.eventDate}{ticket.eventTime ? ` · ${ticket.eventTime}` : ''}</Text>
            <Text style={styles.eventSub}>📍 {ticket.eventLocation}</Text>
          </View>
        </View>
      </Pressable>

      {/* Perforation */}
      <View style={[styles.perf, { backgroundColor: C.background }]}>
        <View style={[styles.circle, { marginLeft: -12, backgroundColor: C.background }]} />
        <View style={[styles.dash, { borderColor: C.border }]} />
        <View style={[styles.circle, { marginRight: -12, backgroundColor: C.background }]} />
      </View>

      {/* Bottom: info + actions */}
      <View style={styles.bottom}>
        <View style={styles.infoRow}>
          {[
            { label: 'TIER', value: ticket.tierName },
            { label: 'QTY', value: `×${ticket.quantity}` },
            { label: 'PAID', value: `$${ticket.totalPaid}` },
          ].map((item, i) => (
            <View key={i} style={styles.infoItem}>
              <Text style={[styles.infoLabel, { color: C.textMuted }]}>{item.label}</Text>
              <Text style={[styles.infoValue, { color: C.text }]}>{item.value}</Text>
            </View>
          ))}
        </View>

        <View style={styles.actionsRow}>
          <Pressable
            style={[
              styles.viewBtn,
              { borderColor: upcoming ? C.primary : C.border },
              upcoming && { backgroundColor: C.primary },
            ]}
            onPress={() => router.push(`/ticket/${ticket.id}`)}
          >
            <Ionicons name="qr-code-outline" size={14} color={upcoming ? '#fff' : C.textSecondary} />
            <Text style={[styles.viewBtnText, { color: upcoming ? '#fff' : C.textSecondary }]}>
              {upcoming ? 'Open QR' : cancelled ? 'View details' : 'View Ticket'}
            </Text>
          </Pressable>

          {upcoming && beforeStart && !isListed && !reserved && !vaultFailed && marketplaceStatus === 'ready' && (
            <Pressable
              style={[styles.transferBtn2, { borderColor: C.border }]}
              onPress={() => checkCooldown(() => onTransfer(ticket))}
            >
              <Ionicons name="arrow-redo-outline" size={14} color={C.textSecondary} />
              <Text style={[styles.viewBtnText, { color: C.textSecondary }]}>Transfer</Text>
            </Pressable>
          )}

          <Pressable
            style={[styles.shareTicketBtn, { borderColor: '#22c55e55', backgroundColor: '#22c55e12' }]}
            onPress={handleShare}
          >
            <Ionicons name="share-social-outline" size={14} color="#22c55e" />
            <Text style={[styles.viewBtnText, { color: '#22c55e' }]}>Share</Text>
          </Pressable>
        </View>

        {upcoming && unlock > Date.now() && (
          <Text style={{ color: C.textSecondary }}>Transfers and resale unlock on {new Date(unlock).toLocaleString()}</Text>
        )}
        {upcoming && beforeStart && getVaultCategory(ticket) === 'concert' && (
          <View style={styles.resaleRow}>
            {vaultFailed ? (
              <Pressable onPress={() => void refreshVault().catch(() => {})}>
                <Text style={{ color: C.primary }}>Could not verify ticket · Retry</Text>
              </Pressable>
            ) : reserved ? (
              <Text style={{ color: C.textSecondary }}>Reserved for an offer or checkout</Text>
            ) : marketplaceStatus !== 'ready' ? (
              <Pressable onPress={refreshMarketplace} disabled={marketplaceStatus === 'loading'}>
                <Text style={{ color: C.primary }}>{marketplaceStatus === 'loading' ? 'Checking listing…' : 'Listing unavailable · Retry'}</Text>
              </Pressable>
            ) : isListed ? (
              <Pressable
                style={[styles.cancelListingBtn, { backgroundColor: '#F59E0B15', borderColor: '#F59E0B44' }]}
                onPress={handleCancelListing}
              >
                <Ionicons name="close-circle-outline" size={14} color="#F59E0B" />
                <Text style={[styles.cancelListingText, { color: '#F59E0B' }]}>Cancel Listing</Text>
              </Pressable>
            ) : (
              <Pressable
                style={[styles.resaleBtn, { backgroundColor: C.primary }]}
                onPress={() => checkCooldown(() => onListResale(ticket))}
              >
                <Ionicons name="storefront-outline" size={14} color="#fff" />
                <Text style={styles.resaleBtnText}>List for Resale</Text>
              </Pressable>
            )}
          </View>
        )}
      </View>
    </View>
  );
}

function VaultAssetCard({
  item,
  isListed,
  listedListingId,
  onListResale,
  onCancelListing,
  onOpenDetails,
}: {
  item: PurchasedTicket;
  isListed: boolean;
  listedListingId?: string;
  onListResale: (item: PurchasedTicket) => void;
  onCancelListing: (listingId: string) => void;
  onOpenDetails: (item: PurchasedTicket) => void;
}) {
  const { colors: C } = useTheme();
  const category = getVaultCategory(item);
  const meta = CATEGORY_OPTIONS.find(option => option.value === category) ?? CATEGORY_OPTIONS[0];
  const canResell = category === 'username';

  return (
    <View style={[styles.assetCard, { backgroundColor: C.card, borderColor: meta.color + '55' }]}>
      <View style={styles.assetImageWrap}>
        <Image source={{ uri: item.eventImage }} style={styles.assetImage} />
        <View style={[styles.assetImageOverlay, { backgroundColor: meta.color + 'B8' }]} />
        <View style={styles.assetHeroContent}>
          <View style={[styles.assetIcon, { backgroundColor: 'rgba(5,12,24,0.42)' }]}>
            <Ionicons name={meta.icon} size={24} color="#fff" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.assetCategory}>{meta.label.toUpperCase()}</Text>
            <Text style={styles.assetTitle} numberOfLines={2}>{item.eventTitle}</Text>
            <Text style={styles.assetIssuer}>{item.issuer ?? item.eventLocation}</Text>
          </View>
          {item.isNFT && (
            <View style={styles.assetNftBadge}>
              <Text style={styles.assetNftText}>⬡ NFT</Text>
            </View>
          )}
        </View>
      </View>

      <View style={styles.assetBody}>
        <View style={styles.assetStatusRow}>
          <View style={[styles.assetStatusBadge, { backgroundColor: getItemStatusColor(item) + '20' }]}>
            <View style={[styles.assetStatusDot, { backgroundColor: getItemStatusColor(item) }]} />
            <Text style={[styles.assetStatusText, { color: getItemStatusColor(item) }]}>{getItemStatusLabel(item)}</Text>
          </View>
          {isListed && (
            <View style={[styles.assetStatusBadge, { backgroundColor: '#F59E0B18' }]}>
              <Ionicons name="pricetag-outline" size={11} color="#F59E0B" />
              <Text style={[styles.assetStatusText, { color: '#F59E0B' }]}>Listed</Text>
            </View>
          )}
          {isExpiringSoon(item) && (
            <View style={[styles.assetStatusBadge, { backgroundColor: '#F59E0B18' }]}>
              <Ionicons name="time-outline" size={11} color="#F59E0B" />
              <Text style={[styles.assetStatusText, { color: '#F59E0B' }]}>Expiring soon</Text>
            </View>
          )}
        </View>
        {!!item.description && (
          <Text style={[styles.assetDescription, { color: C.textSecondary }]}>{item.description}</Text>
        )}
        <View style={styles.assetDetails}>
          <View style={styles.assetDetail}>
            <Text style={[styles.infoLabel, { color: C.textMuted }]}>TYPE</Text>
            <Text style={[styles.infoValue, { color: C.text }]} numberOfLines={1}>{item.tierName}</Text>
          </View>
          <View style={styles.assetDetail}>
            <Text style={[styles.infoLabel, { color: C.textMuted }]}>{category === 'giftcard' ? 'VALUE' : 'ISSUED'}</Text>
            <Text style={[styles.infoValue, { color: C.text }]} numberOfLines={1}>
              {category === 'giftcard' ? `$${item.tierPrice}` : item.eventDate.replace('Issued ', '').replace('Earned ', '')}
            </Text>
          </View>
          <View style={styles.assetDetail}>
            <Text style={[styles.infoLabel, { color: C.textMuted }]}>ID</Text>
            <Text style={[styles.infoValue, { color: C.text }]} numberOfLines={1}>{item.serialNumber ?? item.keyCode}</Text>
          </View>
        </View>

        {!!item.expiresAt && (
          <View style={[styles.assetMetaRow, { borderTopColor: C.border }]}>
            <Ionicons name="time-outline" size={14} color={C.textMuted} />
            <Text style={[styles.assetMetaText, { color: C.textMuted }]}>Valid until {item.expiresAt}</Text>
          </View>
        )}

        <View style={styles.assetActions}>
          <Pressable
            style={[styles.assetDetailsBtn, canResell && styles.assetActionBtn, { borderColor: C.border, backgroundColor: C.surface }]}
            onPress={() => onOpenDetails(item)}
            testID={`view-asset-${item.id}`}
          >
            <Ionicons name="information-circle-outline" size={14} color={C.textSecondary} />
            <Text style={[styles.viewBtnText, { color: C.textSecondary }]}>View details</Text>
          </Pressable>
          {canResell && (
            isListed ? (
              <Pressable
                style={[styles.cancelListingBtn, styles.assetActionBtn, { backgroundColor: '#F59E0B15', borderColor: '#F59E0B44' }]}
                onPress={() => listedListingId && onCancelListing(listedListingId)}
                testID={`cancel-asset-listing-${item.id}`}
              >
                <Ionicons name="close-circle-outline" size={14} color="#F59E0B" />
                <Text style={[styles.cancelListingText, { color: '#F59E0B' }]}>Cancel Listing</Text>
              </Pressable>
            ) : (
              <Pressable
                style={[styles.resaleBtn, styles.assetActionBtn, { backgroundColor: meta.color }]}
                onPress={() => onListResale(item)}
                testID={`resell-asset-${item.id}`}
              >
                <Ionicons name="storefront-outline" size={14} color="#fff" />
                <Text style={styles.resaleBtnText}>List Username for Resale</Text>
              </Pressable>
            )
          )}
        </View>
      </View>
    </View>
  );
}

function AssetDetailModal({
  item,
  onClose,
  onCopy,
  onShare,
}: {
  item: PurchasedTicket | null;
  onClose: () => void;
  onCopy: (value: string, label: string) => void;
  onShare: (item: PurchasedTicket) => void;
}) {
  const { colors: C } = useTheme();

  if (!item) return null;

  const category = getVaultCategory(item);
  const meta = CATEGORY_OPTIONS.find(option => option.value === category) ?? CATEGORY_OPTIONS[0];
  const identifier = item.serialNumber ?? item.keyCode;

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} />
      <View style={styles.sheetWrap}>
        <View style={[styles.sheet, styles.assetDetailSheet, { backgroundColor: C.card }]}>
          <View style={[styles.handle, { backgroundColor: C.border }]} />
          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.assetDetailScroll}>
            <View style={[styles.assetDetailHero, { backgroundColor: meta.color + '20', borderColor: meta.color + '55' }]}>
              <View style={[styles.assetDetailIcon, { backgroundColor: meta.color }]}>
                <Ionicons name={meta.icon} size={28} color="#fff" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.assetDetailCategory, { color: meta.color }]}>{meta.label.toUpperCase()}</Text>
                <Text style={[styles.assetDetailTitle, { color: C.text }]}>{item.eventTitle}</Text>
                <Text style={[styles.assetDetailIssuer, { color: C.textMuted }]}>Issued by {item.issuer ?? item.eventLocation}</Text>
              </View>
            </View>

            <View style={styles.assetStatusRow}>
              <View style={[styles.assetStatusBadge, { backgroundColor: getItemStatusColor(item) + '20' }]}>
                <View style={[styles.assetStatusDot, { backgroundColor: getItemStatusColor(item) }]} />
                <Text style={[styles.assetStatusText, { color: getItemStatusColor(item) }]}>{getItemStatusLabel(item)}</Text>
              </View>
              {item.isNFT && (
                <View style={[styles.assetStatusBadge, { backgroundColor: '#6366F120' }]}>
                  <Text style={[styles.assetStatusText, { color: '#818CF8' }]}>⬡ Verified NFT</Text>
                </View>
              )}
              {isExpiringSoon(item) && (
                <View style={[styles.assetStatusBadge, { backgroundColor: '#F59E0B18' }]}>
                  <Ionicons name="time-outline" size={11} color="#F59E0B" />
                  <Text style={[styles.assetStatusText, { color: '#F59E0B' }]}>Expiring soon</Text>
                </View>
              )}
            </View>

            {!!item.description && (
              <Text style={[styles.assetDetailDescription, { color: C.textSecondary }]}>{item.description}</Text>
            )}

            <View style={[styles.assetDetailInfoCard, { backgroundColor: C.background, borderColor: C.border }]}>
              {[
                { label: 'TYPE', value: item.tierName },
                { label: category === 'giftcard' ? 'BALANCE' : 'ISSUED', value: category === 'giftcard' ? `$${item.tierPrice}` : item.eventDate },
                { label: 'OWNER', value: item.holderName },
                ...(item.expiresAt ? [{ label: 'VALID UNTIL', value: item.expiresAt }] : []),
              ].map((row, index) => (
                <View key={row.label} style={[styles.assetDetailInfoRow, index > 0 && { borderTopWidth: 1, borderTopColor: C.border }]}>
                  <Text style={[styles.assetDetailInfoLabel, { color: C.textMuted }]}>{row.label}</Text>
                  <Text style={[styles.assetDetailInfoValue, { color: C.text }]} numberOfLines={2}>{row.value}</Text>
                </View>
              ))}
            </View>

            <View style={[styles.assetKeyCard, { backgroundColor: C.background, borderColor: C.border }]}>
              <Text style={[styles.assetDetailInfoLabel, { color: C.textMuted }]}>OWNERSHIP KEY</Text>
              <Text style={[styles.assetKeyValue, { color: C.text }]} numberOfLines={1}>{item.keyCode}</Text>
              <View style={styles.assetKeyActions}>
                <Pressable
                  style={[styles.assetKeyButton, { borderColor: C.border }]}
                  onPress={() => onCopy(item.keyCode, 'Ownership key')}
                  testID="copy-asset-key"
                >
                  <Ionicons name="copy-outline" size={14} color={C.textSecondary} />
                  <Text style={[styles.assetKeyButtonText, { color: C.textSecondary }]}>Copy key</Text>
                </Pressable>
                <Pressable
                  style={[styles.assetKeyButton, { borderColor: C.border }]}
                  onPress={() => onCopy(identifier, 'Item ID')}
                  testID="copy-asset-id"
                >
                  <Ionicons name="finger-print-outline" size={14} color={C.textSecondary} />
                  <Text style={[styles.assetKeyButtonText, { color: C.textSecondary }]}>Copy ID</Text>
                </Pressable>
              </View>
            </View>

            <View style={styles.assetDetailActions}>
              <Pressable style={[styles.cancelBtn, { borderColor: C.border }]} onPress={onClose}>
                <Text style={[styles.cancelBtnText, { color: C.textSecondary }]}>Close</Text>
              </Pressable>
              <Pressable style={[styles.assetShareBtn, { backgroundColor: meta.color }]} onPress={() => onShare(item)}>
                <Ionicons name="share-social-outline" size={16} color="#fff" />
                <Text style={styles.assetShareBtnText}>Share item</Text>
              </Pressable>
            </View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

function WithdrawalModal({
  visible,
  balance,
  onClose,
  onConfirm,
}: {
  visible: boolean;
  balance: number;
  onClose: () => void;
  onConfirm: (amount: number, payoutDetails: string) => Promise<void>;
}) {
  const { colors: C } = useTheme();
  const [amount, setAmount] = useState('');
  const [payoutDetails, setPayoutDetails] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const busy = React.useRef(false);
  const [doneAmount, setDoneAmount] = useState<number | null>(null);

  const reset = () => {
    setAmount('');
    setPayoutDetails('');
    setError('');
    setLoading(false);
    setDoneAmount(null);
  };

  const handleClose = () => {
    if (busy.current) return;
    reset();
    onClose();
  };

  const handleWithdraw = async () => {
    if (busy.current) return;
    const value = Number(amount);
    const destination = payoutDetails.trim();
    if (!/^\d+(?:\.\d{1,2})?$/.test(amount.trim()) || !Number.isFinite(value) || value <= 0) {
      setError('Enter a positive USD amount with up to two decimal places.');
      return;
    }
    if (value > balance) {
      setError(`You can withdraw up to $${balance.toFixed(2)}.`);
      return;
    }
    if (destination.length < 5 || destination.length > 500) {
      setError('Enter your bank account details.');
      return;
    }

    setError('');
    busy.current = true;
    setLoading(true);
    try {
      await onConfirm(value, destination);
      setPayoutDetails('');
      setDoneAmount(value);
    } catch {
      reset();
      onClose();
      Alert.alert('Payout request could not be confirmed', 'Check recent requests and the available balance before trying again.');
    } finally {
      busy.current = false;
      setLoading(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={handleClose}>
      <Pressable style={styles.backdrop} onPress={handleClose} />
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.sheetWrap}>
        <View style={[styles.sheet, { backgroundColor: C.card }]}>
          <View style={[styles.handle, { backgroundColor: C.border }]} />
          {doneAmount !== null ? (
            <View style={styles.doneWrap}>
              <View style={[styles.doneCircle, { backgroundColor: '#22C55E22' }]}>
                <Ionicons name="checkmark-circle" size={52} color="#22C55E" />
              </View>
              <Text style={[styles.doneTitle, { color: C.text }]}>Withdrawal Requested</Text>
              <Text style={[styles.doneSub, { color: C.textMuted }]}>
                ${doneAmount.toFixed(2)} payout request submitted.
              </Text>
              <Pressable style={[styles.withdrawDoneBtn, { backgroundColor: C.primary }]} onPress={handleClose}>
                <Text style={styles.transferBtnText}>Done</Text>
              </Pressable>
            </View>
          ) : (
            <>
              <Text style={[styles.modalTitle, { color: C.text }]}>Withdraw Earnings</Text>
              <Text style={[styles.modalSub, { color: C.textMuted }]}>
                Request a bank transfer from your available earnings.
              </Text>

              <View style={[styles.withdrawBalance, { backgroundColor: C.background, borderColor: C.border }]}>
                <Text style={[styles.withdrawBalanceLabel, { color: C.textMuted }]}>AVAILABLE TO WITHDRAW</Text>
                <Text style={[styles.withdrawBalanceValue, { color: '#22C55E' }]}>${balance.toFixed(2)}</Text>
              </View>

              <Text style={[styles.inputLabel, { color: C.textMuted }]}>Amount</Text>
              <View style={[styles.inputWrap, { borderColor: error ? '#EF4444' : C.border, backgroundColor: C.background }]}>
                <Text style={[styles.withdrawDollar, { color: C.textMuted }]}>$</Text>
                <TextInput
                  style={[styles.input, { color: C.text }]}
                  placeholder={balance.toFixed(2)}
                  placeholderTextColor={C.textMuted}
                  editable={!loading}
                  value={amount}
                  onChangeText={text => { setAmount(text); setError(''); }}
                  keyboardType="decimal-pad"
                  testID="withdraw-amount-input"
                />
                <Pressable disabled={loading} onPress={() => setAmount(balance.toFixed(2))}>
                  <Text style={[styles.maxText, { color: C.primary }]}>MAX</Text>
                </Pressable>
              </View>

              <Text style={[styles.inputLabel, { color: C.textMuted, marginTop: 14 }]}>Payout destination</Text>
              <View style={[styles.inputWrap, { borderColor: error ? '#EF4444' : C.border, backgroundColor: C.background }]}>
                <Ionicons name="wallet-outline" size={16} color={C.textMuted} style={{ marginRight: 8 }} />
                <TextInput
                  style={[styles.input, { color: C.text }]}
                  placeholder="Bank account details"
                  placeholderTextColor={C.textMuted}
                  editable={!loading}
                  maxLength={500}
                  value={payoutDetails}
                  onChangeText={text => { setPayoutDetails(text); setError(''); }}
                  autoCapitalize="none"
                  autoCorrect={false}
                  testID="withdraw-destination-input"
                />
              </View>
              {!!error && <Text style={styles.errorText}>{error}</Text>}

              <View style={[styles.warnBox, { backgroundColor: '#6366F115', borderColor: '#6366F140' }]}>
                <Ionicons name="information-circle-outline" size={15} color="#818CF8" />
                <Text style={[styles.warnText, { color: '#818CF8' }]}>
                  Tick3t will review your bank payout request.
                </Text>
              </View>

              <View style={styles.modalActions}>
                <Pressable style={[styles.cancelBtn, { borderColor: C.border }]} onPress={handleClose}>
                  <Text style={[styles.cancelBtnText, { color: C.textSecondary }]}>Cancel</Text>
                </Pressable>
                <Pressable
                  style={[styles.transferBtn, { backgroundColor: '#22C55E' }, loading && { opacity: 0.65 }]}
                  onPress={handleWithdraw}
                  disabled={loading || balance <= 0}
                  testID="confirm-withdraw-button"
                >
                  {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.transferBtnText}>Request Payout</Text>}
                </Pressable>
              </View>
            </>
          )}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function ResaleListingCard({
  listing,
  onCancel,
}: {
  listing: MarketplaceListing;
  onCancel: (listingId: string) => void;
}) {
  const { colors: C } = useTheme();
  const netProceeds = calculateResaleProceeds(listing.resalePrice, listing.quantity);

  return (
    <View style={[styles.resaleListingCard, { backgroundColor: C.card, borderColor: C.border }]}>
      <Image source={{ uri: listing.eventImage }} style={styles.resaleListingImage} />
      <View style={styles.resaleListingBody}>
        <View style={styles.resaleListingTop}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.resaleListingTitle, { color: C.text }]} numberOfLines={2}>{listing.eventTitle}</Text>
            <Text style={[styles.resaleListingMeta, { color: C.textMuted }]} numberOfLines={1}>
              {listing.eventCategory} · {listing.tierName}
            </Text>
          </View>
          <View style={styles.resalePriceBlock}>
            <Text style={[styles.resaleListingPrice, { color: '#F59E0B' }]}>${listing.resalePrice}</Text>
            <Text style={[styles.resaleOriginalPrice, { color: C.textMuted }]}>Paid ${listing.originalPrice}</Text>
          </View>
        </View>
        <View style={[styles.resaleNetRow, { borderTopColor: C.border }]}>
          <Text style={[styles.resaleNetLabel, { color: C.textMuted }]}>Estimated after 5% fee</Text>
          <Text style={[styles.resaleNetValue, { color: '#22C55E' }]}>${netProceeds.toFixed(2)} net</Text>
        </View>
        <View style={styles.resaleListingBottom}>
          <View style={[styles.listedStatus, { backgroundColor: '#F59E0B18' }]}>
            <View style={styles.listedDot} />
            <Text style={styles.listedStatusText}>Live · {listing.listed}</Text>
          </View>
          <Pressable
            style={[styles.cancelListingBtn, { backgroundColor: '#F59E0B15', borderColor: '#F59E0B44' }]}
            onPress={() => onCancel(listing.id)}
            testID={`cancel-resale-${listing.id}`}
          >
            <Ionicons name="close-circle-outline" size={14} color="#F59E0B" />
            <Text style={[styles.cancelListingText, { color: '#F59E0B' }]}>Cancel</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

// ── Vault Screen ──────────────────────────────────────────────────────────────

export default function VaultScreen() {
  const { colors: C } = useTheme();
  const { isAuthenticated } = useAuth();
  const {
    tickets, listedTicketIds, marketplace, syncMarketplace, refreshVault, vaultFailed, marketplaceStatus, refreshMarketplace, addMarketplaceListing, cancelListing,
    transferTicket, resaleBalance, vaultBalanceHydrated, withdrawResaleFunds,
    balanceFailed, refreshBalance, earned, pending, recentPayouts,
  } = useApp();
  const router = useRouter();

  useFocusEffect(refreshBalance);
  const sync = React.useCallback(() => {
    if (!isAuthenticated) return;
    syncMarketplace();
    void refreshVault().catch(() => {});
  }, [isAuthenticated, syncMarketplace, refreshVault]);
  const deadline = marketplace.reduce((next, row) => {
    const end = listingDeadline(row);
    return end > Date.now() ? Math.min(next, end) : next;
  }, Infinity);
  const now = useResaleRefresh(sync, deadline);

  // All hooks before any early return
  const [viewMode, setViewMode] = useState<'vault' | 'resale'>('vault');
  const [categoryFilter, setCategoryFilter] = useState<VaultCategoryFilter>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<SortKey>('date-desc');
  const [showFilters, setShowFilters] = useState(false);
  const [preferencesHydrated, setPreferencesHydrated] = useState(false);
  const [modalTicket, setModalTicket] = useState<PurchasedTicket | null>(null);
  const [transferTicketItem, setTransferTicketItem] = useState<PurchasedTicket | null>(null);
  const [assetDetailItem, setAssetDetailItem] = useState<PurchasedTicket | null>(null);
  const [withdrawVisible, setWithdrawVisible] = useState(false);
  const [successMsg, setSuccessMsg] = useState('');

  useEffect(() => {
    Promise.all([
      AsyncStorage.getItem(VAULT_VIEW_KEY),
      AsyncStorage.getItem(VAULT_PREFERENCES_KEY),
    ])
      .then(([savedView, savedPreferences]) => {
        if (savedView === 'vault' || savedView === 'resale') setViewMode(savedView);
        if (savedPreferences) {
          const parsed = JSON.parse(savedPreferences) as Partial<{
            categoryFilter: VaultCategoryFilter;
            statusFilter: StatusFilter;
            search: string;
            sortBy: SortKey;
          }>;
          if (CATEGORY_OPTIONS.some(option => option.value === parsed.categoryFilter)) {
            setCategoryFilter(parsed.categoryFilter!);
          }
          if (['all', 'upcoming', 'past', 'cancelled'].includes(parsed.statusFilter ?? '')) {
            setStatusFilter(parsed.statusFilter!);
          }
          if (typeof parsed.search === 'string') setSearch(parsed.search);
          if (SORT_OPTIONS.some(option => option.value === parsed.sortBy)) setSortBy(parsed.sortBy!);
        }
      })
      .catch(() => undefined)
      .finally(() => setPreferencesHydrated(true));
  }, []);

  useEffect(() => {
    if (!preferencesHydrated) return;
    AsyncStorage.setItem(
      VAULT_PREFERENCES_KEY,
      JSON.stringify({ categoryFilter, statusFilter, search, sortBy }),
    ).catch(() => undefined);
  }, [categoryFilter, preferencesHydrated, search, sortBy, statusFilter]);

  const selectView = (next: 'vault' | 'resale') => {
    setViewMode(next);
    setShowFilters(false);
    AsyncStorage.setItem(VAULT_VIEW_KEY, next).catch(() => undefined);
  };

  const filtered = useMemo(() => {
    let list = tickets.filter(item =>
      (categoryFilter === 'all' || getVaultCategory(item) === categoryFilter) &&
      (statusFilter === 'all' || item.status === statusFilter)
    );
    if (search.trim()) {
      const q = search.toLowerCase();
      list = list.filter(t =>
        t.eventTitle.toLowerCase().includes(q) ||
        t.eventLocation.toLowerCase().includes(q) ||
        t.tierName.toLowerCase().includes(q) ||
        t.issuer?.toLowerCase().includes(q) ||
        t.description?.toLowerCase().includes(q)
      );
    }
    return [...list].sort((a, b) => {
      switch (sortBy) {
        case 'date-asc': return new Date(a.purchasedAt).getTime() - new Date(b.purchasedAt).getTime();
        case 'price-desc': return b.totalPaid - a.totalPaid;
        case 'price-asc': return a.totalPaid - b.totalPaid;
        case 'name': return a.eventTitle.localeCompare(b.eventTitle);
        default: return new Date(b.purchasedAt).getTime() - new Date(a.purchasedAt).getTime();
      }
    });
  }, [tickets, categoryFilter, statusFilter, search, sortBy]);

  if (!isAuthenticated) {
    return (
      <SafeAreaView style={[{ flex: 1 }, { backgroundColor: C.background }]} edges={['top']}>
        <AuthPrompt
          screen="Your Vault"
          description="Sign in to access your tickets and admission codes."
          icon="wallet-outline"
          perks={[
            'View all your upcoming & past tickets',
            'Access your NFT ticket QR codes for entry',
            'List tickets for resale in the Marketplace',
            'Transfer tickets to friends instantly',
          ]}
        />
      </SafeAreaView>
    );
  }

  const ticketItems = tickets.filter(item => getVaultCategory(item) === 'concert');
  const reservations = tickets.filter(t => t.listing?.status === 'reserved');
  const resaleListings = availableListings(marketplace, now).filter(listing =>
    Boolean(listing.ticketId) && !reservations.some(t => t.id === listing.ticketId));
  const activeListings = resaleListings.length;
  const currentCategory = CATEGORY_OPTIONS.find(option => option.value === categoryFilter) ?? CATEGORY_OPTIONS[0];
  const activeFilterCount =
    (categoryFilter !== 'all' ? 1 : 0) +
    (statusFilter !== 'all' ? 1 : 0) +
    (sortBy !== 'date-desc' ? 1 : 0);
  const categoryCounts = CATEGORY_OPTIONS.reduce<Record<VaultCategoryFilter, number>>((counts, option) => {
    counts[option.value] = tickets.filter(item => getVaultCategory(item) === option.value).length;
    return counts;
  }, { all: tickets.length, concert: 0, membership: 0, course: 0, giftcard: 0, badge: 0, username: 0 });

  const showSuccess = (msg: string) => {
    setSuccessMsg(msg);
    setTimeout(() => setSuccessMsg(''), 5000);
  };

  const handleConfirmListing = async (ticket: PurchasedTicket, price: number) => {
    try {
      await addMarketplaceListing(ticket, price);
      setModalTicket(null);
      showSuccess(`Listed for $${price}! Your item is now live in the Marketplace.`);
    } catch (err) {
      setModalTicket(null);
      showSuccess(err instanceof Error ? err.message : 'This item could not be listed.');
    }
  };

  const handleCancelListing = async (listingId: string) => {
    try {
      await cancelListing(listingId);
      showSuccess('Listing cancelled. Ticket returned to your Vault.');
    } catch (error) {
      showSuccess(error instanceof Error ? error.message : 'Could not cancel this listing.');
    }
  };

  const handleTransferConfirm = async (ticketId: string, recipient: string) => {
    await transferTicket(ticketId, recipient);
    showSuccess(`Ticket transferred to ${recipient}.`);
  };

  const handleCopyAssetValue = async (value: string, label: string) => {
    await Clipboard.setStringAsync(value);
    setAssetDetailItem(null);
    showSuccess(`${label} copied to your clipboard.`);
  };

  const handleShareAsset = async (item: PurchasedTicket) => {
    await Share.share({
      title: item.eventTitle,
      message: `${item.eventTitle}\n${item.tierName}\nIssued by ${item.issuer ?? item.eventLocation}\nID: ${item.serialNumber ?? item.keyCode}\n\nVerified in my Tick3t Vault.`,
    });
  };

  const getListingId = (ticketId: string) =>
    resaleListings.find(l => l.ticketId === ticketId)?.id;

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: C.background }]} edges={['top']}>
      <Pressable accessibilityRole="button" onPress={() => router.push({ pathname: '/gift-cards', params: { section: 'wallet' } })} style={{ marginHorizontal: 16, marginTop: 8, padding: 12, borderRadius: 14, borderWidth: 1, borderColor: C.border, backgroundColor: C.card, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Ionicons name="gift-outline" size={22} color={C.primary} />
        <Text style={{ flex: 1, color: C.text, fontWeight: '700' }}>Gift Cards & Vouchers</Text>
        <Ionicons name="chevron-forward" size={18} color={C.textSecondary} />
      </Pressable>
      {/* Header */}
      <View style={styles.header}>
        <View>
          <Text style={[styles.title, { color: C.text }]}>My Vault</Text>
          <Text style={[styles.subtitle, { color: C.textSecondary }]}>Your tickets & NFT keys</Text>
        </View>
        <View style={[styles.countBadge, { backgroundColor: C.primary + '22', borderColor: C.primary + '55' }]}>
          <Ionicons name="wallet-outline" size={13} color={C.primary} />
          <Text style={[styles.countText, { color: C.primary }]}>{tickets.length} item{tickets.length !== 1 ? 's' : ''}</Text>
        </View>
      </View>

      {/* Primary Vault navigation */}
      <View style={[styles.primaryTabs, { backgroundColor: C.card, borderColor: C.border }]}>
        {([
          { value: 'vault' as const, label: 'Vault', icon: 'wallet-outline' as const, caption: `${tickets.length} owned` },
          { value: 'resale' as const, label: 'Resale', icon: 'storefront-outline' as const, caption: marketplaceStatus === 'ready' ? `${activeListings} active` : '—' },
        ]).map(tab => {
          const active = viewMode === tab.value;
          return (
            <Pressable
              key={tab.value}
              style={[styles.primaryTab, active && { backgroundColor: C.primary + '18' }]}
              onPress={() => selectView(tab.value)}
              testID={`vault-view-${tab.value}`}
            >
              <Ionicons name={tab.icon} size={17} color={active ? C.primary : C.textMuted} />
              <View>
                <Text style={[styles.primaryTabLabel, { color: active ? C.primary : C.textSecondary }]}>{tab.label}</Text>
                <Text style={[styles.primaryTabCaption, { color: C.textMuted }]}>{tab.caption}</Text>
              </View>
            </Pressable>
          );
        })}
      </View>

      {vaultFailed && <Pressable onPress={sync} style={{ padding: 12 }}>
        <Text style={{ color: C.primary }}>Vault could not be refreshed. Tap to retry.</Text>
      </Pressable>}
      {/* Stats grid */}
      {tickets.length > 0 && (
        <View style={[styles.statsGrid, { backgroundColor: C.card, borderColor: C.border }]}>
          {[
            { icon: 'archive-outline' as const, label: 'Items', value: String(tickets.length), color: '#818CF8' },
            { icon: 'cash-outline' as const, label: 'Earned', value: earned === undefined ? '—' : `$${earned.toFixed(2)}`, color: '#22C55E' },
            { icon: 'time-outline' as const, label: 'Pending', value: pending === undefined ? '—' : `$${pending.toFixed(2)}`, color: '#F59E0B' },
            { icon: 'pricetag-outline' as const, label: 'Listed', value: marketplaceStatus === 'ready' ? String(activeListings) : '—', color: '#38BDF8' },
          ].map((s, i) => (
            <View
              key={i}
              style={[styles.statItem, i < 3 && { borderRightWidth: 1, borderRightColor: C.border }]}
            >
              <Ionicons name={s.icon} size={18} color={s.color} />
              <Text style={[styles.statValue, { color: C.text }]}>{s.value}</Text>
              <Text style={[styles.statLabel, { color: C.textMuted }]}>{s.label}</Text>
            </View>
          ))}
        </View>
      )}

      {viewMode === 'vault' ? (
        <>
      {/* Success / info banner */}
      {successMsg ? (
        <View style={[styles.successBanner, { backgroundColor: C.primary + '20', borderColor: C.primary + '50' }]}>
          <Ionicons name="checkmark-circle" size={16} color={C.primary} />
          <Text style={[styles.successText, { color: C.primary }]}>{successMsg}</Text>
        </View>
      ) : categoryFilter === 'concert' && ticketItems.length > 0 && (
        <View style={[styles.nftBanner, { backgroundColor: '#6366F115', borderColor: '#6366F140' }]}>
          <Text style={styles.nftBannerText}>Open your ticket to show its admission QR at entry.</Text>
        </View>
      )}

      {/* Consolidated Vault toolbar */}
      {tickets.length > 0 && (
        <View style={[styles.toolbarCard, { backgroundColor: C.card, borderColor: C.border }]}>
          <View style={styles.toolbarRow}>
            <View style={[styles.searchWrap, { backgroundColor: C.background, borderColor: C.border }]}>
              <Ionicons name="search-outline" size={16} color={C.textMuted} />
              <TextInput
                style={[styles.searchInput, { color: C.text }]}
                placeholder="Search your vault…"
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
              style={[
                styles.filterControl,
                { borderColor: showFilters || activeFilterCount > 0 ? C.primary : C.border },
                (showFilters || activeFilterCount > 0) && { backgroundColor: C.primary },
              ]}
              onPress={() => setShowFilters(value => !value)}
              testID="vault-filters-toggle"
            >
              <Ionicons name="options-outline" size={17} color={showFilters || activeFilterCount > 0 ? '#fff' : C.textSecondary} />
              {activeFilterCount > 0 && (
                <View style={styles.activeFilterBadge}>
                  <Text style={styles.activeFilterBadgeText}>{activeFilterCount}</Text>
                </View>
              )}
              <Ionicons name={showFilters ? 'chevron-up' : 'chevron-down'} size={13} color={showFilters || activeFilterCount > 0 ? '#fff' : C.textMuted} />
            </Pressable>
          </View>

          {showFilters && (
            <View style={[styles.filterPanel, { borderTopColor: C.border }]}>
              <Text style={[styles.filterLabel, { color: C.textMuted }]}>CATEGORY</Text>
              <View style={styles.filterChipWrap}>
                {CATEGORY_OPTIONS.map(option => {
                  const active = categoryFilter === option.value;
                  return (
                    <Pressable
                      key={option.value}
                      style={[
                        styles.categoryChip,
                        { backgroundColor: active ? C.primary : C.background, borderColor: active ? C.primary : C.border },
                      ]}
                      onPress={() => { setCategoryFilter(option.value); setSearch(''); }}
                      testID={`vault-category-${option.value}`}
                    >
                      <Ionicons name={option.icon} size={13} color={active ? '#fff' : C.textMuted} />
                      <Text style={[styles.categoryChipText, { color: active ? '#fff' : C.textSecondary }]}>{option.shortLabel}</Text>
                      <Text style={[styles.inlineCount, { color: active ? '#fff' : C.textMuted }]}>{categoryCounts[option.value]}</Text>
                    </Pressable>
                  );
                })}
              </View>

              <Text style={[styles.filterLabel, { color: C.textMuted }]}>STATUS</Text>
              <View style={styles.filterChipWrap}>
                {([
                  { value: 'all' as const, label: 'All' },
                  { value: 'upcoming' as const, label: 'Upcoming' },
                  { value: 'past' as const, label: 'Past' },
                  { value: 'cancelled' as const, label: 'Cancelled' },
                ]).map(option => {
                  const active = statusFilter === option.value;
                  return (
                    <Pressable
                      key={option.value}
                      style={[styles.statusChip, { backgroundColor: active ? C.primary : C.background, borderColor: active ? C.primary : C.border }]}
                      onPress={() => setStatusFilter(option.value)}
                    >
                      <Text style={[styles.statusChipText, { color: active ? '#fff' : C.textSecondary }]}>{option.label}</Text>
                    </Pressable>
                  );
                })}
              </View>

              <Text style={[styles.filterLabel, { color: C.textMuted }]}>SORT BY</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.sortChipRow}>
                {SORT_OPTIONS.map(option => {
                  const active = sortBy === option.value;
                  return (
                    <Pressable
                      key={option.value}
                      style={[styles.statusChip, { backgroundColor: active ? C.primary : C.background, borderColor: active ? C.primary : C.border }]}
                      onPress={() => setSortBy(option.value)}
                    >
                      <Text style={[styles.statusChipText, { color: active ? '#fff' : C.textSecondary }]}>{option.label}</Text>
                    </Pressable>
                  );
                })}
              </ScrollView>

              {activeFilterCount > 0 && (
                <Pressable
                  style={styles.resetFilters}
                  onPress={() => { setCategoryFilter('all'); setStatusFilter('all'); setSortBy('date-desc'); }}
                >
                  <Ionicons name="refresh-outline" size={14} color={C.primary} />
                  <Text style={[styles.resetFiltersText, { color: C.primary }]}>Reset filters</Text>
                </Pressable>
              )}
            </View>
          )}
        </View>
      )}

      {filtered.length === 0 ? (
        <View style={styles.empty}>
          <Ionicons name={search ? 'search-outline' : currentCategory.icon} size={60} color={C.textMuted} />
          <Text style={[styles.emptyTitle, { color: C.text }]}>
            {search
              ? `No results for "${search}"`
              : statusFilter === 'upcoming'
                ? 'No upcoming items'
                : statusFilter === 'past'
                  ? 'No attended items'
                  : statusFilter === 'cancelled'
                    ? 'No cancelled items'
              : categoryFilter === 'all'
                ? 'Your vault is empty'
                : categoryFilter === 'concert'
                ? 'No tickets yet'
                : `No ${currentCategory.label.toLowerCase()} yet`}
          </Text>
          <Text style={[styles.emptyText, { color: C.textMuted }]}>
            {search
              ? 'Try a different search term.'
              : statusFilter === 'upcoming'
                ? 'Your next tickets, active memberships, and usable keys will appear here.'
                : statusFilter === 'past'
                  ? 'Completed events, earned credentials, and attendance badges will appear here.'
                  : statusFilter === 'cancelled'
                    ? 'Cancelled tickets remain visible here for your records.'
              : categoryFilter === 'all'
                ? 'Your tickets, passes, credentials, and digital assets will appear here.'
                : categoryFilter === 'concert'
                ? 'Tickets you buy from Discover appear here.'
                : `Your ${currentCategory.label.toLowerCase()} will appear here when they are issued.`}
          </Text>
          {search ? (
            <Pressable style={[styles.discoverBtn, { backgroundColor: C.surface, borderWidth: 1, borderColor: C.border }]} onPress={() => setSearch('')}>
              <Text style={[styles.discoverBtnText, { color: C.textSecondary }]}>Clear search</Text>
            </Pressable>
          ) : (categoryFilter === 'all' || categoryFilter === 'concert') && (
            <Pressable
              style={[styles.discoverBtn, { backgroundColor: C.primary }]}
              onPress={() => router.push('/' as any)}
            >
              <Ionicons name="search-outline" size={15} color="#fff" />
              <Text style={styles.discoverBtnText}>Browse Events</Text>
            </Pressable>
          )}
        </View>
      ) : (
        <FlatList
          data={filtered}
          keyExtractor={t => t.id}
          renderItem={({ item }) => (
            getVaultCategory(item) === 'concert' ? (
              <VaultTicketCard
                ticket={item}
                isListed={!!getListingId(item.id) || (item.listing?.status === 'active' && listingDeadline(item.listing) > now)}
                listedListingId={getListingId(item.id) ?? item.listing?.id}
                onListResale={setModalTicket}
                onCancelListing={handleCancelListing}
                onTransfer={setTransferTicketItem}
              />
            ) : (
              <VaultAssetCard
                item={item}
                isListed={listedTicketIds.has(item.id)}
                listedListingId={getListingId(item.id)}
                onListResale={setModalTicket}
                onCancelListing={handleCancelListing}
                onOpenDetails={setAssetDetailItem}
              />
            )
          )}
          contentContainerStyle={styles.list}
          showsVerticalScrollIndicator={false}
        />
      )}
        </>
      ) : (
        <ScrollView style={styles.resaleView} contentContainerStyle={styles.resaleViewContent} showsVerticalScrollIndicator={false}>
          <Pressable
            style={[styles.proceedsCard, { backgroundColor: '#22C55E12', borderColor: '#22C55E42' }]}
            onPress={() => balanceFailed ? refreshBalance() : vaultBalanceHydrated && resaleBalance > 0 && setWithdrawVisible(true)}
            testID="resale-proceeds-card"
          >
            <View style={[styles.proceedsIcon, { backgroundColor: '#22C55E20' }]}>
              <Ionicons name="cash-outline" size={20} color="#22C55E" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.proceedsLabel, { color: C.textMuted }]}>AVAILABLE EARNINGS</Text>
              <Text style={[styles.proceedsValue, { color: C.text }]}>
                {balanceFailed ? 'Balance unavailable' : vaultBalanceHydrated ? `$${resaleBalance.toFixed(2)}` : 'Loading balance…'}
              </Text>
              <Text style={[styles.proceedsHint, { color: C.textMuted }]}>
                {balanceFailed ? 'Tap to retry' : !vaultBalanceHydrated ? 'Checking account balance' : 'Net earnings after payout reservations'}
              </Text>
            </View>
            <View style={[styles.withdrawPill, { backgroundColor: vaultBalanceHydrated && resaleBalance > 0 ? '#22C55E' : C.surface }]}>
              <Text style={[styles.withdrawPillText, (!vaultBalanceHydrated || resaleBalance <= 0) && { color: C.textMuted }]}>
                {balanceFailed ? 'Retry' : !vaultBalanceHydrated ? 'Loading' : resaleBalance > 0 ? 'Withdraw' : 'No balance'}
              </Text>
              {vaultBalanceHydrated && resaleBalance > 0 && <Ionicons name="arrow-forward" size={13} color="#fff" />}
            </View>
          </Pressable>

          <View style={styles.resaleSectionHeader}>
            <Text style={[styles.sectionTitle, { color: C.text }]}>Recent payout requests</Text>
            <Pressable accessibilityRole="button" onPress={refreshBalance}>
              <Text style={{ color: C.primary }}>Refresh</Text>
            </Pressable>
          </View>
          {vaultBalanceHydrated && !recentPayouts.length && <Text style={{ color: C.textMuted }}>No payout requests yet.</Text>}
          {recentPayouts.slice(0, 5).map(row => (
            <View key={row.id} style={{ paddingVertical: 10, borderBottomWidth: 1, borderColor: C.border }}>
              <Text style={{ color: C.text, fontWeight: '600' }}>{row.currency} {row.amount} · {row.status}</Text>
              <Text style={{ color: C.textMuted, fontSize: 12 }}>{new Date(row.requestedAt).toLocaleString()} · #{row.id.slice(-8)}</Text>
            </View>
          ))}

          <View style={styles.resaleSectionHeader}>
            <View>
              <Text style={[styles.sectionTitle, { color: C.text }]}>Your listings</Text>
              <Text style={[styles.sectionSub, { color: C.textMuted }]}>Tickets and usernames currently for sale</Text>
            </View>
            <Pressable
              style={[styles.marketplaceLink, { borderColor: C.border, backgroundColor: C.card }]}
              onPress={() => router.push('/(tabs)/marketplace' as any)}
            >
              <Text style={[styles.marketplaceLinkText, { color: C.textSecondary }]}>Marketplace</Text>
              <Ionicons name="open-outline" size={13} color={C.textSecondary} />
            </Pressable>
          </View>

          {reservations.map(ticket => (
            <Text key={ticket.id} style={{ color: C.text, padding: 12 }}>{ticket.eventTitle} · Reserved</Text>
          ))}
          {marketplaceStatus !== 'ready' ? (
            <Pressable style={styles.resaleEmpty} onPress={refreshMarketplace} disabled={marketplaceStatus === 'loading'}>
              <Text style={{ color: C.primary }}>{marketplaceStatus === 'loading' ? 'Loading listings…' : 'Could not load listings. Retry'}</Text>
            </Pressable>
          ) : resaleListings.length === 0 && !reservations.length ? (
            <View style={styles.resaleEmpty}>
              <View style={[styles.resaleEmptyIcon, { backgroundColor: C.surface }]}>
                <Ionicons name="storefront-outline" size={30} color={C.textMuted} />
              </View>
              <Text style={[styles.emptyTitle, { color: C.text }]}>Nothing listed yet</Text>
              <Text style={[styles.emptyText, { color: C.textMuted }]}>
                List a ticket or username from your Vault and manage it here.
              </Text>
              <Pressable
                style={[styles.discoverBtn, { backgroundColor: C.primary }]}
                onPress={() => selectView('vault')}
              >
                <Ionicons name="wallet-outline" size={15} color="#fff" />
                <Text style={styles.discoverBtnText}>View Vault</Text>
              </Pressable>
            </View>
          ) : (
            resaleListings.map(listing => (
              <ResaleListingCard key={listing.id} listing={listing} onCancel={handleCancelListing} />
            ))
          )}

          <View style={[styles.secureResaleCard, { backgroundColor: C.card, borderColor: C.border }]}>
            <View style={[styles.secureResaleIcon, { backgroundColor: C.primary + '18' }]}>
              <Ionicons name="shield-checkmark-outline" size={20} color={C.primary} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.secureResaleTitle, { color: C.text }]}>Secure resale</Text>
              <Text style={[styles.secureResaleText, { color: C.textMuted }]}>
                Every resale is verified before ownership moves to the buyer.
              </Text>
            </View>
          </View>
        </ScrollView>
      )}

      <ListForResaleModal
        visible={modalTicket !== null}
        ticket={modalTicket}
        onClose={() => setModalTicket(null)}
        onConfirm={handleConfirmListing}
      />

      <TransferModal
        visible={transferTicketItem !== null}
        ticket={transferTicketItem}
        onClose={() => setTransferTicketItem(null)}
        onConfirm={handleTransferConfirm}
      />

      <WithdrawalModal
        visible={withdrawVisible}
        balance={resaleBalance}
        onClose={() => setWithdrawVisible(false)}
        onConfirm={async (amount, payoutDetails) => {
          const receipt = await withdrawResaleFunds(amount, payoutDetails);
          if (receipt.status === 'failed') throw new Error('Request failed');
          showSuccess('Payout #' + receipt.id.slice(-8) + ' · ' + receipt.status);
        }}
      />

      <AssetDetailModal
        item={assetDetailItem}
        onClose={() => setAssetDetailItem(null)}
        onCopy={handleCopyAssetValue}
        onShare={handleShareAsset}
      />
    </SafeAreaView>
  );
}

// ── Styles ────────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  safe: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingTop: 16, paddingBottom: 10 },
  title: { fontSize: 26, fontWeight: '800', letterSpacing: -0.5 },
  subtitle: { fontSize: 13, marginTop: 2 },
  countBadge: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 20, borderWidth: 1 },
  countText: { fontSize: 13, fontWeight: '700' },
  primaryTabs: { flexDirection: 'row', marginHorizontal: 20, marginBottom: 12, padding: 4, borderRadius: 16, borderWidth: 1 },
  primaryTab: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: 12, paddingVertical: 9 },
  primaryTabLabel: { fontSize: 14, fontWeight: '800' },
  primaryTabCaption: { fontSize: 9, marginTop: 1 },

  statsGrid: { flexDirection: 'row', marginHorizontal: 20, marginBottom: 12, borderRadius: 16, borderWidth: 1, overflow: 'hidden' },
  statItem: { flex: 1, alignItems: 'center', paddingVertical: 14, gap: 3 },
  statValue: { fontSize: 20, fontWeight: '800' },
  statLabel: { fontSize: 9, textTransform: 'uppercase', letterSpacing: 0.8 },

  proceedsCard: { flexDirection: 'row', alignItems: 'center', gap: 12, marginHorizontal: 20, marginBottom: 12, borderRadius: 16, borderWidth: 1, padding: 14 },
  proceedsIcon: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  proceedsLabel: { fontSize: 9, fontWeight: '800', letterSpacing: 1.1, marginBottom: 2 },
  proceedsValue: { fontSize: 17, fontWeight: '800', marginBottom: 2 },
  proceedsHint: { fontSize: 10 },
  withdrawPill: { flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: 20, paddingHorizontal: 11, paddingVertical: 7 },
  withdrawPillText: { color: '#fff', fontSize: 11, fontWeight: '800' },

  categoryChip: { flexDirection: 'row', alignItems: 'center', gap: 5, borderRadius: 20, borderWidth: 1, paddingHorizontal: 10, paddingVertical: 7 },
  categoryChipText: { fontSize: 12, fontWeight: '700' },
  inlineCount: { fontSize: 10, fontWeight: '800', marginLeft: 1 },
  resaleView: { flex: 1 },
  resaleViewContent: { paddingHorizontal: 20, paddingBottom: 140 },
  resaleSectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 8, marginBottom: 12 },
  sectionTitle: { fontSize: 18, fontWeight: '800' },
  sectionSub: { fontSize: 11, marginTop: 3 },
  marketplaceLink: { flexDirection: 'row', alignItems: 'center', gap: 5, borderWidth: 1, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 7 },
  marketplaceLinkText: { fontSize: 11, fontWeight: '700' },
  resaleListingCard: { flexDirection: 'row', borderRadius: 14, borderWidth: 1, overflow: 'hidden', marginBottom: 12 },
  resaleListingImage: { width: 96, minHeight: 132 },
  resaleListingBody: { flex: 1, padding: 12, justifyContent: 'space-between' },
  resaleListingTop: { flexDirection: 'row', gap: 8 },
  resaleListingTitle: { fontSize: 15, lineHeight: 19, fontWeight: '800' },
  resaleListingMeta: { fontSize: 11, marginTop: 4 },
  resalePriceBlock: { alignItems: 'flex-end' },
  resaleListingPrice: { fontSize: 17, fontWeight: '900' },
  resaleOriginalPrice: { fontSize: 9, marginTop: 2 },
  resaleNetRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderTopWidth: 1, marginTop: 10, paddingTop: 9, gap: 8 },
  resaleNetLabel: { fontSize: 9, fontWeight: '600' },
  resaleNetValue: { fontSize: 11, fontWeight: '900' },
  resaleListingBottom: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginTop: 12 },
  listedStatus: { flexDirection: 'row', alignItems: 'center', gap: 5, borderRadius: 12, paddingHorizontal: 8, paddingVertical: 5 },
  listedDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#F59E0B' },
  listedStatusText: { color: '#F59E0B', fontSize: 10, fontWeight: '800' },
  resaleEmpty: { alignItems: 'center', paddingTop: 54, paddingHorizontal: 20, gap: 10 },
  resaleEmptyIcon: { width: 72, height: 72, borderRadius: 24, alignItems: 'center', justifyContent: 'center', marginBottom: 4 },
  secureResaleCard: { flexDirection: 'row', alignItems: 'flex-start', gap: 11, borderWidth: 1, borderRadius: 14, padding: 14, marginTop: 8 },
  secureResaleIcon: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  secureResaleTitle: { fontSize: 13, fontWeight: '800', marginBottom: 3 },
  secureResaleText: { fontSize: 11, lineHeight: 16 },

  successBanner: { flexDirection: 'row', alignItems: 'center', gap: 8, marginHorizontal: 20, borderRadius: 10, padding: 12, borderWidth: 1, marginBottom: 8 },
  successText: { fontSize: 13, fontWeight: '600', flex: 1 },

  nftBanner: { marginHorizontal: 20, borderRadius: 10, padding: 12, borderWidth: 1, marginBottom: 10 },
  nftBannerText: { color: '#818CF8', fontSize: 12, fontWeight: '600' },

  toolbarCard: { marginHorizontal: 20, marginBottom: 12, borderRadius: 16, borderWidth: 1, padding: 10 },
  toolbarRow: { flexDirection: 'row', gap: 8 },
  searchWrap: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 10, borderWidth: 1, paddingHorizontal: 10, paddingVertical: 8 },
  searchInput: { flex: 1, fontSize: 14 },
  filterControl: { minWidth: 54, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, borderRadius: 10, borderWidth: 1, paddingHorizontal: 9 },
  activeFilterBadge: { minWidth: 17, height: 17, borderRadius: 9, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.24)', paddingHorizontal: 4 },
  activeFilterBadgeText: { color: '#fff', fontSize: 9, fontWeight: '900' },
  filterPanel: { borderTopWidth: 1, marginTop: 10, paddingTop: 11, gap: 8 },
  filterLabel: { fontSize: 9, fontWeight: '900', letterSpacing: 1.1, marginTop: 2 },
  filterChipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  statusChip: { borderRadius: 20, borderWidth: 1, paddingHorizontal: 11, paddingVertical: 7 },
  statusChipText: { fontSize: 11, fontWeight: '700' },
  sortChipRow: { gap: 6 },
  resetFilters: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 5, paddingTop: 3 },
  resetFiltersText: { fontSize: 11, fontWeight: '700' },

  list: { paddingHorizontal: 20, paddingBottom: 140 },

  card: { borderRadius: 16, overflow: 'hidden', marginBottom: 16, borderWidth: 1 },
  imageWrap: { height: 170, position: 'relative' },
  image: { ...StyleSheet.absoluteFillObject, width: '100%', height: '100%' },
  imageOverlay: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(5,12,24,0.6)' },
  imageBadges: { position: 'absolute', top: 14, left: 14, flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  badge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 20 },
  badgeText: { color: '#fff', fontSize: 11, fontWeight: '700' },
  imageContent: { position: 'absolute', bottom: 0, left: 0, right: 0, padding: 14 },
  eventTitle: { color: '#fff', fontSize: 17, fontWeight: '800', marginBottom: 4 },
  eventSub: { color: 'rgba(255,255,255,0.75)', fontSize: 12, marginBottom: 2 },

  perf: { flexDirection: 'row', alignItems: 'center', height: 24 },
  circle: { width: 24, height: 24, borderRadius: 12 },
  dash: { flex: 1, borderTopWidth: 2, borderStyle: 'dashed', marginHorizontal: 6 },

  bottom: { padding: 14, gap: 10 },
  infoRow: { flexDirection: 'row', marginBottom: 4 },
  infoItem: { flex: 1 },
  infoLabel: { fontSize: 9, fontWeight: '700', letterSpacing: 1, textTransform: 'uppercase', marginBottom: 3 },
  infoValue: { fontSize: 14, fontWeight: '700' },

  actionsRow: { flexDirection: 'row', gap: 8 },
  viewBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, paddingVertical: 9, borderRadius: 10, borderWidth: 1 },
  viewBtnText: { fontSize: 13, fontWeight: '600' },
  transferBtn2: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, paddingVertical: 9, borderRadius: 10, borderWidth: 1 },
  shareTicketBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, paddingVertical: 9, borderRadius: 10, borderWidth: 1 },

  resaleRow: { flexDirection: 'row' },
  resaleBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 11, borderRadius: 10 },
  resaleBtnText: { color: '#fff', fontSize: 13, fontWeight: '800' },
  cancelListingBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 10, borderRadius: 10, borderWidth: 1 },
  cancelListingText: { fontSize: 13, fontWeight: '700' },

  assetCard: { borderRadius: 18, overflow: 'hidden', marginBottom: 16, borderWidth: 1 },
  assetImageWrap: { height: 154, position: 'relative' },
  assetImage: { ...StyleSheet.absoluteFillObject, width: '100%', height: '100%' },
  assetImageOverlay: { ...StyleSheet.absoluteFillObject },
  assetHeroContent: { ...StyleSheet.absoluteFillObject, flexDirection: 'row', alignItems: 'flex-end', gap: 12, padding: 16 },
  assetIcon: { width: 46, height: 46, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  assetCategory: { color: 'rgba(255,255,255,0.72)', fontSize: 9, fontWeight: '800', letterSpacing: 1.2, marginBottom: 3 },
  assetTitle: { color: '#fff', fontSize: 19, fontWeight: '900', letterSpacing: -0.3, marginBottom: 3 },
  assetIssuer: { color: 'rgba(255,255,255,0.82)', fontSize: 11, fontWeight: '600' },
  assetNftBadge: { alignSelf: 'flex-start', backgroundColor: 'rgba(5,12,24,0.45)', borderRadius: 14, paddingHorizontal: 8, paddingVertical: 5 },
  assetNftText: { color: '#fff', fontSize: 9, fontWeight: '800' },
  assetBody: { padding: 15, gap: 13 },
  assetStatusRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 },
  assetStatusBadge: { flexDirection: 'row', alignItems: 'center', gap: 5, borderRadius: 14, paddingHorizontal: 8, paddingVertical: 5 },
  assetStatusDot: { width: 6, height: 6, borderRadius: 3 },
  assetStatusText: { fontSize: 10, fontWeight: '800' },
  assetDescription: { fontSize: 13, lineHeight: 19 },
  assetDetails: { flexDirection: 'row', gap: 8 },
  assetDetail: { flex: 1, minWidth: 0 },
  assetMetaRow: { flexDirection: 'row', alignItems: 'center', gap: 6, borderTopWidth: 1, paddingTop: 11 },
  assetMetaText: { fontSize: 11, fontWeight: '600' },
  assetActions: { flexDirection: 'row', gap: 8 },
  assetActionBtn: { flex: 1 },
  assetDetailsBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 11 },

  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 40, paddingBottom: 60, gap: 12 },
  emptyTitle: { fontSize: 20, fontWeight: '700', textAlign: 'center' },
  emptyText: { fontSize: 14, textAlign: 'center', lineHeight: 21 },
  discoverBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 24, paddingVertical: 12, borderRadius: 50, marginTop: 8 },
  discoverBtnText: { color: '#fff', fontSize: 14, fontWeight: '800' },

  // Transfer modal
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.55)' },
  sheetWrap: { position: 'absolute', bottom: 0, left: 0, right: 0 },
  sheet: { borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 24, paddingBottom: 40 },
  handle: { width: 36, height: 4, borderRadius: 2, alignSelf: 'center', marginBottom: 20 },
  assetDetailSheet: { maxHeight: '88%' },
  assetDetailScroll: { paddingBottom: 4 },
  assetDetailHero: { flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1, borderRadius: 16, padding: 14, marginBottom: 12 },
  assetDetailIcon: { width: 50, height: 50, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  assetDetailCategory: { fontSize: 9, fontWeight: '900', letterSpacing: 1.1, marginBottom: 3 },
  assetDetailTitle: { fontSize: 19, lineHeight: 23, fontWeight: '900', marginBottom: 3 },
  assetDetailIssuer: { fontSize: 11, fontWeight: '600' },
  assetDetailDescription: { fontSize: 13, lineHeight: 19, marginVertical: 14 },
  assetDetailInfoCard: { borderWidth: 1, borderRadius: 14, paddingHorizontal: 14, marginTop: 14 },
  assetDetailInfoRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 16, paddingVertical: 11 },
  assetDetailInfoLabel: { fontSize: 9, fontWeight: '800', letterSpacing: 1 },
  assetDetailInfoValue: { flex: 1, textAlign: 'right', fontSize: 13, fontWeight: '700' },
  assetKeyCard: { borderWidth: 1, borderRadius: 14, padding: 14, marginTop: 12 },
  assetKeyValue: { fontFamily: 'monospace', fontSize: 13, letterSpacing: 1.2, marginTop: 7, marginBottom: 12 },
  assetKeyActions: { flexDirection: 'row', gap: 8 },
  assetKeyButton: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderWidth: 1, borderRadius: 10, paddingVertical: 10 },
  assetKeyButtonText: { fontSize: 11, fontWeight: '800' },
  assetDetailActions: { flexDirection: 'row', gap: 10, marginTop: 14 },
  assetShareBtn: { flex: 1.4, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, borderRadius: 12, paddingVertical: 14 },
  assetShareBtnText: { color: '#fff', fontSize: 14, fontWeight: '800' },

  modalTitle: { fontSize: 20, fontWeight: '800', marginBottom: 6, letterSpacing: -0.3 },
  modalSub: { fontSize: 13, lineHeight: 19, marginBottom: 18 },

  ticketSummary: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 12, padding: 12, borderWidth: 1, marginBottom: 18 },
  summaryImage: { width: 44, height: 44, borderRadius: 8 },
  summaryTitle: { fontSize: 14, fontWeight: '700', marginBottom: 2 },
  summarySub: { fontSize: 12 },

  inputLabel: { fontSize: 11, fontWeight: '700', letterSpacing: 0.8, textTransform: 'uppercase', marginBottom: 8 },
  inputWrap: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, marginBottom: 6 },
  input: { flex: 1, fontSize: 15 },
  errorText: { color: '#EF4444', fontSize: 12, marginBottom: 10 },
  withdrawDollar: { fontSize: 17, fontWeight: '800', marginRight: 5 },
  maxText: { fontSize: 11, fontWeight: '900', letterSpacing: 0.6 },
  withdrawBalance: { borderRadius: 14, borderWidth: 1, padding: 16, marginBottom: 18 },
  withdrawBalanceLabel: { fontSize: 9, fontWeight: '800', letterSpacing: 1.1, marginBottom: 5 },
  withdrawBalanceValue: { fontSize: 28, fontWeight: '900', letterSpacing: -0.7 },

  warnBox: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, borderRadius: 10, padding: 12, borderWidth: 1, marginTop: 10, marginBottom: 20 },
  warnText: { flex: 1, fontSize: 12, lineHeight: 17 },

  modalActions: { flexDirection: 'row', gap: 10 },
  cancelBtn: { flex: 1, paddingVertical: 14, borderRadius: 12, alignItems: 'center', borderWidth: 1 },
  cancelBtnText: { fontSize: 15, fontWeight: '700' },
  transferBtn: { flex: 2, paddingVertical: 14, borderRadius: 12, alignItems: 'center', backgroundColor: '#22c55e' },
  transferBtnText: { color: '#fff', fontSize: 15, fontWeight: '800' },

  doneWrap: { alignItems: 'center', paddingVertical: 24, gap: 10 },
  doneCircle: { width: 84, height: 84, borderRadius: 42, alignItems: 'center', justifyContent: 'center', marginBottom: 8 },
  doneTitle: { fontSize: 22, fontWeight: '800' },
  doneSub: { fontSize: 14, textAlign: 'center', lineHeight: 20 },
  withdrawDoneBtn: { marginTop: 12, minWidth: 130, borderRadius: 12, alignItems: 'center', paddingVertical: 13, paddingHorizontal: 20 },
});
