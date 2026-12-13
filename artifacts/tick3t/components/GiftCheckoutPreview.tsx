import { useRef, useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { authenticatedRequest, useAuth } from "@/context/AuthContext";
import { useApp } from "@/context/AppContext";
import { useTheme } from "@/context/ThemeContext";
import { clearCheckoutKey, durableCheckoutKey, existingCheckoutKey } from "@/components/retailCheckoutKey";

type Selection = { eventId: string; ticketTierId: string; quantity: number };
type Quote = { currency: string; subtotalMinor: number; discountMinor: number; giftAppliedMinor: number; remainingDueMinor: number; checkoutAvailable: boolean };
type Receipt = { paymentId: string; tickets: string[] };
type Wallet = { received: { id: string; design: string; currency: string; scope?: string; balanceMinor: number; revokedAt?: string; expiresAt?: string }[] };

export default function GiftCheckoutPreview(props: Selection) {
  const { user } = useAuth();
  return user && <Checkout key={user.id} userId={user.id} {...props} />;
}

function Checkout({ eventId, ticketTierId, quantity, userId }: Selection & { userId: string }) {
  const queries = useQueryClient();
  const router = useRouter();
  const { refreshVault } = useApp();
  const { colors } = useTheme();
  const scope = "ticket-gift:" + eventId;
  const [open, setOpen] = useState(false);
  const [giftId, setGiftId] = useState("");
  const [voucherCode, setVoucherCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<{ key: string; quote: Quote }>();
  const [receipt, setReceipt] = useState<Receipt>();
  const lock = useRef(false);

  const input = { eventId, ticketTierId, quantity, giftId: giftId || undefined, voucherCode: voucherCode.trim() || undefined };
  const key = JSON.stringify(input);
  const quote = result?.key === key ? result.quote : undefined;
  const wallet = useQuery({
    queryKey: ["checkout-gifts", userId], queryFn: () => authenticatedRequest<Wallet>("/gifts/wallet"), enabled: open, retry: false,
  });
  const saved = useQuery({
    queryKey: ["covered-checkout-key", userId, scope], queryFn: () => existingCheckoutKey(userId, scope), enabled: open,
  });

  async function run(operation: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      await operation();
    } catch (error) {
      setError(error instanceof Error ? error.message : "Checkout could not be confirmed.");
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  async function finish(completed: Receipt) {
    setReceipt(completed);
    setResult(undefined);
    await clearCheckoutKey(userId, scope).catch(() => {});
    void saved.refetch();
    void wallet.refetch();
    void queries.invalidateQueries({ queryKey: ["gift-wallet", userId] });
    void refreshVault().catch(() => {});
  }

  function preview() {
    setResult(undefined);
    void run(async () => {
      const quote = await authenticatedRequest<Quote>("/gifts/checkout/preview", input);
      setResult({ key, quote });
    });
  }

  function redeem() {
    if (!quote?.checkoutAvailable) return;
    const { subtotalMinor, discountMinor, giftAppliedMinor } = quote;
    void run(async () => {
      const requestKey = await durableCheckoutKey(userId, scope);
      try {
        await finish(await authenticatedRequest<Receipt>("/gifts/checkout/redeem", {
          ...input, requestKey, expected: { subtotalMinor, discountMinor, giftAppliedMinor },
        }));
      } finally {
        void saved.refetch();
      }
    });
  }

  function recover() {
    void run(async () => {
      const requestKey = await existingCheckoutKey(userId, scope);
      if (!requestKey) return;
      const { checkout } = await authenticatedRequest<{ checkout: Receipt | null }>("/gifts/checkout/" + encodeURIComponent(requestKey) + "/status");
      if (!checkout) throw new Error("No completed redemption was found. Review your quote before retrying.");
      await finish(checkout);
    });
  }

  const label = { color: colors.text, fontWeight: "700" as const };
  const muted = { color: colors.textSecondary };
  const button = (title: string, action: () => void, disabled = false, selected = false) =>
    <Pressable accessibilityRole="button" accessibilityState={{ disabled, selected }} disabled={disabled} onPress={action}
      style={{ padding: 12, borderWidth: 1, borderColor: selected ? colors.primary : colors.border, borderRadius: 12, opacity: disabled ? 0.5 : 1 }}>
      <Text style={label}>{title}</Text>
    </Pressable>;

  return <View style={{ gap: 10, padding: 14, borderWidth: 1, borderColor: colors.border, borderRadius: 16, backgroundColor: colors.card }}>
    {button("Gift cards & vouchers", () => setOpen(!open))}
    {open && <>
      <Text style={label}>Gift card</Text>
      {button("No gift card", () => setGiftId(""), busy, !giftId)}
      {wallet.isPending ? <Text style={muted}>Loading gift cards…</Text>
        : wallet.isError ? button("Retry wallet", () => void wallet.refetch())
          : wallet.data?.received.filter(g => g.scope !== "multi_store" && g.balanceMinor > 0 && !g.revokedAt &&
              (!g.expiresAt || new Date(g.expiresAt) > new Date())).map(g =>
            <View key={g.id}>{button(g.design + " · " + g.currency + " " + (g.balanceMinor / 100).toFixed(2), () => setGiftId(g.id), busy, giftId === g.id)}</View>)}
      <Text style={label}>Promotional voucher</Text>
      <TextInput accessibilityLabel="Promotional voucher code" value={voucherCode} onChangeText={setVoucherCode}
        editable={!busy} autoCapitalize="none" autoCorrect={false} maxLength={128}
        style={{ borderWidth: 1, borderColor: colors.border, borderRadius: 12, padding: 12, color: colors.text }}/>
      {button("Review savings", preview, busy || (!giftId && voucherCode.trim().length < 4))}
      {quote && <View accessibilityLiveRegion="polite" style={{ gap: 8 }}>
        {[["Subtotal", quote.subtotalMinor], ["Voucher discount", quote.discountMinor],
          ["Gift card applied", quote.giftAppliedMinor], ["Remaining payable", quote.remainingDueMinor]].map(([name, value]) =>
          <View key={name} style={{ flexDirection: "row", justifyContent: "space-between" }}>
            <Text style={label}>{name}</Text><Text style={label}>{quote.currency} {(Number(value) / 100).toFixed(2)}</Text>
          </View>)}
        {quote.checkoutAvailable ? button("Redeem and get tickets in sandbox", redeem, busy)
          : <Text style={muted}>{quote.remainingDueMinor > 0
            ? "These savings leave a balance. The separate ticket checkout charges the full price."
            : "Redemption is currently unavailable."}</Text>}
      </View>}
      {saved.data && button("Check previous redemption", recover, busy)}
      {busy && <Text accessibilityLiveRegion="polite" style={muted}>Updating checkout…</Text>}
      {!!error && <Text accessibilityLiveRegion="polite" style={muted}>{error}</Text>}
      {receipt && <>
        <Text accessibilityLiveRegion="polite" style={label}>Tickets issued.</Text>
        {button("View in Vault", () => router.push("/(tabs)/vault"))}
      </>}
    </>}
  </View>;
}
