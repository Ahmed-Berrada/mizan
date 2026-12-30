import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';

import { Paired } from '@/components/Paired';
import { Body, Button, Card, Field, Screen } from '@/components/ui';
import { ApiError } from '@/lib/api';
import { useApi, useConnection } from '@/lib/connection';
import { describeError } from '@/lib/errors';
import { usePalette } from '@/lib/theme';
import { t } from '@/lib/i18n';

/** The server locks itself after every restart until the passphrase is sent again. */
export default function GuardedUnlock() {
  return (
    <Paired>
      <Unlock />
    </Paired>
  );
}

function Unlock() {
  const p = usePalette();
  const api = useApi();
  const { sync, checkServer } = useConnection();
  const queryClient = useQueryClient();
  const [passphrase, setPassphrase] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const unlock = async () => {
    setBusy(true);
    setError(null);
    try {
      await api.unlock(passphrase);
      await checkServer();
      await queryClient.invalidateQueries();
      void sync();
      if (router.canGoBack()) router.back();
      else router.replace('/');
    } catch (e) {
      if (e instanceof ApiError && e.status === 429) setError(t('Too many wrong attempts. Wait and retry.'));
      else if (e instanceof ApiError && e.status === 401) setError(t('Wrong passphrase.'));
      else setError(describeError(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen>
      <Body muted>{t('The server restarted and is locked. Your data stays encrypted until you unlock it.')}</Body>
      <Card>
        <Field label={t('Passphrase')} value={passphrase} onChangeText={setPassphrase} secureTextEntry autoFocus />
        <Button label={t('Unlock')} onPress={unlock} busy={busy} disabled={passphrase.length < 12} />
      </Card>
      {error ? <Body style={{ color: p.danger }}>{error}</Body> : null}
    </Screen>
  );
}
