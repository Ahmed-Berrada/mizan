import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';

import { ThemedSwitch } from '@/components/Toggle';
import { Body, Button, Card, Row, Screen } from '@/components/ui';
import { health } from '@/lib/health';
import { notify } from '@/lib/notify';
import { healthSettings, importFromHealth, setHealthSettings, type HealthSettings } from '@/lib/health/sync';
import { t, tn } from '@/lib/i18n';

/** Connect Apple Health (iOS) or Health Connect (Android). */
export default function HealthScreen() {
  const queryClient = useQueryClient();
  const [available, setAvailable] = useState<boolean | null>(null);
  const [settings, setSettings] = useState<HealthSettings | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void health.available().then(setAvailable, () => setAvailable(false));
    healthSettings().then(setSettings, () => setStatus(t('Could not read the health settings.')));
  }, []);

  const update = async (next: HealthSettings) => {
    setSettings(next);
    await setHealthSettings(next);
  };

  const change = (next: HealthSettings) =>
    update(next).catch(() => {
      setSettings(settings);
      notify(t('Couldn’t save the setting.'), 'error');
    });

  const connect = async () => {
    setBusy(true);
    try {
      const granted = await health.requestAccess();
      await update({ enabled: granted, write: settings?.enabled ? settings.write : true });
      setStatus(granted ? t('Connected.') : t('Access was not granted. You can allow it in the system settings.'));
      if (granted) await runImport();
    } catch {
      setStatus(t('Could not open the permission screen.'));
    } finally {
      setBusy(false);
    }
  };

  const runImport = async () => {
    setBusy(true);
    try {
      const r = await importFromHealth();
      await queryClient.invalidateQueries({ queryKey: ['events'] });
      setStatus(
        r
          ? t('Imported {weighIns} and {days} of activity and sleep.', { weighIns: tn(r.weights, '{n} weigh-in', '{n} weigh-ins'), days: tn(r.days, '{n} day', '{n} days') })
          : t('Nothing to import.'),
      );
    } catch {
      setStatus(t('Import failed. Check the permissions.'));
    } finally {
      setBusy(false);
    }
  };

  if (available === false || !health.source) {
    return (
      <Screen>
        <Body>{t('{name} isn’t available on this device.', { name: t(health.name) })}</Body>
        {health.source === 'health_connect' ? <Body muted>{t('Install or update Health Connect from the Play Store, then come back.')}</Body> : null}
      </Screen>
    );
  }

  return (
    <Screen>
      <Card>
        <Body>
          {t('Milon reads your weight, steps, active energy and sleep from {name}, and can write your weigh-ins and meals back. Data goes only to your own server.', { name: t(health.name) })}
        </Body>
        <Button label={settings?.enabled ? t('Re-check permissions') : t('Connect {name}', { name: t(health.name) })} onPress={connect} busy={busy} />
      </Card>
      {settings?.enabled ? (
        <Card>
          <Row style={{ justifyContent: 'space-between' }}>
            <Body style={{ flex: 1 }}>{t('Write weigh-ins and meals to {name}', { name: t(health.name) })}</Body>
            <ThemedSwitch accessibilityLabel={t('Write weigh-ins and meals to {name}', { name: t(health.name) })} value={settings.write} onValueChange={(write) => void change({ ...settings, write })} />
          </Row>
          <Row style={{ justifyContent: 'space-between' }}>
            <Body style={{ flex: 1 }}>{t('Import from {name}', { name: t(health.name) })}</Body>
            <ThemedSwitch accessibilityLabel={t('Import from {name}', { name: t(health.name) })} value={settings.enabled} onValueChange={(enabled) => void change({ ...settings, enabled })} />
          </Row>
          <Button label={t('Import now')} kind="secondary" onPress={runImport} busy={busy} />
        </Card>
      ) : null}
      {status ? <Body muted>{status}</Body> : null}
    </Screen>
  );
}
