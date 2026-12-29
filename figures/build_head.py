"""Clean head, hands and feet, and the hair of the open model: build_head.py <data dir> (Blender's Python).
The model's skin is a double sheet with walls between regions, which draws dark seams (one down the face). Only what can be seen from outside is kept."""
import re, sys, bpy, numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
D = sys.argv[1]; bpy.ops.wm.open_mainfile(filepath=D + '/raw.blend', use_scripts=False)
hair = {}
for o in bpy.data.objects:
    k = next((k for k, r in dict(hair='^Hairs of head', brow='^Hairs of eyebrow', lash='^Eyelashes').items() if re.search(r, o.name)), None)
    if o.type != 'MESH' or o['tag'] != 'S' or not k: continue
    m = o.data; v = np.empty(len(m.vertices) * 3, 'f'); m.vertices.foreach_get('co', v); M = np.array(o.matrix_world); v = v.reshape(-1, 3) @ M[:3, :3].T + M[:3, 3]
    m.calc_loop_triangles(); t = np.empty(len(m.loop_triangles) * 3, 'i'); m.loop_triangles.foreach_get('vertices', t); hair.setdefault(k, []).append((v, t.reshape(-1, 3)))
d = np.load(D + '/body-light.npz'); V, F, K, S = d['V'].astype(float), d['F'], d['K'], d['SARM']
# in the packed body the hair is welded to the skin: take it out again, and the plain eyeballs with it
cell = lambda p: {tuple(q) for q in np.round(p / 4e-4).astype(int)}
hv = hair['hair'][0][0].copy(); near = cell(hv); hv[np.abs(hv[:, 0]) < .0016, 0] = 0; near |= cell(hv); q = np.round(V / 4e-4).astype(int); ishair = np.zeros(len(V), bool)
for i in np.where((K == 1) & (V[:, 2] > 1.5))[0]: ishair[i] = any((q[i][0] + a, q[i][1] + b, q[i][2] + c) in near for a in (-1, 0, 1) for b in (-1, 0, 1) for c in (-1, 0, 1))
eye = np.array([.0315, -.060, 1.592]); ball = np.linalg.norm(np.stack([np.abs(V[:, 0]), V[:, 1], V[:, 2]], 1) - eye, axis=1) < .0122
skin = F[(K[F] == 1).all(1) & ~ishair[F].all(1) & ~ball[F].all(1)]
u, v = np.meshgrid(np.linspace(0, 2 * np.pi, 13), np.linspace(0, np.pi, 9)); s = np.stack([np.cos(u) * np.sin(v), np.sin(u) * np.sin(v), np.cos(v)], -1).reshape(-1, 3) * .0135
st = np.array([[i * 13 + j, i * 13 + j + 1, i * 13 + 14 + j] for i in range(8) for j in range(12)] + [[i * 13 + j, i * 13 + 14 + j, i * 13 + 13 + j] for i in range(8) for j in range(12)])
P = [V, s + eye, s + eye * [-1, 1, 1], np.array([[-.3, -.3, 1.45], [.3, -.3, 1.45], [.3, .3, 1.45], [-.3, .3, 1.45]])]; T = [F[~ishair[F].all(1) & ~ball[F].all(1)], st + len(V), st + len(V) + len(s)]
bvh = BVHTree.FromPolygons([Vector(p) for p in np.concatenate(P)], np.concatenate(T).tolist())
a, b, c = V[skin[:, 0]], V[skin[:, 1]], V[skin[:, 2]]; nf = np.cross(b - a, c - a); nf /= np.linalg.norm(nf, axis=1, keepdims=True) + 1e-12; mid = (a + b + c) / 3
r = np.random.default_rng(0).normal(size=(72, 3)); r /= np.linalg.norm(r, axis=1, keepdims=True); seen = np.zeros((len(skin), 2), int)
for i, (p, n) in enumerate(zip(mid, nf)):
    for x in r:
        w = x @ n
        if abs(w) > .08 and bvh.ray_cast(Vector(p + n * np.sign(w) * 2e-4), Vector(x), 3.)[0] is None: seen[i, int(w > 0)] += 1
wall = (np.abs(V[skin][..., 0]) < 2e-4).all(1); flip = seen[:, 0] > seen[:, 1]; skin[flip] = skin[flip][:, ::-1]; keep = (seen.max(1) >= 1) & ~wall; f = skin[keep]  # the mirrored half was inside out
u, inv = np.unique(f, return_inverse=True)
out = dict(V=V[u], F=inv.reshape(-1, 3), S=S[u]); print('skin', len(skin), '->', len(f), 'hair', int(ishair.sum()))
for k, L in hair.items():
    n = np.cumsum([0] + [len(v) for v, _ in L]); out['V_' + k] = np.concatenate([v for v, _ in L]); out['F_' + k] = np.concatenate([t + o for (_, t), o in zip(L, n)])
np.savez(D + '/head.npz', **out)
