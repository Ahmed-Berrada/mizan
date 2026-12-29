"""Every movement, as a pose for t in [0, 1] plus its equipment. x = out to the side, -y = front, z = up (metres)."""
import numpy as np
from pose import BALL, CL, J, R_, clavicle, mix, n, rot
S0 = np.array(J['S']); L1, L2 = .2953, .2384 + .078; T1, T2 = .4416, .3452
sin, cos = lambda d: np.sin(np.radians(d)), lambda d: np.cos(np.radians(d))
lerp = lambda a, b, t: a + (b - a) * t
SIDE = (.17, 0, -1), (.13, -.03, -1)  # arms hanging with dumbbells clear of the thighs
IN = (-1, 0, 0); FRONT = (0, -1, 0); BACK = (0, 1, 0)

def tiptoe(a, ball): return np.array(ball, float) + rot((1, 0, 0), a) @ BALL  # ankle when the heel is up by a

class Gear(list):
    def cyl(s, p, q, r): s.append(('cyl', p, q, r))
    def pad(s, p, q, w=.27, k=.05): s.append(('pad', p, q, w, k))
    def bar(s, y, z, plates=True, half=.95, r=.225):
        s.cyl((-half, y, z), (half, y, z), .013)
        if plates:
            for q in (1, -1): s.cyl((q*.68, y, z), (q*.72, y, z), r); s.cyl((q*.725, y, z), (q*.75, y, z), r*.8)
    def bench(s, a, c, w=.27):
        s.pad(a, c, w); a, c = np.array(a, float), np.array(c, float)
        for y in (a[1] + .12, c[1] - .12):
            z = a[2] + (c[2] - a[2]) * (y - a[1]) / (c[1] - a[1]) if abs(c[1] - a[1]) > .05 else min(a[2], c[2])
            s.cyl((0, y, .02), (0, y, z - .02), .022); s.cyl((-.2, y, .02), (.2, y, .02), .02)
    def seat(s, y=0, back=None, z=.425, deep=.22):
        s.pad((0, y - deep, z), (0, y + .13, z), .32); s.cyl((0, y, .02), (0, y, z), .03); s.cyl((-.2, y, .02), (.2, y, .02), .02)
        if back: s.pad(back[0], back[1], .27)
    def cable(s, p, q, post=True):
        s.cyl(p, q, .005); q = np.array(q, float); s.cyl(q - [.015, 0, 0], q + [.015, 0, 0], .05)
        if post: s.cyl((q[0], q[1] - .07 if q[1] < 0 else q[1] + .07, 0), (q[0], q[1] - .07 if q[1] < 0 else q[1] + .07, max(2.05, q[2])), .025)

class Move:
    """Body + posture of the moment; `arm`/`leg` take joint directions, `reach`/`foot` take targets."""
    def __init__(m, b, th=0, P=(0, .008, .866), bend=0, head=0): m.b, m.th, m.P, m.bend, m.head, m.g = b, th, np.array(P, float), bend, head, Gear(); m.A, m.L = {}, {}; m.stand(); b.frame(R_(th), m.P, bend); m.W = b.W; m.S = b.W(S0)
    def both(m, f, d, sides): [d.__setitem__(s, f) for s in sides]
    def reach(m, grip, pole=(.7, .2, -.6), palm=FRONT, sides=(1, -1), **k): m.both(dict(grip=np.array(grip, float), pole=pole, palm=palm, **k), m.A, sides)
    def lift(m, u, shrug=0): return m.W((S0 - CL) @ clavicle(m.b.Rc.T @ n(u), 1, shrug).T + CL)  # the shoulder joint once the upper arm points along u
    def arm(m, u, f, palm, sides=(1, -1), pole=None, **k):
        u, f, p = n(u), n(f), np.array(palm, float); p = n(p - f * (p @ f)); q = m.lift(u, k.get('shrug', 0)) + u * L1 + f * L2 + p * .03
        m.reach(q, u if pole is None else pole, palm, sides, dir=f, **k)
    def hang(m, sides=(1, -1)): m.arm((.16, .0, -1), (.05, -.10, -1), IN, sides, pole=(.4, 1, -.2), open=True)
    def foot(m, ankle, pole=(.15, -1, 0), sides=(1, -1), **k): m.both(dict(ankle=np.array(ankle, float), pole=pole, **k), m.L, sides)
    def leg(m, u, f, sides=(1, -1), pole=None, free=0., **k):
        u, f = n(u), n(f); H = m.b.H(1); m.foot(H + u * T1 + f * T2, (u if pole is None else pole), sides, free=free, **k)
    def stand(m, x=.11): m.foot((x, .04, .085))
    def sit(m, x=.17): m.foot((x, -.42, .085), (.2, -1, .8), out=.2)
    def tip(m, a, ball, pole=(.1, -1, 0), sides=(1, -1)): m.foot(tiptoe(a, ball), pole, sides, pitch=a, toe=a, out=0)  # heel up, toes flat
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
    def barbell(m, plates=True, half=.95, r=.225):
        g = m.A[1]['grip']; m.g.bar(g[1], g[2], plates, half, r); return g

M, CAM, LV, CLOCK = {}, {}, {}, {}
def move(cam, lv, clock=None):
    def d(f): k = f.__name__; M[k], CAM[k], LV[k] = f, cam, lv; CLOCK[k] = clock; return f
    return d
FLOOR = (36, 18, (0, .10, .65), 2.42)
C = lambda az=42, el=10, look=(0, 0, .92), sc=2.55: (az, el, look, sc)

# ---------------------------------------------------------------- chest
def lying(b, inc, head=0):
    th, P, W = {'flat': (-90, (0, 0, .545), None), 'incline': (-58, (0, 0, .56), None), 'decline': (-108, (0, 0, .68), None)}[inc]
    m = Move(b, th, P, head=head); m.foot((.21, -.33, .085), (.25, -.5, 1), out=.25)
    if inc == 'decline': m.foot((.13, -.50, .30), (.1, -.4, 1), out=.1, pitch=-.1)
    a, c = m.W((0, .145, .80 if inc != 'incline' else .92)), m.W((0, .145, 1.72)); m.g.bench(a, c)
    if inc == 'incline': m.g.pad((0, -.24, .425), (0, .10, .425), .30)
    if inc == 'decline':  # knees over one roller, shins held back by the other
        m.g.cyl((-.22, -.335, .55), (.22, -.335, .55), .06); m.g.cyl((-.22, -.60, .40), (.22, -.60, .40), .045); m.g.cyl((0, -.60, .40), (0, -.34, .54), .02); m.g.cyl((0, -.335, 0), (0, -.335, .53), .022)
    return m
def press(b, t, inc, lo, x=.09, dy=-.015):
    m = lying(b, inc, .12 if inc == 'incline' else 0); lo = m.W(lo); hi = m.lift((.1, 0, 1)) + np.array([x, dy, .598]); g = mix(lo, hi, t); g[1] = lo[1] + (hi[1] - lo[1]) * t ** 1.6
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
def db_bench(b, t): m = press(b, t, 'flat', (.33, -.12, 1.27), .03, -.01); m.dumbbells(); return m
@move((36, 14, (0, .06, .80), 2.4), dict(chest=3, deltoids=3, triceps=2))
def db_incline(b, t): m = press(b, t, 'incline', (.33, -.12, 1.32), .03, -.01); m.dumbbells(); return m
@move((52, 16, (0, .08, .70), 2.3), dict(chest=3, deltoids=1))
def fly(b, t):
    m = lying(b, 'flat'); a = lerp(82, 8, t); m.arm((sin(a), -.12, cos(a)), (sin(a - 24), -.05, cos(a - 24)), (-cos(a - 24), 0, sin(a - 24)), pole=(.6, -.1, -1)); m.dumbbells(); return m
@move((52, 14, (0, .06, .80), 2.4), dict(chest=3, deltoids=2))
def incline_fly(b, t):
    m = lying(b, 'incline', .12); a = lerp(82, 8, t); m.arm((sin(a), -.12, cos(a)), (sin(a - 24), -.05, cos(a - 24)), (-cos(a - 24), 0, sin(a - 24)), pole=(.6, -.1, -1)); m.dumbbells(); return m
def deck(b, t, a, f, th=0):
    m = Move(b, th, (0, 0, .55)); m.sit(); m.arm((sin(a), -cos(a), -.04), (sin(a - f), -cos(a - f), 0), (-cos(a - f), -sin(a - f), 0), pole=(1, .3, -.3))
    def handles(o):
        for s in (1, -1): c = o[s][3]; m.g.cyl(c - [0, 0, .09], c + [0, 0, .09], .015); m.g.cyl(c + [0, 0, .09], (s*.10, .05, 1.62), .014)
        m.g.cyl((-.10, .05, 1.62), (.10, .05, 1.62), .03)
    m.after = handles; return m
@move(C(52, 14, (0, -.05, .85), 2.2), dict(chest=3, deltoids=1))
def pec_deck(b, t): m = deck(b, t, lerp(88, 12, t), 24); m.g.seat(0, ((0, .145, .55), (0, .145, 1.22))); m.g.cyl((0, .21, 0), (0, .21, 1.6), .03); return m
@move(C(-52, 14, (0, -.05, .85), 2.2), {'deltoids': 3, 'upper-back': 2, 'trapezius': 2})
def reverse_deck(b, t): m = deck(b, t, lerp(12, 92, t), 16); m.g.seat(0); m.g.pad((0, -.155, .80), (0, -.155, 1.10), .24); m.g.cyl((0, -.22, 0), (0, -.22, 1.05), .03); return m
@move(C(62, 8, (0, 0, 1.0), 2.75), dict(chest=3, deltoids=1))
def cable_fly(b, t):
    m = Move(b, 10, (0, .06, .855)); a = lerp(80, 6, t); m.foot((.10, -.12, .085), sides=(1,)); m.foot((.10, .26, .13), sides=(-1,), pitch=.35)
    m.arm((sin(a), -cos(a), -.45), (sin(a - 26), -cos(a - 26), -.40), (-cos(a - 26), -sin(a - 26), 0), pole=(1, .5, .2))
    def f(o):
        for s in (1, -1): c = o[s][3]; m.g.cyl(c - [0, .05, 0], c + [0, .05, 0], .014); m.g.cable(c, (s*.98, .22, 1.92))
    m.after = f; return m
@move(C(40, 12, (0, -.10, .85), 2.2), dict(chest=3, triceps=2, deltoids=2))
def chest_press(b, t):
    m = Move(b, -6, (0, 0, .55)); m.sit(); g = mix(m.W((.27, -.17, 1.24)), m.lift(FRONT) + np.array([.02, -.60, -.05]), t); m.reach(g, (.8, .5, -.35), (0, 0, -1)); m.g.seat(0, (m.W((0, .15, .88)), m.W((0, .15, 1.55))))
    for s in (1, -1): x = s * g[0]; m.g.cyl((x - .07, g[1], g[2]), (x + .07, g[1], g[2]), .016); m.g.cyl((x + s*.07, g[1], g[2]), (s*.42, .10, 1.62), .018)
    m.g.cyl((-.42, .10, 1.62), (.42, .10, 1.62), .025); m.g.cyl((0, .29, 0), (0, .29, 1.62), .03); m.g.cyl((0, .29, 1.62), (0, .10, 1.62), .025); return m
@move((52, 14, (0, .05, .35), 2.15), dict(chest=3, triceps=2, deltoids=2, abs=1))
def push_up(b, t):
    a = lerp(2.5, 18.5, t); A = tiptoe(1.1, (0, .82, .012)); m = Move(b, 90 - a, A + np.array([0, -cos(a), sin(a)]) * .783, head=-.25)
    m.tip(1.1, (.07, .82, .012), (0, 0, -1)); m.reach((.27, -.42, .012), (.6, .8, .1), (0, 0, -1), dir=(0, -1, 0), fix=1, open=1); return m
@move((45, 8, (0, .05, 1.02), 2.5), dict(triceps=3, chest=3, deltoids=2))
def dip(b, t):
    m = Move(b, lerp(28, 12, t), (0, lerp(.16, .06, t), lerp(.98, 1.255, t))); m.knee_up(); m.reach((.26, 0, 1.15), (.25, 1, .1), IN, dir=(0, 0, -1))
    for s in (1, -1):
        m.g.cyl((s*.26, -.35, 1.15), (s*.26, .35, 1.15), .018)
        for y in (-.33, .33): m.g.cyl((s*.26, y, 0), (s*.26, y, 1.15), .02)
    return m

def bridge(b, th, at, back=(0, .10, 1.22), head=0): return Move(b, th, np.array(at) - (np.array(back) - [0, .008, .87]) @ R_(th).T, 0, head)  # that point of the back rests on `at`

# ---------------------------------------------------------------- back
def hung(b, x, bar, th=0, y=.0):
    """Height of the hips when the body hangs from the bar with straight arms."""
    m = Move(b, th, (0, y, 1.)); d = np.array([x, -.03, 0]) - m.lift((x - .168, 0, .55)); return bar - .078 - np.sqrt(.525 ** 2 - d[0] ** 2 - d[1] ** 2) - m.lift((x - .168, 0, .55))[2] + 1
def frame_bar(m, z):
    m.g.bar(-.03, z, False, .62)
    for s in (1, -1): m.g.cyl((s*.62, -.03, 0), (s*.62, -.03, z), .025)
def hanging(b, t, x, palm, pole, bar=2.25):
    m = Move(b, lerp(0, -14, t), (0, lerp(.0, .13, t), lerp(hung(b, x, bar), bar - .60, t)), head=lerp(-.1, -.15, t)); m.knee_up(); m.reach((x, -.03, bar), pole, palm, dir=(0, 0, 1)); frame_bar(m, bar); return m
@move(C(-48, 4, (0, .05, 1.28), 2.75), {'lats': 3, 'upper-back': 2, 'biceps': 2, 'trapezius': 1})
def pull_up(b, t): return hanging(b, t, .36, FRONT, (1, -.15, -.7))
@move(C(48, 4, (0, .05, 1.28), 2.75), {'lats': 3, 'biceps': 3, 'upper-back': 2})
def chin_up(b, t): return hanging(b, t, .17, BACK, (.3, -.6, -1))
def pulldown_(b, t, x, palm, pole, lo, th=-14):
    m = Move(b, th, (0, .02, .55)); m.sit(); hi = np.array([x, -.13, m.lift((x - .168, -.1, .5))[2] + (.50 if x > .2 else .52)]); g = mix(hi, m.W(lo), t); m.reach(g, pole, palm, dir=(0, 0, 1)); m.g.seat(0); m.g.pad((0, -.36, .605), (0, -.22, .605), .44, .09); m.g.cyl((0, -.29, .605), (0, -.62, .605), .02)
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
    m = Move(b, lerp(12, -6, t), (0, .12, .43)); m.foot((.12, -.625, .33), (.12, -.2, 1), pitch=-1.35, out=.0); g = mix(m.lift((0, -1, -.3)) + np.array([-.10, -.58, -.13]), m.W((.07, -.185, 1.12)), t); m.reach(g, (.35, 1, -.4), IN, dir=(0, -1, 0))
    m.g.pad((0, -.10, .32), (0, .36, .32), .32); m.g.cyl((0, .2, 0), (0, .2, .32), .03); m.g.pad((0, -.785, .18), (0, -.74, .52), .46, .03)
    for s in (1, -1): m.g.cyl((s*.07, g[1], g[2] - .06), (s*.07, g[1], g[2] + .06), .014); m.g.cyl((s*.07, g[1], g[2]), (0, g[1] - .10, g[2]), .008)
    m.g.cable((0, g[1] - .10, g[2]), (0, -1.12, .62)); return m
@move((40, 12, (0, -.02, .78), 2.35), {'lats': 3, 'upper-back': 3, 'trapezius': 2, 'biceps': 2, 'lower-back': 1, 'deltoids': 1})
def row(b, t):
    m = Move(b, 62 - 4*t, (0, .22, .79), -.05, -.6); m.foot((.13, .04, .085), (.15, -1, 0)); m.reach(mix(m.lift((.1, 0, -1)) + np.array([.09, .01, -.598]), m.W((.27, -.165, 1.09)), t), (.45, 1, .5), BACK, dir=(0, 0, -1)); m.barbell(); return m
@move((38, 16, (0, -.02, .72), 2.25), {'lats': 3, 'upper-back': 3, 'biceps': 2, 'trapezius': 1, 'deltoids': 1})
def db_row(b, t):
    m = Move(b, 76, (0, .20, .845), 0, -.45); m.foot((.17, .24, .085), (.1, -1, 0), sides=(1,)); m.leg((.12, -.40, -1), (.0, 1, .02), sides=(-1,), free=1.2)
    m.arm(mix((.06, -.05, -1), (.22, .93, .30), t), mix((.0, -.02, -1), (.0, -.12, -1), t), IN, sides=(1,), pole=(.25, 1, .3)); m.reach((.15, -.40, .40), (.5, .7, .1), (0, 0, -1), sides=(-1,), dir=(0, -1, 0), fix=1, open=1)
    m.g.pad((-.16, -.55, .365), (-.16, .62, .365), .27)
    for y in (-.4, .45): m.g.cyl((-.16, y, 0), (-.16, y, .35), .022)
    m.dumbbells((1,)); return m
@move((-42, 16, (0, .0, .80), 2.3), {'upper-back': 3, 'lats': 3, 'trapezius': 2, 'biceps': 2, 'deltoids': 1})
def chest_row(b, t):
    m = Move(b, 48, (0, .25, .68), 0, -.35); m.tip(.6, (.19, .40, .012), (.2, -1, -.2)); m.arm(mix((.10, -.05, -1), (.42, .80, -.05), t), mix((.0, -.05, -1), (.05, -.10, -1), t), IN, pole=(.5, 1, .2)); m.g.bench(m.W((0, -.165, 1.50)), m.W((0, -.165, .93))); m.dumbbells(); return m
@move(C(-52, 8, (0, -.2, 1.0), 2.6), {'lats': 3, 'upper-back': 1, 'triceps': 1})
def straight_pulldown(b, t):
    m = Move(b, 18, (0, .12, .855)); a = lerp(125, 14, t); m.arm((.03, -sin(a), -cos(a)), (0, -sin(a + 8), -cos(a + 8)), (0, cos(a), -sin(a)), pole=(1, .3, .2)); g = m.barbell(False, .30); m.g.cable((0, g[1], g[2]), (0, -.95, 1.98)); return m
def pull(b, t, th0, x, stance, pole=(.15, -1, 0), low=.225, top=.862, r=0, gap=0):
    """Bar close to the legs, arms hanging straight from the shoulders. `low`: bar height at the bottom; `r`: hips turn round soft knees instead."""
    f = lerp(0, 1, t); th = th0 * (1 - (f if r else f ** 1.8)); k = 1 - th / th0; y, d = lerp(-.025 if r else -.082, -.112, k) - gap, lerp(-.10 if r else -.03, .125, k) - (.05 * sin(180 * k) if r else 0); back = Move(b, th, (0, 0, 0)).lift((0, -max(d, 0), -1)); drop = np.sqrt(.609 ** 2 - (x - back[0]) ** 2 - d ** 2)
    hy = y + d - back[1]
    if r: hz = .085 + np.sqrt(lerp(r, .7785, k) ** 2 - (hy - .04) ** 2); z = hz + back[2] - drop
    else: z = lerp(low, top + .515 - np.sqrt(.606 ** 2 - (x - .168) ** 2 - .125 ** 2), f); hz = z + drop - back[2]
    m = Move(b, th, (0, hy, hz), 0, -.35 * (1 - k)); m.foot((stance, .04, .085), pole, out=.15 if stance < .2 else .7); m.reach((x, y, z), (.6, 1, 0), BACK, dir=(0, 0, -1)); return m
@move((42, 10, (0, .05, .84), 2.5), {'gluteal': 3, 'hamstring': 3, 'lower-back': 3, 'quadriceps': 2, 'trapezius': 2, 'lats': 1})
def deadlift(b, t): m = pull(b, t, 60, .245, .13); m.barbell(); return m
@move((30, 10, (0, .08, .84), 2.5), {'hamstring': 3, 'gluteal': 3, 'lower-back': 2, 'trapezius': 1})
def rdl(b, t): m = pull(b, t, 70, .245, .12, r=.75); m.barbell(); return m
@move((30, 10, (0, .08, .84), 2.5), {'hamstring': 3, 'gluteal': 3, 'lower-back': 2, 'forearm': 1})
def db_rdl(b, t): m = pull(b, t, 70, .20, .12, r=.75, gap=.035); m.dumbbells(); return m
@move((52, 10, (0, .05, .84), 2.5), {'gluteal': 3, 'adductors': 3, 'quadriceps': 2, 'hamstring': 2, 'lower-back': 2, 'trapezius': 1})
def sumo(b, t): m = pull(b, t, 46, .15, .38, (.95, -1, .1), top=.80); m.barbell(); return m
@move((-38, 10, (0, -.05, .80), 2.3), {'lower-back': 3, 'gluteal': 3, 'hamstring': 3})
def hyperextension(b, t):
    m = Move(b, lerp(118, 46, t), (0, 0, .92), 0, -.1); m.leg((.05, .72, -.70), (0, .74, -.68), pole=(0, -1, -1), free=0.); m.reach(m.W((.045, -.145, 1.27)), (.8, .1, -.4), m.b.Rc @ np.array(BACK), open=1, dir=m.b.Rc @ np.array((-.8, 0, .5)), fix=1)
    m.g.pad((0, -.02, .70), (0, .17, .52), .36, .08); m.g.cyl((-.2, .64, .30), (.2, .64, .30), .045); m.g.cyl((0, .10, 0), (0, .10, .55), .03); m.g.cyl((0, .66, 0), (0, .66, .30), .025); m.g.cyl((0, .10, .05), (0, .66, .05), .025)
    def plate(o): A = o[('L', 1)][2] * [0, 1, 1]; f = n((0, .74, -.68)); q = np.array([0, f[2], -f[1]]); m.g.pad(A + f*.10 + q*.15, A + f*.10 - q*.07, .36, .03)
    m.after = plate; return m
@move(C(-35, 6, (0, 0, .95), 2.45), {'trapezius': 3, 'forearm': 1})
def shrug(b, t): m = Move(b); m.arm(SIDE[0], SIDE[1], IN, pole=(.3, 1, 0), shrug=1.5 * t); m.dumbbells(); return m

@move(C(-35, 6, (0, 0, .95), 2.45), {'trapezius': 3, 'forearm': 1})
def barbell_shrug(b, t): m = Move(b); m.arm((.10, -.15, -1), (.08, -.24, -1), BACK, pole=(.6, 1, 0), shrug=1.5 * t); m.barbell(); return m
@move((38, 14, (0, .10, .70), 2.42), {'chest': 3, 'lats': 2, 'triceps': 1})
def pullover(b, t):
    m = bridge(b, -84, (0, .40, .475)); a = lerp(108, -4, t); m.foot((.17, -.32, .085), (.2, -.6, 1), out=.25)
    m.arm((.02, sin(a), cos(a)), (-.30, sin(a - 14), cos(a - 14)), (-.3, sin(a), cos(a)), pole=(.8, sin(a) * .2 - cos(a), 0)); g = m.A[1]['grip']; g[0] = .045; m.A[1]['palm'] = IN
    d = np.array([0, sin(a - 14), cos(a - 14)]); c = g * [0, 1, 1]; m.g.cyl(c - d*.06, c + d*.10, .016); m.g.cyl(c + d*.06, c + d*.13, .075); m.g.cyl(c - d*.12, c - d*.05, .075); m.g.bench((0, .30, .385), (0, .66, .385), .9); return m

# ---------------------------------------------------------------- shoulders
@move(C(40, 6, (0, 0, 1.12), 2.75), dict(deltoids=3, triceps=2, trapezius=1))
def overhead_press(b, t): m = Move(b, -4 * (1 - t)); m.stand(.14); lo, hi = m.W((.25, -.155, 1.44)), m.lift((.1, 0, 1)) + np.array([.07, -.02, .598]); g = mix(lo, hi, t); g[1] = lerp(lo[1], hi[1], t ** 2); m.reach(g, (.45, -.55, -.7), dir=(0, 0, 1)); m.barbell(); return m
@move(C(45, 8, (0, 0, .92), 2.4), dict(deltoids=3, triceps=2, trapezius=1))
def db_press(b, t): m = Move(b, -6, (0, 0, .55)); m.sit(); m.reach(mix(m.S + np.array([.19, -.03, .10]), m.lift((.1, 0, 1)) + np.array([.03, -.02, .598]), t), (1, -.25, -.6), dir=(0, 0, 1)); m.g.seat(0, (m.W((0, .15, .88)), m.W((0, .15, 1.40)))); m.dumbbells(); return m
@move(C(45, 8, (0, 0, .92), 2.4), dict(deltoids=3, triceps=2, trapezius=1))
def arnold_press(b, t):
    m = Move(b, -6, (0, 0, .55)); m.sit(); k = min(1, t / .7); p = (-sin(180 * k), cos(180 * k), 0); lo = m.S + np.array([.03, -.26, .03]); hi = m.lift((.1, 0, 1)) + np.array([.03, -.02, .598]); g = mix(lo, hi, t); g[0] += .14 * sin(180 * t); g[1] = lerp(lo[1], hi[1], k)
    m.reach(g, mix((.25, -.6, -1), (1, -.25, -.6), k), p, dir=(0, 0, 1)); m.g.seat(0, (m.W((0, .15, .88)), m.W((0, .15, 1.40)))); m.dumbbells(); return m
@move(C(62, 6, (0, 0, .98), 2.45), dict(deltoids=3, trapezius=1))
def lateral_raise(b, t): m = Move(b, 5); a = lerp(15, 86, t); m.arm((sin(a), -.16, -cos(a)), (sin(a - 8), -.26, -cos(a - 8)), (-cos(a), 0, -sin(a)), pole=(.3, 1, -.2)); m.dumbbells(); return m
@move(C(62, 6, (.1, 0, .98), 2.5), dict(deltoids=3, trapezius=1))
def cable_lateral(b, t):
    m = Move(b, 3); m.hang((-1,)); a = lerp(4, 86, t); m.arm((sin(a), -.20, -cos(a)), (sin(a - 8), -.30, -cos(a - 8)), (-cos(a), 0, -sin(a)), sides=(1,), pole=(.3, 1, -.2)); m.after = lambda o: (m.g.cyl(o[1][3] - [0, .05, 0], o[1][3] + [0, .05, 0], .014), m.g.cable(o[1][3], (-.75, -.16, .12))); return m
@move(C(38, 6, (0, -.1, .98), 2.45), dict(deltoids=3, chest=1))
def front_raise(b, t): m = Move(b, -2); a = lerp(20, 90, t); m.arm((.05, -sin(a), -cos(a)), (0, -sin(a + 6), -cos(a + 6)), (0, cos(a), -sin(a)), pole=(1, .4, -.2)); m.dumbbells(); return m
@move((-40, 14, (0, 0, .82), 2.35), {'deltoids': 3, 'upper-back': 2, 'trapezius': 2})
def rear_fly(b, t): m = Move(b, 70, (0, .24, .80), 0, -.45); a = lerp(4, 80, t); m.arm((sin(a), -.05, -cos(a)), (sin(a - 14), -.12, -cos(a - 14)), (-cos(a), 0, -sin(a)), pole=(.3, .4, 1)); m.dumbbells(); return m
@move(C(-50, 8, (0, -.2, 1.0), 2.6), {'deltoids': 3, 'upper-back': 2, 'trapezius': 2, 'biceps': 1})
def face_pull(b, t):
    m = Move(b, -5, (0, .02, .862)); g = mix(m.lift((0, -1, .2)) + np.array([-.12, -.575, .12]), m.W((.20, -.13, 1.60)), t); m.reach(g, (1, .25, .15), mix((-.6, 0, -.8), (-.2, -1, 0), t), dir=mix((0, -1, .1), (0, -.3, 1), t)); q = (0, -1.10, 1.62); k = np.array([0, g[1] - .16, lerp(g[2], q[2], .25)])
    for s in (1, -1): m.g.cyl((s*g[0], g[1], g[2]), k, .011)
    m.g.cable(k, q); return m
@move(C(40, 6, (0, 0, .98), 2.5), dict(deltoids=3, trapezius=3, biceps=1))
def upright_row(b, t): m = Move(b); m.reach(mix(m.S + np.array([-.0, -.13, -.585]), m.W((.19, -.165, 1.24)), t), (1, -.05, .35), BACK, dir=(0, 0, -1)); m.barbell(); return m

# ---------------------------------------------------------------- arms
def curl_(b, t, palm=None, th=0, P=(0, .008, .866), u=(.10, -.10, -1), top=138, x=0, low=15, **k):
    m = Move(b, th, P); a = lerp(low, top, t); m.arm(u, (x, -sin(a), -cos(a)), palm or (0, -cos(a), sin(a)), pole=u if t > .12 else (.1, 1, -.3), **k); return m
ARMS = C(38, 6, (0, -.08, 1.0), 2.3)
@move(ARMS, dict(biceps=3, forearm=1))
def curl(b, t): m = curl_(b, t); m.barbell(r=.16); return m
@move(ARMS, dict(biceps=3, forearm=1))
def db_curl(b, t): m = curl_(b, t, u=(.14, -.10, -1), x=.10, low=20); m.dumbbells(); return m
@move(ARMS, dict(biceps=3, forearm=3))
def hammer(b, t): m = curl_(b, t, IN, u=(.17, 0, -1), x=.13, top=130, low=3); m.dumbbells(); return m
@move(ARMS, dict(biceps=3, forearm=1))
def cable_curl(b, t): m = curl_(b, t); g = m.barbell(False, .32); m.g.cable((0, g[1], g[2]), (0, -.72, .10)); return m
@move(C(35, 10, (0, 0, .75), 2.25), dict(biceps=3, forearm=1))
def incline_curl(b, t): m = curl_(b, t, None, -38, (0, 0, .56), (.16, .10, -1), 125, x=.28, low=4); m.sit(.21); m.g.bench(m.W((0, .145, .92)), m.W((0, .145, 1.72))); m.g.pad((0, -.24, .425), (0, .10, .425), .30); m.dumbbells(); return m
@move(C(35, 10, (0, -.12, .82), 2.15), dict(biceps=3, forearm=1))
def preacher(b, t):
    m = Move(b, 14, (0, .06, .55)); m.sit(.24); a = lerp(52, 160, t); u = (-.05, -.74, -.67); m.arm(u, (0, -sin(a), -cos(a)), (0, -cos(a), sin(a)), pole=(0, .3, -1)); m.g.seat(.06); m.barbell(r=.16)
    v = n(u) * [0, 1, 1]; e = m.lift(u) + n(u) * L1 + np.array([0, -v[2], v[1]]) * .085; e[0] = 0; m.g.pad(e + v*.09, e - v*.12, .52, .06); m.g.cyl((0, e[1] + .02, 0), (0, e[1] + .02, e[2] - .02), .03); return m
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
    m = Move(b, 0, (0, 0, .862)); a = lerp(126, 8, t); m.arm((.10, -.06, 1), (-.35, sin(a), cos(a)), (0, 0, 1) if False else IN, pole=(.25, -1, .3)); g = m.A[1]['grip']; g[0] = .045
    d = np.array([0, sin(a), cos(a)]); c = np.array([0, g[1], g[2]]); m.g.cyl(c - d*.06, c + d*.10, .016); m.g.cyl(c + d*.06, c + d*.13, .075); m.g.cyl(c - d*.12, c - d*.05, .075); return m
@move(C(-14, 6, (0, .05, 1.12), 2.7), dict(triceps=3))
def rope_extension(b, t):
    m = Move(b, 12, (0, -.02, .845)); m.foot((.10, -.22, .085), sides=(1,)); m.tip(.35, (.10, .15, .012), sides=(-1,)); a = lerp(122, 10, t); m.arm((.08, -.20, 1), (-.12, sin(a), cos(a)), IN, pole=(.25, -1, .3)); g = m.A[1]['grip']; g[0] = lerp(.06, .13, t)
    q = np.array([0, .95, .35]); k = g * [0, 1, 1]; k = k + n(q - k) * .20
    for s in (1, -1): m.g.cyl((s*g[0], g[1], g[2]), k, .011)
    m.g.cable(k, q); return m
@move((38, 16, (0, .16, .70), 2.42), dict(triceps=3))
def skull_crusher(b, t): m = lying(b, 'flat'); a = lerp(112, 6, t); m.arm((.0, .14, 1), (0, sin(a), cos(a)), (0, -cos(a), sin(a)), pole=(.12, -1, .2)); m.barbell(r=.16); return m
@move((40, 12, (0, 0, .80), 2.3), dict(triceps=3, deltoids=1))
def kickback(b, t): m = Move(b, 66, (0, .24, .80), 0, -.4); a = lerp(-12, 84, t); m.arm((.24, .95, -.12), (.10, sin(a), -cos(a)), IN, pole=(.2, 1, .5)); m.dumbbells(); return m

# ---------------------------------------------------------------- legs
def squat_(b, t, lo=(0, .27, .37), th0=42, th1=3, x=.17): m = Move(b, lerp(th0, th1, t), mix(lo, (0, .02, .855), t), 0, -.45 * (1 - t) * th0 / 42); m.foot((x, .04, .085), (.45, -1, .1), out=.35); return m
SQ = (42, 10, (0, .03, .86), 2.65)
@move(SQ, {'quadriceps': 3, 'gluteal': 3, 'adductors': 2, 'hamstring': 1, 'lower-back': 1})
def squat(b, t): m = squat_(b, t); m.reach(m.W((.31, .125, 1.40)), (.25, .35, -1), (0, -1, .2), dir=(0, .1, 1)); m.barbell(); return m
@move(SQ, dict(quadriceps=3, gluteal=2, adductors=2))
def front_squat(b, t): m = squat_(b, t, (0, .21, .36), 24, 0); m.reach(m.W((.30, -.120, 1.475)), m.b.Rc @ np.array((.35, -1, 0)), m.b.Rc @ np.array((0, .1, 1)), dir=m.b.Rc @ np.array((0, .5, .8)), fix=1); m.barbell(); return m
@move((48, 10, (0, .03, .80), 2.4), dict(quadriceps=3, gluteal=3, adductors=2))
def goblet_squat(b, t):
    m = squat_(b, t, (0, .22, .36), 28, 0, .2); g = m.W((.045, -.215, 1.23)); m.reach(g, (.35, -.2, -1), IN); u = m.b.Rc @ np.array((0, 0, 1.)); c = np.array([0, g[1], g[2]]); m.g.cyl(c - u*.06, c + u*.06, .018)
    for q in (1, -1): m.g.cyl(c + u*q*.055, c + u*q*.13, .08)
    return m
@move((28, 12, (0, -.15, .62), 2.3), dict(quadriceps=3, gluteal=2, adductors=2, hamstring=1))
def leg_press(b, t):
    m = Move(b, -52, (0, .30, .36)); d = np.array([0, -.70, .714]); r = lerp(.42, .755, t); m.foot(m.P + d * r + np.array([.15, 0, 0]), (.35, .6, 1), pitch=np.radians(-135), out=0); c = m.P + d * (r + .105); e = np.array([0, .714, .70])
    m.g.pad(c - e*.20, c + e*.20, .62, .04); m.g.pad(m.W((0, .155, .84)), m.W((0, .155, 1.72)), .36, .07); m.g.pad((0, .02, .24), (0, .40, .24), .36, .06); m.g.cyl((0, .2, 0), (0, .2, .22), .05)
    for s in (1, -1): m.g.cyl((s*.36, .25, .10), (s*.36, -.95, 1.32), .025); m.g.cyl((s*.36, -.75, 0), (s*.36, -.75, 1.12), .025); m.g.cyl((s*.31, c[1], c[2]), (s*.36, c[1], c[2]), .03); m.g.cyl((s*.27, .25, .40), (s*.27, .15, .40), .014)
    m.reach((.27, .20, .40), (.5, 1, 0), IN); return m
@move((34, 10, (0, 0, .80), 2.4), dict(quadriceps=3, gluteal=2, adductors=1))
def hack_squat(b, t):
    m = Move(b, -24, mix((0, .16, .46), (0, .30, .775), t)); m.foot((.15, -.12, .125), (.35, -1, .5), pitch=.0, out=.2); m.g.pad(m.W((0, .14, .84)), m.W((0, .14, 1.62)), .34, .06); m.g.pad((0, -.34, .02), (0, .04, .02), .60, .04)
    for s in (1, -1): p = m.W((s*.15, -.03, 1.475)); m.g.cyl(m.W((s*.15, .13, 1.475)), m.W((s*.15, -.10, 1.475)), .035); m.g.cyl(m.W((s*.24, -.12, 1.37)), m.W((s*.24, -.12, 1.49)), .014); m.g.cyl(m.W((s*.24, -.12, 1.49)), m.W((s*.24, .16, 1.49)), .014); m.g.cyl((s*.30, .05, .05), (s*.30, .85, 1.85), .022)
    m.reach(m.W((.24, -.12, 1.42)), (.4, -.2, -1), IN); return m
def split(b, t, rear, zlo, zhi, y=.10, **k):
    m = Move(b, 10, (0, y, lerp(zlo, zhi, t))); m.foot((.10, -.26, .085), (.1, -1, .1), sides=(1,), out=.05); m.foot(rear, (.05, -1, -.6), sides=(-1,), **k); m.arm((.24, .0, -1), (.16, -.03, -1), IN, pole=(.3, 1, 0)); m.dumbbells(); return m
@move((26, 10, (0, .12, .80), 2.45), dict(quadriceps=3, gluteal=3, adductors=2, hamstring=1))
def bulgarian(b, t): m = split(b, t, (.10, .67, .535), .50, .782, .10, pitch=2.5, out=0); m.g.pad((0, .55, .40), (0, .85, .40), .60); m.g.cyl((-.2, .7, 0), (-.2, .7, .4), .022); m.g.cyl((.2, .7, 0), (.2, .7, .4), .022); return m
@move((26, 10, (0, .10, .80), 2.45), dict(quadriceps=3, gluteal=3, adductors=2, hamstring=1))
def lunge(b, t): a = lerp(1.05, .75, t); return split(b, t, tiptoe(a, (.10, .53, .012)), .49, .765, .08, pitch=a, toe=a, out=0)
def seated_leg(b, a, th=-14):
    m = Move(b, th, (0, 0, .62)); m.leg((.07, -1, .02), (.0, -sin(a), -cos(a)), pole=(.05, -.3, 1), free=.15); m.g.seat(0, (m.W((0, .15, .86)), m.W((0, .15, 1.50))), .495, .33); m.reach((.24, .02, .56), (.4, 1, 0), IN)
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
    m = Move(b, 88, (0, 0, .62), 0, -.25); a = lerp(4, 112, t); m.leg((.03, 1, -.02), (0, cos(a), sin(a)), pole=(0, .1, -1), free=.35); m.reach((.23, -.62, .40), (.7, .2, .2), (0, 1, -.3), dir=(0, -.3, -1)); m.g.bench((0, -.75, .47), (0, .36, .47), .34)
    for s in (1, -1): m.g.cyl((s*.17, -.62, .40), (s*.27, -.62, .40), .015); m.g.cyl((s*.17, -.62, .40), (s*.13, -.62, .46), .015)
    def f(o): K, A = o[('L', 1)][1:3]; d = n(A - K); c = A - d*.05 + np.array([0, -d[2], d[1]])*.085; m.g.cyl((-.19, c[1], c[2]), (.19, c[1], c[2]), .042); m.g.cyl((.27, K[1], K[2]), (.27, c[1], c[2]), .018); m.g.cyl((.19, c[1], c[2]), (.27, c[1], c[2]), .014)
    m.after = f; return m
@move((28, 10, (0, 0, .52), 2.2), dict(gluteal=3, hamstring=2, quadriceps=1))
def hip_thrust(b, t):
    m = bridge(b, lerp(-48, -90, t), (0, .40, .475), head=.55); m.foot((.17, -.32, .085), (.2, -.6, 1), out=.25); c = m.W((0, -.150, .885)); m.reach((.30, c[1], c[2]), (.6, .6, -.2), (0, -1, -.3), dir=(0, -1, -.2)); m.g.bar(c[1], c[2], r=.16); m.g.cyl((-.14, c[1], c[2]), (.14, c[1], c[2]), .04); m.g.bench((0, .30, .385), (0, .66, .385), .9); return m
@move((28, 12, (0, 0, .30), 2.2), dict(gluteal=3, hamstring=2))
def glute_bridge(b, t):
    th = lerp(-92, -117, t); m = bridge(b, th, (0, .40, .012), (0, .125, 1.36), np.radians(-90 - th) * 1.6); m.foot((.13, -.42, .085), (.1, -.5, 1), out=.1)
    m.reach((.27, -.125, .012), (1, .3, .1), (0, 0, -1), dir=(0, -1, 0), fix=1, open=1); return m
@move((4, 8, (0, 0, .85), 2.4), dict(gluteal=3, hamstring=2))
def cable_kickback(b, t):
    m = Move(b, 24, (0, .02, .845), 0, -.3); m.foot((.09, .04, .085), sides=(-1,)); a = lerp(-14, 32, t); m.leg((.08, sin(a), -cos(a)), (.02, sin(a + lerp(74, 8, t)), -cos(a + lerp(74, 8, t))), sides=(1,), pole=(.1, -1, 0), free=.1)
    m.reach((.17, -.62, 1.13), (.5, .8, -.6), (0, 0, -1), dir=(0, -1, .1))
    for s in (1, -1): m.g.cyl((s*.26, -.62, 0), (s*.26, -.62, 1.13), .02)
    m.g.cyl((-.26, -.62, 1.13), (.26, -.62, 1.13), .016)
    def cuff(o): H, K, A, _ = o[('L', 1)]; f = n(A - K); c = A - f*.045; m.g.cyl(c - f*.022, c + f*.022, .046); m.g.cable(c + [0, -.045, 0], (.10, -.80, .10))
    m.after = cuff; return m
def tall(b, a): k = tiptoe(a, (.10, -.10, .112)); m = Move(b, 0, (0, k[1] - .02, k[2] + .781)); m.tip(a, (.10, -.10, .112)); return m
@move((-32, 6, (0, 0, .92), 2.45), dict(calves=3))
def calf_raise(b, t): a = lerp(-.28, .62, t); m = tall(b, a); m.g.pad((0, -.21, .05), (0, -.06, .05), .5, .10); m.arm(*SIDE, IN, pole=(.3, 1, 0)); m.dumbbells(); return m
@move((-32, 6, (0, 0, .92), 2.45), dict(calves=3))
def machine_calf(b, t):
    m = tall(b, lerp(-.28, .62, t)); m.g.pad((0, -.21, .05), (0, -.06, .05), .5, .10); m.g.pad((0, -.40, .02), (0, .52, .02), .12, .04); z = m.W((0, 0, 1.49))[2]
    for s in (1, -1): m.g.cyl((s*.15, -.10, z), (s*.15, .16, z), .038); m.g.cyl((s*.15, .16, z), (s*.15, .46, z + .02), .02); m.g.cyl((s*.27, -.12, z - .13), (s*.27, -.12, z + .02), .014); m.g.cyl((s*.27, -.12, z + .02), (s*.15, -.02, z + .035), .012)
    m.g.cyl((-.15, .46, z + .02), (.15, .46, z + .02), .025); m.g.cyl((0, .48, 0), (0, .48, 1.85), .035); m.reach((.27, -.12, z - .055), (.4, -.2, -1), IN); return m
@move((30, 8, (0, -.12, .70), 2.0), dict(calves=3))
def seated_calf(b, t):
    a = lerp(-.25, .55, t); k = tiptoe(a, (.13, -.50, .112)); m = Move(b, 2, (0, 0, .55)); m.tip(a, (.13, -.50, .112), (.1, -1, 1)); m.g.seat(0); m.g.pad((0, -.61, .05), (0, -.45, .05), .5, .10)
    def f(o): K = o[('L', 1)][1]; m.g.cyl((-.24, K[1] + .06, K[2] + .105), (.24, K[1] + .06, K[2] + .105), .045); m.g.cyl((0, K[1] + .06, K[2] + .12), (0, -.72, .75), .02); m.g.cyl((0, -.72, 0), (0, -.72, .80), .025); [m.g.cyl((s*.13, K[1] + .02, K[2] + .15), (s*.13, K[1] + .02, K[2] + .27), .014) for s in (1, -1)]
    K = b.H(1) + n(np.array(k) - b.H(1) + [0, -.02, .34]) * T1; m.reach((.13, K[1] + .02, K[2] + .21), (.6, .6, -.4), IN, dir=(0, -1, 0)); m.after = f; return m
def thigh_machine(b, a, side):
    m = Move(b, -14, (0, 0, .56)); m.leg((sin(a), -cos(a), .02), (sin(a) * .15, -.25, -1), pole=(sin(a), -cos(a), .6), free=0.); m.g.seat(0, (m.W((0, .15, .86)), m.W((0, .15, 1.50)))); m.reach((.24, .02, .52), (.4, 1, 0), IN)
    def f(o):
        for s in (1, -1): K = o[('L', s)][1]; q = np.array([s*cos(a), sin(a), 0]) * side; c = K + q*.095 + np.array([-s*sin(a), cos(a), 0])*.05; m.g.cyl(c - [0, 0, .09], c + [0, 0, .09], .04); m.g.cyl(c - [0, 0, .09], (0, -.16, .38), .018); A = o[('L', s)][2]; m.g.cyl(A + [-.07, -.03, -.105], A + [.07, -.03, -.105], .018)
    m.after = f; return m
@move(C(62, 18, (0, -.15, .72), 2.0), dict(adductors=3))
def adductor(b, t): return thigh_machine(b, lerp(50, 9, t), -1)
@move(C(62, 18, (0, -.15, .72), 2.0), dict(gluteal=3, hip=2))
def abductor(b, t): return thigh_machine(b, lerp(9, 48, t), 1)

# ---------------------------------------------------------------- core
@move((40, 16, (0, .02, .22), 2.0), dict(abs=3, obliques=1))
def crunch(b, t): m = Move(b, -90, (0, 0, .115), lerp(0, .62, t), lerp(.1, .35, t)); m.foot((.12, -.44, .085), (.1, -.4, 1), out=.1); Rc = m.b.Rc; m.reach(m.W((.105, .035, 1.61)), Rc @ np.array((1, -.45, .1)), Rc @ np.array((-1, -.1, 0)), open=1, dir=Rc @ np.array((-.35, .9, .1)), fix=1); return m
@move((38, 10, (0, -.05, .95), 2.5), dict(abs=3, obliques=2))
def cable_crunch(b, t):
    m = Move(b, lerp(12, 30, t), (0, .12, .50), lerp(.05, 1.0, t), .3); m.leg((.08, -.08, -1), (0, 1, -.03), pole=(0, -1, 0), free=1.0); Rc = m.b.Rc; g = m.W((.150, -.16, 1.57)); m.reach(g, Rc @ np.array((.5, -.9, -.6)), IN, dir=Rc @ np.array((0, -.1, 1))); q = np.array([0, -.95, 2.0]); k = g * [0, 1, 1]; k = k + n(q - k) * .40
    for s in (1, -1): m.g.cyl((s*g[0], g[1], g[2]), k, .011)
    m.g.cable(k, q); return m
@move(C(24, 6, (0, -.08, 1.28), 2.75), dict(abs=3, hip=2, quadriceps=1, obliques=1))
def leg_raise(b, t):
    a = lerp(4, 96, t); m = Move(b, -14 * t, (0, lerp(0, .06, t), hung(b, .27, 2.25, -14 * t, lerp(0, .06, t)))); m.reach((.27, -.03, 2.25), (1, -.2, -.3), dir=(0, 0, 1)); m.leg((.04, -sin(a), -cos(a)), (0, -sin(a - 10), -cos(a - 10)), pole=(0, -cos(a), sin(a)), free=.5); frame_bar(m, 2.25); return m
@move(C(30, 8, (0, -.08, 1.0), 2.6), dict(abs=3, quadriceps=2, obliques=1))
def chair_raise(b, t):
    a = lerp(3, 92, t); m = Move(b, -8 * t, (0, lerp(.02, -.035, t), 1.0)); m.leg((.04, -sin(a), -cos(a)), (0, -sin(a - 10), -cos(a - 10)), pole=(0, -cos(a), sin(a)), free=.5); m.arm((.16, .02, -1), (.0, -1, .06), IN, pole=(.2, 1, -.4)); g = m.A[1]['grip']; e = m.lift((.16, .02, -1)) + n((.16, .02, -1)) * L1
    m.g.pad((0, .165, .92), (0, .165, 1.62), .30); m.g.cyl((0, .23, 0), (0, .23, 1.62), .035); m.g.cyl((-.25, .23, e[2] - .09), (.25, .23, e[2] - .09), .025); m.g.cyl((-.25, .23, .02), (.25, .23, .02), .025)
    for s in (1, -1): m.g.cyl((s*e[0], e[1] + .06, e[2] - .075), (s*e[0], g[1] + .10, e[2] - .075), .035); m.g.cyl((s*.25, .23, 0), (s*.25, .23, e[2] - .09), .025); m.g.cyl((s*e[0], .23, e[2] - .09), (s*e[0], g[1], e[2] - .09), .02); m.g.cyl((s*e[0], g[1], e[2] - .09), (s*g[0], g[1], g[2] + .07), .015)
    return m
@move((50, 12, (0, .05, .30), 2.1), {'abs': 3, 'obliques': 2, 'lower-back': 1, 'gluteal': 1})
def plank(b, t):
    a = 8 + .8 * t; A = tiptoe(1.1, (0, .82, .012)); m = Move(b, 90 - a, A + np.array([0, -cos(a), sin(a)]) * .783, 0, -.2); m.tip(1.1, (.07, .82, .012), (0, 0, -1)); m.reach((.15, m.S[1] - .30, .072), (.2, .3, -1), IN, dir=(0, -1, 0)); return m
@move((90, 0, (0, 0, .85), 1.85), {})
def body(b, t): raise NotImplementedError
