import { describe, expect, it, vi } from 'vitest';

import { ProductLookup, toProduct } from '../src/lookup';
import { OutboundError, type FetchText } from '../src/outbound';
import { setup } from './helpers';

const CODE = '3428273250071';
const answer = {
  status: 1,
  product: {
    code: CODE,
    product_name: 'Lait protéiné',
    brands: 'Lactel, Lactalis',
    quantity: '1 l',
    nutriments: { 'energy-kcal_100g': 48, proteins_100g: '5', carbohydrates_100g: 4.8, fat_100g: 0.999, salt_100g: -1 },
    nutriscore_grade: 'unknown',
    additives_tags: ['en:e407', 'en:e339', 'en:e407'],
    ingredients_text: 'Skimmed milk',
    ingredients_text_fr: 'Protéines de _lait_, <b>sel</b>',
    compared_to_category: 'en:Skimmed milks',
    categories_tags: ['en:dairies', 'en:milks'],
    image_front_url: 'https://images.openfoodfacts.org/images/products/342/827/325/0071/front_fr.4.400.jpg',
  },
};
const found: FetchText = () => Promise.resolve(JSON.stringify(answer));

describe('toProduct', () => {
  it('reads an answer like a product of the pack', () => {
    expect(toProduct(CODE, answer)).toMatchObject({
      code: CODE,
      name: 'Lait protéiné',
      brand: 'Lactel',
      per100g: { kcal: 48, protein: 5, carbs: 4.8, fat: 1, salt: null, sugars: null },
      nutriscore: null,
      additives: ['e339', 'e407'],
      category: 'skimmed-milks',
      ingredients: 'Protéines de lait, sel',
      image: { key: 'front_fr', rev: 4 },
    });
  });

  it('refuses what it can’t use', () => {
    for (const bad of [null, {}, { product: null }, { product: {} }, { product: { product_name: ' ' } }, { product: { ...answer.product, obsolete: 'on' } }]) {
      expect(toProduct(CODE, bad)).toBeNull();
    }
    const odd = toProduct(CODE, { product: { product_name: 'X', nutriments: 'no', additives_tags: [1], image_front_url: 'https://evil.example/front_fr.4.400.png' } });
    const wild = toProduct(CODE, { product: { product_name: 'X', brands: 'b'.repeat(150), nova_group: 9, nutriments: { proteins_100g: 5000, 'energy-kcal_100g': 90 } } });
    expect(wild).toMatchObject({ brand: 'b'.repeat(100), nova: null, per100g: { protein: null, kcal: 90 } });
    expect(odd).toMatchObject({ image: null, additives: [], per100g: { kcal: null } });
  });
});

describe('ProductLookup', () => {
  it('asks once, with the barcode only', async () => {
    const fetchText = vi.fn(found);
    const lookup = new ProductLookup(fetchText);
    await lookup.product(CODE);
    expect((await lookup.product(CODE))?.name).toBe('Lait protéiné');
    expect(fetchText).toHaveBeenCalledTimes(1);
    expect(new URL(fetchText.mock.calls[0]?.[0] as string).pathname).toBe(`/api/v2/product/${CODE}`);
  });

  it('never sends an invalid number, nor anything when it is off', async () => {
    const fetchText = vi.fn(found);
    expect(await new ProductLookup(fetchText).product('3428273250072')).toBeNull();
    expect(await new ProductLookup(null).product(CODE)).toBeNull();
    expect(fetchText).not.toHaveBeenCalled();
  });

  it('remembers an unknown product for a while, but not a failure', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    let time = 0;
    const missing = vi.fn(() => Promise.reject(new OutboundError('host', 404)));
    const lookup = new ProductLookup(missing, () => time);
    await lookup.product(CODE);
    await lookup.product(CODE);
    expect(missing).toHaveBeenCalledTimes(1);
    time = 11 * 60_000;
    await lookup.product(CODE);
    expect(missing).toHaveBeenCalledTimes(2);

    const down = vi.fn(() => Promise.reject(new Error('timeout')));
    const other = new ProductLookup(down);
    await other.product(CODE);
    await other.product(CODE);
    expect(down).toHaveBeenCalledTimes(2);
  });
});

describe('GET /api/products/:code', () => {
  it('falls back on Open Food Facts, for a paired phone only', async () => {
    const lookup = vi.fn(found);
    const s = setup(undefined, { lookup });
    const token = await s.pair();
    expect((await s.request(`/api/products/${CODE}`)).status).toBe(401);
    expect((await s.request('/api/products/3017620422003', { token })).status).toBe(200);
    expect(lookup).not.toHaveBeenCalled();
    const res = await s.request(`/api/products/${CODE}`, { token });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ product: { name: 'Lait protéiné' }, health: {} });
    expect((await s.request(`/api/products/${CODE}/alternatives`, { token })).status).toBe(200);
  });
});
