"""One continuous skin over the muscles, joined to the clean head, hands and feet: build_skin.py <data dir>
Reads body.npz and head.npz, writes body-milon.npz. Each point of the skin keeps the name of the muscle beneath it.
Run with: uv run --with numpy --with scipy --with scikit-image python figures/build_skin.py <data dir>"""
import sys, numpy as np
from scipy import ndimage as nd, sparse as sp
from scipy.spatial import cKDTree
from skimage.measure import marching_cubes
D = sys.argv[1]; d = np.load(D + '/body.npz'); hd = np.load(D + '/head.npz'); V, F, A, K, names = d['V'].astype(float), d['F'], d['A'], d['K'], list(d['names'])
ss = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((np.asarray(x) - a) / (b - a), 0, 1))
x, z = np.abs(V[:, 0]), V[:, 2]; g = .0115 * ss(.93, .97, z) * ss(1.50, 1.46, z); m = (x < .05) & (K == 0)  # the two halves meet in the middle
V[m, 0] = np.sign(V[m, 0]) * np.maximum(0, .05 * (x[m] - g[m]) / (.05 - g[m]))
ARM = np.isin(A, [names.index(k) for k in ('deltoids', 'triceps', 'biceps', 'forearm', 'arm')])
HV, HF, HS = hd['V'].astype(float), hd['F'], hd['S']
h = .0030; lo = np.array([-.36, -.17, -.02]); hi = np.array([.36, .20, 1.60]); n = np.ceil((hi - lo) / h).astype(int); rng = np.random.default_rng(1)
def grid(*meshes):
    O = np.zeros(n, bool)
    for v, f in meshes:
        t = v[f]; ar = np.linalg.norm(np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0]), axis=1) / 2; q = np.repeat(np.arange(len(t)), np.ceil(ar / h ** 2 * 5).astype(int) + 1)
        a, b = rng.random((2, len(q))); s = a + b > 1; a[s], b[s] = 1 - a[s], 1 - b[s]; p = t[q, 0] + a[:, None] * (t[q, 1] - t[q, 0]) + b[:, None] * (t[q, 2] - t[q, 0])
        i = ((p - lo) / h).astype(int); O[tuple(i[((i >= 0) & (i < n)).all(1)].T)] = 1
    return O
def close(O, r):
    e = nd.distance_transform_edt(~O) <= r / h; e = np.stack([nd.binary_fill_holes(e[..., k]) for k in range(e.shape[2])], 2); return nd.distance_transform_edt(e) > r / h
def signed(C): return (nd.distance_transform_edt(~C) - nd.distance_transform_edt(C)).astype('f') * h
arm = signed(close(grid((V, F[(K[F[:, 0]] == 0) & ARM[F[:, 0]]]), (HV, HF[HS[HF].all(1)])), .008)); print('arms')
trunk = signed(close(grid((V, F[(K[F[:, 0]] != 1) & ~ARM[F[:, 0]]]), (HV, HF[~HS[HF].any(1)])), .009)); print('trunk')
S = np.minimum(arm, trunk); c0 = int((1.31 - lo[2]) / h); S[..., c0:] = np.minimum(S[..., c0:], signed(close(S[..., c0:] < 0, .010)))  # no holes behind the armpit
c1 = int((.26 - lo[2]) / h); S[..., :c1] = np.minimum(S[..., :c1], signed(close(S[..., :c1] < 0, .024)))  # nor pits above the ankles
S = nd.gaussian_filter(S, 1.3); v, f, _, _ = marching_cubes(S, .0008, spacing=(h,) * 3); f = f[:, ::-1]
i = np.clip((v / h).astype(int), 0, n - 1); isarm = arm[tuple(i.T)] < trunk[tuple(i.T)]; v = v + lo + h / 2; print('surface', len(v))
# keep the big piece only
G = sp.coo_matrix((np.ones(len(f) * 3), (f[:, [0, 1, 2]].ravel(), f[:, [1, 2, 0]].ravel())), (len(v),) * 2).tocsr(); G = ((G + G.T) > 0).astype('f'); _, lab = sp.csgraph.connected_components(G); big = lab == np.bincount(lab).argmax()
jaw = lambda p: p[:, 2] - .45 * (p[:, 1] + .045)  # height along a slope that runs under the jaw and into the hair
hand = isarm & (np.abs(v[:, 0]) > .19); f = f[big[f].all(1)]
# muscle beneath each point, borders tidied by a vote among neighbours
mu = np.unique(F[K[F[:, 0]] == 0]); mu = mu[A[mu] >= 0]; dm, jm = cKDTree(V[mu]).query(v); a = np.where(dm < .013, A[mu][jm], -1)
Q = G + sp.identity(len(v), format='csr', dtype='f'); M = sp.diags(1 / np.maximum(np.asarray(Q.sum(1)).ravel(), 1)) @ Q; near = np.eye(len(names) + 1, dtype='f')[a + 1]
for _ in range(30): near = M @ near  # blurred, then the strongest: straight borders, no comb
a = np.argmax(near, 1) - 1
e = G.tocoo(); q = a[e.row] == a[e.col]; _, isle = sp.csgraph.connected_components(sp.coo_matrix((e.data[q], (e.row[q], e.col[q])), G.shape)); small = np.bincount(isle)[isle] < 500
for _ in range(60):  # islands take the name of what surrounds them
    if not small.any(): break
    c = Q[small] @ (np.eye(len(names) + 1, dtype='f')[a + 1] * ~small[:, None]); k = np.where(small)[0]; got = c.max(1) > 0; a[k[got]] = np.argmax(c[got], 1) - 1; small[k[got]] = False
s = v.copy(); W = sp.diags(1 / np.maximum(np.asarray(Q.sum(1)).ravel(), 1)) @ Q
for w in (.6, -.62) * 16: s = s + w * (W @ s - s)
nub = np.exp(-(((np.abs(s[:, 0]) - .150) / .03) ** 2 + ((s[:, 2] - 1.355) / .035) ** 2)) * ss(.03, .06, s[:, 1]); nub = np.minimum(1, 1.6 * nub)[:, None]
for _ in range(250): s = s + nub * (W @ s - s)  # a torn muscle end at the back of the shoulder
v = s  # without the steps of the grid
if np.einsum('ij,ij->', v[f[:, 0]], np.cross(v[f[:, 1]], v[f[:, 2]])) < 0: f = f[:, ::-1]
# Head, hands and feet come from the model, cut along a plane; the skin is brought to the very outline of each cut.
def crossing(v, f, c):  # points where the edges cross c = 0
    e = np.unique(np.sort(np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]]), 1), axis=0); e = e[(c[e[:, 0]] > 0) != (c[e[:, 1]] > 0)]; t = (c[e[:, 0]] / (c[e[:, 0]] - c[e[:, 1]]))[:, None]; return v[e[:, 0]] * (1 - t) + v[e[:, 1]] * t
def outline(p, m, N=72):  # radius for each direction around m
    a, r = np.arctan2(p[:, 1] - m[1], p[:, 0] - m[0]), np.hypot(p[:, 0] - m[0], p[:, 1] - m[1]); b = np.floor((a + np.pi) / (2 * np.pi) * N).astype(int) % N; o = np.full(N, np.nan); g = np.arange(N)
    for k in np.unique(b): o[k] = r[b == k].max()
    ok = ~np.isnan(o); o = np.interp(g, np.concatenate([g[ok] - N, g[ok], g[ok] + N]), np.tile(o[ok], 3))
    for _ in range(3 if N < 100 else 1): o = .5 * o + .25 * (np.roll(o, 1) + np.roll(o, -1))
    return lambda q: np.interp((np.arctan2(q[:, 1] - m[1], q[:, 0] - m[0]) + np.pi) / (2 * np.pi) * N - .5, np.arange(-1, N + 1), np.concatenate([o[-1:], o, o[:1]]))
def clip(v, f, c, attr):  # keeps what lies on the side c > 0, cutting the triangles in the way
    pos = c > 0; k = pos[f].sum(1); new, at, tri = [], [], [f[k == 3]]; n0 = len(v)
    def mid(a, b): t = c[a] / (c[a] - c[b]); new.append(v[a] * (1 - t) + v[b] * t); at.append(attr[a]); return n0 + len(new) - 1
    for t in f[(k == 1) | (k == 2)]:
        q = [x for a, b in zip(t, np.roll(t, -1)) for x in ([a] if pos[a] else []) + ([mid(a, b)] if pos[a] != pos[b] else [])]; tri.append(np.array([[q[0], q[r], q[r + 1]] for r in range(1, len(q) - 1)]))
    return np.concatenate([v, *([np.array(new)] if new else [])]), np.concatenate(tri), np.concatenate([attr, np.array(at, attr.dtype)])
def patch(f):  # closes small holes
    e = np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]]); have = {tuple(x) for x in e}; nx = {b: a for a, b in have if (b, a) not in have}; add = []
    while nx:
        a, b = nx.popitem(); loop = [a, b]
        while loop[-1] in nx: loop.append(nx.pop(loop[-1]))
        if loop[-1] == loop[0] and len(loop) <= 26: add += [[loop[0], loop[r], loop[r + 1]] for r in range(1, len(loop) - 2)]
    return np.concatenate([f, np.array(add)]) if add else f
_, part = sp.csgraph.connected_components(sp.coo_matrix((np.ones(2 * len(HF)), (HF[:, [0, 1]].ravel(), HF[:, [1, 2]].ravel())), (len(HV),) * 2)); HF = patch(HF[np.bincount(part)[part[HF[:, 0]]] > 150]); pieces, drop = [], np.zeros(len(v), bool)
for name, side in (('neck', 0), ('hand', 1), ('hand', -1), ('foot', 1), ('foot', -1)):
    if name == 'neck': co, mine, hers, fall = lambda p: jaw(p) - 1.487, ~isarm, ~HS & (HV[:, 2] > 1.40), .045
    elif name == 'hand': co, mine, hers, fall = lambda p: .857 - p[:, 2], hand & (v[:, 0] * side > 0), HS & (HV[:, 0] * side > .19), .035
    else: co, mine, hers, fall = lambda p: .078 - p[:, 2], ~isarm & (v[:, 0] * side > 0), ~HS & (HV[:, 0] * side > 0) & (HV[:, 2] < .4), .035
    hc = co(HV); hf = HF[hers[HF].all(1)]; hp = crossing(HV, hf, hc); m = (hp.min(0) + hp.max(0)) / 2
    for N in (72, 144, 144):
        c = co(v); vp = crossing(v, f[mine[f].all(1)], c); rh, rv = outline(hp, m, N), outline(vp, m, N); w = np.where(mine, ss(-fall if N == 72 else -.02, -.001, c), 0); gap = np.abs(rh(vp) - np.hypot(*(vp - m)[:, :2].T))
        u = v[:, :2] - m[:2]; u /= np.linalg.norm(u, axis=1, keepdims=True) + 1e-9; k = w > 0; v[k, :2] += (u * (w * (rh(v) - rv(v)))[:, None])[k]
    print(name, side, 'left at the cut, mm', round(1000 * np.quantile(gap, .95), 2)); c = co(v); v[k, :2] -= (u * ((.001 if name == 'neck' else .002) * np.clip((c - .0005) / .004, 0, 1))[:, None])[k]; drop |= mine & (c > (.016 if name == 'neck' else .004))
    pieces.append(clip(HV, hf, hc + .002, HS))
f = f[~drop[f].any(1)]
# for the builds: a version without relief, and a soft border between arm and trunk
vs = v.copy()
for _ in range(50): vs = W @ vs
vs = v + (vs - v) * (1 - np.maximum.reduce([ss(1.41, 1.45, v[:, 2]) * ~isarm, ss(.94, .89, v[:, 2]) * hand, ss(.16, .115, v[:, 2]) * ~isarm]))[:, None]
aw = isarm.astype('f')
for _ in range(110): aw = W @ aw
# parts: 0 body, 1 head hands feet, 2 hair, 3 brows, 4 lashes, 5 eyes, 6 eyelids
off, out = 0, {k: [] for k in ('V', 'F', 'A', 'K', 'S', 'P', 'W', 'VS')}
def add(v, f, a, k, s, p, w=0., vs=None):
    global off; u, inv = np.unique(f, return_inverse=True); c = lambda y: np.broadcast_to(y, len(v))[u]
    for key, y in zip(('V', 'A', 'K', 'S', 'P', 'W', 'VS'), (v[u], c(a), c(k), c(s), c(p), c(w), (v if vs is None else vs)[u])): out[key].append(y)
    out['F'].append(inv.reshape(-1, 3) + off); off += len(u)
add(v, f, a, np.where(isarm | (v[:, 2] > 1.0), 1, 2), isarm, 0, aw, vs); [add(pv, pf, -1, 1, ps, 1, ps * 1.) for pv, pf, ps in pieces]
for p, k in enumerate(('hair', 'brow', 'lash')): add(hd['V_' + k], hd['F_' + k], -1, 1, False, p + 2)
def cap(c, r, a0, a1, axis, na=48, nb=40):  # piece of sphere around an axis, from angle a0 to a1
    u, w = np.meshgrid(np.linspace(0, 2 * np.pi, nb, endpoint=False), np.linspace(a0, a1, na)); e = np.stack([np.sin(w) * np.cos(u), -np.cos(w), np.sin(w) * np.sin(u)], -1).reshape(-1, 3) * r + c
    return e, np.array([q for i in range(na - 1) for j in range(nb) for q in ([i * nb + j, i * nb + (j + 1) % nb, (i + 1) * nb + j], [i * nb + (j + 1) % nb, (i + 1) * nb + (j + 1) % nb, (i + 1) * nb + j])])
e, t = cap(np.zeros(3), 1., 1e-3, np.pi - 1e-3, 1); add(e * [.007, .004, .004] + [0, -.0915, 1.5335], t, -1, 1, False, 1)  # behind a gap between the lips
for q in (1, -1): e, t = cap(np.array([q * .0315, -.0594, 1.592]), .0130, 1e-3, np.pi - 1e-3, 1); add(e, t, -1, 1, False, 5)
u, w = np.meshgrid(np.radians(np.linspace(-66, 66, 40)), np.radians(np.linspace(0, 80, 40))); lid = np.stack([np.sin(u) * np.cos(w), -np.cos(u) * np.cos(w), np.sin(w)], -1).reshape(-1, 3) * .0138; t = np.array([t for i in range(39) for j in range(39) for t in ([i * 40 + j, i * 40 + j + 1, i * 40 + j + 40], [i * 40 + j + 1, i * 40 + j + 41, i * 40 + j + 40])])
for q in (1, -1): add(lid + [q * .0315, -.0594, 1.592], t, -1, 1, False, 6)  # upper lids, turned by look.py to blink
o = {k: np.concatenate(y) for k, y in out.items()}
np.savez(D + '/body-milon.npz', V=o['V'].astype('f'), F=o['F'], A=o['A'], K=o['K'], SARM=o['S'], P=o['P'], W=o['W'].astype('f'), VS=o['VS'].astype('f'), names=d['names']); print(len(o['V']), len(o['F']))
