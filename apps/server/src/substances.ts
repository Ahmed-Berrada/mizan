import { casNumbers, inciKey, splitNames, type ListEntry, type ListId } from '@mizan/core';

import { ANNEX_NAMES, ED_NAMES } from './listnames';

/**
 * Readers for the official lists: CosIng annexes (CSV) and edlists.org (HTML tables). Pure: text in,
 * entries out. Used for the snapshot shipped with the app and for the weekly refresh. They throw
 * `ListFormatError` as soon as a file doesn't look like what we know: a list that changed shape must
 * never be half read.
 */

export class ListFormatError extends Error {}

export interface ParsedList {
  entries: ListEntry[];
  /** Date the source gives for its last update, YYYY-MM-DD. */
  updated: string | null;
}

interface SourceSpec {
  /** File read by the server. */
  url: string;
  /** Page to show to a person. */
  page: string;
  /** Fewer lines than this means a broken file. Counted on 2026-12-28, with some margin. */
  min: number;
}

const ANNEX_API = 'https://api.tech.ec.europa.eu/cosing20/1.0/api/annexes';
const ANNEX_PAGE = 'https://ec.europa.eu/growth/tools-databases/cosing/reference/annexes/list';
const ED = 'https://edlists.org';

const annex = (n: string, min: number): SourceSpec => ({ url: `${ANNEX_API}/${n}/export-csv`, page: `${ANNEX_PAGE}/${n}`, min });
const ed = (path: string, min: number): SourceSpec => ({ url: `${ED}/the-ed-lists/${path}`, page: `${ED}/the-ed-lists/${path}`, min });

export const LIST_SOURCES: Record<ListId, SourceSpec> = {
  'annex-II': annex('II', 1650),
  'annex-III': annex('III', 300),
  'annex-IV': annex('IV', 120),
  'annex-V': annex('V', 45),
  'annex-VI': annex('VI', 25),
  'ed-I': ed('list-i-substances-identified-as-endocrine-disruptors-by-the-eu', 90),
  'ed-II': ed('list-ii-substances-under-eu-investigation-endocrine-disruption', 60),
  'ed-III': ed('list-iii-substances-identified-as-endocrine-disruptors-by-participating-national-authorities', 5),
};

const MAX_ROWS = 20_000;
const MAX_CELL = 20_000;

/** RFC 4180, in one pass. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  const s = text.replace(/^\ufeff/, '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (s[i + 1] === '"') cell += s[++i];
      else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === ',') {
      row.push(cell);
      cell = '';
    } else if (c === '\n') {
      row.push(cell.replace(/\r$/, ''));
      rows.push(row);
      row = [];
      cell = '';
      if (rows.length > MAX_ROWS) throw new ListFormatError('too many rows');
    } else cell += c;
    if (cell.length > MAX_CELL) throw new ListFormatError('a cell is too long');
  }
  if (quoted) throw new ListFormatError('unfinished quote');
  if (cell || row.length) rows.push([...row, cell]);
  return rows;
}

const clean = (s: string | undefined, max: number) => (s ?? '').replace(/\u00ad/g, '').replace(/\s+/g, ' ').trim().slice(0, max);
const isoDate = (s: string) => /(\d{2})\/(\d{2})\/(\d{4})/.exec(s)?.slice(1).reverse().join('-') ?? null;

/** Annex II lines that only ban some uses, forms or purities of a substance. */
const CONDITIONAL = /\bwhen used\b|\bexcept|\bexception|\bunless\b|\bif (?:it|they|the)\b|\bprovided that\b|\bfor traces? level|\bsee annex\b/i;

const CMR_KIND = { carcinogenic: 'carcinogenic', mutagenic: 'mutagenic', reprotoxic: 'reprotoxic' } as const;

function cmrOf(text: string): ListEntry['cmr'] {
  const found = [...text.matchAll(/(carcinogenic|mutagenic|reprotoxic) cat\. ?(\d)/gi)].map((m) => ({
    kind: CMR_KIND[(m[1] ?? '').toLowerCase() as keyof typeof CMR_KIND],
    suspected: m[2] === '2',
  }));
  return found.length ? found : undefined;
}

const COLUMN = {
  ref: 'Reference Number',
  cas: 'CAS Number',
  ingredients: 'Identified INGREDIENTS or substances e.g.',
  cmr: 'CMR',
  where: 'Product Type, body parts',
  max: 'Maximum concentration in ready for use preparation',
  other: 'Other',
} as const;

/** Names of the ingredients of one line. `mixture`: the line is only about them together. */
function namesOf(...cells: string[]): { names: string[]; mixture: boolean } {
  const names = cells.flatMap((cell) => splitNames(cell.replace(/\s+/g, ' ').replace(/ \/ /g, ';'))).map((n) => clean(n, 150));
  // "CITRIC ACID (AND) SILVER CITRATE" rules the mixture, not citric acid on its own.
  const mixed = new Set(names.filter((n) => /\(and\)/i.test(n)).flatMap((n) => n.split(/ ?\(and\) ?/i).map(inciKey)));
  const kept = names.filter((n) => /[A-Za-z]{2}|\d{5}/.test(n) && n.length >= 3 && !mixed.has(inciKey(n)));
  return { names: [...new Set(kept)].slice(0, 400), mixture: mixed.size > 0 };
}

export function parseAnnex(id: Extract<ListId, `annex-${string}`>, csv: string): ParsedList {
  const rows = parseCsv(csv);
  const at = rows.findIndex((r) => r[0] === COLUMN.ref);
  const title = rows.slice(0, Math.max(at, 0)).find((r) => r[0]?.startsWith('ANNEX '));
  const header = rows[at];
  if (!header || title?.[0] !== id.replace('annex-', 'ANNEX ')) throw new ListFormatError(`${id}: header not found`);
  const col = (name: string, needed = true) => {
    const i = header.indexOf(name);
    if (i < 0 && needed) throw new ListFormatError(`${id}: no column "${name}"`);
    return i;
  };
  const limited = id !== 'annex-II';
  const iRef = col(COLUMN.ref);
  const iName = header.findIndex((h) => h.startsWith('Chemical name'));
  const iCas = col(COLUMN.cas);
  const iIngredients = col(COLUMN.ingredients);
  const iCmr = col(COLUMN.cmr);
  const iWhere = col(COLUMN.where, limited);
  const iMax = col(COLUMN.max, limited);
  const iOther = col(COLUMN.other, limited);
  const iGlossary = header.findIndex((h) => h.includes('Name of Common Ingredients Glossary'));
  if (iName < 0 || (limited && iGlossary < 0)) throw new ListFormatError(`${id}: no name column`);

  const entries: ListEntry[] = [];
  for (const row of rows.slice(at + 1)) {
    if (row.every((c) => !c.trim())) continue;
    if (row.length !== header.length) throw new ListFormatError(`${id}: a line has ${row.length} cells instead of ${header.length}`);
    const name = clean(row[iName], 600);
    const ref = clean(row[iRef], 20);
    if (!name || !ref || /^(?:moved|deleted)\b/i.test(name)) continue;
    const cell = (i: number, max: number) => (limited && i >= 0 ? clean(row[i], max) : '');
    const where = cell(iWhere, 500);
    const max = cell(iMax, 400);
    const other = cell(iOther, 600);
    const cmr = cmrOf(row[iCmr] ?? '');
    // The name a fragrance allergen must have on the label can differ: "Jasmine Oil/Extract".
    const allergen = id === 'annex-III' ? /presence of the substance.{0,60}?(?:must|shall) be indicated(?:\s*(?:as\s*)?[‘'“]([^’'”]{3,60})[’'”])?/i.exec(other) : null;
    const { names, mixture } = namesOf(row[iIngredients] ?? '', cell(iGlossary, 2000), allergen?.[1] ?? '', (ANNEX_NAMES[id]?.[ref] ?? []).join(';'));
    entries.push({
      list: id,
      ref,
      name,
      names,
      cas: mixture ? [] : casNumbers(row[iCas] ?? ''),
      ...(where ? { where } : {}),
      ...(max ? { max } : {}),
      ...(other ? { other } : {}),
      ...(cmr ? { cmr } : {}),
      ...(!limited && CONDITIONAL.test(name) ? { conditional: true as const } : {}),
      ...(/\bnano\b/i.test(name) ? { nano: true as const } : {}),
      ...(allergen ? { allergen: true as const } : {}),
    });
  }
  return { entries, updated: isoDate(title[1] ?? '') };
}

const ENTITY: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

/** Text of a piece of HTML: tags dropped, entities decoded once. Never used as HTML again. */
export function htmlText(html: string): string {
  return html
    .replace(/<[^<>]{0,2000}>/g, ' ')
    .replace(/&(?:#(\d{1,6})|#x([\da-f]{1,5})|(\w{2,6}));/gi, (all, dec: string | undefined, hex: string | undefined, name: string | undefined) => {
      if (name) return ENTITY[name.toLowerCase()] ?? all;
      const code = dec ? Number(dec) : parseInt(hex ?? '', 16);
      return code >= 32 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff) ? String.fromCodePoint(code) : ' ';
    })
    .replace(/\s+/g, ' ')
    .trim();
}

export function parseEdList(id: Extract<ListId, `ed-${string}`>, html: string): ParsedList {
  const start = html.indexOf('<tbody');
  const end = html.indexOf('</tbody>', start);
  if (start < 0 || end < 0 || html.indexOf('<tbody', end) >= 0) throw new ListFormatError(`${id}: expected one table`);
  const substances = new Map<string, ListEntry & { health: boolean; environment: boolean }>();
  const rows = html.slice(start, end).split('<tr ').slice(1);
  if (rows.length > MAX_ROWS) throw new ListFormatError('too many rows');
  for (const row of rows) {
    const ref = /substance-tr-(\d{1,8})\b/.exec(row)?.[1];
    const cells = new Map<string, string>();
    for (const cell of row.split('<td ').slice(1)) {
      const field = /headers="view-(?:field-)?([a-z-]+)-table-column"/.exec(cell)?.[1];
      if (field) cells.set(field, cell.slice(cell.indexOf('>') + 1));
    }
    const title = cells.get('title');
    const cas = cells.get('cas-no');
    const health = cells.get('health-effects');
    const environment = cells.get('environmental-effects');
    if (!ref || title === undefined || cas === undefined || health === undefined || environment === undefined) {
      throw new ListFormatError(`${id}: a line has other columns`);
    }
    const name = clean(htmlText(title), 600);
    if (!name) throw new ListFormatError(`${id}: a line has no name`);
    const path = /href="(\/substance\/[\w%.-]{1,200})"/.exec(title)?.[1];
    // A substance has one line per ruling: together they are one entry.
    const entry = substances.get(ref) ?? {
      list: id,
      ref,
      name,
      names: [...(ED_NAMES[ref] ?? [])],
      cas: casNumbers(htmlText(cas)),
      ...(path ? { page: `${ED}${path}` } : {}),
      health: false,
      environment: false,
    };
    entry.health ||= /^yes/i.test(htmlText(health));
    entry.environment ||= /^yes/i.test(htmlText(environment));
    substances.set(ref, entry);
  }
  const entries = [...substances.values()].map(({ health, environment, ...entry }): ListEntry => {
    const effects = health && environment ? 'both' : health ? 'health' : environment ? 'environment' : undefined;
    return { ...entry, ...(effects ? { effects } : {}) };
  });
  return { entries, updated: null };
}

export function parseList(id: ListId, body: string): ParsedList {
  const list = id.startsWith('annex-') ? parseAnnex(id as Extract<ListId, `annex-${string}`>, body) : parseEdList(id as Extract<ListId, `ed-${string}`>, body);
  if (list.entries.length < LIST_SOURCES[id].min) throw new ListFormatError(`${id}: only ${list.entries.length} lines`);
  return list;
}
