import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Platform, Switch } from 'react-native';

import { Chips } from '@/components/Chips';
import { biometricsReady, changeLock } from '@/components/LockGate';
import { Body, Button, Card, Row, Screen, Section } from '@/components/ui';
import { confirm } from '@/lib/confirm';
import { UnsyncedEventsError, useConnection } from '@/lib/connection';
import { FIGURE_CREDIT } from '@/lib/figures';
import { notify } from '@/lib/notify';
import { lockEnabled } from '@/lib/settings';
import { setAppearance, useAppearance, type Appearance } from '@/lib/theme';

const APPEARANCES: { value: Appearance; label: string }[] = [
  { value: 'dark', label: 'Dark' },
  { value: 'light', label: 'Light' },
  { value: 'phone', label: 'Like the phone' },
];

const SYNC_TEXT = {
  offline: "Server unreachable: is Tailscale on? Everything is kept on the phone until it’s back.",
  locked: 'The server is locked after a restart.',
  unauthorized: 'This phone was unpaired from the server.',
  error: 'Last sync failed.',
} as const;

export default function Settings() {
  const { conn, lastSync, pending, rejected, sync, disconnect } = useConnection();
  const appearance = useAppearance();
  const [lock, setLock] = useState(false);
  const [canLock, setCanLock] = useState(false);
  useEffect(() => {
    void lockEnabled().then(setLock);
    void biometricsReady().then(setCanLock);
  }, []);

  const unpair = async () => {
    if (!(await confirm('Unpair this phone?', 'My data is erased from this phone. The server keeps everything it has received.', 'Unpair'))) return;
    try {
      await disconnect();
    } catch (error) {
      if (!(error instanceof UnsyncedEventsError)) throw error;
      const lost = `${error.count} ${error.count === 1 ? 'entry was' : 'entries were'} never sent to the server and will be lost for good.`;
      if (!(await confirm('Erase unsent data?', lost, 'Erase and unpair'))) return;
      await disconnect({ force: true });
    }
    router.replace('/setup');
  };

  return (
    <Screen>
      <Section title="Goal">
        <Card>
          <Button label="Profile and goal" kind="secondary" onPress={() => router.push('/profile')} />
        </Card>
      </Section>
      <Section title="Colours">
        <Chips options={APPEARANCES} value={appearance} onChange={(v) => void setAppearance(v).catch(() => notify('Couldn’t save this choice.', 'error'))} />
      </Section>
      <Section title="Sync">
        <Card>
          <Body>{pending === 0 ? (rejected === 0 ? 'Everything is synced.' : 'Nothing left to send.') : `${pending} change${pending > 1 ? 's' : ''} waiting to sync.`}</Body>
          {rejected > 0 ? (
            <Body>{rejected} {rejected === 1 ? 'entry was' : 'entries were'} refused by the server. Kept on this phone and retried after a server update.</Body>
          ) : null}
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
          {lastSync && !lastSync.ok && lastSync.reason === 'unauthorized' ? (
            <Button label="Pair again" onPress={() => router.push('/setup')} />
          ) : null}
          <Button label="Sync now" kind="secondary" onPress={sync} />
        </Card>
      </Section>
      {/* Face ID and Apple Health need the native app: a web page can't reach them. */}
      {Platform.OS === 'web' ? (
        <Section title="Health">
          <Card>
            <Button label="Apple Watch" kind="secondary" onPress={() => router.push('/apple-watch')} />
          </Card>
        </Section>
      ) : (
        <>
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
                    changeLock(v).catch(() => {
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
        </>
      )}
      <Section title="Server">
        <Card>
          <Body muted>{conn?.serverUrl}</Body>
          <Button label="Unpair this phone" kind="danger" onPress={unpair} />
        </Card>
      </Section>
      <Body muted>Food data © Open Food Facts contributors (ODbL). Scores are information, not medical advice.</Body>
      <Body muted>{FIGURE_CREDIT}</Body>
    </Screen>
  );
}
