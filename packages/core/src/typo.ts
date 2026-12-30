import { foodWords, genderless } from './spoken';

/** Shorter words have too many neighbours that are other foods: "lieu", "lien". */
const MIN_LETTERS = 5;
const LETTERS = 'abcdefghijklmnopqrstuvwxyz';

const canHaveTypo = (word: string): boolean => word.length >= MIN_LETTERS && /^[a-z]+$/.test(word);

/** Every spelling one slip away from a word: a letter missing, added, changed, or two swapped. */
export function oneSlipAway(word: string): string[] {
  if (!canHaveTypo(word)) return [];
  const out = new Set<string>();
  for (let i = 0; i <= word.length; i++) {
    const [start, end] = [word.slice(0, i), word.slice(i)];
    if (end) out.add(start + end.slice(1));
    if (end.length > 1) out.add(start + (end[1] as string) + (end[0] as string) + end.slice(2));
    for (const letter of LETTERS) {
      out.add(start + letter + end);
      if (end) out.add(start + letter + end.slice(1));
    }
  }
  out.delete(word);
  return [...out];
}

/** Are these the same word, give or take one slip? */
function nearly(a: string, b: string): boolean {
  if (!canHaveTypo(a) || Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  let [x, y] = [a.length, b.length];
  while (x > i && y > i && a[x - 1] === b[y - 1]) [x, y] = [x - 1, y - 1];
  if (x - i <= 1 && y - i <= 1) return true;
  return x - i === 2 && y - i === 2 && a[i] === b[i + 1] && a[i + 1] === b[i];
}

/** Does a name answer what I am typing? The words may be unfinished, in any order, of another gender, or with one slip each. */
export function saysAll(typed: string, name: string): boolean {
  const wanted = foodWords(typed);
  const words = foodWords(name);
  return wanted.length > 0 && wanted.every((w) => words.some((x) => x.startsWith(w) || genderless(x) === genderless(w) || nearly(w, x)));
}
