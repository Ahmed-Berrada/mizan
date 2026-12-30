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

test('answer the question of a notification', async ({ app, server }) => {
  // Tapped the next morning: the meal still goes to its own day.
  await app.goto(`${server.url}/ask?question=dinner&date=2026-03-28`);
  await expect(app.getByText('What did you have for dinner?')).toBeVisible();
  await app.getByRole('button', { name: 'Add foods' }).click();
  await app.getByLabel('Search foods').fill('granola');
  await app.getByRole('button', { name: 'Add Crunchy granola' }).click();
  await expect.poll(async () => (await events<FoodEntry & { date: string }>(app, server, 'food_entry')).map((e) => `${e.date} ${e.meal}`)).toEqual(['2026-03-28 dinner']);

  await app.goto(`${server.url}/ask?question=training&date=2026-03-28`);
  await app.getByRole('button', { name: 'Not today' }).click();
  await expect(app.getByText('No session today.')).toBeVisible();
  await expect(app.getByRole('tab', { name: /Today/ })).toBeVisible();
});

test('answer while the server is locked', async ({ app, server }) => {
  await server.restart();
  await app.goto(`${server.url}/ask?question=lunch&date=2026-03-28`);
  await expect(app.getByText('Server locked')).toBeVisible();
  await app.getByRole('button', { name: 'Nothing' }).click();
  await expect(app.getByText('Nothing added.')).toBeVisible();
});

test('turn on the notifications and choose a time', async ({ app, server }) => {
  // No browser of the tests can subscribe for real: its push service is the only part replaced.
  // The test server never sends anything (MIZAN_PUSH is off).
  await app.addInitScript(() => {
    const encode = (bytes: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    let subscription: object | null = null;
    const pushManager = {
      getSubscription: async () => subscription,
      subscribe: async () => {
        const pair = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])) as CryptoKeyPair;
        const keys = { p256dh: encode(await crypto.subtle.exportKey('raw', pair.publicKey)), auth: encode(crypto.getRandomValues(new Uint8Array(16)).buffer) };
        const endpoint = 'https://web.push.apple.com/made-up';
        return (subscription = { endpoint, toJSON: () => ({ endpoint, keys }), unsubscribe: async () => true });
      },
    };
    Object.defineProperty(navigator, 'serviceWorker', { value: { ready: Promise.resolve({ pushManager }), getRegistration: async () => ({ pushManager }), register: async () => undefined, addEventListener: () => undefined, removeEventListener: () => undefined } });
    Object.defineProperty(window, 'Notification', { value: { permission: 'granted', requestPermission: async () => 'granted' } });
  });
  await app.goto(`${server.url}/settings`);
  await app.getByRole('button', { name: 'Turn on notifications' }).click();
  await app.getByLabel('Time for Lunch').fill('12:15');
  await app.getByRole('switch', { name: 'Training' }).click();
  const saved = async () => {
    const token = await app.evaluate(() => localStorage.getItem('mizan.token'));
    const res = await app.request.get(`${server.url}/api/push`, { headers: { authorization: `Bearer ${token}` } });
    const { address, zone, questions } = (await res.json()) as { address: string; zone: string; questions: Record<string, unknown> };
    return { address, zone, lunch: questions.lunch, training: questions.training };
  };
  await expect.poll(saved).toEqual({ address: 'https://web.push.apple.com/made-up', zone: 'Europe/Paris', lunch: { on: true, time: '12:15' }, training: { on: false, time: '18:00' } });
});
