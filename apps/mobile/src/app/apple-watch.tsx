import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { Text, View } from 'react-native';

import { Body, Button, Card, Row, Screen, Section } from '@/components/ui';
import { confirm } from '@/lib/confirm';
import { useApi, useConnection } from '@/lib/connection';
import { describeError } from '@/lib/errors';
import { notify } from '@/lib/notify';
import { radius, space, usePalette } from '@/lib/theme';

const KEY = ['health-link'];

async function copy(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    notify('Copied');
  } catch {
    notify('Couldn’t copy. Press and hold the text instead.', 'error');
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
    if (link.data && !(await confirm('Make a new token?', 'The one in your Shortcut stops working: paste the new one there.', 'Make a new one'))) return;
    const made = await api.createHealthToken(Intl.DateTimeFormat().resolvedOptions().timeZone);
    setToken(made.token);
    await queryClient.invalidateQueries({ queryKey: KEY });
  };
  const revoke = async () => {
    if (!(await confirm('Stop the Shortcut?', 'Its token stops working. What it sent stays.', 'Stop it'))) return;
    await api.revokeHealthToken();
    setToken(null);
    await queryClient.invalidateQueries({ queryKey: KEY });
    notify('Stopped');
  };

  const last = link.data?.last;
  return (
    <Screen>
      <Section title="Sleep, steps and heart from the watch">
        <Card>
          <Body>An iPhone Shortcut sends them to your server each morning. Setting it up takes about 15 minutes, once.</Body>
          {link.isError ? <Body>{describeError(link.error)}</Body> : null}
          {last ? (
            <>
              <Body>
                Last received: {new Date(last.at).toLocaleString(undefined, { weekday: 'long', hour: '2-digit', minute: '2-digit' })}
              </Body>
              <Body muted>
                Nights: {last.nights} · Days: {last.days}
              </Body>
              {last.ignored.length > 0 ? <Body>Not understood: {last.ignored.join(' / ')}</Body> : null}
            </>
          ) : link.data ? (
            <Body muted>Nothing received yet.</Body>
          ) : null}
          {link.data ? <Button label="Stop the Shortcut" kind="danger" onPress={revoke} /> : null}
        </Card>
      </Section>

      <Section title="1. Sleep">
        <Card>
          <Body>Open the Shortcuts app, tap +, and add these actions in order.</Body>
          <Step n={1}>Find Health Samples. Type is Sleep. Start Date is in the last 7 days. Limit off.</Step>
          <Step n={2}>Repeat with Each, on Health Samples.</Step>
          <Step n={3}>Inside the loop: Text, with four values of Repeat Item separated by semicolons.</Step>
          <Copyable label="Pattern" text="Start Date;End Date;Value;Source" copyable={false} />
          <Step n={4}>In that Text, tap Start Date, then Date Format: ISO 8601, with Include ISO 8601 Time on. Same for End Date.</Step>
          <Step n={5}>After End Repeat: Set Variable, named sleep, to Repeat Results.</Step>
        </Card>
      </Section>

      <Section title="2. Steps and heart">
        <Card>
          <Step n={1}>Do the same five actions for Steps, with Group by Day and Source is your watch. Name the variable steps.</Step>
          <Step n={2}>Do them once more for Resting Heart Rate, without grouping. Name the variable heart.</Step>
          <Body muted>The source matters for steps: the iPhone and the watch both count the same walk.</Body>
        </Card>
      </Section>

      <Section title="3. Send">
        <Card>
          <Step n={1}>Get Contents of URL, with this address.</Step>
          <Copyable label="Address" text={`${conn?.serverUrl ?? ''}/api/health-import`} />
          <Step n={2}>Show More. Method: POST.</Step>
          <Step n={3}>Headers: add Authorization, and paste the token as its text.</Step>
          {token ? (
            <>
              <Copyable label="Token" text={`Bearer ${token}`} />
              <Body>Shown only now: paste it before you leave this screen.</Body>
            </>
          ) : (
            <>
              <Button label={link.data ? 'Make a new token' : 'Create the token'} kind={link.data ? 'secondary' : 'primary'} disabled={link.isPending || link.isError} onPress={create} />
              <Body muted>It lets the Shortcut add health data and nothing else: it can’t read anything.</Body>
            </>
          )}
          <Step n={4}>Request Body: JSON. Add three Text fields named sleep, steps and heart, each with its variable.</Step>
          <Step n={5}>Add Show Notification with Contents of URL, to see the answer.</Step>
          <Step n={6}>Run it once with Tailscale on, and allow Shortcuts to read Health. The top of this screen then shows what arrived.</Step>
        </Card>
      </Section>

      <Section title="4. Every morning">
        <Card>
          <Step n={1}>In Shortcuts, Automation, tap +, then App.</Step>
          <Step n={2}>Choose an app you open every morning, Is Opened, Run Immediately.</Step>
          <Step n={3}>Pick the Shortcut you just made.</Step>
          <Body muted>Health can’t be read while the iPhone is locked, so opening an app is safer than a fixed time. Sending several times a day is fine: nothing counts twice.</Body>
        </Card>
      </Section>

      <Body muted>These steps have not been tried on a real iPhone yet. The names of some buttons may differ. French dates and French sleep stages are understood too.</Body>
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

function Copyable({ label, text, copyable = true }: { label: string; text: string; copyable?: boolean }) {
  const p = usePalette();
  return (
    <View style={{ gap: space.sm }}>
      <View style={{ borderWidth: 1, borderColor: p.border, borderRadius: radius.sm, backgroundColor: p.card, padding: space.md }}>
        <Text selectable accessibilityLabel={label} style={{ color: p.text, fontSize: 14, lineHeight: 20, fontFamily: 'monospace' }}>
          {text}
        </Text>
      </View>
      {copyable ? <Button label={`Copy the ${label.toLowerCase()}`} onPress={() => copy(text)} /> : null}
    </View>
  );
}
