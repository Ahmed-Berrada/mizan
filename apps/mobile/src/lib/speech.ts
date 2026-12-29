/**
 * The browser's own speech recognition, where there is one. It may send the sound to the maker of
 * the browser; nothing is recorded or kept here. On some iPhones it fails without a word, so
 * silence counts as a failure and the phone remembers it.
 */

interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

const NO_RESULT_MS = 6000;
/** A pause this long after words means the meal has been said. */
const PAUSE_MS = 3000;
/** How long `stop` may take to answer before the words heard are used anyway. */
const STOP_MS = 1500;

const recognition = (): (new () => Recognition) | undefined => {
  const scope = globalThis as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
  return scope.SpeechRecognition ?? scope.webkitSpeechRecognition;
};

export const speechAvailable = (): boolean => recognition() !== undefined;

/** Two things this phone remembers: that I was told where the sound goes, and that it failed. */
const flag = (name: string) => ({
  get: (): boolean => globalThis.localStorage?.getItem(name) === '1',
  set: (on: boolean): void => (on ? globalThis.localStorage?.setItem(name, '1') : globalThis.localStorage?.removeItem(name)),
});
export const speechTold = flag('mizan.speech.told');
export const speechFailed = flag('mizan.speech.failed');

export interface Listening {
  /** Enough: use what was heard. */
  stop: () => void;
  /** Forget it, without any answer. */
  cancel: () => void;
}

export function listen(lang: string, on: { words: (text: string) => void; done: (text: string) => void; fail: () => void }): Listening {
  let text = '';
  let over = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let session: Recognition | null = null;

  const end = (answer: boolean) => {
    if (over) return;
    over = true;
    clearTimeout(timer);
    try {
      session?.abort();
    } catch {
      // Already stopped.
    }
    if (!answer) return;
    if (text.trim()) on.done(text.trim());
    else on.fail();
  };
  const within = (ms: number, then: () => void) => {
    clearTimeout(timer);
    timer = setTimeout(then, ms);
  };
  const stop = () => {
    if (over) return;
    within(STOP_MS, () => end(true));
    try {
      session?.stop();
    } catch {
      end(true);
    }
  };

  try {
    const Speech = recognition();
    if (!Speech) throw new Error('no speech recognition');
    session = new Speech();
    session.lang = lang;
    session.continuous = true;
    session.interimResults = true;
    session.onresult = (event) => {
      text = Array.from(event.results, (r) => r[0]?.transcript.trim() ?? '').join(' ');
      if (!text.trim() || over) return;
      on.words(text.trim());
      within(PAUSE_MS, stop);
    };
    session.onerror = () => end(true);
    session.onend = () => end(true);
    within(NO_RESULT_MS, () => end(true));
    session.start();
  } catch {
    // Said after the caller has the handle.
    setTimeout(() => end(true), 0);
  }
  return { stop, cancel: () => end(false) };
}
