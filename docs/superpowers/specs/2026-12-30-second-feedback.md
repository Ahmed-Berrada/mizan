# Second feedback on Milon

- Date: 2026-12-30
- Status: **accepted** 2026-12-30, palette A (graphite and orange)
- Follows [first feedback](2026-12-29-first-feedback.md), whose rules still hold unless changed here.

## Need
Dictation must log the right food and the right amount, no food may show a false 0 kcal, the app must be lighter and more readable, say when the server is locked, and ask for meals and training by itself.

## Causes found
| Seen | Cause |
|---|---|
| 800 g of prawns logged as 100 g | the speech reader writes "800 grammes. De crevettes": the full stop cuts the amount from the food |
| "thon cabillaud calamar" is one unknown food | names are split on commas and "et" only |
| cooked pasta becomes pastry (504 instead of 167 kcal) | accents and plurals are removed, so "pâtes" equals "pâte" |
| quenelles are the raw poultry ones | first reference food found, no everyday entry |
| typed "hautes cuisses de poulet" finds nothing | search has no tolerance |
| 0 kcal on sriracha and chicken thighs | **not reproduced**: the current code gives right values. The source base holds many empty or zero entries. Suspects: foods logged before the fix, foods without a code (`isSuspect` ignores them), old app version on the phone |
| choppy figures | 30 images over 3.35 s, 9 images per second |
| no notification | only in-app messages exist; nothing is ever pushed to the phone |
| lock not visible | only shown after a request fails |

## Decisions
1. **No blue.** One accent, orange, the colour of the working muscle. Palette A, chosen on mockups: background `#1D1E21`, card `#2B2D31`, text `#FFFFFF`, muted `#B4B7BE`, border `#3D4046`, button `#FF7A3D` with text `#1A0D05`, accent text `#FF9460`, chip `#3A3D43`, warning `#FFD36B` with text `#2A1E00`.
2. **Training screens**: routines as cards, each with one large start button; exercise page with the animation on white at the top, then muscles, tabs, curve with a choice of measure, records; past sessions with round thumbnails. The layout idea only: no image, text or icon taken from another app.
3. **Carrefour as the default brand** for packaged food. Fresh and plain foods (fish, meat, rice, vegetables) keep the public reference tables. A food already logged by the user always wins. A brand product is refused when its energy is under 5 kcal, does not match its macros, or is far from similar products.
4. **Notifications** by Web Push. According to the guides read, iPhone web apps show no buttons inside a notification: a tap opens a page with two large buttons instead. To be confirmed on the phone.
5. Notifications carry no health data and work while the vault is locked: only times and the push address are kept outside it.
6. **Figure**: light grey body, muscle relief visible, black shorts, working muscles in orange, white background, at least 24 images per second. One movement first, shown for approval, before the other 74.

## Slices
Every slice: small commits in English, `pnpm check` green, texts in both languages, nothing personal in the repository.

### 0. Browser tests in the repository (sonnet)
- **Brief**: bring the browser tests kept outside the repository into it, without personal paths or data, on made-up entries. One command, documented in the README.
- **Done when**: `pnpm e2e` starts its own server and app, covers add, dictate (typed sentence), train and unlock, and passes twice in a row.

### 1. Dictation understands a real meal (opus, reviewed)
- **Files**: `packages/core/src/spoken.ts`, `common-foods.ts`, `apps/mobile/src/lib/match.ts`.
- **Brief**: an amount followed by a full stop belongs to the food after it. Split a run of known foods without commas. Never split a known compound ("thon à la tomate", "riz au lait"). Tell "pâtes" from "pâte" before removing accents and plurals. Add everyday entries for cooked pasta, quenelles, calamari, smoked salmon.
- **Done when** this sentence is a test: "800 grammes. De crevettes, 200 grammes de sardines, 1 kg de saumon, 200 grammes de saumon fumé, thon cabillaud calamar, 300 grammes de pâtes cuites, 200 quenelles" gives nine foods: prawns 800 g, sardines 200, salmon 1000, smoked salmon 200, tuna, cod, calamari (amounts marked as estimated), cooked pasta 300 g near 167 kcal per 100 g, quenelles 200 g. Existing tests unchanged.

### 2. Food values one can trust (opus, reviewed, after 1)
- **Files**: `apps/server/src/foods.ts`, `packages/core/src/fill.ts`, `apps/mobile/src/lib/food.ts`, `match.ts`, `MissingValues.tsx`.
- **Brief**: first reproduce the 0 kcal through history, recents, favourites, recipes and foods without a code; write the failing test, then fix. Never show 0 for a food that has energy: show "unknown" and offer similar values. Offer the repair of old entries without having to look for it; never change history without a tap. Search tolerates one typo, plural and feminine. Apply decision 3.
- **Done when**: "sriracha" gives a Carrefour sauce at about 139 kcal; "hautes cuisses de poulet" gives chicken thigh; water, tea and diet cola stay at 0; plain salmon stays on the reference table; a search stays under 300 ms on the full base.

### 3. The lock is visible (sonnet)
- **Files**: root layout, `lib/connection.tsx`, `app/unlock.tsx`.
- **Brief**: when `/api/status` says `unlocked: false`, a yellow banner on every screen: "Server locked", what is waiting, button "Unlock". Checked at opening and on return to the app. Different message when the server cannot be reached.
- **Done when**: a browser test restarts the server, sees the banner on the four tabs, unlocks, and sees it go.

### 4. "Type instead" opens the search (sonnet)
- **Files**: `app/voice.tsx`, `app/add.tsx`.
- **Brief**: the button opens the add screen of the same meal and day, keyboard ready. The paragraph field goes away. If the microphone or the reader fails, same destination, with the reason shown.
- **Done when**: two foods can be added one after the other without going back to dictation.

### 5. New colours, then training screens (sonnet, after the palette is chosen)
- **Files**: `lib/theme.ts`, then `app/(tabs)/train.tsx` and `app/exercise/[id].tsx`.
- **Brief**: two commits, colours first. Colours only from the theme. Then decision 2, on existing data and components.
- **Done when**: no blue left in the interface, text contrast at least 4.5, buttons at least 3 against their card, screenshots of the four tabs and the exercise page attached.

### 6. Notifications that ask (opus, reviewed, after 3)
- **Files**: new server module, `public/sw.js` source, settings screen, a new quick-answer page.
- **Brief**: Web Push with keys made on the server, never committed. Settings: on or off and time for breakfast, lunch, dinner and training. Meal question: "Nothing" or "Add foods". Training question: "Start" (opens the session) or "Not today". No meal question when that meal is already logged, if the vault is open. One notification per question, no reminder of the reminder. An address the push service refuses is deleted.
- **Done when**: a test with a fake clock and fake push service covers sending once, already answered, locked vault, server restarted, time change; then a real notification arrives on the phone.

### 7. The figure, one movement (main session, with the user)
- **Brief**: incline dumbbell press only, following decision 6. Record licence, file size and drawing time.
- **Body, in this order**: (a) our own model, whose real muscles already lie under the skin: thin the skin so their relief and fibres show; (b) if not convincing, a CC0 MakeHuman body with the muscle relief baked on it. Keep our scripted movements in both cases.
- **Smoothness**: 24 to 30 images per second in a looping MP4 (H.264) on white, with a still image as fallback. Compare with animated WebP on the phone.
- **Ruled out**: commercial exercise drawings (redistribution forbidden, the repository is public) and body models reserved for research.
- **Done when**: the user says yes on the phone.

### 8. The other movements (sonnet, after 7 is approved)
- **Done when**: all 75 redrawn, contact sheet checked, total download no larger than today or the reason written down.

## Order
0, then 1, 3 and 4 in any order. 2 after 1. 5 after the palette. 6 after 3. 7 at any time with the user, then 8.

Each release locks the vault, so slices are released in groups, at night when possible: one unlock in the morning.

## Out of scope
App Store version, answers typed inside the notification, brands other than Carrefour as default, images taken from other apps.
