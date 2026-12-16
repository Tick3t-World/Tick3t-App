import { useState } from 'react';
import { Alert, Pressable, ScrollView, Share, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import AuthPrompt from '@/components/AuthPrompt';
import { authenticatedRequest, useAuth } from '@/context/AuthContext';
import { useTheme } from '@/context/ThemeContext';

type PartyEvent = { id: string; title: string; startsAt: string };
type PartyAccount = {
  friends: { id: string; name: string; events: PartyEvent[] }[];
  shareableEvents: (PartyEvent & { shared: boolean })[];
};
type Invite = { code: string; expiresAt: string };

const path = '/users/me/party-animals';

export default function PartyAnimalsScreen() {
  const { user } = useAuth();
  if (!user) return <SafeAreaView style={styles.screen}>
    <AuthPrompt screen="Party Animals" description="Sign in to connect with friends and share events." icon="people-outline" />
  </SafeAreaView>;
  return <AccountPartyAnimals key={user.id} userId={user.id} />;
}

function AccountPartyAnimals({ userId }: { userId: string }) {
  const router = useRouter();
  const { colors } = useTheme();
  const [invite, setInvite] = useState<Invite>();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const party = useQuery({
    queryKey: ['party-animals', userId],
    queryFn: () => authenticatedRequest<PartyAccount>(path),
  });
  const title = { color: colors.text };
  const subdued = { color: colors.textSecondary };

  async function change(action: () => Promise<unknown>) {
    setBusy(true);
    try {
      await action();
      await party.refetch();
    } catch (error) {
      Alert.alert('Could not update Party Animals', error instanceof Error ? error.message : 'Please try again.');
    } finally {
      setBusy(false);
    }
  }

  const button = (label: string, onPress: () => void, disabled = busy) => (
    <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress}
      style={[styles.button, { borderColor: colors.border, opacity: disabled ? 0.5 : 1 }]}>
      <Text style={{ color: colors.text, fontWeight: '600' }}>{label}</Text>
    </Pressable>
  );

  return <SafeAreaView style={[styles.screen, { backgroundColor: colors.background }]}>
    <ScrollView contentContainerStyle={styles.body}>
      {button('Back to profile', () => router.back(), false)}
      <Text accessibilityRole="header" style={[styles.heading, title]}>Party Animals</Text>
      <Text style={subdued}>Connect with friends to share the events you choose.</Text>
      {button('Create friend invite', () => void change(async () => {
        setInvite(await authenticatedRequest<Invite>(path + '/invites', {}));
      }))}
      {invite && <>
        <Text selectable style={title}>{invite.code}</Text>
        <Text style={subdued}>Single use. Expires {new Date(invite.expiresAt).toLocaleString()}.</Text>
        {button('Share invite code', () => void Share.share({
          message: `Connect with me in Tick3t. Open Party Animals in your profile and enter this invite code: ${invite.code}`,
        }).catch(() => Alert.alert('Copy the invite code above to share it.')))}
      </>}
      <TextInput accessibilityLabel="Friend's invite code" placeholder="Friend's invite code" placeholderTextColor={colors.textMuted}
        value={code} onChangeText={setCode} autoCapitalize="none" autoCorrect={false} maxLength={32}
        style={[styles.input, title, { borderColor: colors.border }]} />
      {button('Connect', () => void change(async () => {
        await authenticatedRequest(path + '/accept', { code: code.trim() });
        setCode('');
      }), busy || code.trim().length !== 24)}
      {party.isPending && <Text style={subdued}>Loading friends and events…</Text>}
      {party.isError && <>
        <Text style={subdued}>Party Animals could not be loaded.</Text>
        {button('Retry', () => void party.refetch())}
      </>}
      {party.data && <>
        <Text accessibilityRole="header" style={[styles.subheading, title]}>Friends</Text>
        {!party.data.friends.length && <Text style={subdued}>No friends connected yet.</Text>}
        {party.data.friends.map(friend => (
          <View key={friend.id} style={[styles.card, { borderColor: colors.border }]}>
            <Text style={[styles.subheading, title]}>{friend.name}</Text>
            {!friend.events.length && <Text style={subdued}>No events shared.</Text>}
            {friend.events.map(event => (
              <Pressable key={event.id} accessibilityRole="link" onPress={() => router.push(`/event/${event.id}`)}>
                <Text style={{ color: colors.primary }}>{event.title}</Text>
              </Pressable>
            ))}
            {button('Disconnect', () => Alert.alert('Disconnect friend?', friend.name, [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Disconnect', style: 'destructive', onPress: () => void change(() => (
                authenticatedRequest(path + '/friends/' + encodeURIComponent(friend.id), undefined, 'DELETE')
              )) },
            ]))}
          </View>
        ))}
        <Text accessibilityRole="header" style={[styles.subheading, title]}>Share your events</Text>
        {!party.data.shareableEvents.length && <Text style={subdued}>No eligible events in your Vault.</Text>}
        {party.data.shareableEvents.map(event => (
          <View key={event.id} style={[styles.card, { borderColor: colors.border }]}>
            <Text style={title}>{event.title}</Text>
            {button(event.shared ? 'Stop sharing' : 'Share with friends', () => void change(() => (
              authenticatedRequest(path + '/events/' + encodeURIComponent(event.id), undefined, event.shared ? 'DELETE' : 'PUT')
            )))}
          </View>
        ))}
      </>}
    </ScrollView>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  body: { padding: 20, gap: 12 },
  heading: { fontSize: 30, fontWeight: '800' },
  subheading: { fontSize: 16, fontWeight: '700' },
  button: { alignSelf: 'flex-start', paddingHorizontal: 12, paddingVertical: 10, borderWidth: 1, borderRadius: 8 },
  input: { padding: 12, borderWidth: 1, borderRadius: 8 },
  card: { padding: 12, gap: 8, borderWidth: 1, borderRadius: 10 },
});
