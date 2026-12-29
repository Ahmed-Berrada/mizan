"""Render movements: blender-env/bin/python render.py <data dir> <out dir> <names|all> <frames> <width> <height> [samples] [azimuth]"""
import os,sys,bpy,math,numpy as np;sys.path.insert(0,os.path.dirname(__file__));from pose import *;from look import Milon;from moves import M,CAM,LV
from mathutils import Vector
def gpu(sc):
    try:
        p=bpy.context.preferences.addons['cycles'].preferences
        for k in('OPTIX','CUDA'):
            try:p.compute_device_type=k
            except TypeError:continue
            p.get_devices();d=[x for x in p.devices if x.type==k]
            if d:
                for x in p.devices:x.use=x.type==k
                sc.cycles.device='GPU';print("GPU",k,d[0].name,flush=True);return True
    except Exception as e:print('GPU non',e)
DATA,out=sys.argv[1:3];names=[k for k in M if k!='body'] if sys.argv[3]=='all' else [k for k in sys.argv[3].split(',') if k];N,W,H=map(int,sys.argv[4:7]);SA=int(sys.argv[7]) if len(sys.argv)>7 else 36;AZ=float(sys.argv[8]) if len(sys.argv)>8 else None
b=Milon(DATA+'/body-milon.npz',os.environ.get('LOOK','natural'));bpy.ops.wm.read_factory_settings(use_empty=True);sc=bpy.context.scene;r=sc.render
r.engine='CYCLES';r.threads_mode='FIXED';r.threads=4;r.use_persistent_data=True;gpu(sc);sc.cycles.use_denoising=False;r.resolution_x=W;r.resolution_y=H;r.film_transparent=True;sc.view_settings.view_transform='Standard';r.image_settings.color_mode='RGBA'
def mat(k):
    m=bpy.data.materials.new(k);m.use_nodes=True;return m
# slots: natural skin, muscles that work a little / more / most (plain clay, coloured by export.py), hair, eyes, equipment, lids
MT=[mat(k) for k in('skin','m1','m2','m3','hair','eyes','gear','lids')];ROUGH=[.55,.55,.55,.55,.75,.08,.55,.6]
clay=[None,.42,.42,.42,None,None,.42,None];ids=[(0,0,0),(0,0,1),(0,1,0),(1,0,0),(0,0,0),(0,0,0),(1,1,1),(0,0,0)]
def setm(mode):
    for i,m in enumerate(MT):
        nt=m.node_tree;nt.nodes.clear();o=nt.nodes.new('ShaderNodeOutputMaterial')
        if mode=='id':s=nt.nodes.new('ShaderNodeEmission');s.inputs['Color'].default_value=(*ids[i],1)
        else:
            s=nt.nodes.new('ShaderNodeBsdfPrincipled');s.inputs['Roughness'].default_value=ROUGH[i];s.inputs['Specular IOR Level'].default_value=.25
            if clay[i]:s.inputs['Base Color'].default_value=(clay[i],)*3+(1,)
            else:c=nt.nodes.new('ShaderNodeVertexColor');c.layer_name='col';nt.links.new(c.outputs[0],s.inputs['Base Color'])
            if i in(5,7):nt.links.new(c.outputs[0],s.inputs['Emission Color']);s.inputs['Emission Strength'].default_value=.12 if i==5 else .45  # eyes and lids stay clear in the shade of the lids
        nt.links.new(s.outputs[0],o.inputs[0])
cam=bpy.data.objects.new('c',bpy.data.cameras.new('c'));sc.collection.objects.link(cam);sc.camera=cam;cam.data.lens=85;cam.data.sensor_width=36
def sun(en,an,col):l=bpy.data.lights.new('s','SUN');l.energy=en;l.angle=an;l.color=col;o=bpy.data.objects.new('s',l);sc.collection.objects.link(o);return o
s1,s2=sun(2.2,.15,(1,.98,.95)),sun(1.6,.3,(.7,.86,1))  # soft key light, cold light from behind
aim=lambda o,v:setattr(o,'rotation_euler',(-Vector(v)).to_track_quat('-Z','Y').to_euler())
WIDE={'push_up','plank','db_row','kickback','abductor','adductor','leg_curl','cable_row'}  # limbs close to the camera look larger
def view(name):
    az,el,look,scale=CAM[name]
    if name!='body':  # frame the whole movement: body, plates and handles, but not posts and beams
        a,e=math.radians(az),math.radians(el);rt=np.array([math.sin(a),math.cos(a),0]);d=np.array([math.cos(a)*math.cos(e),-math.sin(a)*math.cos(e),math.sin(e)]);up=np.cross(d,rt);up*=np.sign(up[2]);P=[]
        for t in(0,.5,1):
            V,g=M[name](b,t).go();P.append(V[::97])
            for x in g:
                if x[0]=='cyl' and .035<x[3]:c=np.array(x[1:3],float);P+=[c+np.array(o)*x[3] for o in([0,0,1],[0,0,-1],[0,1,0],[0,-1,0])]
        P=np.concatenate(P);u,v=P@rt,P@up;c=[(u.min()+u.max())/2,(v.min()+v.max())/2];look=rt*c[0]+up*c[1];scale=max(np.ptp(u),np.ptp(v)*4/3)*(1.28 if name in WIDE else 1.10)
    az=az if AZ is None else AZ;a,e=math.radians(az),math.radians(el);d=Vector((math.cos(a)*math.cos(e),-math.sin(a)*math.cos(e),math.sin(e)));cam.location=Vector(look)+d*(scale*85/36);cam.rotation_euler=(-d).to_track_quat('-Z','Y').to_euler()
    right=(-d).cross(Vector((0,0,1))).normalized();aim(s1,d*.8-right*.6+Vector((0,0,.8)));aim(s2,-d*.6+right+Vector((0,0,.3)))
w=bpy.data.worlds.new('w');sc.world=w;w.use_nodes=True;w.node_tree.nodes['Background'].inputs[0].default_value=(.85,.93,1,1);w.node_tree.nodes['Background'].inputs[1].default_value=.35
fa=b.A[b.F[:,0]]
me=bpy.data.meshes.new('b');nf=len(b.F);me.vertices.add(len(b.V));me.loops.add(nf*3);me.polygons.add(nf);me.loops.foreach_set('vertex_index',b.F.ravel());me.polygons.foreach_set('loop_start',np.arange(0,nf*3,3));me.polygons.foreach_set('loop_total',np.full(nf,3))
for m in MT:me.materials.append(m)
me.polygons.foreach_set('use_smooth',np.ones(nf,bool));ob=bpy.data.objects.new('b',me);sc.collection.objects.link(ob)
me.color_attributes.new('col','FLOAT_COLOR','POINT').data.foreach_set('color',np.concatenate([b.colours(),np.ones((len(b.V),1))],1).astype('f').ravel())
PART=b.slots()[b.F[:,0]]
def paint(level):  # level of work of each muscle group, 0 to 3
    lv=np.array([level.get(g,0) for g in b.names]+[0]);me.polygons.foreach_set('material_index',np.where(PART>0,PART+3,lv[fa]).astype('i'));me.update()
def cyl(p,q,rad,flat=None):
    p,q=Vector(p),Vector(q);bpy.ops.mesh.primitive_cylinder_add(vertices=64,radius=rad,depth=(q-p).length,location=(p+q)/2);o=bpy.context.object;o.rotation_euler=(q-p).to_track_quat('Z','Y').to_euler();fin(o)
def pad(p,q,wd,tk):
    p,q=Vector(p),Vector(q);bpy.ops.mesh.primitive_cube_add(size=1,location=(p+q)/2);o=bpy.context.object;o.scale=(wd,(q-p).length,tk);o.rotation_euler=(math.atan2((q-p).z,(q-p).y),0,0);bv=o.modifiers.new('b','BEVEL');bv.width=.02;bv.segments=4;fin(o)
def fin(o):o.data.materials.append(MT[6]);o['gear']=1;bpy.ops.object.shade_smooth_by_angle()
for name in names:
    view(name);paint(LV[name])
    for i in range(N):
        t=i/max(1,N-1)
        if os.path.exists(f'{out}/{name}-{i:02d}-i.png'):continue  # goes on after a stop; delete the images to redo them
        for o in [o for o in bpy.data.objects if 'gear' in o]:bpy.data.objects.remove(o)
        V,g=M[name](b,t).go();me.vertices.foreach_set('co',V.astype('f').ravel());me.update()
        for x in g:(cyl if x[0]=='cyl' else pad)(*x[1:])
        if i in(0,N-1):print('ANGLES',name,round(t,2),'elbow',[round(b.out[q][4]) for q in(1,-1)],'knee',[round(b.out[('L',q)][3]) for q in(1,-1)])
        setm('clay');sc.cycles.samples=SA;r.filepath=f'{out}/{name}-{i:02d}-s.png';bpy.ops.render.render(write_still=True)
        setm('id');sc.cycles.samples=8;r.filepath=f'{out}/{name}-{i:02d}-i.png';sc.view_settings.view_transform='Raw';bpy.ops.render.render(write_still=True);sc.view_settings.view_transform='Standard'
