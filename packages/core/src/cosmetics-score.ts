import { inciKey, isSerious, PLAIN_WORDS, type CareSheet, type SheetIngredient } from './cosmetics';
import { FR_COSMETICS_SCORE } from './fr.cosmetics-score';
import { addFrench, t, tn } from './i18n';
import { labelFor, type ScoreLabel } from './score';

addFrench(FR_COSMETICS_SCORE);

/**
 * Score of a cosmetic, from the official statuses only (docs/SCORING.md, ADR 0007):
 * 1. the worst ingredient sets the highest score possible;
 * 2. every other ingredient banned, disrupting or under evaluation takes points off;
 * 3. a legal limit costs one point, ten at most: it is a normal, legal use.
 * It rates what the lists say of the names on the label. It is not a dose, a risk, or a proof of safety.
 */

export type CareLevel = 'banned' | 'disruptor' | 'evaluation' | 'limited';

export interface CareReason {
  level: CareLevel;
  /** Points taken off, for display: they add up to 100 − score. */
  points: number;
  /** One short line. */
  text: string;
}

export interface CareScore {
  /** 0–100, or null when the list doesn't allow one. */
  score: number | null;
  label: ScoreLabel | null;
  reasons: CareReason[];
  /** Why there is no score, or what the score leaves out. */
  note: string | null;
}

/** Highest score when this is the worst thing in the list. */
export const CARE_CAP = { banned: 10, disruptor: 40, evaluation: 65 } as const;
type Serious = keyof typeof CARE_CAP;
const SERIOUS: readonly Serious[] = ['banned', 'disruptor', 'evaluation'];
/** What each further ingredient of that kind takes off. */
const EXTRA: Record<Serious, number> = { banned: 10, disruptor: 10, evaluation: 5 };
const MAX_LIMITED = 10;
/** Above this share of names not recognised, a score would mostly rate what we can't read. */
const MAX_UNREAD = 0.2;

/** Fewer names than this is a list cut short, or not a list, except for the simple products below. */
const SHORT_LIST = 5;
/** What an oil, a butter, a soap, a talc or an alum stone is made of. */
const SIMPLE = /\b(OIL|BUTTER|PETROLATUM|PARAFFIN|PARAFFINUM LIQUIDUM|CERA|TALC|ALUM|KAOLIN)\b|^(SODIUM|POTASSIUM) (OLIVATE|PALMATE|PALM KERNELATE|COCOATE|TALLOWATE|STEARATE|SHEA BUTTERATE)$/i;
const BESIDE = /^(AQUA|PARFUM|AROMA|GLYCERIN|TOCOPHEROL|TOCOPHERYL ACETATE|SODIUM CHLORIDE|SODIUM HYDROXIDE)$/i;

const nameOf = (i: SheetIngredient) => i.name ?? i.label;
const isSimple = (sheet: CareSheet) => {
  const names = sheet.ingredients.map(nameOf);
  return names.some((n) => SIMPLE.test(n)) && names.every((n) => SIMPLE.test(n) || BESIDE.test(n));
};

function seriousText(i: SheetIngredient, status: Serious): string {
  const name = nameOf(i);
  if (status === 'banned') return t('{name}: banned in the EU', { name });
  if (status === 'disruptor') return t('{name}: recognised endocrine disruptor', { name });
  return t('{name}: under evaluation, not proven', { name });
}

export function careScore(sheet: CareSheet): CareScore {
  const none = (note: string): CareScore => ({ score: null, label: null, reasons: [], note });
  if (sheet.state === 'missing') return none(t('No score without the ingredient list.'));
  // Water alone, or water and perfume: somebody stopped typing.
  if (sheet.state === 'partial' || sheet.ingredients.every((i) => PLAIN_WORDS.has(nameOf(i)))) return none(t('No score: the list is incomplete or can’t be read well enough.'));
  // It could hide something worse, unless that is already counted or the product is at the bottom anyway.
  const read = new Set(sheet.ingredients.map((i) => i.name));
  const banned = sheet.ingredients.some((i) => i.status === 'banned');
  const close = banned ? undefined : sheet.ingredients.find((i) => i.resembles && !read.has(i.resembles));
  if (close?.resembles) return none(t('No score: “{label}” can’t be read, and it looks like {name}.', { label: close.label, name: close.resembles }));
  if (sheet.ingredients.length < SHORT_LIST && !isSimple(sheet))
    return none(tn(sheet.ingredients.length, 'No score: only one name on this list, it is probably incomplete.', 'No score: only {n} names on this list, it is probably incomplete.'));
  const unread = sheet.ingredients.filter((i) => i.status === 'unknown').length;
  if (unread > sheet.ingredients.length * MAX_UNREAD)
    return none(t('No score: {n} names out of {total} are not recognised.', { n: unread, total: sheet.ingredients.length }));

  const reasons: CareReason[] = [];
  let score = 100;
  const take = (points: number, level: CareLevel, text: string) => {
    const taken = Math.min(points, score);
    score -= taken;
    reasons.push({ level, points: taken, text });
  };
  const serious = SERIOUS.flatMap((status) =>
    sheet.ingredients.filter((i) => i.status === status).map((ingredient) => ({ status, ingredient })),
  );
  serious.forEach(({ status, ingredient }, i) => {
    take(i === 0 ? 100 - CARE_CAP[status] : EXTRA[status], status, seriousText(ingredient, status));
  });
  const limited = sheet.ingredients.filter((i) => i.status === 'limited').length;
  if (limited > 0 && score > 0) take(Math.min(limited, MAX_LIMITED), 'limited', tn(limited, 'One ingredient with a legal limit', '{n} ingredients with a legal limit'));

  const note = unread > 0 ? tn(unread, 'One name was not recognised: it doesn’t count.', '{n} names were not recognised: they don’t count.') : null;
  return { score, label: labelFor(score), reasons, note };
}

/* ---------- better options ---------- */

/** What a comparison needs to know of a product. */
export interface CareCandidate {
  code: string;
  name: string;
  brand: string | null;
  popularity: number;
  /** Sold in France. */
  local: boolean;
  score: number;
  /** Every name was recognised, and the list isn't suspiciously short. */
  clear: boolean;
  fluoride: boolean;
  uvFilter: boolean;
  /** Filters added to protect the skin, when titanium or zinc may only be there for the colour. */
  organicFilter: boolean;
  /** Aluminium salts: they stop sweat, a plain deodorant doesn't. */
  antiperspirant: boolean;
  /** The same for two products with the same ingredients. */
  list: string;
  spf: number | null;
  /** Names of what is banned, disrupting or under evaluation. */
  flagged: readonly string[];
}

export interface CareTarget {
  code: string;
  name: string;
  brand: string | null;
  /** As written by pipeline/mizan_pipeline/kinds.py. The candidates are of the same one. */
  kind: string;
  sheet: CareSheet;
}

export interface CareAlternative {
  candidate: CareCandidate;
  /** One short line: what this one does without. */
  reason: string;
}

/** The forms that protect teeth, not traces of calcium fluoride in a plant extract. */
const FLUORIDE = /^(SODIUM|STANNOUS|AMINE) FLUORIDE$|MONOFLUOROPHOSPHATE|^(OLA|DECTA|HETA)FLUR$/i;
const ALUMINIUM_SALT = /^ALUMINI?UM\b.*(CHLOR|SULFATE)/i;
const MINERAL_FILTER = /^(TITANIUM DIOXIDE|ZINC OXIDE|CI 77891|CI 77947)\b/i;
/** Left on the skin by day. Elsewhere (perfume, shampoo) a UV filter protects the product itself. */
const LEAVE_ON = /(cream|serum|foundation|concealer|powder|blush|lipstick|lip-balm|body-oil)$/;

const uses = (sheet: CareSheet) => {
  const filters = sheet.ingredients.filter((i) => i.findings.some((f) => f.list === 'annex-VI')).map(nameOf);
  return {
    fluoride: sheet.ingredients.some((i) => FLUORIDE.test(nameOf(i))),
    uvFilter: filters.length > 0,
    organicFilter: filters.some((name) => !MINERAL_FILTER.test(name)),
    antiperspirant: sheet.ingredients.some((i) => ALUMINIUM_SALT.test(nameOf(i))),
  };
};
const sameName = (p: { name: string; brand: string | null }) => `${inciKey(p.brand ?? '')}|${inciKey(p.name)}`;

/** Sun protection written in a name: "SPF 50+", "IP30", "FPS 50". */
export function spfIn(name: string): number | null {
  // "50+" alone may be an age, except next to the sun.
  const found = /\b(?:SPF|FPS|LSF|IP)[ -]?(\d{1,3})\b/i.exec(name) ?? (/sun|sol|uv/i.test(name) ? /\b([1-5][05]) ?\+/.exec(name) : null);
  return found ? Number(found[1]) : null;
}

/** Null without a score: such a product is never suggested. */
export function careCandidate(product: { code: string; name: string; brand: string | null; popularity: number; local: boolean }, sheet: CareSheet): CareCandidate | null {
  const { score } = careScore(sheet);
  if (score === null) return null;
  const { code, name, brand, popularity, local } = product;
  return {
    code,
    name,
    brand,
    popularity,
    local,
    score,
    clear: sheet.ingredients.length >= SHORT_LIST && sheet.ingredients.every((i) => i.status !== 'unknown'),
    ...uses(sheet),
    list: [...new Set(sheet.ingredients.map((i) => inciKey(nameOf(i))))].sort().join(),
    spf: spfIn(name),
    flagged: sheet.ingredients.filter((i) => isSerious(i.status)).map(nameOf),
  };
}

const MIN_GAIN = 10;
const tie = (score: number) => Math.ceil(score / 5);

const listed = (names: readonly string[]) => (names.length <= 2 ? names.join(', ') : t('{names} and {n} more', { names: names.slice(0, 2).join(', '), n: names.length - 2 }));

function reasonFor(target: CareSheet, candidate: CareCandidate): string {
  const missing = target.ingredients.filter((i) => isSerious(i.status) && !candidate.flagged.includes(nameOf(i))).map(nameOf);
  // Only compared with fluoride products: "without sodium fluoride" would read as "without fluoride".
  const gone = missing.filter((name) => !FLUORIDE.test(name));
  if (gone.length === 0 && missing.length > 0) return t('Another form of fluoride');
  return gone.length > 0 ? t('Without {names}', { names: listed(gone) }) : t('Fewer flagged ingredients');
}

/**
 * Better products among those of the same kind. Sold in France first, then the best score (within
 * 5 points it is a tie), then the most scanned. Only lists read in full count. A fluoride toothpaste
 * is only compared with fluoride ones, an antiperspirant with antiperspirants, and a sunscreen or a
 * day cream with UV filters with those that have some and protect at least as much: a better list
 * isn't worth losing that.
 */
export function betterCare(target: CareTarget, candidates: readonly CareCandidate[], limit = 10): CareAlternative[] {
  const { score } = careScore(target.sheet);
  if (score === null) return [];
  const own = uses(target.sheet);
  const sunscreen = target.kind.endsWith('sunscreen');
  const protects = LEAVE_ON.test(target.kind) && own.organicFilter;
  const spf = spfIn(target.name);
  const seen = new Set([sameName(target)]);
  return candidates
    .filter(
      (c) =>
        c.code !== target.code && c.clear && c.brand && c.score - score >= MIN_GAIN &&
        (!own.fluoride || c.fluoride) && (!target.kind.endsWith('deodorant') || c.antiperspirant === own.antiperspirant) &&
        (!sunscreen || c.uvFilter) && (!protects || c.organicFilter || (c.uvFilter && c.spf !== null)) && (spf === null || (c.spf ?? 0) >= spf),
    )
    .sort((a, b) => Number(b.local) - Number(a.local) || tie(b.score) - tie(a.score) || b.popularity - a.popularity || a.code.localeCompare(b.code))
    .filter((c) => {
      // The same product in two sizes, or the same formula under two names, is one suggestion.
      const keys = [sameName(c), c.list];
      if (keys.some((key) => seen.has(key))) return false;
      keys.forEach((key) => seen.add(key));
      return true;
    })
    .slice(0, limit)
    .map((candidate) => ({ candidate, reason: reasonFor(target.sheet, candidate) }));
}

/** What the server answers. `none`: why there is nothing to show. */
export interface CareAlternatives {
  alternatives: (Pick<CareCandidate, 'code' | 'name' | 'brand' | 'score' | 'local'> & {
    label: ScoreLabel;
    image: { key: string; rev: number } | null;
    reason: string;
  })[];
  /** Products of this kind with a score. */
  compared: number;
  none: 'no_score' | 'no_kind' | 'already_good' | 'nothing_better' | null;
}
