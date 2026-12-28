import type { Glossary, ListData } from '@mizan/core';
import { readFileSync } from 'node:fs';

const file = (name: string) => readFileSync(new URL(`./data/${name}`, import.meta.url), 'utf8');

/** The dated copy of the official lists that ships with the app (scripts/care-data.ts). */
export const shippedLists = (): ListData => JSON.parse(file('lists.json')) as ListData;

/** Official ingredient names: one per line, with CAS numbers after a tab. */
export const shippedGlossary = (): Glossary =>
  file('glossary.tsv')
    .split('\n')
    .filter(Boolean)
    .map((line) => {
      const [name = '', cas = ''] = line.split('\t');
      return [name, cas ? cas.split(' ') : []] as const;
    });
