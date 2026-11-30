import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Switch } from 'react-native';

import { biometricsReady } from '@/components/LockGate';
import { Body, Button, Card, Row, Screen, Section, Title } from '@/components/ui';
import { useConnection } from '@/lib/connection';
import { getSetting, setSetting, wipeLocal } from '@/lib/localdb';

const SYNC_TEXT = {
  offline: "Server unreachable: is Tailscale on? Everything is kept on the phone until it’s back.",
  locked: 'The server is locked after a restart.',
  unauthorized: 'This phone was unpaired from the server.',
  error: 'Last sync failed.',
} as const;

export default function Me() {
  const { conn, lastSync, pending, sync, disconnect } = useConnection();
  const [lock, setLock] = useState(false);
  const [canLock, setCanLock] = useState(false);
  useEffect(() => {
    void getSetting('lock.enabled').then((v) => setLock(v === '1'));
    void biometricsReady().then(setCanLock);
  }, []);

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
      <Section title="Security">
        <Card>
          <Row style={{ justifyContent: 'space-between' }}>
            <Body style={{ flex: 1 }}>Lock with Face ID / fingerprint</Body>
            <Switch
              value={lock}
              disabled={!canLock}
              onValueChange={(v) => {
                setLock(v);
                void setSetting('lock.enabled', v ? '1' : '0');
              }}
            />
          </Row>
          {!canLock ? <Body muted>Set up Face ID or a fingerprint on the phone to use this.</Body> : null}
        </Card>
      </Section>
      <Section title="Health">
        <Card>
          <Button label="Apple Health / Health Connect" kind="secondary" onPress={() => router.push('/health')} />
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
