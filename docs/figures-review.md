# Review of the 65 movements

Each movement was looked at from the front, the side and above, at both ends, and measured at five moments: joint angles, distance from hand to bar, body against equipment, body against floor. It was then compared with the usual written technique. "fix" means the fault is corrected in `figures/moves.py` or `figures/pose.py`. The muscle levels are an estimate, not a measurement.

## Faults shared by many movements

| Fault | Fix |
|---|---|
| Arms overhead pulled the sides of the head down, so the face became a thin slab | The collarbone no longer moves anything above the neck |
| The shoulder rises with the arm, but the target ignored it: "straight" arms kept 30 to 55° of bend | `Move.lift` gives the real shoulder; `arm` and the presses use it |
| On tiptoe the rigid toes went up to 7 cm through the floor | `tip`: the toes bend at the ball of the foot, which stays in place |
| Plates of 40 cm: a deadlift started in the air | Plates of 45 cm; 32 cm for curls, skull crushers and the hip thrust, where they hide less |
| Hanging dumbbells went through the thighs | Arms slightly wider |

## Movement by movement

| Movement | Verdict | Fault | Fix |
|---|---|---|---|
| bench | ok | Arms a little bent at the top | Shared fix |
| incline | fix | Elbows 40° at the top | Locks out |
| decline | fix | Roller through the shins, bench almost flat | Knees over one roller, shins behind the other, 18° slope |
| close_bench | fix | Elbows 41° at the top | Locks out |
| db_bench | fix | Dumbbells inside each other at the top | Hands further apart |
| db_incline | fix | Same, and elbows 47° | Same, and locks out |
| fly | ok | | |
| pec_deck | ok | Small gap to the back pad | |
| reverse_deck | fix | Chest pad 5 cm from the chest; upper back rated as high as rear shoulders | Pad against the chest; upper back 2 |
| cable_fly | ok | | |
| chest_press | fix | Machine post through the head; elbows 40° | Post behind the pad; locks out |
| push_up | fix | Feet through the floor, hands off it at the top | Toes flat, hands down |
| dip | fix | Feet through the floor at the bottom, elbows 35° at the top | Higher bars, locks out |
| pull_up | fix | No dead hang (elbows 42°) | Hangs straight, chin over the bar |
| chin_up | fix | No dead hang (elbows 55°) | Same |
| pulldown | fix | Thigh pad in the air, hands off the bar at the top | Pad lowered, bar within reach |
| close_pulldown | fix | Same | Same |
| cable_row | fix | Hips above the seat, knees 61°, arms bent at the start | Seat and footplate moved, long reach |
| row | fix | Torso too upright | 62° from vertical |
| db_row | fix | Knee half off the bench and inside it, hand above it | Bench, knee and hand aligned |
| chest_row | fix | Feet through the floor | Toes flat |
| straight_pulldown | fix | Elbows 50°: it was a pushdown | Straight arms |
| deadlift | fix | Plates 7 cm in the air, bar through shins and thighs | Starts on the floor, bar nearly vertical, knees open first |
| rdl | fix | Feet off the floor, bar far from the legs | Hips back over soft knees, bar near the legs |
| sumo | fix | Bar through the shins, feet off the floor at the top | As the deadlift, wide stance |
| hyperextension | fix | Hands in the air, no footplate | Hands on the chest, footplate |
| shrug | fix | Elbows bent to pull | Straight arms, only the shoulders move |
| overhead_press | fix | Bar path through the face | Bar passes in front of the face, then over the head |
| db_press | ok | | |
| lateral_raise | fix | Dumbbells in the thighs at the start | Starts wider |
| cable_lateral | ok | | |
| front_raise | fix | Dumbbells in the thighs at the start | Starts in front of them |
| rear_fly | fix | Upper back rated as high as rear shoulders | Upper back 2 |
| face_pull | fix | Same | Same |
| upright_row | ok | | |
| curl | fix | Bar through the thighs at the start | Starts in front of them |
| db_curl | fix | Dumbbells through the thighs | Wider and in front |
| hammer | fix | Same | Wider |
| cable_curl | fix | As the curl | As the curl |
| incline_curl | fix | Dumbbells through thighs and trunk | Arms hang outside the bench |
| preacher | fix | Pad through arms and chest | Pad under the upper arms |
| pushdown | ok | | |
| rope_pushdown | ok | | |
| overhead_extension | fix | Dumbbell in the back of the head | Stops behind it |
| skull_crusher | fix | Elbows 40° at the top | Locks out |
| kickback | fix | Dumbbells through the thighs | Arms wider |
| squat | ok | Lower back not shown | Lower back 1 |
| front_squat | fix | Elbows met in front of the neck, bar in the arms | Elbows forward, shoulder width, bar on the shoulders |
| goblet_squat | ok | | |
| leg_press | fix | Hands short of the handles, back inside the pad; glutes as high as quadriceps | Handles and pad moved; glutes 2 |
| hack_squat | fix | Hands on nothing, feet inside the platform | Handles, platform under the feet |
| bulgarian | fix | Dumbbells in the thighs, front foot lifted | Arms wider, hips lower |
| lunge | fix | Rear foot through the floor and sliding | Ball of the foot fixed |
| leg_extension | fix | Seat too short | Longer seat |
| seated_leg_curl | ok | | |
| leg_curl | fix | Hands on nothing | Handles |
| hip_thrust | fix | Shins leaning at the top (knee 61°) | Feet closer, shins nearly vertical |
| calf_raise | fix | Toes inside the block | Toes flat on it |
| seated_calf | fix | Same | Same |
| adductor | fix | Feet in the air | Foot pegs |
| abductor | fix | Same | Same |
| crunch | fix | Hands beyond the head | Hands beside the ears, elbows out |
| cable_crunch | fix | Rope and post through the head | Pulley further, hands beside the head; the rope still brushes the hair |
| leg_raise | fix | No dead hang (elbows 54°) | Hangs straight |
| plank | fix | Feet and hands through the floor | On forearms and toes |

## New movements

`incline_fly`, `pullover`, `barbell_shrug`, `db_rdl`, `arnold_press`, `rope_extension`, `machine_calf`, `glute_bridge`, `cable_kickback`, `chair_raise`. Two of them, `machine_calf` and `rope_extension`, are used by the upper/lower programme, which showed another movement until now.

## Library exercises

| Change | Exercises | Why |
|---|---|---|
| No figure any more | Guillotine Bench Press, Neck Press | Bar to the neck: showing a normal bench press would mislead |
| | JM Press, Close-Grip Dumbbell Press, Drag Curl, Spider Curl | Other elbow path |
| | Rack Pulls, Push Press, Sit-Up | Other range, or a leg drive or hip bend the figure lacks |
| Other figure | Incline Cable Chest Press → `chest_press` | Seated, pressed straight ahead |
| | Underhand Cable Pulldowns → `close_pulldown` | Elbows in front, not out to the side |
| | T-Bar Row with Handle → `row` | Standing, no chest pad |
| | Cable Rear Delt Fly → `reverse_deck` | Upright, not bent over |
| | Cable Seated Lateral Raise → `rear_fly` | The library text describes a bent-over raise |
| Exact ↔ closest | Front Squat (Clean Grip) is now exact, Front Barbell Squat closest | The text of the second crosses the arms |
| | Stiff-Legged Barbell Deadlift is now closest | Straighter knees than the Romanian deadlift |

## Kept by tests

`figures/test_moves.py` now checks for every movement: hands on the grip, feet in place, no bar or handle through the limbs or trunk, nothing under the floor, dumbbells apart. It also checks the range of motion of the main joint in most movements, the start of the deadlifts and flat toes. Pads against the body are not tested: contact is wanted there, so look at a sheet.
