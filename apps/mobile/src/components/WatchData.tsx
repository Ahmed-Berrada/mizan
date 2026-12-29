import { useEffect, useState } from 'react';
import { Linking } from 'react-native';

import { Body, Button, Card } from './ui';
import { useConnection } from '@/lib/connection';
import { t } from '@/lib/i18n';

/** Runs the Shortcut that sends the watch's heart rate and energy, then reads them back. */
export function WatchData() {
  const { sync } = useConnection();
  const [asked, setAsked] = useState(false);
  // The sets must be on the server for the watch's data to find them.
  useEffect(() => {
    void sync();
  }, [sync]);
  return (
    <Card>
      <Body muted>{asked ? t('Once the Shortcut has answered, come back here.') : t('No heart rate for this session yet. End the workout on the watch first.')}</Body>
      {asked ? <Button label={t('Show the watch’s data')} onPress={sync} /> : null}
      <Button
        label={t('Fetch the watch’s data')}
        kind="secondary"
        onPress={() => {
          // Straight from the tap: iOS refuses to open another app after a wait.
          setAsked(true);
          return Linking.openURL(`shortcuts://run-shortcut?name=${encodeURIComponent(t('Milon workout'))}`);
        }}
      />
      {asked ? <Body muted>{t('Nothing opened? Check the name of the Shortcut in Settings, Apple Watch.')}</Body> : null}
    </Card>
  );
}
