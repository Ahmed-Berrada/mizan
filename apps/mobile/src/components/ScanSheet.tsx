import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ScrollView, View, type GestureResponderEvent, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useProductPage } from './product/useProductPage';
import { Row, TextLink } from './ui';
import { t } from '@/lib/i18n';
import { useTween } from '@/lib/motion';
import { space, usePalette } from '@/lib/theme';

/** A finger must travel this far, or flick this far this fast, or the sheet comes back. */
const FAR = 60;
const FLICK = { px: 30, ms: 250 };
/** How much of the camera stays visible above the closed sheet. */
const CAMERA = 96;

/**
 * The result of a scan, over the camera: the score first, then everything once swiped up.
 * Swiping down closes it. Each gesture has a button that does the same.
 */
export function ScanSheet({ code, onClose }: { code: string; onClose: () => void }) {
  const p = usePalette();
  const insets = useSafeAreaInsets();
  const { redirect, top, peek, details, footer } = useProductPage(code);
  const [room, setRoom] = useState(0);
  const [heights, setHeights] = useState({ handle: 56, content: 0, footer: 0 });
  const [open, setOpen] = useState(false);
  const [drag, setDrag] = useState<number | null>(null);
  const [closing, setClosing] = useState(false);
  const finger = useRef({ x: 0, y: 0, at: 0, onHandle: false });
  const scrolled = useRef(0);

  const measured = heights.content ? heights.handle + heights.content + heights.footer : room * 0.6;
  const closed = Math.max(0, Math.min(room - CAMERA, measured));
  const rest = open ? room : closed;
  const shown = useTween(closing ? 0 : drag === null ? rest : Math.min(room, Math.max(0, rest - drag)), { from: 0, ms: drag === null ? 280 : 1 });
  const full = open || (drag !== null && drag < 0);

  useEffect(() => {
    if (closing && shown <= 0) onClose();
  }, [closing, shown, onClose]);

  // A cosmetic has its own page.
  const cosmetic = redirect ? JSON.stringify(redirect) : null;
  useEffect(() => {
    if (!cosmetic) return;
    router.push(JSON.parse(cosmetic));
    onClose();
  }, [cosmetic, onClose]);

  const measure = (part: keyof typeof heights) => (height: number) => setHeights((h) => (h[part] === height ? h : { ...h, [part]: height }));
  const moved = (e: GestureResponderEvent) => e.nativeEvent.pageY - finger.current.y;
  const release = (e: GestureResponderEvent) => {
    const dy = moved(e);
    const far = Math.abs(dy) >= FAR || (Math.abs(dy) >= FLICK.px && e.nativeEvent.timestamp - finger.current.at < FLICK.ms);
    setDrag(null);
    if (!far) return;
    if (dy < 0) setOpen(true);
    else setClosing(true);
  };

  return (
    <View
      pointerEvents="box-none"
      onLayout={(e) => setRoom(e.nativeEvent.layout.height)}
      style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, justifyContent: 'flex-end', overflow: 'hidden', zIndex: 5 }}
    >
      <View
        testID="scan-sheet"
        onStartShouldSetResponderCapture={(e) => {
          finger.current = { x: e.nativeEvent.pageX, y: e.nativeEvent.pageY, at: e.nativeEvent.timestamp, onHandle: false };
          return false;
        }}
        onMoveShouldSetResponderCapture={(e) => {
          const dy = moved(e);
          if (Math.abs(dy) <= 8 || Math.abs(dy) <= Math.abs(e.nativeEvent.pageX - finger.current.x)) return false;
          // Once open, the finger scrolls; only pulling down from the handle or from the top closes.
          return !open || (dy > 0 && (finger.current.onHandle || scrolled.current <= 0));
        }}
        onResponderMove={(e) => setDrag(moved(e))}
        onResponderRelease={release}
        onResponderTerminate={() => setDrag(null)}
        onResponderTerminationRequest={() => false}
        style={[
          { height: Math.max(shown, closed), transform: [{ translateY: Math.max(0, closed - shown) }], backgroundColor: p.bg, borderTopWidth: 1, borderTopColor: p.line },
          { touchAction: 'none', userSelect: 'none' } as ViewStyle,
        ]}
      >
        <View
          onStartShouldSetResponderCapture={() => {
            finger.current.onHandle = true;
            return false;
          }}
          onLayout={(e) => measure('handle')(e.nativeEvent.layout.height)}
          style={{ paddingTop: full ? insets.top : 0, paddingHorizontal: space.lg }}
        >
          <View style={{ alignSelf: 'center', width: 40, height: 2, marginTop: space.sm, backgroundColor: p.line }} />
          <Row style={{ justifyContent: 'space-between' }}>
            <TextLink label={t('Scan another')} onPress={() => setClosing(true)} />
            {!open && details ? <TextLink label={t('See the details')} onPress={() => setOpen(true)} /> : null}
          </Row>
        </View>
        <ScrollView
          scrollEnabled={open}
          onScroll={(e) => (scrolled.current = e.nativeEvent.contentOffset.y)}
          scrollEventThrottle={16}
          keyboardShouldPersistTaps="handled"
          style={[{ flex: 1 }, open ? ({ touchAction: 'pan-y', overscrollBehavior: 'contain' } as ViewStyle) : null]}
          contentContainerStyle={{ width: '100%', maxWidth: 480, alignSelf: 'center', paddingHorizontal: space.lg }}
        >
          <View onLayout={(e) => (full ? undefined : measure('content')(e.nativeEvent.layout.height))} style={{ gap: space.md, paddingBottom: space.md }}>
            {top}
            {full && details ? <View style={{ paddingTop: space.md }}>{details}</View> : null}
            {/* Kept while the finger is down: it may have started here, and a phone forgets the touch of what is removed. */}
            {open && details ? null : <View style={full && details ? { display: 'none' } : null}>{peek}</View>}
          </View>
        </ScrollView>
        {footer ? (
          <View onLayout={(e) => measure('footer')(e.nativeEvent.layout.height)} style={{ paddingHorizontal: space.lg, paddingVertical: space.md, borderTopWidth: 1, borderTopColor: p.border }}>
            <View style={{ width: '100%', maxWidth: 440, alignSelf: 'center' }}>{footer}</View>
          </View>
        ) : null}
      </View>
    </View>
  );
}
