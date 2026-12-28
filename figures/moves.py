"""Every movement, as a pose for t in [0, 1] plus its equipment. x = out to the side, -y = front, z = up (metres)."""
import numpy as np
from pose import J, R_, mix, n, rot
S0 = np.array(J['S']); L1, L2 = .2953, .2384 + .078; T1, T2 = .4416, .3452
sin, cos = lambda d: np.sin(np.radians(d)), lambda d: np.cos(np.radians(d))
lerp = lambda a, b, t: a + (b - a) * t
IN = (-1, 0, 0); FRONT = (0, -1, 0); BACK = (0, 1, 0)

class Gear(list):
    def cyl(s, p, q, r): s.append(('cyl', p, q, r))
    def pad(s, p, q, w=.27, k=.05): s.append(('pad', p, q, w, k))
    def bar(s, y, z, plates=True, half=.95):
        s.cyl((-half, y, z), (half, y, z), .013)
        if plates:
            for q in (1, -1): s.cyl((q*.68, y, z), (q*.72, y, z), .20); s.cyl((q*.725, y, z), (q*.75, y, z), .16)
    def bench(s, a, c, w=.27):
        s.pad(a, c, w); a, c = np.array(a, float), np.array(c, float)
        for y in (a[1] + .12, c[1] - .12):
            z = a[2] + (c[2] - a[2]) * (y - a[1]) / (c[1] - a[1]) if abs(c[1] - a[1]) > .05 else min(a[2], c[2])
            s.cyl((0, y, .02), (0, y, z - .02), .022); s.cyl((-.2, y, .02), (.2, y, .02), .02)
    def seat(s, y=0, back=None, z=.425):
        s.pad((0, y - .22, z), (0, y + .13, z), .32); s.cyl((0, y, .02), (0, y, z), .03); s.cyl((-.2, y, .02), (.2, y, .02), .02)
        if back: s.pad(back[0], back[1], .27)
    def cable(s, p, q, post=True):
        s.cyl(p, q, .005); q = np.array(q, float); s.cyl(q - [.015, 0, 0], q + [.015, 0, 0], .05)
        if post: s.cyl((q[0], q[1] - .07 if q[1] < 0 else q[1] + .07, 0), (q[0], q[1] - .07 if q[1] < 0 else q[1] + .07, max(2.05, q[2])), .025)

class Move:
    """Body + posture of the moment; `arm`/`leg` take joint directions, `reach`/`foot` take targets."""
    def __init__(m, b, th=0, P=(0, .008, .866), bend=0, head=0): m.b, m.th, m.P, m.bend, m.head, m.g = b, th, np.array(P, float), bend, head, Gear(); m.A, m.L = {}, {}; m.stand(); b.frame(R_(th), m.P, bend); m.W = b.W; m.S = b.W(S0)
    def both(m, f, d, sides): [d.__setitem__(s, f) for s in sides]
    def reach(m, grip, pole=(.7, .2, -.6), palm=FRONT, sides=(1, -1), **k): m.both(dict(grip=np.array(grip, float), pole=pole, palm=palm, **k), m.A, sides)
    def arm(m, u, f, palm, sides=(1, -1), pole=None, **k):
        u, f, p = n(u), n(f), np.array(palm, float); p = n(p - f * (p @ f)); q = m.S + u * L1 + f * L2 + p * .03
        m.reach(q, u if pole is None else pole, palm, sides, dir=f, **k)
    def hang(m, sides=(1, -1)): m.arm((.16, .0, -1), (.05, -.10, -1), IN, sides, pole=(.4, 1, -.2), open=True)
    def foot(m, ankle, pole=(.15, -1, 0), sides=(1, -1), **k): m.both(dict(ankle=np.array(ankle, float), pole=pole, **k), m.L, sides)
    def leg(m, u, f, sides=(1, -1), pole=None, free=0., **k):
        u, f = n(u), n(f); H = m.b.H(1); m.foot(H + u * T1 + f * T2, (u if pole is None else pole), sides, free=free, **k)
    def stand(m, x=.11): m.foot((x, .04, .085))
    def sit(m, x=.17): m.foot((x, -.42, .085), (.2, -1, .8), out=.2)
    def knee_up(m): m.leg((.08, .12, -1), (0, .75, -.6), pole=(0, -1, 0), free=.5)
    def dumbbells(m, sides=(1, -1), size=1.):
        def f(o):
            for s in sides:
                c, a = o[s][3], np.cross(o[s][5], o[s][6]); m.g.cyl(c - a*.075, c + a*.075, .014)
                for q in (1, -1): m.g.cyl(c + a*q*.07, c + a*q*(.07 + .085*size), .058*size)
        m.after = f
    after = staticmethod(lambda o: None)
    def go(m):
        if not m.A: m.hang()
        V = m.b.pose(R_(m.th), m.P, m.bend, m.head, lambda s: m.A[s], lambda s: m.L[s]); m.after(m.b.out); return V, m.g
    def barbell(m, plates=True, half=.95):
        g = m.A[1]['grip']; m.g.bar(g[1], g[2], plates, half); return g

M, CAM, LV, CLOCK = {}, {}, {}, {}
def move(cam, lv, clock=None):
    def d(f): k = f.__name__; M[k], CAM[k], LV[k] = f, cam, lv; CLOCK[k] = clock; return f
    return d
FLOOR = (36, 18, (0, .10, .65), 2.42)
C = lambda az=42, el=10, look=(0, 0, .92), sc=2.55: (az, el, look, sc)

# ---------------------------------------------------------------- chest
def lying(b, inc, head=0):
    th, P, W = {'flat': (-90, (0, 0, .545), None), 'incline': (-58, (0, 0, .56), None), 'decline': (-104, (0, 0, .66), None)}[inc]
    m = Move(b, th, P, head=head); m.foot((.21, -.33, .085), (.25, -.5, 1), out=.25)
    if inc == 'decline': m.foot((.13, -.52, .33), (.1, -.4, 1), out=.1, pitch=-.3)
    a, c = m.W((0, .125, .80 if inc != 'incline' else .92)), m.W((0, .125, 1.66)); m.g.bench(a, c)
    if inc == 'incline': m.g.pad((0, -.24, .425), (0, .10, .425), .30)
    if inc == 'decline': m.g.cyl((-.22, -.46, .42), (.22, -.46, .42), .045); m.g.cyl((0, -.46, .0), (0, -.46, .42), .022)
    return m
def press(b, t, inc, lo, x=.12, dy=-.015):
    m = lying(b, inc, .12 if inc == 'incline' else 0); lo = m.W(lo); hi = m.S + np.array([x, dy, .608]); g = mix(lo, hi, t); g[1] = lo[1] + (hi[1] - lo[1]) * t ** 1.6
    m.reach(g, (.75, -.55, -.6)); return m
@move(FLOOR, dict(chest=3, triceps=2, deltoids=2))
def bench(b, t): m = press(b, t, 'flat', (.30, -.150, 1.235)); m.barbell(); return m
@move((36, 15, (0, .06, .77), 2.58), dict(chest=3, deltoids=3, triceps=2))
def incline(b, t): m = press(b, t, 'incline', (.30, -.150, 1.30)); m.barbell(); return m
@move((36, 18, (0, .10, .68), 2.5), dict(chest=3, triceps=2, deltoids=1))
def decline(b, t): m = press(b, t, 'decline', (.30, -.150, 1.20)); m.barbell(); return m
@move((40, 12, (0, .10, .68), 2.42), dict(chest=2, triceps=3, deltoids=2))
def close_bench(b, t): m = press(b, t, 'flat', (.20, -.150, 1.20), .02); m.A[1]['pole'] = (.35, -.7, -.6); m.barbell(); return m
@move((36, 16, (0, .08, .72), 2.3), dict(chest=3, triceps=2, deltoids=2))
def db_bench(b, t): m = press(b, t, 'flat', (.33, -.12, 1.27), -.03, -.01); m.dumbbells(); return m
@move((36, 14, (0, .06, .80), 2.4), dict(chest=3, deltoids=3, triceps=2))
def db_incline(b, t): m = press(b, t, 'incline', (.33, -.12, 1.32), -.03, -.01); m.dumbbells(); return m
@move((52, 16, (0, .08, .70), 2.3), dict(chest=3, deltoids=1))
def fly(b, t):
    m = lying(b, 'flat'); a = lerp(82, 8, t); m.arm((sin(a), -.12, cos(a)), (sin(a - 24), -.05, cos(a - 24)), (-cos(a - 24), 0, sin(a - 24)), pole=(.6, -.1, -1)); m.dumbbells(); return m
def deck(b, t, a, f, th=0):
    m = Move(b, th, (0, 0, .55)); m.sit(); m.arm((sin(a), -cos(a), -.04), (sin(a - f), -cos(a - f), 0), (-cos(a - f), -sin(a - f), 0), pole=(1, .3, -.3))
    def handles(o):
        for s in (1, -1): c = o[s][3]; m.g.cyl(c - [0, 0, .09], c + [0, 0, .09], .015); m.g.cyl(c + [0, 0, .09], (s*.10, .05, 1.62), .014)
        m.g.cyl((-.10, .05, 1.62), (.10, .05, 1.62), .03)
    m.after = handles; return m
@move(C(52, 14, (0, -.05, .85), 2.2), dict(chest=3, deltoids=1))
def pec_deck(b, t): m = deck(b, t, lerp(88, 12, t), 24); m.g.seat(0, ((0, .16, .55), (0, .16, 1.22))); m.g.cyl((0, .21, 0), (0, .21, 1.6), .03); return m
@move(C(-52, 14, (0, -.05, .85), 2.2), {'deltoids': 3, 'upper-back': 3, 'trapezius': 2})
def reverse_deck(b, t): m = deck(b, t, lerp(12, 92, t), 16); m.g.seat(0); m.g.pad((0, -.20, .85), (0, -.20, 1.18), .24); m.g.cyl((0, -.26, 0), (0, -.26, 1.1), .03); return m
@move(C(62, 8, (0, 0, 1.0), 2.75), dict(chest=3, deltoids=1))
def cable_fly(b, t):
    m = Move(b, 10, (0, .06, .855)); a = lerp(80, 6, t); m.foot((.10, -.12, .085), sides=(1,)); m.foot((.10, .26, .13), sides=(-1,), pitch=.35)
    m.arm((sin(a), -cos(a), -.45), (sin(a - 26), -cos(a - 26), -.40), (-cos(a - 26), -sin(a - 26), 0), pole=(1, .5, .2))
    def f(o):
        for s in (1, -1): c = o[s][3]; m.g.cyl(c - [0, .05, 0], c + [0, .05, 0], .014); m.g.cable(c, (s*.98, .22, 1.92))
    m.after = f; return m
@move(C(40, 12, (0, -.10, .85), 2.2), dict(chest=3, triceps=2, deltoids=2))
def chest_press(b, t):
    m = Move(b, -6, (0, 0, .55)); m.sit(); g = mix(m.W((.27, -.17, 1.24)), m.S + np.array([.02, -.60, -.05]), t); m.reach(g, (.8, .5, -.35), (0, 0, -1)); m.g.seat(0, (m.W((0, .15, .88)), m.W((0, .15, 1.55))))
    for s in (1, -1): x = s * g[0]; m.g.cyl((x - .07, g[1], g[2]), (x + .07, g[1], g[2]), .016); m.g.cyl((x + s*.07, g[1], g[2]), (s*.42, .10, 1.62), .018)
    m.g.cyl((-.42, .10, 1.62), (.42, .10, 1.62), .025); m.g.cyl((0, .24, 0), (0, .10, 1.62), .03); return m
@move((52, 14, (0, .05, .35), 2.15), dict(chest=3, triceps=2, deltoids=2, abs=1))
def push_up(b, t):
    a = lerp(6, 22, t); A = np.array([0, .82, .13]); m = Move(b, 90 - a, A + np.array([0, -cos(a), sin(a)]) * .783, head=-.25)
    m.foot((.07, .82, .13), (0, 0, -1), pitch=1.15, out=0); m.reach((.27, -.40, .032), (.6, .8, .1), (0, 0, -1), dir=(0, -1, 0), fix=1, open=1); return m
@move((45, 8, (0, .05, 1.02), 2.5), dict(triceps=3, chest=3, deltoids=2))
def dip(b, t):
    m = Move(b, lerp(28, 12, t), (0, lerp(.16, .06, t), lerp(.83, 1.07, t))); m.knee_up(); m.reach((.26, 0, 1.0), (.25, 1, .1), IN, dir=(0, 0, -1))
    for s in (1, -1):
        m.g.cyl((s*.26, -.35, 1.0), (s*.26, .35, 1.0), .018)
        for y in (-.33, .33): m.g.cyl((s*.26, y, 0), (s*.26, y, 1.0), .02)
    return m

# ---------------------------------------------------------------- back
def hanging(b, t, x, palm, pole, top=1.45, y=-.10):
    m = Move(b, lerp(0, -14, t), (0, lerp(.0, .10, t), lerp(1.045, top, t)), head=lerp(-.1, -.15, t)); m.knee_up(); m.reach((x, -.03, 2.16), pole, palm, dir=(0, 0, 1)); m.g.bar(-.03, 2.16, False, .62)
    for s in (1, -1): m.g.cyl((s*.62, -.03, 0), (s*.62, -.03, 2.16), .025)
    return m
@move(C(-48, 4, (0, .05, 1.28), 2.75), {'lats': 3, 'upper-back': 2, 'biceps': 2, 'trapezius': 1})
def pull_up(b, t): return hanging(b, t, .36, FRONT, (1, -.15, -.7))
@move(C(48, 4, (0, .05, 1.28), 2.75), {'lats': 3, 'biceps': 3, 'upper-back': 2})
def chin_up(b, t): return hanging(b, t, .17, BACK, (.3, -.6, -1))
def pulldown_(b, t, x, palm, pole, lo, th=-14):
    m = Move(b, th, (0, .02, .55)); m.sit(); hi = np.array([x, -.13, m.S[2] + .575]); g = mix(hi, m.W(lo), t); m.reach(g, pole, palm, dir=(0, 0, 1)); m.g.seat(0); m.g.pad((0, -.36, .70), (0, -.22, .70), .44, .09); m.g.cyl((0, -.29, .7), (0, -.62, .7), .02)
    m.g.cable((0, g[1], g[2] + .06), (0, -.13, 2.06), False); m.g.cyl((0, -.62, 0), (0, -.62, 2.06), .03); m.g.cyl((0, -.62, 2.06), (0, -.13, 2.06), .02); return m, g
@move(C(-48, 8, (0, -.08, 1.02), 2.4), {'lats': 3, 'upper-back': 2, 'biceps': 2})
def pulldown(b, t): m, g = pulldown_(b, t, .36, FRONT, (1, .1, -.8), (.36, -.17, 1.33)); m.g.bar(g[1], g[2], False, .5); m.g.cyl((0, g[1], g[2]), (0, g[1], g[2] + .06), .008); return m
@move(C(-48, 8, (0, -.08, 1.02), 2.4), {'lats': 3, 'upper-back': 2, 'biceps': 2})
def close_pulldown(b, t):
    m, g = pulldown_(b, t, .075, IN, (.5, .2, -1), (.075, -.20, 1.27))
    for s in (1, -1): m.g.cyl((s*.075, g[1] - .06, g[2]), (s*.075, g[1] + .06, g[2]), .014); m.g.cyl((s*.075, g[1], g[2]), (0, g[1], g[2] + .06), .008)
    return m
@move(C(40, 12, (0, -.25, .62), 2.3), {'lats': 3, 'upper-back': 3, 'biceps': 2, 'trapezius': 2, 'deltoids': 1})
def cable_row(b, t):
    m = Move(b, lerp(12, -6, t), (0, .12, .43)); m.foot((.12, -.55, .33), (.12, -.2, 1), pitch=-1.35, out=.0); g = mix(m.S + np.array([-.10, -.575, -.13]), m.W((.07, -.185, 1.12)), t); m.reach(g, (.35, 1, -.4), IN, dir=(0, -1, 0))
    m.g.pad((0, -.10, .30), (0, .36, .30), .32); m.g.cyl((0, .2, 0), (0, .2, .3), .03); m.g.pad((0, -.71, .18), (0, -.665, .52), .46, .03)
    for s in (1, -1): m.g.cyl((s*.07, g[1], g[2] - .06), (s*.07, g[1], g[2] + .06), .014); m.g.cyl((s*.07, g[1], g[2]), (0, g[1] - .10, g[2]), .008)
    m.g.cable((0, g[1] - .10, g[2]), (0, -1.12, .62)); return m
@move((40, 12, (0, -.02, .78), 2.35), {'lats': 3, 'upper-back': 3, 'trapezius': 2, 'biceps': 2, 'lower-back': 1, 'deltoids': 1})
def row(b, t):
    m = Move(b, 52 - 4*t, (0, .17, .80), -.05, -.55); m.foot((.13, .04, .085), (.15, -1, 0)); m.reach(mix(m.S + np.array([.09, .01, -.612]), m.W((.27, -.165, 1.09)), t), (.45, 1, .5), BACK, dir=(0, 0, -1)); m.barbell(); return m
@move((38, 16, (0, -.02, .72), 2.25), {'lats': 3, 'upper-back': 3, 'biceps': 2, 'trapezius': 1, 'deltoids': 1})
def db_row(b, t):
    m = Move(b, 76, (0, .20, .83), 0, -.45); m.foot((.24, .24, .085), (.1, -1, 0), sides=(1,)); m.leg((-.10, -.12, -1), (.0, 1, .10), sides=(-1,), free=.9)
    m.arm(mix((.06, -.05, -1), (.22, .93, .30), t), mix((.0, -.02, -1), (.0, -.12, -1), t), IN, sides=(1,), pole=(.25, 1, .3)); m.reach((.13, -.37, .475), (.5, .7, .1), (0, 0, -1), sides=(-1,), dir=(0, -1, 0), fix=1, open=1)
    m.g.pad((-.17, -.55, .415), (-.17, .62, .415), .27)
    for y in (-.4, .45): m.g.cyl((-.17, y, 0), (-.17, y, .4), .022)
    m.dumbbells((1,)); return m
@move((-42, 16, (0, .0, .80), 2.3), {'upper-back': 3, 'lats': 3, 'trapezius': 2, 'biceps': 2, 'deltoids': 1})
def chest_row(b, t):
    m = Move(b, 48, (0, .25, .68), 0, -.35); m.foot((.19, .50, .10), (.2, -1, -.2), pitch=.35); m.arm(mix((.10, -.05, -1), (.42, .80, -.05), t), mix((.0, -.05, -1), (.05, -.10, -1), t), IN, pole=(.5, 1, .2)); m.g.bench(m.W((0, -.165, 1.50)), m.W((0, -.165, .93))); m.dumbbells(); return m
@move(C(-52, 8, (0, -.2, 1.0), 2.6), {'lats': 3, 'upper-back': 1, 'triceps': 1})
def straight_pulldown(b, t):
    m = Move(b, 18, (0, .12, .855)); a = lerp(125, 14, t); m.arm((.06, -sin(a), -cos(a)), (0, -sin(a + 8), -cos(a + 8)), (0, cos(a), -sin(a)), pole=(1, .3, .2)); g = m.barbell(False, .30); m.g.cable((0, g[1], g[2]), (0, -.95, 1.98)); return m
def pull(b, t, th0, z0, stance, x, bar_y=-.07, pole=(.15, -1, 0)):
    th = lerp(th0, 0, t); m = Move(b, th, (0, 0, 1)); y = bar_y - m.S[1] + .01; m = Move(b, th, (0, lerp(y, .02, t ** 1.3), lerp(z0, .862, t)), -.04 * (1 - t), -.35 * (1 - t))
    m.foot((stance, .04, .085), pole, out=.15 if stance < .2 else .7); m.reach((x, lerp(bar_y, -.125, t), m.S[2] - .606), (.6, 1, 0), BACK, dir=(0, 0, -1)); m.barbell(); return m
@move((42, 10, (0, .05, .84), 2.5), {'gluteal': 3, 'hamstring': 3, 'lower-back': 3, 'quadriceps': 2, 'trapezius': 2, 'lats': 1})
def deadlift(b, t): return pull(b, t, 60, .60, .13, .245)
@move((30, 10, (0, .08, .84), 2.5), {'hamstring': 3, 'gluteal': 3, 'lower-back': 2, 'trapezius': 1})
def rdl(b, t): return pull(b, t, 76, .80, .12, .245, -.03)
@move((52, 10, (0, .05, .84), 2.5), {'gluteal': 3, 'adductors': 3, 'quadriceps': 2, 'hamstring': 2, 'lower-back': 2, 'trapezius': 1})
def sumo(b, t): return pull(b, t, 46, .54, .38, .15, -.06, (.95, -1, .1))
@move((-38, 10, (0, -.05, .80), 2.3), {'lower-back': 3, 'gluteal': 3, 'hamstring': 3})
def hyperextension(b, t):
    m = Move(b, lerp(118, 46, t), (0, 0, .92), 0, -.1); m.leg((.05, .72, -.70), (0, .74, -.68), pole=(0, -1, -1), free=0.); m.reach(m.W((.045, -.185, 1.27)), (.8, .1, -.4), m.b.Rc @ np.array(BACK), open=1, dir=m.b.Rc @ np.array((-.8, 0, .5)), fix=1)
    m.g.pad((0, -.02, .70), (0, .17, .52), .36, .08); m.g.cyl((-.2, .64, .30), (.2, .64, .30), .045); m.g.cyl((0, .10, 0), (0, .10, .55), .03); m.g.cyl((0, .66, 0), (0, .66, .30), .025); m.g.cyl((0, .10, .05), (0, .66, .05), .025); return m
@move(C(-35, 6, (0, 0, .95), 2.45), {'trapezius': 3, 'forearm': 1})
def shrug(b, t): m = Move(b); m.arm((.13, 0, -1), (.05, -.05, -1), IN, pole=(.3, 1, 0), shrug=1.5 * t); m.A[1]['grip'][2] += .085 * t; m.dumbbells(); return m

# ---------------------------------------------------------------- shoulders
@move(C(40, 6, (0, 0, 1.12), 2.75), dict(deltoids=3, triceps=2, trapezius=1))
def overhead_press(b, t): m = Move(b, -4 * (1 - t)); m.stand(.14); m.reach(mix(m.W((.25, -.155, 1.44)), m.S + np.array([.07, -.02, .70]), t), (.45, -.55, -.7), dir=(0, 0, 1)); m.barbell(); return m
@move(C(45, 8, (0, 0, .92), 2.4), dict(deltoids=3, triceps=2, trapezius=1))
def db_press(b, t): m = Move(b, -6, (0, 0, .55)); m.sit(); m.reach(mix(m.S + np.array([.19, -.03, .10]), m.S + np.array([-.0, -.02, .70]), t), (1, -.25, -.6), dir=(0, 0, 1)); m.g.seat(0, (m.W((0, .15, .88)), m.W((0, .15, 1.40)))); m.dumbbells(); return m
@move(C(62, 6, (0, 0, .98), 2.45), dict(deltoids=3, trapezius=1))
def lateral_raise(b, t): m = Move(b, 5); a = lerp(8, 86, t); m.arm((sin(a), -.16, -cos(a)), (sin(a - 8), -.26, -cos(a - 8)), (-cos(a), 0, -sin(a)), pole=(.3, 1, -.2)); m.dumbbells(); return m
@move(C(62, 6, (.1, 0, .98), 2.5), dict(deltoids=3, trapezius=1))
def cable_lateral(b, t):
    m = Move(b, 3); m.hang((-1,)); a = lerp(4, 86, t); m.arm((sin(a), -.20, -cos(a)), (sin(a - 8), -.30, -cos(a - 8)), (-cos(a), 0, -sin(a)), sides=(1,), pole=(.3, 1, -.2)); m.after = lambda o: (m.g.cyl(o[1][3] - [0, .05, 0], o[1][3] + [0, .05, 0], .014), m.g.cable(o[1][3], (-.75, -.16, .12))); return m
@move(C(38, 6, (0, -.1, .98), 2.45), dict(deltoids=3, chest=1))
def front_raise(b, t): m = Move(b, -2); a = lerp(10, 90, t); m.arm((.05, -sin(a), -cos(a)), (0, -sin(a + 6), -cos(a + 6)), (0, cos(a), -sin(a)), pole=(1, .4, -.2)); m.dumbbells(); return m
@move((-40, 14, (0, 0, .82), 2.35), {'deltoids': 3, 'upper-back': 3, 'trapezius': 2})
def rear_fly(b, t): m = Move(b, 70, (0, .24, .80), 0, -.45); a = lerp(4, 80, t); m.arm((sin(a), -.05, -cos(a)), (sin(a - 14), -.12, -cos(a - 14)), (-cos(a), 0, -sin(a)), pole=(.3, .4, 1)); m.dumbbells(); return m
@move(C(-50, 8, (0, -.2, 1.0), 2.6), {'deltoids': 3, 'upper-back': 3, 'trapezius': 2, 'biceps': 1})
def face_pull(b, t):
    m = Move(b, -5, (0, .02, .862)); g = mix(m.S + np.array([-.12, -.575, .12]), m.W((.20, -.13, 1.60)), t); m.reach(g, (1, .25, .15), mix((-.6, 0, -.8), (-.2, -1, 0), t), dir=mix((0, -1, .1), (0, -.3, 1), t)); q = (0, -1.10, 1.62); k = np.array([0, g[1] - .16, lerp(g[2], q[2], .25)])
    for s in (1, -1): m.g.cyl((s*g[0], g[1], g[2]), k, .011)
    m.g.cable(k, q); return m
@move(C(40, 6, (0, 0, .98), 2.5), dict(deltoids=3, trapezius=3, biceps=1))
def upright_row(b, t): m = Move(b); m.reach(mix(m.S + np.array([-.0, -.13, -.585]), m.W((.19, -.165, 1.24)), t), (1, -.05, .35), BACK, dir=(0, 0, -1)); m.barbell(); return m

# ---------------------------------------------------------------- arms
def curl_(b, t, palm=None, th=0, P=(0, .008, .866), u=(.10, .02, -1), top=138, x=0, **k):
    m = Move(b, th, P); a = lerp(6, top, t); m.arm(u, (x, -sin(a), -cos(a)), palm or (0, -cos(a), sin(a)), pole=u if t > .12 else (.1, 1, -.3), **k); return m
ARMS = C(38, 6, (0, -.08, 1.0), 2.3)
@move(ARMS, dict(biceps=3, forearm=1))
def curl(b, t): m = curl_(b, t); m.barbell(); return m
@move(ARMS, dict(biceps=3, forearm=1))
def db_curl(b, t): m = curl_(b, t); m.dumbbells(); return m
@move(ARMS, dict(biceps=3, forearm=3))
def hammer(b, t): m = curl_(b, t, IN, top=130); m.dumbbells(); return m
@move(ARMS, dict(biceps=3, forearm=1))
def cable_curl(b, t): m = curl_(b, t); g = m.barbell(False, .32); m.g.cable((0, g[1], g[2]), (0, -.72, .10)); return m
@move(C(35, 10, (0, 0, .75), 2.25), dict(biceps=3, forearm=1))
def incline_curl(b, t): m = curl_(b, t, None, -38, (0, 0, .56), (.12, .12, -1), 132); m.sit(.21); m.g.bench(m.W((0, .125, .92)), m.W((0, .125, 1.62))); m.g.pad((0, -.24, .425), (0, .10, .425), .30); m.dumbbells(); return m
@move(C(35, 10, (0, -.12, .82), 2.15), dict(biceps=3, forearm=2))
def preacher(b, t):
    m = Move(b, 14, (0, .06, .55)); m.sit(.24); a = lerp(52, 160, t); u = (-.05, -.74, -.67); m.arm(u, (0, -sin(a), -cos(a)), (0, -cos(a), sin(a)), pole=(0, .3, -1)); m.g.seat(.06); g = m.barbell()
    e = m.S + n(u) * L1; m.g.pad((0, e[1] - .10, e[2] - .165), (0, e[1] + .20, e[2] + .09), .52, .06); m.g.cyl((0, e[1] + .02, 0), (0, e[1] + .02, e[2] - .10), .03); return m
def triceps(b, t, palm=None): m = Move(b, 9, (0, .05, .86)); a = lerp(118, 10, t); m.arm((.08, -.10, -1), (0, -sin(a), -cos(a)), palm or (0, cos(a), -sin(a)), pole=(.12, 1, -.2)); return m
@move(C(-26, 6), dict(triceps=3, forearm=1))
def pushdown(b, t): m = triceps(b, t); g = m.barbell(False, .24); m.g.cable((0, g[1], g[2]), (0, -.55, 2.02)); return m
@move(C(-26, 6), dict(triceps=3, forearm=1))
def rope_pushdown(b, t):
    m = triceps(b, t, IN); g = m.A[1]['grip']; g[0] = lerp(.05, .19, t); k = np.array([0, lerp(g[1], -.5, .2), g[2] + .20])
    for s in (1, -1): m.g.cyl((s*g[0], g[1], g[2] - .05), k, .012)
    m.g.cable(k, (0, -.55, 2.02)); return m
@move(C(-14, 6, (0, .05, 1.12), 2.7), dict(triceps=3))
def overhead_extension(b, t):
    m = Move(b, 0, (0, 0, .862)); a = lerp(138, 8, t); m.arm((.10, -.06, 1), (-.35, sin(a), cos(a)), (0, 0, 1) if False else IN, pole=(.25, -1, .3)); g = m.A[1]['grip']; g[0] = .045; g[2] += .10 * t  # the shoulder rises with the arm
    d = np.array([0, sin(a), cos(a)]); c = np.array([0, g[1], g[2]]); m.g.cyl(c - d*.06, c + d*.10, .016); m.g.cyl(c + d*.06, c + d*.13, .075); m.g.cyl(c - d*.12, c - d*.05, .075); return m
@move((38, 16, (0, .16, .70), 2.42), dict(triceps=3))
def skull_crusher(b, t): m = lying(b, 'flat'); a = lerp(112, 6, t); m.arm((.0, .14, 1), (0, sin(a), cos(a)), (0, -cos(a), sin(a)), pole=(.12, -1, .2)); m.barbell(); return m
@move((40, 12, (0, 0, .80), 2.3), dict(triceps=3, deltoids=1))
def kickback(b, t): m = Move(b, 66, (0, .24, .80), 0, -.4); a = lerp(-12, 84, t); m.arm((.10, .95, -.20), (0, sin(a), -cos(a)), IN, pole=(0, 1, .7)); m.dumbbells(); return m

# ---------------------------------------------------------------- legs
def squat_(b, t, lo=(0, .27, .37), th0=42, th1=3, x=.17): m = Move(b, lerp(th0, th1, t), mix(lo, (0, .02, .855), t), 0, -.45 * (1 - t) * th0 / 42); m.foot((x, .04, .085), (.45, -1, .1), out=.35); return m
SQ = (42, 10, (0, .03, .86), 2.65)
@move(SQ, dict(quadriceps=3, gluteal=3, adductors=2, hamstring=1))
def squat(b, t): m = squat_(b, t); m.reach(m.W((.31, .125, 1.40)), (.25, .35, -1), (0, -1, .2), dir=(0, .1, 1)); m.barbell(); return m
@move(SQ, dict(quadriceps=3, gluteal=2, adductors=2))
def front_squat(b, t): m = squat_(b, t, (0, .21, .36), 24, 0); m.reach(m.W((.235, -.115, 1.425)), (.15, -1, -.15), m.b.Rc @ np.array((0, .1, 1)), dir=m.b.Rc @ np.array((0, .8, .5)), fix=1); m.barbell(); return m
@move((48, 10, (0, .03, .80), 2.4), dict(quadriceps=3, gluteal=3, adductors=2))
def goblet_squat(b, t):
    m = squat_(b, t, (0, .22, .36), 28, 0, .2); g = m.W((.045, -.215, 1.23)); m.reach(g, (.35, -.2, -1), IN); u = m.b.Rc @ np.array((0, 0, 1.)); c = np.array([0, g[1], g[2]]); m.g.cyl(c - u*.06, c + u*.06, .018)
    for q in (1, -1): m.g.cyl(c + u*q*.055, c + u*q*.13, .08)
    return m
@move((28, 12, (0, -.15, .62), 2.3), dict(quadriceps=3, gluteal=3, adductors=2, hamstring=1))
def leg_press(b, t):
    m = Move(b, -52, (0, .30, .36)); d = np.array([0, -.70, .714]); r = lerp(.42, .755, t); m.foot(m.P + d * r + np.array([.15, 0, 0]), (.35, .6, 1), pitch=np.radians(-135), out=0); c = m.P + d * (r + .105); e = np.array([0, .714, .70])
    m.g.pad(c - e*.20, c + e*.20, .62, .04); m.g.pad(m.W((0, .13, .84)), m.W((0, .13, 1.66)), .36, .07); m.g.pad((0, .02, .24), (0, .40, .24), .36, .06); m.g.cyl((0, .2, 0), (0, .2, .22), .05)
    for s in (1, -1): m.g.cyl((s*.36, .25, .10), (s*.36, -.95, 1.32), .025); m.g.cyl((s*.36, -.75, 0), (s*.36, -.75, 1.12), .025); m.g.cyl((s*.31, c[1], c[2]), (s*.36, c[1], c[2]), .03); m.g.cyl((s*.29, .20, .38), (s*.29, .10, .38), .014)
    m.reach((.29, .15, .38), (.5, 1, 0), IN); return m
@move((34, 10, (0, 0, .80), 2.4), dict(quadriceps=3, gluteal=2, adductors=1))
def hack_squat(b, t):
    m = Move(b, -24, mix((0, .16, .46), (0, .30, .775), t)); m.foot((.15, -.12, .125), (.35, -1, .5), pitch=.0, out=.2); m.g.pad(m.W((0, .14, .84)), m.W((0, .14, 1.62)), .34, .06); m.g.pad((0, -.28, .05), (0, .04, .05), .60, .04)
    for s in (1, -1): p = m.W((s*.15, -.03, 1.475)); m.g.cyl(m.W((s*.15, .13, 1.475)), m.W((s*.15, -.10, 1.475)), .035); m.g.cyl((s*.30, .05, .05), (s*.30, .85, 1.85), .022)
    m.reach(m.W((.24, -.12, 1.42)), (.4, -.2, -1), IN); return m
def split(b, t, rear, zlo, zhi, y=.10, **k):
    m = Move(b, 10, (0, y, lerp(zlo, zhi, t))); m.foot((.10, -.26, .085), (.1, -1, .1), sides=(1,), out=.05); m.foot(rear, (.05, -1, -.6), sides=(-1,), **k); m.arm((.13, .0, -1), (.05, -.05, -1), IN, pole=(.3, 1, 0)); m.dumbbells(); return m
@move((26, 10, (0, .12, .80), 2.45), dict(quadriceps=3, gluteal=3, adductors=2, hamstring=1))
def bulgarian(b, t): m = split(b, t, (.10, .66, .50), .50, .80, .10, pitch=2.5, out=0); m.g.pad((0, .55, .40), (0, .85, .40), .60); m.g.cyl((-.2, .7, 0), (-.2, .7, .4), .022); m.g.cyl((.2, .7, 0), (.2, .7, .4), .022); return m
@move((26, 10, (0, .10, .80), 2.45), dict(quadriceps=3, gluteal=3, adductors=2, hamstring=1))
def lunge(b, t): return split(b, t, (.10, lerp(.58, .55, t), lerp(.17, .15, t)), .49, .78, .08, pitch=lerp(1.15, .9, t), out=0)
def seated_leg(b, a, th=-14):
    m = Move(b, th, (0, 0, .62)); m.leg((.07, -1, .02), (.0, -sin(a), -cos(a)), pole=(.05, -.3, 1), free=.15); m.g.seat(0, (m.W((0, .15, .86)), m.W((0, .15, 1.50))), .495); m.reach((.24, .02, .56), (.4, 1, 0), IN)
    for s in (1, -1): m.g.cyl((s*.24, -.05, .56), (s*.24, .09, .56), .015)
    return m
@move((28, 10, (0, -.18, .78), 2.1), dict(quadriceps=3))
def leg_extension(b, t):
    m = seated_leg(b, lerp(4, 86, t))
    def f(o): K, A = o[('L', 1)][1:3]; d = n(A - K); p = n(np.array([0, d[2], -d[1]])); p = p if p[1] < 0 or p[2] > 0 else -p; c = A - d*.04 + p*.085; m.g.cyl((-.19, c[1], c[2]), (.19, c[1], c[2]), .042); m.g.cyl((.27, K[1], K[2]), (.27, c[1], c[2]), .018); m.g.cyl((.19, c[1], c[2]), (.27, c[1], c[2]), .014)
    m.after = f; return m
@move((28, 8, (0, -.22, .75), 2.1), dict(hamstring=3, calves=1))
def seated_leg_curl(b, t):
    m = seated_leg(b, lerp(78, -22, t)); m.g.cyl((-.2, -.34, .725), (.2, -.34, .725), .045)
    def f(o): K, A = o[('L', 1)][1:3]; d = n(A - K); p = np.array([0, -d[2], d[1]]); c = A - d*.03 - p * -.085 * (1 if p[1] > 0 else -1); m.g.cyl((-.19, c[1], c[2]), (.19, c[1], c[2]), .042); m.g.cyl((.27, K[1], K[2]), (.27, c[1], c[2]), .018); m.g.cyl((.19, c[1], c[2]), (.27, c[1], c[2]), .014)
    m.after = f; return m
@move((-36, 16, (0, .02, .62), 2.2), dict(hamstring=3, calves=1))
def leg_curl(b, t):
    m = Move(b, 88, (0, 0, .62), 0, -.25); a = lerp(4, 112, t); m.leg((.03, 1, -.02), (0, cos(a), sin(a)), pole=(0, .1, -1), free=.35); m.reach((.17, -.62, .40), (.7, .2, .2), IN, dir=(0, -.6, -1)); m.g.bench((0, -.75, .47), (0, .36, .47), .34)
    def f(o): K, A = o[('L', 1)][1:3]; d = n(A - K); c = A - d*.05 + np.array([0, -d[2], d[1]])*.085; m.g.cyl((-.19, c[1], c[2]), (.19, c[1], c[2]), .042); m.g.cyl((.27, K[1], K[2]), (.27, c[1], c[2]), .018); m.g.cyl((.19, c[1], c[2]), (.27, c[1], c[2]), .014)
    m.after = f; return m
@move((28, 10, (0, 0, .52), 2.2), dict(gluteal=3, hamstring=2, quadriceps=1))
def hip_thrust(b, t):
    th = lerp(-48, -90, t); w = np.array([0, .10, 1.22]) - np.array([0, .008, .87]); m = Move(b, th, np.array([0, .40, .475]) - w @ R_(th).T, 0, .55); m.foot((.17, -.42, .085), (.2, -.6, 1), out=.25); c = m.W((0, -.165, .885)); m.reach((.30, c[1], c[2]), (.6, .6, -.2), (0, -1, -.3), dir=(0, -1, -.2)); m.g.bar(c[1], c[2]); m.g.cyl((-.14, c[1], c[2]), (.14, c[1], c[2]), .04); m.g.bench((0, .30, .385), (0, .66, .385), .9); return m
def tiptoe(a, ball): return np.array(ball, float) + rot((1, 0, 0), a) @ np.array([0, .135, .072])
@move((-32, 6, (0, 0, .92), 2.45), dict(calves=3))
def calf_raise(b, t): a = lerp(-.28, .62, t); k = tiptoe(a, (.10, -.10, .115)); m = Move(b, 0, (0, k[1] - .02, k[2] + .781)); m.foot(k, (.1, -1, 0), pitch=a, out=0); m.g.pad((0, -.20, .05), (0, -.06, .05), .5, .10); m.arm((.13, 0, -1), (.05, -.05, -1), IN, pole=(.3, 1, 0)); m.dumbbells(); return m
@move((30, 8, (0, -.12, .70), 2.0), dict(calves=3))
def seated_calf(b, t):
    a = lerp(-.25, .55, t); k = tiptoe(a, (.13, -.50, .115)); m = Move(b, 2, (0, 0, .55)); m.foot(k, (.1, -1, 1), pitch=a, out=0); m.g.seat(0); m.g.pad((0, -.57, .05), (0, -.45, .05), .5, .10)
    def f(o): K = o[('L', 1)][1]; m.g.cyl((-.24, K[1] + .06, K[2] + .105), (.24, K[1] + .06, K[2] + .105), .045); m.g.cyl((0, K[1] + .06, K[2] + .12), (0, -.72, .75), .02); m.g.cyl((0, -.72, 0), (0, -.72, .80), .025); [m.g.cyl((s*.13, K[1] + .02, K[2] + .15), (s*.13, K[1] + .02, K[2] + .27), .014) for s in (1, -1)]
    K = b.H(1) + n(np.array(k) - b.H(1) + [0, -.02, .34]) * T1; m.reach((.13, K[1] + .02, K[2] + .21), (.6, .6, -.4), IN, dir=(0, -1, 0)); m.after = f; return m
def thigh_machine(b, a, side):
    m = Move(b, -14, (0, 0, .56)); m.leg((sin(a), -cos(a), .02), (sin(a) * .15, -.25, -1), pole=(sin(a), -cos(a), .6), free=0.); m.g.seat(0, (m.W((0, .15, .86)), m.W((0, .15, 1.50)))); m.reach((.24, .02, .52), (.4, 1, 0), IN)
    def f(o):
        for s in (1, -1): K = o[('L', s)][1]; q = np.array([s*cos(a), sin(a), 0]) * side; c = K + q*.095 + np.array([-s*sin(a), cos(a), 0])*.05; m.g.cyl(c - [0, 0, .09], c + [0, 0, .09], .04); m.g.cyl(c - [0, 0, .09], (0, -.16, .38), .018)
    m.after = f; return m
@move(C(62, 18, (0, -.15, .72), 2.0), dict(adductors=3))
def adductor(b, t): return thigh_machine(b, lerp(50, 9, t), -1)
@move(C(62, 18, (0, -.15, .72), 2.0), dict(gluteal=3, hip=2))
def abductor(b, t): return thigh_machine(b, lerp(9, 48, t), 1)

# ---------------------------------------------------------------- core
@move((40, 16, (0, .02, .22), 2.0), dict(abs=3, obliques=1))
def crunch(b, t): m = Move(b, -90, (0, 0, .115), lerp(0, .62, t), lerp(.1, .35, t)); m.foot((.12, -.44, .085), (.1, -.4, 1), out=.1); Rc = m.b.Rc; m.reach(m.W((.115, .06, 1.62)), Rc @ np.array((1, -.1, .2)), Rc @ np.array((-.8, -.6, 0)), open=1, dir=Rc @ np.array((-.6, .3, .6)), fix=1); return m
@move((38, 10, (0, -.05, .95), 2.5), dict(abs=3, obliques=2))
def cable_crunch(b, t):
    m = Move(b, lerp(12, 30, t), (0, .12, .54), lerp(.05, 1.0, t), .3); m.leg((.08, -.08, -1), (0, 1, -.03), pole=(0, -1, 0), free=1.0); Rc = m.b.Rc; g = m.W((.10, -.15, 1.56)); m.reach(g, Rc @ np.array((.5, -.9, -.6)), IN, dir=Rc @ np.array((0, -.1, 1))); k = np.array([0, g[1] - .06, g[2] + .20])
    for s in (1, -1): m.g.cyl((s*g[0], g[1], g[2]), k, .011)
    m.g.cable(k, (0, -.42, 2.0)); return m
@move(C(24, 6, (0, -.08, 1.28), 2.75), dict(abs=3, hip=2, quadriceps=1, obliques=1))
def leg_raise(b, t):
    a = lerp(4, 96, t); m = Move(b, -14 * t, (0, .02, 1.045)); m.reach((.27, -.03, 2.16), (1, -.2, -.3), dir=(0, 0, 1)); m.leg((.04, -sin(a), -cos(a)), (0, -sin(a - 10), -cos(a - 10)), pole=(0, -cos(a), sin(a)), free=.5); m.g.bar(-.03, 2.16, False, .62)
    for s in (1, -1): m.g.cyl((s*.62, -.03, 0), (s*.62, -.03, 2.16), .025)
    return m
@move((50, 12, (0, .05, .30), 2.1), {'abs': 3, 'obliques': 2, 'lower-back': 1, 'gluteal': 1})
def plank(b, t):
    a = 9.5 + t; m = Move(b, 90 - a, np.array([0, .82, .13]) + np.array([0, -cos(a), sin(a)]) * .783, 0, -.2); m.foot((.07, .82, .13), (0, 0, -1), pitch=1.15, out=0); e = np.array([m.S[0], m.S[1], .05]); m.reach((.15, m.S[1] - .30, .05), (.2, .3, -1), IN, dir=(0, -1, 0)); return m
@move((90, 0, (0, 0, .85), 1.85), {})
def body(b, t): raise NotImplementedError
