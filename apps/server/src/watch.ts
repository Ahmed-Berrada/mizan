import {
  buildCareIndex,
  casNumbers,
  inciKey,
  LIST_IDS,
  listChanges,
  shelfAlerts,
  shelfSubstances,
  t,
  type CareIndex,
  type CareProduct,
  type Glossary,
  type ListChange,
  type ListData,
  type ListEntry,
  type ListId,
  type ListSource,
  type Substance,
  type WatchReading,
  type WatchReport,
  type WatchSource,
} from '@mizan/core';
import { closeSync, fsyncSync, mkdirSync, openSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';

import type { FetchText } from './outbound';
import { htmlText, LIST_SOURCES, ListFormatError, parseList } from './substances';

/**
 * Weekly watch on the official lists, the opinions of the EU scientific committee and the reviews
 * of studies. It asks about every tracked substance, never about my products. A source that fails
 * or changes shape keeps its last good copy. What it stores is public, so it lives in the data
 * folder and not in the vault; crossing it with my shelf only happens in `report()`, for a paired
 * phone.
 */

/** Raise it when the readers change what they extract: the next copy is then a silent baseline. */
const FORMAT = 2;
const WEEK_MS = 7 * 24 * 3600_000;
const RETRY_MS = 24 * 3600_000;
const KEEP_CHANGES = 1000;
const KEEP_STUDIES = 400;

interface Opinion {
  title: string;
  url: string;
  date: string | null;
  cas: string[];
}

interface Study {
  id: string;
  title: string;
  journal: string;
  date: string;
  type: string;
  /** Tracked ingredients named in the title. */
  about: string[];
}

type SourceId = ListId | 'sccs' | 'pubmed';
const SOURCE_IDS: SourceId[] = [...LIST_IDS, 'sccs', 'pubmed'];

interface SourceState {
  /** Last copy that was read well, from the network. */
  readAt: string | null;
  triedAt: string | null;
  problem: WatchSource['problem'];
  /** Lines the last reading no longer had: they only go once a second reading agrees. */
  missing?: string[];
}

interface State {
  format: number;
  sources: Record<SourceId, SourceState>;
  lists: ListData;
  changes: ListChange[];
  opinions: Opinion[];
  studies: Study[];
}

const sourceNames = (): Record<SourceId, string> => ({
  'annex-II': t('EU banned substances (annex II)'),
  'annex-III': t('EU restricted substances (annex III)'),
  'annex-IV': t('EU allowed colours (annex IV)'),
  'annex-V': t('EU allowed preservatives (annex V)'),
  'annex-VI': t('EU allowed UV filters (annex VI)'),
  'ed-I': t('Endocrine disruptors, list I'),
  'ed-II': t('Endocrine disruptors, list II'),
  'ed-III': t('Endocrine disruptors, list III'),
  sccs: t('EU scientific committee (SCCS)'),
  pubmed: t('Reviews of studies (PubMed)'),
});

export const SCCS_URL = 'https://health.ec.europa.eu/scientific-committees/scientific-committee-consumer-safety-sccs/sccs-opinions_en';
const PUBMED = 'https://eutils.ncbi.nlm.nih.gov/entrez/eutils';

/** Titles, links and dates of the opinions on the committee's page. */
export function parseOpinions(html: string): Opinion[] {
  const main = html.slice(Math.max(0, html.indexOf('<main')), html.indexOf('</main>') + 1 || undefined);
  const parts = main.split('<a ').slice(1);
  const opinions = new Map<string, Opinion>();
  for (const part of parts.slice(0, 2000)) {
    const path = /^[^>]{0,300}?href="(?:https:\/\/health\.ec\.europa\.eu)?(\/publications\/[a-z0-9-]{3,200}_en)"/.exec(part)?.[1];
    const end = part.indexOf('</a>');
    if (!path || end < 0) continue;
    const title = htmlText(part.slice(part.indexOf('>') + 1, end)).slice(0, 300);
    const after = htmlText(part.slice(end, end + 600));
    const date = /SCCS\/\d+\/\d+\s*-\s*(\d{1,2} \p{L}{3,9} \d{4})/u.exec(after)?.[1] ?? null;
    if (title) opinions.set(path, { title, url: `https://health.ec.europa.eu${path}`, date, cas: casNumbers(title.replace(/(\d-)\s+(?=\d)/g, '$1')) });
  }
  if (opinions.size < 20) throw new ListFormatError(`sccs: only ${opinions.size} opinions`);
  return [...opinions.values()];
}

/** Ingredients worth following in the literature: hormone lists, preservatives, UV filters, allergens. */
export function trackedNames(index: CareIndex, glossary: Glossary): string[] {
  const names: string[] = [];
  for (const [name] of glossary) {
    if (name.length < 5 || name.length > 60 || !/^[\w ,'()-]+$/.test(name) || /^CI \d/.test(name)) continue;
    const substance = index.find(name);
    if (substance && index.entriesFor(substance, true).some((e) => e.list.startsWith('ed-') || e.list === 'annex-V' || e.list === 'annex-VI' || e.allergen)) names.push(name);
  }
  return names;
}

const asWords = (text: string) => ` ${text.normalize('NFKD').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim()} `;

const searchSchema = z.object({ esearchresult: z.object({ idlist: z.array(z.string().regex(/^\d{1,10}$/)).max(1000) }) });
const summarySchema = z.object({
  result: z.record(z.string(), z.unknown()),
});
const studySchema = z.object({
  uid: z.string().regex(/^\d{1,10}$/),
  title: z.string().max(3000),
  source: z.string().max(500),
  pubdate: z.string().max(60),
  pubtype: z.array(z.string().max(200)).max(50),
});
/** Best evidence first. */
const REVIEW_TYPES = ['Meta-Analysis', 'Systematic Review', 'Review'];
const reviewNames = (): Record<string, string> => ({ 'Meta-Analysis': t('Meta-Analysis'), 'Systematic Review': t('Systematic Review'), Review: t('Review') });

async function readStudies(fetchText: FetchText, names: readonly string[], pause: () => Promise<void>): Promise<Study[]> {
  const read = async (url: string): Promise<unknown> => {
    await pause();
    const body = await fetchText(url, 4 * 1024 * 1024);
    try {
      return JSON.parse(body);
    } catch {
      throw new ListFormatError('pubmed: not JSON');
    }
  };
  const words = names.map((name) => [name, asWords(name)] as const);
  const studies: Study[] = [];
  for (let i = 0; i < names.length; i += 25) {
    const some = names.slice(i, i + 25).map((n) => `"${n.toLowerCase()}"[ti]`);
    const term = `(${some.join(' OR ')}) AND (review[pt] OR systematic review[pt] OR meta-analysis[pt]) AND (cosmetic*[tiab] OR "personal care"[tiab] OR dermal[tiab] OR "endocrine disrupting"[tiab])`;
    const query = new URLSearchParams({ db: 'pubmed', retmode: 'json', retmax: '100', datetype: 'edat', reldate: '730', term });
    const found = searchSchema.safeParse(await read(`${PUBMED}/esearch.fcgi?${query}`));
    if (!found.success) throw new ListFormatError('pubmed: unexpected search answer');
    const ids = found.data.esearchresult.idlist;
    if (ids.length === 0) continue;
    const summary = summarySchema.safeParse(await read(`${PUBMED}/esummary.fcgi?${new URLSearchParams({ db: 'pubmed', retmode: 'json', id: ids.join(',') })}`));
    if (!summary.success) throw new ListFormatError('pubmed: unexpected summary answer');
    for (const id of ids) {
      const item = studySchema.safeParse(summary.data.result[id]);
      if (!item.success) continue;
      const title = htmlText(item.data.title).slice(0, 300);
      const type = REVIEW_TYPES.find((name) => item.data.pubtype.includes(name));
      const inTitle = asWords(title);
      const about = words.filter(([, w]) => inTitle.includes(w)).map(([name]) => name);
      if (type && about.length) studies.push({ id, title, journal: htmlText(item.data.source), date: item.data.pubdate, type, about });
    }
  }
  const unique = new Map(studies.map((s) => [s.id, s]));
  return [...unique.values()].sort((a, b) => Number(b.id) - Number(a.id)).slice(0, KEEP_STUDIES);
}

export interface WatchOptions {
  dataDir: string;
  lists: ListData;
  glossary: Glossary;
  fetchText: FetchText;
  /** false = never touch the network. */
  on: boolean;
  now?: () => Date;
  /** Time between two requests to PubMed, which allows three a second. */
  pauseMs?: number;
}

export class CareWatch {
  private state: State;
  private cachedIndex: CareIndex | null = null;
  /** The changed lines only, to look for alerts. */
  private cachedChanges: { of: ListChange[]; index: CareIndex } | null = null;
  private running: Promise<void> | null = null;
  private readonly now: () => Date;
  private readonly file: string;

  constructor(private readonly options: WatchOptions) {
    this.now = options.now ?? (() => new Date());
    this.file = join(options.dataDir, 'watch', 'state.json');
    this.state = this.load() ?? this.fresh();
  }

  private fresh(): State {
    const blank = (): SourceState => ({ readAt: null, triedAt: null, problem: null });
    return {
      format: FORMAT,
      sources: Object.fromEntries(SOURCE_IDS.map((id) => [id, blank()])) as State['sources'],
      lists: this.options.lists,
      changes: [],
      opinions: [],
      studies: [],
    };
  }

  /** The stored copy, or null when there is none, it is broken or made by other readers. */
  private load(): State | null {
    try {
      const state = JSON.parse(readFileSync(this.file, 'utf8')) as State;
      const whole = LIST_IDS.every((id) => state.lists.sources.some((s) => s.id === id) && state.lists.entries.some((e) => e.list === id));
      if (state.format !== FORMAT || !whole || !SOURCE_IDS.every((id) => state.sources[id]) || ![state.changes, state.opinions, state.studies].every(Array.isArray)) return null;
      // A new version of the app may ship newer lists than a server that stayed offline.
      for (const source of this.options.lists.sources) {
        const stored = state.lists.sources.find((s) => s.id === source.id);
        if (stored && stored.readAt < source.readAt) {
          this.replace(state, source, this.options.lists.entries.filter((e) => e.list === source.id), { alert: true, reviewed: true });
        }
      }
      return state;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') console.error('watch: stored copy unreadable, using the shipped lists', error);
      return null;
    }
  }

  private save(): void {
    const dir = join(this.options.dataDir, 'watch');
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    const draft = `${this.file}.tmp`;
    const fd = openSync(draft, 'w', 0o600);
    try {
      writeFileSync(fd, JSON.stringify(this.state));
      fsyncSync(fd);
    } finally {
      closeSync(fd);
    }
    renameSync(draft, this.file);
  }

  /**
   * Take a new reading of a list. New and changed lines count at once; a line that is gone stays
   * until the next reading confirms it, because a file cut short looks just like a removal.
   * `reviewed`: the copy shipped with the app, checked by hand.
   */
  private replace(state: State, source: ListSource, entries: ListEntry[], { alert, reviewed = false }: { alert: boolean; reviewed?: boolean }): void {
    const before = state.lists.entries.filter((e) => e.list === source.id);
    const changes = listChanges(before, entries, source.readAt);
    const removed = changes.filter((c) => c.kind === 'removed');
    const share = (part: number, least: number) => Math.max(least, before.length * part);
    // The real lists lose a line or two a year, and gain a few dozen at most.
    if (before.length > 0 && !reviewed && (removed.length > share(0.02, 3) || changes.length > share(0.1, 12))) {
      throw new ListFormatError(`${source.id}: ${changes.length} changes, ${before.length} lines before, ${entries.length} now`);
    }
    // The key of a line: its change id without the kind and the date.
    const key = (c: ListChange) => c.id.replace(/:removed:[\d-]+$/, '');
    const known = new Set(state.sources[source.id].missing);
    const waiting = reviewed ? [] : removed.filter((c) => !known.has(key(c)));
    state.sources[source.id].missing = waiting.map(key);
    state.lists = {
      sources: [...state.lists.sources.filter((s) => s.id !== source.id), source],
      entries: [...state.lists.entries.filter((e) => e.list !== source.id), ...entries, ...waiting.map((c) => c.entry)],
    };
    if (alert) state.changes = [...changes.filter((c) => !waiting.includes(c)), ...state.changes].slice(0, KEEP_CHANGES);
  }

  get index(): CareIndex {
    this.cachedIndex ??= buildCareIndex(this.state.lists, this.options.glossary);
    return this.cachedIndex;
  }

  private changedIndex(): CareIndex {
    const { changes, lists } = this.state;
    if (this.cachedChanges?.of !== changes) {
      this.cachedChanges = { of: changes, index: buildCareIndex({ sources: lists.sources, entries: changes.map((c) => c.entry) }, this.options.glossary) };
    }
    return this.cachedChanges.index;
  }

  private due(id: SourceId): boolean {
    const { readAt, triedAt, problem, missing } = this.state.sources[id];
    const since = (iso: string | null) => (iso ? this.now().getTime() - Date.parse(iso) : Infinity);
    return since(readAt) >= (missing?.length ? RETRY_MS : WEEK_MS) && (!problem || since(triedAt) >= RETRY_MS);
  }

  /** Refresh what is older than a week. Never rejects. */
  async refresh(): Promise<void> {
    if (!this.options.on) return;
    this.running ??= this.run().finally(() => {
      this.running = null;
    });
    return this.running;
  }

  private async run(): Promise<void> {
    for (const id of SOURCE_IDS) {
      if (!this.due(id)) continue;
      const at = this.now().toISOString();
      const source = this.state.sources[id];
      source.triedAt = at;
      try {
        await this.read(id, at);
        source.readAt = at;
        source.problem = null;
      } catch (error) {
        source.problem = error instanceof ListFormatError ? 'changed' : 'unreachable';
        console.error(`watch: ${id} kept its last good copy`, error instanceof Error ? error.message : error);
      }
      try {
        this.save();
      } catch (error) {
        console.error('watch: could not save', error);
      }
    }
  }

  private async read(id: SourceId, at: string): Promise<void> {
    const { fetchText, glossary, pauseMs = 400 } = this.options;
    if (id === 'sccs') {
      this.state.opinions = parseOpinions(await fetchText(SCCS_URL));
    } else if (id === 'pubmed') {
      const pause = () => new Promise<void>((done) => setTimeout(done, pauseMs));
      this.state.studies = await readStudies(fetchText, trackedNames(this.index, glossary), pause);
    } else {
      const { entries, updated } = parseList(id, await fetchText(LIST_SOURCES[id].url));
      // The very first reading is the starting point: it raises no alert.
      this.replace(this.state, { id, url: LIST_SOURCES[id].page, readAt: at, updated }, entries, { alert: this.state.sources[id].readAt !== null });
      this.cachedIndex = null;
    }
  }

  /** What concerns the products on my shelf. */
  report(shelf: readonly CareProduct[]): WatchReport {
    const { lists, changes, opinions, studies, sources } = this.state;
    const mine = shelfSubstances(shelf, this.index);
    const names = new Set(mine.map((s) => s.name));
    const sourceName = sourceNames();
    const types = reviewNames();
    const concerns = (o: Opinion): Substance[] => {
      const title = asWords(o.title);
      return mine.filter((s) => s.cas.some((c) => o.cas.includes(c)) || (inciKey(s.name).length >= 6 && title.includes(asWords(s.name))));
    };
    const readings: WatchReading[] = [
      ...opinions.flatMap((o): WatchReading[] => {
        const about = concerns(o).map((s) => s.name);
        return about.length ? [{ kind: 'opinion', title: o.title, url: o.url, date: o.date, detail: null, about }] : [];
      }),
      ...studies.flatMap((s): WatchReading[] => {
        const about = s.about.filter((name) => names.has(name));
        return about.length ? [{ kind: 'study', title: s.title, url: `https://pubmed.ncbi.nlm.nih.gov/${s.id}/`, date: s.date, detail: `${types[s.type] ?? s.type}, ${s.journal}`, about }] : [];
      }),
    ];
    return {
      on: this.options.on,
      alerts: changes.length > 0 && mine.length > 0 ? shelfAlerts(changes, shelf, this.changedIndex()) : [],
      readings: [...readings.filter((r) => r.kind === 'opinion').slice(0, 20), ...readings.filter((r) => r.kind === 'study').slice(0, 20)],
      sources: SOURCE_IDS.map((id) => {
        const list = lists.sources.find((s) => s.id === id);
        return { id, name: sourceName[id], readAt: list?.readAt ?? sources[id].readAt, updated: list?.updated ?? null, problem: sources[id].problem };
      }),
    };
  }
}
