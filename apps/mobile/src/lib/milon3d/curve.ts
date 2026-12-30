/** Poses written for each movement, closer together near both ends, where limbs straighten. */
export const POSES = 17;

const UP = 1.3;
const HOLD = 0.25;
const DOWN = 1.95;
const REST = 0.2;
/** Seconds for one repetition. */
export const REPETITION = UP + HOLD + DOWN + REST;

/** Slow at both ends, with no jerk. */
const soft = (x: number) => x * x * x * (10 + x * (6 * x - 15));

/** Where the movement is, from 0 to 1, `seconds` after it began. */
export function phaseAt(seconds: number): number {
  const s = seconds % REPETITION;
  if (s < UP) return soft(s / UP);
  if (s < UP + HOLD) return 1;
  if (s < UP + HOLD + DOWN) return 1 - soft((s - UP - HOLD) / DOWN);
  return 0;
}

/** The four poses around a phase, and how much of each. Past an end the movement goes back, so the next pose is the mirror. */
export function blendAt(phase: number): { poses: [number, number, number, number]; shares: [number, number, number, number] } {
  const last = POSES - 1;
  const x = (Math.acos(1 - 2 * Math.min(Math.max(phase, 0), 1)) / Math.PI) * last;
  const i = Math.min(Math.floor(x), last - 1);
  const a = x - i;
  const a2 = a * a;
  const a3 = a2 * a;
  return {
    poses: [i === 0 ? 1 : i - 1, i, i + 1, i + 2 > last ? last - 1 : i + 2],
    shares: [(-a3 + 2 * a2 - a) / 2, (3 * a3 - 5 * a2 + 2) / 2, (-3 * a3 + 4 * a2 + a) / 2, (a3 - a2) / 2],
  };
}
