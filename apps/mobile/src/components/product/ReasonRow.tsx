import { Text, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';

import type { Reason, Tone } from './reasons';
import { Tap } from '@/components/Tap';
import { Body, Row } from '@/components/ui';
import { num, t } from '@/lib/i18n';
import { openSource } from '@/lib/source';
import { space, usePalette, type Palette } from '@/lib/theme';

export const toneColor = (p: Palette, tone: Tone | 'none') => (tone === 'none' ? p.line : p.label[tone === 'good' ? 'excellent' : tone]);

export function Dot({ color, size = 10 }: { color: string; size?: number }) {
  return (
    <Svg width={size} height={size}>
      <Circle cx={size / 2} cy={size / 2} r={size / 2} fill={color} />
    </Svg>
  );
}

function Gauge({ value, limit, tone }: { value: number; limit: number; tone: Tone }) {
  const p = usePalette();
  const at = Math.min(value / (limit * 2), 1) * 100;
  return (
    <View accessibilityElementsHidden aria-hidden style={{ gap: space.xs }}>
      <View style={{ height: 12, justifyContent: 'center' }}>
        <View style={{ height: 1, backgroundColor: p.line }} />
        {/* The mark, halfway along. */}
        <View style={{ position: 'absolute', left: '50%', width: 1, height: 8, backgroundColor: p.line }} />
        <View style={{ position: 'absolute', left: `${at}%`, marginLeft: -6 }}>
          <Dot color={toneColor(p, tone)} size={12} />
        </View>
      </View>
      <Row style={{ justifyContent: 'space-between' }}>
        <Text style={{ color: p.muted, fontSize: 13 }}>0</Text>
        <Text style={{ color: p.muted, fontSize: 13 }}>{t('mark: {n} g', { n: num(limit) })}</Text>
        <Text style={{ color: p.muted, fontSize: 13 }}>{num(limit * 2)} g</Text>
      </Row>
    </View>
  );
}

/** A name, the word for it, its amount and a dot; the whole row opens the source when there is one. */
export function ReasonRow({ reason, gauge }: { reason: Reason; gauge?: boolean }) {
  const p = usePalette();
  const body = (
    <>
      <Row>
        <View style={{ flex: 1 }}>
          <Body style={{ fontWeight: '600' }}>{reason.title}</Body>
          <Body muted style={{ fontSize: 14, lineHeight: 20 }}>
            {reason.word}
          </Body>
          {reason.source ? <Text style={{ color: p.accentInk, fontSize: 14, textDecorationLine: 'underline' }}>{t('source')}</Text> : null}
        </View>
        <Body>{reason.amount}</Body>
        <Dot color={toneColor(p, reason.tone)} />
      </Row>
      {gauge && reason.gauge ? <Gauge value={reason.gauge.value} limit={reason.gauge.limit} tone={reason.tone} /> : null}
    </>
  );
  const style = { borderTopWidth: 1, borderTopColor: p.border, paddingVertical: space.sm, gap: space.sm, minHeight: 44 };
  const { source } = reason;
  return source ? (
    <Tap accessibilityRole="link" onPress={() => openSource(source)} style={style}>
      {body}
    </Tap>
  ) : (
    <View style={style}>{body}</View>
  );
}
