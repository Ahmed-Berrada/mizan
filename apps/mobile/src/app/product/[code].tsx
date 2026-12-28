import { additiveInfo, buildDays, currentTargets, fitScore, localDate, offImageUrl, type ScorePart } from '@mizan/core';
import { Image } from 'expo-image';
import { Redirect, router, Stack, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { Alternatives } from '@/components/Alternatives';
import { NumberField } from '@/components/NumberField';
import { NutrientTable } from '@/components/NutrientTable';
import { Tap } from '@/components/Tap';
import { Paired } from '@/components/Paired';
import { Body, Button, Card, ConfidencePill, Field, LabelText, Row, Screen, ScoreBadge, Section, Title } from '@/components/ui';
import { useConnection } from '@/lib/connection';
import { defaultGrams } from '@/lib/food';
import { t } from '@/lib/i18n';
import { LIMITS } from '@/lib/limits';
import { eventsOfType } from '@/lib/localdb';
import { checkNumber } from '@/lib/number';
import { useCareByCode } from '@/lib/useCare';
import { LOG_TYPES, useEvents, useRecord } from '@/lib/useEvents';
import { useProduct } from '@/lib/useProduct';
import { openSource } from '@/lib/source';
import { space, usePalette } from '@/lib/theme';
import { msg, t } from '@/lib/i18n';

const LABEL_FIELDS = [
  ['kcal', msg('kcal')],
  ['protein', msg('Protein g')],
  ['carbs', msg('Carbs g')],
  ['sugars', msg('Sugars g')],
  ['fat', msg('Fat g')],
  ['satFat', msg('Sat. fat g')],
  ['fiber', msg('Fibre g')],
  ['salt', msg('Salt g')],
] as const;
type LabelKey = (typeof LABEL_FIELDS)[number][0];

/**
 * Fix wrong data from the label (per 100 g). Saved as a correction event: the server applies it
 * over the source data for me, and it can be reported upstream later.
 */
function ReportProblem({ code, onSaved }: { code: string; onSaved: (eventId: string) => Promise<boolean> }) {
  const save = useRecord();
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState('');
  const [values, setValues] = useState<Partial<Record<LabelKey, string>>>({});
  const [sent, setSent] = useState<'applied' | 'waiting' | null>(null);
  if (sent) {
    return (
      <Body muted>
        {sent === 'applied' ? t('Saved. Your values now replace the wrong ones.') : t('Saved on this phone. It will apply once it has synced.')}
      </Body>
    );
  }
  if (!open) return <Button label={t('Fix data from the label')} kind="secondary" onPress={() => setOpen(true)} />;

  const rules = (key: LabelKey) => (key === 'kcal' ? LIMITS.labelKcal : LIMITS.labelGrams);
  const checks = LABEL_FIELDS.map(([key]) => [key, checkNumber(values[key] ?? '', rules(key))] as const);
  const parsed = Object.fromEntries(checks.flatMap(([key, c]) => (c.value === null ? [] : [[key, c.value]]))) as Partial<Record<LabelKey, number>>;
  const valid = checks.every(([, c]) => c.error === null);
  const empty = note.trim().length === 0 && Object.keys(parsed).length === 0;

  return (
    <Card>
      <Body muted>{t('Type only what’s wrong, per 100 g as printed on the pack.')}</Body>
      <Row style={{ flexWrap: 'wrap', alignItems: 'flex-start' }}>
        {LABEL_FIELDS.map(([key, label]) => (
          <View key={key} style={{ width: '46%' }}>
            <NumberField label={t(label)} rules={rules(key)} value={values[key] ?? ''} onChangeText={(v) => setValues({ ...values, [key]: v })} />
          </View>
        ))}
      </Row>
      <Field label={t('Note')} value={note} onChangeText={setNote} placeholder={t('Label says 12 g sugar, not 1.2 g')} multiline maxLength={500} />
      {empty ? <Body muted>{t('Type a value or a note to save.')}</Body> : null}
      <Button
        label={t('Save')}
        disabled={!valid || empty}
        onPress={async () => {
          const saved = await save({
            type: 'correction',
            payload: { code, note: note.trim() || 'Values from the label', ...(Object.keys(parsed).length ? { values: parsed } : {}) },
          });
          setSent((await onSaved(saved.id)) ? 'applied' : 'waiting');
        }}
      />
      <Button label={t('Cancel')} kind="secondary" onPress={() => setOpen(false)} />
    </Card>
  );
}

const PART_TITLE: Record<ScorePart['key'], string> = {
  nutrition: msg('Nutrition'),
  additives: msg('Additives'),
  processing: msg('Processing'),
};

const RISK_TEXT = { high: msg('high risk'), moderate: msg('moderate risk'), none: msg('none risk'), unknown: msg('not assessed') };

function Part({ part }: { part: ScorePart }) {
  const p = usePalette();
  return (
    <View style={{ gap: space.xs }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Body style={{ fontWeight: '600' }}>{t(PART_TITLE[part.key])}</Body>
        <Body muted>{part.points === null ? t('no data') : `${part.points} / ${part.max}`}</Body>
      </Row>
      {part.deductions.map((d) => (
        <Tap key={d.reason} disabled={!d.source} accessibilityRole={d.source ? 'link' : 'text'} onPress={() => d.source && openSource(d.source)}>
          <Body muted>
            −{d.points} · {d.reason}
            {d.source ? <Body style={{ color: p.accent }}> · {t('source')}</Body> : null}
          </Body>
        </Tap>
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
  // Not a food, or one without any energy: thousands of cosmetics are filed among the foods too.
  // Maybe a cosmetic then, known to the server or already mine.
  // With energy it may still be one: some cosmetics carry invented values, so a link offers it.
  const notFood = Boolean(error) || (data !== undefined && (data.data?.product.per100g.kcal ?? null) === null);
  const care = useCareByCode(code, notFood || data !== undefined);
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

  if (notFood && care.known) return <Redirect href={{ pathname: '/care/[id]', params: { id: code } }} />;

  if (isLoading || (notFood && care.isLoading)) {
    return (
      <Screen>
        <ActivityIndicator />
      </Screen>
    );
  }

  if (error?.locked) {
    return (
      <Screen>
        <Body>{t('The server is locked after a restart.')}</Body>
        <Button label={t('Unlock')} onPress={() => router.push('/unlock')} />
        <Button label={t('Retry')} kind="secondary" onPress={() => refetch()} />
      </Screen>
    );
  }

  if (error) {
    return (
      <Screen>
        <Body>{error.offline ? t('Can’t reach the server, and this product isn’t cached yet. Your scan is saved and will sync.') : t('Something went wrong.')}</Body>
        <Button label={t('Retry')} onPress={() => refetch()} />
        <Button label={t('Search')} kind="secondary" onPress={() => router.push('/search')} />
        <Button label={t('Quick add')} kind="secondary" onPress={() => router.push('/add')} />
      </Screen>
    );
  }

  if (!data?.data) {
    return (
      <Screen>
        <Title>{t('Unknown product')}</Title>
        <Body muted>{t('The code {code} was read correctly, but it is in neither the food nor the cosmetics database.', { code })}</Body>
        <Button label={t('Search')} onPress={() => router.push('/search')} />
        <Button label={t('Add a cosmetic')} kind="secondary" onPress={() => router.push({ pathname: '/care/edit', params: { code } })} />
        <Button label={t('Quick add food')} kind="secondary" onPress={() => router.push('/add')} />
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
          {care.known ? (
            <Tap accessibilityRole="link" onPress={() => router.push({ pathname: '/care/[id]', params: { id: code } })} style={{ minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' }}>
              <Body style={{ color: p.accent }}>{t('This is a cosmetic')}</Body>
            </Tap>
          ) : null}
        </View>
      </Row>

      <Card>
        <Row>
          <ScoreBadge score={health.score} label={health.label} size={64} />
          <View style={{ gap: space.xs, flex: 1 }}>
            <LabelText label={health.label} />
            <ConfidencePill confidence={health.confidence} />
            {health.missing.length > 0 && health.score !== null ? (
              <Body muted>{t('Partial: no {parts} data', { parts: health.missing.map((m) => t(m)).join(', ') })}</Body>
            ) : null}
            {health.stale ? <Body muted>{health.stale.reason}</Body> : null}
          </View>
        </Row>
        {data.fromCache ? <Body muted>{t('Offline: showing the saved copy.')}</Body> : null}
      </Card>

      {fit ? (
        <Card>
          <Body style={{ fontWeight: '600' }}>{t('Fits today: {score}/100 for {g} g', { score: fit.score, g: fit.grams })}</Body>
          {fit.reasons.map((r) => (
            <Body key={r} muted>
              {r}
            </Body>
          ))}
        </Card>
      ) : null}

      {health.quality.kcal !== null ? (
        <Button label={t('Log this')} onPress={() => router.push({ pathname: '/log/[code]', params: { code: product.code } })} />
      ) : null}

      <Section title={t('Why this score')}>
        <Card>
          {health.parts.map((part) => (
            <Part key={part.key} part={part} />
          ))}
        </Card>
      </Section>

      {health.highlights.length > 0 ? (
        <Section title={t('Notable')}>
          <Card>
            {health.highlights.map((h) => (
              <Body key={h}>{h}</Body>
            ))}
          </Card>
        </Section>
      ) : null}

      {issues.length > 0 ? (
        <Section title={t('Data problems')}>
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

      <Section title={t('Per 100 g')}>
        <Card>
          <NutrientTable per100g={product.per100g} kcal={health.quality.kcal} />
        </Card>
      </Section>

      {product.additives.length > 0 ? (
        <Section title={t('Additives')}>
          <Card>
            {product.additives.map((code) => {
              const info = additiveInfo(code);
              return (
                <Body key={code}>
                  {info?.name ?? code.toUpperCase()}
                  <Body muted> · {t(info ? RISK_TEXT[info.risk] : 'unknown')}</Body>
                </Body>
              );
            })}
          </Card>
        </Section>
      ) : null}

      {product.corrected?.length ? <Body muted>{t('You corrected: {names}.', { names: product.corrected.map((k) => t(k)).join(', ') })}</Body> : null}
      <ReportProblem
        code={product.code}
        onSaved={async (eventId) => {
          await sync().catch(() => null);
          // Only claim it applies if the server really has it (not offline, refused or still queued).
          const applied = (await eventsOfType(['correction'])).some((e) => e.id === eventId && e.synced);
          if (applied) await refetch();
          return applied;
        }}
      />

      <Body muted>
        {t('Data: Open Food Facts contributors (ODbL). Information, not medical advice.')}
      </Body>
    </Screen>
  );
}
