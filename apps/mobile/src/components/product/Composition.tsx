import { additiveInfo, type AdditiveRisk, type HealthScore, type Product } from '@mizan/core';
import { View } from 'react-native';

import { PART_TITLE, scoreReasons, type Tone } from './reasons';
import { Dot, ReasonRow, toneColor } from './ReasonRow';
import { Tap } from '@/components/Tap';
import { Body, Row, Section } from '@/components/ui';
import { language, msg, t } from '@/lib/i18n';
import { openSource } from '@/lib/source';
import { space, usePalette } from '@/lib/theme';

const RISK_TEXT: Record<AdditiveRisk, string> = { high: msg('high risk'), moderate: msg('moderate risk'), none: msg('none risk'), unknown: msg('not assessed') };
const RISK_TONE: Record<AdditiveRisk, Tone | 'none'> = { high: 'bad', moderate: 'poor', none: 'good', unknown: 'none' };

const NOVA_WORDS: Record<number, string> = {
  1: msg('Raw or barely processed'),
  2: msg('Kitchen ingredient'),
  3: msg('Processed food'),
  4: msg('Ultra-processed food'),
};

function Why({ product, health }: { product: Product; health: HealthScore }) {
  const { lowers, raises, notes } = scoreReasons(product, health);
  return (
    <Section title={t('Why this score')}>
      <View>
        {health.parts.map((part) => (
          <Row key={part.key} style={{ justifyContent: 'space-between' }}>
            <Body muted>{t(PART_TITLE[part.key])}</Body>
            <Body muted>{part.points === null ? t('no data') : `${part.points} / ${part.max}`}</Body>
          </Row>
        ))}
      </View>
      {lowers.length > 0 ? (
        <View>
          <Body muted>{t('What lowers the score, per 100 g')}</Body>
          {lowers.map((r) => (
            <ReasonRow key={r.key} reason={r} gauge />
          ))}
        </View>
      ) : null}
      {raises.length > 0 ? (
        <View>
          <Body muted>{t('What raises it')}</Body>
          {raises.map((r) => (
            <ReasonRow key={r.key} reason={r} gauge />
          ))}
        </View>
      ) : null}
      {notes.length > 0 ? (
        <View>
          <Body muted>{t('Good to know')}</Body>
          {notes.map((r) => (
            <ReasonRow key={r.key} reason={r} gauge />
          ))}
        </View>
      ) : null}
    </Section>
  );
}

function Additive({ code }: { code: string }) {
  const p = usePalette();
  const info = additiveInfo(code);
  const name = (language() === 'fr' ? (info?.nameFr ?? info?.name) : info?.name) ?? code.toUpperCase();
  const risk = info?.risk ?? 'unknown';
  const url = info?.efsaUrl;
  const row = (
    <Row>
      <View style={{ flex: 1 }}>
        <Body style={{ fontWeight: '600', ...(url ? { textDecorationLine: 'underline' } : {}) }}>{name}</Body>
        <Body muted style={{ fontSize: 14, lineHeight: 20 }}>
          {t(RISK_TEXT[risk])}
        </Body>
      </View>
      <Dot color={toneColor(p, RISK_TONE[risk])} />
    </Row>
  );
  const style = { minHeight: 48, justifyContent: 'center' as const, borderTopWidth: 1, borderTopColor: p.border, paddingVertical: space.sm };
  return url ? (
    <Tap accessibilityRole="link" onPress={() => openSource(url)} style={style}>
      {row}
    </Tap>
  ) : (
    <View style={style}>{row}</View>
  );
}

function Additives({ product }: { product: Product }) {
  // As in the score: an empty list only means "none" when the ingredients were read.
  const codes = [...new Set(product.additives)];
  return (
    <Section title={t('Additives')}>
      {codes.length > 0 ? (
        <View>
          {codes.map((code) => (
            <Additive key={code} code={code} />
          ))}
        </View>
      ) : (
        <Body muted>{product.nova !== null ? t('No additive') : t('no data')}</Body>
      )}
    </Section>
  );
}

/** Why the score, then what the food is made of. */
export function Composition({ product, health }: { product: Product; health: HealthScore }) {
  return (
    <>
      <Why product={product} health={health} />
      <Additives product={product} />
      <Section title={t('Ingredients')}>
        <Body muted={!product.ingredients}>{product.ingredients || t('Ingredient list unknown')}</Body>
      </Section>
      <Section title={t('Processing')}>
        <Body muted={!product.nova}>{product.nova && NOVA_WORDS[product.nova] ? t('{name} (NOVA group {nova})', { name: t(NOVA_WORDS[product.nova] ?? ''), nova: product.nova }) : t('no data')}</Body>
      </Section>
    </>
  );
}
