# Health score

Status: draft. It gets implemented and tested in M2 (`packages/core/src/score/`).

A 0–100 score that is the same for everyone, plus a separate personal **Fit score** (M6). Every deduction is shown with its reason and source.

| Part | Points | Based on |
|---|---|---|
| Nutrition | 60 | Nutri-Score (2023 algorithm) points, mapped linearly per category type (general food, beverages, fats) |
| Additives | 25 | Each additive's EFSA overexposure risk (`packages/core/src/data/additives.json`): high, moderate, none, unknown. The worst additive caps this part, so one high-risk additive can't be averaged away. |
| Processing | 15 | NOVA group 1 → 4 |

Missing data is shown as missing ("score partial: no NOVA group"), never treated as zero.

Not medical advice. Sources are linked from each product page.
