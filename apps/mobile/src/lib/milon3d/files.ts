import bodyUrl from '../../../assets/figures/milon3d/body.bin';
import movesUrl from '../../../assets/figures/milon3d/moves.bin';

import bodyJson from './body.json';
import movesJson from './moves.json';

/** Where each table starts in the body file, and how many numbers it holds. */
type Part = [start: number, count: number];
type Three = [number, number, number];

export interface BodyIndex {
  parts: Record<'position' | 'uv' | 'normal' | 'bone' | 'weight' | 'index', Part>;
  low: Three;
  high: Three;
  bones: string[];
  /** Bones written for each pose; those after them are the fingers, which follow the hand. */
  moving: number;
  pivots: Three[];
  /** For each hand, how each finger bone closes: a quaternion, then a shift. */
  fingers: [number, number, number, number, number, number, number][][];
  muscles: string[];
}

export interface Gear {
  kind: 'bar' | 'pad';
  /** Its two ends then its size, for each pose; only one line when it never moves. */
  at: number[][];
}

export interface Move {
  offset: number;
  /** Hands that hold nothing: left, right. */
  open: boolean[];
  levels: Record<string, number>;
  /** Better read from the front than from the side. */
  front: boolean;
  gear: Gear[];
}

export const BODY = bodyJson as unknown as BodyIndex;
export const MOVES = movesJson as unknown as Record<string, Move | undefined>;

export interface Files {
  body: ArrayBuffer;
  moves: ArrayBuffer;
  skin: ImageBitmap;
  muscles: ImageBitmap;
}

const read = async (url: string): Promise<Response> => {
  const answer = await fetch(url);
  if (!answer.ok) throw new Error(`${url}: ${answer.status}`);
  return answer;
};
/** The picture as it is written: a corrected colour would change the number of a muscle. */
const picture = async (asset: unknown): Promise<ImageBitmap> =>
  createImageBitmap(await (await read((asset as { uri: string }).uri)).blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });

let loading: Promise<Files> | null = null;

/** Read once, then kept: the next exercise opens at once. A failure is tried again next time. */
export function loadFiles(): Promise<Files> {
  loading ??= Promise.all([
    read(bodyUrl).then((r) => r.arrayBuffer()),
    read(movesUrl).then((r) => r.arrayBuffer()),
    picture(require('../../../assets/figures/milon3d/skin.webp')),
    picture(require('../../../assets/figures/milon3d/muscles.png')),
  ]).then(
    ([body, moves, skin, muscles]) => ({ body, moves, skin, muscles }),
    (error: unknown) => {
      loading = null;
      throw error;
    },
  );
  return loading;
}
