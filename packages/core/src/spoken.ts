/**
 * A meal said or typed in French or English, "200 g de poulet, une banane et deux oeufs", read
 * into foods with their amounts. It only reads words: which food of the database each name is,
 * is for the caller to find and for me to confirm.
 */
import { COMMON_FOODS, type CommonFood, type SpokenUnit } from './common-foods';
import type { Language } from './i18n';

export interface SpokenItem {
  /** The food as said, without the amount. */
  name: string;
  /** How many of `unit`; null when no amount was said. */
  count: number | null;
  /** null with a count means pieces: "two eggs". */
  unit: SpokenUnit | null;
}

const plain = (text: string) =>
  text
    .toLowerCase()
    .replace(/œ/g, 'oe')
    .normalize('NFKD')
    .replace(/\p{M}/gu, '');

/** Words that say nothing about which food it is. */
const SMALL = new Set(['de', 'd', 'du', 'des', 'la', 'le', 'les', 'l', 'a', 'au', 'aux', 'of', 'the', 'and', 'et', 'en']);

/** Foods the speech reader writes as a word that sounds the same. */
const MISHEARD: [RegExp, string][] = [
  [/(?<!\p{L})(?:scare|scale|scayer|skayer|scaïer|skaïr|skir|skire|skyre|skier|scir|squir|skeer)(?!\p{L})/giu, 'skyr'],
  [/(?<!\p{L})tuyère(?=s?(?!\p{L}))/giu, 'cuillère'],
  [/(?<!\p{L})(?:wii|wei|weh|wey)(?!\p{L})/giu, 'whey'],
];

/** The words heard, with those foods put right. I still see and confirm the text. */
export const asHeard = (text: string): string => MISHEARD.reduce((said, [wrong, right]) => said.replace(wrong, right), text);

const TEA = /(?<!\p{L})thés?(?!\p{L})/giu;
/** Pasta is always said in the plural; one "pâte" is dough, and some doughs and sweets have a plural too. */
const PASTA = /(?<!\p{L})p[âa]tes(?!\p{L}|\s+(?:à|a)\s+(?:tartiner|pizzas?|pain|tartes?|cr[êe]pes?|g[âa]teaux?|choux|modeler)(?!\p{L})|\s+de\s+fruits?(?!\p{L})|\s+d['’]amandes?(?!\p{L}))/giu;

const PASTA_MARK = 'pastaplural';

/** A name as compared: no accents, no small words, no plurals. */
export function foodWords(name: string): string[] {
  // Without its accent "thé" would read as the English "the".
  return plain(name.normalize('NFC').replace(TEA, 'tea').replace(PASTA, PASTA_MARK))
    .split(/[^a-z0-9%]+/)
    .filter((w) => w && !SMALL.has(w))
    .map((w) => (w === PASTA_MARK ? 'pates' : w.length > 2 ? w.replace(/[sx]$/, '') : w));
}

/** Feminines that change more than their last "e". */
const FEMININE = new Map([['blanche', 'blanc'], ['fraiche', 'frai'], ['seche', 'sec'], ['douce', 'dou'], ['grecque', 'grec']]);
/** A word of `foodWords` without its gender: "haute" and "haut", "fumée" and "fumé" compare equal. */
export const genderless = (word: string): string => FEMININE.get(word) ?? (word.length > 3 ? word.replace(/e+$/, '') : word);

const ALIASES = new Map<string, CommonFood>(COMMON_FOODS.flatMap((f) => [...f.fr, ...f.en].map((a) => [foodWords(a).join(' '), f] as const)));
const GENDERLESS = new Map([...ALIASES].map(([name, f]) => [name.split(' ').map(genderless).join(' '), f] as const));
const SIZES = /^(gros|grosse|petit|petite|grand|grande|moyen|moyenne|big|small|large|medium)s?$/;

/** Another food in the other language: French "chips" are crisps, English "raisins" are dried. */
const FALSE_FRIENDS: Record<Language, Set<string>> = { fr: new Set(['chip']), en: new Set(['raisin']) };

/** The everyday food a name stands for, or null. `language`: the one it was typed in, when known. */
export function commonFood(name: string, language?: Language): CommonFood | null {
  const words = foodWords(name);
  if (language && FALSE_FRIENDS[language].has(words.join(' '))) return null;
  const found = ALIASES.get(words.join(' '));
  if (found) return found;
  if (words.length < 2) return null;
  // "hautes cuisses de poulet" is "haut de cuisse de poulet".
  return (SIZES.test(words[0] as string) ? ALIASES.get(words.slice(1).join(' ')) : undefined) ?? GENDERLESS.get(words.map(genderless).join(' ')) ?? null;
}

/**
 * Of some foods, the one a name most likely means: every word of the name is in it, it starts the
 * same way, and it says the least else. null when none holds every word.
 */
export function bestMatch<T>(name: string, foods: T[], nameOf: (food: T) => string, extra = Infinity): T | null {
  const wanted = foodWords(name).map(genderless);
  let best: T | null = null;
  let score = Infinity;
  for (const item of foods) {
    const words = foodWords(nameOf(item)).map(genderless);
    if (!wanted.length || !wanted.every((w) => words.includes(w)) || words.length - wanted.length > extra) continue;
    const s = (words[0] === wanted[0] ? 0 : 100) + words.length;
    if (s < score) [best, score] = [item, s];
  }
  return best;
}

/** A yoghurt "with fruit", "aux fruits": what follows belongs to it. */
const COMPOUND = new Set(['aux', 'avec', 'with']);

const UNITS: [string, SpokenUnit, number][] = [
  ['g|gr|grs|gramme|grammes|gram|grams', 'g', 1],
  ['kg|kilo|kilos|kilogramme|kilogrammes|kilogram|kilograms', 'g', 1000],
  ['ml|millilitre|millilitres|milliliter|milliliters', 'ml', 1],
  ['cl|centilitre|centilitres|centiliter|centiliters', 'ml', 10],
  ['dl|decilitre|decilitres', 'ml', 100],
  ['l|litre|litres|liter|liters', 'ml', 1000],
  ['cuillere a cafe|cuilleres a cafe|cuilleree a cafe|cuillerees a cafe|c a c|cac|teaspoon|teaspoons|teaspoonful|tsp', 'tsp', 1],
  ['cuillere a soupe|cuilleres a soupe|cuilleree a soupe|cuillerees a soupe|c a s|cas|cuillere|cuilleres|tablespoon|tablespoons|tablespoonful|tbsp|spoon|spoons|spoonful|spoonfuls', 'tbsp', 1],
  ['tranche|tranches|slice|slices', 'slice', 1],
  ['pot|pots', 'pot', 1],
  ['verre|verres|glass|glasses', 'glass', 1],
  ['bol|bols|bowl|bowls', 'bowl', 1],
  ['poignee|poignees|handful|handfuls', 'handful', 1],
  ['portion|portions|serving|servings|assiette|assiettes|plate|plates', 'portion', 1],
  ['tasse|tasses|cup|cups|mug|mugs', 'cup', 1],
  ['carre|carres|square|squares', 'square', 1],
  ['canette|canettes|boite|boites|can|cans|tin|tins', 'can', 1],
  ['unite|unites|piece|pieces|unit|units', 'piece', 1],
];
const UNIT_WORDS = UNITS.flatMap(([words, unit, factor]) => words.split('|').map((w) => ({ words: w.split(' '), unit, factor }))).sort(
  (a, b) => b.words.length - a.words.length,
);

const NUMBERS: Record<string, number> = {
  zero: 0, un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9, dix: 10,
  onze: 11, douze: 12, treize: 13, quatorze: 14, quinze: 15, seize: 16, vingt: 20, vingts: 20, trente: 30,
  quarante: 40, cinquante: 50, soixante: 60, septante: 70, nonante: 90,
  one: 1, two: 2, three: 3, four: 4, five: 5, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
  thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20,
  thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
};
const HALF = new Set(['demi', 'demie', 'half']);
const QUARTER = new Set(['quart', 'quarts', 'quarter', 'quarters']);
/** "Some": a new food starts, with no amount. */
const SOME = new Set(['du', 'des', 'some', 'quelques']);

interface Read {
  value: number | null;
  next: number;
}

const digits = (word: string | undefined) => (word !== undefined && /^\d+(\.\d+)?$/.test(word) ? Number(word) : null);

/** A number starting at `i`, in digits or words: "150", "deux cent cinquante", "one and a half". */
function readNumber(w: string[], i: number): Read | null {
  let total = 0;
  let current = 0;
  let next = i;
  let read = false;
  for (;;) {
    const word = w[next];
    if (word === undefined) break;
    const n = NUMBERS[word];
    if (!read && digits(word) !== null) {
      current = digits(word) as number;
    } else if (n !== undefined) {
      const tens = current % 100;
      if (n === 20 && tens === 4) current += 76;
      else if (tens === 0 || (tens >= 20 && tens % 10 === 0 && n < 10) || ((tens === 60 || tens === 80) && n < 20) || (tens === 10 && n >= 7 && n <= 9)) current += n;
      else break;
    } else if (word === 'cent' || word === 'cents' || word === 'hundred') {
      current = current - (current % 100) + (current % 100 || 1) * 100;
    } else if (word === 'mille' || word === 'thousand') {
      total += (current || 1) * 1000;
      current = 0;
    } else if (read && word === 'et' && ['un', 'une', 'onze'].includes(w[next + 1] as string) && current % 100 >= 20) {
      next++;
      continue;
    } else if (read && word === 'and' && (current + total) % 100 === 0 && NUMBERS[w[next + 1] as string] !== undefined) {
      next++;
      continue;
    } else break;
    read = true;
    next++;
  }
  let value = total + current;
  const at = (k: number) => w[next + k] as string;
  if (!read) {
    if (HALF.has(at(0))) return { value: 0.5, next: skipArticle(w, i + 1) };
    // "pates a la carbonara", typed without accents: a French "à", not the English article.
    if (at(0) === 'a' && ['la', 'l', 'tartiner'].includes(at(1))) return null;
    if ((at(0) === 'a' || at(0) === 'an') && w[next + 1] !== undefined) {
      if (HALF.has(at(1))) return { value: 0.5, next: skipArticle(w, i + 2) };
      if (QUARTER.has(at(1))) return { value: 0.25, next: i + 2 };
      if (at(1) === 'couple') return { value: 2, next: i + 2 };
      if (at(1) === 'dozen') return { value: 12, next: i + 2 };
      if (at(1) === 'few' || at(1) === 'bit') return { value: null, next: i + 2 };
      const rest = readNumber(w, i + 1);
      return rest ?? { value: 1, next: i + 1 };
    }
    return null;
  }
  if (at(0) === 'dozen' || at(0) === 'douzaine' || at(0) === 'douzaines') return { value: value * 12, next: next + 1 };
  if (value === 1 && at(0) === 'peu') return { value: null, next: next + 1 };
  if (QUARTER.has(at(0))) return { value: value * 0.25, next: next + 1 };
  if (value === 1 && HALF.has(at(0))) {
    if (at(1) === 'douzaine') return { value: 6, next: next + 2 };
    return { value: 0.5, next: skipArticle(w, next + 1) };
  }
  const more = andAHalf(w, next);
  if (more) [value, next] = [value + 0.5, more];
  return { value, next };
}

/** "half a banana", "une demi banane". */
const skipArticle = (w: string[], i: number) => (w[i] === 'a' || w[i] === 'an' ? i + 1 : i);

/** After an amount: "et demi", "and a half". The index past it, or 0. */
function andAHalf(w: string[], i: number): number {
  if (w[i] === 'et' && (w[i + 1] === 'demi' || w[i + 1] === 'demie')) return i + 2;
  if (w[i] === 'and' && w[i + 1] === 'a' && w[i + 2] === 'half') return i + 3;
  return 0;
}

function readUnit(w: string[], i: number): { unit: SpokenUnit; factor: number; next: number } | null {
  const at = SIZES.test(plain(w[i] ?? '')) ? i + 1 : i;
  const found = UNIT_WORDS.find((u) => u.words.every((word, k) => plain(w[at + k] ?? '') === word));
  return found ? { unit: found.unit, factor: found.factor, next: at + found.words.length } : null;
}

const L = '(?<![\\p{L}\\d])';
const R = '(?![\\p{L}\\d])';
/** Said around the food, never part of it. They also separate two foods. */
const FILLER = new RegExp(
  `${L}(?:(?:au|pour le|pour mon|à mon|for|at|as a) (?:petit[ -]déjeuner|petit[ -]déj|déjeuner|dîner|goûter|breakfast|lunch|dinner|snack)|en collation|à midi|ce matin|ce midi|ce soir|this morning|tonight|` +
    `j'ai (?:aussi |ensuite )?(?:mangé|pris|bu)|j'ai|je viens de (?:manger|boire|prendre)|i (?:also |just )?(?:had|ate|drank)|i've had|` +
    `aussi|also|alors|donc|voilà|euh|um|uh)${R}`,
  'gu',
);
/** Starts something new, like "plus": what was said before doesn't go with what follows. */
const THEN = new RegExp(`${L}(?:et puis|and then|puis|ensuite|then)${R}`, 'gu');
/** A pause, and the longer one at the end of a sentence. */
const PAUSE = '|';
const STOP = '||';

function words(text: string): string[] {
  return (
    text
      .toLowerCase()
      .replace(/[’‘]/g, "'")
      .replace(/œ/g, 'oe')
      .replace(FILLER, ' | ')
      .replace(THEN, ' plus ')
      .replace(/(\d),(\d)/g, '$1.$2')
      // "1 000 g" is one number, when a weight follows.
      .replace(/(?<![\d.])(\d{1,3})\s(\d{3})(?=\s*(?:g|gr|gramm?es?|grams?|ml|millilit(?:re|er)s?)(?![\p{L}\d]))/gu, '$1$2')
      .replace(/½/g, ' 0.5 ')
      .replace(/(?<!\d)1\/2(?!\d)/g, ' 0.5 ')
      .replace(/(?<!\d)1\/4(?!\d)/g, ' 0.25 ')
      // "0 %" belongs to the name, so it must not read as an amount.
      .replace(/(\d+(?:\.\d+)?)\s*(?:%|pour ?cents?(?![\p{L}])|percent)/gu, ' $1% ')
      .replace(/(\d)(?=\p{L})/gu, '$1 ')
      .replace(/(?<=\p{L})(?=\d)/gu, ' ')
      .replace(/[!?\n]|\.(?!\d)/g, ` ${STOP} `)
      .replace(/[,;:+()]/g, ` ${PAUSE} `)
      .replace(/&/g, ' et ')
      .replace(/(?<![\p{L}])([dl])'/gu, '$1 ')
      .split(/\s+/)
      .filter(Boolean)
      // "quatre-vingt-dix" is three words, "demi-écrémé" one.
      .flatMap((w) => (w.split('-').every((part) => NUMBERS[part] !== undefined || part === 'et' || part === 'cent') ? w.split('-').filter(Boolean) : [w]))
  );
}

/** "lait demi écrémé" as dictated without its hyphen. */
const isHalfWord = (w: string[], i: number) => HALF.has(w[i] as string) && /^(écrémés?|sel)$/.test(w[i + 1] ?? '');

const startsAmount = (w: string[], i: number) => !isHalfWord(w, i) && readNumber(w, i) !== null;

/** Does what starts here name an everyday food? */
function startsFood(w: string[], i: number): boolean {
  for (let end = i + 1; end <= Math.min(w.length, i + 4); end++) if (w[end - 1] !== PAUSE && w[end - 1] !== STOP && commonFood(w.slice(i, end).join(' '))) return true;
  return false;
}

const EDGE = new Set(['de', 'd', 'du', 'des', 'la', 'le', 'les', 'l', 'of', 'the', 'some', 'a', 'an', 'et', 'and', 'avec', 'with', 'plus', 'à', 'quelques', 'my', 'mes', 'mon', 'ma', 'peu', 'environ', 'about']);

/** Foods that take another one as their flavour or filling: "pizza jambon", "yaourt fraise". */
const HOSTS = new Set(
  ['pizza', 'omelette', 'croissant', 'crêpe', 'pancake', 'hamburger', 'cheeseburger', 'kebab', 'salade', 'purée', 'compote', 'yaourt', 'yaourt grec', 'skyr', 'fromage blanc', 'lait', 'crème', 'beurre', 'huile', 'chocolat', 'confiture', 'miel', 'pain', 'biscotte', 'muesli', 'céréales', 'thé', 'café', 'whey', 'ratatouille', 'quenelle']
    .map((name) => commonFood(name))
    .filter((f) => f !== null),
);
/** What is in them is said before or after: "nouilles sautées poulet", "poulet nouilles sautées". */
const BOWLS = new Set(['bouillon', 'bouillon de légumes', 'bouillon de boeuf', 'soupe de nouilles', 'ramen', 'nouilles sautées'].map((name) => commonFood(name)));
/** In English the flavour comes first: "chicken salad", "almond milk". */
const ENGLISH_HOSTS = /^(?:pizza|omelette|croissant|pancakes?|crepes?|burgers?|hamburger|cheeseburger|kebab|salad|milk|yogh?urt|cream|butter|oil|chocolate|jam|bread|cereals?|tea|coffee|fries)$/;
/** The same, for words French also uses for a food of its own: "tuna steak" is one, "poulet chips" two. */
const SHARED_HOSTS = /^(?:steaks?|chips|pasta|spaghetti)$/;
const ENGLISH = new Set(COMMON_FOODS.flatMap((f) => f.en.map((a) => foodWords(a).join(' '))));
for (const f of COMMON_FOODS) for (const a of f.fr) ENGLISH.delete(foodWords(a).join(' '));
/** One food, though each word is another: fried potatoes, small ones, cream cheese, the ham and butter sandwich. One "frite" is always "fried", and "rose" after a food is its colour, not wine. */
const ONE_FOOD = /^(?:pommes?|patates?(?: douces?)?) (?:noisettes?|frites?)$|(?:^| )frite$| roses?$|^cream cheese$|^mac(?:aroni)? cheese$|^jambon beurre$/;

/** In words, longer than any everyday food. */
const LONGEST_NAME = 8;

/** Foods said in a row without a pause, "thon cabillaud calamar", or null when it may be one dish. */
function foodsInARow(words: string[]): string[] | null {
  if (words.length < 2 || words.some((w) => SMALL.has(w)) || commonFood(words.join(' ')) || ONE_FOOD.test(words.join(' '))) return null;
  const found: string[] = [];
  for (let i = 0; i < words.length; ) {
    let end = words.length;
    end = Math.min(end, i + LONGEST_NAME);
    while (end > i && !commonFood(words.slice(i, end).join(' '))) end--;
    if (end === i) return null;
    const name = words.slice(i, end).join(' ');
    const last = end === words.length;
    if (BOWLS.has(commonFood(name))) return null;
    if (last ? ENGLISH_HOSTS.test(name) || (SHARED_HOSTS.test(name) && found.some((f) => ENGLISH.has(foodWords(f).join(' ')))) : HOSTS.has(commonFood(name) as CommonFood)) return null;
    // "turkey ham" is one food, "eggs ham" two.
    if (name === 'ham' && /^(?:turkey|chicken)$/.test(found.at(-1) ?? '')) found.push(`${found.pop()} ham`);
    else found.push(name);
    i = end;
  }
  return found.length > 1 ? found : null;
}

/** What was said, in order: foods and amounts, before knowing which goes with which. */
interface Part {
  /** null for an amount. */
  food: string | null;
  count: number | null;
  unit: SpokenUnit | null;
  /** A pause comes before it: a short one, or the end of a sentence. */
  paused: false | 'short' | 'long';
  /** "et", "avec", "plus" or "puis" comes before it: nothing said earlier goes with it. */
  joined: boolean;
  /** For a food, "de" or "of" before it, or "du", "des", "some". For an amount, the "de" of "un steak de 125 g". */
  lead: 'of' | 'some' | null;
}

const isWeight = (p: Part) => p.count !== null && (p.unit === 'g' || p.unit === 'ml');

/** A full stop parts more than a comma: "du poulet, 200 g. Du riz". */
const pauseCost = (p: Part) => (p.paused ? { short: 5, long: 10 }[p.paused] : 0);

/** The cost of an amount given to no food. */
const LOST = 1000;

/** The cost of giving an amount to the food just before it. */
function backCost(food: Part, amount: Part, next: Part | undefined): number {
  if (amount.lead === 'of') return 0;
  // "200 g de riz" is never undone, not even to keep another amount.
  const taken = next?.food != null && next.lead === 'of' && !next.joined ? 2 * LOST : 0;
  return 3 + taken + pauseCost(amount) + (amount.joined ? 50 : 0) + (food.count === null ? 0 : 3);
}

/** The cost of giving an amount to the food just after it, the usual order. */
function onCost(amount: Part, food: Part): number {
  // "un steak, 150 g, du riz" ends with a new food; after a full stop, "des" says nothing.
  const some = food.lead === 'some' ? { short: amount.paused === 'long' ? 1 : 10, long: 1, none: 5 }[food.paused || 'none'] : 0;
  return 1 + some + pauseCost(food) + (food.joined ? 50 : 0) + (amount.lead === 'of' ? 30 : 0);
}

/**
 * Gives each amount to the food before or after it. The whole sentence decides: first no amount
 * may be lost ("poulet 200 g riz 150 g"), then the small words, then the pauses. When all that
 * says nothing, "poulet. 200 grammes. riz", the amount is that of the food after it.
 */
function giveAmounts(parts: Part[]): SpokenItem[] {
  interface Way {
    cost: number;
    foods: Map<number, { count: number | null; unit: SpokenUnit | null }>;
  }
  // The best way so far for each thing the last amount can do: only that one bears on the next.
  let ways: Way[] = [{ cost: 0, foods: new Map() }];
  parts.forEach((amount, i) => {
    if (amount.food !== null) return;
    const [before, after] = [parts[i - 1], parts[i + 1]];
    const best: (Way | undefined)[] = [];
    const keep = (slot: number, way: Way) => {
      if (!best[slot] || way.cost < best[slot].cost) best[slot] = way;
    };
    const { count, unit } = amount;
    for (const way of ways) {
      keep(0, { ...way, cost: way.cost + (count === null ? 5 : LOST) });
      if (before && before.food !== null) {
        const held = way.foods.get(i - 1);
        const cost = way.cost + backCost({ ...before, count: held?.count ?? null }, amount, after);
        // "un steak de 125 g", "deux yaourts 125 g": the weight of each.
        if (!held || held.count === null) keep(1, { cost, foods: new Map(way.foods).set(i - 1, { count, unit }) });
        else if (isWeight(amount) && held.unit !== 'g' && held.unit !== 'ml' && (amount.lead === 'of' || held.unit !== null || held.count < SURELY_GRAMS)) keep(1, { cost, foods: new Map(way.foods).set(i - 1, { count: held.count * (count as number), unit }) });
      }
      if (after && after.food !== null) keep(2, { cost: way.cost + onCost(amount, after), foods: new Map(way.foods).set(i + 1, { count, unit }) });
    }
    ways = best.filter((way) => way !== undefined);
  });
  const { foods } = ways.reduce((a, b) => (b.cost < a.cost ? b : a));
  return parts.flatMap(({ food }, i) => (food === null ? [] : [{ name: food, count: null, unit: null, ...foods.get(i) }]));
}

const AND = new Set(['et', 'and', 'avec', 'with']);
const OF = new Set(['de', 'd', 'of']);

export function parseMeal(text: string): SpokenItem[] {
  const w = words(text);
  const parts: Part[] = [];
  let name: string[] = [];
  let paused: Part['paused'] = false;
  let joined = false;

  const hasName = () => name.some((n) => !EDGE.has(n));
  /** Ends the food being said, if any. The small words said before the next thing are kept until then. */
  const endFood = () => {
    if (!hasName()) return;
    const start = name.findIndex((n) => !EDGE.has(n));
    const lead = name.slice(0, start);
    const said = name.slice(start);
    while (EDGE.has(said.at(-1) as string)) said.pop();
    const some = lead.some((n) => SOME.has(n)) || lead.some((n, k) => n === 'de' && (lead[k + 1] === 'la' || lead[k + 1] === 'l'));
    const names = foodsInARow(said) ?? [said.join(' ').replace(/\b([dl]) /g, '$1’')];
    names.forEach((food, k) =>
      parts.push({ food, count: null, unit: null, paused: !k && paused, joined: !k && (joined || lead.some((n) => AND.has(n))), lead: k ? null : some ? 'some' : lead.some((n) => OF.has(n)) ? 'of' : null }),
    );
    [name, paused, joined] = [[], false, false];
  };

  for (let i = 0; i < w.length; ) {
    const word = w[i] as string;
    if (word === PAUSE || word === STOP || word === 'plus') {
      endFood();
      paused = word === STOP || (paused as Part['paused']) === 'long' ? 'long' : 'short';
      joined ||= word === 'plus';
      i++;
      continue;
    }
    if (AND.has(word)) {
      // "une banane et demie"
      const amount = parts.at(-1);
      const more = amount && amount.food === null && amount.count !== null ? andAHalf(w, i) : 0;
      if (more) {
        (amount as Part).count = ((amount as Part).count as number) + 0.5;
        i = more;
        continue;
      }
      const and = word === 'et' || word === 'and';
      const another = startsAmount(w, i + 1) || SOME.has(w[i + 1] as string) || (w[i + 1] === 'de' && (w[i + 2] === 'la' || w[i + 2] === 'l'));
      // "poulet et riz" is two foods, "yaourt aux fruits et céréales" one.
      if (another || (and && hasName() && !name.some((n) => COMPOUND.has(n)) && startsFood(w, i + 1))) {
        endFood();
        joined = true;
      } else name.push(word);
      i++;
      continue;
    }
    const number = isHalfWord(w, i) ? null : readNumber(w, i);
    // The zero of "coca zero" is part of its name.
    if (number && !(number.value === 0 && hasName() && !readUnit(w, number.next))) {
      // "un quart de litre"
      const part = number.value !== null && number.value < 1 && w[number.next] === 'de' ? readUnit(w, number.next + 1) : null;
      const measure = part ?? readUnit(w, number.next);
      let next = measure ? measure.next : number.next;
      let value = number.value === null ? null : number.value * (measure?.factor ?? 1);
      // "un litre et demi"
      const more = measure && value !== null ? andAHalf(w, next) : 0;
      if (more) [value, next] = [(value as number) + 0.5 * (measure as { factor: number }).factor, more];
      const unit = measure?.unit ?? null;
      const ofEach = hasName() && OF.has(name.at(-1) as string) && value !== null && (unit === 'g' || unit === 'ml');
      endFood();
      parts.push({ food: null, count: value, unit, paused, joined: joined || name.some((n) => AND.has(n)), lead: ofEach ? 'of' : null });
      [name, paused, joined] = [[], false, false];
      i = next;
      continue;
    }
    // A unit with no number before it: "verre de lait" after "et".
    name.push(word);
    i++;
  }
  endFood();
  return giveAmounts(parts);
}

/** Grams of one unit when the food doesn't say otherwise. */
const UNIT_GRAMS: Partial<Record<SpokenUnit, number>> = { tbsp: 15, tsp: 5, slice: 30, pot: 125, glass: 200, bowl: 250, handful: 30, cup: 240, square: 10, can: 330 };
/** Above this, a number without a unit was surely a weight: "200 poulet". */
const SURELY_GRAMS = 20;
/** Except for small things eaten by the dozen: "25 raisins". */
const SMALL_PIECE = 20;
const MANY = 100;

export interface Amount {
  grams: number;
  /** Worked out from a usual weight rather than said. */
  estimated: boolean;
}

/**
 * The grams of an item. `last` is what I logged of this food last time, `serving` what the pack
 * calls one; each only fills in what wasn't said.
 */
export function spokenGrams(item: SpokenItem, food: CommonFood | null, known: { last?: number; serving?: number | null } = {}): Amount {
  const { count, unit } = item;
  const clamp = (grams: number) => Math.min(5000, Math.max(1, Math.round(grams)));
  if (count !== null && (unit === 'g' || unit === 'ml' || (unit === null && count >= SURELY_GRAMS && !(food?.piece && food.piece <= SMALL_PIECE && count < MANY)))) return { grams: clamp(count), estimated: false };
  const serving = known.serving || undefined;
  const one = food?.piece ?? serving ?? known.last ?? food?.portion ?? 100;
  const usual = known.last ?? food?.portion ?? food?.piece ?? serving ?? 100;
  let each: number;
  if (unit === null) each = count === null ? usual : one;
  else if (unit === 'piece') each = food?.units?.piece ?? one;
  else if (unit === 'portion') each = food?.units?.portion ?? serving ?? food?.portion ?? usual;
  else each = food?.units?.[unit] ?? UNIT_GRAMS[unit] ?? usual;
  return { grams: clamp(each * (count ?? 1)), estimated: true };
}
