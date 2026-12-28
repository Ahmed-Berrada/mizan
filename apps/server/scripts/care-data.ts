/**
 * Rebuild the cosmetics snapshot shipped with the app:
 *   pnpm --filter @mizan/server care-data <glossary.html>
 * Same readers as the weekly watch, so the snapshot and the refresh always agree. The glossary is
 * Commission Decision (EU) 2022/677, saved as HTML from EUR-Lex (docs/DATA.md has the address).
 */
import { casNumbers, inciKey, LIST_IDS, type ListData } from '@mizan/core';
import { readFileSync, writeFileSync } from 'node:fs';

import { fetchText } from '../src/outbound';
import { htmlText, LIST_SOURCES, parseList } from '../src/substances';

const OUT = new URL('../src/data/', import.meta.url);
/** Open Beauty Facts taxonomy (ODbL): CAS numbers of the same names, themselves from CosIng. */
const TAXONOMY = 'https://static.openbeautyfacts.org/data/taxonomies/ingredients.json';

const glossaryFile = process.argv[2];
if (!glossaryFile) throw new Error('usage: care-data <glossary.html>');
const html = readFileSync(glossaryFile, 'utf8');

const data: ListData = { sources: [], entries: [] };
for (const id of LIST_IDS) {
  const { entries, updated } = parseList(id, await fetchText(LIST_SOURCES[id].url));
  data.sources.push({ id, url: LIST_SOURCES[id].page, readAt: new Date().toISOString(), updated });
  data.entries.push(...entries);
  console.info(`${id}: ${entries.length} lines, last update ${updated ?? 'not given'}`);
}
writeFileSync(new URL('lists.json', OUT), `{"sources":${JSON.stringify(data.sources)},"entries":[\n${data.entries.map((e) => JSON.stringify(e)).join(',\n')}\n]}\n`);

type Taxonomy = Record<string, { name?: { en?: string }; cas?: { en?: string }; inci?: { en?: string } }>;
const cas = new Map<string, string[]>();
for (const item of Object.values(JSON.parse(await fetchText(TAXONOMY, 40 * 1024 * 1024)) as Taxonomy)) {
  const found = casNumbers(item.cas?.en ?? '');
  if (found.length) for (const name of [item.name?.en, item.inci?.en]) if (name) cas.set(inciKey(name), found);
}

const names = new Map<string, string>();
for (const row of html.split('<tr').slice(1)) {
  const cells = row.split('<td').slice(1).map((c) => htmlText(`<td${c}`));
  const [n, name] = cells;
  if (cells.length === 2 && /^\d{1,5}$/.test(n ?? '') && name && inciKey(name)) names.set(inciKey(name), name.replace(/\t/g, ' '));
}
if (names.size < 25_000) throw new Error(`glossary: only ${names.size} names`);
const lines = [...names].map(([key, name]) => `${name}\t${(cas.get(key) ?? []).join(' ')}`.trimEnd()).sort();
writeFileSync(new URL('glossary.tsv', OUT), `${lines.join('\n')}\n`);
console.info(`glossary: ${names.size} names, ${lines.filter((l) => l.includes('\t')).length} with a CAS number`);
