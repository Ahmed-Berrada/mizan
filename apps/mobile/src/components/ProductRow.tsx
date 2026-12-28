import type { Confidence, Product, ScoreLabel } from '@mizan/core';
import { router } from 'expo-router';
import { Pressable, View } from 'react-native';

import { Body, Row, ScoreBadge } from './ui';
import { space, usePalette } from '@/lib/theme';

interface Props {
  product: Pick<Product, 'code' | 'name' | 'brand'>;
  health: { score: number | null; label: ScoreLabel | null; confidence?: Confidence } | null;
  detail?: string;
  /** Called before opening the product (e.g. to record a swap). */
  onOpen?: () => void;
  /** Replaces opening the product page. */
  onPress?: () => void;
}

export function ProductRow({ product, health, detail, onOpen, onPress }: Props) {
  const p = usePalette();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => {
        if (onPress) return onPress();
        onOpen?.();
        router.push({ pathname: '/product/[code]', params: { code: product.code } });
      }}
      style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1, paddingVertical: space.sm, borderBottomWidth: 0.5, borderBottomColor: p.border })}
    >
      <Row>
        <ScoreBadge score={health?.score ?? null} label={health?.label ?? null} size={40} />
        <View style={{ flex: 1 }}>
          <Body numberOfLines={1}>{product.name}</Body>
          <Body muted>{[product.brand, detail].filter(Boolean).join(' · ')}</Body>
        </View>
      </Row>
    </Pressable>
  );
}
