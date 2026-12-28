import { additiveInfo, buildDays, currentTargets, fitScore, localDate, offImageUrl, type ScorePart } from '@mizan/core';
import { Image } from 'expo-image';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, View } from 'react-native';

import { Alternatives } from '@/components/Alternatives';
import { NutrientTable } from '@/components/NutrientTable';
import { Paired } from '@/components/Paired';
import { Body, Button, Card, ConfidencePill, Field, LabelText, Row, Screen, ScoreBadge, Section, Title } from '@/components/ui';
import { useConnection } from '@/lib/connection';
import { defaultGrams } from '@/lib/food';
import { LOG_TYPES, useEvents, useRecord } from '@/lib/useEvents';
import { useProduct } from '@/lib/useProduct';
import { space, usePalette } from '@/lib/theme';

const LABEL_FIELDS = [
  ['kcal', 'kcal'],
  ['protein', 'Protein g'],
  ['carbs', 'Carbs g'],
  ['sugars', 'Sugars g'],
  ['fat', 'Fat g'],
  ['satFat', 'Sat. fat g'],
  ['fiber', 'Fibre g'],
  ['salt', 'Salt g'],
] as const;
type LabelKey = (typeof LABEL_FIELDS)[number][0];

/**
 * Fix wrong data from the label (per 100 g). Saved as a correction event: the server applies it
 * over the source data for me, and it can be reported upstream later.
 */
function ReportProblem({ code, onSaved }: { code: string; onSaved: () => void }) {
  const save = useRecord();
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState('');
  const [values, setValues] = useState<Partial<Record<LabelKey, string>>>({});
  const [sent, setSent] = useState(false);
  if (sent) return <Body muted>Saved. Your values now replace the wrong ones.</Body>;
  if (!open) return <Button label="Fix data from the label" kind="secondary" onPress={() => setOpen(true)} />;

  const parsed = Object.fromEntries(
    Object.entries(values)
      .filter(([, v]) => v !== undefined && v.trim() !== '')
      .map(([k, v]) => [k, Number((v as string).replace(',', '.'))]),
  ) as Partial<Record<LabelKey, number>>;
  const valid = Object.entries(parsed).every(([k, v]) => Number.isFinite(v) && v >= 0 && v <= (k === 'kcal' ? 1000 : 100));

  return (
    <Card>
      <Body muted>Type only what’s wrong, per 100 g as printed on the pack.</Body>
      <Row style={{ flexWrap: 'wrap' }}>
        {LABEL_FIELDS.map(([key, label]) => (
          <View key={key} style={{ width: '46%' }}>
            <Field label={label} value={values[key] ?? ''} onChangeText={(v) => setValues({ ...values, [key]: v })} keyboardType="decimal-pad" />
          </View>
        ))}
      </Row>
      <Field label="Note" value={note} onChangeText={setNote} placeholder="Label says 12 g sugar, not 1.2 g" multiline />
      <Button
        label="Save"
        disabled={!valid || (note.trim().length === 0 && Object.keys(parsed).length === 0)}
        onPress={async () => {
          await save({
            type: 'correction',
            payload: { code, note: note.trim() || 'Values from the label', ...(Object.keys(parsed).length ? { values: parsed } : {}) },
          });
          setSent(true);
          onSaved();
        }}
      />
    </Card>
  );
}

/** Sources come from product data (untrusted): only open plain https links. */
function openSource(url: string): void {
  try {
    if (new URL(url).protocol === 'https:') void Linking.openURL(url);
  } catch {
    // Not a URL: ignore.
  }
}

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
        <Pressable key={d.reason} disabled={!d.source} onPress={() => d.source && openSource(d.source)}>
          <Body muted>
            −{d.points} · {d.reason}
            {d.source ? <Body style={{ color: p.accent }}> · source</Body> : null}
          </Body>
        </Pressable>
      ))}
    </View>
  );
}

export default function GuardedProductScreen() {
  return (
    <Paired>
      <ProductScreen />
    </Paired>
  );
}

function ProductScreen() {
  const { code } = useLocalSearchParams<{ code: string }>();
  const { data, error, isLoading, refetch } = useProduct(code);
  const p = usePalette();
  const { data: events = [] } = useEvents(LOG_TYPES);
  const { sync } = useConnection();
  const fit = useMemo(() => {
    const targets = currentTargets(events);
    const product = data?.data?.product;
    if (!targets || !product) return null;
    const today = buildDays(events).get(localDate(new Date()));
    const eaten = today?.totals ?? { kcal: 0, protein: 0, carbs: 0, fat: 0, fiber: 0 };
    const grams = defaultGrams(product.servingG);
    const result = fitScore(product, grams, eaten, targets);
    return result ? { ...result, grams } : null;
  }, [events, data]);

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

      {fit ? (
        <Card>
          <Body style={{ fontWeight: '600' }}>Fits today: {fit.score}/100 for {fit.grams} g</Body>
          {fit.reasons.map((r) => (
            <Body key={r} muted>
              {r}
            </Body>
          ))}
        </Card>
      ) : null}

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

      {product.corrected?.length ? <Body muted>You corrected: {product.corrected.join(', ')}.</Body> : null}
      <ReportProblem code={product.code} onSaved={() => void sync().then(() => refetch())} />

      <Body muted>
        Data: Open Food Facts contributors (ODbL). Information, not medical advice.
      </Body>
    </Screen>
  );
}
