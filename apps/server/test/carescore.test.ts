import { buildCareIndex, careCandidate, careScore, careSheet } from '@mizan/core';
import { expect, it } from 'vitest';

import { shippedGlossary, shippedLists } from '../src/caredata';

/** Lists as people typed or photographed them for Open Beauty Facts, read with the shipped official lists. */
const index = buildCareIndex(shippedLists(), shippedGlossary());
const read = (text: string) => {
  const sheet = careSheet(text, index);
  const flagged = sheet.ingredients.filter((i) => ['banned', 'disruptor', 'evaluation'].includes(i.status)).map((i) => i.name);
  return { ...careScore(sheet), flagged, names: sheet.ingredients.map((i) => i.name ?? `?${i.label}`) };
};

it('finds a banned name when commas are missing', () => {
  const perfume = read(
    'ALCOHOL DENAT - AQUA (WATER)- PARFUM (FRAGRANCE)- HYDROXYISOHEXYL 3-CYCLOHEXENE CARBOXALDEHYDE-LIMONENE COUMARIN-CITRONELLOL-GERANIOL LINALOOL-CITRAL-FARNESOL',
  );
  expect(perfume.flagged).toEqual(['HYDROXYISOHEXYL 3-CYCLOHEXENE CARBOXALDEHYDE']);
  expect(perfume.names).toHaveLength(11);
  const soap = read(
    'SODIUM PALMATE. SODIUM COCOATE PARFUM (FRAGRANCE). TETRASODIUM ETIDRONATE . AQUA (WATER) HEXYL CINNAMAL GLYCERIN HEXYLENE GLYCOL . PROPYLENE GLYCOL . LINALOOL . BENZYL SALICYLATE . LIMONENE . TETRASODIUM EDTA . BUTYLPHENYL METHYLPROPIONAL . GERANIOL . CAMELLIA SINENSIS LEAF EXTRACT . &quot;8RN01-3&quot;',
  );
  expect(soap.flagged).toEqual(['BUTYLPHENYL METHYLPROPIONAL']);
  expect(soap.score).toBeLessThanOrEqual(10);
  const cream = read(
    'AQUA (PURIFIED WATER) . UREA . GLYCERIN . PARAFFINUM LIQUIDUM (MINERAL OIL) . BUTYROSPERMUM PARKII BUTTER (SHEA BUTTER) . POLYACRYLATE-13 . OCTYLDODECANOL . TRIETHANOLAMINE . CAPRYLIC/CAPRIC TRIGLYCERIDE . HEXYLDECYL STEARATE . SALICYLIC ACID . SILICA DIMETHYL SILYLATE . SERINE',
  );
  expect(cream.flagged).toEqual(['SALICYLIC ACID']);
  expect(cream.names).toHaveLength(13);
});

it('gives no score when an unread name looks like a flagged one', () => {
  const deodorant = read(
    'Aqua,Aluminum Chlorohydrate,Isoceteth-20,Parafinium Liquidium,Butylene Glycol,Glyceryl Isostearate,Laureth-7 Citrate,Palmitamidopropyltrimonium Chloride,Propylene Glycol, PEG-150 Distearate,Linalool,Limonene,Citronellol,Butyphenyl Methylpropional,Benzyl Alcohol,Alpha-Isomethyl Ionone,Parfum',
  );
  expect(deodorant).toMatchObject({ score: null, note: 'No score: “Butyphenyl Methylpropional” can’t be read, and it looks like BUTYLPHENYL METHYLPROPIONAL.' });
  const base = 'Aqua, Glycerin, Dimethicone, Panthenol, Tocopherol, Parfum';
  expect(read(`${base}, Tetramethyl Acetyloctahydronaphtalenes`).score).toBeNull();
  // Already counted, or already at the bottom.
  expect(read(`${base}, Sodium Fluoride, Sodium Fluoricle`).score).toBe(65);
  expect(read(`${base}, Lyral, Butyphenyl Methylpropional`).score).toBe(10);
  // Nearer to a harmless name, or made of words that are all spelled right.
  for (const name of ['TRETHANOLAMINE', 'POTASSIUM SOBATE', 'Ethylene Glycol Distearat', 'Hydroxypropyltrimonium Chloride']) expect(read(`${base}, ${name}`).score).not.toBeNull();
});

it('knows American, trade and French names', () => {
  const shampoo = read(
    'Active Ingredient: Pyrithione Zinc 1%Inactive Ingredients: Water, Sodium Lauryl Sulfate, Sodium Laureth Sulfate, Glycol Distearate, Zinc Carbonate, Sodium Chloride, Sodium Xylenesulfonate, Cocamidopropyl Betaine, Fragrance, Dimethicone, Sodium Benzoate, Guar Hydroxypropyltrimonium Chloride, Magnesium Carbonate Hydroxide, Methylchloroisothiazolinone, Blue 1, Methylisothiazolinone, Red 33',
  );
  expect(shampoo.flagged).toEqual(['ZINC PYRITHIONE']);
  expect(read('Avobenzone 1.5%, aqua, cetearyl alcohol, glycerin, parfum, panthenol').flagged).toEqual(['BUTYL METHOXYDIBENZOYLMETHANE']);
  expect(read('calcium carbonate, aqua, hydrated silica, aroma, perlite, cellulose gum, fluorure de sodium (1450 ppm F)').flagged).toEqual(['SODIUM FLUORIDE']);
});

it('accuses nobody of half a name', () => {
  const blades = 'PEG-115M, PEG-7M, PEG-100, PENTAERYTHRITYL TETRA-DI-T-BUTYL HYDROXYHYDROCINNAMATE, ALOE BARBADENSIS LEAF JUICE, TOCOPHERYL ACETATE, TRIS(DI-T-BUTYL) PHOSPHITE.';
  expect(read(blades).flagged).toEqual([]);
  const conditioner = read('water, cetearyl alcohol, dimethicone, stearamidopropyl, dimethylamine,behentrimonium chloride, ascorbic acid, panthenol,tocopherol acetate, biotin, niacinamide, fragrance');
  expect(conditioner.flagged).toEqual([]);
  expect(conditioner.names).toContain('STEARAMIDOPROPYL DIMETHYLAMINE');
  expect(read('Sodium Hydroxide, Caprylhydroxamic Acid, Styrene. Acrylates Copolymer, Sodium Gluconate, Triethyl Citrate').names).toContain('STYRENE/ACRYLATES COPOLYMER');
  expect(read('Sodium Hydroxide, Allantoin, Benzophenone - 4, Disodium EDTA, Menthyl Lactate, Papain').names).toContain('BENZOPHENONE-4');
  expect(read('Aqua, Glycerin, Panthenol, Citronellol, Butylphenyl, Methylpropional').flagged).toEqual(['BUTYLPHENYL METHYLPROPIONAL']);
});

it('scores no short list, except an oil, a butter or a soap', () => {
  for (const text of ['limonene, linalool.', 'Cellulose', 'Alcohol Denat., Aqua (Water), Parfum (Fragrance). The detailed INCI ingredient list is not publicly disclosed by the manufacturer.', 'Zinc'])
    expect(read(text).score).toBeNull();
  for (const text of ['Prunus amygdalus dulcis oil', 'Petrolatum', 'Shea Butter', 'Talc, Parfum', 'Potassium Alum']) expect(read(text).score).toBeGreaterThanOrEqual(95);
});

it('does not take a trace of calcium fluoride for a fluoride mouthwash', () => {
  const ratanhia =
    'Alcohol, Water (Aqua), Commiphora Myrrha Resin Extract, Krameria Triandra Root Extract, Flavor (Aroma), Aesculus Hippocastanum (Horse Chestnut) Bark Extract, Calcium Fluoride, Magnesium Sulfate, Lactose, Limonene, Linalool, Eugenol';
  const product = { code: '4001638098069', name: 'Ratanhia', brand: 'Weleda', popularity: 1, local: true };
  expect(careCandidate(product, careSheet(ratanhia, index))?.fluoride).toBe(false);
  expect(careCandidate(product, careSheet(`${ratanhia}, Sodium Monofluorophosphate`, index))?.fluoride).toBe(true);
});

it('scores a banned name 10 whatever the official file says of its hazard', () => {
  // The column on cancer and fertility is empty for recent bans, Lilial included: it can't rank them.
  const lilial = shippedLists().entries.find((e) => e.list === 'annex-II' && e.ref === '1666');
  expect(lilial?.cmr).toBeUndefined();
  const base = 'Aqua, Glycerin, Dimethicone, Panthenol, Tocopherol';
  expect([read(`${base}, Butylphenyl Methylpropional`).score, read(`${base}, Formaldehyde`).score]).toEqual([10, 10]);
});
