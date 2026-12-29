# First feedback on Milon

- Date: 2026-12-29
- Status: **accepted** 2026-12-29 with the recommended answers, built the same day
- Follows [bulk mode, training and body care](2026-12-28-bulk-body-care.md), whose rules still hold unless changed here.

## Need
The first version works but feels static, the live session takes too much thought, and Milon looks lifeless. The session should read at a glance, food should be logged by scan or voice, and Milon should look alive and change with my weight.

## Already there, to be changed
| Asked | Today |
|---|---|
| Square ticks, framed values | round ticks; only the current set has frames |
| Rest set in the app | only in the exercise menu, by steps of 15 s |
| Records | heaviest, 1RM, most reps, best session; no best set volume, no curve |
| RPE | noted as reps in reserve, hidden behind the edit of a done set |
| Barcode in a meal | separate Scan tab |
| Totals and macros | on Today, shown as what is left |

## Slices
| | Slice | Accepted when | Needs | Model |
|---|---|---|---|---|
| [x] | 1. Session screen | header with duration, volume, sets and Milon front and back coloured by the work done, tap opens the muscle split; one bordered card per exercise; set number, kg, reps and square tick framed; full-width "Add a set"; remove a set; "…" menu with drop set and superset, also to undo them; rest under the title, any value, starts on tick; optional note per exercise; RPE per set; tick a whole exercise; keep-screen-on setting | – | opus |
| [x] | 2. Exercise page | Milon doing the movement; heaviest, best 1RM, best set volume, best session; curve with a choice of measure and of period (1 week, 1 month, 3 months, 1 year, all); instructions in both languages | 1 | sonnet |
| [x] | 3. Movement check | independent review of the 65 movements against written technique; each fault fixed and rendered again | – | opus |
| [x] | 4. Food day | week strip with filled days, streak, eaten and left, three macros, bordered meals; scan then amount without leaving the meal | – | sonnet |
| [x] | 5. Voice | "200 g of chicken and a banana" becomes entries to confirm | 4 | sonnet |
| [x] | 6. Milon alive | eyes, face without the centre seam, natural colours, breathing and blinking; two looks shown before choosing; turn him, tap a muscle to see its work | – | opus |
| [x] | 7. Milon follows my weight | body at my height (from the vault) and the last weigh-in, waist used when known; compare two dates | 6 | opus |
| [x] | 8. Cosmetics score | score out of 100 with its reasons, better products of the same kind | – | opus |
| [x] | 9. Apple Watch workouts | the watch's heart rate and energy join the session they were measured in, through a Shortcut; the workout itself is started on the watch | 1 | opus |
| [x] | 10. Motion | transitions between screens, opening cards, values and ticks; none with reduced motion | 1, 4 | sonnet |

## Default choices
- RPE replaces reps in reserve on screen (RPE = 10 − reps in reserve), from 6 to 10, optional. Past sets are converted for display, not rewritten.
- A streak day is a day with food logged. One missed day a week doesn't break it.
- Weight alone can't tell muscle from fat: with a waist measure Milon's belly follows it, without one the gain is shown as mostly muscle and said to be an estimate. Only the standing body changes; the 65 movements keep one body, otherwise the app would weigh several times more.
- The cosmetics score replaces part of ADR 0004 and needs its own ADR. It is computed only from official statuses, always with its reasons. No score when the list is missing or partial. Still no percentage of endocrine disruption: labels give no doses.
- Better cosmetics are only products of the same kind with a complete list.
- Instructions start from the public-domain library, checked and rewritten in both languages, first for the drawn movements.

## What limits us
- A home-screen web app can't start a workout on the Apple Watch or read Health directly. iOS 26 can push a workout started in the iPhone's Fitness app to the watch.
- A native app under a free Apple account expires after 7 days. Whether that account may use HealthKit is not settled.
- Speech recognition in web apps: several reports of failure on iOS 27 (WebKit 321436, open). The keyboard's own dictation is the fallback.
- Keeping the screen on works in home-screen web apps since iOS 18.4.
- Of 21,959 cosmetics sold in France in Open Beauty Facts, 4,889 have both a category and an ingredient list: alternatives will often be missing.

## Open questions
1. Apple Watch: a free link with one gesture on the watch, or a native app?
2. "Tick everything at once": one exercise, or the whole session?
3. Which iOS version, for voice?
