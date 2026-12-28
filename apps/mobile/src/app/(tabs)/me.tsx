import { useQuery } from '@tanstack/react-query';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Switch } from 'react-native';

import { biometricsReady } from '@/components/LockGate';
import { Body, Button, Card, Row, Screen, Section, Title } from '@/components/ui';
import { confirm } from '@/lib/confirm';
import { useConnection } from '@/lib/connection';
import { pendingCount } from '@/lib/localdb';
import { notify } from '@/lib/notify';
import { lockEnabled, setLockEnabled } from '@/lib/settings';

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
    void lockEnabled().then(setLock);
    void biometricsReady().then(setCanLock);
  }, []);

  // Counted here too, so an event recorded since the last sync isn't reported as synced.
  const waiting = useQuery({ queryKey: ['events', 'pending'], queryFn: pendingCount });
  const { refetch } = waiting;
  useFocusEffect(
    useCallback(() => {
      void refetch();
    }, [refetch]),
  );
  useEffect(() => {
    void refetch();
  }, [refetch, lastSync]);
  const unsynced = waiting.data ?? pending;

  const unpair = async () => {
    if (!(await confirm('Unpair this phone?', 'Unsynced events on this phone will be lost. Data on the server stays.', 'Unpair'))) return;
    await disconnect();
    router.replace('/setup');
  };

  return (
    <Screen>
      <Title>Me</Title>
      <Section title="Sync">
        <Card>
          <Body>{unsynced === 0 ? 'Everything is synced.' : `${unsynced} change${unsynced > 1 ? 's' : ''} waiting to sync.`}</Body>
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
          <Button label="Sync now" kind="secondary" onPress={sync} />
        </Card>
      </Section>
      <Section title="Security">
        <Card>
          <Row style={{ justifyContent: 'space-between' }}>
            <Body style={{ flex: 1 }}>Lock with Face ID / fingerprint</Body>
            <Switch
              accessibilityLabel="Lock with Face ID / fingerprint"
              value={lock}
              disabled={!canLock}
              onValueChange={(v) => {
                setLock(v);
                setLockEnabled(v).catch(() => {
                  setLock(!v);
                  notify('Couldn’t change the lock setting.', 'error');
                });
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
