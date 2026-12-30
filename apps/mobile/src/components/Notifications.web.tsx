import { QUESTION_TIME, QUESTIONS, type Question, type QuestionSetting } from '@mizan/core';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { Toggle } from './Toggle';
import { Body, Button, Card, Row, Section } from './ui';
import { useApi } from '@/lib/connection';
import { describeError } from '@/lib/errors';
import { notify } from '@/lib/notify';
import { phoneZone, pushObstacle, readPush, turnOffPush, turnOnPush, type PushView } from '@/lib/push';
import { chartFont, radius, space, usePalette } from '@/lib/theme';
import { useSaveOnLeave } from '@/lib/useSaveOnLeave';
import { msg, t } from '@/lib/i18n';

const KEY = ['push'];
const NAME: Record<Question, string> = { breakfast: msg('Breakfast'), lunch: msg('Lunch'), dinner: msg('Dinner'), training: msg('Training') };
const OBSTACLE = {
  install: msg('On an iPhone, notifications need Milon on the home screen: in Safari, tap Share, then Add to Home Screen, and open Milon from its icon.'),
  unsupported: msg('This browser can’t receive notifications.'),
  blocked: msg('Notifications are blocked. Allow them for Milon in the phone’s settings, then come back here.'),
} as const;
/** The iPhone's wheel passes through many times before the one I want. */
const SAVE_AFTER_MS = 600;

/** Milon's questions on this phone: whether they come, and when. */
export function Notifications() {
  const api = useApi();
  const queryClient = useQueryClient();
  const { data, error, isPending } = useQuery({ queryKey: KEY, queryFn: () => readPush(api), staleTime: 0, gcTime: 0 });
  const refresh = () => queryClient.invalidateQueries({ queryKey: KEY });
  // Read again at each opening: I may just have allowed them in the phone's settings.
  const obstacle = pushObstacle();

  const turnOn = async (key: string) => {
    if (!(await turnOnPush(api, key))) notify(t('Notifications were not allowed.'), 'error');
    await refresh();
  };
  const turnOff = async () => {
    await turnOffPush(api);
    await refresh();
  };

  return (
    <Section title={t('Notifications')}>
      <Card>
        {obstacle ? (
          <Body>{t(OBSTACLE[obstacle])}</Body>
        ) : isPending ? (
          <ActivityIndicator accessibilityLabel={t('Loading')} />
        ) : error || !data ? (
          <Body>{describeError(error)}</Body>
        ) : data.on ? (
          <>
            {QUESTIONS.map((q) => (
              <QuestionRow key={q} question={q} settings={data} />
            ))}
            {data.refused ? <Body>{t('The last question was refused by the notification service ({code}).', { code: data.refused })}</Body> : null}
            <Button label={t('Turn off on this phone')} kind="secondary" onPress={turnOff} />
          </>
        ) : (
          <>
            <Body>{t('Milon asks what you ate and if you train, once each, at the times you choose. The notification itself says nothing about you.')}</Body>
            <Button label={t('Turn on notifications')} onPress={() => turnOn(data.key)} />
          </>
        )}
      </Card>
    </Section>
  );
}

function QuestionRow({ question, settings }: { question: Question; settings: PushView }) {
  const p = usePalette();
  const api = useApi();
  const [setting, setSetting] = useState(settings.questions[question]);
  const name = t(NAME[question]);

  const saved = useRef(setting);
  const [waiting, setWaiting] = useState<string | null>(null);
  const save = useCallback(
    async (text: string) => {
      const next = JSON.parse(text) as QuestionSetting;
      try {
        await api.saveQuestion(question, { ...next, zone: phoneZone() });
        saved.current = next;
      } catch (error) {
        setSetting(saved.current);
        throw error;
      }
    },
    [api, question],
  );
  useSaveOnLeave(waiting, save);
  useEffect(() => {
    if (waiting === null) return;
    const timer = setTimeout(() => {
      setWaiting(null);
      save(waiting).catch((error: unknown) => notify(describeError(error), 'error'));
    }, SAVE_AFTER_MS);
    return () => clearTimeout(timer);
  }, [waiting, save]);

  const change = (next: QuestionSetting) => {
    setSetting(next);
    setWaiting(JSON.stringify(next));
  };

  return (
    <Row>
      <View style={{ flex: 1 }}>
        <Toggle label={name} value={setting.on} onChange={(on) => change({ ...setting, on })} />
      </View>
      <input
        type="time"
        aria-label={t('Time for {name}', { name })}
        value={setting.time}
        disabled={!setting.on}
        onChange={(e) => {
          // Empty while a time is being typed.
          if (QUESTION_TIME.test(e.target.value)) change({ ...setting, time: e.target.value });
        }}
        style={{ fontFamily: chartFont, fontSize: 16, minHeight: 44, minWidth: 96, padding: `0 ${space.sm}px`, boxSizing: 'border-box', color: p.text, backgroundColor: p.bg, border: `1px solid ${p.border}`, borderRadius: radius.sm, opacity: setting.on ? 1 : 0.5 }}
      />
    </Row>
  );
}
