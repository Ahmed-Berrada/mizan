export const photosSupported = true;

/** Enough to compare two months, small enough for every backup to hold a copy. */
const LONG_SIDE = 1440;
/** An ingredient list is read best at this size on real packs: larger letters are read worse. */
export const READING_SIDE = 1700;
const QUALITY = 0.82;

/**
 * Draws the picture again at a smaller size. A canvas only holds pixels, so the place, the time
 * and the phone model the camera wrote in the file never leave the phone.
 */
async function redraw(file: File, longSide: number): Promise<Blob> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const scale = Math.min(1, longSide / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('no canvas');
    // A transparent picture would turn black, and its text with it.
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const jpeg = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', QUALITY));
    // iPhones keep little memory for canvases: give it back at once.
    canvas.width = 0;
    if (!jpeg) throw new Error('no picture');
    return jpeg;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Opens the phone's own choice between camera and library. Must run inside a tap. */
export function pickPhoto(onPick: (jpeg: Promise<Blob>) => unknown, longSide = LONG_SIDE): void {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'image/*';
  input.style.display = 'none';
  input.addEventListener('change', () => {
    const file = input.files?.[0];
    input.remove();
    if (file) onPick(redraw(file, longSide));
  });
  input.addEventListener('cancel', () => input.remove());
  // In the page: Safari can drop an input that isn't, before the picture comes back.
  document.body.append(input);
  input.click();
}

export const photoUrl = (jpeg: Blob): string => URL.createObjectURL(jpeg);
export const releasePhotoUrl = (url: string): void => URL.revokeObjectURL(url);
