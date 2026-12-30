import { events, expect, PASSPHRASE, test } from './fixtures';

interface FoodEntry {
  meal: string;
  grams: number;
  food: { name: string };
}

/**
 * A button ignores a second press for 400 ms after its action (apps/mobile/src/lib/lock.ts), and
 * nothing on screen says when that ends. A person is slower than that; the test isn't.
 */
const PRESS_COOLDOWN_MS = 500;
/** The server refuses every passphrase for one second after a first wrong one (apps/server/src/vault.ts). */
const FIRST_LOCKOUT_MS = 1100;

const eaten = (entries: FoodEntry[]) => entries.map((e) => `${e.meal}: ${e.food.name}, ${e.grams} g`).sort();

test('add a food to a meal', async ({ app, server }) => {
  await app.goto(`${server.url}/add?meal=lunch`);
  await app.getByLabel('Search foods').fill('granola');
  await app.getByRole('button', { name: 'Add Crunchy granola' }).click();
  await expect(app.getByRole('button', { name: /^Crunchy granola, added/ })).toBeVisible();
  await expect.poll(async () => eaten(await events(app, server, 'food_entry'))).toEqual(['lunch: Crunchy granola, 100 g']);
});

test('dictate a meal', async ({ app, server }) => {
  // The reader of speech is the only part replaced: the sentence below is what it "heard". The
  // journey goes through the microphone button, not through any text field.
  let soundBytes = 0;
  await app.route('**/api/speech', (route) => {
    soundBytes = route.request().postDataBuffer()?.length ?? 0;
    return route.fulfill({ json: { text: '200 g of chicken, a banana and two eggs' } });
  });
  await app.goto(`${server.url}/voice?meal=dinner`);
  await app.getByRole('button', { name: 'Start speaking' }).click();
  await expect(app.getByRole('button', { name: 'Stop listening' })).toBeVisible();
  // Long enough for the made-up microphone to beep once; nothing on screen says it has.
  await app.waitForTimeout(1500);
  await app.getByRole('button', { name: 'Stop listening' }).click();
  await app.getByRole('button', { name: 'Add 3 foods to Dinner' }).click();
  await expect
    .poll(async () => eaten(await events(app, server, 'food_entry')))
    .toEqual(['dinner: Bananas, raw, 120 g', 'dinner: Chicken breast, cooked, 200 g', 'dinner: Egg, whole, raw, 120 g']);
  expect(soundBytes).toBeGreaterThan(0);
});

test('start a session and log a set', async ({ app, server }) => {
  await app.getByRole('tab', { name: /Train/ }).click();
  await app.getByRole('button', { name: 'Add the upper/lower programme' }).click();
  // All four routines in, then a pause: "Start" takes the place of the button just pressed.
  await expect(app.getByRole('button', { name: 'Start Lower B' })).toBeVisible();
  await app.waitForTimeout(PRESS_COOLDOWN_MS);
  await app.getByRole('button', { name: 'Start Upper A' }).click();
  const exercise = 'Barbell Bench Press - Medium Grip';
  await app.getByRole('textbox', { name: `Kilos, set 1, ${exercise}` }).fill('60');
  await app.getByRole('textbox', { name: `Reps, set 1, ${exercise}` }).fill('8');
  await app.getByRole('button', { name: new RegExp(`^Log set 1, ${exercise}`) }).click();
  await expect(app.getByRole('button', { name: new RegExp(`^Untick set 1, ${exercise}`) })).toBeVisible();
  await expect
    .poll(async () => (await events<{ weightKg: number; reps: number }>(app, server, 'workout_set')).map((s) => `${s.weightKg} × ${s.reps}`))
    .toEqual(['60 × 8']);
});

test('unlock after a server restart', async ({ app, server }) => {
  const unlocked = async () => ((await (await app.request.get(`${server.url}/api/status`)).json()) as { unlocked: boolean }).unlocked;
  await server.restart();
  expect(await unlocked()).toBe(false);

  await app.goto(`${server.url}/add?meal=lunch`);
  await app.getByLabel('Search foods').fill('granola');
  await expect(app.getByText('The server is locked after a restart.')).toBeVisible();
  await app.getByRole('button', { name: 'Unlock' }).click();

  await app.getByLabel('Passphrase').fill('not the right passphrase');
  await app.getByRole('button', { name: 'Unlock' }).click();
  await expect(app.getByText('Wrong passphrase.')).toBeVisible();
  expect(await unlocked()).toBe(false);

  await app.getByLabel('Passphrase').fill(PASSPHRASE);
  await app.waitForTimeout(FIRST_LOCKOUT_MS);
  await app.getByRole('button', { name: 'Unlock' }).click();
  // Back where I was, and the search now answers.
  await expect(app.getByRole('button', { name: 'Add Crunchy granola' })).toBeVisible();
  expect(await unlocked()).toBe(true);
});
