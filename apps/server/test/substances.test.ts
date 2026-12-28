import { buildCareIndex, careSheet, inciKey, LIST_IDS, shelfAlerts, type CareProduct, type ListChange, type ListEntry } from '@mizan/core';
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';

import { shippedGlossary, shippedLists } from '../src/caredata';
import { FR_COSMETICS } from '../../../packages/core/src/fr.cosmetics';
import { ED_NAMES, ED_WITHOUT_LABEL_NAME } from '../src/listnames';
import { fetchText } from '../src/outbound';
import { htmlText, LIST_SOURCES, ListFormatError, parseAnnex, parseCsv, parseEdList, parseList } from '../src/substances';

const file = (name: string) => readFileSync(new URL(`fixtures/${name}`, import.meta.url), 'utf8');
const find = (entries: ReturnType<typeof parseAnnex>['entries'], ref: string) => entries.find((e) => e.ref === ref);

describe('CosIng annexes', () => {
  it('reads the banned substances, with their reasons and exceptions', () => {
    const { entries, updated } = parseAnnex('annex-II', file('annex-II.csv'));
    expect(updated).toBe('2026-12-17');
    expect(find(entries, '80')).toBeUndefined(); // "Moved or deleted"
    expect(find(entries, '1666')).toMatchObject({ names: ['BUTYLPHENYL METHYLPROPIONAL'], cas: ['80-54-6'] });
    expect(find(entries, '1589')).toMatchObject({ cmr: expect.arrayContaining([{ kind: 'reprotoxic', suspected: false }]) as unknown[] });
    expect(find(entries, '1666')?.conditional).toBeUndefined();
    expect(find(entries, '358')).toMatchObject({ conditional: true });
    expect(find(entries, '1726')).toMatchObject({ nano: true });
  });

  it('reads limits and fragrance allergens', () => {
    const { entries } = parseAnnex('annex-III', file('annex-III.csv'));
    expect(find(entries, '2a')).toMatchObject({ cas: ['68-11-1'], max: expect.stringContaining('5%') as string });
    expect(find(entries, '84')).toMatchObject({ allergen: true, cas: expect.arrayContaining(['78-70-6']) as string[] });
    expect(find(entries, '98')?.allergen).toBeUndefined();
  });

  it('refuses a file that changed shape instead of half reading it', () => {
    const csv = file('annex-V.csv');
    expect(parseList('annex-V', csv).entries.length).toBeGreaterThan(45);
    const broken: string[] = [
      '',
      '<html>Service unavailable</html>',
      csv.replace('CAS Number', 'CAS'),
      csv.replace('ANNEX V', 'ANNEX VI'),
      csv.slice(0, csv.length / 2),
      `${csv}\n1,2,3`,
      csv.split('\n').slice(0, 6).join('\n'),
    ];
    for (const text of broken) expect(() => parseList('annex-V', text), text.slice(0, 40)).toThrow(ListFormatError);
  });
});

describe('edlists.org', () => {
  it('merges the lines of one substance and keeps its page', () => {
    const { entries } = parseEdList('ed-I', file('ed-1.html'));
    expect(find(entries, '358')).toMatchObject({ cas: ['36861-47-9'], effects: expect.stringMatching(/health|both/) as string, page: expect.stringMatching(/^https:\/\/edlists\.org\/substance\//) as string });
    expect(entries.filter((e) => e.ref === '358')).toHaveLength(1);
  });

  it('refuses another page', () => {
    expect(() => parseEdList('ed-I', '<p>Moved</p>')).toThrow(ListFormatError);
    expect(() => parseEdList('ed-I', file('ed-1.html').replaceAll('view-field-cas-no-table-column', 'x'))).toThrow(ListFormatError);
    expect(() => parseList('ed-I', file('ed-1.html'))).toThrow(/only/);
  });
});

it('reads quoted cells, and stops on endless ones', () => {
  expect(parseCsv('a,"b ""c"", d\ne"\r\nf,g')).toEqual([['a', 'b "c", d\ne'], ['f', 'g']]);
  expect(() => parseCsv(`"${'x'.repeat(30_000)}"`)).toThrow(ListFormatError);
  expect(() => parseCsv('a\n'.repeat(30_000))).toThrow(ListFormatError);
});

it('turns markup into plain text', () => {
  expect(htmlText('<b>A&amp;B</b>&nbsp;<script src="x">C&#233;</script>')).toBe('A&B Cé');
});

it('ships lists that pass the same checks as a fresh copy', () => {
  const { sources, entries } = shippedLists();
  for (const id of LIST_IDS) {
    expect(entries.filter((e) => e.list === id).length).toBeGreaterThanOrEqual(LIST_SOURCES[id].min);
    expect(sources.find((s) => s.id === id)).toMatchObject({ url: expect.stringMatching(/^https:/) as string, readAt: expect.stringMatching(/^2026-12-/) as string });
  }
  expect(shippedGlossary().length).toBeGreaterThan(29_000);
});

describe('label names of the official lines', () => {
  const data = shippedLists();
  const glossary = shippedGlossary();
  const index = buildCareIndex(data, glossary);
  const seen = (name: string) => careSheet(name, index).ingredients[0];

  it('has a reviewed label name, or a written reason, for every endocrine disruptor line', () => {
    const without = new Set(Object.values(ED_WITHOUT_LABEL_NAME).flat());
    const lines = data.entries.filter((e) => e.list.startsWith('ed-'));
    // A line that fails here is new on edlists.org: look its label name up, then add it to listnames.ts.
    expect(lines.filter((e) => e.ref in ED_NAMES === without.has(e.ref)).map((e) => `${e.ref} ${e.name}`)).toEqual([]);
    const unseen = lines.flatMap((e) => (ED_NAMES[e.ref] ?? []).filter((name) => !['disruptor', 'evaluation', 'banned'].includes(seen(name)?.status ?? '')).map((name) => `${e.ref} ${name}`));
    expect(unseen).toEqual([]);
    const official = new Set(glossary.map(([name]) => inciKey(name)));
    const invented = [...new Set(Object.values(ED_NAMES).flat())].filter((name) => !official.has(inciKey(name)) && !/^(?:NON|OCT)OXYNOL-\d+$/.test(name));
    expect(invented).toEqual([]);
  });

  it('recognises disruptors whose glossary line has no CAS number', () => {
    expect(seen('CYCLOPENTASILOXANE')).toMatchObject({ status: 'evaluation' });
    expect(seen('ISOAMYL P-METHOXYCINNAMATE')).toMatchObject({ status: 'evaluation' });
    expect(seen('DIETHYLHEXYL PHTHALATE')?.findings.map((f) => f.list)).toEqual(expect.arrayContaining(['annex-II', 'ed-I']));
    expect(seen('NONOXYNOL-10')?.findings.filter((f) => f.list === 'ed-I')).toHaveLength(1);
    const change: ListChange = { id: 'ed-I:178:added:2027-01-04', at: '2027-01-04', kind: 'added', entry: data.entries.find((e) => e.ref === '178' && e.list === 'ed-II') as ListEntry };
    const shelf: CareProduct[] = [{ productId: 'p', code: null, name: 'Serum', brand: null, ingredients: 'DIMETHICONE, CYCLOPENTASILOXANE', ingredientsFrom: 'pasted', onShelf: true }];
    expect(shelfAlerts([change], shelf, buildCareIndex({ sources: data.sources, entries: [change.entry] }, glossary))).toMatchObject([{ ingredient: 'CYCLOPENTASILOXANE' }]);
  });

  it('never softens a flat ban', () => {
    for (const name of ['CYCLOTETRASILOXANE', 'QUATERNIUM-15', 'ERGOCALCIFEROL', 'BENZYLPARABEN', 'COAL TAR', 'BUTADIENE']) expect(seen(name)?.status, name).toBe('banned');
    // One of its four forms only, and plants that share the number of a banned oil.
    expect(seen('CYCLOMETHICONE')?.findings.find((f) => f.list === 'annex-II')?.status).toBe('limited');
    expect(seen('LAURUS NOBILIS LEAF/STEM EXTRACT')?.status).toBe('unlisted');
  });
});

it('reads hostile pages in linear time', () => {
  const started = Date.now();
  htmlText('<'.repeat(1_000_000));
  parseCsv(`"${' '.repeat(19_000)}",x`.repeat(100));
  expect(Date.now() - started).toBeLessThan(2000);
});

it('has the French of every cosmetics sentence, with the same values', () => {
  const code = readFileSync(new URL('../../../packages/core/src/cosmetics.ts', import.meta.url), 'utf8');
  const calls = [...code.matchAll(/\btn?\(([^;]*?)\)/g)].flatMap((m) => [...(m[1] ?? '').matchAll(/'([^']{4,})'/g)].map((s) => s[1] ?? ''));
  expect(calls.length).toBeGreaterThan(45);
  expect(calls.filter((text) => !(text in FR_COSMETICS))).toEqual([]);
  const values = (text: string) => [...text.matchAll(/\{\w+\}/g)].map(String).sort();
  for (const [en, fr] of Object.entries(FR_COSMETICS)) {
    expect(values(fr), en).toEqual(values(en));
    expect(fr, en).not.toMatch(/ [:;!?%]|'/);
  }
});

describe('reading from the internet', () => {
  it('only contacts the known hosts, over https', async () => {
    const spy = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('should not be called'));
    for (const url of ['http://edlists.org/x', 'https://edlists.org.evil.com/', 'https://127.0.0.1/', 'file:///etc/passwd', 'https://user@169.254.169.254/']) {
      await expect(fetchText(url)).rejects.toThrow(/not allowed/);
    }
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  it('refuses redirects, errors and oversized answers', async () => {
    const spy = vi.spyOn(globalThis, 'fetch');
    spy.mockResolvedValueOnce(new Response('x'.repeat(2000)));
    await expect(fetchText('https://edlists.org/', 1000)).rejects.toThrow(/more than 1000/);
    spy.mockResolvedValueOnce(new Response('no', { status: 503 }));
    await expect(fetchText('https://edlists.org/')).rejects.toThrow('503');
    spy.mockResolvedValueOnce(new Response('ok'));
    expect(await fetchText('https://edlists.org/')).toBe('ok');
    expect(spy.mock.calls[0]?.[1]).toMatchObject({ redirect: 'error' });
    spy.mockRestore();
  });
});
