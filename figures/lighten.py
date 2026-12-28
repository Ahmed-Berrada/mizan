"""Fewer triangles for faster renders, one muscle at a time so colours stay sharp: lighten.py <data dir> <keep ratio>"""
import sys, bpy, numpy as np
D, R = sys.argv[1], float(sys.argv[2]); d = np.load(D + '/body.npz'); V, F, A, K, S = d['V'], d['F'], d['A'], d['K'], d['SARM']; out = [[], [], [], [], []]; off = 0
key = (A[F[:, 0]] + 2) * 100 + K[F[:, 0]] * 2 + S[F[:, 0]]
for k in np.unique(key):
    f = F[key == k]; u, inv = np.unique(f, return_inverse=True); t = inv.reshape(-1, 3); me = bpy.data.meshes.new('m'); me.from_pydata(V[u].tolist(), [], t.tolist()); o = bpy.data.objects.new('m', me); bpy.context.scene.collection.objects.link(o)
    # The skin (face, hands, feet) keeps every detail; only the dense muscles are thinned.
    if A[f[0, 0]] >= 0 and len(t) > 3000: m = o.modifiers.new('d', 'DECIMATE'); m.ratio = R
    e = o.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh(); e.calc_loop_triangles(); v = np.empty(len(e.vertices) * 3, 'f'); e.vertices.foreach_get('co', v); q = np.empty(len(e.loop_triangles) * 3, 'i'); e.loop_triangles.foreach_get('vertices', q)
    n = len(e.vertices); out[0].append(v.reshape(-1, 3)); out[1].append(q.reshape(-1, 3) + off); out[2].append(np.full(n, A[f[0, 0]])); out[3].append(np.full(n, K[f[0, 0]])); out[4].append(np.full(n, S[f[0, 0]])); off += n; bpy.data.objects.remove(o)
np.savez(D + '/body-light.npz', V=np.concatenate(out[0]), F=np.concatenate(out[1]), A=np.concatenate(out[2]), K=np.concatenate(out[3]), SARM=np.concatenate(out[4]), names=d['names']); print(len(V), '->', off, 'skin', int((A < 0).sum()))
