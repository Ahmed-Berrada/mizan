"""Contact sheet of a preview render, to check movements by eye: sheet.py <render dir> <names> <frames> <out.png>"""
import sys, numpy as np
from PIL import Image, ImageDraw
G, names, N, out = sys.argv[1], sys.argv[2].split(','), int(sys.argv[3]), sys.argv[4]
rd = lambda p: np.asarray(Image.open(p).convert('RGBA'), 'f') / 255
w, h = Image.open(f'{G}/{names[0]}-00-s.png').size; C = 6 // N * N; o = Image.new('RGB', (w * C, h * -(-len(names) * N // C)), (5, 8, 13)); d = ImageDraw.Draw(o)
for k, nm in enumerate(names):
    for i in range(N):
        s, q = rd(f'{G}/{nm}-{i:02d}-s.png'), rd(f'{G}/{nm}-{i:02d}-i.png')[..., :3]; g = q.min(-1, keepdims=True); c = q - g; act = c.sum(-1, keepdims=True); col = c[..., :1] * [.55, .91, 1] + c[..., 1:2] * [.18, .62, .8] + c[..., 2:] * [.17, .4, .5]; rgb = s[..., :3] * (np.where(act > .5, col * 1.3, 1)) * np.where(g > .5, .5, 1)
        im = Image.fromarray((np.clip(np.dstack([rgb, s[..., 3]]), 0, 1) * 255).astype('u1')); p = ((k * N + i) % C * w, (k * N + i) // C * h); o.paste(im, p, im)
    d.text(((k * N) % C * w + 6, (k * N) // C * h + 4), nm, fill=(140, 230, 255))
o.save(out)
