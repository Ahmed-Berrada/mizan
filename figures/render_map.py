"""Front and back views with one flat colour per muscle, for the body map: render_map.py <data dir> <out dir>"""
import os, sys; ARGS = sys.argv[1:3]; sys.argv = [sys.argv[0], *ARGS, '', '1', '300', '640', '32']
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'render.py')).read().split('for name in names:')[0])
GROUPS = ['chest', 'deltoids', 'triceps', 'biceps', 'forearm', 'lats', 'upper-back', 'trapezius', 'abs', 'obliques', 'neck', 'lower-back', 'gluteal', 'hip', 'quadriceps', 'hamstring', 'adductors', 'calves', 'shin', 'serratus']
V = b.stand(0); me.vertices.foreach_set('co', V.astype('f').ravel()); me.update()
def shot(n): r.filepath = f'{out}/map-{view_name}-{n}.png'; bpy.ops.render.render(write_still=True)
for view_name, az in (('front', 90), ('back', 270)):
    AZ = az; CAM['body'] = (az, 0, (0, 0, .865), 1.86 * 640 / 300 * .46 * 2.18 / 2.0); view('body'); setm('clay'); sc.cycles.samples = 48
    paint({}); shot('s'); paint({g: 1 for g in b.names}); shot('n')  # natural colours, then plain for the muscles
    setm('id'); sc.cycles.samples = 16; sc.view_settings.view_transform = 'Raw'
    for k in range(0, len(GROUPS), 3): paint({g: 3 - q for q, g in enumerate(GROUPS[k:k + 3])}); shot(k // 3)
    sc.view_settings.view_transform = 'Standard'
