import { asHeard, currentFavourites, currentRecipes, entryTotals, localDate, mealForTime, parseMeal, recipeAsFood, servingGrams, sumTotals, type Meal } from '@mizan/core';
import { useQuery } from '@tanstack/react-query';
import { randomUUID } from 'expo-crypto';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Platform, TextInput, View } from 'react-native';

import { Icon } from '@/components/FoodIcons';
import { Paired } from '@/components/Paired';
import { SearchStatus } from '@/components/SearchStatus';
import { Tap } from '@/components/Tap';
import { Body, Button, Card, Field, Row, Screen } from '@/components/ui';
import { ApiError } from '@/lib/api';
import { useApi } from '@/lib/connection';
import { useCopy } from '@/lib/copy';
import { MEAL_NAME } from '@/lib/food';
import { msg, num, t, tn } from '@/lib/i18n';
import { LIMITS } from '@/lib/limits';
import { amountFor, fetchFood, matchItem, type Match } from '@/lib/match';
import { useTween } from '@/lib/motion';
import { foodName } from '@/lib/names';
import { checkNumber } from '@/lib/number';
import { asLastLogged, recentFoods, type RecentFood } from '@/lib/recent';
import { recordSpeech, speechAvailable, type Recording, type SpeechProblem } from '@/lib/speech';
import { radius, space, usePalette } from '@/lib/theme';
import { useAction } from '@/lib/useAction';
import { useEvents } from '@/lib/useEvents';

/** Say a meal, check what was understood, add it all. */
export default function GuardedVoice() {
  return (
    <Paired>
      <Voice />
    </Paired>
  );
}

/** One line of the list to confirm. */
type Line = Match & { id: string; typed: string; /** I typed the amount myself. */ edited?: boolean };
const toLine = (match: Match): Line => ({ ...match, id: randomUUID(), typed: match.food ? num(match.grams) : '' });
const gramsOf = (line: Line) => checkNumber(line.typed, LIMITS.grams).value;

type Step = 'mic' | 'listening' | 'type' | 'reading' | 'review';

const MICROPHONE: Record<SpeechProblem, string> = {
  refused: msg('The microphone is blocked. Allow it for this site in the settings, then open Milon again.'),
  no_microphone: msg('The microphone didn’t start. Close the other apps that use it, then try again.'),
  dead: msg('The microphone is on but gives no sound. Close Milon completely, open it again, then try again.'),
};

function readingProblem(error: unknown): string {
  if (error instanceof ApiError && error.locked) return msg('The server is locked after a restart.');
  if (error instanceof ApiError && error.offline) return msg('Dictation needs the server, and it can’t be reached.');
  return msg('The server couldn’t read what you said.');
}

function Voice() {
  const params = useLocalSearchParams<{ meal?: Meal; date?: string }>();
  const meal = params.meal ?? mealForTime(new Date());
  const date = params.date ?? localDate(new Date());
  const mealName = t(MEAL_NAME[meal]);
  const api = useApi();
  const p = usePalette();
  const copy = useCopy();
  const { data: events = [], isPending } = useEvents(['food_entry', 'food_entry_delete', 'recipe', 'recipe_delete', 'favourite']);
  const mine = useMemo<RecentFood[]>(() => {
    const logged = recentFoods(events, Infinity);
    const recipes = currentRecipes(events).map((r) => ({ food: recipeAsFood(r), grams: servingGrams(r) }));
    return [...asLastLogged(currentFavourites(events), logged), ...recipes, ...logged];
  }, [events]);

  const [step, setStep] = useState<Step>(() => (speechAvailable() ? 'mic' : 'type'));
  const [problem, setProblem] = useState<string | null>(null);
  const [level, setLevel] = useState(0);
  const [text, setText] = useState('');
  const [lines, setLines] = useState<Line[]>([]);
  const session = useRef<Recording | null>(null);
  useEffect(() => () => session.current?.cancel(), []);

  const read = async (said: string) => {
    setText(said);
    setStep('reading');
    const matches = await Promise.all(parseMeal(said).map((item) => matchItem(api, item, mine)));
    setLines(matches.map(toLine));
    setStep('review');
  };

  const giveUp = (why: string) => {
    setProblem(why);
    setStep('type');
  };
  const transcribe = async (sound: Uint8Array<ArrayBuffer>) => {
    setStep('reading');
    let said: string;
    try {
      said = asHeard((await api.speech(sound)).text);
    } catch (error) {
      return giveUp(readingProblem(error));
    }
    if (said) return read(said);
    setProblem(msg('I didn’t hear any words. Speak closer to the phone.'));
    setStep('mic');
  };
  const speak = () => {
    setProblem(null);
    setText('');
    setLevel(0);
    setStep('listening');
    session.current = recordSpeech({ level: setLevel, done: (sound) => void transcribe(sound), fail: (why) => giveUp(MICROPHONE[why]) });
  };
  const type = () => {
    session.current?.cancel();
    setProblem(null);
    setStep('type');
  };

  const change = (id: string, patch: Partial<Line>) => setLines((all) => all.map((l) => (l.id === id ? { ...l, ...patch } : l)));
  const ready = lines.flatMap((l) => {
    const grams = gramsOf(l);
    return l.food && grams !== null ? [{ entryId: l.id, meal, grams, food: l.food }] : [];
  });
  const unmatched = lines.filter((l) => !l.food).length;
  const invalid = lines.some((l) => l.food && gramsOf(l) === null);
  const total = sumTotals(ready.map(entryTotals));

  const add = async () => {
    if (await copy(ready, { date, meal }, mealName)) router.dismissTo('/');
  };

  return (
    <Screen>
      <Stack.Screen options={{ title: t('Dictate: {meal}', { meal: mealName }) }} />

      {step === 'mic' || step === 'listening' ? (
        <View style={{ alignItems: 'center', gap: space.lg }}>
          <Body style={{ textAlign: 'center' }} muted>{t('For example: “200 g of chicken, a banana and two eggs”.')}</Body>
          <MicButton on={step === 'listening'} level={level} onPress={step === 'listening' ? () => session.current?.stop() : speak} />
          {step === 'listening' ? (
            <>
              <Body style={{ textAlign: 'center', fontSize: 20, lineHeight: 28 }}>{t('Listening…')}</Body>
              <Body muted style={{ textAlign: 'center' }}>{t('The ring follows your voice. Tap again when you’ve finished.')}</Body>
            </>
          ) : (
            <>
              {problem ? <Body style={{ textAlign: 'center' }}>{t(problem)}</Body> : null}
              <Body style={{ fontWeight: '600' }}>{t('Tap to speak')}</Body>
              <Body muted style={{ textAlign: 'center', fontSize: 13 }}>{t('Your voice goes to your server only, and isn’t kept.')}</Body>
            </>
          )}
          <View style={{ alignSelf: 'stretch' }}>
            <Button label={t('Type instead')} kind="secondary" onPress={type} />
          </View>
        </View>
      ) : null}

      {step === 'type' ? (
        <View style={{ gap: space.md }}>
          {problem ? <Body>{t(problem)}</Body> : null}
          <TextInput
            accessibilityLabel={t('What did you eat?')}
            placeholder={t('200 g of chicken, a banana and two eggs')}
            placeholderTextColor={p.muted}
            value={text}
            onChangeText={setText}
            multiline
            autoFocus
            maxLength={1000}
            style={{ minHeight: 132, textAlignVertical: 'top', borderWidth: 1, borderRadius: radius.md, borderColor: p.border, backgroundColor: p.card, color: p.text, padding: space.md, fontSize: 18, lineHeight: 26 }}
          />
          <Body muted>{t('To dictate, tap the microphone on your keyboard.')}</Body>
          <Button label={t('Find these foods')} onPress={() => read(text)} disabled={!text.trim() || isPending} />
          {speechAvailable() ? <Button label={t('Try the microphone')} kind="secondary" onPress={speak} /> : null}
        </View>
      ) : null}

      {step === 'reading' ? (
        <View style={{ gap: space.md }}>
          <Body muted style={{ textAlign: 'center' }}>{text || t('Writing down what you said…')}</Body>
          <ActivityIndicator accessibilityLabel={t('Loading')} />
        </View>
      ) : null}

      {step === 'review' ? (
        <>
          <View>
            <Body muted>{t('“{text}”', { text })}</Body>
            <Tap onPress={type} style={{ minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' }}>
              <Body style={{ color: p.accent, fontWeight: '600' }}>{t('Correct the text')}</Body>
            </Tap>
          </View>
          {lines.length === 0 ? <Body>{t('No food understood. Correct the text, or try again.')}</Body> : null}
          {lines.some((l) => l.offline && !l.food) ? <Body>{t('Search needs the server.')}</Body> : null}
          {lines.map((line) => (
            <ReviewLine
              key={line.id}
              line={line}
              onType={(typed) => change(line.id, { typed, estimated: false, edited: true })}
              onRemove={() => setLines((all) => all.filter((l) => l.id !== line.id))}
              onPick={async (code) => {
                const found = await fetchFood(api, code);
                if (!found) return false;
                const amount = amountFor(line.item, found, mine);
                change(line.id, line.edited ? { food: found.food } : { food: found.food, ...amount, typed: num(amount.grams) });
                return true;
              }}
            />
          ))}
          {unmatched ? <Body muted>{tn(unmatched, '{n} food not found: it won’t be added.', '{n} foods not found: they won’t be added.')}</Body> : null}
          {ready.length ? (
            <Body style={{ textAlign: 'center', fontWeight: '600' }}>
              {t('{kcal} kcal · P {protein} g · C {carbs} g · F {fat} g', { kcal: total.kcal, protein: num(Math.round(total.protein)), carbs: num(Math.round(total.carbs)), fat: num(Math.round(total.fat)) })}
            </Body>
          ) : null}
          <Button label={tn(ready.length, 'Add {n} food to {meal}', 'Add {n} foods to {meal}', { meal: mealName })} onPress={add} disabled={!ready.length || invalid} />
          {speechAvailable() ? <Button label={t('Start again')} kind="secondary" onPress={speak} /> : null}
        </>
      ) : null}
    </Screen>
  );
}

function MicButton({ on, level, onPress }: { on: boolean; level: number; onPress: () => void }) {
  const p = usePalette();
  const grow = useTween(on ? 0.25 + 0.75 * level : 0, { ms: 120 });
  return (
    <Tap accessibilityLabel={on ? t('Stop listening') : t('Start speaking')} onPress={onPress}>
      <View style={{ width: 128, height: 128, alignItems: 'center', justifyContent: 'center' }}>
        <View style={{ position: 'absolute', width: 96 + 32 * grow, height: 96 + 32 * grow, borderRadius: 64, borderWidth: 1, borderColor: p.accent, opacity: grow }} />
        <View style={{ width: 96, height: 96, borderRadius: 48, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? p.card : p.accent, borderWidth: 2, borderColor: p.accent }}>
          <Icon name="mic" color={on ? p.accent : p.accentText} size={40} />
        </View>
      </View>
    </Tap>
  );
}

interface LineProps {
  line: Line;
  onType: (typed: string) => void;
  onRemove: () => void;
  /** false when the product couldn't be loaded. */
  onPick: (code: string) => Promise<boolean>;
}

function ReviewLine({ line, onType, onRemove, onPick }: LineProps) {
  const p = usePalette();
  const [searching, setSearching] = useState(false);
  const shown = useTween(1, { from: 0, ms: 250 });
  const grams = gramsOf(line);
  const name = line.food ? foodName(line.food.name) : line.item.name;
  const link = (label: string, spoken: string, onPress: () => void) => (
    <Tap accessibilityLabel={spoken} onPress={onPress} style={{ minHeight: 44, minWidth: 44, justifyContent: 'center' }}>
      <Body style={{ color: p.accent, fontWeight: '600', fontSize: 15 }}>{label}</Body>
    </Tap>
  );
  return (
    <Animated.View style={{ opacity: shown, transform: [{ translateY: (1 - shown) * 8 }] }}>
      <Card style={{ gap: space.sm }}>
        <View>
          <Body style={{ fontWeight: '600' }}>{name}</Body>
          <Body muted style={{ fontSize: 13 }}>
            {line.food ? t('you said “{name}”', { name: line.item.name }) : t('Not found')}
            {line.food?.brand ? ` · ${line.food.brand}` : ''}
          </Body>
        </View>
        {line.food ? (
          <Row>
            <TextInput
              accessibilityLabel={t('Grams of {name}', { name })}
              value={line.typed}
              onChangeText={onType}
              keyboardType="decimal-pad"
              selectTextOnFocus
              style={[{ width: 84, minHeight: 44, borderWidth: 1, borderRadius: radius.sm, borderColor: grams === null ? p.danger : p.border, color: p.text, fontSize: 18, textAlign: 'center' }, Platform.OS === 'web' ? ({ boxSizing: 'border-box' } as object) : null]}
            />
            <Body muted>{line.estimated ? t('g, estimate') : 'g'}</Body>
            <Body style={{ flex: 1, textAlign: 'right' }}>
              {grams === null ? '' : `${Math.round((line.food.per100g.kcal * grams) / 100)} kcal`}
            </Body>
          </Row>
        ) : null}
        <Row style={{ justifyContent: 'space-between' }}>
          {link(line.food ? t('Change') : t('Search'), line.food ? t('Change {name}', { name }) : t('Search for {name}', { name }), () => setSearching((v) => !v))}
          {link(t('Remove'), t('Remove {name}', { name }), onRemove)}
        </Row>
        {searching ? (
          <Picker
            start={line.item.name}
            onPick={async (code) => {
              if (await onPick(code)) setSearching(false);
            }}
          />
        ) : null}
      </Card>
    </Animated.View>
  );
}

/** A search inside a line, so the rest of the list stays as it is. */
function Picker({ start, onPick }: { start: string; onPick: (code: string) => Promise<void> }) {
  const p = usePalette();
  const api = useApi();
  const { run } = useAction();
  const [q, setQ] = useState(start);
  const [query, setQuery] = useState(start);
  useEffect(() => {
    const timer = setTimeout(() => setQuery(q.trim()), 300);
    return () => clearTimeout(timer);
  }, [q]);
  const search = useQuery({ queryKey: ['search', query], queryFn: () => api.search(query), enabled: query.length >= 2 });
  return (
    <View style={{ gap: space.sm }}>
      <Field label={t('Search foods')} value={q} onChangeText={setQ} />
      {search.data?.products.slice(0, 8).map(({ product }) => (
        <Tap key={product.code} onPress={() => run(() => onPick(product.code))} style={{ minHeight: 48, justifyContent: 'center', borderTopWidth: 1, borderTopColor: p.border }}>
          <Body numberOfLines={1}>{product.name}</Body>
          <Body muted style={{ fontSize: 13 }}>
            {[product.brand, product.per100g.kcal === null ? null : t('{kcal} kcal/100 g', { kcal: Math.round(product.per100g.kcal) })].filter(Boolean).join(' · ')}
          </Body>
        </Tap>
      ))}
      <SearchStatus query={query} isFetching={search.isFetching} error={search.error} count={search.data?.products.length} onRetry={search.refetch} />
    </View>
  );
}
