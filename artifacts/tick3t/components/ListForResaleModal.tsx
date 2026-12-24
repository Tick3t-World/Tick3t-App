import { authenticatedRequest } from '@/context/AuthContext';
import React, { useState } from 'react';
import {
  Modal, View, Text, TextInput, Pressable, StyleSheet, KeyboardAvoidingView, Platform,
} from 'react-native';
import { Colors } from '@/constants/colors';
import { PurchasedTicket } from '@/types';

interface ListForResaleModalProps {
  visible: boolean;
  ticket: PurchasedTicket | null;
  onClose: () => void;
  onConfirm: (ticket: PurchasedTicket, price: number) => Promise<void>;
}

export default function ListForResaleModal({ visible, ticket, onClose, onConfirm }: ListForResaleModalProps) {
  const C = Colors.dark;
  const [price, setPrice] = useState('');
  const [error, setError] = useState('');
  const category = ticket?.category ?? 'concert';
  const canResell = category === 'concert' || category === 'username';

  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<{ askingPrice: number; currency: string; platformFeeAmount: number; recipientAmount: number }>();
  const handleConfirm = async () => {
    if (busy || !ticket || !canResell) return;
    const askingPrice = Number(price);
    if (!/^\d+(?:\.\d{1,2})?$/.test(price.trim()) || askingPrice <= 0 || askingPrice > 99999999.99) {
      setError('Enter a positive USD price with up to two decimal places.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      if (preview?.askingPrice === askingPrice) {
        await onConfirm(ticket, askingPrice);
      } else {
        const result = await authenticatedRequest<NonNullable<typeof preview>>('/marketplace/resale-preview', { askingPrice });
        if (result.currency !== 'USD' || result.askingPrice !== askingPrice ||
            !Number.isFinite(result.platformFeeAmount) || !Number.isFinite(result.recipientAmount)) throw new Error();
        setPreview(result);
      }
    } catch (err) {
      setError(preview ? 'Listing unconfirmed. Refresh your Vault before retrying.' : 'Fee preview unavailable. Try again.');
    } finally {
      setBusy(false);
    }
  };

  const handleClose = () => {
    if (busy) return;
    setPreview(undefined);
    setPrice('');
    setError('');
    onClose();
  };

  if (!ticket || !canResell) return null;


  const itemLabel = category === 'username' ? 'Username' : 'Ticket';

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={handleClose}>
      <Pressable style={styles.backdrop} onPress={handleClose}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.kav}>
          <Pressable style={[styles.sheet, { backgroundColor: C.card, borderColor: C.border }]} onPress={() => {}}>
            {/* Handle */}
            <View style={[styles.handle, { backgroundColor: C.border }]} />

            <Text style={[styles.title, { color: C.text }]}>List {itemLabel} for Resale</Text>
            <Text style={[styles.subtitle, { color: C.textSecondary }]}>{ticket.eventTitle}</Text>
            <Text style={[styles.tier, { color: C.textMuted }]}>{ticket.tierName} · Qty ×{ticket.quantity}</Text>

            {/* Original price */}
            <View style={[styles.infoRow, { backgroundColor: C.background, borderColor: C.border }]}>
              <Text style={[styles.infoLabel, { color: C.textMuted }]}>Original price</Text>
              <Text style={[styles.infoValue, { color: C.text }]}>${ticket.tierPrice}</Text>
            </View>
            {/* Price input */}
            <Text style={[styles.inputLabel, { color: C.textSecondary }]}>Your resale price (USD)</Text>
            <View style={[styles.inputWrapper, { borderColor: error ? '#EF4444' : C.border, backgroundColor: C.background }]}>
              <Text style={[styles.dollar, { color: C.textMuted }]}>$</Text>
              <TextInput
                style={[styles.input, { color: C.text }]}
                value={price}
                editable={!busy}
                onChangeText={t => { setPreview(undefined); setPrice(t); setError(''); }}
                placeholder="0.00"
                placeholderTextColor={C.textMuted}
                keyboardType="decimal-pad"
                autoFocus
              />
            </View>
            {error ? <Text style={styles.error}>{error}</Text> : null}

            {/* Platform fee note */}
            <View style={[styles.feeNote, { backgroundColor: '#6366F115', borderColor: '#6366F140' }]}>
              <Text style={[styles.feeNoteText, { color: '#818CF8' }]}>
                {preview ? `Platform fee $${preview.platformFeeAmount.toFixed(2)} · Estimated proceeds if sold at this price $${preview.recipientAmount.toFixed(2)}` : 'Review the platform fee and estimated proceeds before listing.'}
              </Text>
            </View>

            {/* Actions */}
            <View style={styles.actions}>
              <Pressable style={[styles.cancelBtn, { borderColor: C.border }]} onPress={handleClose}>
                <Text style={[styles.cancelText, { color: C.textSecondary }]}>Cancel</Text>
              </Pressable>
              <Pressable style={[styles.confirmBtn, { backgroundColor: Colors.dark.primary }]} disabled={busy} onPress={handleConfirm}>
                <Text style={styles.confirmText}>{busy ? 'Please wait…' : preview ? 'List ' + itemLabel : 'Review fees'}</Text>
              </Pressable>
            </View>
          </Pressable>
        </KeyboardAvoidingView>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.7)', justifyContent: 'flex-end' },
  kav: { width: '100%' },
  sheet: { borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 24, paddingBottom: 36, borderTopWidth: 1, borderLeftWidth: 1, borderRightWidth: 1 },
  handle: { width: 40, height: 4, borderRadius: 2, alignSelf: 'center', marginBottom: 20 },
  title: { fontSize: 22, fontWeight: '800', letterSpacing: -0.4, marginBottom: 4 },
  subtitle: { fontSize: 15, fontWeight: '600', marginBottom: 2 },
  tier: { fontSize: 13, marginBottom: 20 },
  infoRow: { flexDirection: 'row', justifyContent: 'space-between', padding: 12, borderRadius: 10, borderWidth: 1, marginBottom: 8 },
  infoLabel: { fontSize: 13 },
  infoValue: { fontSize: 13, fontWeight: '700' },
  inputLabel: { fontSize: 13, fontWeight: '600', marginTop: 12, marginBottom: 8 },
  inputWrapper: { flexDirection: 'row', alignItems: 'center', borderWidth: 1.5, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 4, marginBottom: 6 },
  dollar: { fontSize: 22, fontWeight: '700', marginRight: 6 },
  input: { flex: 1, fontSize: 28, fontWeight: '800', paddingVertical: 10 },
  error: { color: '#EF4444', fontSize: 12, marginBottom: 4 },
  feeNote: { borderRadius: 10, padding: 12, borderWidth: 1, marginTop: 12, marginBottom: 20 },
  feeNoteText: { fontSize: 12, lineHeight: 18 },
  actions: { flexDirection: 'row', gap: 12 },
  cancelBtn: { flex: 1, borderWidth: 1, borderRadius: 14, paddingVertical: 14, alignItems: 'center' },
  cancelText: { fontSize: 15, fontWeight: '600' },
  confirmBtn: { flex: 2, borderRadius: 14, paddingVertical: 14, alignItems: 'center' },
  confirmText: { color: '#fff', fontSize: 15, fontWeight: '800' },
});
