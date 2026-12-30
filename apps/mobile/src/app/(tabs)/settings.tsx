import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Platform } from 'react-native';

import { Chips } from '@/components/Chips';
import { biometricsReady, changeLock } from '@/components/LockGate';
import { Notifications } from '@/components/Notifications';
import { Toggle } from '@/components/Toggle';
import { Body, Button, Card, Screen, Section, Title } from '@/components/ui';
import { confirm } from '@/lib/confirm';
import { UnsyncedEventsError, useConnection } from '@/lib/connection';
import { FIGURE_CREDIT } from '@/lib/figures';
import { notify } from '@/lib/notify';
import { turnOffPush } from '@/lib/push';
import { lockEnabled } from '@/lib/settings';
import { setAppearance, useAppearance, type Appearance } from '@/lib/theme';
import { locale, msg, t, tn } from '@/lib/i18n';

const APPEARANCES: { value: Appearance; label: string }[] = [
  { value: 'dark', label: msg('Dark') },
  { value: 'light', label: msg('Light') },
  { value: 'phone', label: msg('Like the phone') },
];

const SYNC_TEXT = {
  offline: msg("Server unreachable: is Tailscale on? Everything is kept on the phone until it’s back."),
  locked: msg('The server is locked after a restart.'),
  unauthorized: msg('This phone was unpaired from the server.'),
  error: msg('Last sync failed.'),
} as const;

export default function Settings() {
  const { conn, api, lastSync, pending, rejected, sync, disconnect } = useConnection();
  const appearance = useAppearance();
  const [lock, setLock] = useState(false);
  const [canLock, setCanLock] = useState(false);
  useEffect(() => {
    void lockEnabled().then(setLock);
    void biometricsReady().then(setCanLock);
  }, []);

  const unpair = async () => {
    if (!(await confirm(t('Unpair this phone?'), t('My data is erased from this phone. The server keeps everything it has received.'), t('Unpair')))) return;
    try {
      await disconnect();
    } catch (error) {
      if (!(error instanceof UnsyncedEventsError)) throw error;
      const lost = tn(error.count, '{n} entry was never sent to the server and will be lost for good.', '{n} entries were never sent to the server and will be lost for good.');
      if (!(await confirm(t('Erase unsent data?'), lost, t('Erase and unpair')))) return;
      await disconnect({ force: true });
    }
    // The questions stop with the pairing. The phone's token still works for this last request.
    if (Platform.OS === 'web' && api) await turnOffPush(api).catch(() => undefined);
    router.replace('/setup');
  };

  return (
    <Screen>
      <Title>{t('Settings')}</Title>
      <Section title={t('Goal')}>
        <Card>
          <Button label={t('Profile and goal')} kind="secondary" onPress={() => router.push('/profile')} />
        </Card>
      </Section>
      <Section title={t('Colours')}>
        <Chips options={APPEARANCES.map((o) => ({ ...o, label: t(o.label) }))} value={appearance} onChange={(v) => void setAppearance(v).catch(() => notify(t('Couldn’t save this choice.'), 'error'))} />
      </Section>
      <Notifications />
      <Section title={t('Sync')}>
        <Card>
          <Body>{pending === 0 ? (rejected === 0 ? t('Everything is synced.') : t('Nothing left to send.')) : tn(pending, '{n} change waiting to sync.', '{n} changes waiting to sync.')}</Body>
          {rejected > 0 ? (
            <Body>{tn(rejected, '{n} entry was refused by the server. Kept on this phone and retried after a server update.', '{n} entries were refused by the server. Kept on this phone and retried after a server update.')}</Body>
          ) : null}
          {lastSync ? (
            <Body muted>
              {lastSync.ok
                ? t('Last sync {time}', { time: lastSync.at.toLocaleTimeString(locale()) })
                : t(SYNC_TEXT[lastSync.reason])}
            </Body>
          ) : null}
          {lastSync && !lastSync.ok && lastSync.reason === 'locked' ? (
            <Button label={t('Unlock server')} onPress={() => router.push('/unlock')} />
          ) : null}
          {lastSync && !lastSync.ok && lastSync.reason === 'unauthorized' ? (
            <Button label={t('Pair again')} onPress={() => router.push('/setup')} />
          ) : null}
          <Button label={t('Sync now')} kind="secondary" onPress={sync} />
        </Card>
      </Section>
      {/* Face ID and Apple Health need the native app: a web page can't reach them. */}
      {Platform.OS === 'web' ? (
        <Section title={t('Health')}>
          <Card>
            <Button label={t('Apple Watch')} kind="secondary" onPress={() => router.push('/apple-watch')} />
          </Card>
        </Section>
      ) : (
        <>
          <Section title={t('Security')}>
            <Card>
              <Toggle
                label={t('Lock with Face ID / fingerprint')}
                value={lock}
                disabled={!canLock}
                onChange={(v) => {
                  setLock(v);
                  changeLock(v).catch(() => {
                    setLock(!v);
                    notify(t('Couldn’t change the lock setting.'), 'error');
                  });
                }}
              />
              {!canLock ? <Body muted>{t('Set up Face ID or a fingerprint on the phone to use this.')}</Body> : null}
            </Card>
          </Section>
          <Section title={t('Health')}>
            <Card>
              <Button label={t('Apple Health / Health Connect')} kind="secondary" onPress={() => router.push('/health')} />
            </Card>
          </Section>
        </>
      )}
      <Section title={t('Server')}>
        <Card>
          <Body muted>{conn?.serverUrl}</Body>
          <Button label={t('Unpair this phone')} kind="danger" onPress={unpair} />
        </Card>
      </Section>
      <Body muted>{t('Food data © Open Food Facts contributors (ODbL). Scores are information, not medical advice.')}</Body>
      <Body muted>{t(FIGURE_CREDIT)}</Body>
    </Screen>
  );
}
