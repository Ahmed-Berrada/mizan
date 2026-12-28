import { afterEach, describe, expect, it } from 'vitest';

import names from './data/exercise-names.fr.json';
import { setLanguageSource } from './i18n';
import { UPPER_LOWER } from './programme';
import { EXERCISES, exerciseById, exerciseName, searchExercises } from './training';

afterEach(() => setLanguageSource(() => 'en'));

const BENCH = 'Barbell_Bench_Press_-_Medium_Grip';
const ids = (query: string, limit = 30) => searchExercises(query, limit).map((e) => e.id);

describe('French exercise names', () => {
  it('names known exercises, each differently, the whole programme included', () => {
    expect(Object.keys(names).filter((id) => !exerciseById(id))).toEqual([]);
    expect(new Set(Object.values(names)).size).toBe(Object.keys(names).length);
    expect(UPPER_LOWER.flatMap((s) => s.exercises).filter((x) => !(x.exerciseId in names))).toEqual([]);
  });

  it('is shown in French only, and the original when there is no French name', () => {
    const bench = exerciseById(BENCH)!;
    const other = EXERCISES.find((e) => !(e.id in names))!;
    expect(exerciseName(bench)).toBe(bench.name);
    setLanguageSource(() => 'fr');
    expect(exerciseName(bench)).toBe('Développé couché à la barre');
    expect(exerciseName(other)).toBe(other.name);
  });

  it.each(['en', 'fr'] as const)('is searched with or without accents, in %s', (language) => {
    setLanguageSource(() => language);
    expect(ids('developpe couche')).toContain(BENCH);
    expect(ids('Développé couché')).toEqual(ids('developpe couche'));
    expect(ids('squat avant')).toContain('Front_Barbell_Squat');
    expect(ids('bench press barbell')).toContain(BENCH);
    expect(ids("arriere d'epaule")).toContain('Cable_Rope_Rear-Delt_Rows');
  });

  it('finds a muscle by the words people use, drawn exercises first', () => {
    const works = (query: string, ...muscles: string[]) => {
      const found = searchExercises(query, 10);
      expect(found.length, query).toBe(10);
      expect(found.every((e) => e.primary.some((m) => muscles.includes(m))), query).toBe(true);
    };
    setLanguageSource(() => 'fr');
    works('abdos', 'abdominals');
    works('pecs', 'chest');
    works('cuisses', 'quadriceps', 'hamstrings');
    setLanguageSource(() => 'en');
    const preferred = (id: string) => id === 'Barbell_Bench_Press_-_Medium_Grip';
    expect(searchExercises('chest', 5, preferred)[0]?.id).toBe(BENCH);
    expect(searchExercises('', 5, preferred)[0]?.id).toBe(BENCH);
  });

  it('leaves English results first and in their order', () => {
    for (const query of ['press', 'curl', 'dos', 'barbell squat', 'ab']) {
      const english = EXERCISES.filter((e) => query.split(' ').every((w) => `${e.name} ${e.equipment} ${e.primary.join(' ')}`.toLowerCase().includes(w))).map((e) => e.id);
      expect(ids(query, 1000).slice(0, english.length)).toEqual(english);
    }
  });
});
