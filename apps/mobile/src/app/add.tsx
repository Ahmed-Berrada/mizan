import { currentFavourites, currentRecipes, foodKey, localDate, mealForTime, recipeAsFood, servingGrams, usualFoods, type LoggedFood, type Meal } from '@mizan/core';
import { useQuery } from '@tanstack/react-query';
import { randomUUID } from 'expo-crypto';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';

import { ProductRow } from '@/components/ProductRow';
import { Paired } from '@/components/Paired';
import { MealActions } from '@/components/MealActions';
import { NumberField } from '@/components/NumberField';
import { SearchStatus } from '@/components/SearchStatus';
import { Tap } from '@/components/Tap';
import { Body, Button, Card, Field, Row, Screen, Section } from '@/components/ui';
import { LIMITS } from '@/lib/limits';
import { notify } from '@/lib/notify';
import { checkNumber } from '@/lib/number';
import { asLastLogged, recentFoods, withoutShown } from '@/lib/recent';
import { useAction } from '@/lib/useAction';
import { useApi } from '@/lib/connection';
import { useEvents, useRecord } from '@/lib/useEvents';
import { space, usePalette } from '@/lib/theme';
import { msg, num, t } from '@/lib/i18n';
import { foodName } from '@/lib/names';

const USUAL_FOR: Record<Meal, string> = { breakfast: msg('Usual for breakfast'), lunch: msg('Usual for lunch'), dinner: msg('Usual for dinner'), snack: msg('Usual for snack') };

const PLUS = { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' } as const;

/** Add food to a meal: search, recent foods, or quick add by numbers. */
export default function GuardedAddFood() {
  return (
    <Paired>
      <AddFood />
    </Paired>
  );
}

/** One food: tap it to choose the amount, "+" to add it as shown. */
function FoodRow({ food, grams, starred, onOpen, onAdd }: { food: LoggedFood; grams: number; starred?: boolean; onOpen: () => void; onAdd: () => void }) {
  const p = usePalette();
  return (
    <Row style={{ justifyContent: 'space-between', paddingVertical: 4 }}>
      <Tap style={{ flex: 1 }} onPress={onOpen}>
        <Body numberOfLines={1}>{starred ? '★ ' : ''}{foodName(food.name)}</Body>
        <Body muted>
          {num(grams)} g · {Math.round((food.per100g.kcal * grams) / 100)} kcal
        </Body>
      </Tap>
      <Tap accessibilityLabel={t('Add {name}', { name: foodName(food.name) })} onPress={onAdd} style={PLUS}>
        <Body style={{ color: p.accent, fontWeight: '700', fontSize: 20 }}>+</Body>
      </Tap>
    </Row>
  );
}

function AddFood() {
  const params = useLocalSearchParams<{ meal?: Meal; date?: string }>();
  const meal = params.meal ?? mealForTime(new Date());
  const date = params.date ?? localDate(new Date());
  const api = useApi();
  const p = usePalette();
  const save = useRecord();
  const [q, setQ] = useState('');
  const [debounced, setDebounced] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(q.trim()), 300);
    return () => clearTimeout(timer);
  }, [q]);

  const search = useQuery({ queryKey: ['search', debounced], queryFn: () => api.search(debounced), enabled: debounced.length >= 2 });
  const { data: events = [] } = useEvents(['food_entry', 'food_entry_delete', 'recipe', 'recipe_delete', 'favourite']);
  const recipes = useMemo(() => currentRecipes(events), [events]);
  const logged = useMemo(() => recentFoods(events, Infinity), [events]);
  const favourites = useMemo(() => asLastLogged(currentFavourites(events), logged), [events, logged]);
  const usual = useMemo(() => asLastLogged(usualFoods(events, meal, localDate(new Date())), logged), [events, meal, logged]);

  // Each food once on this screen: favourites first, then what's usual here, then the rest.
  const usualShown = useMemo(() => withoutShown(usual, favourites), [usual, favourites]);
  const recent = useMemo(() => withoutShown(recentFoods(events), [...favourites, ...usual]), [events, favourites, usual]);

  // One entry at a time across every "+" on the screen.
  const { run } = useAction();
  const relog = (food: LoggedFood, grams: number) =>
    run(async () => {
      await save({ type: 'food_entry', payload: { entryId: randomUUID(), date, meal, grams, food } });
      notify(t('Saved'));
      router.back();
    });

  // Quick add: just numbers, for restaurant meals or anything without data.
  const [qa, setQa] = useState({ name: '', kcal: '', protein: '', carbs: '', fat: '' });
  const qaKcal = checkNumber(qa.kcal, LIMITS.quickKcal).value;
  const macros = [qa.protein, qa.carbs, qa.fat].map((typed) => checkNumber(typed, LIMITS.quickMacro));
  const qaValid = qaKcal !== null && macros.every((m) => m.error === null);
  const quickAdd = async () => {
    if (qaKcal === null || !qaValid) return;
    const [protein = null, carbs = null, fat = null] = macros.map((m) => m.value);
    // Stored as a pseudo-portion: per-100 g values stay within limits even for a 1,500 kcal meal.
    const grams = Math.max(100, Math.ceil(qaKcal / 500) * 100);
    const per100 = (v: number | null) => (v === null ? null : Math.round((v * 100 * 10) / grams) / 10);
    await relog(
      {
        code: null,
        name: qa.name.trim() || 'Quick add',
        brand: null,
        per100g: { kcal: per100(qaKcal) ?? 0, protein: per100(protein), carbs: per100(carbs), fat: per100(fat), fiber: null, sugars: null, satFat: null, salt: null },
        nova: null,
        score: null,
      },
      grams,
    );
  };

  const openProduct = (code: string) => router.push({ pathname: '/log/[code]', params: { code, meal, date } });

  return (
    <Screen>
      <Card style={{ paddingVertical: 0, paddingHorizontal: 0 }}>
        <MealActions meal={meal} date={date} only={['scan', 'mic']} />
      </Card>
      <Field label={t('Search foods')} value={q} onChangeText={setQ} placeholder={t('skyr, banana, chicken breast…')} />
      {search.data?.products.map((hit) => (
        <ProductRow
          key={hit.product.code}
          product={hit.product}
          health={hit.health}
          detail={hit.product.quantity ?? undefined}
          onPress={() => openProduct(hit.product.code)}
        />
      ))}
      <SearchStatus query={debounced} isFetching={search.isFetching} error={search.error} count={search.data?.products.length} onRetry={search.refetch} />
      {search.error ? <Body muted>{t('Recent foods and quick add work offline.')}</Body> : null}
      {search.data?.products.length === 0 ? <Body muted>{t('Use Quick add below to log it by its numbers.')}</Body> : null}

      {debounced.length < 2 && favourites.length > 0 ? (
        <Section title={t('Favourites')}>
          <Card>
            {favourites.map(({ food, grams }) => (
              <FoodRow key={foodKey(food)} food={food} grams={grams} starred onOpen={() => (food.code ? openProduct(food.code) : relog(food, grams))} onAdd={() => relog(food, grams)} />
            ))}
          </Card>
        </Section>
      ) : null}

      {debounced.length < 2 && usualShown.length > 0 ? (
        <Section title={t(USUAL_FOR[meal])}>
          <Card>
            {usualShown.map(({ food, grams }) => (
              <FoodRow key={foodKey(food)} food={food} grams={grams} onOpen={() => (food.code ? openProduct(food.code) : relog(food, grams))} onAdd={() => relog(food, grams)} />
            ))}
          </Card>
        </Section>
      ) : null}

      {debounced.length < 2 && recent.length > 0 ? (
        <Section title={t('Recent')}>
          <Card>
            {recent.map(({ food, grams }) => (
              <FoodRow key={foodKey(food)} food={food} grams={grams} onOpen={() => (food.code ? openProduct(food.code) : relog(food, grams))} onAdd={() => relog(food, grams)} />
            ))}
          </Card>
        </Section>
      ) : null}

      {debounced.length < 2 ? (
        <Section title={t('Recipes')}>
          <Card>
            {recipes.map((r) => {
              const food = recipeAsFood(r);
              const grams = servingGrams(r);
              return (
                <Row key={r.recipeId} style={{ justifyContent: 'space-between', paddingVertical: 4 }}>
                  <Tap style={{ flex: 1 }} onPress={() => router.push({ pathname: '/recipe/[id]', params: { id: r.recipeId } })}>
                    <Body numberOfLines={1}>{r.name}</Body>
                    <Body muted>
                      {t('1 serving · {g} g · {kcal} kcal', { g: num(grams), kcal: Math.round((food.per100g.kcal * grams) / 100) })}
                    </Body>
                  </Tap>
                  <Tap accessibilityLabel={t('Add {name}', { name: food.name })} onPress={() => relog(food, grams)} style={PLUS}>
                    <Body style={{ color: p.accent, fontWeight: '700', fontSize: 20 }}>+</Body>
                  </Tap>
                </Row>
              );
            })}
            <Tap onPress={() => router.push({ pathname: '/recipe/[id]', params: { id: 'new' } })} style={{ paddingVertical: space.xs }}>
              <Body style={{ color: p.accent, fontWeight: '600' }}>{t('+ New recipe')}</Body>
            </Tap>
          </Card>
        </Section>
      ) : null}

      <Section title={t('Quick add')}>
        <Card>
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
        </Card>
      </Section>
    </Screen>
  );
}
