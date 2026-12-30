import { buildFor, buildWords, type WorkLevel } from '@mizan/core';
import { Image } from 'expo-image';
import { useRef, useState } from 'react';
import { View, type GestureResponderEvent } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { MILON, MILON_RATIO, TURN } from '@/lib/milon.data';
import { muscleAt, musclesAt, ringPath, wrapAngle } from '@/lib/milon';
import { useReducedMotion } from '@/lib/motion';
import { Tap } from './Tap';
import { usePalette } from '@/lib/theme';
import { t } from '@/lib/i18n';

interface Props {
  heightCm: number | null;
  weightKg: number | null;
  waistCm: number | null;
  /** In points; the height follows. */
  width: number;
  /** Muscles to light up, by how much they worked. */
  highlight?: Readonly<Record<string, WorkLevel>>;
  /** Called with a muscle's library name when it is touched. */
  onMuscle?: (muscle: string) => void;
}

/** Further than this, the finger turns him; less is a touch on a muscle. */
const TOUCH = 6;
const FILL = { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 } as const;
/** Nothing to see, nothing in the way of a finger; a screen reader still finds it. */
const UNSEEN = { position: 'absolute', bottom: 0, left: 0, flexDirection: 'row', opacity: 0, pointerEvents: 'box-none' } as const;
const DOT = { width: 1, height: 1, overflow: 'hidden' } as const;
const QUARTER = TURN.angles / 4;
/** Up and down stay for the page to scroll. */
const PAN = { touchAction: 'pan-y', cursor: 'grab', userSelect: 'none' } as object;

/** Milon standing, alive, with a build close to mine. Drag to turn him, touch a muscle to open it. */
export function Milon({ heightCm, weightKg, waistCm, width, highlight = {}, onMuscle }: Props) {
  const p = usePalette();
  const calm = useReducedMotion();
  const build = buildFor({ heightCm, weightKg, waistCm });
  const source = MILON[build.id];
  const [angle, setAngle] = useState(0);
  const [sheet, setSheet] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const drag = useRef({ x: 0, from: 0, moved: false });
  const chosen = useRef(-1);

  const height = width / MILON_RATIO;
  // Until the angles of this build are there, he is shown facing: so are his outlines.
  const canTurn = sheet === build.id;
  const shown = canTurn ? angle : 0;
  const drawn = musclesAt(build.id, shown);
  const turned = shown !== 0;
  const turn = (to: number) => canTurn && setAngle(wrapAngle(to));

  const touch = (e: GestureResponderEvent) => {
    const { locationX, locationY } = e.nativeEvent;
    const x = (locationX - width / 2) / build.stretch + width / 2;
    const muscle = muscleAt(drawn, (x / height) * 1000, (locationY / height) * 1000);
    if (muscle) onMuscle?.(muscle);
  };
  /** Without a finger: one muscle after the other, among those in view. */
  const next = (step: 1 | -1) => {
    if (!onMuscle || drawn.length === 0) return;
    chosen.current = (Math.max(chosen.current, step === 1 ? -1 : 0) + step + drawn.length) % drawn.length;
    onMuscle(drawn[chosen.current]?.muscle ?? '');
  };
  const keys: Record<string, () => void> = { ArrowLeft: () => turn(shown - 1), ArrowRight: () => turn(shown + 1), ...(onMuscle ? { ArrowUp: () => next(-1), ArrowDown: () => next(1) } : {}) };
  const onKeyDown = (e: { key?: string; nativeEvent: { key?: string }; preventDefault: () => void }) => {
    const act = keys[e.nativeEvent.key ?? ''];
    if (!act) return;
    e.preventDefault();
    act();
  };

  const degrees = Math.round((shown * 360) / TURN.angles);
  return (
    <View>
      <View
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={t('Milon, {build}', { build: buildWords(build) })}
        accessibilityHint={onMuscle ? t('Left and right turn him, up and down go through his muscles.') : t('Left and right turn him.')}
        aria-valuemin={0}
        aria-valuemax={360}
        aria-valuenow={degrees}
        aria-valuetext={turned ? t('turned by {n} degrees', { n: degrees }) : t('facing you')}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }, ...(onMuscle ? [{ name: 'muscle', label: t('Next muscle') }] : [])]}
        onAccessibilityAction={(e) => (e.nativeEvent.actionName === 'muscle' ? next(1) : turn(shown + (e.nativeEvent.actionName === 'increment' ? 1 : -1)))}
        {...{ tabIndex: 0, onKeyDown }}
        onStartShouldSetResponder={() => true}
        onMoveShouldSetResponder={() => true}
        onResponderTerminationRequest={() => !drag.current.moved}
        onResponderGrant={(e) => {
          drag.current = { x: e.nativeEvent.pageX, from: shown, moved: false };
        }}
        onResponderMove={(e) => {
          const dx = e.nativeEvent.pageX - drag.current.x;
          if (Math.abs(dx) > TOUCH) drag.current.moved = true;
          // Half a turn from one side to the other.
          if (drag.current.moved) turn(drag.current.from + (dx / width) * (TURN.angles / 2));
        }}
        onResponderRelease={(e) => {
          if (!drag.current.moved) touch(e);
        }}
        style={[{ width, height, overflow: 'hidden' }, PAN]}
      >
        <View style={[FILL, { pointerEvents: 'none', transform: [{ scaleX: build.stretch }] }]}>
          <Image
            source={calm || failed === build.id ? source.still : source.idle}
            onError={() => setFailed(build.id)}
            transition={calm ? 0 : 300}
            style={[FILL, { opacity: turned ? 0 : 1 }]}
            contentFit="contain"
          />
          <View style={[FILL, { overflow: 'hidden', opacity: turned ? 1 : 0 }]}>
            <Image
              source={source.turn}
              onLoad={() => setSheet(build.id)}
              style={{ position: 'absolute', width: width * TURN.columns, height: height * TURN.rows, left: -width * (shown % TURN.columns), top: -height * Math.floor(shown / TURN.columns) }}
              contentFit="fill"
            />
          </View>
          <Svg viewBox={`0 0 ${1000 * MILON_RATIO} 1000`} width={width} height={height} style={FILL}>
            {drawn.flatMap(({ muscle, rings }) => {
              const level = highlight[muscle];
              return level ? rings.map((ring, i) => <Path key={`${muscle}${i}`} d={ringPath(ring)} fill={p.muscle[level]} fillOpacity={0.55} strokeLinejoin="round" stroke={p.muscle[level]} strokeOpacity={0.25} strokeWidth={4} />) : [];
            })}
          </Svg>
        </View>
      </View>
      {/* A screen reader on a phone sends no arrow key: the same moves as buttons, out of sight. */}
      <View style={UNSEEN}>
        <Tap tabIndex={-1} accessibilityLabel={t('Turn him left')} onPress={() => turn(shown - QUARTER)} style={DOT}>{null}</Tap>
        <Tap tabIndex={-1} accessibilityLabel={t('Turn him right')} onPress={() => turn(shown + QUARTER)} style={DOT}>{null}</Tap>
        {onMuscle ? (
          <>
            <Tap tabIndex={-1} accessibilityLabel={t('Previous muscle')} onPress={() => next(-1)} style={DOT}>{null}</Tap>
            <Tap tabIndex={-1} accessibilityLabel={t('Next muscle')} onPress={() => next(1)} style={DOT}>{null}</Tap>
          </>
        ) : null}
      </View>
    </View>
  );
}
