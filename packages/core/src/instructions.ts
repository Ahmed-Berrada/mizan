import data from './data/instructions.json';
import type { Language } from './i18n';

/**
 * How to do an exercise, rewritten from free-exercise-db (public domain) in both languages. Each
 * line is an [English, French] pair, so both have the same steps. Variants take their movement's
 * sections and replace those that differ. Imported only by the screen that shows them.
 */

export interface Instructions {
  setup: string[];
  move: string[];
  breathe: string[];
  /** Common mistakes. */
  avoid: string[];
}

type Sections = Record<keyof Instructions, string[][]>;
const BASE = data.base as Record<string, Sections>;
const OF = data.of as unknown as Record<string, string | [string, Partial<Sections>]>;

export function instructionsFor(exerciseId: string, lang: Language): Instructions | null {
  const entry = OF[exerciseId];
  if (!entry) return null;
  const [movement, own] = typeof entry === 'string' ? [entry, {}] : entry;
  const sections = { ...BASE[movement]!, ...own };
  const at = lang === 'fr' ? 1 : 0;
  const read = (lines: string[][]) => lines.map((line) => line[at]!);
  return { setup: read(sections.setup), move: read(sections.move), breathe: read(sections.breathe), avoid: read(sections.avoid) };
}

/** The library's own English steps, for an exercise I haven't rewritten. A large file, read on demand. */
export async function originalSteps(exerciseId: string): Promise<string[] | null> {
  const all = (await import('./data/library-steps.json')).default as unknown as Record<string, string[]>;
  return all[exerciseId] ?? null;
}
