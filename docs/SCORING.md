# Health score

Implemented in `packages/core/src/score.ts` (tests: `score.test.ts`, gold set: `gold.test.ts`). Every product page shows each part, each deduction with its reason and source, and how much the score can be trusted.

## The score (0–100, the same for everyone)

| Part | Max | How |
|---|---|---|
| Nutrition | 60 | Nutri-Score grade: A 60 · B 45 · C 30 · D 15 · E 0. The grade already depends on the product type (general food, drinks, fats, cheese), so the scale stays fair across categories. |
| Additives | 25 | Starts at 25. Each additive with a **high** EFSA overexposure risk −15, **moderate** −6, not assessed −1 (at most −5), assessed without risk 0. If any high-risk additive is present, the part is capped at 10 so it can't be averaged away. Each line links to the EFSA opinion. |
| Processing | 15 | NOVA group: 1 → 15 · 2 → 12 · 3 → 8 · 4 (ultra-processed) → 0. |

| Score | Label |
|---|---|
| 75–100 | excellent |
| 50–74 | good |
| 25–49 | poor |
| 0–24 | bad |

**Missing data.** Without a Nutri-Score there is **no score**: the page says there isn't enough data instead of guessing. If a part is missing, the score is rescaled over the parts that exist, marked partial, and confidence drops to medium at best. An empty additive list only means "no additives" when the ingredients were read, that is when a NOVA group exists (Open Food Facts derives both from the ingredients). Otherwise the additives part is unknown, not 25/25.

**Ranking.** Alternatives are ordered by the *guaranteed* score, which counts every missing part as 0, so a poorly documented product never passes a better documented one thanks to its gaps. Similarity only decides between products within 5 points of each other.

**Corrected products.** The Nutri-Score comes ready-made from the source. If I correct a nutrient it uses (energy, sugars, fat, saturated fat, salt, protein, fibre, fruit and vegetables), the score is marked stale, with the reason, and confidence drops to low. It isn't recomputed: the 2023 algorithm depends on the food type, sweeteners and fruit share, which aren't reliable enough in the data.

**Highlights** (no points): high sugars, saturated fat, fat or salt per the UK FSA traffic-light thresholds (22.5 / 5 / 17.5 / 1.5 g per 100 g), and high fibre or protein. They explain *why* a grade is what it is.

## Confidence
| Confidence | When |
|---|---|
| high | consistent data, all parts present |
| medium | a minor data issue (for example kJ entered as kcal, then corrected), an Open Food Facts warning, or a missing part |
| low | a major data issue (energy doesn't match the macros, nutrients above 100 g, sugars above carbs…), a stale score, or no nutrition data |

The rules are in `packages/core/src/quality.ts` and described in [DATA-QUALITY.md](DATA-QUALITY.md). Low-confidence products are never suggested as alternatives.

## Known limits
- Nutri-Score is computed per 100 g, not per portion: oils, butter and cheese look worse than their usual servings, and sodas with sweeteners look better than they might be. The 2023 algorithm reduced some of this (oils, nuts, cheese, sweetened drinks), but not all.
- EFSA's "overexposure risk" means some consumers may exceed the acceptable daily intake. It isn't a verdict that the additive is harmful at the amount in this product.
- NOVA describes processing, not nutrition. It's kept at 15 points because the evidence links ultra-processed diets to worse outcomes, but it isn't decisive on its own.
- Organic status isn't scored. The evidence for health benefits is weak, and labels are inconsistent in the data.

## Cosmetics
Implemented in `packages/core/src/cosmetics-score.ts` (tests: `cosmetics-score.test.ts`). Decision: [ADR 0007](adr/0007-score-for-cosmetics.md). It uses the official statuses of the ingredients and nothing else, with the same four labels as food.

1. **The worst ingredient sets the highest score possible.**

| Worst ingredient | Highest score | Each further one |
|---|---|---|
| Banned in the EU | 10 | −10 |
| Recognised endocrine disruptor (list I) | 40 | −10 |
| Under evaluation (lists II and III) | 65 | −5 |
| None of these | 100 | |

2. **Every other ingredient of these kinds takes off 5 or 10 points.**
3. **A legal limit costs 1 point, 10 at most.** Preservatives, UV filters, colours and perfume allergens of annexes III to VI are normal, legal uses. The length of the list costs nothing.

**No score** when the list is missing, cut short or too damaged for a verdict, holds only water and perfume, or has more than 20% of names not recognised. Below that, unrecognised names are counted on screen and left out of the score. No score either:
- under 5 names, except for an oil, a butter, a soap, talc or alum, which can be that simple;
- when an unread name is a letter or a few away from a banned, disrupting or evaluated one ("Butyphenyl Methylpropional"), or contains it: a high score would hide it. The score stays when that ingredient is already counted, or when another one is banned.

A name is never flagged from half of it: "Tris(di-t-butyl)phosphite" isn't TNPP, and "Styrene. Acrylates Copolymer" isn't styrene.

**Why a ban isn't ranked by its hazard.** The official file has a column for causes of cancer, genetic damage or harm to fertility, but it is empty for most recent bans, Lilial (reference 1666) and zinc pyrithione (1670) included. A score of 0 for "recognised hazard" would have fallen on five products and spared the best known ones.

**What it isn't.** Labels give no doses: the score is not a risk, nor a percentage of endocrine disruption. 100 means that nothing was found on the lists, not that the product is safe.

**Better options.** Same kind of product, brand known, every name recognised, at least 5 names, at least 10 points more. Sold in France first, then by score (within 5 points it is a tie), then the most scanned. Products for children are only compared with each other. A fluoride toothpaste is only compared with fluoride ones (sodium, stannous or amine fluoride, monofluorophosphate), although sodium fluoride is under evaluation: fluoride protects teeth. A sunscreen is only compared with products that have a UV filter and, when the factor is in the name, at least the same one. So is a day cream, a foundation or a lip balm with organic UV filters. An antiperspirant (aluminium salts) is only compared with antiperspirants, a plain deodorant with plain ones. The same formula under two names is shown once.

**Measured on 27,643 lists (2026-12-29).** No score 25% (list cut short or unreadable 5,767, too many unread names 702, under 5 names 313, a name close to a flagged one 258). Of the others: excellent 67%, good 27%, poor 1%, bad 5%, mostly from Lilial (butylphenyl methylpropional, banned since 2022) in old lists. Nothing falls between 66 and 89. Of 1,814 products listed in France with a known kind and a score of 90 or less, 1,773 have at least one better option.

Information, not medical advice.
