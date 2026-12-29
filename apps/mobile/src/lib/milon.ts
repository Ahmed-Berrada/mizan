import { MILON, MUSCLE_NAMES, OUTLINES, TURN } from './milon.data';

/** The muscles as drawn on the turning body: their outlines, and which one is under a finger. Pure. */

export type BuildName = keyof typeof MILON;
export interface Drawn {
  muscle: string;
  /** Closed outlines, x and y one after the other, in thousandths of the height. */
  rings: number[][];
}

/** Stored as steps from the point before. */
function ringOf(steps: string): number[] {
  const ring = steps.split(' ').map(Number);
  for (let i = 2; i < ring.length; i++) ring[i] = (ring[i] ?? 0) + (ring[i - 2] ?? 0);
  return ring;
}

const read = new Map<string, Drawn[]>();

/** What shows of each muscle at one angle. */
export function musclesAt(build: BuildName, angle: number): Drawn[] {
  const key = `${build} ${angle}`;
  let drawn = read.get(key);
  if (!drawn) {
    drawn = (OUTLINES[build][angle] ?? '').split('|').filter(Boolean).map((part) => {
      const [name = '', rings = ''] = part.split(':');
      return { muscle: MUSCLE_NAMES[Number(name)] ?? '', rings: rings.split(';').map(ringOf) };
    });
    read.set(key, drawn);
  }
  return drawn;
}

export const ringPath = (ring: number[]): string => ring.reduce((d, v, i) => d + (i === 0 ? 'M' : i % 2 ? ' ' : 'L') + v, '') + 'Z';

function inside(ring: number[], x: number, y: number): boolean {
  let odd = false;
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    const [xi = 0, yi = 0, xj = 0, yj = 0] = [ring[i], ring[i + 1], ring[j], ring[j + 1]];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) odd = !odd;
  }
  return odd;
}

/** The muscle at a point, or the closest one within `reach`: a finger is wide. */
export function muscleAt(drawn: Drawn[], x: number, y: number, reach = 30): string | null {
  const hit = drawn.find((d) => d.rings.some((r) => inside(r, x, y)));
  if (hit) return hit.muscle;
  let best: { muscle: string; far: number } | null = null;
  for (const { muscle, rings } of drawn) {
    for (const ring of rings) {
      for (let i = 0; i < ring.length; i += 2) {
        const far = Math.hypot((ring[i] ?? 0) - x, (ring[i + 1] ?? 0) - y);
        if (far <= (best?.far ?? reach)) best = { muscle, far };
      }
    }
  }
  return best?.muscle ?? null;
}

/** An angle after any number of turns either way. */
export const wrapAngle = (angle: number): number => ((Math.round(angle) % TURN.angles) + TURN.angles) % TURN.angles;
