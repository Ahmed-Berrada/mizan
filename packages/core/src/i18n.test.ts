import { afterEach, expect, it } from 'vitest';

import { addFrench, setLanguageSource, t, tn } from './i18n';

afterEach(() => setLanguageSource(() => 'en'));

it('translates, fills values and keeps English when a text is missing', () => {
  addFrench({ 'Log set {n}': 'Valider la série {n}', '{n} set': '{n} série', '{n} sets': '{n} séries' });
  expect(t('Log set {n}', { n: 2 })).toBe('Log set 2');
  setLanguageSource(() => 'fr');
  expect(t('Log set {n}', { n: 2 })).toBe('Valider la série 2');
  expect(t('Not translated {x}', { x: 1 })).toBe('Not translated 1');
  expect([0, 1, 2].map((n) => tn(n, '{n} set', '{n} sets'))).toEqual(['0 série', '1 série', '2 séries']);
  setLanguageSource(() => 'en');
  expect([0, 1].map((n) => tn(n, '{n} set', '{n} sets'))).toEqual(['0 sets', '1 set']);
});
