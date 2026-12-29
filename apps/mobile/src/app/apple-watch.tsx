import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { Text, View } from 'react-native';

import { Toggle } from '@/components/Toggle';
import { Body, Button, Card, Row, Screen, Section } from '@/components/ui';
import { confirm } from '@/lib/confirm';
import { useApi, useConnection } from '@/lib/connection';
import { describeError } from '@/lib/errors';
import { loadPrefs, savePrefs } from '@/lib/live';
import { notify } from '@/lib/notify';
import { radius, space, usePalette } from '@/lib/theme';
import { locale, t, tn } from '@/lib/i18n';

const KEY = ['health-link'];

async function copy(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    notify(t('Copied'));
  } catch {
    notify(t('Couldn’t copy. Press and hold the text instead.'), 'error');
  }
}

/** The steps to build the Shortcut, with the token it needs. Same text as docs/INSTALL.md. */
export default function AppleWatch() {
  const api = useApi();
  const { conn } = useConnection();
  const queryClient = useQueryClient();
  const link = useQuery({ queryKey: KEY, queryFn: async () => (await api.healthLink()).link, staleTime: 0, gcTime: 0 });
  /** Only in memory: leaving this screen forgets it. */
  const [token, setToken] = useState<string | null>(null);

  const create = async () => {
    if (link.data && !(await confirm(t('Make a new token?'), t('The one in your Shortcut stops working: paste the new one there.'), t('Make a new one')))) return;
    const made = await api.createHealthToken(Intl.DateTimeFormat().resolvedOptions().timeZone);
    setToken(made.token);
    await queryClient.invalidateQueries({ queryKey: KEY });
  };
  const revoke = async () => {
    if (!(await confirm(t('Stop the Shortcut?'), t('Its token stops working. What it sent stays.'), t('Stop it')))) return;
    await api.revokeHealthToken();
    setToken(null);
    await queryClient.invalidateQueries({ queryKey: KEY });
    notify(t('Stopped'));
  };

  const [prefs, setPrefs] = useState(loadPrefs);
  const changeWatch = (watch: boolean) => {
    const next = { ...prefs, watch };
    savePrefs(next);
    setPrefs(next);
  };

  const last = link.data?.last;
  return (
    <Screen>
      <Section title={t('Sleep, steps and heart from the watch')}>
        <Card>
          <Body>{t('An iPhone Shortcut sends them to your server each morning. Setting it up takes about 15 minutes, once.')}</Body>
          {link.isError ? <Body>{describeError(link.error)}</Body> : null}
          {last ? (
            <>
              <Body>
                {t('Last received: {date}', { date: new Date(last.at).toLocaleString(locale(), { weekday: 'long', hour: '2-digit', minute: '2-digit' }) })}
              </Body>
              <Body muted>
                {t('Nights: {nights} · Days: {days}', { nights: last.nights, days: last.days })}
              </Body>
              {last.workouts ? <Body muted>{tn(last.workouts, '{n} workout measured', '{n} workouts measured')}</Body> : null}
              {last.ignored.length > 0 ? <Body>{t('Not understood: {items}', { items: last.ignored.join(' / ') })}</Body> : null}
            </>
          ) : link.data ? (
            <Body muted>{t('Nothing received yet.')}</Body>
          ) : null}
          {link.data ? <Button label={t('Stop the Shortcut')} kind="danger" onPress={revoke} /> : null}
        </Card>
      </Section>

      <Section title={t('1. Sleep')}>
        <Card>
          <Body>{t('Open the Shortcuts app, tap +, and add these actions in order.')}</Body>
          <Step n={1}>{t('Find Health Samples. Type is Sleep. Start Date is in the last 7 days. Limit off.')}</Step>
          <Step n={2}>{t('Repeat with Each, on Health Samples.')}</Step>
          <Step n={3}>{t('Inside the loop: Text, with four values of Repeat Item separated by semicolons.')}</Step>
          <Copyable label={t('Pattern')} text={t('Start Date;End Date;Value;Source')} copyable={false} />
          <Step n={4}>{t('In that Text, tap Start Date, then Date Format: ISO 8601, with Include ISO 8601 Time on. Same for End Date.')}</Step>
          <Step n={5}>{t('After End Repeat: Set Variable, named sleep, to Repeat Results.')}</Step>
        </Card>
      </Section>

      <Section title={t('2. Steps and heart')}>
        <Card>
          <Step n={1}>{t('Do the same five actions for Steps, with Group by Day and Source is your watch. Name the variable steps.')}</Step>
          <Step n={2}>{t('Do them once more for Resting Heart Rate, without grouping. Name the variable heart.')}</Step>
          <Body muted>{t('The source matters for steps: the iPhone and the watch both count the same walk.')}</Body>
        </Card>
      </Section>

      <Section title={t('3. Send')}>
        <Card>
          <Step n={1}>{t('Get Contents of URL, with this address.')}</Step>
          <Copyable label={t('Address')} copy={t('Copy the address')} text={`${conn?.serverUrl ?? ''}/api/health-import`} />
          <Step n={2}>{t('Show More. Method: POST.')}</Step>
          <Step n={3}>{t('Headers: add Authorization, and paste the token as its text.')}</Step>
          {token ? (
            <>
              <Copyable label={t('Token')} copy={t('Copy the token')} text={`Bearer ${token}`} />
              <Body>{t('Shown only now: paste it before you leave this screen.')}</Body>
            </>
          ) : (
            <>
              <Button label={link.data ? t('Make a new token') : t('Create the token')} kind={link.data ? 'secondary' : 'primary'} disabled={link.isPending || link.isError} onPress={create} />
              <Body muted>{t('It lets the Shortcut add health data and nothing else: it can’t read anything.')}</Body>
            </>
          )}
          <Step n={4}>{t('Request Body: JSON. Add three Text fields named sleep, steps and heart, each with its variable.')}</Step>
          <Step n={5}>{t('Add Show Notification with Contents of URL, to see the answer.')}</Step>
          <Step n={6}>{t('Run it once with Tailscale on, and allow Shortcuts to read Health. The top of this screen then shows what arrived.')}</Step>
        </Card>
      </Section>

      <Section title={t('4. Every morning')}>
        <Card>
          <Step n={1}>{t('In Shortcuts, Automation, tap +, then App.')}</Step>
          <Step n={2}>{t('Choose an app you open every morning, Is Opened, Run Immediately.')}</Step>
          <Step n={3}>{t('Pick the Shortcut you just made.')}</Step>
          <Body muted>{t('Health can’t be read while the iPhone is locked, so opening an app is safer than a fixed time. Sending several times a day is fine: nothing counts twice.')}</Body>
        </Card>
      </Section>

      <Section title={t('5. Your workouts')}>
        <Card>
          <Body>{t('A web app can’t start a workout on the watch. Start Strength Training there: at the end, its heart rate and energy join your sets here.')}</Body>
          <Step n={1}>{t('New Shortcut, named exactly like this:')}</Step>
          <Copyable label={t('Name')} copy={t('Copy the name')} text={t('Milon workout')} />
          <Step n={2}>{t('The five actions of part 1 for Heart Rate, Start Date in the last 3 hours, Group by Minute. Name the variable pulse.')}</Step>
          <Step n={3}>{t('The same for Active Energy, Group by Minute and Source is your watch. Name the variable energy.')}</Step>
          <Step n={4}>{t('Send them as in part 3, with the same token and two Text fields: pulse and energy.')}</Step>
          <Step n={5}>{t('Automation, +, Apple Watch Workout, Ends, Run Immediately: pick this Shortcut. It then goes by itself.')}</Step>
          <Toggle label={t('I use the watch during my sessions')} value={prefs.watch} onChange={changeWatch} />
          <Body muted>{t('Your sessions then remind you to start the watch, and have a button to fetch its data.')}</Body>
        </Card>
      </Section>

      <Body muted>{t('These steps have not been tried on a real iPhone yet. The names of some buttons may differ. French dates and French sleep stages are understood too.')}</Body>
    </Screen>
  );
}

function Step({ n, children }: { n: number; children: ReactNode }) {
  return (
    <Row style={{ alignItems: 'flex-start', gap: space.sm }}>
      <Body muted style={{ width: 20 }}>{n}.</Body>
      <Body style={{ flex: 1 }}>{children}</Body>
    </Row>
  );
}

function Copyable({ label, text, copy: copyLabel = '', copyable = true }: { label: string; text: string; copy?: string; copyable?: boolean }) {
  const p = usePalette();
  return (
    <View style={{ gap: space.sm }}>
      <View style={{ borderWidth: 1, borderColor: p.border, borderRadius: radius.sm, backgroundColor: p.card, padding: space.md }}>
        <Text selectable accessibilityLabel={label} style={{ color: p.text, fontSize: 14, lineHeight: 20, fontFamily: 'monospace' }}>
          {text}
        </Text>
      </View>
      {copyable ? <Button label={copyLabel} onPress={() => copy(text)} /> : null}
    </View>
  );
}
