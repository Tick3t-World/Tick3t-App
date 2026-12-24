import { useState } from 'react';
import { View, Text, Pressable } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { openBrowserAsync } from 'expo-web-browser';
import { authenticatedRequest } from '@/context/AuthContext';
import { useTheme } from '@/context/ThemeContext';

type Status = { status: string; fulfillmentStatus: string; amountMinor: number; currency: string; checkoutAvailable?: boolean; redirectUrl?: string };

export default function RetailCheckoutStatus({ paymentId, userId }: { paymentId: string; userId: string }) {
  const { colors } = useTheme();
  const [checking, setChecking] = useState(false);
  const [checkError, setCheckError] = useState(false);
  const path = '/gifts/retail-checkout/' + encodeURIComponent(paymentId);
  const order = useQuery({
    queryKey: ['retail-checkout-status', userId, paymentId],
    queryFn: () => authenticatedRequest<Status>(path + '/status'),
    retry: false,
    gcTime: 0,
  });

  async function check(openCheckout = false) {
    setChecking(true);
    setCheckError(false);
    try {
      if (openCheckout && order.data?.redirectUrl) await openBrowserAsync(order.data.redirectUrl);
      if (order.data?.checkoutAvailable && order.data.fulfillmentStatus !== 'issued') await authenticatedRequest(path + '/check', {});
    } catch {
      setCheckError(true);
    } finally {
      await order.refetch();
      setChecking(false);
    }
  }

  return <View style={{ gap: 8 }}>
    {order.data?.redirectUrl && <Pressable accessibilityRole="button" disabled={checking} onPress={() => void check(true)}>
      <Text style={{ color: colors.primary }}>Open Smile&Pay sandbox</Text>
    </Pressable>}
    <Pressable accessibilityRole="button" disabled={order.isFetching || checking} onPress={() => void check()}>
      <Text style={{ color: colors.primary }}>Refresh order status</Text>
    </Pressable>
    {(order.isError || checkError) && <Text style={{ color: colors.text }}>Payment status could not be confirmed.</Text>}
    {order.data && <Text accessibilityLiveRegion="polite" style={{ color: colors.text }}>
      {order.data.currency} {(order.data.amountMinor / 100).toFixed(2)} · {order.data.status} · {order.data.fulfillmentStatus.replace(/_/g, ' ')}
    </Text>}
  </View>;
}
