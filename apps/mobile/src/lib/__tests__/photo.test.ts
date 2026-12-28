import { createApi } from '../api';
import { sendPhoto, type OutgoingPhoto } from '../photoSend';

describe('photos and health token', () => {
  const calls: { url: string; init: RequestInit | undefined }[] = [];
  const api = (answer: Partial<Response>) =>
    createApi({ serverUrl: 'box', token: 't' }, async (url, init) => {
      calls.push({ url, init });
      return { ok: true, status: 200, json: async () => ({ ok: true }), ...answer } as Response;
    });
  beforeEach(() => calls.splice(0));

  it('sends the picture itself, not JSON', async () => {
    const jpeg = new Blob(['x']);
    await api({}).savePhoto('id-1', jpeg);
    expect(calls[0]).toMatchObject({ url: 'https://box/api/photos/id-1', init: { method: 'PUT', body: jpeg } });
    expect(new Headers(calls[0]?.init?.headers).get('content-type')).toBe('image/jpeg');
  });

  it('reads a picture without going through any cache', async () => {
    const jpeg = new Blob(['y']);
    await expect(api({ blob: async () => jpeg }).photo('id-1')).resolves.toBe(jpeg);
    expect(calls[0]?.init?.cache).toBe('no-store');
  });

  it('sends the time zone with a new token', async () => {
    await api({ json: async () => ({ token: 'mzh_x' }) } as Partial<Response>).createHealthToken('Europe/Paris');
    expect(calls[0]?.init?.body).toBe('{"zone":"Europe/Paris"}');
  });
});

describe('sendPhoto', () => {
  it('lists the photo before the upload, and only once when it is sent again', async () => {
    const photo: OutgoingPhoto = { id: 'a', date: '2026-12-28', jpeg: new Blob(['x']), listed: false };
    const steps: string[] = [];
    const list = async () => void steps.push('list');
    const lost = async () => {
      steps.push('upload');
      throw new Error('answer lost');
    };
    await expect(sendPhoto(photo, list, lost)).rejects.toThrow('answer lost');
    expect(photo.listed).toBe(true);
    await sendPhoto(photo, list, async () => void steps.push('upload'));
    expect(steps).toEqual(['list', 'upload', 'upload']);
  });

  it('uploads nothing when the photo could not be listed', async () => {
    const upload = jest.fn();
    const full = () => Promise.reject(new Error('disk full'));
    await expect(sendPhoto({ id: 'a', date: '2026-12-28', jpeg: new Blob([]), listed: false }, full, upload)).rejects.toThrow('disk full');
    expect(upload).not.toHaveBeenCalled();
  });
});
