// Part of sw.js (see build-web.mjs): shows the questions sent by the server, and opens the page
// that takes the answer. The message only says which question and which day.
const ASKED = {
  breakfast: { en: 'What did you have for breakfast?', fr: 'Qu’as-tu mangé au petit-déjeuner ?' },
  lunch: { en: 'What did you have for lunch?', fr: 'Qu’as-tu mangé au déjeuner ?' },
  dinner: { en: 'What did you have for dinner?', fr: 'Qu’as-tu mangé au dîner ?' },
  training: { en: 'Are you training today?', fr: 'Tu t’entraînes aujourd’hui ?' },
};
const ASKED_MORE = { en: 'Tap to answer.', fr: 'Touche pour répondre.' };
/** How long an open page may take to say it shows the question. */
const PAGE_ANSWERS_MS = 2000;

self.addEventListener('push', (e) => {
  let message = null;
  try {
    message = e.data.json();
  } catch {
    // Shown all the same: a phone stops the messages of an app that receives some and shows nothing.
  }
  const lang = (self.navigator.language || '').toLowerCase().startsWith('fr') ? 'fr' : 'en';
  const known = message && Object.hasOwn(ASKED, message.question) && /^\d{4}-\d{2}-\d{2}$/.test(message.date);
  e.waitUntil(
    show(known ? message.question : null, known ? ASKED[message.question][lang] : 'Milon', {
      body: ASKED_MORE[lang],
      lang,
      icon: '/icons/icon-192.png',
      // One per day: under the same tag, a phone may replace yesterday's without a sound.
      tag: known ? `${message.question}-${message.date}` : 'milon',
      data: { url: known ? `/ask?question=${message.question}&date=${message.date}` : '/' },
    }),
  );
});

/** Yesterday's question, never answered, leaves the screen once today's is there. */
async function show(question, title, options) {
  await self.registration.showNotification(title, options);
  if (!question) return;
  const shown = await self.registration.getNotifications();
  for (const n of shown) if (n.tag.startsWith(`${question}-`) && n.tag !== options.tag) n.close();
}

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(openQuestion(e.notification.data?.url ?? '/'));
});

/** In the app already open, without reloading it: a session or a text being typed stays as it is. */
async function openQuestion(url) {
  const pages = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  const page = pages.find((c) => c.visibilityState === 'visible') ?? pages[0];
  if (page) {
    try {
      await page.focus();
      if (await shownBy(page, url)) return;
    } catch {
      // The phone didn't bring it to the front: open it instead.
    }
  }
  await self.clients.openWindow(url);
}

function shownBy(page, url) {
  return new Promise((resolve) => {
    const { port1, port2 } = new MessageChannel();
    const late = setTimeout(() => resolve(false), PAGE_ANSWERS_MS);
    port1.onmessage = () => {
      clearTimeout(late);
      resolve(true);
    };
    page.postMessage({ ask: url }, [port2]);
  });
}
