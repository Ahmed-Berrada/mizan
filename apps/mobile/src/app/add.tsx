import { buildDays, currentFavourites, currentRecipes, emptyDish, foodKey, learnedPortions, localDate, mealForTime, recipeAsFood, saysAll, servingGrams, usualFoods, type Entry, type LoggedFood, type Meal, type Product } from '@mizan/core';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { randomUUID } from 'expo-crypto';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { Keyboard, Text, TextInput, View } from 'react-native';

import { AddMark } from '@/components/AddMark';
import { Fold } from '@/components/Fold';
import { MealTray } from '@/components/MealTray';
import { NumberField } from '@/components/NumberField';
import { Paired } from '@/components/Paired';
import { SearchStatus } from '@/components/SearchStatus';
import { Tap } from '@/components/Tap';
import { Body, Button, Field, Row, Screen, TextLink, Title } from '@/components/ui';
import { useApi, useConnection } from '@/lib/connection';
import { dictationProblem } from '@/lib/dictation';
import { describeError } from '@/lib/errors';
import { foodOfHit, isQuick, isReference, isSuspect, MEAL_NAME, portionsOf } from '@/lib/food';
import { msg, num, t } from '@/lib/i18n';
import { LIMITS } from '@/lib/limits';
import { realDish, realFood } from '@/lib/match';
import { foodName } from '@/lib/names';
import { notify } from '@/lib/notify';
import { checkNumber } from '@/lib/number';
import { asLastLogged, recentFoods, withoutShown } from '@/lib/recent';
import { space, usePalette } from '@/lib/theme';
import { useAction } from '@/lib/useAction';
import { useEvents, useRecord } from '@/lib/useEvents';
import { kcalText, useRealFood } from '@/lib/useRealFood';

import { MealPicker } from './log/[code]';

/** Everything one meal needs: touch a food and it is in; its amount is set below, without leaving. */
export default function GuardedAddFood() {
  return (
    <Paired>
      <AddFood />
    </Paired>
  );
}

interface FoodRowProps {
  food: LoggedFood;
  /** What touching it adds. */
  grams: number;
  detail?: string | null;
  starred?: boolean;
  estimated?: boolean;
  /** Already in this meal: touching it shows its amount instead of adding it twice. */
  entry: Entry | undefined;
  onPress: () => unknown;
}

function FoodRow({ food, grams, detail, starred, estimated, entry, onPress }: FoodRowProps) {
  const p = usePalette();
  const shown = entry?.grams ?? grams;
  const name = foodName(food.name);
  const kcal = kcalText(food, shown, useRealFood(food), estimated);
  return (
    <Tap accessibilityLabel={entry ? t('{name}, added, {g} g', { name, g: num(shown) }) : t('Add {name}', { name })} onPress={onPress} style={{ borderBottomWidth: 1, borderBottomColor: p.border }}>
      <Row style={{ minHeight: 60 }}>
        <View style={{ flex: 1, paddingVertical: space.sm }}>
          <Body numberOfLines={1}>{starred ? '★ ' : ''}{name}</Body>
          <Body muted numberOfLines={1} style={{ fontSize: 14 }}>{[isQuick(food) ? null : `${num(shown)} g`, kcal, detail].filter(Boolean).join(' · ')}</Body>
        </View>
        <AddMark done={Boolean(entry)} />
      </Row>
    </Tap>
  );
}

/** A product whose calories nobody knows: it can't be logged, but its page takes the label's. */
function UnknownRow({ product }: { product: Pick<Product, 'code' | 'name' | 'brand'> }) {
  const p = usePalette();
  return (
    <Tap accessibilityLabel={t('Details of {name}', { name: product.name })} onPress={() => router.push({ pathname: '/product/[code]', params: { code: product.code } })} style={{ minHeight: 60, justifyContent: 'center', borderBottomWidth: 1, borderBottomColor: p.border }}>
      <Body numberOfLines={1} style={{ textDecorationLine: 'underline' }}>{product.name}</Body>
      <Body muted numberOfLines={1} style={{ fontSize: 14 }}>{[t('calories unknown'), product.brand].filter(Boolean).join(' · ')}</Body>
    </Tap>
  );
}

const MAX_MINE = 25;
const NO_QUICK = { name: '', kcal: '', protein: '', carbs: '', fat: '' };

const LISTS = [
  ['recent', msg('Recent foods')],
  ['favourites', msg('Favourites')],
  ['recipes', msg('Recipes')],
] as const;

function AddFood() {
  const params = useLocalSearchParams<{ meal?: Meal; date?: string; /** Set when I chose to type rather than dictate; new each time. */ type?: string; why?: string }>();
  const [meal, setMeal] = useState<Meal>(params.meal ?? mealForTime(new Date()));
  const [date] = useState(params.date ?? localDate(new Date()));
  const mealName = t(MEAL_NAME[meal]);
  const api = useApi();
  const p = usePalette();
  const save = useRecord();
  const [q, setQ] = useState('');
  const [debounced, setDebounced] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(q.trim()), 300);
    return () => clearTimeout(timer);
  }, [q]);
  const searching = q.trim().length >= 2;
  const field = useRef<ComponentRef<typeof TextInput>>(null);
  // This screen may already be open under the dictation: `autoFocus` alone would miss it.
  useEffect(() => {
    if (params.type) field.current?.focus();
  }, [params.type]);
  const { server } = useConnection();
  // Once the server is unlocked, saying it is locked would be wrong.
  const problem = params.why === 'locked' && server === 'ready' ? null : dictationProblem(params.why);

  const search = useQuery({ queryKey: ['search', debounced], queryFn: () => api.search(debounced), enabled: debounced.length >= 2, placeholderData: keepPreviousData });
  const { data: events = [] } = useEvents(['food_entry', 'food_entry_delete', 'recipe', 'recipe_delete', 'favourite']);
  const recipes = useMemo(() => currentRecipes(events), [events]);
  const learned = useMemo(() => learnedPortions(events), [events]);

  // One list of my foods, each once: favourites, then what's usual at this meal, then the rest.
  const mine = useMemo(() => {
    const logged = recentFoods(events, Infinity);
    const favourites = asLastLogged(currentFavourites(events), logged).map((f) => ({ ...f, starred: true }));
    const usual = withoutShown(asLastLogged(usualFoods(events, meal, localDate(new Date())), logged), favourites);
    const rest = withoutShown(logged, [...favourites, ...usual]);
    return [...favourites, ...[...usual, ...rest].map((f) => ({ ...f, starred: false }))].filter((f) => f.food.brand !== 'Recipe');
  }, [events, meal]);
  const mineFound = searching ? mine.filter(({ food }) => saysAll(q, `${foodName(food.name)} ${food.brand ?? ''}`)).slice(0, 5) : [];
  const known = new Set(mineFound.flatMap((f) => f.food.code ?? []));

  // The meal as it is in the journal, in the order things went in.
  const entries = useMemo(
    () => (buildDays(events).get(date)?.entries ?? []).filter((e) => e.meal === meal).sort((a, b) => a.firstLoggedAt.localeCompare(b.firstLoggedAt)),
    [events, date, meal],
  );
  const kcalOf = (food: LoggedFood, grams: number) => Math.round((food.per100g.kcal * grams) / 100);
  // Quick adds share a name and made-up weights: only their calories tell them apart.
  const inMeal = (food: LoggedFood, grams: number) =>
    entries.find((e) => (isQuick(food) ? isQuick(e.food) && e.food.name === food.name && kcalOf(e.food, e.grams) === kcalOf(food, grams) : foodKey(e.food) === foodKey(food)));
  const [picked, setPicked] = useState<{ id: string; servingG: number | null } | null>(null);

  // One entry at a time across the whole screen.
  const { run } = useAction();
  const add = (chosen: LoggedFood, grams: number, servingG: number | null = null, again = false) =>
    run(async () => {
      Keyboard.dismiss();
      const there = again ? undefined : inMeal(chosen, grams);
      if (there) return setPicked({ id: there.entryId, servingG });
      if (emptyDish(chosen, events) && (await realDish(api, chosen, events).catch(() => null))?.state !== 'zero') return notify(t('No ingredient of {name} has its calories: edit the recipe first.', { name: chosen.name }), 'info');
      // `again`: calories I have just typed, never replaced.
      const real = !again && isSuspect(chosen) ? await realFood(api, chosen).catch(() => null) : null;
      if (real?.state === 'unknown') {
        // Foods like it are one search away; its own page takes the label's values.
        if (searching && chosen.code) router.push({ pathname: '/product/[code]', params: { code: chosen.code } });
        else setQ(chosen.name);
        return notify(t('Nobody knows the calories of {name}: choose one like it.', { name: chosen.name }), 'info');
      }
      const food = real?.state === 'known' ? real.food : chosen;
      const entryId = randomUUID();
      await save({ type: 'food_entry', payload: { entryId, date, meal, grams, food } });
      setPicked({ id: entryId, servingG });
      if (again) setQa(NO_QUICK);
    });
  const setGrams = useCallback(
    async ({ entryId, food, ...e }: Entry, grams: number) => {
      try {
        await save({ type: 'food_entry', payload: { entryId, date: e.date, meal: e.meal, grams, food } });
      } catch (error) {
        notify(describeError(error), 'error');
      }
    },
    [save],
  );
  const remove = async ({ entryId, food, grams, ...e }: Entry) => {
    await save({ type: 'food_entry_delete', payload: { entryId } });
    setPicked(null);
    notify(t('{name} removed', { name: foodName(food.name) }), 'info', {
      label: t('Undo'),
      run: () => save({ type: 'food_entry', payload: { entryId: randomUUID(), date: e.date, meal: e.meal, grams, food } }),
    });
  };
  const done = () => (router.canGoBack() ? router.back() : router.replace('/'));

  // Quick add: just numbers, for restaurant meals or anything without data.
  const [qa, setQa] = useState(NO_QUICK);
  const qaKcal = checkNumber(qa.kcal, LIMITS.quickKcal).value;
  const macros = [qa.protein, qa.carbs, qa.fat].map((typed) => checkNumber(typed, LIMITS.quickMacro));
  const qaValid = qaKcal !== null && macros.every((m) => m.error === null);
  const quickAdd = async () => {
    if (qaKcal === null || !qaValid) return;
    const [protein = null, carbs = null, fat = null] = macros.map((m) => m.value);
    // Stored as a pseudo-portion: per-100 g values stay within limits even for a 1,500 kcal meal.
    const grams = Math.max(100, Math.ceil(qaKcal / 500) * 100);
    const per100 = (v: number | null) => (v === null ? null : Math.round((v * 100 * 10) / grams) / 10);
    await add(
      {
        code: null,
        name: qa.name.trim() || 'Quick add',
        brand: null,
        per100g: { kcal: per100(qaKcal) ?? 0, protein: per100(protein), carbs: per100(carbs), fat: per100(fat), fiber: null, sugars: null, satFat: null, salt: null },
        nova: null,
        score: null,
      },
      grams,
      null,
      true,
    );
  };

  const [editing, setEditing] = useState(false);
  const [list, setList] = useState<(typeof LISTS)[number][0]>('recent');
  const listed = list === 'favourites' ? mine.filter((f) => f.starred) : mine.slice(0, MAX_MINE);

  /** Another way in, as a word: what a screen reader says names the meal. */
  const way = (label: string, spoken: string, to: '/meal-scan' | '/voice') => (
    <Tap accessibilityLabel={spoken} onPress={() => router.push({ pathname: to, params: { meal, date } })} style={{ minHeight: 44, minWidth: 44, justifyContent: 'center' }}>
      <Text style={{ color: p.accentInk, fontSize: 16, fontWeight: '500', textDecorationLine: 'underline' }}>{label}</Text>
    </Tap>
  );

  return (
    <Screen
      footer={
        <MealTray
          mealName={mealName}
          entries={entries}
          picked={entries.find((e) => e.entryId === picked?.id) ?? null}
          servingG={picked?.servingG ?? null}
          onPick={(id) => setPicked(id ? { id, servingG: null } : null)}
          onGrams={setGrams}
          onRemove={remove}
        />
      }
    >
      <Stack.Screen options={{ title: mealName, headerShown: false }} />
      <View style={{ gap: space.sm }}>
        <Row style={{ justifyContent: 'space-between' }}>
          <TextLink label={t('Back')} onPress={done} />
          <TextLink label={t('Done')} onPress={done} />
        </Row>
        <Title>{mealName}</Title>
        {problem ? <Body>{t(problem)}</Body> : null}
        <TextInput
          ref={field}
          autoFocus={Boolean(params.type)}
          accessibilityLabel={t('Search foods')}
          placeholder={t('Search foods')}
          placeholderTextColor={p.muted}
          value={q}
          onChangeText={setQ}
          selectTextOnFocus
          autoCorrect={false}
          autoCapitalize="none"
          returnKeyType="search"
          clearButtonMode="while-editing"
          style={{ height: 52, borderBottomWidth: 1.5, borderBottomColor: p.text, color: p.text, fontSize: 19 }}
        />
        <Row style={{ gap: space.lg }}>
          {way(t('Scan'), t('Scan a barcode for {meal}', { meal: mealName }), '/meal-scan')}
          {way(t('Dictate'), t('Dictate {meal}', { meal: mealName }), '/voice')}
        </Row>
        <MealPicker value={meal} onChange={(next) => { setPicked(null); setMeal(next); }} />
      </View>

      {searching ? (
        <View>
          {mineFound.map(({ food, grams, starred }) => (
            <FoodRow key={foodKey(food)} food={food} grams={grams} starred={starred} detail={t('already eaten')} entry={inMeal(food, grams)} onPress={() => add(food, grams)} />
          ))}
          {search.data?.products.map((hit) => {
            const food = foodOfHit(hit);
            if (known.has(hit.product.code)) return null;
            if (!food) return <UnknownRow key={hit.product.code} product={hit.product} />;
            const { servingG, filled } = hit.product;
            const grams = learned.get(foodKey(food)) ?? portionsOf(food, servingG).start;
            return (
              <FoodRow
                key={hit.product.code}
                food={food}
                grams={grams}
                estimated={Boolean(filled)}
                detail={isReference(food) ? t('basic food') : [food.brand, hit.doubtful ? t('label to check') : null].filter(Boolean).join(' · ')}
                entry={inMeal(food, grams)}
                onPress={() => add(food, grams, servingG)}
              />
            );
          })}
          <View style={{ paddingTop: space.md, gap: space.md }}>
            <SearchStatus query={debounced} isFetching={search.isFetching && !search.data} error={search.error} count={search.data?.products.length} onRetry={search.refetch} />
            {search.data?.products.some((hit) => hit.product.filled) ? <Body muted style={{ fontSize: 13 }}>{t('≈ the label isn’t filled in: estimated from similar products.')}</Body> : null}
          </View>
        </View>
      ) : (
        <View>
          <View accessibilityRole="tablist" accessibilityLabel={t('My foods')} style={{ flexDirection: 'row', gap: space.lg, borderBottomWidth: 1, borderBottomColor: p.border }}>
            {LISTS.map(([key, title]) => (
              <Tap key={key} accessibilityRole="tab" accessibilityLabel={t(title)} accessibilityState={{ selected: list === key }} aria-selected={list === key} onPress={() => setList(key)} style={{ minHeight: 44, minWidth: 44, justifyContent: 'center', borderBottomWidth: 2, borderBottomColor: list === key ? p.text : 'transparent' }}>
                <Text style={{ color: list === key ? p.text : p.muted, fontSize: 16, fontWeight: list === key ? '700' : '400' }}>{t(title)}</Text>
              </Tap>
            ))}
          </View>
          {list !== 'recipes' ? (
            listed.length ? (
              listed.map(({ food, grams, starred }) => (
                <FoodRow key={`${foodKey(food)}:${grams}`} food={food} grams={grams} starred={starred} entry={inMeal(food, grams)} onPress={() => add(food, grams)} />
              ))
            ) : (
              <Body muted style={{ paddingTop: space.md }}>
                {list === 'favourites' ? t('No favourite yet: add one from the page of a product.') : t('Search a food, touch it, and it’s in your meal. The ones you eat will wait for you here.')}
              </Body>
            )
          ) : (
            <>
              {recipes.map((r) => {
                const food = recipeAsFood(r);
                const grams = servingGrams(r);
                return <FoodRow key={r.recipeId} food={food} grams={grams} detail={t('1 serving')} entry={inMeal(food, grams)} onPress={() => add(food, grams, grams)} />;
              })}
              <Row style={{ gap: space.xl }}>
                {recipes.length ? (
                  <Tap onPress={() => setEditing(!editing)} aria-expanded={editing} style={{ minHeight: 44, justifyContent: 'center' }}>
                    <Body style={{ color: p.accentInk, fontWeight: '600', textDecorationLine: 'underline' }}>{t('Edit a recipe')}</Body>
                  </Tap>
                ) : null}
                <Tap onPress={() => router.push({ pathname: '/recipe/[id]', params: { id: 'new' } })} style={{ minHeight: 44, justifyContent: 'center' }}>
                  <Body style={{ color: p.accentInk, fontWeight: '600', textDecorationLine: 'underline' }}>{t('+ New recipe')}</Body>
                </Tap>
              </Row>
              {editing
                ? recipes.map((r) => (
                    <Tap key={r.recipeId} onPress={() => router.push({ pathname: '/recipe/[id]', params: { id: r.recipeId } })} style={{ minHeight: 44, justifyContent: 'center' }}>
                      <Body numberOfLines={1} style={{ textDecorationLine: 'underline' }}>{`${r.name} ›`}</Body>
                    </Tap>
                  ))
                : null}
            </>
          )}
        </View>
      )}

      {!searching || search.error || search.data?.products.length === 0 ? (
        <Fold title={t('Type the calories myself')}>
          <Field label={t('Name (optional)')} value={qa.name} onChangeText={(name) => setQa({ ...qa, name })} maxLength={200} />
          <Row style={{ alignItems: 'flex-start' }}>
            <View style={{ flex: 1 }}>
              <NumberField label="kcal" rules={LIMITS.quickKcal} value={qa.kcal} onChangeText={(kcal) => setQa({ ...qa, kcal })} />
            </View>
            <View style={{ flex: 1 }}>
              <NumberField label={t('Protein g')} rules={LIMITS.quickMacro} value={qa.protein} onChangeText={(protein) => setQa({ ...qa, protein })} />
            </View>
          </Row>
          <Row style={{ alignItems: 'flex-start' }}>
            <View style={{ flex: 1 }}>
              <NumberField label={t('Carbs g')} rules={LIMITS.quickMacro} value={qa.carbs} onChangeText={(carbs) => setQa({ ...qa, carbs })} />
            </View>
            <View style={{ flex: 1 }}>
              <NumberField label={t('Fat g')} rules={LIMITS.quickMacro} value={qa.fat} onChangeText={(fat) => setQa({ ...qa, fat })} />
            </View>
          </Row>
          {qaKcal === null ? <Body muted>{t('Enter the kcal to add.')}</Body> : null}
          <Button label={t('Add')} onPress={quickAdd} disabled={!qaValid} />
        </Fold>
      ) : null}
    </Screen>
  );
}
