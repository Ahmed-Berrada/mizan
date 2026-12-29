# Figures

Milon, the man who shows the exercises. An open anatomical model, posed by code and rendered with
Blender's Cycles. The images are under CC BY-SA 4.0, see
`apps/mobile/assets/figures/LICENSE.md`.

| File | Role |
|---|---|
| `import_model.py`, `build_body.py`, `build_pelvis.py` | open model → one body, muscles grouped, neutral skin at the hips |
| `lighten.py` | fewer triangles in the muscles, so a movement renders in under a minute |
| `build_head.py`, `build_skin.py` | the model's own head, hands and feet without old seams; one closed skin over the muscles, each point knowing the muscle below |
| `look.py` | his colours, eyes, lids, the build (muscle, belly) and the standing loop: breath, sway, blink |
| `builds.py`, `render_builds.py`, `export_builds.py` | the 11 standing bodies: loop, still, 24 angles, outline of each muscle → WebP files and `milon.data.ts` |
| `pose.py` | skeleton, one-way knees and elbows, skin that follows |
| `moves.py` | the movements: pose, equipment, camera, how hard each muscle works |
| `exercises.py` | which library exercise shows which movement, exactly or closest |
| `render.py`, `render_map.py` | neutral renders, and the body map |
| `sheet.py` | contact sheet, to check a movement by eye before keeping it |
| `export.py` | colours of each theme → WebP files and `figures.data.ts` |

Add a movement: write it in `moves.py`, map exercises to it in `exercises.py`, then

```sh
uv run --with numpy --with pytest pytest figures     # joints, grip, feet, floor, equipment through the body, range
python render.py <data dir> <out dir> <name> 3 320 240 12   # quick look, with Blender's Python
python render.py <data dir> <out dir> <name> 16 720 540 36
uv run --with pillow --with numpy --with opencv-python-headless python figures/export.py <out dir>
```

`render.py` accepts several names separated by commas, or `all`. Images already there are kept, so that it can go on
after a stop: after a change, give it a new, empty folder.
One render serves both themes; `export.py` puts the colours.

Rebuild the body (the data folder needs `raw.blend`, `body.npz` and `body-light.npz`):

```sh
python build_head.py <data dir>          # Blender's Python
uv run --with numpy --with scipy --with scikit-image python figures/build_skin.py <data dir>
python render_builds.py <data dir> <out dir> all 48        # SCALE=120 in the environment, about 40 minutes
uv run --with pillow --with numpy --with opencv-python-headless python figures/export_builds.py <out dir>
python render_map.py <data dir> <out dir>
```

The list of builds and their waist is written twice, here in `builds.py` and in `packages/core/src/build.ts`:
`render_builds.py` prints the waist to copy.
