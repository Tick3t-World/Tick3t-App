import type { CatalogCategory } from '../context/eventCategories';
export type EventCategory = 'All' | CatalogCategory;

export interface TicketTier {
  id: string;
  name: string;
  price: number;
  perks: string[];
  remainingSupply?: number;
  currency?: string;
}

export interface Event {
  id: string;
  title: string;
  date: string;
  time: string;
  location: string;
  fullAddress: string;
  price: number; // lowest tier price
  image: string;
  attendees: number;
  category: EventCategory;
  available: number;
  saleStatus?: 'open' | 'scheduled' | 'sold_out' | 'closed';
  nextSaleAt?: string | null;
  activeCapacity?: number;
  resaleAvailable?: number;
  total: number;
  description: string;
  organizer: string;
  organizerId?: string;
  isVerifiedOrganizer: boolean;
  tags: string[];
  amenities: string[];
  tiers: TicketTier[];
  featured?: boolean;
  waitlistCount?: number;
  currency?: string;
}

export type VaultItemCategory =
  | 'concert'
  | 'membership'
  | 'course'
  | 'giftcard'
  | 'badge'
  | 'username';

export interface PurchasedTicket {
  eventStartsAt?: string | null;
  listing?: { status: string; id: string; expiresAt?: string | null; askingPrice: number } | null;
  transferUnlockAt?: string | null;
  tonNftAddress?: string | null;
  admissionStatus?: string;
  ticketArtworkPath?: string | null;
  id: string;
  eventId: string;
  eventTitle: string;
  eventDate: string;
  eventTime: string;
  eventLocation: string;
  eventImage: string;
  tierName: string;
  tierPrice: number;
  quantity: number;
  totalPaid: number;
  purchasedAt: string;
  keyCode: string;
  holderName: string;
  status: 'upcoming' | 'past' | 'cancelled';
  isNFT: boolean;
  category?: VaultItemCategory;
  description?: string;
  issuer?: string;
  expiresAt?: string;
  serialNumber?: string;
}

export interface MarketplaceListing {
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
  seller: string;
  sellerVerified: boolean;
  sellerRating?: number;
  quantity: number;
  listed: string;
  timeLeft?: string;
  views?: number;
  ticketsSold?: number;
  totalTickets?: number;
  description?: string;
  ticketId?: string;
  vaultCategory?: VaultItemCategory;
  vaultAsset?: Pick<PurchasedTicket, 'description' | 'issuer' | 'expiresAt' | 'serialNumber' | 'isNFT' | 'keyCode'>;
}

export interface User {
  id: string;
  name: string;
  email: string;
  role: 'user' | 'organizer' | 'admin';
  isVerified: boolean;
  bannerImage?: string;
}

export type NotificationType =
  | 'account'
  | 'offer_update'
  | 'event_reminder'
  | 'offer_received'
  | 'listing_sold'
  | 'transfer_received'
  | 'saved_almost_sold_out';

export interface AppNotification {
  id: string;
  type: NotificationType;
  title: string;
  body: string;
  timestamp: string; // ISO string
  read: boolean;
  deepLink?: string; // expo-router path
}

export interface NotifPrefs {
  events: boolean;      // event_reminder, saved_almost_sold_out
  resale: boolean;      // offer_received, listing_sold
  transfers: boolean;   // transfer_received
  marketing: boolean;   // future marketing types
}
