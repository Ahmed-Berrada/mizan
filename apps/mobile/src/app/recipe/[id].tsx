import { currentRecipes, isEmptyRecipe, recipeAsFood, recipeWeight, type LoggedFood, type Recipe, recipeProblem } from '@mizan/core';
import { useQuery } from '@tanstack/react-query';
import { randomUUID } from 'expo-crypto';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';

import { EntryKcal } from '@/components/EntryKcal';
import { Paired } from '@/components/Paired';
import { NumberField } from '@/components/NumberField';
import { SearchStatus } from '@/components/SearchStatus';
import { Tap } from '@/components/Tap';
import { Body, Button, Card, Field, Row, Screen, Section, Spinner } from '@/components/ui';
import { confirm } from '@/lib/confirm';
import { LIMITS } from '@/lib/limits';
import { notify } from '@/lib/notify';
import { checkNumber } from '@/lib/number';
import { useApi } from '@/lib/connection';
import { toLoggedFood } from '@/lib/food';
import { useEvents, useRecord } from '@/lib/useEvents';
import { usePalette } from '@/lib/theme';
import { num, t } from '@/lib/i18n';

export default function GuardedRecipeScreen() {
  return (
    <Paired>
      <RecipeScreen />
    </Paired>
  );
}

function RecipeScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: events = [], isPending } = useEvents(['recipe', 'recipe_delete']);
  const existing = useMemo(() => currentRecipes(events).find((r) => r.recipeId === id) ?? null, [events, id]);
  if (isPending && id !== 'new') return <Screen><Spinner label={t('Loading')} /></Screen>;
  return <RecipeForm key={existing ? JSON.stringify(existing) : id} existing={existing} />;
}

/** Search the food database and return a food snapshot for an ingredient. */
function IngredientSearch({ onPick, onCancel }: { onPick: (food: LoggedFood) => void; onCancel: () => void }) {
  const api = useApi();
  const [q, setQ] = useState('');
  const [debounced, setDebounced] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(q.trim()), 300);
    return () => clearTimeout(timer);
  }, [q]);
  const { data, isFetching, error, refetch } = useQuery({ queryKey: ['search', debounced], queryFn: () => api.search(debounced), enabled: debounced.length >= 2 });

  const pick = async (code: string) => {
    const food = toLoggedFood(await api.product(code));
    if (food) onPick(food);
    else notify(t('This product has no usable energy value.'), 'error');
  };

  return (
    <Card>
      <Field label={t('Add an ingredient')} value={q} onChangeText={setQ} placeholder={t('riz basmati, poulet, huile d’olive…')} autoFocus />
      {data?.products.map((hit) => (
        <Tap key={hit.product.code} onPress={() => pick(hit.product.code)} style={{ paddingVertical: 6 }}>
          <Body numberOfLines={1}>{hit.product.name}</Body>
          <Body muted>
            {[hit.product.brand, hit.kcal === null ? t('calories unknown') : t('{kcal} kcal/100 g', { kcal: num(hit.kcal) })].filter(Boolean).join(' · ')}
          </Body>
        </Tap>
      ))}
      <SearchStatus query={debounced} isFetching={isFetching} error={error} count={data?.products.length} onRetry={refetch} />
      <Button label={t('Cancel')} kind="secondary" onPress={onCancel} />
    </Card>
  );
}

function RecipeForm({ existing }: { existing: Recipe | null }) {
  const p = usePalette();
  const save = useRecord();
  const [name, setName] = useState(existing?.name ?? '');
  const [servings, setServings] = useState(num(existing?.servings ?? 4));
  const [cooked, setCooked] = useState(existing?.cookedWeightG ? num(existing.cookedWeightG) : '');
  // Weights stay as typed until saving. `key` keeps each field's state when a row is removed.
  const [rows, setRows] = useState(() =>
    (existing?.ingredients ?? []).map((i) => ({ key: randomUUID(), food: i.food, grams: num(i.grams) })),
  );
  const [adding, setAdding] = useState(false);

  const servingCount = checkNumber(servings, LIMITS.servings).value;
  const cookedCheck = checkNumber(cooked, LIMITS.cookedWeight);
  const weights = rows.map((r) => checkNumber(r.grams, LIMITS.grams).value);
  const ingredients = rows.flatMap((r, i) => {
    const grams = weights[i];
    return grams != null ? [{ food: r.food, grams }] : [];
  });

  const draft: Recipe | null =
    ingredients.length > 0 && ingredients.length === rows.length && servingCount !== null && cookedCheck.error === null
      ? {
          recipeId: existing?.recipeId ?? 'draft',
          name: name.trim() || t('Recipe'),
          ingredients,
          cookedWeightG: cookedCheck.value,
          servings: servingCount,
        }
      : null;
  const preview = draft ? recipeAsFood(draft) : null;
  const portion = draft ? Math.round(recipeWeight(draft) / draft.servings) : null;
  const problem = draft ? recipeProblem(draft) : null;
  const missing = !name.trim()
    ? t('Give the recipe a name.')
    : rows.length === 0
      ? t('Add at least one ingredient.')
      : !draft
        ? t('Fix the fields shown in red.')
        : problem;
  const valid = draft !== null && missing === null;

  return (
    <Screen>
      <Field label={t('Recipe name')} maxLength={100} value={name} onChangeText={setName} placeholder={t('Poulet riz, chili, overnight oats…')} />
      <Row style={{ alignItems: 'flex-start' }}>
        <View style={{ flex: 1 }}>
          <NumberField label={t('Servings')} rules={LIMITS.servings} value={servings} onChangeText={setServings} />
        </View>
        <View style={{ flex: 1.4 }}>
          <NumberField label={t('Cooked weight g (optional)')} rules={LIMITS.cookedWeight} value={cooked} onChangeText={setCooked} />
        </View>
      </Row>
      <Body muted>{t('Weigh the finished pot for precision: cooking changes the weight, not the calories.')}</Body>

      <Section title={t('Ingredients (raw weights)')}>
        <Card>
          {rows.map((row, i) => (
            <Row key={row.key} style={{ justifyContent: 'space-between' }}>
              <View style={{ flex: 1 }}>
                <Body numberOfLines={1}>{row.food.name}</Body>
                {weights[i] != null ? <EntryKcal entry={{ grams: weights[i], food: row.food }} style={{ color: p.muted }} /> : <Body muted>—</Body>}
              </View>
              <View style={{ width: 100 }}>
                <NumberField
                  label="g"
                  accessibilityLabel={t('Grams of {name}', { name: row.food.name })}
                  rules={LIMITS.grams}
                  value={row.grams}
                  onChangeText={(grams) => setRows(rows.map((x) => (x.key === row.key ? { ...x, grams } : x)))}
                />
              </View>
              <Tap accessibilityLabel={t('Remove {name}', { name: row.food.name })} onPress={() => setRows(rows.filter((x) => x.key !== row.key))} hitSlop={10}>
                <Body style={{ color: p.danger }}>✕</Body>
              </Tap>
            </Row>
          ))}
          {rows.length === 0 ? <Body muted>{t('No ingredients yet.')}</Body> : null}
        </Card>
      </Section>

      {adding ? (
        <IngredientSearch
          onCancel={() => setAdding(false)}
          onPick={(food) => {
            setRows([...rows, { key: randomUUID(), food, grams: '100' }]);
            setAdding(false);
          }}
        />
      ) : rows.length >= 50 ? (
        <Body muted>{t('A recipe holds 50 ingredients at most.')}</Body>
      ) : (
        <Button label={t('Add ingredient')} kind="secondary" onPress={() => setAdding(true)} />
      )}

      {draft && isEmptyRecipe(draft) ? (
        <Card>
          <Body muted>{t('calories unknown')}</Body>
        </Card>
      ) : preview && portion ? (
        <Card>
          <Body style={{ fontWeight: '600' }}>
            {t('Per serving ({portion} g): {kcal} kcal · P {protein} g', {
              portion,
              kcal: Math.round((preview.per100g.kcal * portion) / 100),
              protein: Math.round(((preview.per100g.protein ?? 0) * portion) / 100),
            })}
          </Body>
          <Body muted>
            {t('Per 100 g: {kcal} kcal · P {protein} · C {carbs} · F {fat}', {
              kcal: num(preview.per100g.kcal ?? '—'),
              protein: num(preview.per100g.protein ?? '—'),
              carbs: num(preview.per100g.carbs ?? '—'),
              fat: num(preview.per100g.fat ?? '—'),
            })}
          </Body>
        </Card>
      ) : null}

      {missing ? <Body muted>{missing}</Body> : null}
      <Button
        label={t('Save recipe')}
        disabled={!valid}
        onPress={async () => {
          if (!draft) return;
          await save({ type: 'recipe', payload: { ...draft, name: name.trim(), recipeId: existing?.recipeId ?? randomUUID() } });
          notify(t('Saved'));
          router.back();
        }}
      />
      {existing ? (
        <Button
          label={t('Delete recipe')}
          kind="danger"
          onPress={async () => {
            if (!(await confirm(t('Delete recipe?'), t('“{name}” will be removed. Journal entries made from it stay.', { name: existing.name }), t('Delete')))) return;
            await save({ type: 'recipe_delete', payload: { recipeId: existing.recipeId } });
            router.back();
          }}
        />
      ) : null}
    </Screen>
  );
}
