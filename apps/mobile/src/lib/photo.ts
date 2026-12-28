/** Photos need the web app: the phone builds have no picture picker. */
export const photosSupported = false;

export function pickPhoto(_onPick: (jpeg: Promise<Blob>) => unknown, _longSide?: number): void {
  throw new Error('no picture picker');
}

export const photoUrl = (_jpeg: Blob): string => '';
export const releasePhotoUrl = (_url: string): void => undefined;
export const READING_SIDE = 1700;
