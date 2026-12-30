/** The questions Milon asks by notification, once a day each. */
export const QUESTIONS = ['breakfast', 'lunch', 'dinner', 'training'] as const;
export type Question = (typeof QUESTIONS)[number];

export interface QuestionSetting {
  on: boolean;
  /** "HH:MM" on the phone's clock. */
  time: string;
}

export const QUESTION_TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** What a paired phone may know of the notifications. */
export interface PushSettings {
  /** The server's public key, asked by the browser to subscribe. */
  key: string;
  zone: string;
  questions: Record<Question, QuestionSetting>;
  /** Where this phone is reached; null = it isn't. */
  address: string | null;
  /** The push service's answer when it refused the last question for this phone. */
  refused: number | null;
}
