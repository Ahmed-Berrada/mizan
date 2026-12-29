import { useState } from 'react';
import { Linking } from 'react-native';

import { Body, Button, Card } from './ui';
import { useConnection } from '@/lib/connection';
import { t } from '@/lib/i18n';

/** Runs the Shortcut that sends the watch's heart rate and energy, then reads them back. */
export function WatchData() {
  const { sync } = useConnection();
  const [asked, setAsked] = useState(false);
  return (
    <Card>
      <Body muted>{asked ? t('Once the Shortcut has answered, come back here.') : t('No heart rate for this session yet. End the workout on the watch first.')}</Body>
      <Button
        label={asked ? t('Show the watch’s data') : t('Fetch the watch’s data')}
        kind="secondary"
        onPress={async () => {
          // The sets must be on the server for the watch's data to find them.
          await sync();
          if (asked) return;
          setAsked(true);
          await Linking.openURL(`shortcuts://run-shortcut?name=${encodeURIComponent(t('Milon workout'))}`);
        }}
      />
      {asked ? <Body muted>{t('Nothing opened? Check the name of the Shortcut in Settings, Apple Watch.')}</Body> : null}
    </Card>
  );
}
