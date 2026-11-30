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

**Missing data.** Without a Nutri-Score there is **no score**: the page says there isn't enough data instead of guessing. If NOVA is missing, the score is rescaled over the parts that exist, marked partial, and confidence drops to medium.

**Highlights** (no points): high sugars, saturated fat, fat or salt per the UK FSA traffic-light thresholds (22.5 / 5 / 17.5 / 1.5 g per 100 g), and high fibre or protein. They explain *why* a grade is what it is.

## Confidence
| Confidence | When |
|---|---|
| high | consistent data, all parts present |
| medium | a minor data issue (for example kJ entered as kcal, then corrected), an Open Food Facts warning, or a missing part |
| low | a major data issue (energy doesn't match the macros, nutrients above 100 g, sugars above carbs…), or no nutrition data |

The rules are in `packages/core/src/quality.ts` and described in [DATA-QUALITY.md](DATA-QUALITY.md). Low-confidence products are never suggested as alternatives.

## Known limits
- Nutri-Score is computed per 100 g, not per portion: oils, butter and cheese look worse than their usual servings, and sodas with sweeteners look better than they might be. The 2023 algorithm reduced some of this (oils, nuts, cheese, sweetened drinks), but not all.
- EFSA's "overexposure risk" means some consumers may exceed the acceptable daily intake. It isn't a verdict that the additive is harmful at the amount in this product.
- NOVA describes processing, not nutrition. It's kept at 15 points because the evidence links ultra-processed diets to worse outcomes, but it isn't decisive on its own.
- Organic status isn't scored. The evidence for health benefits is weak, and labels are inconsistent in the data.

Information, not medical advice.
