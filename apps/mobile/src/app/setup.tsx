import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';

import { Body, Button, Card, Field, Screen, Title } from '@/components/ui';
import { ApiError, createApi, normalizeServerUrl, type Status } from '@/lib/api';
import { useConnection } from '@/lib/connection';
import { serverTrouble } from '@/lib/errors';
import { usePalette } from '@/lib/theme';
import { locale, t } from '@/lib/i18n';

const MIN_PASSPHRASE = 12;
/** The web app is served by the server itself: its address is already known. */
const OWN_SERVER = Platform.OS === 'web' ? window.location.origin : '';

function explain(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.offline) return t("Can’t reach the server. Is Tailscale on, and is the address right?");
    if (error.status === 401) return t('Wrong passphrase.');
    if (error.status === 403) return t("This Tailscale account isn’t allowed on the server.");
    if (error.status === 429) return t('Too many attempts. Wait a little and try again.');
    return serverTrouble(error) ?? t('Server error ({code}).', { code: error.code });
  }
  if (error instanceof Error && error.message.includes('https')) return t('Use the https:// address of your server.');
  return t('Something went wrong.');
}

/** Connect the phone to the home server: create the vault if needed, then pair this device. */
export default function Setup() {
  const p = usePalette();
  const { connect } = useConnection();
  const [url, setUrl] = useState(OWN_SERVER);
  const [status, setStatus] = useState<Status | null>(null);
  const [passphrase, setPassphrase] = useState('');
  const [confirm, setConfirm] = useState('');
  const [name, setName] = useState(Platform.OS === 'android' ? 'Android' : 'iPhone');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async (task: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await task();
    } catch (e) {
      setError(explain(e));
    } finally {
      setBusy(false);
    }
  };

  const check = () => run(async () => setStatus(await createApi({ serverUrl: url }).status()));

  // A late answer about this server must not apply to another address typed meanwhile.
  const edited = useRef(false);
  useEffect(() => {
    if (!OWN_SERVER) return;
    createApi({ serverUrl: OWN_SERVER }).status().then(
      (s) => edited.current || setStatus(s),
      (e: unknown) => edited.current || setError(explain(e)),
    );
  }, []);

  const pair = () =>
    run(async () => {
      if (!status) return;
      const api = createApi({ serverUrl: url });
      if (!status.initialized) {
        if (passphrase.length < MIN_PASSPHRASE) throw new Error('short');
        await api.init(passphrase);
        // The vault exists now: a retry after a failed pairing must not create it again.
        setStatus({ ...status, initialized: true });
      }
      const { token } = await api.pair(passphrase, name.trim() || 'phone');
      await connect({ serverUrl: normalizeServerUrl(url), token });
      router.replace('/');
    });

  const creating = status !== null && !status.initialized;
  const canPair =
    status !== null &&
    passphrase.length >= MIN_PASSPHRASE &&
    (!creating || passphrase === confirm) &&
    name.trim().length > 0;

  return (
    <Screen>
      <Title>Milon</Title>
      <Body muted>{t('Connect to your home server. It’s only reachable over Tailscale, so keep Tailscale on.')}</Body>

      <Card>
        <Field
          label={t('Server address')}
          value={url}
          onChangeText={(v) => {
            edited.current = true;
            setError(null);
            setUrl(v);
            setStatus(null);
          }}
          placeholder="machine.tailnet.ts.net:10000"
          keyboardType="url"
        />
        <Button label={t('Check')} kind="secondary" onPress={check} busy={busy && !status} disabled={!url.trim()} />
        {status ? (
          <Body muted>
            {t('{n} products · {state}', { n: status.foods.productCount.toLocaleString(locale()), state: status.initialized ? t('vault ready') : t('new server: choose a passphrase') })}
          </Body>
        ) : null}
      </Card>

      {status?.damaged ? <Body>{t('Some server files are missing: restore a backup on the server before pairing (docs/SECURITY.md).')}</Body> : null}

      {status && !status.damaged ? (
        <Card>
          <Field label={creating ? t('New passphrase (12+ characters)') : t('Passphrase')} value={passphrase} onChangeText={setPassphrase} secureTextEntry />
          {creating ? <Field label={t('Repeat passphrase')} value={confirm} onChangeText={setConfirm} secureTextEntry /> : null}
          {creating ? (
            <Body muted>{t('Keep it in your password manager. If it’s lost, your data can’t be recovered.')}</Body>
          ) : null}
          {passphrase.length > 0 && passphrase.length < MIN_PASSPHRASE ? <Body muted>{t('At least {n} characters.', { n: MIN_PASSPHRASE })}</Body> : null}
          {creating && confirm.length > 0 && confirm !== passphrase ? <Body muted>{t('The two passphrases don’t match.')}</Body> : null}
          <Field label={t('This device')} value={name} onChangeText={setName} />
          <Button label={creating ? t('Create vault and pair') : t('Pair this phone')} onPress={pair} busy={busy} disabled={!canPair} />
        </Card>
      ) : null}

      {error ? <Body style={{ color: p.danger }}>{error}</Body> : null}
    </Screen>
  );
}
