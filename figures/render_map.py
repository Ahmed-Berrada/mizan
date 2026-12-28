"""Front and back views with one flat colour per muscle, for the body map: render_map.py <data dir> <out dir>"""
import os, sys; ARGS = sys.argv[1:3]; sys.argv = [sys.argv[0], *ARGS, '', '1', '300', '640', '32']
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'render.py')).read().split('for name in names:')[0])
GROUPS = ['chest', 'deltoids', 'triceps', 'biceps', 'forearm', 'lats', 'upper-back', 'trapezius', 'abs', 'obliques', 'neck', 'lower-back', 'gluteal', 'hip', 'quadriceps', 'hamstring', 'adductors', 'calves', 'shin', 'serratus']
V = breathe(b, 0); me.vertices.foreach_set('co', V.astype('f').ravel()); me.update()
for view_name, az in (('front', 90), ('back', 270)):
    AZ = az; CAM['body'] = (az, 0, (0, 0, .865), 1.86 * 640 / 300 * .46 * 2.18 / 2.0); view('body'); setm('clay'); sc.cycles.samples = 32
    me.polygons.foreach_set('material_index', np.where(fa == -1, 4, 0).astype('i')); r.filepath = f'{out}/map-{view_name}-s.png'; bpy.ops.render.render(write_still=True)
    setm('id'); sc.cycles.samples = 16; sc.cycles.use_denoising = False; sc.view_settings.view_transform = 'Raw'
    for k in range(0, len(GROUPS), 3):
        lv = np.zeros(len(b.names) + 2, int)
        for q, g in enumerate(GROUPS[k:k + 3]): lv[b.names.index(g)] = 3 - q
        me.polygons.foreach_set('material_index', np.where(fa == -1, 4, lv[fa]).astype('i')); me.update(); r.filepath = f'{out}/map-{view_name}-{k // 3}.png'; bpy.ops.render.render(write_still=True)
    sc.view_settings.view_transform = 'Standard'; sc.cycles.use_denoising = True
