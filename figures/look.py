"""How Milon looks: his colours, his face, and the body that render.py poses."""
import numpy as np
from pose import Body, HIP, NK, n, rot, ss
hx = lambda h: np.array([int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]); lin = lambda c: np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)
LOOKS = {
    # calm natural skin, greyed so that it sits in the cold palette
    'natural': dict(skin='#b1998c', deep='#8d7468', lip='#9d7168', hair='#1b1f29', brow='#20232c', white='#cfd6dc', iris='#4f86a6', rim='#1c3243'),
    # cold porcelain, close to the app's own blues
    'porcelain': dict(skin='#9fb1c4', deep='#71869d', lip='#8597ad', hair='#141c2b', brow='#1a2434', white='#eef5fa', iris='#3fb4de', rim='#0f2c40'),
}
EYE = np.array([.0315, -.0594, 1.592])

HEIGHT = 1.71  # of the model, without the hair
G = lambda u, c, w: np.exp(-((u - c) / w) ** 2)

class Milon(Body):
    def __init__(s, path, look='natural'):
        d = np.load(path); s.P = d['P']; super().__init__(path); s.look = LOOKS[look]; s.span = s.span | (s.P == 0) & ~s.arm; s.aw = d['W'].astype(float); s.soft = d['VS'] - d['V']
        s.lid, s.gaze = 0., np.eye(3); s._face(); s.V0 = s.V.copy(); s._fold(); s._back()
    def _back(s):
        """Two muscles of the back lie under flat ones. As for the abs, the place where they work is theirs."""
        x, y, z = np.abs(s.V[:, 0]), s.V[:, 1], s.V[:, 2]; i = s.names.index; trap, lat = [(s.A == i(k)) & (y > .02) for k in ('trapezius', 'lats')]
        s.A = np.where((trap | lat & (z > 1.215 + .55 * np.maximum(0, x - .03))) & (z < 1.375), i('upper-back'), np.where(lat & (z < 1.10) & (x < np.interp(z, [.92, 1.0, 1.10], [.03, .055, .040])), i('lower-back'), s.A))
    def _clean(s): pass  # already joined in the middle
    def _face(s):
        """A slight smile."""
        V = s.V; x, y, z = np.abs(V[:, 0]), V[:, 1], V[:, 2]
        w = (s.P == 1) * G(x, .027, .014) * G(z, 1.536, .013) * (y < -.05); V[:, 2] += .0026 * w; V[:, 0] += np.sign(V[:, 0]) * .0012 * w; V[:, 1] += .0008 * w
    def _fold(s):
        """The skin between arm and trunk, which has to slide when the arm rises."""
        w = np.minimum(1, 5 * s.aw * (1 - s.aw)) * (s.P == 0); k = w > .02; e = np.concatenate([s.F[:, [0, 1]], s.F[:, [1, 2]], s.F[:, [2, 0]]]); e = np.unique(np.sort(e[k[e].any(1)], 1), axis=0); a, b = np.concatenate([e, e[:, ::-1]]).T; q = k[a]; a, b = a[q], b[q]
        i = np.where(k)[0]; to = np.zeros(len(w), int); to[i] = np.arange(len(i)); s.fold = i, to[a], b, np.bincount(to[a], minlength=len(i)), w[i, None]
    def slide(s, O, n=80):
        i, a, b, c, w = s.fold
        for _ in range(n): O[i] += w * (np.stack([np.bincount(a, O[b, q], len(i)) for q in range(3)], 1) / c[:, None] - O[i])
        return O
    # ---------------------------------------------------------------- build
    def shape(s, m, f):
        """m: muscle (0 = the model, 1 = a lot more), f: fat, mostly on the belly and hips."""
        V = s.V0; q = np.where(V[:, 0] >= 0, 1, -1); x, y, z = np.abs(V[:, 0]), V[:, 1], V[:, 2]; a = s.aw; d = np.zeros((3, len(V)))
        leg = ss(.94, .80, z); axis = lambda *zs: [np.interp(z, (.085, .43, .87), zs[k]) for k in (0, 1)]; lx, ly = axis((.075, .078, .082), (.04, .03, .008)); thigh, calf = ss(.44, .62, z), G(z, .31, .10)
        k = leg * (m * (.115 * thigh + .09 * calf) + f * (.17 * ss(.46, .78, z) + .09 * calf + .05 * ss(.12, .3, z))) * (1 - ss(.66, .80, z) * (1 - ss(0, .05, x))); d[0] += k * (x - lx); d[1] += k * (y - ly)
        t = 1 - leg; front, back = ss(.03, -.05, y), ss(.0, .08, y); low = z < 1.45
        d[0] += t * x * (m * (.095 * G(z, 1.29, .13) + .045 * low) + f * .05 * low); d[1] += t * (y - .03) * low * (.055 * m + .06 * f)
        d[1] += -m * .011 * front * G(z, 1.275, .065) * G(x, .075, .06) + m * back * (.010 * G(z, 1.28, .12) + .007 * G(z, .90, .08) * G(x, .075, .06))
        d[2] += m * .012 * G(z, 1.435, .045) * G(x, .075, .045)
        d[1] += f * (-.040 * front * G(z, 1.05, .14) * G(x, 0, .14) - .010 * front * G(z, 1.235, .06) * G(x, .08, .06) + .010 * back * G(z, 1.02, .14) + .010 * back * G(z, .90, .09))
        d[0] += f * ss(.03, .13, x) * (.026 * G(z, 1.05, .11) + .014 * G(z, .91, .08))
        nk = G(z, 1.455, .045); d[0] += x * nk * (.10 * m + .14 * f); d[1] += (y - .03) * nk * (.06 * m + .12 * f)
        d[0] += f * .10 * x * G(z, 1.515, .035); d[2] -= f * .006 * G(z, 1.485, .015) * front  # fuller cheeks and jaw
        S, E, W = (np.array(v) for v in ((.168, .025, 1.385), (.223, .035, 1.095), (.262, -.018, .862))); p = np.stack([x, y, z], 1)
        near = lambda A, B: A + np.clip((p - A) @ (B - A) / ((B - A) @ (B - A)), 0, 1)[:, None] * (B - A); c1, c2 = near(S, E), near(E, W); c = np.where((((p - c1) ** 2).sum(1) < ((p - c2) ** 2).sum(1))[:, None], c1, c2)
        k = m * (.12 * G(z, 1.37, .07) + .16 * G(z, 1.22, .10) + .09 * G(z, 1.02, .08)) + f * (.16 * G(z, 1.26, .13) + .10 * G(z, 1.02, .09)); r = (p - c) * k[:, None]; r[:, 0] += .150 * (.14 * m + .05 * f)
        d = d.T * (1 - a[:, None]) + r * a[:, None]; d[:, 0] = np.maximum(d[:, 0], np.minimum(x, .0015) - x) * q  # never past the middle
        s.V = V + d + s.soft * (min(1, .9 * f) - .15 * max(0, m) * (1 - min(1, f)))
    def bmi(s):  # from the volume, at the density of a whole body
        ok = (s.P == 0) | (s.P == 1); f = s.F[ok[s.F].all(1)]; V = s.V; return abs(np.einsum('ij,ij->', V[f[:, 0]], np.cross(V[f[:, 1]], V[f[:, 2]])) / 6) * 1010 / HEIGHT ** 2
    def waist(s):  # around the navel, as a share of the height
        V = s.V; k = (np.abs(V[:, 2] - 1.04) < .004) & (s.P == 0) & (s.aw < .3); p = V[k, :2] - [0, .03]; a = np.arctan2(p[:, 1], p[:, 0]); r = np.hypot(*p.T); g = np.linspace(-np.pi, np.pi, 73)
        q = np.array([r[(a >= lo) & (a < hi)].mean() for lo, hi in zip(g, g[1:])]); c = (g[1:] + g[:-1]) / 2; e = np.stack([q * np.cos(c), q * np.sin(c)], 1); return np.linalg.norm(e - np.roll(e, 1, 0), axis=1).sum() / HEIGHT
    def build(s, bmi, soft):
        """The body for a body mass index: mostly muscle, or (soft) mostly fat. Solved on the volume, so the weight is right."""
        if soft: g = lambda v: (-.35 + .07 * (bmi - 22), v); lo, hi = 0, 3
        else: g = lambda v: (v, np.clip(.10 + .05 * (bmi - 20), 0, 1)); lo, hi = -2, 3.5
        for _ in range(14):
            v = (lo + hi) / 2; s.shape(*g(v)); lo, hi = (v, hi) if s.bmi() < bmi else (lo, v)
        return g(v)
    # ---------------------------------------------------------------- posture
    def pose(s, root, P, bend=0, head=0, arms=None, legs=None):
        """Same joints as the base body; the head stays rigid when the shoulders rise, and the lids close."""
        V = s.V; m = s.P == 6
        if m.any():
            s.V = V.copy()
            for q in (1, -1): k = m & (V[:, 0] * q > 0); e = EYE * [q, 1, 1]; s.V[k] = (V[k] - e) @ rot((1, 0, 0), np.radians(44 * s.lid - 20)).T + e
        O = super().pose(root, P, bend, head, arms, legs); w = (ss(1.46, 1.50, V[:, 2]) * ~s.arm)[:, None]; O = O * (1 - w) + ((s.V - NK) @ (s.Rc @ rot((1, 0, 0), head) @ s.gaze).T + s.W(NK)) * w; s.V = V
        up = max((s.out[q][1][2] - s.out[q][0][2]) for q in (1, -1)) if arms else -1  # elbow above or near the shoulder
        return s.slide(O, int(90 * ss(-.24, -.05, up))) if up > -.24 else O
    def stand(s, t, wide=0.):
        """At rest, t from 0 to 1 is one seamless loop: two breaths, the weight from one leg to the other, the head, a blink."""
        w = np.sin(2 * np.pi * t); br = .5 - .5 * np.cos(4 * np.pi * t); root = rot((0, 1, 0), .012 * w); P = HIP + [.010 * w, 0, -.004]; s.frame(root, P)
        d = abs((t - .62 + .5) % 1 - .5); s.lid = float(np.clip(1.35 - d / .013, 0, 1)); s.gaze = rot((0, 0, 1), .05 * np.sin(2 * np.pi * t + .8)) @ rot((0, 1, 0), -.018 * w) @ rot((1, 0, 0), .012 * np.cos(4 * np.pi * t))
        def arm(q):
            u, f, p = n((.17 + wide, .02, -1)), n((.02 + wide * .5, -.16, -1)), n((-1., .1, 0)); S = s.W(np.array([.168 * q, .025, 1.385])) * [q, 1, 1]; p = n(p - f * (p @ f)); return dict(grip=S + u * .2953 + f * .3164 + p * .03, pole=(.5, 1, -.2), palm=p, dir=f, open=True)
        O = s.pose(root, P, 0, 0, arm, lambda q: dict(ankle=np.array([.105, .04, .085]), pole=(.15, -1, 0), out=.22)); z, x = s.V[:, 2], s.V[:, 0]; a = s.aw
        rib = ss(1.02, 1.2, z) * ss(1.46, 1.34, z) * (1 - a); O[:, 2] += .007 * br * np.maximum(a, ss(1.0, 1.36, z)); O[:, 0] += .020 * br * rib * x; O[:, 1] -= .010 * br * rib * (s.V[:, 1] < .03) + .004 * br * G(z, 1.05, .1) * ss(.0, -.06, s.V[:, 1]) * (1 - a); return O
    # ---------------------------------------------------------------- colours
    def colours(s):
        """Natural colour of every point (linear light)."""
        c = {k: lin(hx(v)) for k, v in s.look.items()}; V = s.V; x, y, z = np.abs(V[:, 0]), V[:, 1], V[:, 2]; o = np.tile(c['skin'], (len(V), 1)); mix = lambda w, k: o.__setitem__(slice(None), o * (1 - w[:, None]) + c[k] * w[:, None])
        head = (s.P == 1) & (z > 1.45); face = head & (y < -.03)
        d = ((x / .0265) ** 2 + ((z - 1.5335) / .0100) ** 2); mix(.75 * face * ss(1.1, .6, d) * (y < -.075), 'lip')
        # the skull under the hair, with a soft hairline
        line = 1.664 - .055 * ss(.045, .078, x) - .055 * ss(.0, .05, y) - .02 * ss(.05, .1, y); mix(.92 * head * ss(-.004, .004, z - line) * ~((x > .070) & (z < 1.615) & (y < .03)), 'hair')
        k = s.P == 6; edge = ss(.055, .015, np.degrees(np.arcsin(np.clip((V[k, 2] - EYE[2]) / .0138, -1, 1))) / 80)[:, None]; o[k] = c['skin'] * (1 - edge) + c['brow'] * edge
        o[s.P == 2] = c['hair']; o[s.P == 3] = c['brow']; o[(s.P == 4) & (z > 1.5925)] = c['brow']; o[s.P == 3] = .85 * c['brow'] + .15 * c['skin']; o[(s.P == 4) & (z <= 1.5925)] = c['deep']
        e = s.P == 5; q = V[e] - EYE * np.stack([np.sign(V[e, 0]), np.ones(e.sum()), np.ones(e.sum())], 1); a = np.degrees(np.arccos(np.clip(-q[:, 1] / np.linalg.norm(q, axis=1), -1, 1)))
        t = lambda lo, hi: ss(lo, hi, a)[:, None]; k = np.array([.004] * 3); col = c['iris'] * 1.0; col = k * (1 - t(9, 11)) + col * t(9, 11); col = col * (1 - t(20, 23)) + c['rim'] * t(20, 23); o[e] = col * (1 - t(24, 26.5)) + c['white'] * t(24, 26.5)
        return o
    def slots(s): return np.select([s.P == 2, (s.P == 3) | (s.P == 4), s.P == 5, s.P == 6], [1, 1, 2, 4], 0)  # skin, hair, eyes, lids
