import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Switch } from 'react-native';

import { Body, Button, Card, Row, Screen } from '@/components/ui';
import { health } from '@/lib/health';
import { notify } from '@/lib/notify';
import { healthSettings, importFromHealth, setHealthSettings, type HealthSettings } from '@/lib/health/sync';

/** Connect Apple Health (iOS) or Health Connect (Android). */
export default function HealthScreen() {
  const queryClient = useQueryClient();
  const [available, setAvailable] = useState<boolean | null>(null);
  const [settings, setSettings] = useState<HealthSettings | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void health.available().then(setAvailable, () => setAvailable(false));
    healthSettings().then(setSettings, () => setStatus('Could not read the health settings.'));
  }, []);

  const update = async (next: HealthSettings) => {
    setSettings(next);
    await setHealthSettings(next);
  };

  const change = (next: HealthSettings) =>
    update(next).catch(() => {
      setSettings(settings);
      notify('Couldn’t save the setting.', 'error');
    });

  const connect = async () => {
    setBusy(true);
    try {
      const granted = await health.requestAccess();
      await update({ enabled: granted, write: settings?.enabled ? settings.write : true });
      setStatus(granted ? 'Connected.' : 'Access was not granted. You can allow it in the system settings.');
      if (granted) await runImport();
    } catch {
      setStatus('Could not open the permission screen.');
    } finally {
      setBusy(false);
    }
  };

  const runImport = async () => {
    setBusy(true);
    try {
      const r = await importFromHealth();
      await queryClient.invalidateQueries({ queryKey: ['events'] });
      setStatus(r ? `Imported ${r.weights} weigh-ins and ${r.days} days of activity and sleep.` : 'Nothing to import.');
    } catch {
      setStatus('Import failed. Check the permissions.');
    } finally {
      setBusy(false);
    }
  };

  if (available === false || !health.source) {
    return (
      <Screen>
        <Body>{health.name} isn’t available on this device.</Body>
        {health.source === 'health_connect' ? <Body muted>Install or update Health Connect from the Play Store, then come back.</Body> : null}
      </Screen>
    );
  }

  return (
    <Screen>
      <Card>
        <Body>
          Milon reads your weight, steps, active energy and sleep from {health.name}, and can write your weigh-ins and meals
          back. Data goes only to your own server.
        </Body>
        <Button label={settings?.enabled ? 'Re-check permissions' : `Connect ${health.name}`} onPress={connect} busy={busy} />
      </Card>
      {settings?.enabled ? (
        <Card>
          <Row style={{ justifyContent: 'space-between' }}>
            <Body style={{ flex: 1 }}>Write weigh-ins and meals to {health.name}</Body>
            <Switch accessibilityLabel={`Write weigh-ins and meals to ${health.name}`} value={settings.write} onValueChange={(write) => void change({ ...settings, write })} />
          </Row>
          <Row style={{ justifyContent: 'space-between' }}>
            <Body style={{ flex: 1 }}>Import from {health.name}</Body>
            <Switch accessibilityLabel={`Import from ${health.name}`} value={settings.enabled} onValueChange={(enabled) => void change({ ...settings, enabled })} />
          </Row>
          <Button label="Import now" kind="secondary" onPress={runImport} busy={busy} />
        </Card>
      ) : null}
      {status ? <Body muted>{status}</Body> : null}
    </Screen>
  );
}
