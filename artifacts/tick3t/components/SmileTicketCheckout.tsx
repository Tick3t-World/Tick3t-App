import { useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { openBrowserAsync } from 'expo-web-browser';
import { TICK3T_API_URL } from '@/constants/api';
import { authenticatedRequest, useAuth } from '@/context/AuthContext';
import { useApp } from '@/context/AppContext';
import { clearCheckoutKey, durableCheckoutKey } from './retailCheckoutKey';

interface Checkout {
  paymentId: string;
  status: 'pending' | 'completed' | 'failed';
  redirectUrl: string | null;
}

const path = '/payments/smilepay';
type Props = {
  eventId: string; tierId: string; quantity: number; paidTier: boolean;
  canBuy: boolean; textColor: string; actionColor: string;
};

export default function SmileTicketCheckout(props: Props) {
  const router = useRouter();
  const { user } = useAuth();
  const availability = useQuery({
    queryKey: ['smilepay-availability'],
    queryFn: async () => {
      const response = await fetch(TICK3T_API_URL + path + '/availability');
      if (!response.ok) return { sandbox: false };
      return await response.json() as { sandbox: boolean };
    },
    staleTime: 60_000,
  });
  if (!availability.data?.sandbox) {
    return props.paidTier ? <Text style={{ color: props.textColor }}>Paid checkout is currently unavailable.</Text> : null;
  }
  if (!user) {
    return props.paidTier && props.canBuy ? <Pressable onPress={() => router.push('/(auth)/sign-in')}>
      <Text style={{ color: props.actionColor }}>Sign in for sandbox checkout</Text>
    </Pressable> : null;
  }
  return <AccountCheckout key={user.id + ':' + props.eventId} userId={user.id} {...props} />;
}

function AccountCheckout({ eventId, tierId, quantity, paidTier, canBuy, textColor, actionColor, userId }: Props & { userId: string }) {
  const { refreshVault } = useApp();
  const router = useRouter();
  const [status, setStatus] = useState<Checkout>();
  const [busy, setBusy] = useState(false);
  const pending = useQuery({
    queryKey: ['smilepay-pending', userId, eventId],
    queryFn: async () => (await authenticatedRequest<{ checkout: Checkout | null }>(
      path + '/tickets/event/' + encodeURIComponent(eventId),
    )).checkout,
    retry: false,
  });
  const checkout = status ?? pending.data;
  const scope = `smilepay-ticket:${eventId}:${tierId}:${quantity}`;
  const check = (id: string) => authenticatedRequest<Checkout>(path + '/tickets/' + encodeURIComponent(id) + '/check', {});

  async function run(action: () => Promise<Checkout>, openHosted: boolean) {
    setBusy(true);
    try {
      let next = await action();
      setStatus(next);
      if (openHosted && next.redirectUrl) {
        await openBrowserAsync(next.redirectUrl);
        next = await check(next.paymentId);
        setStatus(next);
      }
      if (next.status !== 'pending') await clearCheckoutKey(userId, scope).catch(() => {});
      if (next.status === 'completed') void refreshVault().catch(() => {});
    } catch (error) {
      Alert.alert('Checkout unavailable', error instanceof Error ? error.message : 'Please try again.');
      await pending.refetch();
    } finally {
      setBusy(false);
    }
  }

  const action = (label: string, onPress: () => void) => (
    <Pressable accessibilityRole="button" disabled={busy} onPress={onPress} style={{ paddingVertical: 8 }}>
      <Text style={{ color: actionColor, fontWeight: '700', opacity: busy ? 0.5 : 1 }}>{label}</Text>
    </Pressable>
  );

  if (!paidTier && !checkout) return null;

  return <View style={{ gap: 3 }}>
    <Text style={{ color: textColor, fontWeight: '700' }}>Smile&Pay sandbox checkout</Text>
    {pending.isPending && !checkout && <Text style={{ color: textColor }}>Checking existing checkout…</Text>}
    {pending.isError && !checkout && action('Retry status check', () => void pending.refetch())}
    {checkout?.status === 'pending' && <>
      <Text style={{ color: textColor }}>Waiting for Smile&Pay to confirm the payment.</Text>
      {checkout.redirectUrl && action('Open Smile&Pay', () => void run(async () => checkout, true))}
      {action('Check payment', () => void run(() => check(checkout.paymentId), false))}
    </>}
    {checkout?.status === 'completed' && action('See issued tickets in Vault', () => router.replace('/(tabs)/vault'))}
    {checkout?.status === 'failed' && <Text style={{ color: textColor }}>Payment failed or was cancelled.</Text>}
    {paidTier && canBuy && (!checkout || checkout.status === 'failed') && !pending.isPending && !pending.isError && action('Pay in the sandbox', () => void run(async () => {
      const checkoutKey = await durableCheckoutKey(userId, scope);
      return authenticatedRequest(path + '/tickets', { eventId, ticketTierId: tierId, quantity, checkoutKey });
    }, true))}
  </View>;
}
