import type { CareProduct } from '@mizan/core';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';

import { shippedGlossary, shippedLists } from '../src/caredata';
import { LIST_SOURCES, ListFormatError, parseList } from '../src/substances';
import { CareWatch, parseOpinions, SCCS_URL, trackedNames } from '../src/watch';

const file = (name: string) => readFileSync(new URL(`fixtures/${name}`, import.meta.url), 'utf8');
const lists = shippedLists();
const glossary = shippedGlossary();
const ANNEX_V = file('annex-V.csv');
/** The same list a week later: phenoxyethanol goes from 1% to 0.5%. */
const LINE = ANNEX_V.split('\n').find((l) => l.startsWith('29,')) ?? '';
const STRICTER = ANNEX_V.replace(LINE, LINE.replace(/\b1(?:\.0)? ?%/, '0.5%'));

const product = (ingredients: string, onShelf = true): CareProduct => ({
  productId: '0f8fad5b-d9cb-469f-a165-70867728950e',
  code: null,
  name: 'My cream',
  brand: null,
  ingredients,
  ingredientsFrom: 'pasted',
  onShelf,
});
const CREAM = [product('AQUA, GLYCERIN, PHENOXYETHANOL, PARFUM')];
const OTHER = [product('AQUA, GLYCERIN, PARFUM')];

const DAY = 24 * 3600_000;

/** A watch whose network only knows the pages given, on a clock I move. */
function world(pages: Record<string, string>, dataDir = mkdtempSync(join(tmpdir(), 'mizan-watch-'))) {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  let time = Date.parse('2027-01-04T08:00:00Z');
  const asked: string[] = [];
  const fetchText = (url: string) => {
    asked.push(url);
    const body = pages[url] ?? (url.includes('esearch') ? pages.search : url.includes('esummary') ? pages.summary : undefined);
    return body === undefined ? Promise.reject(new Error('unreachable')) : Promise.resolve(body);
  };
  const open = (on = true) => new CareWatch({ dataDir, lists, glossary, fetchText, on, now: () => new Date(time), pauseMs: 0 });
  return { pages, asked, dataDir, open, wait: (days: number) => (time += days * DAY) };
}
const V = LIST_SOURCES['annex-V'].url;
const problem = (w: CareWatch, id: string) => w.report([]).sources.find((s) => s.id === id)?.problem;

describe('weekly watch', () => {
  it('starts silent, then alerts only for a change in one of my products', async () => {
    expect(STRICTER).not.toBe(ANNEX_V);
    const w = world({ [V]: ANNEX_V });
    const watch = w.open();
    await watch.refresh();
    expect(watch.report(CREAM).alerts).toEqual([]);

    w.pages[V] = STRICTER;
    w.wait(8);
    await watch.refresh();
    expect(watch.report(CREAM).alerts).toMatchObject([
      { id: 'annex-V:29:changed:2027-01-12', ingredient: 'PHENOXYETHANOL', message: 'Rules changed in the EU list of allowed preservatives.', reason: expect.stringContaining('0.5') as string, products: [{ name: 'My cream' }] },
    ]);
    expect(watch.report(OTHER).alerts).toEqual([]);
    expect(watch.report([product('PHENOXYETHANOL', false)]).alerts).toEqual([]);
    // Kept across a restart.
    expect(w.open().report(CREAM).alerts).toHaveLength(1);
  });

  it('raises nothing the first time, even if the list moved since the app shipped', async () => {
    const w = world({ [V]: STRICTER });
    const watch = w.open();
    await watch.refresh();
    expect(watch.report(CREAM).alerts).toEqual([]);
  });

  it('asks once a week, and a day after a failure', async () => {
    const w = world({ [V]: ANNEX_V });
    const watch = w.open();
    await Promise.all([watch.refresh(), watch.refresh()]);
    const count = () => w.asked.filter((u) => u === V).length;
    expect(count()).toBe(1);
    const failing = () => w.asked.filter((u) => u === SCCS_URL).length;
    expect(failing()).toBe(1);
    w.wait(0.5);
    await w.open().refresh();
    expect([count(), failing()]).toEqual([1, 1]);
    w.wait(1);
    await watch.refresh();
    expect([count(), failing()]).toEqual([1, 2]);
    w.wait(6);
    await watch.refresh();
    expect(count()).toBe(2);
  });

  it('keeps the last good copy when a source fails or changes shape, and says so', async () => {
    const w = world({ [V]: ANNEX_V });
    const watch = w.open();
    await watch.refresh();
    expect(problem(watch, 'annex-V')).toBeNull();
    expect(problem(watch, 'annex-II')).toBe('unreachable');
    const readAt = watch.report([]).sources.find((s) => s.id === 'annex-V')?.readAt;
    // Another page, a list cut by a third, and a list where everything moved.
    const lines = ANNEX_V.replaceAll(/(\d)%/g, '$19%');
    for (const text of ['<html>maintenance</html>', ANNEX_V.slice(0, 20_000), lines]) {
      w.pages[V] = text;
      w.wait(8);
      await watch.refresh();
      expect(problem(watch, 'annex-V'), text.slice(0, 30)).toBe('changed');
      expect(watch.report(CREAM).alerts).toEqual([]);
      expect(watch.report([]).sources.find((s) => s.id === 'annex-V')?.readAt).toBe(readAt);
    }
  });

  it('waits for a second reading before a line is removed', async () => {
    const w = world({ [V]: ANNEX_V });
    const watch = w.open();
    await watch.refresh();
    const without = ANNEX_V.replace(`${LINE}\n`, '');
    expect(without).not.toBe(ANNEX_V);
    // Missing once, back the next day: nothing happened.
    w.pages[V] = without;
    w.wait(8);
    await watch.refresh();
    expect(watch.report(CREAM).alerts).toEqual([]);
    expect(watch.index.entriesFor({ key: 'PHENOXYETHANOL', name: 'PHENOXYETHANOL', cas: [] }, false).some((e) => e.list === 'annex-V')).toBe(true);
    w.pages[V] = ANNEX_V;
    w.wait(1.1);
    await watch.refresh();
    expect(watch.report(CREAM).alerts).toEqual([]);
    // Missing twice, with a restart in between: removed.
    w.pages[V] = without;
    w.wait(8);
    await watch.refresh();
    expect(watch.report(CREAM).alerts).toEqual([]);
    w.wait(1.1);
    const again = w.open();
    await again.refresh();
    expect(again.report(CREAM).alerts).toMatchObject([{ message: 'Removed from the EU list of allowed preservatives.' }]);
  });

  it('refuses a list that lost a few lines in a hundred', async () => {
    // Every line left is whole: 6 of 55 are gone.
    const rows = ANNEX_V.split('\n').filter((l) => /^(?:22|24|26|30|43|50),/.test(l));
    const cut = rows.reduce((text, row) => text.replace(`${row}\n`, ''), ANNEX_V);
    expect(parseList('annex-V', cut).entries.length).toBeGreaterThan(LIST_SOURCES['annex-V'].min);
    const w = world({ [V]: cut });
    const watch = w.open();
    await watch.refresh();
    expect(problem(watch, 'annex-V')).toBe('changed');
    // Annex II, 1,740 lines long, cut to 1,520.
    expect(LIST_SOURCES['annex-II'].min).toBeGreaterThan(1520);
  });

  it('never touches the network when switched off', async () => {
    const w = world({});
    const watch = w.open(false);
    await watch.refresh();
    expect(w.asked).toEqual([]);
    expect(watch.report(CREAM)).toMatchObject({ on: false, alerts: [], sources: expect.arrayContaining([expect.objectContaining({ id: 'annex-II', updated: '2026-12-17', problem: null })]) as unknown[] });
  });

  it('falls back to the shipped lists when its file is broken', async () => {
    const w = world({ [V]: ANNEX_V });
    await w.open().refresh();
    writeFileSync(join(w.dataDir, 'watch', 'state.json'), '{"format":1,');
    expect(w.open().report([]).sources).toHaveLength(10);
  });
});

describe('for information', () => {
  it('reads the opinions of the committee', () => {
    const opinions = parseOpinions(file('sccs.html'));
    expect(opinions[0]).toEqual({
      title: 'Safety of Acetophenone (CAS No. 98- 86-2, EC No. 202-708-7)',
      url: 'https://health.ec.europa.eu/publications/sccs-opinion-safety-acetophenone-cas-no-98-86-2-ec-no-202-708-7_en',
      date: '14 October 2026',
      cas: ['98-86-2'],
    });
    expect(() => parseOpinions('<main>nothing</main>')).toThrow(ListFormatError);
  });

  it('shows opinions and reviews about my products, without changing a status', async () => {
    const study = (uid: string, title: string, pubtype: string[]) => ({ uid, title, source: 'J Test', pubdate: '2026 Mar', pubtype });
    const w = world({
      [SCCS_URL]: file('sccs.html'),
      search: JSON.stringify({ esearchresult: { idlist: ['11', '12', '13'] } }),
      summary: JSON.stringify({
        result: {
          uids: ['11', '12', '13'],
          11: study('11', 'Phenoxyethanol in <i>creams</i>: a review.', ['Journal Article', 'Review']),
          12: study('12', 'Phenoxyethanol in one patient', ['Case Reports']),
          13: { uid: '13', title: 5 },
        },
      }),
    });
    const watch = w.open();
    await watch.refresh();
    const readings = watch.report([product('AQUA, PHENOXYETHANOL, ACETOPHENONE')]).readings;
    expect(readings).toEqual([
      expect.objectContaining({ kind: 'opinion', about: ['ACETOPHENONE'] }),
      { kind: 'study', title: 'Phenoxyethanol in creams : a review.', url: 'https://pubmed.ncbi.nlm.nih.gov/11/', date: '2026 Mar', detail: 'Review, J Test', about: ['PHENOXYETHANOL'] },
    ]);
    expect(watch.report(OTHER).readings.filter((r) => r.kind === 'study')).toEqual([]);
    expect(watch.report(CREAM).alerts).toEqual([]);
    // The questions sent out are the same whatever I own: they are made from the official lists.
    expect(decodeURIComponent(w.asked.join()).match(/\[ti\]/g)?.length).toBe(trackedNames(watch.index, glossary).length);
  });
});
