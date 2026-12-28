import type { CareProduct, MizanEvent } from './events';

/**
 * Cosmetics: read an ingredient list as printed on a pack and look each name up in the official
 * lists (CosIng annexes, edlists.org). Labels give no doses, so there is no score and no percentage:
 * only a status that can be traced to a list, and "not recognised" when a name can't be read.
 * Pure: the lists themselves are read by apps/server.
 */

export const LIST_IDS = ['annex-II', 'annex-III', 'annex-IV', 'annex-V', 'annex-VI', 'ed-I', 'ed-II', 'ed-III'] as const;
export type ListId = (typeof LIST_IDS)[number];

/** Worst first. `unlisted`: on none of the lists read. `unknown`: the name isn't a known ingredient. */
export const CARE_STATUSES = ['banned', 'disruptor', 'evaluation', 'limited', 'unlisted', 'unknown'] as const;
export type CareStatus = (typeof CARE_STATUSES)[number];

/** One line of an official list. Texts are kept as published. */
export interface ListEntry {
  list: ListId;
  /** Reference number in the annex, or the substance id on edlists.org. */
  ref: string;
  name: string;
  /** Ingredient (INCI) names the list gives for this line. */
  names: string[];
  cas: string[];
  /** Product types, highest dose and other conditions (annexes III to VI). */
  where?: string;
  max?: string;
  other?: string;
  /** Carcinogenic, mutagenic or toxic for reproduction. `suspected` = category 2. */
  cmr?: { kind: 'carcinogenic' | 'mutagenic' | 'reprotoxic'; suspected: boolean }[];
  /** Annex II lines that only ban some uses, forms or purities. */
  conditional?: true;
  /** The line is only about the nano form. */
  nano?: true;
  /** Fragrance allergen that the label must name. */
  allergen?: true;
  /** What an endocrine disruptor was listed for. */
  effects?: 'health' | 'environment' | 'both';
  /** Page of this very substance, when the source has one. */
  page?: string;
}

export interface ListSource {
  id: ListId;
  url: string;
  /** When we read it. */
  readAt: string;
  /** Date the source gives for its last update, YYYY-MM-DD. */
  updated: string | null;
}

export interface ListData {
  sources: ListSource[];
  entries: ListEntry[];
}

/** Official ingredient names, with CAS numbers when known. */
export type Glossary = readonly (readonly [name: string, cas: readonly string[]])[];

const MAX_TEXT = 10_000;
const MAX_ITEMS = 300;

/**
 * Letters and digits only, so spacing, hyphens, accents, case and British spelling never matter.
 * Punctuation between two digits does: PEG-3,2' isn't PEG-32.
 */
export function inciKey(name: string): string {
  return name
    .slice(0, 400)
    .normalize('NFKD')
    .toUpperCase()
    .replace(/(\d)\s*['’′]*\s*[,/-]\s*(?=\d)/g, '$1X')
    .replace(/[^A-Z0-9]/g, '')
    .replace(/SULPH/g, 'SULF')
    .replace(/ALUMINIUM/g, 'ALUMINUM')
    .replace(/HYDROLYSED/g, 'HYDROLYZED');
}

/** Letters a photo reader mixes up. */
const lookAlike = (key: string) => key.replace(/[L1]/g, 'I').replace(/0/g, 'O');

/** CAS numbers found in a text, with a valid check digit. */
export function casNumbers(text: string): string[] {
  const found = text.slice(0, 5000).match(/(?<!\d)\d{2,7}-\d{2}-\d(?!\d)/g) ?? [];
  return [...new Set(found)].filter((cas) => {
    const digits = cas.replace(/-/g, '').split('').map(Number);
    const check = digits.pop();
    return digits.reverse().reduce((sum, d, i) => sum + d * (i + 1), 0) % 10 === check;
  });
}

/* ---------- reading a label ---------- */

export interface LabelItem {
  /** As printed, tidied. */
  label: string;
  /** Names to try, best first. */
  candidates: string[];
  nano: boolean;
  /** Printed after "may contain" or "+/-": not in every shade or batch. */
  mayContain: boolean;
}

export interface ParsedLabel {
  items: LabelItem[];
  /** The text stops in the middle ("…") or was too long. */
  cut: boolean;
}

const HEADER = /\b(?:ingr[eé]dien[a-zé]*|inci|composition)\b(?:[^:,\n]{0,40}:|\s*;)/i;
const HEADER_WORD = /^[^\p{L}\d]*(?:ingr[eé]dient[a-zé]*|inci)\b[\s/:.-]*/iu;
const MAY_CONTAIN = /\+\s*\/\s*-|±|\b(?:may|can) contain\b|\bpeut contenir\b|\bkann enthalten\b|\bpuede contener\b/i;
/** What follows the list on a pack: factory codes, addresses, footnotes, warnings. */
const TAIL = [
  /\(?\s*\bF\.?\s?[I1L]\.?\s?L\.?(?=[\s:.]*[A-Z]?\d)/i,
  /[*¹²³†°]+\s*:?\s*(?=(?:ingr[eé]d|issu|from\b|certifi|organic|origin|d.origine|produit|natur|composant|component|constitu|conten|agricul|provenant|obtain|made\b|bio\b))/i,
  /\b\d{1,3}(?:[.,]\d+)?\s?%\s*(?:of|du|des|de|d.|total|natur|ingr)\b/i,
  /\b(?:made in|fabriqu[ée]|distribu[ée]|manufactured|not for sale|keep out|tenir hors|pr[ée]cautions?|warnings?|avertissements?|mode d.emploi|directions|dermatologically|test[ée] sous)\b/i,
  /\b(?:www\.|https?:)/i,
];

const isDigit = (c: string | undefined) => c !== undefined && c >= '0' && c <= '9';

/** A comma inside a chemical name: `1,2-hexanediol`, `N,N-dimethyl…`. */
function commaInName(text: string, i: number): boolean {
  const before = text.slice(Math.max(0, i - 6), i);
  const after = text.slice(i + 1, i + 8);
  if (/\d['’′]*$/.test(before) && isDigit(after[0])) return !(/(?:^|\D)\d{5}$/.test(before) && /^\d{5}(?:\D|$)/.test(after));
  return /(?:^|[^\p{L}])[NOSnos]$/u.test(before) && /^[NOSnos]\d?'?[-,]/.test(after);
}

/**
 * Split at separators outside brackets. Also used for the lists of names in the CosIng files.
 */
export function splitNames(text: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let from = 0;
  const cut = (i: number, skip = 1) => {
    parts.push(text.slice(from, i));
    from = i + skip;
  };
  for (let i = 0; i < text.length && parts.length < MAX_ITEMS * 2; i++) {
    const c = text[i];
    if (c === '(') depth++;
    else if (c === ')') depth = Math.max(0, depth - 1);
    else if (depth > 0) continue;
    else if (c === ';') cut(i);
    else if (c === ',') {
      if (!commaInName(text, i)) cut(i);
    } else if (/\s/.test(text[i + 1] ?? '')) {
      if (c === ':') cut(i);
      else if ((c === '-' || c === '–' || c === '—') && /\s/.test(text[i - 1] ?? '')) cut(i);
      // Not after "NO." or an initial, which belong to the name.
      else if (c === '.' && /[\p{L}\d]{3}$/u.test(text.slice(Math.max(0, i - 3), i))) cut(i);
    }
  }
  parts.push(text.slice(from));
  return parts.map((s) => s.trim()).filter(Boolean);
}

/** Brackets with no partner would swallow the rest of the list: turn them into spaces. */
function balance(text: string): string {
  const out = text.split('');
  const open: number[] = [];
  for (let i = 0; i < out.length; i++) {
    if (out[i] === '(') open.push(i);
    else if (out[i] === ')') {
      if (open.length) open.pop();
      else out[i] = ' ';
    }
  }
  for (const i of open) out[i] = ' ';
  return out.join('');
}

const tidy = (s: string) =>
  s
    .replace(/[*†°"“”«»<>_]+/g, ' ')
    .replace(/\d+(?:[.,]\d+)?\s?%/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[\s.,:;/+-]+|[\s.,:;/+-]+$/g, '');

function itemsOf(chunk: string, mayContain: boolean, level = 0): LabelItem[] {
  const groups: string[] = [];
  let outer = '';
  let depth = 0;
  let group = '';
  for (const c of chunk) {
    if (c === '(') {
      if (depth++ > 0) group += c;
    } else if (c === ')') {
      depth = Math.max(0, depth - 1);
      if (depth > 0) group += c;
      else {
        groups.push(group);
        group = '';
        outer += ' ';
      }
    } else if (depth > 0) group += c;
    else outer += c;
  }
  const nested = level < 2 ? groups.filter((g) => splitNames(g).length > 1) : [];
  const single = groups.filter((g) => !nested.includes(g));
  const nano = /\bnano\b|^\W*colloidal\b/i.test(outer) || single.some((g) => /\bnano\b/i.test(g));
  const withoutNano = (s: string) => tidy(s.replace(/\bnano\b/gi, ' '));

  const main = withoutNano(outer);
  const candidates = [main, withoutNano(chunk.replace(/[()]/g, ' ')), ...single.map(withoutNano)].filter((s) => /[\p{L}]{2}|\d{5}/u.test(s));
  const label = tidy(nested.length ? outer : chunk).slice(0, 120);
  const own: LabelItem[] = candidates.length && label ? [{ label, candidates: [...new Set(candidates)], nano, mayContain }] : [];
  return [...own, ...nested.flatMap((g) => splitNames(g).flatMap((part) => itemsOf(part, mayContain, level + 1)))];
}

export function parseIngredients(input: string): ParsedLabel {
  let cut = input.length > MAX_TEXT;
  let text = input
    .slice(0, MAX_TEXT)
    .normalize('NFKC')
    .replace(/&(?:quot|gt|lt|nbsp|#\d{1,5});/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0009\u000b-\u001f\u007f\u00ad\u200b-\u200f\ufeff]/g, ' ')
    .replace(/[[{]/g, '(')
    .replace(/[\]}]/g, ')')
    .replace(/[•·●∙⋅‧▪|¤]/g, ',')
    .replace(/\bC\s?\.\s?[I1l]\s?\.\s?(?=\d{5})/g, 'CI ');

  const header = HEADER.exec(text);
  text = header ? text.slice(header.index + header[0].length) : text.replace(HEADER_WORD, '');
  const first = text.search(/[,;\n]/);
  if (first >= 0) {
    for (const marker of TAIL) {
      const at = text.slice(first).search(marker);
      if (at >= 0) text = text.slice(0, first + at);
    }
  }
  if (/(?:\.{3}|…)\s*$/.test(text.trimEnd())) cut = true;
  text = text.replace(/\.{3,}|…/g, ',');

  const lines = (text.match(/[,;]/g)?.length ?? 0) < 3;
  text = lines ? text.replace(/\n+/g, ', ') : text.replace(/-\n\s*/g, '-').replace(/\n+/g, ' ');

  const may = MAY_CONTAIN.exec(text);
  const always = may ? text.slice(0, may.index) : text;
  const maybe = may ? text.slice(may.index + may[0].length).replace(new RegExp(MAY_CONTAIN, 'gi'), ' ') : '';
  const read = (part: string, mayContain: boolean) => splitNames(balance(part)).flatMap((chunk) => itemsOf(chunk, mayContain));
  const items = [...read(always, false), ...read(maybe, true)];
  return { items: items.slice(0, MAX_ITEMS), cut: cut || items.length > MAX_ITEMS };
}

/* ---------- looking names up ---------- */

/** Common label words for ingredients whose official name is Latin or English. */
const ALIASES: Record<string, string> = {
  WATER: 'AQUA',
  EAU: 'AQUA',
  AGUA: 'AQUA',
  ACQUA: 'AQUA',
  WASSER: 'AQUA',
  PURIFIEDWATER: 'AQUA',
  FRAGRANCE: 'PARFUM',
  PERFUME: 'PARFUM',
  FLAVOR: 'AROMA',
  FLAVOUR: 'AROMA',
  ETHANOL: 'ALCOHOL',
  MINERALOIL: 'PARAFFINUMLIQUIDUM',
  EAUPURIFIEE: 'AQUA',
  SODIUMHYDROXYDE: 'SODIUMHYDROXIDE',
  GLYCERINE: 'GLYCERIN',
};

export interface Substance {
  key: string;
  /** Official name. */
  name: string;
  cas: readonly string[];
}

export interface CareIndex {
  sources: ReadonlyMap<ListId, ListSource>;
  /** The official name behind a spelling, or null. */
  find(name: string): Substance | null;
  entriesFor(substance: Substance, nano: boolean): ListEntry[];
}

function push<K, V>(map: Map<K, V[]>, key: K, value: V): void {
  const list = map.get(key);
  if (!list) map.set(key, [value]);
  else if (!list.includes(value)) list.push(value);
}

/** Names inside the title of a line: "Propyl 4-hydroxybenzoate; Propylparaben", "Methyl … (Methylparaben)". */
function titleNames({ list, name }: ListEntry): { main: string[]; aside: string[] } {
  const annex = list.startsWith('annex');
  const short = name.slice(0, 300).replace(/\(?\bnano\b\)?/gi, ' ');
  const parts = short.split(/;|\band (?:its|their)\b|,? (?:when|if|except|with the exception|unless)\b/i).slice(0, 4);
  // Annex titles go on with chemical synonyms and "its esters": only the first part is safe.
  const main = annex ? parts.filter((part, i) => i === 0 || /\(INCI\)/i.test(part)) : parts;
  return {
    main: main.map((part) => part.replace(/\s[([][^()[\]]*[)\]]/g, ' ')),
    aside: annex ? [] : [...short.matchAll(/\s\(([^()]{5,80})\)/g)].map((m) => m[1] ?? ''),
  };
}

export function buildCareIndex(data: ListData, glossary: Glossary): CareIndex {
  const known = new Map<string, Substance>();
  const casUses = new Map<string, number>();
  for (const [name, cas] of glossary) {
    const key = inciKey(name);
    if (!key || known.has(key)) continue;
    known.set(key, { key, name, cas });
    for (const c of cas) casUses.set(c, (casUses.get(c) ?? 0) + 1);
  }
  const byName = new Map<string, ListEntry[]>();
  const byCas = new Map<string, ListEntry[]>();
  for (const entry of data.entries) {
    for (const name of entry.names) {
      const key = inciKey(name.replace(/\(?\bnano\b\)?/gi, ' '));
      if (key.length < 3) continue;
      push(byName, key, entry);
      if (!known.has(key)) known.set(key, { key, name, cas: entry.names.length === 1 ? entry.cas : [] });
    }
    const { main, aside } = titleNames(entry);
    for (const name of main) {
      const key = inciKey(name);
      if (key.length < 5) continue;
      push(byName, key, entry);
      if (!known.has(key)) known.set(key, { key, name: oneLine(name), cas: [] });
    }
    for (const name of aside) if (known.has(inciKey(name))) push(byName, inciKey(name), entry);
    for (const cas of entry.cas) push(byCas, cas, entry);
  }

  const blurred = new Map<string, Substance | null>();
  for (const [key, substance] of known) {
    const blur = lookAlike(key);
    // Two names that look the same: better not recognised than confused.
    blurred.set(blur, blurred.has(blur) ? null : substance);
  }

  const find = (name: string): Substance | null => {
    const key = inciKey(name);
    const direct = known.get(ALIASES[key] ?? key) ?? (key.length >= 6 ? blurred.get(lookAlike(key)) : null);
    if (direct) return direct;
    // Colours: "Cl 77891", "77891", "CI 77891 TITANIUM DIOXIDE", "CI 15850:1".
    const colour = /^(?:C[IL1])?([1-7]\d{4})(?!\d{2})/.exec(key)?.[1];
    return colour ? (known.get(`CI${colour}`) ?? null) : null;
  };

  return {
    sources: new Map(data.sources.map((s) => [s.id, s])),
    find,
    entriesFor(substance, nano) {
      const found = new Set<ListEntry>();
      for (const cas of substance.cas) {
        for (const entry of byCas.get(cas) ?? []) {
          // Plants share one CAS number between many extracts. When the annex spells out which
          // ingredients it means, a shared number alone proves nothing.
          const vague = entry.list.startsWith('annex') && entry.names.length > 0 && (casUses.get(cas) ?? 0) > 1;
          if (!vague) found.add(entry);
        }
      }
      for (const entry of byName.get(substance.key) ?? []) found.add(entry);
      return [...found].filter((e) => !e.nano || nano);
    },
  };
}

/* ---------- the sheet ---------- */

export interface Finding {
  status: CareStatus;
  list: ListId;
  ref: string;
  /** One plain sentence. */
  reason: string;
  /** The condition in full, when the sentence only says there is one. */
  rule: string | null;
  url: string;
  /** Date of the list, or the day it was read. */
  date: string;
}

export interface SheetIngredient {
  label: string;
  /** Official name; null when not recognised. */
  name: string | null;
  status: CareStatus;
  findings: Finding[];
  allergen: boolean;
  mayContain: boolean;
}

export interface CareSheet {
  /** `missing` and `partial` lists never get a verdict. */
  state: 'complete' | 'partial' | 'missing';
  headline: string;
  /** Worst status found, or null without a verdict. */
  verdict: CareStatus | null;
  ingredients: SheetIngredient[];
}

const oneLine = (s: string) => s.replace(/\s+/g, ' ').trim();
const clip = (s: string, max: number) => (s.length <= max ? s : `${s.slice(0, max - 1).trimEnd()}…`);

const CMR_WORD = { carcinogenic: 'cancer', mutagenic: 'genetic damage', reprotoxic: 'harm to fertility or the unborn child' } as const;

function cmrText(entry: ListEntry): string {
  if (!entry.cmr?.length) return '';
  const words = (suspected: boolean) => [...new Set(entry.cmr?.filter((c) => c.suspected === suspected).map((c) => CMR_WORD[c.kind]))].join(', ');
  const sure = words(false);
  const maybe = words(true);
  return `${sure ? ` Classified as a cause of ${sure}.` : ''}${maybe ? ` Suspected cause of ${maybe}.` : ''}`;
}

/** Never reads as dangerous: it says what the rule is. The full text comes with the finding. */
function limitText(entry: ListEntry): string {
  const max = oneLine(entry.max ?? '');
  const where = oneLine(entry.where ?? '');
  const plain = /^(\d[\d.,]*)\s?%(?: \([a-z -]{1,30}\))?$/i.exec(max);
  if (plain && !where) return `Allowed up to ${plain[1]?.replace(',', '.')}%.`;
  if (max.includes('%') && (where || /\b[ab]\)/.test(max))) return 'Allowed up to a limit that depends on the product.';
  if (max.includes('%')) return 'Allowed up to a limit.';
  return 'Allowed under conditions.';
}

/** Status and plain reason of one line of a list. */
export function readEntry(entry: ListEntry, substance?: Substance): { status: CareStatus; reason: string } {
  switch (entry.list) {
    case 'annex-II': {
      // CYCLOMETHICONE stands for four substances, and only one of them is banned.
      if (!entry.conditional && entry.cas.length > 0 && (substance?.cas ?? []).some((c) => !entry.cas.includes(c)) && substance?.cas.some((c) => entry.cas.includes(c))) {
        return { status: 'limited', reason: 'One of the forms sold under this name is banned. The label does not say which form is used.' };
      }
      if (!entry.conditional) return { status: 'banned', reason: `Banned in cosmetics sold in the EU.${cmrText(entry)}` };
      const text = entry.name;
      if (/hair dye/i.test(text)) return { status: 'limited', reason: 'Banned in hair dyes. Other uses follow their own rules.' };
      if (/as a fragrance ingredient/i.test(text)) return { status: 'limited', reason: 'Banned as a fragrance. Other uses follow their own rules.' };
      if (/normal content in/i.test(text)) return { status: 'limited', reason: 'Allowed at the level naturally present in the plant. The pure substance is banned.' };
      if (/refining history/i.test(text)) return { status: 'limited', reason: 'Allowed only when fully refined. Poorly refined grades are banned.' };
      if (/contain/i.test(text)) return { status: 'limited', reason: 'Allowed only when it is pure enough. Impure grades are banned.' };
      return { status: 'limited', reason: 'Allowed only in the cases the law sets out, banned otherwise.' };
    }
    case 'annex-III':
      if (entry.allergen) return { status: 'limited', reason: 'Fragrance allergen. The label must name it above a very small dose. It matters if you are allergic to it.' };
      return { status: 'limited', reason: limitText(entry) };
    case 'annex-IV': {
      const free = !oneLine(`${entry.where ?? ''}${entry.max ?? ''}${entry.other ?? ''}`);
      return free ? { status: 'unlisted', reason: 'Colour allowed in cosmetics.' } : { status: 'limited', reason: 'Colour allowed under conditions, such as purity, dose or type of product.' };
    }
    case 'annex-V':
      return { status: 'limited', reason: `Preservative. ${limitText(entry)}` };
    case 'annex-VI':
      return { status: 'limited', reason: `UV filter. ${limitText(entry)}` };
    case 'ed-I':
      return {
        status: 'disruptor',
        reason:
          entry.effects === 'environment'
            ? 'Recognised in the EU as an endocrine disruptor, for its effects on wildlife.'
            : 'Recognised in the EU as an endocrine disruptor.',
      };
    case 'ed-II':
      return { status: 'evaluation', reason: 'Being evaluated in the EU as a possible endocrine disruptor. Not proven.' };
    case 'ed-III':
      return { status: 'evaluation', reason: 'One national authority considers it an endocrine disruptor. The EU has not concluded.' };
  }
}

/** The parts of "(a) … (b) …", by letter; null when the text isn't built that way. */
function byLetter(text: string): Map<string, string> | null {
  const marks = [...text.matchAll(/(?:^|\s)\(?([a-h])\)\s/g)];
  if (marks.length === 0 || marks[0]?.index !== 0) return null;
  const parts = new Map<string, string>();
  marks.forEach((m, i) => parts.set(m[1] ?? '', text.slice(m.index + m[0].length, marks[i + 1]?.index).replace(/[;,.\s]+$/, '')));
  return parts.size === marks.length ? parts : null;
}

/** The condition as published, with each dose put next to its kind of product. */
function ruleText(entry: ListEntry, reason: string): string | null {
  if (entry.list === 'annex-II') return clip(oneLine(entry.name), 350);
  const where = oneLine(entry.where ?? '');
  const max = oneLine(entry.max ?? '');
  const other = oneLine(entry.other ?? '');
  const kinds = byLetter(where);
  const doses = byLetter(max);
  const paired = kinds && doses && kinds.size === doses.size && [...kinds.keys()].every((k) => (doses.get(k) ?? 'x'.repeat(99)).length <= 60);
  const dose = paired ? [...kinds].map(([k, kind]) => `${kind}: ${doses.get(k)}`).join('. ') : reason.includes('Allowed up to a') || !max.includes('%') ? [where, max].filter(Boolean).join(': ') : where;
  return clip([dose.replace(/\.$/, ''), other].filter(Boolean).join('. '), 350) || null;
}

function findingOf(entry: ListEntry, substance: Substance, index: CareIndex): Finding {
  const source = index.sources.get(entry.list);
  const { status, reason } = readEntry(entry, substance);
  return {
    status,
    reason,
    list: entry.list,
    ref: entry.ref,
    rule: status === 'limited' && !entry.allergen ? ruleText(entry, reason) : null,
    url: entry.page ?? source?.url ?? '',
    date: source?.updated ?? source?.readAt.slice(0, 10) ?? '',
  };
}

const rank = (s: CareStatus) => CARE_STATUSES.indexOf(s);

/** Missing separators ("GLYCERIN DIMETHICONE"): cut only if every word belongs to a known name. */
function segment(text: string, index: CareIndex): Substance[] | null {
  const words = text.split(/\s+/).slice(0, 25);
  if (words.length < 2) return null;
  const best: (Substance[] | null)[] = [[], ...words.map(() => null)];
  for (let end = 1; end <= words.length; end++) {
    for (let start = Math.max(0, end - 8); start < end; start++) {
      const before = best[start];
      const now = best[end];
      if (!before || (now && now.length <= before.length + 1)) continue;
      const found = index.find(words.slice(start, end).join(' '));
      if (found && found.key.length >= 3) best[end] = [...before, found];
    }
  }
  return best[words.length] ?? null;
}

function resolve(item: LabelItem, index: CareIndex): Substance[] {
  for (const name of item.candidates) {
    const found = index.find(name);
    if (found) return [found];
  }
  for (const name of item.candidates) {
    const parts = name.includes('/') ? name.split('/').slice(0, 8) : [];
    const found = parts.flatMap((part) => index.find(part) ?? []);
    if (found.length) return found.filter((s, i) => found.findIndex((o) => o.key === s.key) === i);
  }
  return item.candidates.slice(0, 1).flatMap((name) => segment(name, index) ?? []);
}

const count = (n: number, one: string, many: string) => (n === 1 ? one : many.replace('#', String(n)));

function headline(counts: Record<CareStatus, number>): { verdict: CareStatus; text: string } {
  const verdict = CARE_STATUSES.find((s) => s !== 'unknown' && counts[s] > 0) ?? 'unlisted';
  switch (verdict) {
    case 'banned':
      return { verdict, text: count(counts.banned, 'Contains an ingredient banned in the EU.', 'Contains # ingredients banned in the EU.') };
    case 'disruptor':
      return { verdict, text: count(counts.disruptor, 'Contains a recognised endocrine disruptor.', 'Contains # recognised endocrine disruptors.') };
    case 'evaluation':
      return {
        verdict,
        text: count(counts.evaluation, 'Contains an ingredient under evaluation as an endocrine disruptor.', 'Contains # ingredients under evaluation as endocrine disruptors.'),
      };
    case 'limited':
      return {
        verdict,
        text: count(counts.limited, 'Nothing banned, no known disruptor. One ingredient has a legal limit.', 'Nothing banned, no known disruptor. # ingredients have a legal limit.'),
      };
    default:
      return { verdict: 'unlisted', text: 'None of its ingredients is on the lists we read. That is not a proof of safety.' };
  }
}

/** Above this share of unreadable names, the list is too damaged for a verdict. */
const MAX_UNKNOWN = 0.34;

export function careSheet(text: string | null, index: CareIndex): CareSheet {
  const none = (state: 'missing' | 'partial', message: string, ingredients: SheetIngredient[] = []): CareSheet => ({ state, headline: message, verdict: null, ingredients });
  const { items, cut } = parseIngredients(text ?? '');
  if (items.length === 0) return none('missing', 'No ingredient list yet, so no verdict.');

  const ingredients: SheetIngredient[] = [];
  const seen = new Map<string, SheetIngredient>();
  for (const item of items) {
    const found = resolve(item, index);
    if (found.length === 0) {
      ingredients.push({ label: item.label, name: null, status: 'unknown', findings: [], allergen: false, mayContain: item.mayContain });
      continue;
    }
    for (const substance of found) {
      const before = seen.get(substance.key);
      if (before) {
        before.mayContain &&= item.mayContain;
        continue;
      }
      const entries = index.entriesFor(substance, item.nano);
      // Named in annexes III to VI: it is allowed under those conditions, so not flatly banned.
      const allowed = entries.some((e) => /^annex-(III|IV|V|VI)$/.test(e.list));
      const findings = entries
        .map((e) => findingOf(allowed && e.list === 'annex-II' ? { ...e, conditional: true } : e, substance, index))
        .sort((a, b) => rank(a.status) - rank(b.status));
      const ingredient: SheetIngredient = {
        label: found.length > 1 ? substance.name : item.label,
        name: substance.name,
        status: findings[0]?.status ?? 'unlisted',
        findings,
        allergen: entries.some((e) => e.allergen),
        mayContain: item.mayContain,
      };
      seen.set(substance.key, ingredient);
      ingredients.push(ingredient);
    }
  }

  const counts = Object.fromEntries(CARE_STATUSES.map((s) => [s, ingredients.filter((i) => i.status === s).length])) as Record<CareStatus, number>;
  if (cut) return none('partial', 'The list is cut short, so no verdict.', ingredients);
  if (counts.unknown / ingredients.length > MAX_UNKNOWN) return none('partial', 'Too many names could not be read, so no verdict.', ingredients);
  const { verdict, text: sentence } = headline(counts);
  const unread = counts.unknown === 0 ? '' : count(counts.unknown, ' One name was not recognised.', ' # names were not recognised.');
  return { state: 'complete', verdict, headline: sentence + unread, ingredients };
}

/* ---------- my products ---------- */

type Dated = Pick<MizanEvent, 'type' | 'occurredAt' | 'payload'>;

/** Latest version of every cosmetic I kept, newest first. `onShelf: false` ones are included. */
export function careProducts(events: readonly Dated[]): CareProduct[] {
  const latest = new Map<string, { at: string; product: CareProduct | null }>();
  for (const e of events) {
    if (e.type !== 'care_product' && e.type !== 'care_product_delete') continue;
    const payload = e.payload as CareProduct;
    const now = latest.get(payload.productId);
    if (now && now.at > e.occurredAt) continue;
    latest.set(payload.productId, { at: e.occurredAt, product: e.type === 'care_product' ? payload : null });
  }
  return [...latest.values()]
    .sort((a, b) => b.at.localeCompare(a.at))
    .flatMap(({ product }) => (product ? [product] : []));
}

/** A cosmetic of the server's read-only database (Open Beauty Facts). */
export interface BeautyProduct {
  code: string;
  name: string;
  brand: string | null;
  quantity: string | null;
  /** As typed by contributors; often missing. */
  ingredients: string | null;
  image: { key: string; rev: number } | null;
  /** Photo of the printed list, to type or check it. */
  listImage: { key: string; rev: number } | null;
}

/* ---------- the watch ---------- */

/** A line of an official list that appeared, changed or went away. */
export interface ListChange {
  id: string;
  at: string;
  kind: 'added' | 'changed' | 'removed';
  entry: ListEntry;
}

/** What makes two versions of a line different. Wording of names, spacing and order don't. */
const essence = (e: ListEntry) =>
  JSON.stringify([
    [...new Set(e.names.map(inciKey))].sort(),
    [...e.cas].sort(),
    [e.where, e.max, e.other].map((s) => inciKey(oneLine(s ?? '').replace(/,/g, '.').replace(/\./g, 'P')).slice(0, 400)),
    e.conditional ?? false,
    e.nano ?? false,
    e.allergen ?? false,
    e.effects ?? null,
    (e.cmr ?? []).map((c) => `${c.kind}${c.suspected}`).sort(),
  ]);

/** A line keeps its reference between versions; some references cover several lines. */
function keyed(entries: readonly ListEntry[]): Map<string, ListEntry> {
  const out = new Map<string, ListEntry>();
  for (const e of entries) {
    const base = `${e.list}:${e.ref}`;
    let key = base;
    for (let n = 2; out.has(key); n++) key = `${base}.${n}`;
    out.set(key, e);
  }
  return out;
}

/** What changed between two versions of the same list. */
export function listChanges(before: readonly ListEntry[], after: readonly ListEntry[], at: string): ListChange[] {
  const old = keyed(before);
  const now = keyed(after);
  const changes: ListChange[] = [];
  const add = (key: string, kind: ListChange['kind'], entry: ListEntry) => changes.push({ id: `${key}:${kind}:${at.slice(0, 10)}`.slice(0, 100), at, kind, entry });
  for (const [key, entry] of now) {
    const previous = old.get(key);
    if (!previous) add(key, 'added', entry);
    else if (essence(previous) !== essence(entry)) add(key, 'changed', entry);
  }
  for (const [key, entry] of old) if (!now.has(key)) add(key, 'removed', entry);
  return changes;
}

export interface WatchAlert {
  id: string;
  at: string;
  /** The ingredient as named on the list of my product. */
  ingredient: string;
  message: string;
  reason: string;
  url: string;
  products: { productId: string; name: string }[];
}

const LIST_NAME: Record<ListId, string> = {
  'annex-II': 'the EU list of banned substances',
  'annex-III': 'the EU list of restricted substances',
  'annex-IV': 'the EU list of allowed colours',
  'annex-V': 'the EU list of allowed preservatives',
  'annex-VI': 'the EU list of allowed UV filters',
  'ed-I': 'the list of recognised endocrine disruptors',
  'ed-II': 'the list of substances under EU evaluation',
  'ed-III': 'the list of national evaluations',
};

const CHANGE_TEXT: Record<ListChange['kind'], string> = { added: 'Added to {list}.', changed: 'Rules changed in {list}.', removed: 'Removed from {list}.' };

/**
 * Changes that touch an ingredient of a product on my shelf, newest first. `index` holds the
 * changed lines only (`changes.map((c) => c.entry)`): the same matching rules as the sheet.
 */
export function shelfAlerts(changes: readonly ListChange[], shelf: readonly CareProduct[], index: CareIndex): WatchAlert[] {
  const alerts = new Map<string, WatchAlert>();
  const changeOf = new Map(changes.map((c) => [c.entry, c]));
  for (const product of shelf) {
    if (!product.onShelf || !product.ingredients) continue;
    for (const item of parseIngredients(product.ingredients).items) {
      for (const substance of resolve(item, index)) {
        for (const entry of index.entriesFor(substance, item.nano)) {
          const change = changeOf.get(entry);
          if (!change) continue;
          const alert = alerts.get(change.id) ?? {
            id: change.id,
            at: change.at,
            ingredient: substance.name,
            message: CHANGE_TEXT[change.kind].replace('{list}', LIST_NAME[entry.list]),
            reason: change.kind === 'removed' ? 'This list no longer mentions it.' : readEntry(entry, substance).reason,
            url: entry.page ?? index.sources.get(entry.list)?.url ?? '',
            products: [],
          };
          if (!alert.products.some((p) => p.productId === product.productId)) alert.products.push({ productId: product.productId, name: product.name });
          alerts.set(change.id, alert);
        }
      }
    }
  }
  return [...alerts.values()].sort((a, b) => b.at.localeCompare(a.at));
}

/** Ingredients of the products on my shelf, to pick the studies and opinions that concern them. */
export function shelfSubstances(shelf: readonly CareProduct[], index: CareIndex): Substance[] {
  const found = new Map<string, Substance>();
  for (const product of shelf) {
    if (!product.onShelf || !product.ingredients) continue;
    for (const item of parseIngredients(product.ingredients).items) for (const s of resolve(item, index)) found.set(s.key, s);
  }
  return [...found.values()];
}

/** An opinion of the EU scientific committee, or a review of studies. Never changes a status. */
export interface WatchReading {
  kind: 'opinion' | 'study';
  title: string;
  url: string;
  /** As given by the source: "14 October 2026", "2026 Mar". */
  date: string | null;
  /** Journal and type of review. */
  detail: string | null;
  /** Ingredients of my products it is about. */
  about: string[];
}

export interface WatchSource {
  id: string;
  name: string;
  /** When this copy was read. */
  readAt: string | null;
  updated: string | null;
  /** Why the last try failed: the last good copy is still used. */
  problem: 'unreachable' | 'changed' | null;
}

export interface WatchReport {
  /** false = the weekly refresh is switched off on the server. */
  on: boolean;
  alerts: WatchAlert[];
  readings: WatchReading[];
  sources: WatchSource[];
}
