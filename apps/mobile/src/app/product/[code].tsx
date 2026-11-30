import { additiveInfo, offImageUrl, type ScorePart } from '@mizan/core';
import { Image } from 'expo-image';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { ActivityIndicator, Linking, Pressable, View } from 'react-native';

import { Alternatives } from '@/components/Alternatives';
import { NutrientTable } from '@/components/NutrientTable';
import { Body, Button, Card, ConfidencePill, LabelText, Row, Screen, ScoreBadge, Section, Title } from '@/components/ui';
import { useProduct } from '@/lib/useProduct';
import { space, usePalette } from '@/lib/theme';

const PART_TITLE: Record<ScorePart['key'], string> = {
  nutrition: 'Nutrition',
  additives: 'Additives',
  processing: 'Processing',
};

function Part({ part }: { part: ScorePart }) {
  const p = usePalette();
  return (
    <View style={{ gap: space.xs }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Body style={{ fontWeight: '600' }}>{PART_TITLE[part.key]}</Body>
        <Body muted>{part.points === null ? 'no data' : `${part.points} / ${part.max}`}</Body>
      </Row>
      {part.deductions.map((d) => (
        <Pressable key={d.reason} disabled={!d.source} onPress={() => d.source && Linking.openURL(d.source)}>
          <Body muted>
            −{d.points} · {d.reason}
            {d.source ? <Body style={{ color: p.accent }}> · source</Body> : null}
          </Body>
        </Pressable>
      ))}
    </View>
  );
}

export default function ProductScreen() {
  const { code } = useLocalSearchParams<{ code: string }>();
  const { data, error, isLoading, refetch } = useProduct(code);
  const p = usePalette();

  if (isLoading) {
    return (
      <Screen>
        <ActivityIndicator />
      </Screen>
    );
  }

  if (error?.locked) {
    return (
      <Screen>
        <Body>The server is locked after a restart.</Body>
        <Button label="Unlock" onPress={() => router.push('/unlock')} />
        <Button label="Retry" kind="secondary" onPress={() => refetch()} />
      </Screen>
    );
  }

  if (error) {
    return (
      <Screen>
        <Body>{error.offline ? "Can’t reach the server, and this product isn’t cached yet. Your scan is saved and will sync." : 'Something went wrong.'}</Body>
        <Button label="Retry" onPress={() => refetch()} />
      </Screen>
    );
  }

  if (!data?.data) {
    return (
      <Screen>
        <Title>Unknown product</Title>
        <Body muted>Barcode {code} isn’t in the database yet. Your scan is saved.</Body>
      </Screen>
    );
  }

  const { product, health } = data.data;
  const issues = health.quality.issues;

  return (
    <Screen>
      <Stack.Screen options={{ title: product.brand ?? '' }} />
      <Row style={{ alignItems: 'flex-start' }}>
        {product.image ? (
          <Image
            source={offImageUrl(product.code, product.image.key, product.image.rev, 200)}
            style={{ width: 88, height: 88, borderRadius: 12, backgroundColor: p.card }}
            contentFit="contain"
            accessibilityLabel={product.name}
          />
        ) : null}
        <View style={{ flex: 1, gap: space.xs }}>
          <Title>{product.name}</Title>
          <Body muted>{[product.brand, product.quantity].filter(Boolean).join(' · ')}</Body>
        </View>
      </Row>

      <Card>
        <Row>
          <ScoreBadge score={health.score} label={health.label} size={64} />
          <View style={{ gap: space.xs, flex: 1 }}>
            <LabelText label={health.label} />
            <ConfidencePill confidence={health.confidence} />
            {health.missing.length > 0 && health.score !== null ? (
              <Body muted>Partial: no {health.missing.join(', ')} data</Body>
            ) : null}
          </View>
        </Row>
        {data.fromCache ? <Body muted>Offline: showing the saved copy.</Body> : null}
      </Card>

      {health.quality.kcal !== null ? (
        <Button label="Log this" onPress={() => router.push({ pathname: '/log/[code]', params: { code: product.code } })} />
      ) : null}

      <Section title="Why this score">
        <Card>
          {health.parts.map((part) => (
            <Part key={part.key} part={part} />
          ))}
        </Card>
      </Section>

      {health.highlights.length > 0 ? (
        <Section title="Notable">
          <Card>
            {health.highlights.map((h) => (
              <Body key={h}>{h}</Body>
            ))}
          </Card>
        </Section>
      ) : null}

      {issues.length > 0 ? (
        <Section title="Data problems">
          <Card>
            {issues.map((i) => (
              <Body key={i.code} muted={i.severity === 'minor'}>
                {i.message}
              </Body>
            ))}
          </Card>
        </Section>
      ) : null}

      {health.score !== null ? <Alternatives code={product.code} stores={product.stores} /> : null}

      <Section title="Per 100 g">
        <Card>
          <NutrientTable per100g={product.per100g} kcal={health.quality.kcal} />
        </Card>
      </Section>

      {product.additives.length > 0 ? (
        <Section title="Additives">
          <Card>
            {product.additives.map((code) => {
              const info = additiveInfo(code);
              return (
                <Body key={code}>
                  {info?.name ?? code.toUpperCase()}
                  <Body muted> · {info ? (info.risk === 'unknown' ? 'not assessed' : `${info.risk} risk`) : 'unknown'}</Body>
                </Body>
              );
            })}
          </Card>
        </Section>
      ) : null}

      <Body muted>
        Data: Open Food Facts contributors (ODbL). Information, not medical advice.
      </Body>
    </Screen>
  );
}
