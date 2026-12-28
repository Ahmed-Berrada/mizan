import { currentFavourites, currentRecipes, localDate, mealForTime, recipeAsFood, servingGrams, usualFoods, type LoggedFood, type Meal } from '@mizan/core';
import { useQuery } from '@tanstack/react-query';
import { randomUUID } from 'expo-crypto';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';

import { ProductRow } from '@/components/ProductRow';
import { Paired } from '@/components/Paired';
import { Body, Button, Card, Field, Row, Screen, Section } from '@/components/ui';
import { useApi } from '@/lib/connection';
import { useEvents, useRecord } from '@/lib/useEvents';
import { space, usePalette } from '@/lib/theme';

/** Add food to a meal: search, recent foods, or quick add by numbers. */
export default function GuardedAddFood() {
  return (
    <Paired>
      <AddFood />
    </Paired>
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
    const t = setTimeout(() => setDebounced(q.trim()), 300);
    return () => clearTimeout(t);
  }, [q]);

  const search = useQuery({ queryKey: ['search', debounced], queryFn: () => api.search(debounced), enabled: debounced.length >= 2 });
  const { data: events = [] } = useEvents(['food_entry', 'food_entry_delete', 'recipe', 'recipe_delete', 'favourite']);
  const recipes = useMemo(() => currentRecipes(events), [events]);
  const favourites = useMemo(() => currentFavourites(events), [events]);
  const usual = useMemo(() => usualFoods(events, meal, localDate(new Date())), [events, meal]);

  // Recent distinct foods, most recent first, with the amount last used.
  const recent = useMemo(() => {
    const seen = new Map<string, { food: LoggedFood; grams: number }>();
    for (const e of [...events].sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))) {
      if (e.type !== 'food_entry') continue;
      const key = e.payload.food.code ?? `custom:${e.payload.food.name}`;
      if (!seen.has(key)) seen.set(key, { food: e.payload.food, grams: e.payload.grams });
      if (seen.size >= 15) break;
    }
    return [...seen.values()];
  }, [events]);

  const relog = async (food: LoggedFood, grams: number) => {
    await save({ type: 'food_entry', payload: { entryId: randomUUID(), date, meal, grams, food } });
    router.back();
  };

  // Quick add: just numbers, for restaurant meals or anything without data.
  const [qa, setQa] = useState({ name: '', kcal: '', protein: '', carbs: '', fat: '' });
  const num = (v: string) => (v.trim() === '' ? null : Number(v.replace(',', '.')));
  const qaKcal = num(qa.kcal);
  const quickAdd = async () => {
    if (qaKcal === null || qaKcal <= 0) return;
    // Stored as a pseudo-portion: per-100 g values stay within limits even for a 1,500 kcal meal.
    const grams = Math.max(100, Math.ceil(qaKcal / 500) * 100);
    const per100 = (v: number | null) => (v === null ? null : Math.round((v * 100 * 10) / grams) / 10);
    await relog(
      {
        code: null,
        name: qa.name.trim() || 'Quick add',
        brand: null,
        per100g: { kcal: per100(qaKcal) ?? 0, protein: per100(num(qa.protein)), carbs: per100(num(qa.carbs)), fat: per100(num(qa.fat)), fiber: null, sugars: null, satFat: null, salt: null },
        nova: null,
        score: null,
      },
      grams,
    );
  };

  const openProduct = (code: string) => router.push({ pathname: '/log/[code]', params: { code, meal, date } });

  return (
    <Screen>
      <Field label="Search foods" value={q} onChangeText={setQ} placeholder="skyr, banana, chicken breast…" />
      {search.data?.products.map((hit) => (
        <Pressable key={hit.product.code} onPress={() => openProduct(hit.product.code)}>
          <View pointerEvents="none">
            <ProductRow product={hit.product} health={hit.health} detail={hit.product.quantity ?? undefined} />
          </View>
        </Pressable>
      ))}
      {search.error ? <Body muted>Search needs the server; recent foods and quick add work offline.</Body> : null}

      {!debounced && favourites.length > 0 ? (
        <Section title="Favourites">
          <Card>
            {favourites.map(({ food, grams }) => (
              <Row key={`fav-${food.code ?? food.name}`} style={{ justifyContent: 'space-between', paddingVertical: 4 }}>
                <View style={{ flex: 1 }}>
                  <Body numberOfLines={1}>★ {food.name}</Body>
                  <Body muted>
                    {grams} g · {Math.round((food.per100g.kcal * grams) / 100)} kcal
                  </Body>
                </View>
                <Pressable onPress={() => relog(food, grams)} hitSlop={10} style={{ paddingHorizontal: space.sm }}>
                  <Body style={{ color: p.accent, fontWeight: '700', fontSize: 20 }}>+</Body>
                </Pressable>
              </Row>
            ))}
          </Card>
        </Section>
      ) : null}

      {!debounced && usual.length > 0 ? (
        <Section title={`Usual for ${meal}`}>
          <Card>
            {usual.map(({ food, grams }) => (
              <Row key={`${food.code ?? food.name}`} style={{ justifyContent: 'space-between', paddingVertical: 4 }}>
                <View style={{ flex: 1 }}>
                  <Body numberOfLines={1}>{food.name}</Body>
                  <Body muted>
                    {grams} g · {Math.round((food.per100g.kcal * grams) / 100)} kcal
                  </Body>
                </View>
                <Pressable onPress={() => relog(food, grams)} hitSlop={10} style={{ paddingHorizontal: space.sm }}>
                  <Body style={{ color: p.accent, fontWeight: '700', fontSize: 20 }}>+</Body>
                </Pressable>
              </Row>
            ))}
          </Card>
        </Section>
      ) : null}

      {!debounced && recent.length > 0 ? (
        <Section title="Recent">
          <Card>
            {recent.map(({ food, grams }) => (
              <Row key={`${food.code ?? food.name}`} style={{ justifyContent: 'space-between', paddingVertical: 4 }}>
                <Pressable style={{ flex: 1 }} onPress={() => (food.code ? openProduct(food.code) : relog(food, grams))}>
                  <Body numberOfLines={1}>{food.name}</Body>
                  <Body muted>
                    {grams} g · {Math.round((food.per100g.kcal * grams) / 100)} kcal
                  </Body>
                </Pressable>
                <Pressable onPress={() => relog(food, grams)} hitSlop={10} style={{ paddingHorizontal: space.sm }}>
                  <Body style={{ color: p.accent, fontWeight: '700', fontSize: 20 }}>+</Body>
                </Pressable>
              </Row>
            ))}
          </Card>
        </Section>
      ) : null}

      {!debounced ? (
        <Section title="Recipes">
          <Card>
            {recipes.map((r) => {
              const food = recipeAsFood(r);
              const grams = servingGrams(r);
              return (
                <Row key={r.recipeId} style={{ justifyContent: 'space-between', paddingVertical: 4 }}>
                  <Pressable style={{ flex: 1 }} onPress={() => router.push({ pathname: '/recipe/[id]', params: { id: r.recipeId } })}>
                    <Body numberOfLines={1}>{r.name}</Body>
                    <Body muted>
                      1 serving · {grams} g · {Math.round((food.per100g.kcal * grams) / 100)} kcal
                    </Body>
                  </Pressable>
                  <Pressable onPress={() => relog(food, grams)} hitSlop={10} style={{ paddingHorizontal: space.sm }}>
                    <Body style={{ color: p.accent, fontWeight: '700', fontSize: 20 }}>+</Body>
                  </Pressable>
                </Row>
              );
            })}
            <Pressable onPress={() => router.push({ pathname: '/recipe/[id]', params: { id: 'new' } })} style={{ paddingVertical: space.xs }}>
              <Body style={{ color: p.accent, fontWeight: '600' }}>+ New recipe</Body>
            </Pressable>
          </Card>
        </Section>
      ) : null}

      <Section title="Quick add">
        <Card>
          <Field label="Name (optional)" value={qa.name} onChangeText={(name) => setQa({ ...qa, name })} />
          <Row>
            <View style={{ flex: 1 }}>
              <Field label="kcal" value={qa.kcal} onChangeText={(kcal) => setQa({ ...qa, kcal })} keyboardType="decimal-pad" />
            </View>
            <View style={{ flex: 1 }}>
              <Field label="Protein g" value={qa.protein} onChangeText={(protein) => setQa({ ...qa, protein })} keyboardType="decimal-pad" />
            </View>
          </Row>
          <Row>
            <View style={{ flex: 1 }}>
              <Field label="Carbs g" value={qa.carbs} onChangeText={(carbs) => setQa({ ...qa, carbs })} keyboardType="decimal-pad" />
            </View>
            <View style={{ flex: 1 }}>
              <Field label="Fat g" value={qa.fat} onChangeText={(fat) => setQa({ ...qa, fat })} keyboardType="decimal-pad" />
            </View>
          </Row>
          <Button label="Add" onPress={quickAdd} disabled={qaKcal === null || !(qaKcal > 0) || qaKcal > 5000} />
        </Card>
      </Section>
    </Screen>
  );
}
