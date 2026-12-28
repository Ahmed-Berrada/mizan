# Bulk mode, animated training and body care

- Date: 2026-12-28
- Status: **accepted** 2026-12-28
- Personal figures (height, weight, target) stay out of this public repo: they live in the vault.

## Need
One app, on my iPhone, for a whole lean bulk (food, training, sleep) and for what I put on my skin. It must be quick to use every day, visual, and calm to look at.

### Success criteria
1. Today shows how many calories and grams of protein are left, from a target computed for the bulk.
2. An upper/lower programme, 4 sessions a week, is ready on day one and fully editable.
3. A free session can be logged live. At the end the app asks: add as a new session, replace one, or keep in history only.
4. Every exercise in the library shows an animated figure and a body map; the darkest muscle works the most.
5. Last night's sleep arrives from the Apple Watch without typing.
6. Scanning a cosmetic gives a sheet, or asks for a photo or the pasted text of its ingredients.
7. When an official list changes for an ingredient of a product I use, the app tells me.

### Out of scope
Paid data, paid animations, paid Apple account. Calories "earned" by exercise, strict streaks, fasting, photo calorie guessing, AI coach, social feed. A percentage of "endocrine disruption": labels don't give doses, so such a number would be invented.

## Design
Principles taken from Hevy (set table, previous values, tick) and Yazio (what is left today, meals with a plus), none of their assets.
- One dominant element per screen, white space instead of cards, thin rules, no emoji, no balance.
- One ice blue for actions and for muscles. Green only means done. Light and dark.
- Four tabs: Today, Scan, Train, Progress. Settings behind the profile.
- English first, French in its own slice so the app is never half translated.
- Name: **Milon**, for the app and for its figure, after Milo of Croton, the Greek wrestler said to have carried a calf every day until it was a bull: progressive overload. (Replaces Toji, 2026-12-28.)
- Look: the body is the screen (proposal Planche), thin lines tie each number to the part of the body it changes, in black and ice blue (proposal Infini). Dark by default, light available.
- Logo: our own mark, about strength and growth.
- The man moves: each exercise is a loop, and the standing body breathes.
- Every main action takes one tap. A set is confirmed with its values already filled in.
- Motion explains a change of state, lasts 150 to 400 ms, and stops when the phone asks for reduced motion. Package names, vault format and paths don't change, so no data moves.

## Rules

### Bulk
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

### Training
- Direct set 1, indirect set 0.5; 10 to 20 sets per muscle a week; twice a week; warn above 11 in one session.
- **Drop set**: one tap turns the set into three steps, each about 20 % lighter and rounded to the plates available. One tap per step, rest starts after the last. Counts as one hard set for volume, all kilos count in the total.
- **Superset**: two exercises done back to back. Two taps at most to pair neighbours, one to split them. Rest starts after the second one. Each exercise keeps its own history and records.
- Both can be saved in the programme or used once.
- 6 to 12 reps, 0 to 3 in reserve, double progression, 2 min rest by default, adjustable per exercise.
- Muscle shades (strong, medium, light) are my estimate, shown as such.

### Sleep and body
- Target: 7 h on average, bed and wake times within 60 min. No score for sleep phases or heart-rate variability.
- Weekly: waist. Monthly: a photo, kept in the encrypted vault only. From the watch: sleep, steps, resting heart rate.

### Cosmetics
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

### Watch
- Weekly on the home server: CosIng annexes, edlists.org, SCCS opinions, and PubMed (reviews and meta-analyses only).
- **Only an official list changes a status.** Studies are listed "for information".
- The server asks about every tracked substance, never only mine, so requests don't reveal what I use.
- A source that fails or changes format keeps the last good copy and says so.

## What the data really allows (measured 2026-12-28)
| | |
|---|---|
| National registry (CPNP) | closed to the public: authorities and poison centres only |
| Open Beauty Facts | 85,725 products, 21,965 sold in France |
| French products with an ingredient list | 7,131 (32 %) |
| French products with a photo of the list but no text | 5,295 |
| CosIng annexes II, III, IV, V, VI | official CSV export, open |
| edlists.org lists I, II, III | readable pages |
| ECHA candidate list | refuses automated reading: not used, list I covers the EU-identified disruptors |

So two scans out of three will need a photo or pasted text at first. The iPhone's own Live Text copies an ingredient list for free. Each list is entered once.

## Approaches
**Cosmetics.** (a) call Open Beauty Facts live; (b) build a second read-only database like the food one; (c) add cosmetics to the food database. Chosen: (b). It works offline from the internet, keeps scans private, and can't break food.

**Animations.** (a) flat figure drawn by code; (b) paid 3D clips; (c) free photos; (d) an open anatomical model, posed by our code and rendered to images. Chosen: (d), ADR 0005. (a) was tried and looked too crude.

**Health data.** (a) iPhone Shortcut; (b) paid bridge app; (c) native app. Chosen: (a), ADR 0006.

## Slices
| | Slice | Visible result | Accepted when | Needs | Likely files | Model |
|---|---|---|---|---|---|---|
| [x] | 1. Bulk day | New look, name and logo, Today with calories and protein left, breathing body, first four animated exercises | target follows the rules table in tests; the old vault opens unchanged | – | core `weight.ts`, `nutrition.ts`; mobile theme, tabs, `journal.tsx` | opus |
| [x] | 2. Movements | Anatomical man, no clothes and a neutral pelvis like a mannequin, first 40 exercises, body map; doubtful photos removed | each movement checked by eye in both poses; a test proves knees and elbows only bend the human way; every exercise has muscles | 1 | `figures/` (Python, Blender engine); core `movements.ts`; mobile `Figure.tsx`, `BodyMap.tsx` | opus |
| [x] | 3. Live session | Sets with previous values, timer, superset, drop set, upper/lower programme, question at the end | superset and drop set within their tap limits; the three end choices tested, also offline; nothing lost when the app closes | 2 | core `training.ts`; mobile `workout/`, `routine/`, `train.tsx` | sonnet |
| [x] | 4. Cosmetic scan | Scan a shampoo, get its sheet | banned, disruptor, limited and unknown cases tested on real lists | 1 | pipeline `beauty.py`, `substances.py`; core `cosmetics.ts`; server `beauty.ts` | opus |
| [x] | 5. My products | Shelf, ingredient list by pasted text, then by photo read on the server | a photo is corrected by hand before it counts | 4 | core `events.ts`; server OCR; mobile `care/` | sonnet |
| [x] | 6. Apple Watch | Sleep, steps and resting heart rate arrive each morning | sent twice counts once; the token can only write health data | 1 | server `health-import.ts`; `docs/INSTALL.md` | opus |
| [x] | 7. Progress | Weight band, waist, strength, sleep, weekly check-in | every rule of the bulk table has a test | 1, 6 | mobile `progress.tsx`; core `weight.ts` | sonnet |
| [x] | 8. Watch | Alerts when an official list changes, studies for information | replayed on two saved versions of a list | 5 | server `watch.ts` | opus |
| [x] | 9. More movements | 65 animated movements covering about 250 exercises with their variants, then on request | same as slice 2 | 2 | core `movements.ts` | sonnet |
| [x] | 11. French | The whole app in French or English, following the phone | no text left outside the two languages | 1 to 3 | mobile `i18n.ts` and every screen | sonnet |
| [x] | 10. Food shortcuts | Copy a food, a meal or a day | copies are independent of the original | 1 | mobile `journal.tsx` | sonnet |

Each slice is tested end to end, reviewed once, then deployed on the home server after a copy of the vault.

## Default choices
- Exercises outside the drawn set stay searchable, with their body map and no animation.
- Alternatives without the flagged ingredients only appear when the other product's list is complete.
- Alerts appear in the app. Phone notifications can come later.

## Unknowns
- The new scanner has not been confirmed on a real iPhone.
- Photo reading quality on curved bottles: measured in slice 5 before relying on it.
- The Shortcut needs the phone unlocked once in the morning to send the night.
