import bpy,sys,json
from mathutils import Vector
bpy.ops.wm.read_factory_settings(use_empty=True)
d=sys.argv[1]
out={}
for tag,f in (('M','MuscularSystem100.fbx'),('S','Regions of human body100.fbx')):
    before=set(bpy.data.objects); bpy.ops.import_scene.fbx(filepath=f'{d}/{f}',use_anim=False)
    for o in set(bpy.data.objects)-before:
        o['tag']=tag
bpy.context.view_layer.update()
rows=[]
for o in bpy.data.objects:
    if o.type!='MESH':continue
    b=[o.matrix_world@Vector(c) for c in o.bound_box]
    lo=[min(v[i] for v in b) for i in range(3)];hi=[max(v[i] for v in b) for i in range(3)]
    rows.append((o['tag'],o.name,len(o.data.vertices),[round(x,2) for x in lo],[round(x,2) for x in hi]))
print('TOTAL',len(rows),sum(r[2] for r in rows))
for r in sorted(rows):print('ROW',*r,sep='|')
bpy.ops.wm.save_as_mainfile(filepath='work/raw.blend')
