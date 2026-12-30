import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';

import type { FigureName } from '@/lib/figures';
import { t } from '@/lib/i18n';
import type { Scene } from '@/lib/milon3d/scene';
import { useReducedMotion } from '@/lib/motion';
import { radius, space, usePalette } from '@/lib/theme';

import { Chip } from './Chips';
import { Figure } from './Figure';
import type { Milon3DProps } from './Milon3D';
import { Segmented } from './exercise/Segmented';

type Side = 'side' | 'quarter' | 'front' | 'back';
const ANGLE: Record<Side, number> = { side: 80, quarter: 40, front: 0, back: 180 };
/** Degrees for one step of the keyboard. */
const STEP = 15;
/** Where he stands when nothing should move: the end of the effort. */
const END = 1;
const FILL = { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 } as const;

/** The code, the shape and the movements, only once an exercise is opened. */
async function open(host: HTMLElement, name: FigureName, onLost: () => void, wanted: () => boolean): Promise<{ scene: Scene; front: boolean } | null> {
  const [{ openScene }, { loadFiles, MOVES }] = await Promise.all([import('@/lib/milon3d/scene'), import('@/lib/milon3d/files')]);
  const files = await loadFiles();
  return wanted() ? { scene: openScene(host, name, files, onLost), front: MOVES[name]?.front ?? false } : null;
}

/** Milon doing the exercise. A finger turns him, up and down still scroll the page. */
export function Milon3D({ name, label }: Milon3DProps) {
  const p = usePalette();
  const calm = useReducedMotion();
  const host = useRef<HTMLDivElement>(null);
  const [scene, setScene] = useState<Scene | null>(null);
  const [failed, setFailed] = useState(false);
  const [side, setSide] = useState<Side | null>('side');
  // Until I choose, he moves unless the phone asks for less motion.
  const [chosen, setChosen] = useState<boolean | null>(null);
  const [slow, setSlow] = useState(false);
  const playing = chosen ?? !calm;
  const drag = useRef<{ id: number; x: number } | null>(null);

  useEffect(() => {
    const box = host.current;
    if (!box) return;
    let wanted = true;
    let mine: Scene | null = null;
    open(box, name, () => wanted && setFailed(true), () => wanted).then(
      (opened) => {
        if (!opened) return;
        mine = opened.scene;
        const first = opened.front ? 'front' : 'side';
        mine.turnTo(ANGLE[first], true);
        setSide(first);
        setScene(mine);
      },
      () => wanted && setFailed(true),
    );
    return () => {
      wanted = false;
      setScene(null);
      mine?.dispose();
    };
  }, [name]);

  useEffect(() => scene?.setGround({ back: p.card, floor: p.chip }), [scene, p]);
  useEffect(() => scene?.setSpeed(slow ? 0.4 : 1), [scene, slow]);
  useEffect(() => {
    if (!scene) return;
    scene.setPlaying(playing);
    if (chosen === null && !playing) scene.setPhase(END);
  }, [scene, playing, chosen]);

  if (failed) return <Figure name={name} label={label} style={{ width: '100%', maxHeight: 340 }} />;

  const turn = (degrees: number) => {
    scene?.turnBy(degrees);
    setSide(null);
  };
  return (
    <View style={{ gap: space.sm }}>
      <div
        role="img"
        aria-label={label}
        aria-description={t('Left and right turn him.')}
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
          e.preventDefault();
          turn(e.key === 'ArrowLeft' ? -STEP : STEP);
        }}
        onPointerDown={(e) => {
          drag.current = { id: e.pointerId, x: e.clientX };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const from = drag.current;
          if (from?.id !== e.pointerId || e.clientX === from.x) return;
          // Half a turn from one side to the other.
          turn(((e.clientX - from.x) / e.currentTarget.clientWidth) * 180);
          drag.current = { id: e.pointerId, x: e.clientX };
        }}
        onPointerUp={() => (drag.current = null)}
        onPointerCancel={() => (drag.current = null)}
        style={{ position: 'relative', aspectRatio: '1', maxHeight: 420, borderRadius: radius.md, overflow: 'hidden', backgroundColor: p.card, touchAction: 'pan-y', cursor: 'grab', userSelect: 'none' }}
      >
        <div ref={host} style={FILL} />
        {scene ? null : (
          <View style={[FILL, { alignItems: 'center', justifyContent: 'center', padding: space.xl }]}>
            <Figure name={name} label="" style={{ height: '100%' }} />
          </View>
        )}
      </div>
      <Segmented
        options={[
          { value: 'side', label: t('Side') },
          { value: 'quarter', label: t('Three quarters') },
          { value: 'front', label: t('Front') },
          { value: 'back', label: t('Back view') },
        ]}
        value={side}
        onChange={(next) => {
          scene?.turnTo(ANGLE[next], calm);
          setSide(next);
        }}
      />
      <View style={{ flexDirection: 'row', gap: space.sm }}>
        <Chip label={playing ? t('Pause') : t('Play')} selected={false} onPress={() => setChosen(!playing)} />
        <Chip label={t('Slow motion')} selected={slow} onPress={() => setSlow(!slow)} />
      </View>
    </View>
  );
}
