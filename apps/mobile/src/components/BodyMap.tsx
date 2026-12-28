import { Image } from 'expo-image';
import { View } from 'react-native';

import { MAP_BASE, MAP_LAYERS, MAP_RATIO } from '@/lib/figures.data';
import { useScheme } from '@/lib/theme';
import { t } from '@/lib/i18n';

type Muscle = keyof typeof MAP_LAYERS;
const known = (muscles: readonly string[]) => muscles.filter((m): m is Muscle => m in MAP_LAYERS);

/** Front and back of the body, with the muscles that work: main ones strong, helpers lighter. */
export function BodyMap({ primary, secondary }: { primary: readonly string[]; secondary: readonly string[] }) {
  const scheme = useScheme();
  const layers = [
    ...known(secondary).filter((m) => !primary.includes(m)).map((m) => MAP_LAYERS[m].medium[scheme]),
    ...known(primary).map((m) => MAP_LAYERS[m].strong[scheme]),
  ];
  const fill = { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 } as const;
  const list = (muscles: readonly string[]) => muscles.map((m) => t(m)).join(', ');
  const label = secondary.length
    ? t('Works mostly {primary}, helped by {secondary}', { primary: list(primary), secondary: list(secondary) })
    : t('Works mostly {primary}', { primary: list(primary) });
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={label} style={{ width: '100%', maxWidth: 300, alignSelf: 'center', aspectRatio: MAP_RATIO }}>
      <Image source={MAP_BASE[scheme]} style={fill} contentFit="contain" />
      {layers.map((source, i) => (
        <Image key={i} source={source} style={fill} contentFit="contain" />
      ))}
    </View>
  );
}
