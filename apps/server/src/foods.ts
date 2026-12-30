import {
  agreedKcal,
  asUnknown,
  commonFood,
  energyDoubt,
  energyGap,
  farFrom,
  fillFromMacros,
  fillFromSimilar,
  foodWords,
  genderless,
  isDefaultBrand,
  isPackedReference,
  isValidBarcode,
  mayHaveNoEnergy,
  nameWords,
  oneSlipAway,
  similarTo,
  wordsBeyond,
  type CategoryStats,
  type Language,
  type Product,
} from '@mizan/core';
import Database from 'better-sqlite3-multiple-ciphers';
import { statSync } from 'node:fs';

export type { Product };

interface ProductRow {
  code: string;
  name: string;
  brand: string | null;
  quantity: string | null;
  serving_size: string | null;
  serving_g: number | null;
  kcal: number | null;
  protein: number | null;
  carbs: number | null;
  sugars: number | null;
  fat: number | null;
  sat_fat: number | null;
  fiber: number | null;
  salt: number | null;
  fvl: number | null;
  alcohol: number | null;
  polyols: number | null;
  nutriscore_grade: string | null;
  nutriscore_score: number | null;
  nova: number | null;
  additives: string | null;
  category: string | null;
  categories: string | null;
  stores: string | null;
  countries: string | null;
  quality_errors: string | null;
  img_key: string | null;
  img_rev: number | null;
  popularity: number;
  /** Absent from a food pack made before December 2026. */
  ingredients?: string | null;
  c_n?: number | null;
  c_kcal?: number | null;
  c_sugars?: number | null;
  c_fat?: number | null;
  c_sat_fat?: number | null;
  c_salt?: number | null;
  c_protein?: number | null;
}

const words = (value: string | null): string[] => (value ? value.split(' ') : []);

function toProduct(row: ProductRow): Product {
  return {
    code: row.code,
    name: row.name,
    brand: row.brand,
    quantity: row.quantity,
    servingSize: row.serving_size,
    servingG: row.serving_g,
    per100g: {
      kcal: row.kcal,
      protein: row.protein,
      carbs: row.carbs,
      sugars: row.sugars,
      fat: row.fat,
      satFat: row.sat_fat,
      fiber: row.fiber,
      salt: row.salt,
      fvl: row.fvl,
      alcohol: row.alcohol,
      polyols: row.polyols,
    },
    nutriscore: row.nutriscore_grade
      ? { grade: row.nutriscore_grade, points: row.nutriscore_score }
      : null,
    nova: row.nova,
    additives: words(row.additives),
    category: row.category,
    categories: words(row.categories),
    stores: words(row.stores),
    countries: words(row.countries),
    qualityErrors: words(row.quality_errors),
    image: row.img_key && row.img_rev ? { key: row.img_key, rev: row.img_rev } : null,
    popularity: row.popularity,
    ingredients: row.ingredients ?? null,
    consensus: row.c_n
      ? {
          n: row.c_n,
          kcal: row.c_kcal ?? null,
          sugars: row.c_sugars ?? null,
          fat: row.c_fat ?? null,
          satFat: row.c_sat_fat ?? null,
          salt: row.c_salt ?? null,
          protein: row.c_protein ?? null,
        }
      : null,
  };
}

/** The words of a free text: letters and digits only, so it can never inject FTS operators (NEAR, OR, column filters, parentheses...). */
const termsOf = (text: string): string[] =>
  text
    .normalize('NFKC')
    .split(/[^\p{L}\p{N}]+/u)
    .filter((t) => t.length > 0)
    .slice(0, 8);

/** A safe FTS5 query for products holding every word, each a quoted prefix. */
export function toFtsQuery(text: string): string | null {
  const terms = termsOf(text);
  return terms.length ? terms.map((t) => `"${t}"*`).join(' ') : null;
}

/** Words that say nothing about the food: "haut de cuisse" is also written "haut cuisse". */
const SMALL: Record<Language, Set<string>> = {
  fr: new Set(['de', 'd', 'du', 'des', 'la', 'le', 'les', 'l', 'a', 'à', 'au', 'aux', 'et', 'en']),
  en: new Set(['of', 'the', 'and', 'a']),
};

/** A word in any of its forms. One letter alone is matched whole. `start`: only as the first word of a label. */
const oneOf = (typed: string, forms: string[], start = '') => `(${[typed.length > 1 ? `"${typed}"*` : `"${typed}"`, ...forms.map((f) => `"${f}"`)].map((term) => start + term).join(' OR ')})`;
const tellingTerms = (text: string, language: Language): string[] => {
  const all = termsOf(text);
  const telling = all.filter((t) => !SMALL[language].has(t.toLowerCase()));
  return telling.length ? telling : all;
};

/** The other ways a label writes a word: singular, masculine, "oe" for "œ". */
function otherForms(typed: string): string[] {
  const word = typed.toLowerCase();
  const base = foodWords(word)[0] ?? word;
  return [...new Set([base, genderless(base), `${genderless(base)}s`, ...(/œ|oe/.test(word) ? [word.replace(/œ/g, 'oe'), word.replace(/oe/g, 'œ')] : [])])].filter((w) => w.length > 2 && /^[\p{L}\p{N}]+$/u.test(w));
}

/** The UPC-A code a UPC-E one stands for (number system 0 or 1), or null if it isn't UPC-E. */
function expandUpcE(code: string): string | null {
  const m = /^([01])(\d\d)(\d)(\d)(\d)(\d)(\d)$/.exec(code);
  if (!m) return null;
  const [, system, ab, c, d, e, last, check] = m as unknown as string[];
  let body: string;
  if (Number(last) <= 2) body = `${ab}${last}0000${c}${d}${e}`;
  else if (last === '3') body = `${ab}${c}00000${d}${e}`;
  else if (last === '4') body = `${ab}${c}${d}00000${e}`;
  else body = `${ab}${c}${d}${e}0000${last}`;
  const upcA = `${system}${body}${check}`;
  return isValidBarcode(upcA) ? upcA : null;
}

/**
 * Ways the same barcode may be stored, exact form first. Scanners give UPC-A on 12 digits and
 * GTIN-14 with a leading 0, while the food pack pads to 13; UPC-E is a shortened UPC-A.
 */
export function codeVariants(code: string): string[] {
  const variants = [code];
  if (code.length === 14 && code.startsWith('0')) variants.push(code.slice(1));
  const upcA = code.length === 12 ? code : expandUpcE(code);
  if (upcA) variants.push(upcA, `0${upcA}`);
  return [...new Set(variants)];
}

/** An answer to a search. */
export type FoundProduct = Product & {
  /** The one to take when nobody chooses: "sriracha" said in a meal. */
  preferred?: true;
  /** Its energy can't be right (`energyDoubt`): never chosen for me. */
  doubtful?: true;
};

export interface FoodMeta {
  productCount: number;
  builtAt: string | null;
}

const MAX_GENERIC = 4;
/** Products weighed for one search, so that a word found on 200,000 labels stays quick. */
const MAX_WEIGHED = 20_000;
/** A word is taken for a slip when one a letter away is on this many times more labels, and on at least this many. */
const SLIP_RATIO = 10;
const SLIP_LABELS = 50;
/** Fewer are enough for an everyday food: "carotte" for "carote", which is Italian too. */
const SLIP_RATIO_COMMON = 3;
/** On this many labels, a word is spelled right. */
const MANY_LABELS = 5000;
/** Of my usual brand: read, then listed first. */
const DEFAULTS_READ = 120;
const MAX_DEFAULTS = 3;
/** A name may say this much more than what was typed and still be the same food. */
const MAX_BEYOND = 2;
/** From this share of its labels saying "sauce", what was asked is one. */
const SAUCE_SHARE = 0.3;
/** Never meant unless said: a cappuccino isn't its powder, an "entrecôte" isn't horse, nor a "cuisse" a frog's, nor a fillet breaded, nor a fruit its juice. */
const NOT_MEANT = new Set(['poudre', 'powder', 'soluble', 'moulu', 'ground', 'cheval', 'horse', 'grenouille', 'frog', 'frit', 'fried', 'pane', 'breaded', 'meuniere', 'jus', 'nectar', 'juice'].flatMap(foodWords).map(genderless));
/** Cuts of a fish: "filet de colin" is colin. The reference tables only name the fish. */
const FISH_CUTS = new Set(['filet', 'dos', 'pave', 'darne', 'fillet', 'loin'].flatMap(foodWords).map(genderless));
const FISH = /^990100026/;
/** Listed after the same food as it is eaten. */
const NOT_AS_EATEN = new Set(['cru', 'crue', 'raw', 'seche', 'sechee', 'dried', 'poudre', 'powder', 'fume', 'fumee', 'smoked', 'surgele', 'surgelee', 'frozen']);

/** A raw or dried food with this much energy and starch is the packet, not the plate: lentils, bulgur, rice, but no dry sausage nor cheese. */
const DRY_KCAL = 250;
const DRY_CARBS = 40;
/** "Polenta, à cuire". */
const TO_COOK = new Set([...NOT_AS_EATEN, 'sec', 'cuire', 'uncooked', 'dry', 'unprepared']);

const farApart = (a: Product, b: Product) => Math.abs((a.per100g.kcal ?? 0) - (b.per100g.kcal ?? 0)) > 0.4 * (b.per100g.kcal ?? 0);

/**
 * Where a reference name says one of the words first: 0 as the food itself ("Poulet, haut de
 * cuisse", "Bette ou blette"), 1 as a cut of it ("Porc, filet mignon cuit"), null elsewhere: the
 * "fraise" of "Boisson à partir de sirop type menthe, fraise" is only a flavour.
 */
function placeIn(name: string, wanted: string[]): 0 | 1 | null {
  const [food = '', ...cuts] = name.split(/[,(]/);
  const says = (part: string) => wanted.includes(genderless(foodWords(part)[0] ?? ''));
  if (food.split(/ ou | or /).some(says)) return 0;
  return foodWords(food).length === 1 && cuts.slice(0, 1).some(says) ? 1 : null;
}

/**
 * Added to the bm25 relevance: popularity helps (log-damped); entries without brand, energy or
 * Nutri-Score sink, since they're usually incomplete or junk, and so do products not sold in the
 * country of the language asked in.
 */
const STANDING = '(p.brand IS NULL) * 4 + (p.kcal IS NULL) * 4 + (p.nutriscore_grade IS NULL) * 2 - ln(1 + p.popularity) * 0.5';
const ABROAD = "(@abroad <> '' AND ' ' || coalesce(p.countries, '') || ' ' NOT LIKE @abroad)";
const IN_FRANCE = '% france %';
const STANDINGS_READ = 20_000;

/** The food a reference is about: "Riz rouge" of "Riz rouge, cuit". */
const headOf = (p: Product) => (p.name.split(/[,(]/)[0] as string).trim().toLowerCase();

/** One opened food pack file. */
class FoodPack {
  private readonly db: Database.Database;
  private readonly byCode: Database.Statement<[string], ProductRow>;
  private searchStmt: Database.Statement<[{ query: string; abroad: string; limit: number }], ProductRow>;
  private readonly countStmt: Database.Statement<[string, number], number>;
  private readonly labelsStmt: Database.Statement<[string], number>;
  private readonly genericStmt: Database.Statement<[string], ProductRow>;
  private readonly similarStmt: Database.Statement<[string, number], ProductRow>;
  private readonly categoryStmt: Database.Statement<[string, number], ProductRow>;
  private readonly candidatesStmt: Database.Statement<[{ category: string; store: string; limit: number }], ProductRow>;

  /** Once searches are at their quickest. Never fails. */
  readonly ready: Promise<void>;

  constructor(path: string) {
    this.db = new Database(path, { readonly: true, fileMustExist: true });
    this.db.pragma('temp_store = MEMORY');
    // Every word of the labels with how many hold it, read from the search index: nothing is copied.
    this.db.exec("CREATE VIRTUAL TABLE temp.label_words USING fts5vocab('main', 'products_fts', 'row')");
    this.db.pragma('query_only = ON');
    const hasConsensus = Boolean(
      this.db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'product_consensus'").get(),
    );
    // Duplicate-entry medians, when the pack has them (pipeline/mizan_pipeline/consensus.py).
    const withConsensus = hasConsensus
      ? `SELECT p.*, c.n AS c_n, c.kcal AS c_kcal, c.sugars AS c_sugars, c.fat AS c_fat, c.sat_fat AS c_sat_fat,
           c.salt AS c_salt, c.protein AS c_protein
         FROM products p LEFT JOIN product_consensus c ON c.code = p.code`
      : 'SELECT p.* FROM products p';
    this.byCode = this.db.prepare(`${withConsensus} WHERE p.code = ?`);
    const searchWith = (standing: string, table = '') => this.db.prepare<[{ query: string; abroad: string; limit: number }], ProductRow>(`
      WITH found AS MATERIALIZED (
        SELECT rowid AS id, bm25(products_fts, 2.0, 1.0) AS score FROM products_fts WHERE products_fts MATCH @query LIMIT ${MAX_WEIGHED}),
      hits AS (
        SELECT f.id, f.score + ${standing} AS rank
        FROM found f ${table}
        ORDER BY rank LIMIT @limit)
      ${withConsensus} JOIN hits h ON h.id = p.rowid
      ORDER BY h.rank`);
    this.searchStmt = searchWith(`${STANDING} + ${ABROAD} * 4`, 'JOIN products p ON p.rowid = f.id');
    this.ready = this.readStandings().then(
      (read) => {
        if (!read) return;
        const { standing, away } = read;
        this.db.function('standing', { deterministic: true }, (id) => standing[id as number] as number);
        this.db.function('away', { deterministic: true }, (id) => away[id as number] as number);
        this.searchStmt = searchWith("standing(f.id) + (@abroad <> '' AND away(f.id)) * 4");
      },
      (err: unknown) => console.error('food pack: searches stay slower', err),
    );
    this.countStmt = this.db.prepare<[string, number], number>('SELECT count(*) FROM (SELECT 1 FROM products_fts WHERE products_fts MATCH ? LIMIT ?)').pluck();
    this.labelsStmt = this.db.prepare<[string], number>('SELECT doc FROM temp.label_words WHERE term = ?').pluck();
    this.genericStmt = this.db.prepare(`
      SELECT p.* FROM products_fts f JOIN products p ON p.rowid = f.rowid WHERE products_fts MATCH ? LIMIT 200`);
    // Products to estimate an empty label from; which ones really compare is decided in core.
    this.similarStmt = this.db.prepare(`
      SELECT p.* FROM products_fts f JOIN products p ON p.rowid = f.rowid
      WHERE products_fts MATCH ? AND p.kcal >= 5 LIMIT ?`);
    this.categoryStmt = this.db.prepare('SELECT p.* FROM products p WHERE p.category = ? AND p.kcal >= 5 LIMIT ?');
    // Same comparison category, scored products only, best Nutri-Score first. The store filter
    // matches whole words in the space-separated stores column ('' = any store).
    this.candidatesStmt = this.db.prepare(`
      ${withConsensus}
      WHERE p.category = @category AND p.nutriscore_grade IS NOT NULL
        AND (@store = '' OR ' ' || coalesce(p.stores, '') || ' ' LIKE '% ' || @store || ' %')
      ORDER BY p.nutriscore_score, p.popularity DESC
      LIMIT @limit`);
  }

  /**
   * What ranks each product whatever is searched, kept in memory: read from the file, a word on
   * 20,000 labels meant 20,000 products scattered over the disk. By small parts, so that requests
   * pass in between; until then a search reads them itself. null once the pack is closed.
   */
  private async readStandings(): Promise<{ standing: Float64Array; away: Uint8Array } | null> {
    const last = this.db.prepare<[], number | null>('SELECT max(rowid) FROM products').pluck().get() ?? 0;
    const part = this.db
      .prepare<[{ abroad: string; from: number; to: number }], [number, number, number]>(`SELECT p.rowid, ${STANDING}, ${ABROAD} FROM products p WHERE p.rowid > @from AND p.rowid <= @to`)
      .raw();
    const standing = new Float64Array(last + 1);
    const away = new Uint8Array(last + 1);
    for (let from = 0; from < last; from += STANDINGS_READ) {
      await new Promise((next) => setImmediate(next));
      if (!this.db.open) return null;
      for (const [id, value, isAway] of part.all({ abroad: IN_FRANCE, from, to: from + STANDINGS_READ })) {
        standing[id] = value;
        away[id] = isAway;
      }
    }
    return this.db.open ? { standing, away } : null;
  }

  /** Products from the same comparison category, for alternatives. */
  candidates(category: string, store: string | undefined, limit: number): Product[] {
    return this.candidatesStmt.all({ category, store: store ?? '', limit }).map(toProduct);
  }

  product(code: string): Product | null {
    for (const variant of codeVariants(code)) {
      const row = this.byCode.get(variant);
      if (row) return toProduct(row);
    }
    return null;
  }

  /** The words a mistyped one may stand for, the most used first; none when it is fine as it is. */
  private slips(typed: string): string[] {
    const labels = this.countStmt.get(`"${typed}"*`, MANY_LABELS) ?? 0;
    if (labels >= MANY_LABELS) return [];
    const word = typed.toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '');
    const near = [...new Set([word, foodWords(word)[0] ?? word].flatMap(oneSlipAway))]
      .map((w) => ({ w, labels: this.labelsStmt.get(w) ?? 0 }))
      .filter((n) => n.labels >= Math.max(SLIP_LABELS, (commonFood(n.w) ? SLIP_RATIO_COMMON : SLIP_RATIO) * labels))
      .sort((a, b) => b.labels - a.labels);
    return near.filter((n) => n.labels * 4 >= (near[0]?.labels ?? 0)).slice(0, 3).map((n) => n.w);
  }

  /** What I typed as a plain food ("riz", "haut de cuisse de poulet"): the reference tables, closest name first. */
  private generic(text: string, language: Language): Product[] {
    const wanted = foodWords(text).map(genderless);
    if (!wanted.length) return [];
    const common = commonFood(text, language);
    const code = common ? (language === 'fr' ? (common.ciqual ?? common.usda) : common.usda) : undefined;
    const first = code ? this.product(code) : null;
    const query = `name : (${tellingTerms(text, language).map((w) => oneOf(w, otherForms(w))).join(' AND ')}) AND brand : ${language === 'fr' ? 'ciqual' : 'usda'}`;
    const found = this.genericStmt
      .all(query)
      .map(toProduct)
      .map((product) => {
        const w = foodWords(product.name);
        // "Crème, 30 % MG" is cream, "Crème de cassis" isn't.
        const other = foodWords(product.name.split(/[,(]/)[0] as string).some((x) => !wanted.includes(genderless(x)) && !/^(\d+|mg)$/.test(x));
        const dry = (product.per100g.kcal ?? 0) >= DRY_KCAL && (product.per100g.carbs ?? 0) >= DRY_CARBS && w.some((x) => TO_COOK.has(x)) && !wanted.some((x) => TO_COOK.has(x));
        const unmeant = w.map(genderless).some((x) => NOT_MEANT.has(x) && !wanted.includes(x));
        return { product, dry, unmeant, words: w.map(genderless), place: placeIn(product.name, wanted), length: w.length + (other ? 3 : 0) + (w.some((x) => NOT_AS_EATEN.has(x)) ? 2 : 0) + (unmeant ? 50 : 0) };
      })
      .filter(({ product, place, words: w }) => product.code !== code && place !== null && wanted.every((x) => w.includes(x)))
      .sort((a, b) => Number(a.words[0] !== wanted[0]) - Number(b.words[0] !== wanted[0]) || a.length - b.length);
    // The plate before the packet, when the table has both under one name: cooked, the same food holds less.
    const named = (f: (typeof found)[number]) => found.filter((g) => headOf(g.product) === headOf(f.product));
    const packet = (f: (typeof found)[number]) => f.dry && named(f).some((g) => !g.dry && !g.unmeant && (g.product.per100g.kcal ?? Infinity) < (f.product.per100g.kcal ?? 0));
    const plated = [...new Set(found.map(named).map((same) => same[0]))].flatMap((lead) => (lead ? named(lead).sort((x, y) => Number(packet(x)) - Number(packet(y))) : []));
    // "Mouton, gigot cru" is a gigot, as long as nothing is called so first.
    const best = Math.min(...plated.map((f) => f.place ?? 0));
    return [...(first ? [first] : []), ...plated.filter((f) => f.place === best).map((f) => f.product)].slice(0, MAX_GENERIC);
  }

  /**
   * Reference foods first, except for what is bought in a pack: there my usual brand is. Then the
   * products, those with values from a real label before estimates, then those whose energy can't
   * be right, then the unknown ones. One slip in a word is forgiven, and so are plural and gender.
   */
  search(text: string, limit: number, language: Language = 'en', correct: (p: Product) => Product = (p) => p): FoundProduct[] {
    const terms = tellingTerms(text, language).map((typed) => ({ typed, slips: this.slips(typed) }));
    if (!terms.length) return [];
    const groupsOf = (start = '') => terms.map(({ typed, slips }, i) => oneOf(typed, [...otherForms(typed), ...slips], i ? '' : start));
    const groups = groupsOf();
    let query = groups.join(' AND ');
    // On very many labels: only those starting with the first word.
    if ((this.countStmt.get(query, MAX_WEIGHED + 1) ?? 0) > MAX_WEIGHED) query = groupsOf('^').join(' AND ');

    const said = terms.map((t) => t.slips[0] ?? t.typed).join(' ');
    let references = this.generic(text, language);
    if (!references.length && terms.some((t) => t.slips.length)) references = this.generic(said, language);
    if (!references.length) {
      const fish = said.split(' ').filter((w) => !FISH_CUTS.has(genderless(foodWords(w)[0] ?? w)));
      if (fish.length && fish.length < terms.length) references = this.generic(fish.join(' '), language).filter((p) => FISH.test(p.code));
    }
    references = references.slice(0, limit).map(correct);

    const read = (q: string, n: number) =>
      this.searchStmt.all({ query: q, abroad: language === 'fr' ? IN_FRANCE : '', limit: n }).map(toProduct).map((p) => this.fill(correct(p)));
    const seen = new Set(references.map((p) => p.code));
    const products = read(query, limit).filter((p) => !seen.has(p.code));
    const asked = terms.flatMap((t) => [t.typed, ...t.slips]).flatMap(foodWords);
    // "sriracha" is mostly said of sauces, "nems" isn't, nor anything the reference tables know by that name.
    const named = `name : (${groups.join(' AND ')})`;
    const sauces = !references.length && (this.countStmt.get(`${named} AND name : (sauce OR sauces)`, MAX_WEIGHED) ?? 0) >= SAUCE_SHARE * (this.countStmt.get(named, MAX_WEIGHED) ?? 0);
    const beyond = (p: Product) => wordsBeyond(asked, p, sauces);

    // What similar products agree on, to tell a wrong label from a right one.
    const typical = agreedKcal([...products.filter((p) => !p.filled && beyond(p) <= MAX_BEYOND && energyDoubt(p) === null), ...references]);
    const common = commonFood(text, language) ?? commonFood(said, language);
    const reference = references[0];
    const packed = common ? Boolean(common.packaged) : !reference || isPackedReference(reference);
    // "nutella" names a brand: mine has nothing to do there.
    const branded = products.filter((p) => foodWords(p.brand ?? '').some((w) => asked.includes(w))).length * 3 > products.length;
    // The reference is that very food, not only one of its kind: mine must be close to it.
    const kcal = reference && (common || beyond(reference) === 0) ? reference.per100g.kcal : null;
    /** Mine, when it surely is the same food, and its label is whole and right. */
    const fits = (p: Product) => {
      const { kcal: energy, protein, carbs, fat } = p.per100g;
      if (energy === null || protein === null || carbs === null || fat === null || p.filled || energyDoubt(p, typical) !== null) return false;
      // Never the dry risotto for the cooked one: some reference of that name must be close.
      const known = references.flatMap((r) => r.per100g.kcal ?? []);
      if (known.length && !known.some((k) => !farFrom(energy, k))) return false;
      // Next to nothing is only right when the reference says so too.
      return kcal === null ? !reference || energy >= 5 : !farFrom(energy, kcal) && (energy >= 5 || kcal < 5);
    };
    const mine = branded
      ? []
      : read(`brand : carrefour AND ${named}`, DEFAULTS_READ)
          .filter((p) => isDefaultBrand(p) && !seen.has(p.code) && beyond(p) <= (packed && reference ? MAX_BEYOND : 0) && fits(p))
          .sort((a, b) => beyond(a) - beyond(b) || b.popularity - a.popularity)
          .slice(0, MAX_DEFAULTS);
    // Said "yaourt", a plain one is meant: of an everyday food only the same one takes the place of the reference.
    const instead = packed && mine[0] !== undefined && (!common || beyond(mine[0]) === 0);
    for (const p of mine) seen.add(p.code);

    const others = products
      .filter((p) => !seen.has(p.code))
      .map((p): FoundProduct => (p.per100g.kcal !== null && !p.filled && energyDoubt(p) !== null ? { ...p, doubtful: true } : p));
    const rank = (p: FoundProduct) => (p.per100g.kcal === null ? 3 : p.doubtful ? 2 : p.filled ? 1 : 0);
    const [first, ...rest] = instead ? [...mine, ...references] : [...references, ...mine];
    return [...(first ? [{ ...first, preferred: true } satisfies FoundProduct] : []), ...rest, ...others.sort((a, b) => rank(a) - rank(b))].slice(0, limit);
  }

  private readonly filledCache = new Map<string, Product>();

  /** The product with usable values when its label is empty, else as it is (see core/fill.ts). */
  fill(product: Product): Product {
    const gap = energyGap(product);
    if (gap === 'none') return product;
    const cacheable = !product.corrected;
    const cached = cacheable ? this.filledCache.get(product.code) : undefined;
    if (cached) return cached;
    const own = gap === 'macros' ? fillFromMacros(product) : null;
    // Macros I read on the label myself beat any comparison; water is never compared with syrups.
    if (own && product.corrected?.length) return own;
    if (!own && mayHaveNoEnergy(product)) return asUnknown(product);
    const words = nameWords(product);
    const query = words.length ? toFtsQuery(words.join(' ')) : null;
    const named = query ? similarTo(product, this.similarStmt.all(`name : (${query})`, 400).map(toProduct)) : [];
    const same = product.category ? named.filter((c) => c.category === product.category || c.category === 'generic-foods') : named;
    const similar =
      fillFromSimilar(product, same) ??
      fillFromSimilar(product, named) ??
      (product.category ? fillFromSimilar(product, similarTo(product, this.categoryStmt.all(product.category, 400).map(toProduct))) : null);
    // Its own macros, unless they are half empty too: chicken with protein and no fat.
    const filled = own && !(similar && farApart(own, similar)) ? own : (similar ?? asUnknown(product));
    if (cacheable) {
      if (this.filledCache.size > 5000) this.filledCache.clear();
      this.filledCache.set(product.code, filled);
    }
    return filled;
  }

  private readonly statsCache = new Map<string, CategoryStats>();

  /** Median/MAD per nutrient for a comparison category ({} when unknown or too small). */
  categoryStats(category: string | null): CategoryStats {
    if (!category) return {};
    const cached = this.statsCache.get(category);
    if (cached) return cached;
    const hasTable = this.db
      .prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'category_stats'")
      .get();
    const rows = hasTable
      ? (this.db.prepare('SELECT nutrient, n, median, mad FROM category_stats WHERE category = ?').all(category) as {
          nutrient: string;
          n: number;
          median: number;
          mad: number;
        }[])
      : [];
    const key: Record<string, keyof CategoryStats> = {
      kcal: 'kcal',
      sugars: 'sugars',
      fat: 'fat',
      sat_fat: 'satFat',
      salt: 'salt',
      protein: 'protein',
    };
    const stats: CategoryStats = {};
    for (const r of rows) {
      const k = key[r.nutrient];
      if (k) stats[k] = { n: r.n, median: r.median, mad: r.mad };
    }
    if (this.statsCache.size > 5000) this.statsCache.clear();
    this.statsCache.set(category, stats);
    return stats;
  }

  meta(): FoodMeta {
    const rows = this.db.prepare('SELECT key, value FROM meta').all() as {
      key: string;
      value: string;
    }[];
    const meta = Object.fromEntries(rows.map((r) => [r.key, r.value]));
    return { productCount: Number(meta.product_count ?? 0), builtAt: meta.built_at ?? null };
  }

  close(): void {
    this.db.close();
  }
}

const CHECK_EVERY_MS = 5_000;

/**
 * The food pack in use. When pipeline/ puts a new file in place, it is opened next to the current
 * one and swapped in; a missing or broken file changes nothing. The vault isn't involved.
 */
export class FoodDb {
  private pack: FoodPack;
  private seen: string | null;
  private checkedAt: number;

  constructor(
    private readonly path: string,
    private readonly now: () => number = Date.now,
  ) {
    this.seen = this.fileId();
    this.checkedAt = now();
    this.pack = new FoodPack(path);
  }

  /** Changes when the file is replaced; null when it's missing. */
  private fileId(): string | null {
    const st = statSync(this.path, { throwIfNoEntry: false });
    return st ? `${st.ino}:${st.size}:${st.mtimeMs}` : null;
  }

  reloadIfChanged(): void {
    this.checkedAt = this.now();
    let next: FoodPack | null = null;
    try {
      const id = this.fileId();
      if (id === null || id === this.seen) return;
      this.seen = id;
      next = new FoodPack(this.path);
      const { productCount } = next.meta();
      if (productCount === 0) throw new Error('no products in it');
      const old = this.pack;
      this.pack = next;
      old.close();
      console.info(`food pack reloaded: ${productCount} products`);
    } catch (error) {
      if (next !== this.pack) next?.close();
      console.error('food pack: the new file is unusable, keeping the current one', error);
    }
  }

  private get current(): FoodPack {
    if (this.now() - this.checkedAt >= CHECK_EVERY_MS) this.reloadIfChanged();
    return this.pack;
  }

  candidates(category: string, store: string | undefined, limit: number): Product[] {
    return this.current.candidates(category, store, limit);
  }

  product(code: string): Product | null {
    return this.current.product(code);
  }

  search(text: string, limit: number, language?: Language, correct?: (p: Product) => Product): FoundProduct[] {
    return this.current.search(text, limit, language, correct);
  }

  fill(product: Product): Product {
    return this.current.fill(product);
  }

  categoryStats(category: string | null): CategoryStats {
    return this.current.categoryStats(category);
  }

  get ready(): Promise<void> {
    return this.pack.ready;
  }

  meta(): FoodMeta {
    return this.current.meta();
  }

  close(): void {
    this.pack.close();
  }
}
