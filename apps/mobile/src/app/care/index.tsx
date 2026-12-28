import type { WatchAlert } from '@mizan/core';
import { useQueries } from '@tanstack/react-query';
import { router } from 'expo-router';
import { View } from 'react-native';

import { CareRow, Fold, Source } from '@/components/CareSheet';
import { Paired } from '@/components/Paired';
import { Body, Button, Card, Screen, Section, Title } from '@/components/ui';
import { useApi } from '@/lib/connection';
import { space } from '@/lib/theme';
import { sheetQuery, useMyCare, useWatch } from '@/lib/useCare';

const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

export default function GuardedMyProducts() {
  return (
    <Paired>
      <MyProducts />
    </Paired>
  );
}

function Alert({ alert, onRead }: { alert: WatchAlert; onRead: () => Promise<void> }) {
  return (
    <Card>
      <View>
        <Body style={{ fontWeight: '600' }}>{alert.ingredient}</Body>
        <Body>{alert.message}</Body>
        <Body muted>{alert.reason}</Body>
        <Body muted>In: {alert.products.map((p) => p.name).join(', ')}</Body>
        <Source url={alert.url} on={day(alert.at)} />
      </View>
      <Button label="Mark as read" kind="secondary" onPress={onRead} />
    </Card>
  );
}

function MyProducts() {
  const api = useApi();
  const { products, isLoading } = useMyCare();
  const { report, unread, markRead } = useWatch();
  const shelf = products.filter((p) => p.onShelf);
  const finished = products.filter((p) => !p.onShelf);
  const sheets = useQueries({ queries: shelf.map((p) => ({ ...sheetQuery(api, p.ingredients ?? ''), enabled: p.ingredients !== null })) });
  const failed = report?.sources.filter((s) => s.problem) ?? [];

  return (
    <Screen>
      {unread.length > 0 ? (
        <Section title={unread.length === 1 ? 'One new alert' : `${unread.length} new alerts`}>
          {unread.map((a) => (
            <Alert key={a.id} alert={a} onRead={() => markRead(a.id)} />
          ))}
        </Section>
      ) : null}

      {!isLoading && shelf.length === 0 ? (
        <View style={{ gap: space.sm }}>
          <Title>No product yet</Title>
          <Body muted>Scan a cream, a shampoo or a toothpaste, then add it here. Milon tells you if the rules change for one of its ingredients.</Body>
        </View>
      ) : null}
      {shelf.length > 0 ? (
        <View>
          {shelf.map((p, i) => (
            <CareRow key={p.productId} id={p.productId} name={p.name} brand={p.brand} detail={p.ingredients === null ? 'list missing' : undefined} sheet={sheets[i]?.data} />
          ))}
        </View>
      ) : null}
      <Button label="Add by hand" kind="secondary" onPress={() => router.push('/care/edit')} />

      <View>
        {finished.length > 0 ? (
          <Fold title={`Finished (${finished.length})`}>
            <View>
              {finished.map((p) => (
                <CareRow key={p.productId} id={p.productId} name={p.name} brand={p.brand} />
              ))}
            </View>
          </Fold>
        ) : null}
        {report && report.readings.length > 0 ? (
          <Fold title={`For information (${report.readings.length})`}>
            <Body muted>Opinions and reviews of studies about your ingredients. They never change a status.</Body>
            {report.readings.map((r) => (
              <View key={r.url}>
                <Body>{r.title}</Body>
                <Source url={r.url} on={[r.date, r.detail].filter(Boolean).join(' · ') || null} label={r.kind === 'opinion' ? 'EU opinion' : 'Study'} />
              </View>
            ))}
          </Fold>
        ) : null}
        {report ? (
          <Fold title="Lists we check">
            <Body muted>{report.on ? 'Read again every week.' : 'The weekly refresh is off on your server.'}</Body>
            {report.sources.map((s) => (
              <View key={s.id}>
                <Body>{s.name}</Body>
                <Body muted>
                  {s.readAt ? `Read ${day(s.readAt)}` : 'Not read yet'}
                  {s.updated ? `, version of ${day(s.updated)}` : ''}
                </Body>
              </View>
            ))}
          </Fold>
        ) : null}
      </View>
      {failed.length > 0 ? (
        <Body muted>
          {failed.length === 1 ? 'One source could not be refreshed. The last good copy is used: ' : `${failed.length} sources could not be refreshed. The last good copies are used: `}
          {failed.map((s) => s.name).join(', ')}.
        </Body>
      ) : null}
    </Screen>
  );
}
