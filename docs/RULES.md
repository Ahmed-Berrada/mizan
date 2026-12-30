# Business rules

The rules the app follows. The reasons behind the main choices are in [adr/](adr/).

## Bulk
| Rule | Value |
|---|---|
| Gain | 0.5 % of body weight a week by default, adjustable from 0.25 to 0.5 % |
| Starting calories | estimated expenditure + weekly gain × 7700 / 7 |
| Protein | 1.8 g per kg |
| Fat | 1 g per kg, within 20 to 35 % of calories |
| Carbohydrates | the rest |
| Weekly check-in | needs 4 logged days and 1 weigh-in in the last 7 days; otherwise nothing changes |
| No catch-up | a missed day never inflates the next one |
| Too fast | more than 1.5 × the target at two check-ins in a row: propose fewer calories |
| Stop | target weight reached, or waist ÷ height at 0.5: propose maintenance, then a small cut |

## Training
- Direct set 1, indirect set 0.5; 10 to 20 sets per muscle a week; twice a week; warn above 11 in one session.
- **Drop set**: one tap turns the set into three steps, each about 20 % lighter and rounded to the plates available. One tap per step, rest starts after the last. Counts as one hard set for volume, all kilos count in the total.
- **Superset**: two exercises done back to back. Two taps at most to pair neighbours, one to split them. Rest starts after the second one. Each exercise keeps its own history and records.
- Both can be saved in the programme or used once.
- 6 to 12 reps, 0 to 3 in reserve, double progression, 2 min rest by default, adjustable per exercise.
- Muscle shades (strong, medium, light) are an estimate, shown as such.

## Sleep and body
- Target: 7 h on average, bed and wake times within 60 min. No score for sleep phases or heart-rate variability.
- Weekly: waist. Monthly: a photo, kept in the encrypted vault only. From the watch: sleep, steps, resting heart rate.

## Cosmetics
Each ingredient gets a status, never a made-up dose:

| Status | Source |
|---|---|
| Banned | EU Regulation 1223/2009, annex II (CosIng); flagged when carcinogenic, mutagenic or toxic for reproduction |
| Recognised endocrine disruptor | edlists.org list I |
| Under evaluation | edlists.org lists II and III |
| Limited by law | CosIng annexes III, V and VI: allowed under a dose or use condition |
| Not listed | on none of the lists read, which is not a proof of safety |

- The sheet leads with a sentence, then the ingredients that matter with the reason and a link to the source. IARC groups describe a hazard, not a risk at cosmetic doses: shown as information.
- Matching uses CAS numbers first, then the INCI name. Unrecognised names are shown, never counted as fine.
- A product with a missing or partial list has no verdict.

## Watch
- Weekly on the home server: CosIng annexes, edlists.org, SCCS opinions, and PubMed (reviews and meta-analyses only).
- **Only an official list changes a status.** Studies are listed "for information".
- The server asks about every tracked substance, never only those in use, so requests don't reveal what the user owns.
- A source that fails or changes format keeps the last good copy and says so.

## Dictation and food values
- Everything dictated is confirmed before it is added.
- Which food an amount is for: the whole sentence decides. "200 g of rice" is never undone; between two full stops, the amount is that of the food after it ("Chicken. 200 grams. Rice." is 200 g of rice).
- An amount with no food of its own is dropped; it never moves the others.
- A weight after a count is that of each piece: "two steaks of 150 g" is 300 g.
- A food that has energy is never shown as 0 kcal: the value is worked out from the macros, else estimated from similar products and marked as such, else shown as unknown (see [DATA-QUALITY.md](DATA-QUALITY.md)).
- History is never changed without a tap.
