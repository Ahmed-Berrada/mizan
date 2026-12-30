# Data quality and bias

Mizan only gives advice if the data behind it deserves trust. There are three kinds of problem, each handled differently.

## 1. Bad product data (Open Food Facts is crowdsourced)
Measured on the 2026-11-29 pack (3.43M products with calories):

| Check | Products | Share |
|---|---|---|
| Energy ≠ 4·protein + 4·carbs + 9·fat + 2·fibre (±20 %, >40 kcal off) | 138,758 | 4.05 % |
| Macros + salt add up to more than 100 g per 100 g | 75,459 | 2.20 % |
| Above 900 kcal per 100 g (above pure fat) | 18,953 | 0.55 % |
| Calories at zero macros | 13,587 | 0.40 % |
| Calories look like kJ (≈ 4.184 × expected) | 10,188 | 0.30 % |
| Sugars > carbohydrates | 2,940 | 0.09 % |
| Saturated fat > fat | 1,786 | 0.05 % |

Plan:
- Rule checks in `packages/core/quality/` give each product a **confidence** (high, medium, low) plus the list of issues. The energy check allows for alcohol (7 kcal/g, read as grams or % by volume because the sources mix both) and polyols before flagging.
- Open Food Facts' own `data_quality_errors_tags` are added to the pack and combined with these rules.
- Low-confidence products are labelled as such, are never used as recommended alternatives, and their score shows as uncertain.
- Data is only fixed automatically when the fix is unambiguous (for example kJ entered as kcal), and the original value is always kept and the fix shown. Energy is never read as kJ when missing alcohol could explain it: a 5 % beer has 67 kcal for 16 kcal of macros, exactly the kJ ratio. Alcoholic drinks without an alcohol content are flagged "alcohol unknown" instead.
- **Empty labels** (implemented, `packages/core/src/fill.ts`): about 68,000 products say 0 kcal and 1.1 million say nothing, because nobody typed the label in. Zero is only believed for what really has none (water, tea, salt, sweeteners, "zero" drinks). Otherwise the energy is worked out from the product's own macros, else every value is the median of at least 3 reliable products of nearly the same name (or category) whose energies are close to each other, else the energy is unknown and the product can't be logged. Estimates are marked ≈, have low confidence and come after real values in a search. My own corrections always win. Foods already kept at 0 by mistake, in the journal, the favourites or the recipes, are listed on the Today tab with their real values (`packages/core/src/repair.ts`); nothing changes before a tap, and each one can be left as it is.
- **Which food a search takes** (implemented, `apps/server/src/foods.ts`): fresh and plain foods come from the reference tables (CIQUAL, USDA); what is sold in packs comes from my usual brand, Carrefour. A product of that brand is only taken when all its macros are known, its energy is at least 5 kcal (except for water, tea or diet drinks), matches its macros, and is within 40 kcal or 40 % of similar products. Wrong labels of any brand come last and say "label to check". A brand that was typed is respected, and a food I already logged wins over all of this. One slip per word, the plural and the feminine are forgiven.
- **My corrections** (implemented): values typed from the label on the product page are stored as `correction` events and applied by the server over the pack; corrected nutrients are trusted over duplicate consensus.
- **Abnormal for the category** (implemented): the pipeline stores the median and MAD of each nutrient per comparison category (26k category/nutrient pairs). A value more than 4 robust standard deviations from the median, and far in absolute terms, is flagged as "unusual for its category" (minor, since it can be a genuine recipe). Unusual, rarely scanned products and unbranded products are never suggested as alternatives. This removed a 5 g-sugar "Nutella" and an unbranded "hazelnut spread" scoring 100 from Nutella's alternatives.
- **Cross-entry consistency** (implemented): entries are grouped by normalised brand + name (359k products in groups of 3+). An entry that disagrees with its group's median by more than 25 % (and an absolute margin) is flagged as a major issue, so a "Coca-Cola original" with 0 g sugar is caught by the 16 entries saying 10.6 g.
- A hand-checked **gold set** of about 50 products I really buy tests the whole chain.

## 2. Bad personal data (my own logging)
- **Incomplete days:** days with few entries, or intake far below the current estimate, are flagged and left out of the calorie estimate instead of being read as "ate little". MacroFactor does the same. One rule (`dayStatusFor`) serves the journal, the estimate and the habits: half of the calorie target in force that day, or of the starting guess without a target. An empty day counts as 0 kcal only when it is marked as a fast.
- **Weight outliers:** a robust filter (Hampel) flags water spikes and typos, and the trend uses the robust series. Typing a weight again corrects the day: the last manual weigh-in wins, and manual ones win over imported ones.
- **Expenditure:** the slope is fitted on the weigh-ins themselves (Theil–Sen over 28 days, food eaten accounted for day by day), because a smoothed trend lags behind and hides part of the loss. The share "from your data" depends on the complete days and on the number and spread of the weigh-ins. A check-in warns when the estimate is more than 25 % away from the starting guess.
- **Gaps are missing, never zero.**
- **Logging bias:** weekday/weekend logging completeness is measured and shown, because under-logging weekends skews every estimate.

## 3. Bias
- **Coverage:** France is 25 % of products and the US 22 %; 61 % of French products have no Nutri-Score. Missing parts of the score are shown as unknown, and the score carries its confidence. They're never treated as neutral.
- **Popularity and completeness:** well-documented products shouldn't win just because they're documented. Completeness affects confidence, not the health score.
- **Known limits of the score:** the gaps Nutri-Score itself acknowledges (olive oil, cheese, sweeteners, the 2023 changes) are listed in [SCORING.md](SCORING.md).
- **My own history:** models trained on my habits would reinforce them. So my data personalises *convenience* (portions, quick-add, which of several good options I'd actually accept), while *health ranking* always comes from the transparent score.
