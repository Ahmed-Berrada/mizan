import { addDays, bodyPhotos, type BodyPhoto } from '@mizan/core';
import { randomUUID } from 'expo-crypto';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Image, View } from 'react-native';

import { Tap } from '@/components/Tap';
import { Body, Button, Row, Screen } from '@/components/ui';
import { ApiError } from '@/lib/api';
import { confirm } from '@/lib/confirm';
import { useApi } from '@/lib/connection';
import { describeError } from '@/lib/errors';
import { notify } from '@/lib/notify';
import { photosSupported, photoUrl, pickPhoto, releasePhotoUrl } from '@/lib/photo';
import { sendPhoto, type OutgoingPhoto } from '@/lib/photoSend';
import { space, usePalette } from '@/lib/theme';
import { useEvents, useRecord } from '@/lib/useEvents';
import { useToday } from '@/lib/useToday';
import { locale, msg, t } from '@/lib/i18n';

const dateText = (date: string) => new Date(`${date}T12:00:00`).toLocaleDateString(locale(), { day: 'numeric', month: 'short', year: '2-digit' });

const SIDES = {
  left: { earlier: msg('Earlier photo, left'), later: msg('Later photo, left') },
  right: { earlier: msg('Earlier photo, right'), later: msg('Later photo, right') },
};

/** Two dates side by side. The pictures stay on the server: nothing is kept on the phone. */
export default function Photos() {
  const p = usePalette();
  const api = useApi();
  const today = useToday();
  const save = useRecord();
  const { data: events = [], isPending } = useEvents(['body_photo', 'body_photo_delete']);
  const photos = useMemo(() => bodyPhotos(events), [events]);
  const [picked, setPicked] = useState<{ left: string | null; right: string | null }>({ left: null, right: null });
  /** Chosen but not on the server yet. */
  const [waiting, setWaiting] = useState<OutgoingPhoto | null>(null);
  const [sending, setSending] = useState(false);

  if (!photosSupported) return <Screen><Body>{t('Photos work in the web app on the iPhone.')}</Body></Screen>;
  if (isPending) return <Screen>{null}</Screen>;

  const send = async (photo: OutgoingPhoto) => {
    setSending(true);
    // Shown at once, sent or not.
    setPicked((now) => ({ ...now, right: photo.id }));
    try {
      await sendPhoto(
        photo,
        () => save({ type: 'body_photo', payload: { photoId: photo.id, date: photo.date } }),
        () => api.savePhoto(photo.id, photo.jpeg),
      );
      setWaiting(null);
      notify(t('Saved'));
    } finally {
      setSending(false);
    }
  };

  const add = () =>
    pickPhoto((picture) => {
      setSending(true);
      picture
        .then(async (jpeg) => {
          const photo: OutgoingPhoto = { id: randomUUID(), date: today, jpeg, listed: false };
          setWaiting(photo);
          await send(photo);
        })
        .catch((error: unknown) => notify(error instanceof ApiError ? describeError(error) : t('This picture could not be read. Try another one.'), 'error'))
        .finally(() => setSending(false));
    });

  const remove = async (photo: BodyPhoto) => {
    if (!(await confirm(t('Delete this photo?'), t('It is erased from the server and from the backups the server keeps.'), t('Delete')))) return;
    // The event does the same on the server at the next sync, so a deletion works offline too.
    await save({ type: 'body_photo_delete', payload: { photoId: photo.photoId } });
    if (waiting?.id === photo.photoId) setWaiting(null);
    try {
      const { unreadableSnapshots } = await api.deletePhoto(photo.photoId);
      if (unreadableSnapshots > 0) notify(t('Deleted, but a damaged backup on the server could not be checked.'), 'error');
    } catch (error) {
      if (!(error instanceof ApiError) || error.status !== 404) notify(t('Deleted here. The server erases it at the next sync.'), 'info');
    }
  };

  const at = (id: string | null, fallback: number) => {
    const i = photos.findIndex((x) => x.photoId === id);
    return i >= 0 ? i : fallback;
  };
  const last = photos.at(-1);
  const sides =
    photos.length > 1
      ? ([
          ['left', at(picked.left, 0)],
          ['right', at(picked.right, photos.length - 1)],
        ] as const)
      : ([['right', 0]] as const);
  const due = !last || last.date <= addDays(today, -28);

  return (
    <Screen>
      {last ? (
        <Row style={{ alignItems: 'flex-start', gap: space.sm }}>
          {sides.map(([side, index]) => {
            const photo = photos[index];
            if (!photo) return null;
            const move = (to: number) => setPicked((now) => ({ ...now, [side]: photos[to]?.photoId ?? null }));
            return (
              <View key={side} style={{ flex: 1, gap: space.xs }}>
                {waiting?.id === photo.photoId ? <Frame>{sending ? t('Sending') : t('Not sent yet')}</Frame> : <Picture key={photo.photoId} photo={photo} />}
                <Row style={{ justifyContent: 'space-between', gap: 0 }}>
                  <Arrow label={t(SIDES[side].earlier)} text="‹" disabled={index === 0} onPress={() => move(index - 1)} />
                  <Body style={{ fontWeight: '600', fontSize: 15, textAlign: 'center', flex: 1 }}>{dateText(photo.date)}</Body>
                  <Arrow label={t(SIDES[side].later)} text="›" disabled={index === photos.length - 1} onPress={() => move(index + 1)} />
                </Row>
                <Tap accessibilityLabel={t('Delete the photo of {date}', { date: dateText(photo.date) })} onPress={() => remove(photo)} style={{ minHeight: 44, justifyContent: 'center', alignItems: 'center' }}>
                  <Body style={{ color: p.danger, fontSize: 15 }}>{t('Delete')}</Body>
                </Tap>
              </View>
            );
          })}
        </Row>
      ) : (
        <Body>{t('Take one photo a month to see what the scale can’t show.')}</Body>
      )}

      {waiting && !sending ? (
        <View style={{ gap: space.md }}>
          <Body>{t('The new photo is not on the server yet. Send it before you leave this screen: the phone keeps no copy.')}</Body>
          <Button label={t('Send again')} onPress={() => send(waiting)} />
        </View>
      ) : (
        <Button label={due ? t('Add this month’s photo') : t('Add a photo')} kind={due ? 'primary' : 'secondary'} busy={sending} onPress={add} />
      )}
      <View style={{ gap: space.sm }}>
        <Body muted>{t('Same place, same light, same distance, in the morning.')}</Body>
        <Body muted>{t('Photos are kept only in your encrypted vault, without the place or time written by the camera. The original stays in your photo library if you took it from there.')}</Body>
      </View>
    </Screen>
  );
}

function Arrow({ label, text, disabled, onPress }: { label: string; text: string; disabled: boolean; onPress: () => void }) {
  const p = usePalette();
  return (
    <Tap accessibilityLabel={label} disabled={disabled} onPress={onPress} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
      <Body style={{ color: disabled ? p.border : p.accent, fontSize: 26, lineHeight: 30 }}>{text}</Body>
    </Tap>
  );
}

/** The place of a picture, with what to say while there is none. */
function Frame({ children }: { children: ReactNode }) {
  const p = usePalette();
  return (
    <View style={{ width: '100%', aspectRatio: 3 / 4, backgroundColor: p.card, justifyContent: 'center' }}>
      <Body muted style={{ padding: space.md, textAlign: 'center' }}>
        {children}
      </Body>
    </View>
  );
}

function Picture({ photo }: { photo: BodyPhoto }) {
  const p = usePalette();
  const api = useApi();
  const [url, setUrl] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  useEffect(() => {
    let made: string | null = null;
    let gone = false;
    api.photo(photo.photoId).then(
      (jpeg) => {
        if (gone) return;
        made = photoUrl(jpeg);
        setUrl(made);
      },
      (error: unknown) => {
        if (!gone) setProblem(error instanceof ApiError && error.status === 404 ? t('This photo never reached the server. Delete it and add it again.') : describeError(error));
      },
    );
    return () => {
      gone = true;
      if (made) releasePhotoUrl(made);
    };
  }, [api, photo.photoId]);

  if (!url) return <Frame>{problem ?? t('Loading')}</Frame>;
  return <Image source={{ uri: url }} accessibilityLabel={t('Photo of {date}', { date: dateText(photo.date) })} resizeMode="contain" style={{ width: '100%', aspectRatio: 3 / 4, backgroundColor: p.card }} />;
}
