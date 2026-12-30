import { ApiError } from './api';
import { msg } from './i18n';
import type { SpeechProblem } from './speech';

/** Why dictation gave up. Passed to the add screen by name, and said there. */
export type DictationProblem = SpeechProblem | 'unavailable' | 'locked' | 'offline' | 'unread';

const TEXT: Record<DictationProblem, string> = {
  refused: msg('The microphone is blocked. Allow it for this site in the settings, then open Milon again.'),
  no_microphone: msg('The microphone didn’t start. Close the other apps that use it, then try again.'),
  dead: msg('The microphone is on but gives no sound. Close Milon completely, open it again, then try again.'),
  unavailable: msg('This device can’t record sound for Milon.'),
  locked: msg('The server is locked after a restart.'),
  offline: msg('Dictation needs the server, and it can’t be reached.'),
  unread: msg('The server couldn’t read what you said.'),
};

export function readingProblem(error: unknown): DictationProblem {
  if (error instanceof ApiError && error.locked) return 'locked';
  if (error instanceof ApiError && error.offline) return 'offline';
  return 'unread';
}

/** The sentence for a reason read from an address; null for none or an unknown one. */
export const dictationProblem = (why: string | undefined): string | null =>
  why && Object.prototype.hasOwnProperty.call(TEXT, why) ? TEXT[why as DictationProblem] : null;
