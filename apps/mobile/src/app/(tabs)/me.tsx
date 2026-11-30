import { router } from 'expo-router';
import { Alert } from 'react-native';

import { Body, Button, Card, Screen, Section, Title } from '@/components/ui';
import { useConnection } from '@/lib/connection';
import { wipeLocal } from '@/lib/localdb';

const SYNC_TEXT = {
  offline: "Server unreachable: is Tailscale on? Everything is kept on the phone until it’s back.",
  locked: 'The server is locked after a restart.',
  unauthorized: 'This phone was unpaired from the server.',
  error: 'Last sync failed.',
} as const;

export default function Me() {
  const { conn, lastSync, pending, sync, disconnect } = useConnection();

  const unpair = () =>
    Alert.alert('Unpair this phone?', 'Unsynced events on this phone will be lost. Data on the server stays.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Unpair',
        style: 'destructive',
        onPress: async () => {
          await wipeLocal();
          await disconnect();
          router.replace('/setup');
        },
      },
    ]);

  return (
    <Screen>
      <Title>Me</Title>
      <Section title="Sync">
        <Card>
          <Body>{pending === 0 ? 'Everything is synced.' : `${pending} change${pending > 1 ? 's' : ''} waiting to sync.`}</Body>
          {lastSync ? (
            <Body muted>
              {lastSync.ok
                ? `Last sync ${lastSync.at.toLocaleTimeString()}`
                : SYNC_TEXT[lastSync.reason]}
            </Body>
          ) : null}
          {lastSync && !lastSync.ok && lastSync.reason === 'locked' ? (
            <Button label="Unlock server" onPress={() => router.push('/unlock')} />
          ) : null}
          <Button label="Sync now" kind="secondary" onPress={() => void sync()} />
        </Card>
      </Section>
      <Section title="Server">
        <Card>
          <Body muted>{conn?.serverUrl}</Body>
          <Button label="Unpair this phone" kind="danger" onPress={unpair} />
        </Card>
      </Section>
      <Body muted>Food data © Open Food Facts contributors (ODbL). Scores are information, not medical advice.</Body>
    </Screen>
  );
}
