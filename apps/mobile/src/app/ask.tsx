import { localDate, nextRoutine, openWorkout, type Meal } from '@mizan/core';
import { randomUUID } from 'expo-crypto';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { Text, View } from 'react-native';

import { Paired } from '@/components/Paired';
import { ServerBanner } from '@/components/ServerBanner';
import { Tap } from '@/components/Tap';
import { Body, Screen, ScreenBanner, Title } from '@/components/ui';
import { useApi } from '@/lib/connection';
import { dayName } from '@/lib/days';
import { notify } from '@/lib/notify';
import { askedBy, type Asked } from '@/lib/push';
import { radius, space, usePalette } from '@/lib/theme';
import { TRAINING_TYPES } from '@/lib/training';
import { useEvents } from '@/lib/useEvents';
import { useToday } from '@/lib/useToday';
import { msg, t } from '@/lib/i18n';

const MEAL_QUESTION: Record<Exclude<Meal, 'snack'>, string> = {
  breakfast: msg('What did you have for breakfast?'),
  lunch: msg('What did you have for lunch?'),
  dinner: msg('What did you have for dinner?'),
};

/** Where a notification leads: one question, two large buttons. It works while the server is locked. */
export default function Ask() {
  const params = useLocalSearchParams<{ question?: string; date?: string }>();
  const asked = askedBy(params.question, params.date);
  if (!asked) return <Redirect href="/" />;
  return (
    <Paired>
      <ScreenBanner.Provider value={<ServerBanner />}>
        {asked.question === 'training' ? <TrainingQuestion asked={asked} /> : <MealQuestion asked={asked} meal={asked.question} />}
      </ScreenBanner.Provider>
    </Paired>
  );
}

/** Tells the server, so that my other phone isn't asked. Never in the way: it may be locked or far. */
function useAnswered({ question, date }: Asked) {
  const api = useApi();
  return () => void api.answerQuestion(question, date).catch(() => undefined);
}

function close(said: string) {
  // Back to what was on screen, a session for instance.
  if (router.canGoBack()) router.back();
  else router.replace('/');
  notify(said, 'info');
}

function MealQuestion({ asked, meal }: { asked: Asked; meal: Exclude<Meal, 'snack'> }) {
  const answered = useAnswered(asked);
  return (
    <TwoButtons
      asked={asked}
      title={t(MEAL_QUESTION[meal])}
      yes={{
        label: t('Add foods'),
        run: () => {
          answered();
          router.replace({ pathname: '/add', params: { meal, date: asked.date } });
        },
      }}
      no={{
        label: t('Nothing'),
        run: () => {
          answered();
          close(t('Nothing added.'));
        },
      }}
    />
  );
}

function TrainingQuestion({ asked }: { asked: Asked }) {
  const answered = useAnswered(asked);
  const { data: events } = useEvents(TRAINING_TYPES);
  const today = useToday();
  const start = () => {
    if (!events) return;
    answered();
    // The session begun today, else the next of the programme. Without any, I choose in Train.
    const open = openWorkout(events, new Date());
    const running = events.some((e) => (e.type === 'workout_set' || e.type === 'workout_plan') && e.payload.workoutId === open?.workoutId && localDate(new Date(e.occurredAt)) === today) ? open : null;
    const next = running ?? nextRoutine(events);
    if (!next) return router.replace('/train');
    const id = running?.workoutId ?? randomUUID();
    router.replace({ pathname: '/workout/[id]', params: { id, ...(next.routineId ? { routineId: next.routineId } : {}) } });
  };
  return (
    <TwoButtons
      asked={asked}
      title={t('Are you training today?')}
      yes={{ label: t('Start'), run: start, disabled: !events }}
      no={{
        label: t('Not today'),
        run: () => {
          answered();
          close(t('No session today.'));
        },
      }}
    />
  );
}

interface Choice {
  label: string;
  run: () => unknown;
  disabled?: boolean;
}

function TwoButtons({ asked, title, yes, no }: { asked: Asked; title: string; yes: Choice; no: Choice }) {
  const p = usePalette();
  const today = useToday();
  const button = (choice: Choice, main: boolean) => (
    <Tap
      accessibilityLabel={choice.label}
      disabled={choice.disabled}
      onPress={choice.run}
      style={{ minHeight: 104, justifyContent: 'center', alignItems: 'center', borderRadius: radius.md, borderWidth: 1, borderColor: main ? p.accent : p.border, backgroundColor: main ? p.accent : p.card }}
    >
      <Text style={{ fontSize: 24, fontWeight: '600', color: main ? p.accentText : p.text }}>{choice.label}</Text>
    </Tap>
  );
  return (
    <Screen>
      <View style={{ gap: space.xs }}>
        <Title>{title}</Title>
        {/* Answered the next morning, it is still about its own day. */}
        {asked.date !== today && asked.question !== 'training' ? <Body muted>{t('For {day}', { day: dayName(asked.date, today) })}</Body> : null}
      </View>
      <View style={{ gap: space.md }}>
        {button(yes, true)}
        {button(no, false)}
      </View>
    </Screen>
  );
}
