/** Nutrients per 100 g (or 100 ml). `null` means unknown, never zero. */
export interface Per100g {
  kcal: number | null;
  protein: number | null;
  carbs: number | null;
  sugars: number | null;
  fat: number | null;
  satFat: number | null;
  fiber: number | null;
  salt: number | null;
  /** Fruit, vegetable and legume share estimated from ingredients (%). */
  fvl: number | null;
  alcohol: number | null;
  polyols: number | null;
}

/** A packaged product as served by the Mizan server (from Open Food Facts). */
export interface Product {
  code: string;
  name: string;
  brand: string | null;
  quantity: string | null;
  servingSize: string | null;
  servingG: number | null;
  per100g: Per100g;
  nutriscore: { grade: string; points: number | null } | null;
  nova: number | null;
  additives: string[];
  /** The list printed on the pack, in French if the source has it. Absent from an older food pack. */
  ingredients?: string | null;
  category: string | null;
  categories: string[];
  stores: string[];
  countries: string[];
  /** Open Food Facts' own data-quality error tags. */
  qualityErrors: string[];
  image: { key: string; rev: number } | null;
  popularity: number;
  /** Medians across duplicate entries of the same product (same brand and name), if 3+ exist. */
  consensus?: Consensus | null;
  /** Nutrients I corrected myself from the label; they replace the source values. */
  corrected?: (keyof Per100g)[];
  /** The label is empty in the source: energy worked out from the macros, or every value from `n` similar products. */
  filled?: { from: 'macros' } | { from: 'similar'; n: number };
}

export interface Consensus {
  n: number;
  kcal: number | null;
  sugars: number | null;
  fat: number | null;
  satFat: number | null;
  salt: number | null;
  protein: number | null;
}
