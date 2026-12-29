import type { CareProduct, MizanEvent } from './events';
import { FR_COSMETICS } from './fr.cosmetics';
import { addFrench, num, t, tn } from './i18n';

addFrench(FR_COSMETICS);

/**
 * Cosmetics: read an ingredient list as printed on a pack and look each name up in the official
 * lists (CosIng annexes, edlists.org). Labels give no doses, so there is no percentage: only a
 * status that can be traced to a list, and "not recognised" when a name can't be read. The score
 * made from these statuses is in cosmetics-score.ts.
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
    .replace(/\s+/g, ' ')
    .replace(/(\d) ?['’′]{0,3} ?[,/-] ?(?=\d)/g, '$1X')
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
  /** Names in brackets after it: often the official name of a common one. */
  aside: string[];
  /** Brackets cut the name in two: without what they hold, it may be another substance. */
  broken: boolean;
  /** What is printed in brackets after it: a translation, or another ingredient. */
  inside: LabelItem[];
  nano: boolean;
  /** Printed after "may contain" or "+/-": not in every shade or batch. */
  mayContain: boolean;
}

export interface ParsedLabel {
  items: LabelItem[];
  /**
   * What surrounds the list: a heading, footnotes, codes, an address. Sometimes the list goes on
   * there (second list of a kit), which only shows once the names are looked up.
   */
  around: LabelItem[][];
  /** The text stops in the middle ("…") or was too long. */
  cut: boolean;
}

/** Text is made of single spaces before any of these runs, and every repeat is bounded: a hostile text can't slow them down. */
const HEADER = /\b(?:ingr[eé]dien[a-zé]{0,10}|inci|composition)\b(?:[^:,\n]{0,40}:| ?;)/i;
const HEADER_WORD = /^[^\p{L}\d]{0,20}(?:ingr[eé]dient[a-zé]{0,10}|inci)\b[\s/:.-]{0,10}/iu;
const NEXT_HEADER = /\b(?:(?:in)?active |other )?(?:ingr[eé]dien[a-zé]{0,10}|inci) ?[:;]/gi;
const MAY_CONTAIN = /\+ ?\/ ?-|±|\b(?:may|can) contain\b|\bpeut contenir\b|\bkann enthalten\b|\bpuede contener\b/i;
/** Factory code of a pack. */
const PACK_CODE = /\(? ?\bF\.? ?[I1L]\.? ?L\.?[ :.]{0,4}[A-Z]{0,2}\d{1,12}(?:[/ ]\d{1,6}){0,2} ?\)?/gi;
const NOTE = "(?:ingr[eé]d|issu|from\\b|certifi|organic|origin|d.origine|produit|natur|composant|component|constitu|conten|agricul|provenant|obtain|made\\b|bio\\b)";
/** A note on where an ingredient comes from, alone in its brackets or between two separators. */
const NOTE_IN_BRACKETS = new RegExp(`\\( ?\\* ?${NOTE}[^(),;:]{0,120}\\)`, 'gi');
const NOTE_ONLY = new RegExp(`^${NOTE}[^,;:]{0,100}\\b(?:biologi|organi|natur|agricult|farming|bio\\b|essential oils?|huiles? essentielles?)[a-zé]{0,10}$`, 'i');
/** What follows the list on a pack: factory codes, addresses, footnotes, warnings. */
const TAIL = [
  /\(? ?\bF\.? ?[I1L]\.? ?L\.?(?=[ :.]{0,4}[A-Z]?\d)/i,
  new RegExp(`\\* ?:? ?(?=${NOTE})`, 'i'),
  /\b\d{1,3}(?:[.,]\d{1,4})? ?% ?(?:of|du|des|de|d.|total|natur|ingr)\b/i,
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
      else if ((c === '-' || c === '–' || c === '—') && /[\s)]/.test(text[i - 1] ?? '')) cut(i);
      // Not after "NO." or an initial, which belong to the name.
      else if (c === '.' && /(?:[\p{L}\d]{3}|[\s)])$/u.test(text.slice(Math.max(0, i - 3), i))) cut(i);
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

/** Words around a name: "Contient du fluorure de sodium", "INGREDIENTS Cyclopentasiloxane". */
const AROUND = /^(?:(?:in)?active )?ingr[eé]di\w* |^(?:contient|contains|contiene) (?:(?:du|de|des) )?|^du | à$/giu;

const EDGE = ' .,:;/+-';
/** Without marks, percentages and stray punctuation at both ends. */
function tidy(text: string): string {
  const s = text
    .replace(/[*†°"“”«»<>_]/g, ' ')
    .replace(/\d{1,6}(?:[.,]\d{1,6})? ?%/g, ' ')
    .replace(/\s+/g, ' ');
  let from = 0;
  let to = s.length;
  while (from < to && EDGE.includes(s.charAt(from))) from++;
  while (to > from && EDGE.includes(s.charAt(to - 1))) to--;
  return s.slice(from, to);
}

const MAX_DEPTH = 4;

function itemsOf(chunk: string, mayContain: boolean, level = 0): LabelItem[] {
  const groups: string[] = [];
  let outer = '';
  let depth = 0;
  let group = '';
  // Brackets deeper than anything printed on a pack are read as one long name: not recognised.
  for (const c of level < MAX_DEPTH ? chunk : chunk.replace(/[()]/g, ' ')) {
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
  const read = groups.map((text) => ({ text, names: splitNames(text) }));
  const single = read.filter((g) => g.names.length === 1).map((g) => g.text);
  const nested = read.filter((g) => g.names.length > 1).flatMap((g) => g.names.flatMap((part) => itemsOf(part, mayContain, level + 1)));
  const nano = /\bnano\b|^\W{0,20}colloidal\b/i.test(outer) || single.some((g) => /\bnano\b/i.test(g));
  const withoutNano = (s: string) => tidy(tidy(s.replace(/\bnano\b/gi, ' ')).replace(AROUND, ' '));

  const main = withoutNano(outer);
  const isName = (s: string) => /[\p{L}]{2}|\d{5}/u.test(s);
  const candidates = [main, withoutNano(chunk.replace(/[()]/g, ' '))].filter(isName);
  const aside = single.map(withoutNano).filter(isName);
  const label = tidy(nested.length ? outer : chunk).slice(0, 120);
  if (candidates.length === 0 || !label) return nested;
  const inside = single.flatMap((g) => itemsOf(g, mayContain, level + 1));
  return [{ label, candidates: [...new Set(candidates)], aside, broken: /[\p{L}\d]\W*\([^()]*\)\W*\p{L}/u.test(chunk), inside, nano, mayContain }, ...nested];
}

/** Items of a piece of text, always present first, then those it may contain. */
function read(text: string): LabelItem[] {
  const lines = (text.match(/[,;]/g)?.length ?? 0) < 3;
  const flat = lines ? text.replace(/\n/g, ', ') : text.replace(/-\n/g, '-').replace(/\n/g, ' ');
  const may = MAY_CONTAIN.exec(flat);
  const always = may ? flat.slice(0, may.index) : flat;
  const maybe = may ? flat.slice(may.index + may[0].length).replace(new RegExp(MAY_CONTAIN, 'gi'), ' ') : '';
  const items = (part: string, mayContain: boolean) => splitNames(balance(part)).flatMap((chunk) => itemsOf(chunk, mayContain));
  return [...items(always, false), ...items(maybe, true)];
}

export function parseIngredients(input: string): ParsedLabel {
  let cut = input.length > MAX_TEXT;
  let text = input
    .slice(0, MAX_TEXT)
    // Footnote marks: read as digits they would turn PEG-4² into PEG-42.
    .replace(/[¹²³⁰⁴-⁹†°*]/g, '*')
    .replace(/[™®©]/g, ' ')
    .normalize('NFKC')
    .replace(/&(?:quot|gt|lt|nbsp|#\d{1,5});/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/\r\n?|\\n/g, '\n')
    .replace(/[\u0000-\u0009\u000b-\u001f\u007f\u00ad\u200b-\u200f\ufeff]/g, ' ')
    .replace(/[[{]/g, '(')
    .replace(/[\]}]/g, ')')
    .replace(/[•·●∙⋅‧▪|¤]/g, ',')
    .replace(/[^\S\n]+/g, ' ')
    .replace(/ ?\n[\n ]*/g, '\n')
    .replace(/\*[* ]*/g, '* ')
    .replace(/\bC ?\. ?[I1l] ?\. ?(?=\d{5})/g, 'CI ')
    .replace(/\( ?(?:and|et|und|y|e) ?\)/gi, ',')
    // "Benzophenone - 4"
    .replace(/(\p{L}) ?- (\d{1,2})(?=\s*(?:[,;.)]|$| - ))/gu, '$1-$2')
    // The sentence of toothpastes: "Contains Sodium Fluoride (1450 ppm F)", "Contient du fluorure d'étain et du fluorure de sodium".
    .replace(/\b(?:(?:it )?contains|contient|contiene|bevat|enth[aä]lt|et du|and)\b(?=[^,;]{0,60}fluor)/gi, ',')
    .replace(/\btotal fluoride content\b|(?: [àa])? p\/p(?![\p{L}\d])|\bw\/[wv]\b|\b\d{3,4} ?ppm\b(?: (?:de |of )?fl?[a-zú]*)?/giu, ' ')
    .replace(NOTE_IN_BRACKETS, ' ');

  if (/(?:\.{3}|…)$/.test(text.trimEnd())) cut = true;
  text = text.replace(/\.{3,}|…/g, ',');

  const around: string[] = [];
  const header = HEADER.exec(text);
  if (header) around.push(text.slice(0, header.index));
  text = header ? text.slice(header.index + header[0].length) : text.replace(HEADER_WORD, '');
  text = text.replace(NEXT_HEADER, ', ');
  const first = text.search(/[,;\n]/);
  if (first >= 0) {
    const ends = TAIL.map((marker) => text.slice(first).search(marker)).filter((at) => at >= 0);
    if (ends.length) {
      const end = first + Math.min(...ends);
      around.push(text.slice(end).replace(PACK_CODE, ', '));
      text = text.slice(0, end);
    }
  }
  const items = read(text);
  return {
    items: items.slice(0, MAX_ITEMS),
    around: around.map((part) => read(part).filter((i) => !NOTE_ONLY.test(i.label)).slice(0, MAX_ITEMS)),
    cut: cut || items.length > MAX_ITEMS,
  };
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
  // On a lip balm or a jelly it means the refined one, not crude oil.
  PETROLEUM: 'PETROLATUM',
  PETROLEUMJELLY: 'PETROLATUM',
  EAUPURIFIEE: 'AQUA',
  SODIUMHYDROXYDE: 'SODIUMHYDROXIDE',
  GLYCERINE: 'GLYCERIN',
  // Printed after the official name on American packs: "HELIANTHUS ANNUUS SEED OIL / SUNFLOWER SEED OIL".
  // American names of UV filters, trade names and French words.
  AVOBENZONE: 'BUTYLMETHOXYDIBENZOYLMETHANE',
  OCTINOXATE: 'ETHYLHEXYLMETHOXYCINNAMATE',
  OCTYLMETHOXYCINNAMATE: 'ETHYLHEXYLMETHOXYCINNAMATE',
  OCTISALATE: 'ETHYLHEXYLSALICYLATE',
  OCTYLSALICYLATE: 'ETHYLHEXYLSALICYLATE',
  ENSULIZOLE: 'PHENYLBENZIMIDAZOLESULFONICACID',
  OXYBENZONE: 'BENZOPHENONE3',
  GALAXOLIDE: 'HEXAMETHYLINDANOPYRAN',
  LILIAL: 'BUTYLPHENYLMETHYLPROPIONAL',
  LYRAL: 'HYDROXYISOHEXYL3CYCLOHEXENECARBOXALDEHYDE',
  PYRITHIONEZINC: 'ZINCPYRITHIONE',
  BUTYLHYDROXYTOLUENE: 'BHT',
  BUTYLATEDHYDROXYTOLUENE: 'BHT',
  BUTYLATEDHYDROXYANISOLE: 'BHA',
  ACIDESALICYLIQUE: 'SALICYLICACID',
  FLUORUREDESODIUM: 'SODIUMFLUORIDE',
  SODIUMFLOURIDE: 'SODIUMFLUORIDE',
  NATRIUMFLUORIDE: 'SODIUMFLUORIDE',
  NATRIUMFLUORID: 'SODIUMFLUORIDE',
  FLUORURODISODIO: 'SODIUMFLUORIDE',
  FLUORURODESODIO: 'SODIUMFLUORIDE',
  FLUORUREDETAIN: 'STANNOUSFLUORIDE',
  MONOFLUOROPHOSPHATEDESODIUM: 'SODIUMMONOFLUOROPHOSPHATE',
  FRAGANCE: 'PARFUM',
  SHEABUTTER: 'BUTYROSPERMUMPARKIIBUTTER',
  SUNFLOWERSEEDOIL: 'HELIANTHUSANNUUSSEEDOIL',
  COCONUTOIL: 'COCOSNUCIFERAOIL',
  SOYBEANOIL: 'GLYCINESOJAOIL',
  AVOCADOOIL: 'PERSEAGRATISSIMAOIL',
  SWEETALMONDOIL: 'PRUNUSAMYGDALUSDULCISOIL',
  CASTORSEEDOIL: 'RICINUSCOMMUNISSEEDOIL',
  APRICOTKERNELOIL: 'PRUNUSARMENIACAKERNELOIL',
  PALMOIL: 'ELAEISGUINEENSISOIL',
  GRAPESEEDOIL: 'VITISVINIFERASEEDOIL',
  JOJOBASEEDOIL: 'SIMMONDSIACHINENSISSEEDOIL',
  OLIVEFRUITOIL: 'OLEAEUROPAEAFRUITOIL',
  SESAMESEEDOIL: 'SESAMUMINDICUMSEEDOIL',
  MEADOWFOAMSEEDOIL: 'LIMNANTHESALBASEEDOIL',
  ARGANIASPINOSAOIL: 'ARGANIASPINOSAKERNELOIL',
  COCOASEEDBUTTER: 'THEOBROMACACAOSEEDBUTTER',
  MANGOSEEDBUTTER: 'MANGIFERAINDICASEEDBUTTER',
  RICEBRANOIL: 'ORYZASATIVABRANOIL',
  RICEBRANWAX: 'ORYZASATIVABRANWAX',
  RICESTARCH: 'ORYZASATIVASTARCH',
  CORNSTARCH: 'ZEAMAYSSTARCH',
  CARNAUBAWAX: 'COPERNICIACERIFERACERA',
  CIREDECARNAUBA: 'COPERNICIACERIFERACERA',
  CANDELILLAWAX: 'CANDELILLACERA',
  CIREDECANDELILLA: 'CANDELILLACERA',
  CIREDABEILLE: 'CERAALBA',
  CIREMICROCRISTALLINE: 'CERAMICROCRISTALLINA',
  HUILEMINERALE: 'PARAFFINUMLIQUIDUM',
  MIEL: 'MEL',
  SELMARIN: 'MARISSAL',
  EAUDEMER: 'MARISAQUA',
  SUGARCANEEXTRACT: 'SACCHARUMOFFICINARUMEXTRACT',
  LEMONFRUITEXTRACT: 'CITRUSLIMONFRUITEXTRACT',
  LEMONPEELEXTRACT: 'CITRUSLIMONPEELEXTRACT',
  LEMONPEELOIL: 'CITRUSLIMONPEELOIL',
  APPLEFRUITEXTRACT: 'PYRUSMALUSFRUITEXTRACT',
  ROSEMARYLEAFEXTRACT: 'ROSMARINUSOFFICINALISLEAFEXTRACT',
  PEPPERMINTEXTRACT: 'MENTHAPIPERITAEXTRACT',
  PEPPERMINTOIL: 'MENTHAPIPERITAOIL',
  GINGERROOTEXTRACT: 'ZINGIBEROFFICINALEROOTEXTRACT',
  OATKERNELEXTRACT: 'AVENASATIVAKERNELEXTRACT',
  CARMINE: 'CI75470',
  CHROMIUMOXIDEGREENS: 'CI77288',
  CHROMIUMHYDROXIDEGREEN: 'CI77289',
  MANGANESEVIOLET: 'CI77742',
  FERRICFERROCYANIDE: 'CI77510',
  BISMUTHOXYCHLORIDE: 'CI77163',
  ALUMINUMPOWDER: 'CI77000',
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
  /** Every known name. */
  all(): Iterable<Substance>;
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
    // Only brackets at the end: "Tris (nonylphenyl) phosphite" isn't any "tris phosphite".
    main: main.map((part) => part.replace(/(?:\s[([][^()[\]]*[)\]])+\s*$/, ' ')),
    aside: annex ? [] : [...short.matchAll(/\s\(([^()]{5,80})\)/g)].map((m) => m[1] ?? ''),
  };
}

/** Several extracts of a plant, or a polymer and what it is made of, can share one CAS number. */
const SHARES_CAS = /\b(?:OIL|EXTRACT|WATER|CERA|WAX|POWDER|JUICE|PEEL|LEAF|FLOWER|SEED|FRUIT|BARK|WOOD|ROOT|HERB|RESIN|BALSAM)\b|POLYMER/i;

/** Words after a colour number that only repeat it: "CI 77891 TITANIUM DIOXIDE", "CI 19140 YELLOW 5 LAKE". */
const COLOUR_WORDS =
  /^(?:RED|YELLOW|BLUE|GREEN|BLACK|WHITE|ORANGE|BROWN|VIOLET|PINK|ROUGE|JAUNE|BLEU|NOIR|BLANC|VERT|LAKE|ALUMINUM|BARIUM|CALCIUM|IRON|OXIDES?|OXYDES?|DE|FER|TITANIUM|DIOXIDE|DIOXYDE|TITANE|MICA|FDC|DC|EXT|NO|\d)*$/;

const MAX_ASKED = 100_000;

export function buildCareIndex(data: ListData, glossary: Glossary): CareIndex {
  const known = new Map<string, Substance>();
  const casUses = new Map<string, number>();
  for (const [name, cas] of glossary) {
    const key = inciKey(name);
    if (!key || known.has(key)) continue;
    known.set(key, { key, name, cas });
    for (const c of cas) casUses.set(c, (casUses.get(c) ?? 0) + 1);
  }
  // Two names in three have no CAS number in the glossary: a line about that one name gives it.
  for (const entry of data.entries) {
    const keys = new Set(entry.names.map(inciKey));
    const [key = ''] = keys;
    const substance = keys.size === 1 && !entry.conditional && !entry.nano ? known.get(key) : undefined;
    if (substance?.cas.length === 0 && entry.cas.length > 0) known.set(key, { ...substance, cas: entry.cas });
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

  const look = (name: string): Substance | null => {
    const key = inciKey(name);
    const direct = known.get(ALIASES[key] ?? key) ?? (key.length >= 6 ? blurred.get(lookAlike(key)) : null);
    if (direct) return direct;
    // Colours: "Cl 77891", "77891", "CI 77891 TITANIUM DIOXIDE", "CI 15850:1".
    const colour = /^(?:C[IL1])?([1-7]\d{4})(?!\d{2})/.exec(key);
    return colour && COLOUR_WORDS.test(key.slice(colour[0].length)) ? (known.get(`CI${colour[1]}`) ?? null) : null;
  };

  // The same few thousand names come back on every label: remembering them makes reading the whole
  // database several times quicker.
  const asked = new Map<string, Substance | null>();
  const find = (name: string): Substance | null => {
    let found = asked.get(name);
    if (found === undefined) {
      found = look(name);
      if (asked.size >= MAX_ASKED) asked.clear();
      if (name.length <= 100) asked.set(name, found);
    }
    return found;
  };

  return {
    sources: new Map(data.sources.map((s) => [s.id, s])),
    find,
    all: () => known.values(),
    entriesFor(substance, nano) {
      const found = new Set<ListEntry>();
      for (const cas of substance.cas) {
        for (const entry of byCas.get(cas) ?? []) {
          // Plants share one CAS number between many extracts. When the annex spells out which
          // ingredients it means, a shared number alone proves nothing. A single substance does
          // have its own number: a ban on it always counts.
          const shared = entry.list !== 'annex-II' || SHARES_CAS.test(substance.name);
          const vague = shared && entry.list.startsWith('annex') && entry.names.length > 0 && (casUses.get(cas) ?? 0) > 1;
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
  /** Not recognised, but it looks like this banned, disrupting or evaluated ingredient. */
  resembles?: string;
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

function cmrText(entry: ListEntry): string {
  const effects = { carcinogenic: t('cancer'), mutagenic: t('genetic damage'), reprotoxic: t('harm to fertility or the unborn child') };
  const words = (suspected: boolean) => [...new Set(entry.cmr?.filter((c) => c.suspected === suspected).map((c) => effects[c.kind]))].join(', ');
  const sure = words(false);
  const maybe = words(true);
  return [sure && t('Classified as a cause of {effects}.', { effects: sure }), maybe && t('Suspected cause of {effects}.', { effects: maybe })].filter(Boolean).join(' ');
}

type Limit = { kind: 'dose'; max: number } | { kind: 'product' | 'limit' | 'conditions' };

function limitOf(entry: ListEntry): Limit {
  const max = oneLine(entry.max ?? '');
  const where = oneLine(entry.where ?? '');
  const plain = /^(\d{1,3}(?:[.,]\d{1,6})?) ?%(?: \([a-z -]{1,30}\))?$/i.exec(max)?.[1];
  if (plain && !where) return { kind: 'dose', max: Number(plain.replace(',', '.')) };
  if (max.includes('%')) return { kind: where || /\b[ab]\)/.test(max) ? 'product' : 'limit' };
  return { kind: 'conditions' };
}

/** Never reads as dangerous: it says what the rule is. The full text comes with the finding. */
function limitText(entry: ListEntry): string {
  const limit = limitOf(entry);
  switch (limit.kind) {
    case 'dose':
      return t('Allowed up to {max}%.', { max: num(limit.max) });
    case 'product':
      return t('Allowed up to a limit that depends on the product.');
    case 'limit':
      return t('Allowed up to a limit.');
    case 'conditions':
      return t('Allowed under conditions.');
  }
}

/**
 * CYCLOMETHICONE stands for four substances, and only one of them is banned. A name is only partly
 * banned when no line of annex II is about it and some of its CAS numbers are on none of them.
 */
function partlyBanned(entry: ListEntry, substance: Substance, entries: readonly ListEntry[]): boolean {
  if (!substance.cas.some((c) => entry.cas.includes(c))) return false;
  const bans = entries.filter((e) => e.list === 'annex-II' && !e.conditional);
  if (bans.some((e) => inciKey(e.name).includes(substance.key))) return false;
  return substance.cas.some((c) => !bans.some((e) => e.cas.includes(c)));
}

/** Status and plain reason of one line of a list, among all those about the same substance. */
function readEntry(entry: ListEntry, substance: Substance, entries: readonly ListEntry[]): { status: CareStatus; reason: string } {
  const limited = (reason: string) => ({ status: 'limited' as const, reason });
  switch (entry.list) {
    case 'annex-II': {
      if (!entry.conditional) {
        if (partlyBanned(entry, substance, entries)) return limited(t('One of the forms sold under this name is banned. The label does not say which form is used.'));
        return { status: 'banned', reason: [t('Banned in cosmetics sold in the EU.'), cmrText(entry)].filter(Boolean).join(' ') };
      }
      const text = entry.name;
      if (/hair dye/i.test(text)) return limited(t('Banned in hair dyes. Other uses follow their own rules.'));
      if (/as a fragrance ingredient/i.test(text)) return limited(t('Banned as a fragrance. Other uses follow their own rules.'));
      if (/normal content in/i.test(text)) return limited(t('Allowed at the level naturally present in the plant. The pure substance is banned.'));
      if (/refining history/i.test(text)) return limited(t('Allowed only when fully refined. Poorly refined grades are banned.'));
      if (/contain/i.test(text)) return limited(t('Allowed only when it is pure enough. Impure grades are banned.'));
      return limited(t('Allowed only in the cases the law sets out, banned otherwise.'));
    }
    case 'annex-III':
      return limited(entry.allergen ? t('Fragrance allergen. The label must name it above a very small dose. It matters if you are allergic to it.') : limitText(entry));
    case 'annex-IV': {
      const free = !oneLine(`${entry.where ?? ''}${entry.max ?? ''}${entry.other ?? ''}`);
      return free ? { status: 'unlisted', reason: t('Colour allowed in cosmetics.') } : limited(t('Colour allowed under conditions, such as purity, dose or type of product.'));
    }
    case 'annex-V':
      return limited(`${t('Preservative.')} ${limitText(entry)}`);
    case 'annex-VI':
      return limited(`${t('UV filter.')} ${limitText(entry)}`);
    case 'ed-I':
      return {
        status: 'disruptor',
        reason: entry.effects === 'environment' ? t('Recognised in the EU as an endocrine disruptor, for its effects on wildlife.') : t('Recognised in the EU as an endocrine disruptor.'),
      };
    case 'ed-II':
      return { status: 'evaluation', reason: t('Being evaluated in the EU as a possible endocrine disruptor. Not proven.') };
    case 'ed-III':
      return { status: 'evaluation', reason: t('One national authority considers it an endocrine disruptor. The EU has not concluded.') };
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
function ruleText(entry: ListEntry): string | null {
  if (entry.list === 'annex-II') return clip(oneLine(entry.name), 350);
  const where = oneLine(entry.where ?? '');
  const max = oneLine(entry.max ?? '');
  const other = oneLine(entry.other ?? '');
  const kinds = byLetter(where);
  const doses = byLetter(max);
  const paired = kinds && doses && kinds.size === doses.size && [...kinds.keys()].every((k) => (doses.get(k) ?? 'x'.repeat(99)).length <= 60);
  const dose = paired ? [...kinds].map(([k, kind]) => `${kind}: ${doses.get(k)}`).join('. ') : limitOf(entry).kind !== 'dose' ? [where, max].filter(Boolean).join(': ') : where;
  return clip([dose.replace(/\.$/, ''), other].filter(Boolean).join('. '), 350) || null;
}

function findingOf(entry: ListEntry, substance: Substance, entries: readonly ListEntry[], index: CareIndex): Finding {
  const source = index.sources.get(entry.list);
  const { status, reason } = readEntry(entry, substance, entries);
  return {
    status,
    reason,
    list: entry.list,
    ref: entry.ref,
    rule: status === 'limited' && !entry.allergen ? ruleText(entry) : null,
    url: entry.page ?? source?.url ?? '',
    date: source?.updated ?? source?.readAt.slice(0, 10) ?? '',
  };
}

const rank = (s: CareStatus) => CARE_STATUSES.indexOf(s);

/** All the lists say of a substance, worst first. */
function assess(substance: Substance, nano: boolean, index: CareIndex): { entries: ListEntry[]; findings: Finding[]; status: CareStatus } {
  // Named in annexes III to VI: it is allowed under those conditions, so not flatly banned.
  const listed = index.entriesFor(substance, nano);
  const allowed = listed.some((e) => /^annex-(III|IV|V|VI)$/.test(e.list));
  const entries = listed.map((e) => (allowed && e.list === 'annex-II' ? { ...e, conditional: true as const } : e));
  const findings = entries
    .map((e) => findingOf(e, substance, entries, index))
    // Lists have several lines for one ingredient (every length of NONOXYNOL): said once.
    .filter((f, i, all) => all.findIndex((o) => o.list === f.list && o.reason === f.reason && o.rule === f.rule) === i)
    .sort((a, b) => rank(a.status) - rank(b.status));
  return { entries, findings, status: findings[0]?.status ?? 'unlisted' };
}

/** Banned, disrupting or under evaluation: what a score depends on most. */
export const isSerious = (status: CareStatus) => status === 'banned' || status === 'disruptor' || status === 'evaluation';

/**
 * Banned as free substances, but alone on a label they are what is left of a longer name:
 * "STYRENE/ACRYLATES COPOLYMER", "STEARAMIDOPROPYL DIMETHYLAMINE", "BENZOPHENONE-4".
 * Neither accused nor scored: they are said to be unread, and close to a banned name.
 */
const LEFTOVERS = new Set(['STYRENE', 'BUTADIENE', 'ACRYLONITRILE', 'DIMETHYLAMINE', 'BENZOPHENONE']);
const isPiece = (name: string, index: CareIndex) => LEFTOVERS.has(inciKey(name)) || !index.find(name);

interface Spelling {
  key: string;
  name: string;
  digits: string;
  letters: Uint8Array;
}
interface Spellings {
  /** By key, then by length: to compare with what can't be read. */
  serious: Map<string, string>;
  seriousByLength: Map<number, Spelling[]>;
  harmless: Map<number, Spelling[]>;
  /** Every word of a known name, with the serious name when no other name has that word. */
  words: Map<string, string | null>;
  /** Answers already given, by key. */
  asked: Map<string, string | null>;
}
const spellings = new WeakMap<CareIndex, Spellings>();

function spellingsOf(index: CareIndex): Spellings {
  let kept = spellings.get(index);
  if (!kept) {
    kept = { serious: new Map(), seriousByLength: new Map(), harmless: new Map(), words: new Map(), asked: new Map() };
    for (const s of index.all()) {
      const serious = !LEFTOVERS.has(s.key) && isSerious(assess(s, false, index).status);
      // Capitals: the name of an ingredient, not the title of a banned drug.
      const official = serious && s.name === s.name.toUpperCase();
      for (const word of wordsIn(s.name)) kept.words.set(word, official && kept.words.get(word) !== null ? s.name : null);
      if (serious) kept.serious.set(s.key, s.name);
      push(serious ? kept.seriousByLength : kept.harmless, s.key.length, { key: s.key, name: s.name, digits: digitsOf(s.key), letters: lettersOf(s.key) });
    }
    // "Avonenzone" is a misspelt alias.
    for (const [key, target] of Object.entries(ALIASES)) {
      const name = kept.serious.get(target);
      if (name) push(kept.seriousByLength, key.length, { key, name, digits: digitsOf(key), letters: lettersOf(key) });
    }
    spellings.set(index, kept);
  }
  return kept;
}

/** The words that carry a name, without the short ones. */
const wordsIn = (text: string) => text.toUpperCase().match(/[A-Z]{3,}/g) ?? [];
const digitsOf = (key: string) => key.replace(/\D/g, '');
/** How many of each letter: comparing them is much quicker than comparing the names. */
const lettersOf = (key: string) => {
  const counts = new Uint8Array(26);
  for (let i = 0; i < key.length; i++) {
    const at = key.charCodeAt(i) - 65;
    if (at >= 0) counts[at] = (counts[at] ?? 0) + 1;
  }
  return counts;
};
/** A changed letter makes two counts differ by one. */
const mayBeWithin = (a: Uint8Array, b: Uint8Array, max: number) => {
  let left = 2 * max;
  for (let i = 0; i < 26; i++) if ((left -= Math.abs((a[i] ?? 0) - (b[i] ?? 0))) < 0) return false;
  return true;
};

/** Letters to change between two names, or more than `max`. */
function distance(a: string, b: string, max: number): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next.push(Math.min((row[j] ?? 0) + 1, (next[j - 1] ?? 0) + 1, (row[j - 1] ?? 0) + (a[i - 1] === b[j - 1] ? 0 : 1)));
    if (Math.min(...next) > max) return max + 1;
    row = next;
  }
  return row[b.length] ?? 0;
}

/** Short names differ by a letter from too many others. */
const tolerance = (length: number) => (length < 8 ? 0 : length < 14 ? 1 : length < 25 ? 2 : 4);

/** The serious name a few letters away from this key. */
function closeTo(key: string, { seriousByLength, harmless, asked }: Spellings): string | null {
  const before = asked.get(key);
  if (before !== undefined) return before;
  const [digits, letters] = [digitsOf(key), lettersOf(key)];
  const within = (names: Map<number, Spelling[]>, max: number) => {
    for (let length = key.length - max; length <= key.length + max; length++) {
      const close = names.get(length)?.find((s) => s.digits === digits && mayBeWithin(s.letters, letters, max) && distance(key, s.key, max) <= max);
      if (close) return close;
    }
    return null;
  };
  const close = within(seriousByLength, tolerance(key.length));
  // "TRETHANOLAMINE" is nearer to TRIETHANOLAMINE than to DIETHANOLAMINE.
  const found = close && !within(harmless, distance(key, close.key, tolerance(key.length)) - 1) ? close.name : null;
  if (asked.size >= MAX_ASKED) asked.clear();
  asked.set(key, found);
  return found;
}

/** A word this long that only one kind of name has is enough: "METHOXYDIBENZOYLMETHANE". */
const TELLING = 12;

/** The serious ingredient that a text nothing recognises could be, misspelt or stuck to other words. */
function lookalike(text: string, index: CareIndex): string | null {
  const alone = index.find(text);
  if (alone && LEFTOVERS.has(alone.key)) return alone.name;
  if (/POLYMER|ACRYL/i.test(text)) return null;
  const known = spellingsOf(index);
  const telling = wordsIn(text).find((word) => word.length >= TELLING && known.words.get(word));
  if (telling) return known.words.get(telling) ?? null;
  const words = wordsOf(text)
    .flatMap((w) => w.split(/[/.,:;]/))
    .map((w) => ({ key: inciKey(w), odd: wordsIn(w).some((word) => !known.words.has(word)) }))
    .filter((w) => w.key)
    .slice(0, 60);
  for (let from = 0; from < words.length; from++) {
    let key = '';
    // Words that are all spelled right are another name: "ETHYLENE GLYCOL" isn't "METHYLENE GLYCOL".
    let odd = false;
    for (const word of words.slice(from, from + 5)) {
      key += word.key;
      odd ||= word.odd;
      if (key.length > 60) break;
      const found = known.serious.get(ALIASES[key] ?? key) ?? (odd && key.length >= 8 ? closeTo(key, known) : null);
      if (found) return found;
    }
  }
  return null;
}

/** Words of the longest names. */
const MAX_WORDS = 14;

/** "STYRENE/ACRYLATE COPOLYMER" is one polymer, not free styrene. */
const slashParts = (text: string) => (text.includes('/') && !/POLYMER|ACR[YI][LI]/i.test(text) ? text.split('/').filter((part) => part.trim()) : []);

/** One name, or its translations around slashes. Every part has to be known: half a name isn't one. */
function lookUp(text: string, index: CareIndex): Substance[] | null {
  const whole = index.find(text);
  if (whole && LEFTOVERS.has(whole.key)) return null;
  if (whole) return [whole];
  const found = slashParts(text).map((part) => index.find(part));
  if (found.length === 0 || !found.every((s) => s !== null)) return null;
  // "CI 77288 / CHROMIUM OXIDE GREENS": the number is the ingredient, the rest its name.
  const colour = found.find((s) => /^CI\d{5}$/.test(s.key));
  return colour ? [colour] : found;
}

/** Hyphens between letters may be separators: names are compared without them anyway. */
const wordsOf = (text: string) =>
  text
    .replace(/ ?\/ ?/g, '/')
    .replace(/(\p{L})-(?=\p{L})/gu, '$1 ')
    .split(' ');

/** Missing separators ("GLYCERIN DIMETHICONE"): cut only if every word belongs to a known name. */
function segment(text: string, index: CareIndex): Substance[] | null {
  const words = wordsOf(text);
  if (words.length < 2) return null;
  // Fewest names that cover the first words, and the last of them.
  const best: ({ names: number; from: number; found: Substance[] } | null)[] = [{ names: 0, from: 0, found: [] }, ...words.map(() => null)];
  for (let end = 1; end <= words.length; end++) {
    for (let from = Math.max(0, end - MAX_WORDS); from < end; from++) {
      const before = best[from];
      const now = best[end];
      if (!before || (now && now.names <= before.names + 1)) continue;
      const found = lookUp(words.slice(from, end).join(' '), index);
      if (found?.every((s) => s.key.length >= 3)) best[end] = { names: before.names + 1, from, found };
    }
  }
  const all: Substance[] = [];
  for (let at = words.length; at > 0; ) {
    const step = best[at];
    if (!step) return null;
    all.unshift(...step.found);
    at = step.from;
  }
  return all;
}

/** One name read on the label. `substance: null`: not recognised. */
interface NameRead {
  item: LabelItem;
  substance: Substance | null;
}

/** Names that stand for a mixture: what the brackets add is part of the list. */
const MIXTURES = new Set(['PARFUM', 'AROMA']);

/** "LILIAL/BUTYLPHENYL METHYLPROPIONAL": the known half counts, and the other shows as not recognised. */
function halves(item: LabelItem, index: CareIndex): NameRead[] {
  const parts = slashParts(item.candidates[0] ?? '').map((part) => ({ part: part.trim(), substance: index.find(part) }));
  if (!parts.some((p) => p.substance)) return [{ item, substance: null }];
  return parts.map(({ part, substance }) => ({ item: { ...item, label: part.slice(0, 120), candidates: [part] }, substance }));
}

/** Words outside the brackets when they are a common name: "ORGANIC SWEET ALMOND OIL (PRUNUS…)". */
const MAX_COMMON = 4;

function resolve(item: LabelItem, index: CareIndex): NameRead[] {
  const first = <T>(names: readonly string[], look: (name: string) => T | null): T | null => names.reduce<T | null>((found, name) => found ?? look(name), null);
  const main = item.candidates[0] ?? '';
  const whole = item.broken ? lookUp(item.candidates[1] ?? '', index) : null;
  let found = whole ?? first(item.candidates, (name) => lookUp(name, index)) ?? segment(main, index);
  // Never an accusation on a name whose middle was left out.
  if (item.broken && !whole && found?.some((s) => isSerious(assess(s, item.nano, index).status))) found = null;
  // Brackets only speak for a short name: a long one is a list whose separators are missing.
  if (!found && main.split(' ').length <= MAX_COMMON) {
    found = first(item.aside, (name) => lookUp(name, index));
    // "Butyphenyl Methylpropional (Fragrance)" isn't just a fragrance.
    if (found?.every((s) => PLAIN_WORDS.has(s.name)) && lookalike(main, index)) found = null;
  }

  const reads: NameRead[] = found ? found.map((substance) => ({ item, substance })) : halves(item, index);
  const lead = reads[0]?.substance;
  for (const { item: inner, substance } of item.inside.flatMap((i) => resolve(i, index))) {
    if (!substance) {
      if (lead && MIXTURES.has(lead.key)) reads.push({ item: inner, substance });
      continue;
    }
    // A translation or a synonym, unless it is another substance.
    if (reads.some((r) => r.substance?.key === substance.key || r.substance?.cas.some((c) => substance.cas.includes(c)))) continue;
    // "CI 77891 (TITANIUM DIOXIDE)": the number says it all, except about a ban.
    if (lead && /^CI\d/.test(lead.key) && !index.entriesFor(substance, true).some((e) => !e.conditional && (e.list === 'annex-II' || e.list.startsWith('ed-')))) continue;
    reads.push({ item: inner, substance });
  }
  return reads;
}

/** Also words of ordinary sentences: alone, they don't prove that a text is a list. */
export const PLAIN_WORDS = new Set(['AQUA', 'PARFUM', 'AROMA', 'ALCOHOL']);

/** Names cut by stray separators: "STEARAMIDOPROPYL, DIMETHYLAMINE", "Tetramethyl Acetyl - octahydronaphtha - lenes". */
function rejoin(items: readonly LabelItem[], index: CareIndex): LabelItem[] {
  const out: LabelItem[] = [];
  const join = (parts: readonly LabelItem[]): LabelItem | null => {
    const names = parts.map((p) => p.candidates[0] ?? '');
    const last = parts.at(-1);
    if (!last || parts.slice(0, -1).some((p) => p.inside.length > 0) || !names.some((n) => isPiece(n, index))) return null;
    const whole = names.join(' ');
    return index.find(whole) ? { ...last, label: parts.map((p) => p.label).join(' ').slice(0, 120), candidates: [whole] } : null;
  };
  for (let i = 0; i < items.length; ) {
    let count = Math.min(3, items.length - i);
    let joined: LabelItem | null = null;
    while (count > 1 && !(joined = join(items.slice(i, i + count)))) count--;
    out.push(joined ?? (items[i] as LabelItem));
    i += count;
  }
  return out;
}

/** Every name of a label, with what goes on after a footnote or a code when it is still the list. */
function readLabel(text: string, index: CareIndex): { reads: NameRead[]; cut: boolean } {
  const { items, around, cut } = parseIngredients(text);
  const reads = rejoin(items, index).flatMap((item) => resolve(item, index));
  for (const part of around) {
    const more = part.map((item) => resolve(item, index));
    const isName = (r: NameRead[]) => r.some(({ substance }) => substance && substance.key.length >= 5 && !PLAIN_WORDS.has(substance.key));
    // Sentences around the list are left out; from the first known name to the last, it is a list.
    const from = more.findIndex(isName);
    if (from >= 0) reads.push(...more.slice(from, more.findLastIndex(isName) + 1).flat());
  }
  return { reads, cut };
}

function headline(counts: Record<CareStatus, number>): { verdict: CareStatus; text: string } {
  const verdict = CARE_STATUSES.find((s) => s !== 'unknown' && counts[s] > 0) ?? 'unlisted';
  const all = counts.unknown === 0;
  switch (verdict) {
    case 'banned':
      return { verdict, text: tn(counts.banned, 'Contains an ingredient banned in the EU.', 'Contains {n} ingredients banned in the EU.') };
    case 'disruptor':
      return { verdict, text: tn(counts.disruptor, 'Contains a recognised endocrine disruptor.', 'Contains {n} recognised endocrine disruptors.') };
    case 'evaluation':
      return { verdict, text: tn(counts.evaluation, 'Contains an ingredient under evaluation as an endocrine disruptor.', 'Contains {n} ingredients under evaluation as endocrine disruptors.') };
    case 'limited':
      return {
        verdict,
        text: `${all ? t('Nothing banned, no known disruptor.') : t('Nothing banned and no known disruptor among the names read.')} ${tn(counts.limited, 'One ingredient has a legal limit.', '{n} ingredients have a legal limit.')}`,
      };
    default:
      return {
        verdict: 'unlisted',
        text: all
          ? t('None of its ingredients is on the lists we read. That is not a proof of safety.')
          : t('None of the names read is on the lists we read. That is not a proof of safety.'),
      };
  }
}

/** Above this share of unreadable names, the list is too damaged for a verdict. */
const MAX_UNKNOWN = 0.34;
/** A long text that can't be split hides several names: one for every three words. */
const namesIn = (item: LabelItem) => Math.ceil((item.candidates[0] ?? '').split(' ').length / 3);

export function careSheet(text: string | null, index: CareIndex): CareSheet {
  const { reads, cut } = readLabel(text ?? '', index);
  if (reads.length === 0) return { state: 'missing', headline: t('No ingredient list yet, so no verdict.'), verdict: null, ingredients: [] };

  const ingredients: SheetIngredient[] = [];
  const seen = new Map<string, SheetIngredient>();
  let hidden = 0;
  for (const { item, substance } of reads) {
    if (!substance) {
      hidden += namesIn(item);
      const resembles = lookalike(item.label, index);
      ingredients.push({ label: item.label, name: null, status: 'unknown', findings: [], allergen: false, mayContain: item.mayContain, ...(resembles ? { resembles } : {}) });
      continue;
    }
    const before = seen.get(substance.key);
    if (before) {
      before.mayContain &&= item.mayContain;
      continue;
    }
    const { entries, findings, status } = assess(substance, item.nano, index);
    const ingredient: SheetIngredient = {
      label: [...item.candidates, ...item.aside].some((c) => index.find(c)?.key === substance.key) ? item.label : substance.name,
      name: substance.name,
      status,
      findings,
      allergen: entries.some((e) => e.allergen),
      mayContain: item.mayContain,
    };
    seen.set(substance.key, ingredient);
    ingredients.push(ingredient);
  }

  const counts = Object.fromEntries(CARE_STATUSES.map((s) => [s, ingredients.filter((i) => i.status === s).length])) as Record<CareStatus, number>;
  const damaged = hidden / (hidden + seen.size) > MAX_UNKNOWN;
  if (cut || damaged) {
    const why = cut ? t('The list is cut short, so no verdict.') : t('Too many names could not be read, so no verdict.');
    const found = counts.banned ? t('The part read has an ingredient banned in the EU.') : counts.disruptor ? t('The part read has a recognised endocrine disruptor.') : '';
    return { state: 'partial', verdict: null, headline: [why, found].filter(Boolean).join(' '), ingredients };
  }
  const { verdict, text: sentence } = headline(counts);
  const unread = counts.unknown === 0 ? '' : tn(counts.unknown, 'One name was not recognised.', '{n} names were not recognised.');
  return { state: 'complete', verdict, headline: [sentence, unread].filter(Boolean).join(' '), ingredients };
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
  /** 'shampoo', 'baby-shampoo'… (pipeline/mizan_pipeline/kinds.py), null when unknown. */
  kind: string | null;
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

/** The whole sentence for each list: French changes its words with the list. */
function changeText(kind: ListChange['kind'], list: ListId): string {
  const names: Record<ListId, string> = {
    'annex-II': t('EU list of banned substances'),
    'annex-III': t('EU list of restricted substances'),
    'annex-IV': t('EU list of allowed colours'),
    'annex-V': t('EU list of allowed preservatives'),
    'annex-VI': t('EU list of allowed UV filters'),
    'ed-I': t('list of recognised endocrine disruptors'),
    'ed-II': t('list of substances under EU evaluation'),
    'ed-III': t('list of national evaluations'),
  };
  const values = { list: names[list] };
  if (kind === 'added') return t('Added to the {list}.', values);
  return kind === 'removed' ? t('Removed from the {list}.', values) : t('Rules changed in the {list}.', values);
}

/**
 * Changes that touch an ingredient of a product on my shelf, newest first. `index` holds the
 * changed lines only (`changes.map((c) => c.entry)`): the same matching rules as the sheet.
 */
export function shelfAlerts(changes: readonly ListChange[], shelf: readonly CareProduct[], index: CareIndex): WatchAlert[] {
  const alerts = new Map<string, WatchAlert>();
  const changeOf = new Map(changes.map((c) => [c.entry, c]));
  for (const product of shelf) {
    if (!product.onShelf || !product.ingredients) continue;
    for (const { item, substance } of readLabel(product.ingredients, index).reads) {
      if (!substance) continue;
      const entries = index.entriesFor(substance, item.nano);
      for (const entry of entries) {
        const change = changeOf.get(entry);
        if (!change) continue;
        const alert = alerts.get(change.id) ?? {
          id: change.id,
          at: change.at,
          ingredient: substance.name,
          message: changeText(change.kind, entry.list),
          reason: change.kind === 'removed' ? t('This list no longer mentions it.') : readEntry(entry, substance, entries).reason,
          url: entry.page ?? index.sources.get(entry.list)?.url ?? '',
          products: [],
        };
        if (!alert.products.some((p) => p.productId === product.productId)) alert.products.push({ productId: product.productId, name: product.name });
        alerts.set(change.id, alert);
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
    for (const { substance } of readLabel(product.ingredients, index).reads) if (substance) found.set(substance.key, substance);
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
