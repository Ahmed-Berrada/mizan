# Figures

Milon, the man who shows the exercises. An open anatomical model, posed by code and rendered with
Blender's Cycles. The images are under CC BY-SA 4.0, see
`apps/mobile/assets/figures/LICENSE.md`.

| File | Role |
|---|---|
| `import_model.py`, `build_body.py`, `build_pelvis.py` | open model → one body, muscles grouped, neutral skin at the hips |
| `lighten.py` | fewer triangles in the muscles, so a movement renders in under a minute |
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
