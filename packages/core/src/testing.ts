import type { Per100g, Product } from './product';

/** Build a Product for tests; every field can be overridden. */
export function makeProduct(overrides: Partial<Omit<Product, 'per100g'>> & { per100g?: Partial<Per100g> } = {}): Product {
  const { per100g, ...rest } = overrides;
  return {
    code: '3000000000000',
    name: 'Test product',
    brand: 'Brand',
    quantity: null,
    servingSize: null,
    servingG: null,
    nutriscore: { grade: 'a', points: -2 },
    nova: 1,
    additives: [],
    category: 'test',
    categories: [],
    stores: [],
    countries: [],
    qualityErrors: [],
    image: null,
    popularity: 0,
    ...rest,
    per100g: {
      kcal: 100, protein: 5, carbs: 15, sugars: 2, fat: 2, satFat: 0.5, fiber: 1, salt: 0.1,
      fvl: null, alcohol: null, polyols: null,
      ...per100g,
    },
  };
}
