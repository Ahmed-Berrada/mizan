import { describe, expect, it } from 'vitest';

import { COMMON_FOODS } from './common-foods';
import { asHeard, bestMatch, commonFood, foodWords, genderless, parseMeal, spokenGrams, type SpokenItem } from './spoken';

/** "count unit name" for each item, "?" for no amount. */
const read = (text: string) => parseMeal(text).map((i) => [i.count ?? '?', i.unit, i.name].filter((x) => x !== null).join(' '));

describe('parseMeal in French', () => {
  it('reads the usual sentence', () => {
    expect(read('200 grammes de poulet, une banane et deux oeufs')).toEqual(['200 g poulet', '1 banane', '2 oeufs']);
  });

  it('copes without any comma', () => {
    expect(read('deux cents grammes de riz une pomme trois œufs')).toEqual(['200 g riz', '1 pomme', '3 oeufs']);
  });

  it('reads numbers in words', () => {
    expect(read('cent cinquante grammes de riz')).toEqual(['150 g riz']);
    expect(read('deux cent cinquante ml de lait')).toEqual(['250 ml lait']);
    expect(read('quatre-vingt-dix grammes de pain')).toEqual(['90 g pain']);
    expect(read('quatre vingts grammes de pain')).toEqual(['80 g pain']);
    expect(read('soixante-dix grammes de pâtes')).toEqual(['70 g pâtes']);
    expect(read('vingt et un grammes d’amandes')).toEqual(['21 g amandes']);
    expect(read('dix-huit amandes')).toEqual(['18 amandes']);
    expect(read('mille deux cents ml de lait')).toEqual(['1200 ml lait']);
  });

  it('reads halves, quarters and dozens', () => {
    expect(read('un demi avocat')).toEqual(['0.5 avocat']);
    expect(read('une demi-baguette')).toEqual(['1 demi-baguette']);
    expect(read('une banane et demie')).toEqual(['1.5 banane']);
    expect(read('un litre et demi de lait')).toEqual(['1500 ml lait']);
    expect(read('un kilo et demi de poulet')).toEqual(['1500 g poulet']);
    expect(read('un quart de camembert')).toEqual(['0.25 camembert']);
    expect(read('une demi douzaine d’oeufs')).toEqual(['6 oeufs']);
  });

  it('reads units', () => {
    expect(read('1,5 kg de pommes de terre')).toEqual(['1500 g pommes de terre']);
    expect(read('33 cl de jus d’orange')).toEqual(['330 ml jus d’orange']);
    expect(read('1l de lait')).toEqual(['1000 ml lait']);
    expect(read('150g de skyr')).toEqual(['150 g skyr']);
    expect(read('une cuillère à soupe d’huile d’olive')).toEqual(['1 tbsp huile d’olive']);
    expect(read('2 cuillères à café de miel')).toEqual(['2 tsp miel']);
    expect(read('deux tranches de pain, un pot de yaourt, un verre de lait')).toEqual(['2 slice pain', '1 pot yaourt', '1 glass lait']);
    expect(read('un grand bol de céréales et une poignée d’amandes')).toEqual(['1 bowl céréales', '1 handful amandes']);
    expect(read('une portion de frites, 3 unités de biscotte')).toEqual(['1 portion frites', '3 piece biscotte']);
  });

  it('drops filler words', () => {
    expect(read('J’ai mangé au petit-déjeuner deux tartines et un café')).toEqual(['2 tartines', '1 café']);
    expect(read('Alors, euh, ce midi j’ai pris du riz avec du poulet, puis une compote')).toEqual(['? riz', '? poulet', '1 compote']);
  });

  it('keeps compound dishes whole and splits two foods', () => {
    expect(read('un yaourt aux fruits et céréales')).toEqual(['1 yaourt aux fruits et céréales']);
    expect(read('un yaourt aux fruits et des céréales')).toEqual(['1 yaourt aux fruits', '? céréales']);
    expect(read('poulet et riz')).toEqual(['? poulet', '? riz']);
    expect(read('pain au chocolat et banane')).toEqual(['? pain au chocolat', '? banane']);
    expect(read('pâtes avec sauce tomate')).toEqual(['? pâtes avec sauce tomate']);
    expect(read('un yaourt avec 10 g de miel')).toEqual(['1 yaourt', '10 g miel']);
    expect(read('riz plus poulet')).toEqual(['? riz', '? poulet']);
  });

  it('keeps percentages and half-skimmed milk in the name', () => {
    expect(read('200 g de fromage blanc 0%')).toEqual(['200 g fromage blanc 0%']);
    expect(read('un verre de lait demi-écrémé')).toEqual(['1 glass lait demi-écrémé']);
    expect(read('un verre de lait demi écrémé')).toEqual(['1 glass lait demi écrémé']);
    expect(read('30 g de chocolat noir 70 pour cent')).toEqual(['30 g chocolat noir 70%']);
  });

  it('takes an amount said after the food', () => {
    expect(read('poulet 200 grammes, riz 150 g')).toEqual(['200 g poulet', '150 g riz']);
    expect(read('oeufs 2')).toEqual(['2 oeufs']);
  });

  it('gives nothing for nothing', () => {
    expect(read('')).toEqual([]);
    expect(read('euh, ce matin')).toEqual([]);
    expect(read('200 grammes')).toEqual([]);
  });
});

describe('parseMeal in English', () => {
  it('reads the usual sentence', () => {
    expect(read('I had 200 grams of chicken, a banana and two eggs for breakfast')).toEqual(['200 g chicken', '1 banana', '2 eggs']);
  });

  it('reads numbers and halves in words', () => {
    expect(read('a hundred and fifty grams of rice')).toEqual(['150 g rice']);
    expect(read('two hundred ml of milk')).toEqual(['200 ml milk']);
    expect(read('half an avocado')).toEqual(['0.5 avocado']);
    expect(read('half a banana and one and a half apples')).toEqual(['0.5 banana', '1.5 apples']);
    expect(read('a couple of eggs, a dozen almonds')).toEqual(['2 eggs', '12 almonds']);
    expect(read('a few strawberries')).toEqual(['? strawberries']);
  });

  it('reads units', () => {
    expect(read('two slices of bread with 10g of butter')).toEqual(['2 slice bread', '10 g butter']);
    expect(read('a tablespoon of olive oil, a cup of coffee, a handful of walnuts')).toEqual(['1 tbsp olive oil', '1 cup coffee', '1 handful walnuts']);
  });

  it('keeps compound dishes whole and splits two foods', () => {
    expect(read('yogurt with fruit and cereal')).toEqual(['? yogurt with fruit and cereal']);
    expect(read('chicken and rice')).toEqual(['? chicken', '? rice']);
    expect(read('peanut butter and jam')).toEqual(['? peanut butter', '? jam']);
    expect(read('some chicken and some rice')).toEqual(['? chicken', '? rice']);
  });
});

describe('amounts said twice or in parts', () => {
  const one = (text: string) => {
    const item = parseMeal(text)[0] as SpokenItem;
    return [parseMeal(text).length, item.name, spokenGrams(item, commonFood(item.name))];
  };
  it('uses the weight of each piece', () => {
    expect(one('un steak haché de 125 g')).toEqual([1, 'steak haché', { grams: 125, estimated: false }]);
    expect(one('deux steaks hachés de 125 g')).toEqual([1, 'steaks hachés', { grams: 250, estimated: false }]);
    expect(one('une boîte de thon de 140 g')).toEqual([1, 'thon', { grams: 140, estimated: false }]);
    expect(parseMeal('une banane 200 g de poulet').map((x) => x.count)).toEqual([1, 200]);
  });
  it('reads a quarter of a litre and spaced thousands', () => {
    expect(one('un quart de litre de lait')).toEqual([1, 'lait', { grams: 250, estimated: false }]);
    expect(one('1 000 g de riz')).toEqual([1, 'riz', { grams: 1000, estimated: false }]);
  });
  it('counts small pieces, not grams', () => {
    expect(one('20 fraises')[2]).toEqual({ grams: 240, estimated: true });
    expect(one('200 poulet')[2]).toEqual({ grams: 200, estimated: false });
  });
});

describe('spokenGrams', () => {
  const amount = (text: string, known = {}) => {
    const [item] = parseMeal(text);
    return item ? spokenGrams(item, commonFood(item.name), known) : null;
  };

  it('takes a said weight as it is', () => {
    expect(amount('200 g de poulet', { last: 90 })).toEqual({ grams: 200, estimated: false });
    expect(amount('200 poulet')).toEqual({ grams: 200, estimated: false });
  });

  it('counts pieces and units from usual weights', () => {
    expect(amount('deux oeufs')).toEqual({ grams: 120, estimated: true });
    expect(amount('une banane')).toEqual({ grams: 120, estimated: true });
    expect(amount('a large banana')).toEqual({ grams: 120, estimated: true });
    expect(amount('deux tranches de pain')).toEqual({ grams: 70, estimated: true });
    expect(amount('un bol de céréales')).toEqual({ grams: 40, estimated: true });
    expect(amount('une cuillère de beurre')).toEqual({ grams: 15, estimated: true });
  });

  it('falls back on my last amount, then the serving, then 100 g', () => {
    expect(amount('du poulet', { last: 180 })).toEqual({ grams: 180, estimated: true });
    expect(amount('mystère', { serving: 40 })).toEqual({ grams: 40, estimated: true });
    expect(amount('mystère')).toEqual({ grams: 100, estimated: true });
    expect(amount('deux mystères', { last: 30 })).toEqual({ grams: 60, estimated: true });
  });

  it('stays within what an entry may hold', () => {
    expect(amount('10 kg de riz')).toEqual({ grams: 5000, estimated: false });
    expect(amount('0 g de riz')).toEqual({ grams: 1, estimated: false });
  });
});

describe('matching', () => {
  it('knows about sixty everyday foods, each name once', () => {
    expect(COMMON_FOODS.length).toBeGreaterThanOrEqual(60);
    for (const food of COMMON_FOODS) for (const name of [...food.fr, ...food.en]) expect(commonFood(name)).toBe(food);
    for (const food of COMMON_FOODS) for (const code of [food.ciqual, food.usda]) if (code) expect(code).toMatch(/^990[01]\d{8}$/);
  });

  it('has a French generic entry wherever the French table holds the food', () => {
    expect(COMMON_FOODS.filter((f) => !f.ciqual).map((f) => f.fr[0])).toEqual(['skyr', 'whey', 'épeautre', 'millet', 'sarrasin', 'amarante']);
  });

  it('ignores accents and plurals', () => {
    expect(commonFood('Œufs')).toBe(commonFood('oeuf'));
    expect(commonFood('pates')).toBe(commonFood('pâtes'));
    expect(commonFood('licorne')).toBeNull();
    // Whatever the gender: no other food has the same name without it.
    for (const name of ['hautes cuisses de poulet', 'haute cuisse de poulet']) expect(commonFood(name)).toBe(commonFood('haut de cuisse de poulet'));
    expect(commonFood('patate')).not.toBe(commonFood('pâtes'));
    const names = COMMON_FOODS.flatMap((f) => [...f.fr, ...f.en].map((a) => [foodWords(a).map(genderless), f] as const)).filter(([w]) => w.length > 1);
    expect(names.filter(([w, f]) => names.some(([x, g]) => g !== f && x.join() === w.join()))).toEqual([]);
    // Crisps in French, fries in English.
    expect(commonFood('chips', 'fr')).toBeNull();
    expect(commonFood('chips', 'en')).toBe(commonFood('frites'));
  });

  it('prefers the name that starts the same way and says the least else', () => {
    const names = ['Nems au poulet', 'Poulet rôti, viande et peau', 'Poulet rôti', 'Riz'];
    expect(bestMatch('poulet', names, (n) => n)).toBe('Poulet rôti');
    expect(bestMatch('poulet', ['Nems au poulet'], (n) => n)).toBe('Nems au poulet');
    expect(bestMatch('poulet', ['Salade composée au poulet fumé et crudités'], (n) => n, 3)).toBeNull();
    expect(bestMatch('saumon', names, (n) => n)).toBeNull();
  });
});

describe('asHeard', () => {
  it('puts back the foods the speech reader mistakes for another word', () => {
    expect(read(asHeard('Un pot de scare et 30 g de Wii.'))).toEqual(['1 pot skyr', '30 g whey']);
    expect(read(asHeard('Un pot de Scayer, une tuyère à soupe de miel'))).toEqual(['1 pot skyr', '1 tbsp miel']);
    expect(asHeard('200 g de poulet, une escalope et du scarole')).toBe('200 g de poulet, une escalope et du scarole');
  });
});

describe('everyday drinks', () => {
  it('tells tea from "the"', () => {
    expect(commonFood('thé')?.ciqual).toBe('990100018020');
    expect(commonFood('the')).toBeNull();
  });
});

describe('a real meal, as the speech reader writes it', () => {
  const parts = (text: string) => parseMeal(text).map(({ name, count, unit }) => [name, count, unit]);

  it('keeps every amount and parts every food', () => {
    const items = parseMeal('800 grammes. De crevettes, 200 grammes de sardines, 1 kg de saumon, 200 grammes de saumon fumé, thon cabillaud calamar, 300 grammes de pâtes cuites, 200 quenelles.');
    expect(items.map((i) => [i.name, spokenGrams(i, commonFood(i.name))])).toEqual([
      ['crevettes', { grams: 800, estimated: false }],
      ['sardines', { grams: 200, estimated: false }],
      ['saumon', { grams: 1000, estimated: false }],
      ['saumon fumé', { grams: 200, estimated: false }],
      ['thon', { grams: 100, estimated: true }],
      ['cabillaud', { grams: 130, estimated: true }],
      ['calamar', { grams: 100, estimated: true }],
      ['pâtes cuites', { grams: 300, estimated: false }],
      ['quenelles', { grams: 200, estimated: false }],
    ]);
    for (const item of items) expect(commonFood(item.name), item.name).not.toBeNull();
  });

  it('gives an amount between two pauses to the right food', () => {
    // Nothing in it says which: the usual order wins.
    expect(parts('Poulet. 200 grammes. Riz.')).toEqual([['poulet', null, null], ['riz', 200, 'g']]);
    expect(parts('Poulet, 200 g')).toEqual([['poulet', 200, 'g']]);
    expect(parts('Du poulet. 800 grammes. De crevettes.')).toEqual([['poulet', null, null], ['crevettes', 800, 'g']]);
    expect(parts('150 g de riz. 200 grammes. Thon.')).toEqual([['riz', 150, 'g'], ['thon', 200, 'g']]);
    expect(parts('Poulet, 100 g, 200 g de riz')).toEqual([['poulet', 100, 'g'], ['riz', 200, 'g']]);
  });

  it('lets the whole sentence say which food each amount is for', () => {
    expect(parts('Thon. 800 grammes. Crevettes. 200 grammes. Sardines.')).toEqual([['thon', null, null], ['crevettes', 800, 'g'], ['sardines', 200, 'g']]);
    expect(parts('800 grammes. Crevettes. 200 grammes. Sardines.')).toEqual([['crevettes', 800, 'g'], ['sardines', 200, 'g']]);
    expect(parts('Poulet. 200 grammes. Riz. 150 grammes.')).toEqual([['poulet', 200, 'g'], ['riz', 150, 'g']]);
    expect(parts('Poulet, 200 g, riz, 150 g, une banane')).toEqual([['poulet', 200, 'g'], ['riz', 150, 'g'], ['banane', 1, null]]);
    expect(parts('rice. 200 grams. of chicken')).toEqual([['rice', null, null], ['chicken', 200, 'g']]);
    expect(parts('poulet 200 g riz 150 g')).toEqual([['poulet', 200, 'g'], ['riz', 150, 'g']]);
    expect(parts('200 g poulet 150 g riz')).toEqual([['poulet', 200, 'g'], ['riz', 150, 'g']]);
    expect(parts('oeufs 2 bananes 3')).toEqual([['oeufs', 2, null], ['bananes', 3, null]]);
    expect(parts('poulet et 200 g de riz')).toEqual([['poulet', null, null], ['riz', 200, 'g']]);
    expect(parts('poulet 200 g et riz')).toEqual([['poulet', 200, 'g'], ['riz', null, null]]);
    expect(parts('yaourt 125 g avec miel')).toEqual([['yaourt', 125, 'g'], ['miel', null, null]]);
  });

  it('gives the weight after a food said in a row to the last one', () => {
    for (const text of ['poulet riz 300 g', 'poulet riz, 300 g']) expect(parts(text), text).toEqual([['poulet', null, null], ['riz', 300, 'g']]);
    expect(parts('200 g de poulet riz 300 g')).toEqual([['poulet', 200, 'g'], ['riz', 300, 'g']]);
  });

  it('takes the weight of a piece after a pause', () => {
    expect(parts('Un steak, 150 grammes')).toEqual([['steak', 150, 'g']]);
    expect(parts('un steak, 150 g, du riz')).toEqual([['steak', 150, 'g'], ['riz', null, null]]);
    expect(parts('un steak, 150 g de riz')).toEqual([['steak', 1, null], ['riz', 150, 'g']]);
  });

  it('never cuts one dish into its words', () => {
    expect(parts('200 g de pommes frites')).toEqual([['pommes frites', 200, 'g']]);
    for (const dish of ['sweet potato fries', 'potato chips', 'chicken burger', 'turkey ham', 'cheese crepe', 'cream cheese', 'jambon beurre', 'tuna steak', 'chicken pasta', 'patates douces frites', 'courgette frite'])
      expect(parts(dish), dish).toEqual([[dish, null, null]]);
    expect(parts('poulet frites')).toEqual([['poulet', null, null], ['frites', null, null]]);
    expect(parts('poulet chips')).toHaveLength(2);
    expect(parts('tuna cod squid')).toHaveLength(3);
    for (const dish of ['pizza jambon', 'yaourt fraise', 'salade tomate mozzarella', 'thon à la tomate', 'riz au lait', 'pain chocolat', 'pommes noisettes', 'chicken salad', 'almond milk', 'strawberry yogurt', 'sandwich jambon beurre', 'petits pois', 'patate douce'])
      expect(parts(dish), dish).toEqual([[dish, null, null]]);
    expect(parts('200 g de poulet riz')).toEqual([['poulet', 200, 'g'], ['riz', null, null]]);
  });

  it('tells pasta from dough', () => {
    expect(foodWords('pâtes')).not.toEqual(foodWords('pâte'));
    expect(commonFood('pates')).toBe(commonFood('pasta'));
    expect(commonFood('pâte à tartiner')).not.toBe(commonFood('pâtes'));
    expect(commonFood('pâte')).toBeNull();
    expect(foodWords('Pâtes complètes')[0]).toBe('pates');
    expect(foodWords('pâtés de campagne')[0]).toBe('pate');
    for (const name of ['pâtes à tartiner', 'pâtes de fruits', 'pâtes à pizza']) expect(foodWords(name)[0], name).toBe('pate');
    // Said with or without "à la", it is the same dish.
    expect(foodWords('Pâtes à la carbonara')).toEqual(foodWords('pâtes carbonara'));
    expect(parts('pates a la carbonara')).toEqual([['pates a la carbonara', null, null]]);
    expect(foodWords('pates a la carbonara')).toEqual(foodWords('pâtes carbonara'));
  });
});

describe('an amount with no food of its own', () => {
  const said = (text: string) => parseMeal(text).map((i) => `${i.name}: ${i.count ?? '-'}${i.unit ? ` ${i.unit}` : ''}`);
  it.each([
    ['Un steak, 200 g de frites et un coca zero', ['steak: 1', 'frites: 200 g', 'coca zero: 1']],
    ['a steak, 200 g of fries and a coke zero', ['steak: 1', 'fries: 200 g', 'coke zero: 1']],
    ['Une banane, 200 g de riz, 150 g de poulet, 100 g', ['banane: 1', 'riz: 200 g', 'poulet: 150 g']],
    ['Une pomme. 800 grammes. Des crevettes. 200 grammes. Des sardines.', ['pomme: 1', 'crevettes: 800 g', 'sardines: 200 g']],
    ['Un steak, 150 g, du riz', ['steak: 150 g', 'riz: -']],
    ['200 quenelles, 150 grammes, du riz', ['quenelles: 200', 'riz: 150 g']],
    ['Poulet, 200 grammes puis riz', ['poulet: 200 g', 'riz: -']],
    ['poulet 200 g du riz', ['poulet: 200 g', 'riz: -']],
    ['skyr 200 g quelques amandes', ['skyr: 200 g', 'amandes: -']],
    ['200 g du riz', ['riz: 200 g']],
    ['30 crevettes de 10 g', ['crevettes: 300 g']],
    ['Du poulet, 200 g. Du riz, 150 g. Des haricots verts.', ['poulet: 200 g', 'riz: 150 g', 'haricots verts: -']],
    ['Un steak, 150 g. Du riz. Une pomme.', ['steak: 150 g', 'riz: -', 'pomme: 1']],
    ['Thon. 800 grammes. Crevettes. 200 grammes. Sardines.', ['thon: -', 'crevettes: 800 g', 'sardines: 200 g']],
    ['eggs ham', ['eggs: -', 'ham: -']],
    ['rice chicken ham', ['rice: -', 'chicken ham: -']],
    ['100 g turkey ham', ['turkey ham: 100 g']],
  ])('never moves the others: %s', (text, foods) => expect(said(text)).toEqual(foods));

  it('keeps the rice of a sentence that says the time', () => {
    expect(said('Un steak et 200 g de riz à 13 h 30').slice(0, 2)).toEqual(['steak: 1', 'riz: 200 g']);
  });

  it('reads a very long text at once', () => {
    const start = performance.now();
    parseMeal('thon riz '.repeat(600));
    expect(performance.now() - start).toBeLessThan(1000);
  });
});

it('hears wine in "rosé" alone, a colour after a food, and one drink in a coffee with milk', () => {
  const names = (said: string) => parseMeal(said).map((i) => i.name);
  expect(names('200 g de crevettes roses')).toEqual(['crevettes roses']);
  expect(names('saumon rose et riz')).toEqual(['saumon rose', 'riz']);
  expect(names('un verre de rosé')).toEqual(['rosé']);
  expect(names('un café au lait et un expresso')).toEqual(['café au lait', 'expresso']);
  expect(commonFood('rosé')?.ciqual).toBe('990100005216');
});

describe('soups and noodles', () => {
  const names = (text: string) => parseMeal(text).map((i) => i.name);

  it('are one dish with what is in them', () => {
    for (const dish of ['ramen poulet', 'pho boeuf', 'beef pho', 'chicken ramen', 'soupe chinoise poulet', 'nouilles sautées poulet', 'nouilles chinoises crevettes', 'chicken noodle soup', 'chicken broth', 'bouillon poulet', 'boeuf nouilles sautées', 'crevettes nouilles chinoises', 'macaroni cheese']) {
      expect(names(dish), dish).toEqual([dish]);
    }
  });

  it('are still told from the food said next', () => {
    expect(names('un bol de ramen et une banane')).toEqual(['ramen', 'banane']);
    expect(names('jambon coquillettes')).toEqual(['jambon', 'coquillettes']);
    expect(names('un verre de porto, du melon')).toEqual(['porto', 'melon']);
  });
});
