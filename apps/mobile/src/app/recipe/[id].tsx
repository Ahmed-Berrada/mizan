import { currentRecipes, recipeAsFood, recipeWeight, type LoggedFood, type Recipe } from '@mizan/core';
import { useQuery } from '@tanstack/react-query';
import { randomUUID } from 'expo-crypto';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';

import { Paired } from '@/components/Paired';
import { Body, Button, Card, Field, Row, Screen, Section } from '@/components/ui';
import { useApi } from '@/lib/connection';
import { toLoggedFood } from '@/lib/food';
import { useEvents, useRecord } from '@/lib/useEvents';
import { usePalette } from '@/lib/theme';

export default function GuardedRecipeScreen() {
  return (
    <Paired>
      <RecipeScreen />
    </Paired>
  );
}

function RecipeScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: events = [] } = useEvents(['recipe', 'recipe_delete']);
  const existing = useMemo(() => currentRecipes(events).find((r) => r.recipeId === id) ?? null, [events, id]);
  return <RecipeForm key={existing ? JSON.stringify(existing) : id} existing={existing} />;
}

/** Search the food database and return a food snapshot for an ingredient. */
function IngredientSearch({ onPick }: { onPick: (food: LoggedFood) => void }) {
  const api = useApi();
  const [q, setQ] = useState('');
  const [debounced, setDebounced] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setDebounced(q.trim()), 300);
    return () => clearTimeout(t);
  }, [q]);
  const { data } = useQuery({ queryKey: ['search', debounced], queryFn: () => api.search(debounced), enabled: debounced.length >= 2 });

  const pick = async (code: string) => {
    const food = toLoggedFood(await api.product(code));
    if (food) onPick(food);
  };

  return (
    <Card>
      <Field label="Add an ingredient" value={q} onChangeText={setQ} placeholder="riz basmati, poulet, huile d’olive…" autoFocus />
      {data?.products.map((hit) => (
        <Pressable key={hit.product.code} onPress={() => void pick(hit.product.code)} style={{ paddingVertical: 6 }}>
          <Body numberOfLines={1}>{hit.product.name}</Body>
          <Body muted>
            {hit.product.brand ?? ''} · {hit.product.per100g.kcal ?? '?'} kcal/100 g
          </Body>
        </Pressable>
      ))}
    </Card>
  );
}

function RecipeForm({ existing }: { existing: Recipe | null }) {
  const p = usePalette();
  const save = useRecord();
  const [name, setName] = useState(existing?.name ?? '');
  const [servings, setServings] = useState(String(existing?.servings ?? 4));
  const [cooked, setCooked] = useState(existing?.cookedWeightG ? String(existing.cookedWeightG) : '');
  const [ingredients, setIngredients] = useState(existing?.ingredients ?? []);
  const [adding, setAdding] = useState(false);

  const draft: Recipe | null =
    ingredients.length > 0 && Number(servings) >= 1
      ? {
          recipeId: existing?.recipeId ?? 'draft',
          name: name.trim() || 'Recipe',
          ingredients,
          cookedWeightG: cooked.trim() ? Number(cooked.replace(',', '.')) : null,
          servings: Math.round(Number(servings)),
        }
      : null;
  const preview = draft ? recipeAsFood(draft) : null;
  const portion = draft ? Math.round(recipeWeight(draft) / draft.servings) : null;
  const valid =
    draft !== null &&
    name.trim().length > 0 &&
    Number.isInteger(Number(servings)) &&
    Number(servings) <= 50 &&
    ingredients.every((i) => i.grams > 0 && i.grams <= 5000) &&
    (draft.cookedWeightG === null || (draft.cookedWeightG > 0 && draft.cookedWeightG <= 20_000));

  return (
    <Screen>
      <Field label="Recipe name" value={name} onChangeText={setName} placeholder="Poulet riz, chili, overnight oats…" />
      <Row>
        <View style={{ flex: 1 }}>
          <Field label="Servings" value={servings} onChangeText={setServings} keyboardType="number-pad" />
        </View>
        <View style={{ flex: 1.4 }}>
          <Field label="Cooked weight g (optional)" value={cooked} onChangeText={setCooked} keyboardType="decimal-pad" />
        </View>
      </Row>
      <Body muted>Weigh the finished pot for precision: cooking changes the weight, not the calories.</Body>

      <Section title="Ingredients (raw weights)">
        <Card>
          {ingredients.map((ing, i) => (
            <Row key={`${ing.food.code ?? ing.food.name}-${i}`} style={{ justifyContent: 'space-between' }}>
              <View style={{ flex: 1 }}>
                <Body numberOfLines={1}>{ing.food.name}</Body>
                <Body muted>{Math.round((ing.food.per100g.kcal * ing.grams) / 100)} kcal</Body>
              </View>
              <View style={{ width: 90 }}>
                <Field
                  label="g"
                  value={String(ing.grams)}
                  keyboardType="decimal-pad"
                  onChangeText={(v) => setIngredients(ingredients.map((x, j) => (j === i ? { ...x, grams: Number(v.replace(',', '.')) || 0 } : x)))}
                />
              </View>
              <Pressable onPress={() => setIngredients(ingredients.filter((_, j) => j !== i))} hitSlop={10}>
                <Body style={{ color: p.danger }}>✕</Body>
              </Pressable>
            </Row>
          ))}
          {ingredients.length === 0 ? <Body muted>No ingredients yet.</Body> : null}
        </Card>
      </Section>

      {adding ? (
        <IngredientSearch
          onPick={(food) => {
            setIngredients([...ingredients, { food, grams: 100 }]);
            setAdding(false);
          }}
        />
      ) : (
        <Button label="Add ingredient" kind="secondary" onPress={() => setAdding(true)} />
      )}

      {preview && portion ? (
        <Card>
          <Body style={{ fontWeight: '600' }}>
            Per serving ({portion} g): {Math.round((preview.per100g.kcal * portion) / 100)} kcal · P{' '}
            {Math.round(((preview.per100g.protein ?? 0) * portion) / 100)} g
          </Body>
          <Body muted>
            Per 100 g: {preview.per100g.kcal} kcal · P {preview.per100g.protein ?? '—'} · C {preview.per100g.carbs ?? '—'} · F{' '}
            {preview.per100g.fat ?? '—'}
          </Body>
        </Card>
      ) : null}

      <Button
        label="Save recipe"
        disabled={!valid}
        onPress={async () => {
          if (!draft) return;
          await save({ type: 'recipe', payload: { ...draft, recipeId: existing?.recipeId ?? randomUUID() } });
          router.back();
        }}
      />
      {existing ? (
        <Button
          label="Delete recipe"
          kind="danger"
          onPress={async () => {
            await save({ type: 'recipe_delete', payload: { recipeId: existing.recipeId } });
            router.back();
          }}
        />
      ) : null}
    </Screen>
  );
}
