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
