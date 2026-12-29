"""The bodies drawn standing. Name -> (body mass index, soft). Same list in packages/core/src/build.ts."""
import numpy as np
BUILDS = {**{f'lean{i}': (v, False) for i, v in enumerate((18, 20, 22, 24, 26.5, 29, 32))}, **{f'soft{i}': (v, True) for i, v in enumerate((22, 25, 28.5, 32))}}
GROUPS = ['chest', 'deltoids', 'triceps', 'biceps', 'forearm', 'lats', 'upper-back', 'trapezius', 'abs', 'obliques', 'neck', 'lower-back', 'gluteal', 'hip', 'quadriceps', 'hamstring', 'adductors', 'calves']
TURN = 24  # angles of a full turn
BLINK = .62  # when he blinks, on a loop from 0 to 1
SECONDS = 6.5
_even = np.arange(26) / 26
IDLE = sorted([t for t in _even if abs(t - BLINK) > .022] + [BLINK + d for d in (-.022, -.010, 0., .010, .022)])  # closer images while he blinks
def code(i): return (40 + 40 * (i % 6), 40 + 40 * (i // 6), 200)
