/**
 * Texts are written in English in the code; French comes from a dictionary keyed by the English
 * text. `t` is called while rendering or answering, never when a module loads.
 */
import { FR, WORDS } from './fr';

export type Language = 'en' | 'fr';

let source: () => Language = () => 'en';
const french = new Map<string, string>(Object.entries({ ...WORDS, ...FR }));

/** The app reads the phone's language; the server the one of the request. */
export const setLanguageSource = (read: () => Language): void => {
  source = read;
};
export const language = (): Language => source();
/** For numbers and dates. */
export const locale = (): string => (language() === 'fr' ? 'fr-FR' : 'en-GB');
/** A number inside a sentence: as it is in English, the French way in French. */
export const num = (value: number): string => (language() === 'fr' ? value.toLocaleString('fr-FR', { maximumFractionDigits: 6 }) : String(value));

export function addFrench(dictionary: Readonly<Record<string, string>>): void {
  for (const [en, fr] of Object.entries(dictionary)) french.set(en, fr);
}

type Values = Readonly<Record<string, string | number>>;
const fill = (text: string, values: Values) => text.replace(/\{(\w+)\}/g, (whole, name: string) => (name in values ? String(values[name]) : whole));

/** `t('Log set {n}', { n: 2 })`. A text missing from the dictionary stays in English. */
export function t(en: string, values: Values = {}): string {
  return fill(language() === 'fr' ? (french.get(en) ?? en) : en, values);
}

/** Singular or plural, with `{n}` in the text: French says "0 série", English "0 sets". */
export function tn(n: number, one: string, other: string, values: Values = {}): string {
  const single = language() === 'fr' ? Math.abs(n) < 2 : n === 1;
  return t(single ? one : other, { n, ...values });
}
