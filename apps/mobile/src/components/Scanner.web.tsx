import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { prepareZXingModule, readBarcodes } from 'zxing-wasm/reader';
import wasmUrl from 'zxing-wasm/reader/zxing_reader.wasm';

import { Tap } from './Tap';
import { msg, t } from '@/lib/i18n';

import type { ScannerProps } from './Scanner';

// The reader ships with the app instead of coming from a public CDN: private, and works offline.
prepareZXingModule({
  overrides: { locateFile: (path: string, prefix: string) => (path.endsWith('.wasm') ? wasmUrl : prefix + path) },
});

const EVERY_MS = 120;
const HINT_AFTER_MS = 6000;
/** Part of the screen read first, a bit wider than the drawn frame. */
const READ = { width: 0.94, height: 0.4 };

type Extras = MediaTrackCapabilities & { torch?: boolean; zoom?: { min: number; max: number } };

function cameraProblem(error: unknown): string {
  const name = error instanceof Error ? error.name : '';
  if (name === 'NotAllowedError') return msg('The camera is blocked. Allow it for this site in the settings, then open Milon again.');
  if (name === 'NotFoundError') return msg('No camera found on this device.');
  if (name === 'NotReadableError') return msg('The camera is used by another app. Close it, then try again.');
  return msg('The camera didn’t start.');
}

/**
 * Barcode scanner for the web app. expo-camera asks for no resolution, and Safari then gives a
 * 640 × 480 picture where the bars of an EAN blur together, with its errors silenced.
 */
export function Scanner({ onCode }: ScannerProps) {
  const video = useRef<HTMLVideoElement>(null);
  const track = useRef<MediaStreamTrack | null>(null);
  const callback = useRef(onCode);
  const [problem, setProblem] = useState<string | null>(null);
  const [slow, setSlow] = useState(false);
  const [torch, setTorch] = useState<boolean | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    callback.current = onCode;
  }, [onCode]);

  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stream: MediaStream | null = null;
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d', { willReadFrequently: true });

    let turn = 0;
    // A blurred code can be misread and still pass its check digit: open it once read twice.
    let seen: string | null = null;

    const readFrame = async (el: HTMLVideoElement): Promise<string | null> => {
      const { videoWidth: vw, videoHeight: vh, clientWidth: cw, clientHeight: ch } = el;
      if (!context || !vw || !vh || !cw || !ch) return null;
      // The video covers the screen, so part of it is cut off.
      const scale = Math.max(cw / vw, ch / vh);
      // In turn: the frame, its middle enlarged (a small or distant code has bars too thin to
      // read), and the whole picture (a code larger than the frame).
      turn = (turn + 1) % 3;
      const zoom = turn === 2 ? 2 : 1;
      const w = turn === 0 ? vw : Math.round(Math.min(vw, (cw / scale) * READ.width) / zoom);
      const h = turn === 0 ? vh : Math.round(Math.min(vh, (ch / scale) * READ.height) / zoom);
      canvas.width = w * zoom;
      canvas.height = h * zoom;
      context.drawImage(el, (vw - w) / 2, (vh - h) / 2, w, h, 0, 0, canvas.width, canvas.height);
      const found = await readBarcodes(context.getImageData(0, 0, canvas.width, canvas.height), {
        formats: ['EAN13', 'EAN8', 'UPCA', 'UPCE'],
        tryHarder: true,
        maxNumberOfSymbols: 1,
      });
      return found.find((b) => b.isValid)?.text ?? null;
    };

    const loop = async () => {
      if (stopped) return;
      try {
        const code = video.current ? await readFrame(video.current) : null;
        if (code && code === seen && !stopped) callback.current(code);
        seen = code ?? seen;
      } catch (error) {
        console.error('barcode reader', error);
        if (!stopped) setProblem(msg('The barcode reader didn’t start. Reload the app, or type the code.'));
        return;
      }
      if (!stopped) timer = setTimeout(() => void loop(), EVERY_MS);
    };

    const start = async () => {
      if (!navigator.mediaDevices) throw new Error('no camera access');
      stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
      });
      const el = video.current;
      if (stopped || !el) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      const [camera] = stream.getVideoTracks();
      track.current = camera ?? null;
      const can = (camera?.getCapabilities?.() ?? {}) as Extras;
      setTorch(can.torch ? false : null);
      // Recent iPhones can't focus closer than about 20 cm: zoom in so the code is big from there.
      if (camera && can.zoom && can.zoom.max >= 2) {
        await camera.applyConstraints({ advanced: [{ zoom: 2 } as MediaTrackConstraintSet] }).catch(() => undefined);
      }
      el.srcObject = stream;
      await el.play();
      void loop();
    };

    start().catch((error: unknown) => {
      if (!stopped) setProblem(cameraProblem(error));
    });
    const hint = setTimeout(() => setSlow(true), HINT_AFTER_MS);
    return () => {
      stopped = true;
      clearTimeout(timer);
      clearTimeout(hint);
      track.current = null;
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [attempt]);

  const switchTorch = async () => {
    const next = !torch;
    await track.current?.applyConstraints({ advanced: [{ torch: next } as MediaTrackConstraintSet] });
    setTorch(next);
  };

  return (
    <View style={StyleSheet.absoluteFill}>
      {/* `playsInline`: without it an iPhone opens the video full screen. */}
      <video ref={video} autoPlay muted playsInline style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
      <View style={styles.top}>
        {problem ? (
          <>
            <Text style={styles.text}>{t(problem)}</Text>
            <Tap
              accessibilityLabel={t('Try the camera again')}
              onPress={() => {
                setProblem(null);
                setAttempt((n) => n + 1);
              }}
              style={styles.pill}
            >
              <Text style={styles.text}>{t('Try again')}</Text>
            </Tap>
          </>
        ) : slow ? (
          <Text style={styles.text}>{t('Hold the pack about 20 cm away, bars across the frame, in good light.')}</Text>
        ) : null}
        {torch !== null ? (
          <Tap accessibilityLabel={torch ? t('Turn the light off') : t('Turn the light on')} onPress={switchTorch} style={styles.pill}>
            <Text style={styles.text}>{torch ? t('Light off') : t('Light on')}</Text>
          </Tap>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  top: { position: 'absolute', top: 56, left: 20, right: 20, alignItems: 'center', gap: 12, zIndex: 2 },
  text: { color: '#fff', fontSize: 16, fontWeight: '600', textAlign: 'center' },
  pill: { backgroundColor: 'rgba(0,0,0,0.55)', borderRadius: 22, paddingHorizontal: 18, paddingVertical: 10 },
});
