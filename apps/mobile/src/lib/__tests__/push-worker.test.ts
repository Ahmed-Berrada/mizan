declare const __dirname: string;

/** The part of sw.js that shows the questions, run with a made-up phone. */
const code = jest.requireActual<{ readFileSync: (path: string, encoding: 'utf8') => string }>('node:fs').readFileSync(`${__dirname}/../../../scripts/push-worker.js`, 'utf8');

type Handler = (e: object) => void;
interface Page {
  visibilityState: string;
  focus: jest.Mock;
  postMessage: jest.Mock;
}

function worker(language = 'en-GB', pages: Page[] = [], shown: { tag: string; close: jest.Mock }[] = []) {
  const handlers: Record<string, Handler> = {};
  const showNotification = jest.fn(async (_title: string, _options: { body: string; tag: string; data: { url: string } }) => undefined);
  const openWindow = jest.fn(async (_url: string) => null);
  const self = {
    navigator: { language },
    registration: { showNotification, getNotifications: async () => shown },
    clients: { matchAll: async () => pages, openWindow },
    addEventListener: (name: string, handler: Handler) => (handlers[name] = handler),
  };
  new Function('self', 'MessageChannel', code)(self, Channel);
  const send = async (name: string, event: object) => {
    let work: unknown;
    handlers[name]!({ ...event, waitUntil: (p: unknown) => (work = p) });
    await work;
  };
  return {
    showNotification,
    openWindow,
    push: (message: unknown) => send('push', { data: { json: () => (typeof message === 'string' ? JSON.parse(message) : message) } }),
    tap: async (url: string) => {
      const close = jest.fn();
      await send('notificationclick', { notification: { close, data: { url } } });
      expect(close).toHaveBeenCalled();
    },
  };
}

/** Both ends in the same process: what one posts, the other receives. */
class Channel {
  port1: { onmessage?: () => void } = {};
  port2 = { postMessage: () => this.port1.onmessage?.() };
}

const page = (visibilityState = 'hidden', shows = true): Page => ({
  visibilityState,
  focus: jest.fn(async () => undefined),
  postMessage: jest.fn((_message: unknown, [port]: { postMessage: () => void }[]) => {
    if (shows) port!.postMessage();
  }),
});

const LUNCH = '/ask?question=lunch&date=2026-12-30';

afterEach(() => jest.useRealTimers());

it.each([
  ['en-GB', 'What did you have for lunch?', 'Tap to answer.'],
  ['fr-FR', 'Qu’as-tu mangé au déjeuner\u00a0?', 'Touche pour répondre.'],
])('shows the question in the language of the phone (%s)', async (language, title, body) => {
  const w = worker(language);
  await w.push({ question: 'lunch', date: '2026-12-30' });
  expect(w.showNotification).toHaveBeenCalledWith(title, expect.objectContaining({ body, tag: 'lunch-2026-12-30', data: { url: LUNCH } }));
});

it('takes away the same question of the day before, and nothing else', async () => {
  const [yesterday, today, dinner] = ['lunch-2026-12-29', 'lunch-2026-12-30', 'dinner-2026-12-29'].map((tag) => ({ tag, close: jest.fn() }));
  const w = worker('en-GB', [], [yesterday!, today!, dinner!]);
  await w.push({ question: 'lunch', date: '2026-12-30' });
  expect(yesterday!.close).toHaveBeenCalled();
  expect(today!.close).not.toHaveBeenCalled();
  expect(dinner!.close).not.toHaveBeenCalled();
});

it.each([['not json'], [{ question: 'constructor', date: '2026-12-30' }], [{ question: 'lunch', date: '&x=1' }], [null]])('always shows something, whatever it receives (%p)', async (message) => {
  const w = worker();
  await w.push(message);
  expect(w.showNotification).toHaveBeenCalledWith('Milon', expect.objectContaining({ data: { url: '/' } }));
});

it('a tap goes to the page already open, the visible one first, without opening another', async () => {
  const [hidden, visible] = [page(), page('visible')];
  const w = worker('en', [hidden, visible]);
  await w.tap(LUNCH);
  expect(visible.focus).toHaveBeenCalled();
  expect(visible.postMessage).toHaveBeenCalledWith({ ask: LUNCH }, expect.anything());
  expect(hidden.focus).not.toHaveBeenCalled();
  expect(w.openWindow).not.toHaveBeenCalled();
});

it('a tap opens the question when the app is closed', async () => {
  const w = worker();
  await w.tap(LUNCH);
  expect(w.openWindow).toHaveBeenCalledWith(LUNCH);
});

it('opens it too when the open page can’t come to the front, or never says it shows it', async () => {
  const stuck = page();
  stuck.focus.mockRejectedValue(new Error('not allowed'));
  const w = worker('en', [stuck]);
  await w.tap(LUNCH);
  expect(w.openWindow).toHaveBeenCalledWith(LUNCH);

  jest.useFakeTimers();
  const silent = worker('en', [page('visible', false)]);
  const tapped = silent.tap(LUNCH);
  await jest.advanceTimersByTimeAsync(2000);
  await tapped;
  expect(silent.openWindow).toHaveBeenCalledWith(LUNCH);
});

it('says the same as the page it opens', () => {
  const { FR_PUSH } = jest.requireActual<{ FR_PUSH: Record<string, string> }>('../fr.push');
  const asked = [...code.matchAll(/en: '([^']+\?)', fr: '([^']+)'/g)].map(([, en, fr]) => [en, fr]);
  expect(asked).toHaveLength(4);
  for (const [en, fr] of asked) expect(FR_PUSH[en!]).toBe(fr);
});
