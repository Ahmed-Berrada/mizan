import { randomUUID } from 'node:crypto';

import { events, expect, test } from './fixtures';

interface FoodEntry {
  entryId: string;
  grams: number;
  food: { name: string; per100g: { kcal: number } };
}

test('repair a food kept at 0 kcal, only once asked to', async ({ app, server }) => {
  // What an older version of the app logged from an empty label.
  const token = await app.evaluate(() => localStorage.getItem('mizan.token'));
  const now = new Date();
  const date = await app.evaluate(() => new Date().toLocaleDateString('sv-SE'));
  const none = { kcal: 0, protein: 0, carbs: 0, fat: 0, fiber: null, sugars: null, satFat: null, salt: null };
  const food = { code: '2000000000017', name: 'Crunchy granola', brand: 'Test Farm', per100g: none, nova: null, score: null };
  const entry = (more: object, i: number) => ({ id: randomUUID(), occurredAt: new Date(now.getTime() - 60_000 + i).toISOString(), type: 'food_entry', payload: { entryId: randomUUID(), date, meal: 'lunch', grams: 50, food: { ...food, ...more } } });
  const sent = await app.request.post(`${server.url}/api/events`, { headers: { authorization: `Bearer ${token}` }, data: { events: [entry({}, 0), entry({ code: null, name: 'Mineral water', brand: null }, 1)] } });
  expect(sent.ok()).toBe(true);
  const kcal = async () => [...new Map((await events<FoodEntry>(app, server, 'food_entry')).map((e) => [e.entryId, `${e.food.name}, ${e.grams} g, ${e.food.per100g.kcal}`])).values()].sort();

  await app.goto(server.url);
  await expect(app.getByText('1 food was counted as 0 kcal because its label was empty.')).toBeVisible();
  await expect(app.getByText('calories unknown')).toHaveCount(1);
  expect(await kcal()).toEqual(['Crunchy granola, 50 g, 0', 'Mineral water, 50 g, 0']);

  await app.getByRole('button', { name: 'Put the real values' }).click();
  await expect(app.getByRole('button', { name: 'Put the real values' })).toHaveCount(0);
  await expect.poll(kcal).toEqual(['Crunchy granola, 50 g, 450', 'Mineral water, 50 g, 0']);
});
