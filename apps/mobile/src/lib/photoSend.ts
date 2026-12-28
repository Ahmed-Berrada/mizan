export interface OutgoingPhoto {
  id: string;
  date: string;
  jpeg: Blob;
  /** Its event is saved: the photo is in my list, so it can be deleted whatever happened to the upload. */
  listed: boolean;
}

/**
 * List the photo first, then upload it. The other way round, a lost answer would leave a picture
 * on the server that no list shows. Sending again uploads the same id, which counts once.
 */
export async function sendPhoto(photo: OutgoingPhoto, list: () => Promise<unknown>, upload: () => Promise<unknown>): Promise<void> {
  if (!photo.listed) {
    await list();
    photo.listed = true;
  }
  await upload();
}
