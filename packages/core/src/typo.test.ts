import { describe, expect, it } from 'vitest';

import { oneSlipAway, saysAll } from './typo';

describe('oneSlipAway', () => {
  it('holds each kind of slip, not the word itself', () => {
    const near = oneSlipAway('poulet');
    for (const word of ['poullet', 'poule', 'poulat', 'opulet']) expect(near).toContain(word);
    expect(near).not.toContain('poulet');
    expect(near).not.toContain('poulette');
  });

  it('leaves short words and numbers alone: they are too close to other foods', () => {
    expect(oneSlipAway('lieu')).toEqual([]);
    expect(oneSlipAway('12345')).toEqual([]);
  });
});

describe('saysAll', () => {
  it.each([
    ['siracha', 'Sauce Sriracha Carrefour'],
    ['hautes cuisses', 'Haut de cuisse de poulet'],
    ['pouelt', 'Poulet rôti'],
    ['cui poul', 'Cuisse de poulet'],
    ['saumon fumée', 'Saumon fumé'],
  ])('"%s" is in "%s"', (typed, name) => expect(saysAll(typed, name)).toBe(true));

  it.each([
    ['', 'Poulet'],
    ['lieu', 'Lien'],
    ['poulet riz', 'Poulet rôti'],
    ['patate', 'Pâte'],
    ['raisin', 'Rasoir'],
  ])('"%s" is not in "%s"', (typed, name) => expect(saysAll(typed, name)).toBe(false));
});
