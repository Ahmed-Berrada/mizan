import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { AccessibilityInfo } from 'react-native';

/** Until the phone answers, assume it wants less motion, so nothing moves by mistake. */
let reduced = true;
const listeners = new Set<() => void>();
const update = (on: boolean) => {
  reduced = on;
  listeners.forEach((fn) => fn());
};
void AccessibilityInfo.isReduceMotionEnabled().then(update, () => undefined);
AccessibilityInfo.addEventListener('reduceMotionChanged', update);

const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

export const useReducedMotion = (): boolean => useSyncExternalStore(subscribe, () => reduced, () => true);

const easeOut = (t: number) => 1 - (1 - t) ** 3;

/** Moves to `target` in `ms`, starting at `from` the first time; jumps there with reduced motion. */
export function useTween(target: number, { ms = 400, from = target, delay = 0 }: { ms?: number; from?: number; delay?: number } = {}): number {
  const still = useReducedMotion();
  const [value, setValue] = useState(from);
  const shown = useRef(from);
  useEffect(() => {
    const start = shown.current;
    if (still || start === target) {
      shown.current = target;
      // Kept in step, for the day reduced motion is switched off with this screen open.
      const frame = requestAnimationFrame(() => setValue(target));
      return () => cancelAnimationFrame(frame);
    }
    let frame = 0;
    const began = Date.now() + delay;
    const step = () => {
      const t = Math.min(Math.max((Date.now() - began) / ms, 0), 1);
      shown.current = start + (target - start) * easeOut(t);
      setValue(shown.current);
      if (t < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [target, ms, delay, still]);
  return still ? target : value;
}
