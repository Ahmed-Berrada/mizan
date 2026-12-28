export const canPickPhoto = true;

/** Read best at this size on real packs: larger letters are read worse. */
const MAX_SIDE = 1700;

/** A fresh, smaller JPEG: sharp enough to read, without the place and date hidden in the original. */
async function toJpeg(file: Blob): Promise<Blob> {
  const picture = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const scale = Math.min(1, MAX_SIDE / Math.max(picture.width, picture.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(picture.width * scale);
  canvas.height = Math.round(picture.height * scale);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('no canvas');
  // A transparent picture would turn black, and its text with it.
  context.fillStyle = '#fff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(picture, 0, 0, canvas.width, canvas.height);
  picture.close();
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('no picture'))), 'image/jpeg', 0.85));
}

/** Opens the phone's own choice: take a photo, or pick one. Nothing is called if I cancel. */
export function pickPhoto(onPhoto: (jpeg: Blob) => void, onError: () => void): void {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'image/*';
  input.style.display = 'none';
  input.addEventListener('cancel', () => input.remove());
  input.addEventListener('change', () => {
    const file = input.files?.[0];
    input.remove();
    if (file) toJpeg(file).then(onPhoto, onError);
  });
  // Safari forgets an input that is not in the page.
  document.body.append(input);
  input.click();
}
