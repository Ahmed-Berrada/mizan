"""Every movement keeps human joints: run with `uv run --with numpy --with pytest pytest figures`."""
import os, sys
import numpy as np, pytest
sys.path.insert(0, os.path.dirname(__file__))
import moves
from exercises import OF
from pose import Body, n


class Bones:
    """Just the skeleton: same arm and leg solving as the real body, without its points."""
    names = []
    V = np.zeros((2, 3)); K = np.zeros(2, int); A = np.zeros(2, int); arm = np.zeros(2, bool); span = arm; side = np.zeros(2, int); out = None
    frame, pose, _arm, _leg = Body.frame, Body.pose, Body._arm, Body._leg


def knee_side(b, H, K, A):
    """Positive when the shin folds towards the back of the thigh (the body faces -y)."""
    ku, kf = n(K - H), n(A - K)
    return kf @ np.cross(b.Rp @ np.array([1., 0, 0]), ku)


def elbow_side(b, s):
    """With the hand below the shoulder, how far a bent forearm points in front of the chest (negative: behind the back)."""
    S, E, W, *_ = b.out[s]
    return n(W - E) @ (b.Rc @ np.array([0, -1., 0]))


MOVES = [m for m in moves.M if m != 'body']


@pytest.mark.parametrize('name', MOVES)
def test_joints(name):
    b = Bones(); last = None
    for t in np.linspace(0, 1, 9):
        moves.M[name](b, t).go(); pts = []
        for s in (1, -1):
            S, E, W, _, bend, *_ = b.out[s]; H, K, A, knee = b.out[('L', s)]
            assert bend < 158 and knee < 158, 'folded further than a human can'
            if bend > 40 and (W - S) @ (b.Rc @ np.array([0, 0, 1.])) < -.10: assert elbow_side(b, s) > -.35, 'forearm folds behind the back'
            if knee > 25:
                assert knee_side(b, H, K, A) > 0, 'knee bends the wrong way'
            assert min(E[2], W[2], K[2], A[2]) > .02, 'through the floor'
            pts += [E, W, K, A]
        pts = np.array(pts)
        if last is not None: assert np.abs(pts - last).max() < .30, 'a joint jumps between two images'
        last = pts


def test_every_animation_is_used_and_exists():
    assert {m for m, _ in OF.values()} == set(MOVES)


def test_a_backwards_knee_is_caught():
    b = Bones(); moves.M['squat'](b, 0).go(); H, K, A, _ = b.out[('L', 1)]
    back = n(np.cross(b.Rp @ np.array([1., 0, 0]), n(K - H)))
    assert knee_side(b, H, K, A) > 0 > knee_side(b, H, K, A - 2 * back * ((A - K) @ back))


def test_a_backwards_elbow_is_caught():
    b = Bones(); moves.M['bench'](b, 0).go(); S, E, W, *rest = b.out[1]; assert elbow_side(b, 1) > .5
    b.out[1] = (S, E, 2 * E - W, *rest); assert elbow_side(b, 1) < -.35


def test_presses_finish_with_the_arms_almost_straight():
    for name in ('bench', 'overhead_press', 'db_press', 'overhead_extension', 'pushdown', 'push_up'):
        b = Bones(); moves.M[name](b, 1).go(); assert b.out[1][4] < 42, name


def play(name, steps=5):
    b = Bones()
    for t in np.linspace(0, 1, steps): m = moves.M[name](b, t); _, gear = m.go(); yield t, b, m, gear


def gap(p, q, a, b):
    """Shortest distance between two segments."""
    u, v = np.linspace(p, q, 25), np.linspace(a, b, 25); return np.linalg.norm(u[:, None] - v[None], axis=2).min()


@pytest.mark.parametrize('name', MOVES)
def test_hands_hold_the_grip_and_feet_reach_their_place(name):
    for t, b, m, _ in play(name):
        for s in (1, -1):
            _, _, W, grip, _, g, p, _ = b.out[s]; assert np.linalg.norm(W + g * .078 + p * .03 - grip) < .015, f'hand off the bar at {t}'
            assert np.linalg.norm(b.out[('L', s)][2] - m.L[s]['ankle'] * [s, 1, 1]) < .012, f'foot off its place at {t}'


# Bones in the middle of the flesh: nothing solid may come closer than this to them.
FLESH = dict(trunk=.05, thigh=.035, shin=.022, arm=.022, forearm=.018)


@pytest.mark.parametrize('name', MOVES)
def test_no_equipment_through_the_body_or_the_floor(name):
    for t, b, _, gear in play(name):
        parts = [('trunk', b.W((0, .01, 1.0)), b.W((0, .01, 1.42)))]
        for s in (1, -1):
            S, E, W, *_ = b.out[s]; H, K, A, _ = b.out[('L', s)]
            parts += [('arm', moves.mix(S, E, .2), E), ('forearm', E, moves.mix(E, W, .8)), ('thigh', moves.mix(H, K, .25), K), ('shin', K, A)]
        if name == 'cable_kickback': parts = [x for x in parts if x[0] != 'shin']  # it wears a cuff there
        for kind, p, q, r, *k in gear:
            p, q = np.array(p, float), np.array(q, float); assert min(p[2], q[2]) > -.01
            if kind == 'cyl' and abs(p[2] - q[2]) < .001: assert p[2] - r > -.01, 'weight through the floor'
            for part, a, c in parts: assert kind == 'pad' or gap(p, q, a, c) > r + FLESH[part], f'{kind} {r} through the {part} at {t}'


@pytest.mark.parametrize('name', MOVES)
def test_two_dumbbells_do_not_meet(name):
    for t, _, _, gear in play(name):
        ends = [(np.array(p) + q) / 2 for kind, p, q, r, *_ in gear if kind == 'cyl' and abs(r - .058) < 1e-6]
        if len(ends) == 4: assert min(np.linalg.norm(x - y) for x in ends[:2] for y in ends[2:]) > .085, t


# Elbow or knee bend in degrees: (movement, start, end), each as (least, most).
STRAIGHT, FULL = (0, 34), (100, 158)
ELBOWS = [(m, FULL, STRAIGHT) for m in 'bench incline decline close_bench db_bench db_incline chest_press push_up dip overhead_press db_press arnold_press overhead_extension rope_extension skull_crusher pushdown rope_pushdown'.split()] \
    + [(m, STRAIGHT, FULL) for m in 'pull_up chin_up pulldown close_pulldown cable_row row db_row curl db_curl hammer cable_curl incline_curl preacher'.split()] \
    + [(m, STRAIGHT, STRAIGHT) for m in 'fly incline_fly cable_fly pec_deck reverse_deck rear_fly lateral_raise cable_lateral front_raise straight_pulldown pullover shrug barbell_shrug deadlift sumo rdl db_rdl leg_raise'.split()]
KNEES = [('squat', (110, 158), STRAIGHT), ('front_squat', (110, 158), STRAIGHT), ('goblet_squat', (110, 158), STRAIGHT), ('hack_squat', FULL, STRAIGHT), ('leg_press', FULL, (15, 40)), ('deadlift', (70, 110), STRAIGHT), ('sumo', (70, 110), STRAIGHT),
    ('rdl', (15, 40), STRAIGHT), ('db_rdl', (15, 40), STRAIGHT), ('leg_extension', (75, 120), STRAIGHT), ('leg_curl', STRAIGHT, FULL), ('seated_leg_curl', STRAIGHT, (85, 130)), ('hip_thrust', (90, 130), (70, 100)), ('calf_raise', STRAIGHT, STRAIGHT), ('machine_calf', STRAIGHT, STRAIGHT), ('leg_raise', STRAIGHT, STRAIGHT), ('chair_raise', STRAIGHT, STRAIGHT)]


@pytest.mark.parametrize('name,start,end,at', [(*x, 'elbow') for x in ELBOWS] + [(*x, 'knee') for x in KNEES])
def test_full_range(name, start, end, at):
    bends = [b.out[1][4] if at == 'elbow' else b.out[('L', 1)][3] for _, b, *_ in play(name, 2)]
    for bend, (least, most) in zip(bends, (start, end)): assert least <= bend <= most, bends


def test_a_deadlift_starts_on_the_floor_and_stays_close_to_the_legs():
    for name in ('deadlift', 'sumo'):
        _, _, _, gear = next(play(name)); assert abs(min(p[2] - r for kind, p, q, r in gear if kind == 'cyl' and r > .1)) < .01
    for name in ('deadlift', 'sumo', 'rdl'):
        for t, b, m, _ in play(name):
            y, z = m.A[1]['grip'][1:]; H, K, A, _ = b.out[('L', 1)]; top, low = (H, K) if z > K[2] else (K, A)
            ahead = moves.lerp(low[1], top[1], (z - low[2]) / (top[2] - low[2])) - y; assert .02 < ahead < .20, (name, t, ahead)


def test_toes_stay_flat_and_still_on_tiptoe():
    for name in ('push_up', 'plank', 'lunge', 'chest_row', 'calf_raise', 'machine_calf', 'seated_calf'):
        balls = []
        for _, _, m, _ in play(name):
            foot = m.L[-1]; assert foot['toe'] == foot['pitch']; balls.append(foot['ankle'] - moves.tiptoe(foot['pitch'], (0, 0, 0)))
        assert np.ptp(np.array(balls), axis=0).max() < .001, name
