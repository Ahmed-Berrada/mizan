"""Tint the renders for each theme and write the app's images and their index.
export.py <render dir> [names]   (run from the repository root)"""
import glob, os, re, sys, cv2, numpy as np
from concurrent.futures import ProcessPoolExecutor
from PIL import Image
sys.path.insert(0, os.path.dirname(__file__))
from exercises import OF
G, OUT, INDEX = sys.argv[1], 'apps/mobile/assets/figures', 'apps/mobile/src/lib/figures.data.ts'
src = open(os.path.join(os.path.dirname(__file__), 'moves.py')).read()
hx = lambda h: np.array([int(h[i:i+2], 16) for i in (1, 3, 5)]) / 255
T = {'dark': ('#8b9aae', '#3c4b5f', '#2b5a72', '#2f9dcb', '#8ee8ff'), 'light': ('#c3cfdb', '#53647a', '#a5d3f0', '#3a97da', '#003f80')}
rd = lambda p: np.asarray(Image.open(p).convert('RGBA'), 'f') / 255
NAMES = {'chest': 'Chest', 'deltoids': 'Shoulders', 'triceps': 'Triceps', 'biceps': 'Biceps', 'forearm': 'Forearms', 'lats': 'Lats', 'upper-back': 'Upper back', 'trapezius': 'Trapezius', 'abs': 'Abs', 'obliques': 'Obliques', 'lower-back': 'Lower back', 'gluteal': 'Glutes', 'hip': 'Outer hip', 'quadriceps': 'Quadriceps', 'hamstring': 'Hamstrings', 'adductors': 'Adductors', 'calves': 'Calves'}
SLOW_DOWN = {'chin_up', 'pull_up', 'pulldown', 'close_pulldown', 'cable_row', 'row', 'db_row', 'chest_row'}
cv2.setNumThreads(1)
def tint(p, th):
    s, i = rd(p + '-s.png'), rd(p + '-i.png'); al = s[..., 3:]; sh = cv2.bilateralFilter(s[..., :3].mean(-1), 5, .06, 1.6)[..., None]; d = i[..., :3]
    g = d.min(-1, keepdims=True); q = np.clip(d - g, 0, 1); b = np.clip(1 - g - q.sum(-1, keepdims=True), 0, 1); c = [hx(x) for x in T[th]]
    l = np.clip((sh / .8 - .5) * 1.3 + .54, .05, 1.2); act = q.sum(-1, keepdims=True) > .5; lm = np.where(act, .28 + .8 * l, l)
    o = (c[0] * b + c[2] * q[..., 2:] + c[3] * q[..., 1:2] + c[4] * q[..., :1]) * lm + c[1] * g * (.55 + .7 * l)
    return (np.clip(np.concatenate([o, al], -1), 0, 1) * 255 + .5).astype('u1')
def times(n, up, down, top, low):
    inv = lambda y: .5 - np.sin(np.arcsin(1 - 2 * y) / 3)  # inverse of t²(3-2t): slow at both ends
    k = np.arange(n) / (n - 1); e = np.concatenate([[0], inv((k[:-1] + k[1:]) / 2), [1]]); seq = list(range(n)); d = list(np.diff(e) * up); d[-1] += top; d2 = list(np.diff(e)[::-1] * down); d2[-1] += low
    d[-1] += d2[0]; d[0] += d2[-1]; return seq + seq[-2:0:-1], d + d2[1:-1]
def one(n):
    P = sorted(x[:-6] for x in glob.glob(f'{G}/{n}-??-s.png')); clk = (2.2, 2.6, .1, .3) if n == 'body' else (.9, 1.8, .35, .3)
    for th in T:
        F = [tint(p, th) for p in P]
        if n == 'body': m = np.max([f[..., 3] for f in F], 0) > 12; ys, xs = np.where(m); F = [f[ys.min():ys.max()+1, xs.min():xs.max()+1] for f in F]
        seq, d = times(len(F), *clk); im = [Image.fromarray(f, 'RGBA') for f in F]; fs = [im[k] for k in seq]
        fs[0].save(f'{OUT}/{n}-{th}.webp', save_all=True, append_images=fs[1:], duration=[max(17, round(x * 1000)) for x in d], loop=0, quality=72, method=3, alpha_quality=70)
        im[len(im) // 2 if n != 'body' else 0].save(f'{OUT}/{n}-{th}-still.webp', quality=82, method=4)
    return n, im[0].size
GROUPS = ['chest', 'deltoids', 'triceps', 'biceps', 'forearm', 'lats', 'upper-back', 'trapezius', 'abs', 'obliques', 'neck', 'lower-back', 'gluteal', 'hip', 'quadriceps', 'hamstring', 'adductors', 'calves', 'shin', 'serratus']
LIB = {'chest': ['chest'], 'shoulders': ['deltoids'], 'triceps': ['triceps'], 'biceps': ['biceps'], 'forearms': ['forearm'], 'lats': ['lats'], 'middle_back': ['upper-back'], 'traps': ['trapezius'], 'abdominals': ['abs', 'obliques'], 'neck': ['neck'], 'lower_back': ['lower-back'], 'glutes': ['gluteal'], 'abductors': ['hip'], 'quadriceps': ['quadriceps'], 'hamstrings': ['hamstring'], 'adductors': ['adductors'], 'calves': ['calves']}
def body_map():
    """Front and back side by side, then one see-through layer per muscle and strength."""
    sh = [rd(f'{G}/map-{v}-s.png') for v in ('front', 'back')]; X = lambda a: np.concatenate([a[0][:, 20:-20], a[1][:, 20:-20]], 1); S = X(sh); l = np.clip((S[..., :3].mean(-1, keepdims=True) / .8 - .5) * 1.3 + .54, .05, 1.2)
    ids = [X([rd(f'{G}/map-{v}-{k}.png')[..., :3] for v in ('front', 'back')]) for k in range(7)]
    for th in T:
        c = [hx(x) for x in T[th]]; sv = lambda rgb, a, n: Image.fromarray((np.clip(np.concatenate([rgb * (a > 0), a], -1), 0, 1) * 255 + .5).astype('u1'), 'RGBA').save(f'{OUT}/map-{n}-{th}.webp', quality=75, method=4, alpha_quality=60)
        sv(c[0] * l, S[..., 3:], 'base')
        for m, gs in LIB.items():
            a = sum(ids[GROUPS.index(g) // 3][..., GROUPS.index(g) % 3:][..., :1] for g in gs); a = np.where(a < .08, 0, a)
            for lv in (3, 2): sv(c[lv + 1] * (.28 + .8 * l), np.clip(a, 0, 1), f'{m}-{lv}')
def index():
    lv = dict(re.findall(r"^@move\(.*?, (dict\([^)]*\)|\{[^}]*\})\)\ndef (\w+)", src, re.M) and [(n, eval(d)) for d, n in re.findall(r"^@move\(.*?, (dict\([^)]*\)|\{[^}]*\})\)\ndef (\w+)", src, re.M)])
    req = lambda f: f"require('../../assets/figures/{f}.webp')"; have = [n for n in ['body', *lv] if os.path.exists(f'{OUT}/{n}-dark.webp')]
    o = ['// Written by figures/export.py. Do not edit by hand.', "import type { Figure } from './figures';", '', 'export const FIGURES = {']
    for n in dict.fromkeys(have):
        w, h = Image.open(f'{OUT}/{n}-dark-still.webp').size; ms = sorted(lv.get(n, {}).items(), key=lambda x: -x[1]); label = {**NAMES, 'hip': 'Hip flexors'} if n == 'leg_raise' else NAMES
        o += [f'  {n}: {{', f"    moving: {{ dark: {req(n + '-dark')}, light: {req(n + '-light')} }},", f"    still: {{ dark: {req(n + '-dark-still')}, light: {req(n + '-light-still')} }},", f'    ratio: {w} / {h},', '    muscles: [' + ', '.join(f"['{label[g]}', {v}]" for g, v in ms) + '],', '  },']
    w, h = Image.open(f'{OUT}/map-base-dark.webp').size
    o += ['} satisfies Record<string, Figure>;', '', '/** Exercise -> [movement, true when it is exactly the one drawn]. */', 'export const FIGURE_OF: Record<string, readonly [keyof typeof FIGURES, boolean]> = {'] + [f"  '{i}': ['{m}', {str(x).lower()}]," for i, (m, x) in OF.items() if m in have] + ['};', '', '/** Body map: the base, then a layer per library muscle, strong or medium. */', f'export const MAP_RATIO = {w} / {h};', f"export const MAP_BASE = {{ dark: {req('map-base-dark')}, light: {req('map-base-light')} }};", 'export const MAP_LAYERS = {']
    o += [f"  '{m.replace('_', ' ')}': {{ strong: {{ dark: {req(f'map-{m}-3-dark')}, light: {req(f'map-{m}-3-light')} }}, medium: {{ dark: {req(f'map-{m}-2-dark')}, light: {req(f'map-{m}-2-light')} }} }}," for m in LIB] + ['};', '']
    open(INDEX, 'w').write('\n'.join(o))
if __name__ == '__main__':
    names = sys.argv[2].split(',') if len(sys.argv) > 2 else sorted({re.sub(r'-\d\d-s\.png$', '', os.path.basename(p)) for p in glob.glob(f'{G}/*-??-s.png')})
    with ProcessPoolExecutor(4) as ex:
        maps = ex.submit(body_map)
        for r in ex.map(one, [n for n in names if n != 'map']): print(*r)
        maps.result()
    index()
