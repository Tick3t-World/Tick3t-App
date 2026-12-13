import React, { useState } from 'react';
import { Alert, Linking, Pressable, ScrollView, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { authenticatedGet, authenticatedRequest } from '@/context/AuthContext';
import { useTheme } from '@/context/ThemeContext';

type Topic = 'help' | 'bug';
type History = {
  messages: Array<{ id: number; topic: Topic; body: string; createdAt: string; fromStaff: boolean }>;
  available: boolean;
  email: string | null;
  older: number | null;
};

// Only a deduplication identifier. Authorization comes from the signed-in session.
const messageKey = () => Date.now().toString(36) + '_' + Math.random().toString(36).slice(2) + '_' + Math.random().toString(36).slice(2);

export default function SupportConversation({ account }: { account: string }) {
  const { colors: C } = useTheme();
  const { height } = useWindowDimensions();
  const [before, setBefore] = useState<number>();
  const [topic, setTopic] = useState<Topic>('help');
  const [body, setBody] = useState('');
  const [clientKey, setClientKey] = useState(messageKey);
  const [sending, setSending] = useState(false);
  const [failed, setFailed] = useState(false);
  const history = useQuery({
    queryKey: ['support', account, before],
    queryFn: () => authenticatedGet<History>('/support/me' + (before ? '?before=' + before : '')),
    retry: false, gcTime: 0, refetchInterval: before ? false : 15000,
  });
  const data = history.data;
  async function submit() {
    if (sending || !body.trim()) return;
    setSending(true);
    setFailed(false);
    try {
      await authenticatedRequest('/support/me', { topic, body: body.trim(), clientKey });
      setBody('');
      setClientKey(messageKey());
      void history.refetch();
    } catch { setFailed(true); }
    finally { setSending(false); }
  }
  const action = { color: C.primary, paddingVertical: 10, fontWeight: '600' as const };
  return (
    <ScrollView keyboardShouldPersistTaps="handled" style={{ maxHeight: height * 0.62 }} contentContainerStyle={{ gap: 10 }}>
      <Pressable onPress={() => Alert.alert('Ticket help',
        'Find issued tickets in your Vault. Open the ticket to show its admission QR at entry. Eligible tickets can be listed for resale from the Vault. Only tickets with a confirmed NFT address display an NFT badge.')}>
        <Text style={action}>Ticket FAQs</Text>
      </Pressable>
      {history.isPending && <Text style={{ color: C.textMuted }}>Loading messages…</Text>}
      {history.isError && <Pressable onPress={() => void history.refetch()}>
        <Text style={action}>Messages unavailable · Retry</Text>
      </Pressable>}
      {data && !history.isError && <>
        {data.email && <Pressable onPress={() => void Linking.openURL('mailto:' + data.email)
          .catch(() => Alert.alert('Email support', data.email ?? ''))}>
          <Text style={action}>Email support · {data.email}</Text>
        </Pressable>}
        {!data.available && <Text style={{ color: C.textMuted }}>Support messaging is currently unavailable.</Text>}
        {!before && data.available && <>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            {(['help', 'bug'] as const).map(value => <Pressable key={value} disabled={sending}
              accessibilityRole="button" accessibilityState={{ selected: value === topic }}
              onPress={() => { setTopic(value); setClientKey(messageKey()); }}
              style={{ borderRadius: 12, padding: 10, backgroundColor: value === topic ? C.primary : C.surface }}>
              <Text style={{ color: value === topic ? '#fff' : C.text }}>{value === 'help' ? 'Ask for help' : 'Report a bug'}</Text>
            </Pressable>)}
          </View>
          <TextInput multiline maxLength={2000} editable={!sending} value={body}
            onChangeText={text => { setBody(text); setClientKey(messageKey()); }}
            placeholder="What happened?" placeholderTextColor={C.textMuted}
            style={{ minHeight: 84, maxHeight: 150, textAlignVertical: 'top', borderColor: C.border, borderWidth: 1, color: C.text, borderRadius: 12, padding: 12 }} />
          <Text style={{ color: C.textSecondary }}>Keep passwords, bank details and ticket codes out of messages. Check here for replies.</Text>
          {failed && <Text style={{ color: C.text }}>Delivery unconfirmed. Retry the same message or check the conversation.</Text>}
          <Pressable accessibilityRole="button" disabled={sending || !body.trim()} onPress={submit}>
            <Text style={[action, !body.trim() && { opacity: 0.5 }]}>{sending ? 'Sending…' : 'Send message'}</Text>
          </Pressable>
        </>}
        {!!before && <Pressable onPress={() => setBefore(undefined)}><Text style={action}>Latest messages</Text></Pressable>}
        {[...data.messages].reverse().map(row => <View key={row.id} style={{ backgroundColor: C.surface, padding: 12, borderRadius: 12 }}>
          <Text style={{ color: C.textMuted, fontSize: 12 }}>{row.fromStaff ? 'Support' : 'You'}{row.topic === 'bug' ? ' · Bug report' : ''} · {new Date(row.createdAt).toLocaleString()}</Text>
          <Text style={{ color: C.text, marginTop: 6 }}>{row.body}</Text>
        </View>)}
        {!!data.older && <Pressable onPress={() => setBefore(data.older!)}><Text style={action}>Older messages</Text></Pressable>}
      </>}
    </ScrollView>
  );
}
