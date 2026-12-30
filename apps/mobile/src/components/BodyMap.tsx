import { Image } from 'expo-image';
import { View } from 'react-native';

import { BODY, BODY_MUSCLES, BODY_RATIO } from '@/lib/figures.data';
import { t } from '@/lib/i18n';

const FILL = { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 } as const;
const isDrawn = (muscle: string): muscle is keyof typeof BODY_MUSCLES => muscle in BODY_MUSCLES;

/** Milon from the front and from the back, with the muscles that work: main ones strong, helpers lighter. */
export function BodyMap({ primary, secondary, label }: { primary: readonly string[]; secondary: readonly string[]; label?: string }) {
  const layers = [...new Set([...primary, ...secondary])].filter(isDrawn);
  const list = (muscles: readonly string[]) => muscles.map((m) => t(m)).join(', ');
  const spoken = secondary.length
    ? t('Works mostly {primary}, helped by {secondary}', { primary: list(primary), secondary: list(secondary) })
    : t('Works mostly {primary}', { primary: list(primary) });
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={label ?? spoken} style={{ width: '100%', maxWidth: 300, alignSelf: 'center', aspectRatio: BODY_RATIO }}>
      <Image source={BODY} style={FILL} contentFit="contain" />
      {layers.map((muscle) => (
        <Image key={muscle} source={BODY_MUSCLES[muscle]} style={[FILL, { opacity: primary.includes(muscle) ? 1 : 0.5 }]} contentFit="contain" />
      ))}
    </View>
  );
}
