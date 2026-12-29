import { UPPER_LOWER } from '../../../../../packages/core/src/programme';
import { instructionsFor } from '../../../../../packages/core/src/instructions';
import { FIGURE_OF } from '../figures.data';

it('explains every animated exercise and the programme, step for step in both languages', () => {
  const ids = [...new Set([...Object.keys(FIGURE_OF), ...UPPER_LOWER.flatMap((s) => s.exercises.map((x) => x.exerciseId))])];
  expect(ids.length).toBeGreaterThan(240);
  const wrong = ids.filter((id) => {
    const en = instructionsFor(id, 'en');
    const fr = instructionsFor(id, 'fr');
    if (!en || !fr) return true;
    return (['setup', 'move', 'breathe', 'avoid'] as const).some((k) => en[k].length === 0 || en[k].length !== fr[k].length || fr[k].some((line, i) => !line || line === en[k][i]));
  });
  expect(wrong).toEqual([]);
});
