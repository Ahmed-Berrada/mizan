import { useIsFocused } from 'expo-router';
import { useEffect, useRef } from 'react';

import { useReducedMotion } from '@/lib/motion';
import { usePalette } from '@/lib/theme';

const COUNT = 1100;
const FRAME_MS = 1000 / 30;

/** One step along the equations of Lorenz, for every point. */
function flow(at: Float32Array, dt: number) {
  for (let i = 0; i < at.length; i += 3) {
    const [x, y, z] = [at[i]!, at[i + 1]!, at[i + 2]!];
    at[i] = x + 10 * (y - x) * dt;
    at[i + 1] = y + (x * (28 - z) - y) * dt;
    at[i + 2] = z + (x * y - (8 / 3) * z) * dt;
  }
}

/** Points spread over the whole butterfly: near neighbours part within a few turns. */
function cloud(): Float32Array {
  const at = new Float32Array(COUNT * 3);
  for (let i = 0; i < COUNT; i++) at.set([i % 2 ? 6 + i / COUNT : -6 - i / COUNT, i % 2 ? 7 : -7, 20 + (12 * i) / COUNT], i * 3);
  for (let n = 0; n < 1500; n++) flow(at, 0.008);
  return at;
}

/** A cloud of points that runs along the Lorenz butterfly, faint, behind the page. Still with reduced motion. */
export function Backdrop() {
  const p = usePalette();
  const still = useReducedMotion();
  const seen = useIsFocused();
  const ref = useRef<HTMLCanvasElement>(null);
  const points = useRef<Float32Array | null>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ink = canvas?.getContext('2d');
    if (!canvas || !ink || !seen) return;
    const at = (points.current ??= cloud());

    const draw = (now: number) => {
      const ratio = Math.min(window.devicePixelRatio, 2);
      const [w, h] = [canvas.clientWidth, canvas.clientHeight];
      if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio)) {
        canvas.width = Math.round(w * ratio);
        canvas.height = Math.round(h * ratio);
      }
      ink.setTransform(ratio, 0, 0, ratio, 0, 0);
      ink.clearRect(0, 0, w, h);
      ink.fillStyle = p.text;
      const angle = still ? 0.35 : 0.35 + 0.5 * Math.sin(now / 14_000);
      const [cos, sin, scale] = [Math.cos(angle), Math.sin(angle), Math.min(w, 520) / 44];
      for (let i = 0; i < at.length; i += 3) {
        const x = at[i]! * cos + at[i + 1]! * sin;
        const depth = at[i + 1]! * cos - at[i]! * sin;
        ink.globalAlpha = 0.2 + depth * 0.004;
        ink.fillRect(w / 2 + x * scale, 0.36 * h + (25 - at[i + 2]!) * scale, 1.5, 1.5);
      }
    };

    let frame = 0;
    let last = 0;
    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      if (now - last < FRAME_MS - 2) return;
      last = now;
      flow(at, 0.0035);
      draw(now);
    };
    const resized = new ResizeObserver(() => draw(last));
    resized.observe(canvas);
    // Hidden, the browser asks for no frame: the drawing stops with the page.
    if (!still) frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      resized.disconnect();
    };
  }, [p.text, seen, still]);

  return <canvas ref={ref} aria-hidden data-testid="backdrop" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }} />;
}
