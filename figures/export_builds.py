"""Standing bodies -> the app: export_builds.py <render dir> (from the repository root, after render_builds.py)
One loop, one still and one sheet of angles per build, the same for both themes; the outline of each muscle for each angle."""
import glob, os, sys, cv2, numpy as np
from concurrent.futures import ProcessPoolExecutor
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from builds import BUILDS, GROUPS, IDLE, SECONDS, TURN, code
D, OUT, INDEX = sys.argv[1], 'apps/mobile/assets/figures', 'apps/mobile/src/lib/milon.data.ts'
COLS, TW, TH, IW, IH = 6, 360, 800, 396, 880  # sheet of the turn, then size of the loop
LIB = {'chest': ['chest'], 'shoulders': ['deltoids'], 'triceps': ['triceps'], 'biceps': ['biceps'], 'forearms': ['forearm'], 'lats': ['lats'], 'middle back': ['upper-back'], 'traps': ['trapezius'], 'abdominals': ['abs', 'obliques'], 'neck': ['neck'], 'lower back': ['lower-back'], 'glutes': ['gluteal'], 'abductors': ['hip'], 'quadriceps': ['quadriceps'], 'hamstrings': ['hamstring'], 'adductors': ['adductors'], 'calves': ['calves']}
cv2.setNumThreads(1)
def clean(p, w, h):
    im = np.asarray(Image.open(p).convert('RGBA')).copy(); im[..., :3] = cv2.bilateralFilter(im[..., :3], 5, 14, 1.6); a = im[..., 3:].astype('f') / 255
    pre = np.dstack([im[..., :3] * a, im[..., 3]]).astype('f'); s = cv2.resize(pre, (w, h), interpolation=cv2.INTER_AREA); al = np.maximum(s[..., 3:] / 255, 1e-4)
    return Image.fromarray((np.dstack([np.clip(s[..., :3] / al, 0, 255), s[..., 3]]) + .5).astype('u1'), 'RGBA')
def outlines(p):
    """Muscle -> closed outlines in thousandths of the picture's height."""
    im = np.asarray(Image.open(p).convert('RGBA')).astype(int); H = im.shape[0]; out = {}
    for m, gs in LIB.items():
        k = np.zeros(im.shape[:2], 'u1')
        for g in gs: k |= (np.abs(im[..., :3] - code(GROUPS.index(g))).max(-1) < 12).astype('u1') & (im[..., 3] > 128)
        k = cv2.morphologyEx(cv2.morphologyEx(k, cv2.MORPH_CLOSE, np.ones((5, 5), 'u1')), cv2.MORPH_OPEN, np.ones((3, 3), 'u1')); rings = []
        for c in cv2.findContours(k, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)[0]:
            if cv2.contourArea(c) < 200: continue
            q = np.round(cv2.approxPolyDP(c, 1.8, True)[:, 0] * 1000 / H).astype(int)
            if len(q) > 2: rings.append(' '.join(f'{x} {y}' for x, y in np.diff(q, axis=0, prepend=0)))
        if rings: out[m] = rings
    return out
def one(k):
    P = [f'{D}/{k}-idle-{i:02d}.png' for i in range(len(IDLE))]; im = [clean(p, IW, IH) for p in P]; ends = [*IDLE[1:], 1 + IDLE[0]]; ms = [max(20, round((b - a) * SECONDS * 1000)) for a, b in zip(IDLE, ends)]
    im[0].save(f'{OUT}/milon-{k}-idle.webp', save_all=True, append_images=im[1:], duration=ms, loop=0, quality=62, method=4, alpha_quality=60); im[0].save(f'{OUT}/milon-{k}-still.webp', quality=84, method=6)
    sheet = Image.new('RGBA', (TW * COLS, TH * -(-TURN // COLS)))
    for i in range(TURN): sheet.paste(clean(f'{D}/{k}-turn-{i:02d}.png', TW, TH), (i % COLS * TW, i // COLS * TH))
    sheet.save(f'{OUT}/milon-{k}-turn.webp', quality=74, method=6, alpha_quality=70)
    return k, [outlines(f'{D}/{k}-id-{i:02d}.png') for i in range(TURN)]
if __name__ == '__main__':
    have = [k for k in BUILDS if os.path.exists(f'{D}/{k}-idle-{len(IDLE) - 1:02d}.png') and os.path.exists(f'{D}/{k}-id-{TURN - 1:02d}.png')]
    with ProcessPoolExecutor(4) as ex: R = dict(ex.map(one, have))
    req = lambda f: f"require('../../assets/figures/{f}.webp')"
    o = ['// Written by figures/export_builds.py. Do not edit by hand.', '', f'export const MILON_RATIO = {IW} / {IH};', f'export const TURN = {{ angles: {TURN}, columns: {COLS}, rows: {-(-TURN // COLS)} }};', '', 'export const MILON = {']
    o += [f"  {k}: {{ idle: {req(f'milon-{k}-idle')}, still: {req(f'milon-{k}-still')}, turn: {req(f'milon-{k}-turn')} }}," for k in have] + ['};', '']
    names = list(LIB); o += [f'export const MUSCLE_NAMES = {names!r} as const;', '', '/** Build -> angle -> "muscle:outline;outline", each point from the one before, in thousandths of the height. */', 'export const OUTLINES: Record<keyof typeof MILON, readonly string[]> = {']
    for k in have: o += [f'  {k}: ['] + ["    '" + '|'.join(f"{names.index(m)}:{';'.join(r)}" for m, r in a.items()) + "'," for a in R[k]] + ['  ],']
    open(INDEX, 'w').write('\n'.join(o + ['};', '']))
    size = lambda s: sum(os.path.getsize(f) for f in glob.glob(f'{OUT}/milon-*{s}.webp')) / 1e6; print(have, 'MB', {s: round(size(s), 2) for s in ('idle', 'still', 'turn')}, 'index', round(os.path.getsize(INDEX) / 1e6, 2))
