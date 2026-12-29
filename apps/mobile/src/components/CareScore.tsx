import { careScore, offImageUrl, type CareAlternatives, type CareSheet } from '@mizan/core';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';

import { Fold } from './CareSheet';
import { Tap } from './Tap';
import { Body, Button, Card, LabelText, Row, ScoreBadge, Section } from './ui';
import { msg, t } from '@/lib/i18n';
import { useTween } from '@/lib/motion';
import { space, usePalette } from '@/lib/theme';
import { useBetterCare } from '@/lib/useCare';

/** The score, what the lists say in one sentence, and where the points went. */
export function CareScoreCard({ sheet }: { sheet: CareSheet }) {
  const p = usePalette();
  const { score, label, reasons, note } = careScore(sheet);
  const shown = useTween(score ?? 0, { from: 0, ms: 400 });
  // Without a verdict, the headline already says why.
  const why = score === null && sheet.verdict === null ? null : note;
  return (
    <Card>
      <Row>
        <View accessible accessibilityLabel={score === null ? t('No score') : t('Score {score} out of 100, {label}', { score, label: '' })}>
          <ScoreBadge score={score === null ? null : Math.round(shown)} label={label} size={68} />
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          {label ? <LabelText label={label} /> : null}
          <Text accessibilityRole="header" style={{ color: p.text, fontSize: 18, lineHeight: 24, fontWeight: '500' }}>
            {sheet.headline}
          </Text>
        </View>
      </Row>
      {reasons.length > 0 ? (
        <View style={{ borderTopWidth: 1, borderTopColor: p.border, paddingTop: space.md, gap: space.sm }}>
          {reasons.map((r) => (
            <Row key={r.text} style={{ alignItems: 'baseline' }}>
              <Text style={{ width: 34, textAlign: 'right', color: r.level === 'limited' ? p.muted : p.text, fontSize: 15, fontWeight: '700', fontVariant: ['tabular-nums'] }}>
                {r.points > 0 ? `−${r.points}` : '·'}
              </Text>
              <Body muted={r.level === 'limited'} style={{ flex: 1, fontSize: 15, lineHeight: 21 }}>
                {r.text}
              </Body>
            </Row>
          ))}
        </View>
      ) : null}
      {why ? <Body muted>{why}</Body> : null}
      {score === null ? null : (
        <Fold title={t('How it is counted')}>
          <Body muted>{t('The worst ingredient sets the highest score: 10 if banned (0 for a recognised health hazard), 40 for a recognised endocrine disruptor, 65 if under evaluation.')}</Body>
          <Body muted>{t('Each other one takes off 5 or 10 points. A legal limit costs 1 point, 10 at most: it is a normal, legal use.')}</Body>
          <Body muted>{t('Labels give no doses. 100 means that nothing was found on the official lists, not that the product is proven safe.')}</Body>
        </Fold>
      )}
    </Card>
  );
}

type Option = CareAlternatives['alternatives'][number];

function OptionRow({ option, first }: { option: Option; first: boolean }) {
  const p = usePalette();
  const image = option.image;
  return (
    <Tap
      onPress={() => router.push({ pathname: '/care/[id]', params: { id: option.code } })}
      style={{ minHeight: 64, justifyContent: 'center', paddingVertical: space.sm, borderTopWidth: first ? 0 : 1, borderTopColor: p.border }}
    >
      <Row>
        <View style={{ width: 48, height: 48, borderRadius: 8, overflow: 'hidden', backgroundColor: p.bg }}>
          {image ? (
            <Image source={offImageUrl(option.code, image.key, image.rev, 200, 'beauty')} style={{ width: 48, height: 48 }} contentFit="contain" accessibilityLabel="" />
          ) : null}
        </View>
        <View style={{ flex: 1 }}>
          <Body numberOfLines={1} style={{ fontWeight: '600' }}>
            {option.name}
          </Body>
          <Body muted numberOfLines={1} style={{ fontSize: 14, lineHeight: 20 }}>
            {[option.brand, option.local ? null : t('not listed in France')].filter(Boolean).join(' · ')}
          </Body>
          <Body numberOfLines={1} style={{ fontSize: 14, lineHeight: 20 }}>
            {option.reason}
          </Body>
        </View>
        <ScoreBadge score={option.score} label={option.label} size={40} />
      </Row>
    </Tap>
  );
}

const NONE: Record<NonNullable<CareAlternatives['none']>, string> = {
  no_score: msg('A score is needed first to compare.'),
  no_kind: msg('Milon doesn’t know what kind of product this is, so it can’t compare it.'),
  already_good: msg('Already a top score: nothing clearly better to look for.'),
  nothing_better: msg('Nothing clearly better of the same kind with a full list.'),
};

const FIRST = 3;

/** Better products of the same kind, best known first. */
export function CareOptions({ code, ingredients }: { code: string | null; ingredients: string | null }) {
  const [all, setAll] = useState(false);
  const { data, isLoading, error, refetch } = useBetterCare(code, ingredients);
  const options = data?.alternatives ?? [];
  return (
    <Section title={t('Better options')}>
      <Card>
        {code === null ? <Body muted>{t('Add this product by its barcode to compare it with others.')}</Body> : null}
        {isLoading ? <Body muted>{t('Looking…')}</Body> : null}
        {error ? (
          <>
            <Body muted>{t('Better options need the server.')}</Body>
            <Button label={t('Retry')} kind="secondary" onPress={() => refetch()} />
          </>
        ) : null}
        {data?.none ? <Body muted>{t(NONE[data.none])}</Body> : null}
        {options.length > 0 ? (
          <View>
            {(all ? options : options.slice(0, FIRST)).map((o, i) => (
              <OptionRow key={o.code} option={o} first={i === 0} />
            ))}
          </View>
        ) : null}
        {options.length > FIRST && !all ? <Button label={t('Show all {n}', { n: options.length })} kind="secondary" onPress={() => setAll(true)} /> : null}
        {data && options.length > 0 ? <Body muted style={{ fontSize: 14, lineHeight: 20 }}>{t('Same kind, compared with {n} scored products. Check the pack: lists can be old.', { n: data.compared })}</Body> : null}
      </Card>
    </Section>
  );
}
