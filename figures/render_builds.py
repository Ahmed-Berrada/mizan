"""Milon standing, one body per build: render_builds.py <data dir> <out dir> [builds|all] [samples] [parts: idle,turn,id | quick]
For each build, a loop at rest, a full turn, and one flat colour per muscle for each angle of the turn."""
import os, sys; ARGS = sys.argv[1:]; sys.argv = [sys.argv[0], *ARGS[:2], '', '1', '360', '800', ARGS[3] if len(ARGS) > 3 else '64']
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'render.py')).read().split('for name in names:')[0])
from builds import BUILDS, BLINK, GROUPS, IDLE, TURN, code
r.resolution_percentage = int(os.environ.get('SCALE', 100)); want = list(BUILDS) if len(ARGS) < 3 or ARGS[2] == 'all' else ARGS[2].split(','); parts = ARGS[4].split(',') if len(ARGS) > 4 else ['idle', 'turn', 'id']
FLAT = []
for g in GROUPS:
    m = mat(g); nt = m.node_tree; nt.nodes.clear(); o = nt.nodes.new('ShaderNodeOutputMaterial'); s = nt.nodes.new('ShaderNodeEmission'); s.inputs['Color'].default_value = (*(c / 255 for c in code(GROUPS.index(g))), 1); nt.links.new(s.outputs[0], o.inputs[0]); me.materials.append(m)
slot = np.array([len(MT) + GROUPS.index(g) if g in GROUPS else 0 for g in b.names] + [0]); pose_at = None
def put(t, wide):
    me.vertices.foreach_set('co', b.stand(t, wide).astype('f').ravel()); me.update()
def shot(n, az):
    global AZ
    if os.path.exists(f'{out}/{n}.png'): return
    AZ = az; CAM['body'] = (az, 0, (0, 0, .868), 1.80); view('body'); r.filepath = f'{out}/{n}.png'; bpy.ops.render.render(write_still=True)
for k in want:
    m, f = b.build(*BUILDS[k]); wide = .03 * max(0, m) + .05 * f; waist = b.waist(); print('BUILD', k, 'muscle', round(m, 2), 'fat', round(f, 2), 'bmi', round(b.bmi(), 2), 'waist/height', round(waist, 3), flush=True)
    setm('clay'); paint({}); sc.cycles.samples = SA; r.film_transparent = True
    if 'idle' in parts:
        for i, t in enumerate(IDLE):
            if not os.path.exists(f'{out}/{k}-idle-{i:02d}.png'): put(t, wide); shot(f'{k}-idle-{i:02d}', 90)
    put(0, wide)
    if 'quick' in parts: [shot(f'{k}-quick-{i}', a) for i, a in enumerate((90, 20, 235))]  # to judge a shape
    if 'blink' in parts: put(BLINK, wide); shot(f'{k}-blink', 90); put(0, wide)
    if 'turn' in parts: [shot(f'{k}-turn-{i:02d}', 90 + 360 * i / TURN) for i in range(TURN)]
    if 'id' in parts:
        setm('id'); me.polygons.foreach_set('material_index', np.where(PART > 0, 4, slot[fa]).astype('i')); me.update(); sc.cycles.samples = 1; sc.view_settings.view_transform = 'Raw'; r.filter_size = .01
        for i in range(TURN): shot(f'{k}-id-{i:02d}', 90 + 360 * i / TURN)
        sc.view_settings.view_transform = 'Standard'; r.filter_size = 1.5
