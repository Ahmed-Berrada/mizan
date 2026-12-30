/**
 * Everyday foods as said out loud: names in French and English, the weight of one piece or
 * portion (an estimate, shown as such), and the generic entry of the food database (CIQUAL for
 * French, USDA for English). The nutrients are always read from the database.
 */

export type SpokenUnit = 'g' | 'ml' | 'tbsp' | 'tsp' | 'slice' | 'pot' | 'glass' | 'bowl' | 'handful' | 'portion' | 'cup' | 'square' | 'can' | 'piece';

export interface CommonFood {
  fr: string[];
  en: string[];
  ciqual?: string;
  usda?: string;
  /** Grams of one, for "two eggs". */
  piece?: number;
  /** Grams served when no amount is said. */
  portion?: number;
  units?: Partial<Record<SpokenUnit, number>>;
  /** Bought in a pack: a product of my usual brand stands for it better than the reference tables. */
  packaged?: boolean;
}

/** Names are separated by "/"; codes are the last digits after 990100 (CIQUAL) or 990000 (USDA). */
const food = (fr: string, en: string, ciqual: number | 0, usda: number | 0, rest: Omit<CommonFood, 'fr' | 'en' | 'ciqual' | 'usda'> = {}): CommonFood => ({
  fr: fr.split('/'),
  en: en.split('/'),
  ...(ciqual ? { ciqual: `990100${String(ciqual).padStart(6, '0')}` } : {}),
  ...(usda ? { usda: `990000${usda}` } : {}),
  ...rest,
});

export const COMMON_FOODS: CommonFood[] = [
  food('oeuf', 'egg', 22000, 171287, { piece: 60 }),
  food('oeuf dur', 'boiled egg/hard boiled egg', 22010, 173424, { piece: 60 }),
  food('banane', 'banana', 13005, 173944, { piece: 120 }),
  food('pomme', 'apple', 13039, 171688, { piece: 150 }),
  food('orange', 'orange', 13034, 169097, { piece: 150 }),
  food('poire', 'pear', 13037, 169118, { piece: 160 }),
  food('kiwi', 'kiwi/kiwi fruit', 13021, 168153, { piece: 75 }),
  food('fraise', 'strawberry/strawberries', 13014, 167762, { piece: 12, portion: 150, units: { handful: 80, bowl: 200 } }),
  food('clémentine/mandarine', 'clementine/tangerine/mandarin', 13024, 168195, { piece: 70 }),
  food('pêche', 'peach', 13043, 169928, { piece: 140 }),
  food('mangue', 'mango/mangoes', 13025, 169910, { piece: 200, portion: 150 }),
  food('ananas', 'pineapple', 13002, 169124, { portion: 150, units: { slice: 80 } }),
  food('raisin', 'grape', 13395, 174683, { piece: 5, portion: 120, units: { handful: 80 } }),
  food('avocat', 'avocado', 13004, 171705, { piece: 150 }),
  food('tomate', 'tomato/tomatoes', 20276, 170457, { piece: 120 }),
  food('carotte', 'carrot', 20009, 170393, { piece: 80 }),
  food('concombre', 'cucumber', 20019, 168409, { piece: 300, portion: 100 }),
  food('brocoli', 'broccoli', 20351, 169967, { portion: 150 }),
  food('haricots verts', 'green beans', 20030, 169141, { portion: 150 }),
  food('salade/laitue', 'salad/lettuce', 20031, 169249, { portion: 50, units: { bowl: 60, handful: 30 } }),
  food('courgette', 'zucchini/courgette', 20021, 169292, { piece: 200, portion: 150 }),
  food('poulet/blanc de poulet/filet de poulet/escalope de poulet', 'chicken/chicken breast', 36018, 171477, { piece: 130, portion: 130, units: { slice: 40 } }),
  // The cooked thigh meat: the table has the upper thigh raw only, and this is weighed on the plate.
  food('haut de cuisse de poulet/haut de cuisse', 'chicken thigh', 36006, 0, { piece: 90 }),
  food('cuisse de poulet/cuisse de poulet rôtie', 'chicken leg', 36006, 0, { piece: 130 }),
  food('dinde/escalope de dinde/blanc de dinde', 'turkey/turkey breast', 36306, 171496, { piece: 120, units: { slice: 40 } }),
  food('steak haché/steak/boeuf haché', 'ground beef/beef patty/steak/minced beef', 6251, 171791, { piece: 100 }),
  food('jambon/jambon blanc', 'ham', 28900, 173864, { piece: 45, portion: 90, units: { slice: 45 } }),
  food('saumon', 'salmon', 25996, 175168, { portion: 120, units: { slice: 40 } }),
  food('saumon fumé', 'smoked salmon', 26037, 0, { portion: 80, units: { slice: 40 } }),
  food('thon', 'tuna', 26039, 171986, { portion: 100, units: { can: 110 } }),
  food('cabillaud', 'cod', 25997, 171956, { portion: 130 }),
  food('riz/riz blanc/riz cuit', 'rice/white rice', 9104, 168878, { portion: 150, units: { bowl: 200, tbsp: 25 } }),
  food('poisson', 'fish', 26140, 0, { portion: 150 }),
  food('pâtes/pâtes cuites/pâte cuite/spaghetti/nouilles/vermicelles/macaroni/coquillettes/tagliatelles/penne/fusilli/farfalles/linguine/torsades', 'pasta/spaghetti/noodles/macaroni/penne/fusilli/tagliatelle/linguine', 9811, 169737, { portion: 200, units: { bowl: 220 } }),
  food('semoule/couscous/semoule de blé dur/graine de couscous', 'couscous', 9683, 169700, { portion: 150, units: { bowl: 200 } }),
  food('quinoa', 'quinoa', 9341, 168917, { portion: 150, units: { bowl: 200 } }),
  food('pomme de terre/patate', 'potato/potatoes', 4048, 170438, { piece: 150 }),
  food('patate douce', 'sweet potato/sweet potatoes', 4102, 168484, { piece: 200 }),
  food('lentilles', 'lentils', 20360, 172421, { portion: 150, units: { bowl: 200 } }),
  food('pois chiches', 'chickpeas', 20507, 173757, { portion: 150 }),
  food('pain/baguette', 'bread/baguette', 7001, 172675, { piece: 50, portion: 60, units: { slice: 35, portion: 60 } }),
  food('pain complet', 'whole wheat bread/brown bread/wholemeal bread', 7110, 172688, { piece: 40, units: { slice: 40 } }),
  food('pain de mie', 'sandwich bread/white bread/toast', 7200, 174924, { packaged: true, piece: 30, units: { slice: 30 } }),
  food('flocons d’avoine/avoine', 'oats/oatmeal/rolled oats/porridge oats', 32140, 173904, { portion: 50, units: { bowl: 60, tbsp: 10, handful: 30 } }),
  food('muesli/granola', 'muesli/granola', 32004, 171646, { packaged: true, portion: 50, units: { bowl: 60, tbsp: 10, handful: 30 } }),
  food('céréales', 'cereal/cereals', 32003, 0, { portion: 40, units: { bowl: 40, handful: 25 } }),
  food('lait', 'milk/semi skimmed milk', 19041, 171267, { portion: 200, units: { bowl: 250, glass: 200, cup: 240 } }),
  food('lait entier', 'whole milk', 19023, 171265, { portion: 200 }),
  food('yaourt/yaourt nature/yogourt', 'yogurt/yoghurt/plain yogurt', 19593, 171284, { packaged: true, piece: 125, units: { pot: 125, bowl: 250, tbsp: 20 } }),
  food('yaourt grec/yaourt à la grecque', 'greek yogurt/greek yoghurt', 19860, 171304, { packaged: true, piece: 150, units: { pot: 150, tbsp: 20 } }),
  food('fromage blanc', 'cottage cheese/quark', 19644, 172182, { packaged: true, portion: 150, units: { pot: 100, bowl: 250, tbsp: 30 } }),
  food('skyr', 'skyr', 0, 0, { packaged: true, portion: 150, units: { pot: 150 } }),
  food('emmental/gruyère/fromage', 'cheese/swiss cheese', 12115, 171251, { portion: 30, units: { slice: 25, handful: 30 } }),
  food('mozzarella', 'mozzarella', 19590, 170845, { piece: 125, portion: 60 }),
  food('camembert', 'camembert', 12001, 172178, { portion: 30 }),
  food('parmesan', 'parmesan', 12120, 170848, { portion: 15, units: { tbsp: 10 } }),
  food('beurre', 'butter', 16400, 173410, { portion: 10, units: { tbsp: 15, tsp: 5 } }),
  food('huile d’olive/huile', 'olive oil/oil', 17270, 171413, { portion: 10, units: { tbsp: 13, tsp: 5 } }),
  food('miel', 'honey', 31008, 169640, { portion: 20, units: { tbsp: 20, tsp: 7 } }),
  food('confiture', 'jam', 30993, 169641, { packaged: true, portion: 20, units: { tbsp: 20, tsp: 7 } }),
  food('sucre', 'sugar', 31016, 169655, { piece: 5, portion: 5, units: { tbsp: 12, tsp: 4 } }),
  food('chocolat noir/chocolat', 'dark chocolate/chocolate', 31005, 170273, { packaged: true, piece: 10, portion: 20, units: { square: 10 } }),
  food('amandes', 'almonds', 15000, 170567, { piece: 1, portion: 30, units: { handful: 30 } }),
  food('noix', 'walnuts', 15005, 170187, { piece: 5, portion: 30, units: { handful: 30 } }),
  food('cacahuètes', 'peanuts', 15001, 173806, { piece: 1, portion: 30, units: { handful: 30 } }),
  food('beurre de cacahuète', 'peanut butter', 15202, 172470, { packaged: true, portion: 20, units: { tbsp: 16, tsp: 6 } }),
  food('pâte à tartiner', 'hazelnut spread', 31032, 168000, { packaged: true, portion: 20, units: { tbsp: 20, tsp: 7 } }),
  food('jus d’orange', 'orange juice', 2070, 169098, { packaged: true, portion: 200, units: { glass: 200 } }),
  food('cappuccino/café au lait/café crème/café latte/latte macchiato/macchiato/café glacé/café frappé', 'cappuccino/latte/coffee with milk/iced coffee', 18151, 0, { piece: 150, portion: 150, units: { cup: 200 } }),
  food('café/expresso/espresso/ristretto/café noir/café allongé', 'coffee/espresso/black coffee', 18004, 171890, { piece: 100, portion: 100, units: { cup: 150 } }),
  food('whey/protéine/proteine en poudre', 'whey/protein powder/whey protein', 0, 173180, { portion: 30, units: { piece: 30, tbsp: 10 } }),
  food('croissant', 'croissant', 7620, 174987, { piece: 60 }),
  food('biscotte', 'rusk', 7300, 0, { packaged: true, piece: 10 }),
  food('frites/pommes frites', 'fries/french fries/chips', 4030, 0, { portion: 150 }),
  food('compote/compote de pomme', 'applesauce/apple sauce', 13038, 171695, { packaged: true, piece: 100, units: { pot: 100 } }),
  food('crevettes', 'shrimps/prawns', 10007, 0, { piece: 10, portion: 100, units: { handful: 60 } }),
  food('omelette', 'omelette/omelet', 22500, 0, { piece: 130 }),
  food('œufs brouillés', 'scrambled eggs', 22502, 0, { portion: 120 }),
  food('riz complet', 'brown rice', 9103, 0, { portion: 150, units: { bowl: 200, tbsp: 25 } }),
  food('houmous', 'hummus', 25621, 0, { packaged: true, portion: 50, units: { tbsp: 20, tsp: 8 } }),
  food('petits pois/pois', 'peas/green peas', 20037, 0, { portion: 150, units: { tbsp: 20 } }),
  food('épinards', 'spinach', 20336, 0, { portion: 150 }),
  food('framboises', 'raspberries', 13015, 0, { piece: 4, portion: 125, units: { handful: 50 } }),
  food('myrtilles', 'blueberries', 13028, 0, { piece: 2, portion: 125, units: { handful: 50 } }),
  food('dattes', 'dates', 13011, 0, { piece: 8, portion: 30 }),
  food('noix de cajou', 'cashews/cashew nuts', 15054, 170162, { piece: 2, portion: 30, units: { handful: 30 } }),
  food('pistaches', 'pistachios', 15044, 170184, { piece: 1, portion: 30, units: { handful: 30 } }),
  food('noisettes', 'hazelnuts', 15004, 0, { piece: 1, portion: 30, units: { handful: 30 } }),
  // Drinks
  food('eau/eau du robinet', 'water', 18066, 0, { portion: 250, units: { glass: 250, cup: 250 } }),
  food('thé/tisane/infusion', 'tea/herbal tea', 18020, 0, { piece: 250, units: { cup: 250, glass: 250 } }),
  food('coca/cola/coca-cola', 'coke/cola', 18018, 0, { piece: 330, units: { glass: 250, can: 330 } }),
  food('coca zéro/coca-cola zéro/cola zéro/coca light', 'coke zero/diet coke', 18060, 0, { piece: 330, units: { glass: 250, can: 330 } }),
  food('limonade', 'lemonade', 18010, 0, { packaged: true, portion: 250, units: { glass: 250, can: 330 } }),
  food('jus de pomme', 'apple juice', 2074, 0, { packaged: true, portion: 200, units: { glass: 200 } }),
  food('bière', 'beer', 5000, 0, { piece: 250, units: { glass: 250, can: 330 } }),
  food('vin rouge/vin', 'red wine/wine', 5214, 0, { portion: 125, units: { glass: 125 } }),
  food('vin blanc', 'white wine', 5215, 0, { portion: 125, units: { glass: 125 } }),
  food('vin rosé/rosé', 'rosé wine', 5216, 0, { portion: 125, units: { glass: 125 } }),
  food('porto/vin doux/vin cuit', 'port/port wine/sweet wine', 1006, 173176, { portion: 75, units: { glass: 75 } }),
  food('martini/vermouth', 'martini/vermouth', 1007, 0, { portion: 75, units: { glass: 75 } }),
  // Broths and noodles as eaten: the tables and the shops mostly have the cube and the dry packet.
  food('bouillon/bouillon de volaille/bouillon de poule/bouillon de poulet', 'broth/chicken broth/chicken stock', 25947, 174536, { portion: 250, units: { bowl: 250, cup: 250, glass: 250 } }),
  food('bouillon de légumes', 'vegetable broth/vegetable stock', 25948, 171180, { portion: 250, units: { bowl: 250, cup: 250, glass: 250 } }),
  food('bouillon de boeuf', 'beef broth/beef stock', 25930, 171538, { portion: 250, units: { bowl: 250, cup: 250, glass: 250 } }),
  food('soupe de nouilles/soupe aux nouilles/soupe chinoise/soupe asiatique/bouillon de nouilles', 'noodle soup/chicken noodle soup', 25955, 171148, { portion: 300, units: { bowl: 300 } }),
  food('ramen/soupe ramen/pho/soupe pho', 'ramen/pho', 25976, 171148, { portion: 450, units: { bowl: 450 } }),
  food('nouilles chinoises/nouilles asiatiques/nouilles sautées/nouilles sautées aux légumes', 'chinese noodles/stir fried noodles/lo mein', 9085, 167677, { portion: 250, units: { bowl: 250 } }),
  food('nouilles de riz/vermicelles de riz', 'rice noodles', 9901, 168914, { portion: 200, units: { bowl: 200 } }),
  food('nouilles de soja/vermicelles de soja/vermicelles chinois', 'glass noodles', 9903, 0, { portion: 200, units: { bowl: 200 } }),
  food('udon/nouilles udon/soba/nouilles soba/nouilles aux oeufs', 'udon/udon noodles/egg noodles', 9822, 169732, { portion: 200, units: { bowl: 200 } }),
  food('tortellini/tortelloni', 'tortellini/tortelloni', 25216, 0, { portion: 200, units: { bowl: 200 } }),
  food('blé/blé dur/blé tendre', 'wheat/wheat berries', 9081, 0, { portion: 150, units: { bowl: 200 } }),
  food('orge/orge perlé', 'barley/pearl barley', 9322, 170285, { portion: 150, units: { bowl: 200 } }),
  food('riz noir/riz rouge', 'black rice/red rice', 9110, 0, { portion: 150, units: { bowl: 200, tbsp: 25 } }),
  // Only cooked in the American table.
  food('épeautre/petit épeautre', 'spelt/farro', 0, 169746, { portion: 150, units: { bowl: 200 } }),
  food('millet/mil', 'millet', 0, 168871, { portion: 150, units: { bowl: 200 } }),
  food('sarrasin', 'buckwheat', 0, 170686, { portion: 150, units: { bowl: 200 } }),
  food('amarante', 'amaranth', 0, 170683, { portion: 150, units: { bowl: 200 } }),
  food('bouillon de poisson/fumet de poisson', 'fish broth/fish stock', 11303, 171606, { portion: 250, units: { bowl: 250, cup: 250 } }),
  // Plates
  food('crème/crème fraîche', 'cream', 19410, 0, { portion: 30, units: { tbsp: 15, tsp: 5 } }),
  food('purée/purée de pommes de terre/purée mousseline', 'mashed potato/mashed potatoes', 4047, 0, { portion: 200, units: { tbsp: 40 } }),
  food('champignons/champignons de Paris', 'mushrooms', 20125, 0, { portion: 100 }),
  food('haricots rouges', 'kidney beans/red beans', 20503, 175242, { portion: 150 }),
  food('haricots blancs', 'white beans', 20502, 0, { portion: 150 }),
  food('bœuf/steak de bœuf', 'beef', 6200, 0, { portion: 130 }),
  food('pâtes crues/pâtes sèches', 'dry pasta/uncooked pasta', 9810, 0, { portion: 80 }),
  food('pâtes complètes/pâtes complètes cuites', 'whole wheat pasta', 9871, 0, { portion: 200, units: { bowl: 220 } }),
  food('quenelle/quenelle nature', 'quenelle', 8937, 0, { piece: 40, portion: 120 }),
  food('calamar/calmar/encornet', 'squid/calamari', 10037, 0, { portion: 100 }),
  food('poulpe', 'octopus', 10079, 0, { portion: 100 }),
  food('moules', 'mussels', 10013, 0, { piece: 5, portion: 150, units: { bowl: 150 } }),
  food('maquereau', 'mackerel', 26019, 0, { portion: 120 }),
  food('sardines/sardines à l’huile', 'sardines', 26040, 0, { piece: 25, portion: 90, units: { can: 90 } }),
  food('hamburger/burger', 'hamburger/burger', 25413, 0, { piece: 220 }),
  food('cheeseburger', 'cheeseburger', 25414, 0, { piece: 130 }),
  food('kebab', 'kebab', 25428, 0, { piece: 350 }),
  food('ratatouille', 'ratatouille', 25018, 0, { portion: 200 }),
  food('comté', 'comté', 12110, 0, { portion: 30, units: { slice: 25 } }),
  food('crêpe', 'crepe', 23799, 0, { piece: 50 }),
  food('pancake', 'pancake', 23827, 0, { piece: 40 }),
  food('pizza', 'pizza', 25516, 0, { piece: 350, units: { slice: 110 } }),
];

const BY_CODE = new Map(COMMON_FOODS.flatMap((f) => [f.ciqual, f.usda].flatMap((code) => (code ? [[code, f] as const] : []))));
/** The everyday food a reference entry stands for, for the weight of one piece. */
export const commonByCode = (code: string | null): CommonFood | null => (code ? (BY_CODE.get(code) ?? null) : null);
