"""Corps : muscles visibles, peau (tête, mains, pieds), caleçon. Écrit work/body.npz"""
import bpy,re,numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
bpy.ops.wm.open_mainfile(filepath='work/raw.blend',use_scripts=False)
G={'chest':r'pectoralis major','deltoids':r'part of deltoid','triceps':r'triceps brachii','biceps':r'(head of biceps brachii|^Brachialis)','forearm':r'^(Brachioradialis|Extensor (carpi|digitorum$|indicis|pollicis)|Flexor (carpi|digitorum prof|pollicis longus)|Hum.* head of (ext|flex)|Humero-ulnar|Ulnar head|Radial head|Palmaris longus|Anconeus|Superficial head of pron|Abductor pollicis longus|Supinator)','lats':r'^(Latissimus|Teres major)','upper-back':r'^(Rhomboid|Infraspinatus|Teres minor|Supraspinatus)','trapezius':r'trapezius','abs':r'^Rectus abdominis','obliques':r'^External abdominal oblique','serratus':r'^Serratus anterior','neck':r'^(Sternocleido|Splenius|Scalenus|Levator scap|Semispinalis cap|Sternohyoid)','lower-back':r'^(Longissimus thor|Iliocostalis lumb)','gluteal':r'^Gluteus (max|med)','hip':r'^(Tensor|Iliotibial|Sartorius)','quadriceps':r'^(Vastus|Rectus femoris)','hamstring':r'(biceps femoris|^Semitend|^Semimemb)','adductors':r'^(Adductor (long|mag|brev)|Gracilis|Pectineus)','calves':r'(gastrocnemius$|^Soleus|^Calcaneal)','shin':r'^(Tibialis ant|Fibularis (long|brev)|Extensor (digitorum|hallucis) longus)','ribs':r'^External intercostal','arm':r'^Coracobrach'}
names=list(G);V=[];F=[];A=[];K=[];off=0;seen=set();skin=[]
def data(o):
    m=o.data;n=len(m.vertices);v=np.empty(n*3,'f');m.vertices.foreach_get('co',v);v=v.reshape(-1,3);M=np.array(o.matrix_world);v=v@M[:3,:3].T+M[:3,3]
    m.calc_loop_triangles();t=np.empty(len(m.loop_triangles)*3,'i');m.loop_triangles.foreach_get('vertices',t);return v,t.reshape(-1,3)
def add(v,t,g,kind):
    global off;V.append(v);F.append(t+off);A.append(np.full(len(v),g,'i'));K.append(np.full(len(v),kind,'i'));off+=len(v)
for o in bpy.data.objects:
    if o.type!='MESH':continue
    s=re.search(r'\.([lr])$',o.name)
    if o['tag']=='M':
        if not s:continue
        b=o.name[:-2].strip('()');b=re.sub(r' muscle$','',b)
        if 'bursa' in b.lower():continue
        for i,g in enumerate(names):
            if re.search(G[g],b,re.I):v,t=data(o);add(v,t,i,0);seen.add(b);break
    elif len(o.data.vertices)>=26 and not re.search(r'Cross|Pubic|Urogenital|Anal reg|\.j$|Eyelash|Hairs of eyebrow',o.name):
        v,t=data(o);skin.append((v,t,o.name))
print('muscles',len(seen),sorted(seen))
ARMR=re.compile(r'(of arm|elbow|forearm|wrist|of hand|Palm|[Cc]ubital|[Bb]rachial|bicipital|Deltoid region|Nail plate\.|Perionyx\.|Carpal|Radial foveola|upper limb)');isa=np.concatenate([np.full(len(s[0]),bool(ARMR.search(s[2]))) for s in skin]);sv=np.concatenate([s[0] for s in skin]);sv[np.abs(sv[:,0])<.0016,0]=0;o=0;st=[]
for v,t,_ in skin:st.append(t+o);o+=len(v)
st=np.concatenate(st)
# soude les régions de peau
q=np.round(sv/4e-4).astype('i8');_,idx,inv=np.unique(q,axis=0,return_index=True,return_inverse=True);inv=inv.ravel();ar=np.zeros(len(idx),bool);np.logical_or.at(ar,inv,isa);sv=sv[idx];st=inv[st];st=st[(st[:,0]!=st[:,1])&(st[:,1]!=st[:,2])&(st[:,0]!=st[:,2])]
fn=np.cross(sv[st[:,1]]-sv[st[:,0]],sv[st[:,2]]-sv[st[:,0]]);nr=np.zeros_like(sv)
for c in range(3):np.add.at(nr,st[:,c],fn)
nr/=np.linalg.norm(nr,axis=1,keepdims=True)+1e-9
ss=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
x=np.abs(sv[:,0]);z=sv[:,2];hand=ss(.905,.86,z)*(x>.19);foot=ss(.13,.08,z);head=ss(1.455,1.49,z);keep=np.maximum.reduce([hand,foot,head]);thin=(x>.19)|(z<.42)
axis=np.zeros_like(sv);axis[:,1]=.02;axis[:,2]=z;
axis[ar,0]=(np.sign(sv[:,0])*(.168+(1.385-z)*.19))[ar];lg=~ar&(z<.80);axis[lg,0]=(np.sign(sv[:,0])*.08)[lg]
nr*=np.where(((sv-axis)*nr).sum(1)<0,-1,1)[:,None]
MB=BVHTree.FromPolygons([Vector(p) for p in np.concatenate(V)],np.concatenate(F).tolist());sv2=sv.copy()
for i in np.where(keep<1)[0]:
    c,_,_,d=MB.find_nearest(Vector(sv[i]),.05);o=np.array(sv[i])
    tgt=(np.array(c)-nr[i]*.0025) if c is not None and d<.03 else o-nr[i]*.006
    sv2[i]=o*keep[i]+tgt*(1-keep[i])
junk=ar|((sv[:,1]<-.082)&(x<.085)&(z<.90)&(z>.6));bvh=BVHTree.FromPolygons([Vector(p) for p in sv],st[~junk[st].any(1)].tolist())
# le bas du bassin n'existe plus dans la peau : le caleçon le recouvre toujours
low=(z>.70)&(z<.99)&(x<.2);keepf=~(low[st].any(1));SK0=off;add(sv2,st[keepf],-1,1);SARM=np.zeros(off,bool);SARM[SK0:]=ar
def tube(cx,cy,zs,rmin,push,xlim=None,N=72):
    R=np.zeros((len(zs),N));an=np.linspace(0,2*np.pi,N,endpoint=False)
    for i,zz in enumerate(zs):
        for j,a in enumerate(an):
            d=Vector((np.cos(a),np.sin(a),0));c=Vector((cx,cy,zz));r=np.nan
            h=bvh.ray_cast(c+d*.32,-d)
            if h[0] is not None:
                p=(h[0]-c).length
                if .04<p<.24:r=p
            if xlim is not None and d.x*np.sign(cx)<0:r=np.nanmin([r,.11,(abs(cx)-.002)/max(abs(d.x),1e-3)])
            R[i,j]=r+push
    for i in range(len(zs)):
        ok=~np.isnan(R[i]);k=np.arange(N);R[i]=np.interp(k,np.concatenate([k[ok]-N,k[ok],k[ok]+N]),np.tile(R[i][ok],3)) if ok.any() else R[i-1]
    pad=np.concatenate([R[:,-6:],R,R[:,:6]],1);R=np.median(np.stack([pad[:,i:i+N] for i in range(13)]),0)
    for _ in range(5):R=.5*R+.25*(np.roll(R,1,1)+np.roll(R,-1,1));R[1:-1]=.5*R[1:-1]+.25*(R[:-2]+R[2:])
    v=np.array([[cx+R[i,j]*np.cos(an[j]),cy+R[i,j]*np.sin(an[j]),zs[i]] for i in range(len(zs)) for j in range(N)],'f');t=[]
    for i in range(len(zs)-1):
        for j in range(N):a,b=i*N+j,i*N+(j+1)%N;t+=[[a,b,b+N],[a,b+N,a+N]]
    return v,np.array(t,'i')
v,t=tube(0,.02,np.linspace(.79,1.0,26),.05,.007);add(v,t,-2,2)
for s in(1,-1):v,t=tube(s*.088,.012,np.linspace(.685,.87,28),.05,.007,1);add(v,t,-2,3)
for s in(1,-1):
    u,w=np.meshgrid(np.linspace(0,2*np.pi,24),np.linspace(0,np.pi,14));e=np.stack([s*.0315+.012*np.cos(u)*np.sin(w),-.060+.012*np.sin(u)*np.sin(w),1.592+.012*np.cos(w)],-1).reshape(-1,3);t=[[i*24+j,i*24+j+1,(i+1)*24+j+1] for i in range(13) for j in range(23)]+[[i*24+j,(i+1)*24+j+1,(i+1)*24+j] for i in range(13) for j in range(23)];add(e,np.array(t),-1,1)
np.savez('work/body-raw.npz',V=np.concatenate(V),F=np.concatenate(F),A=np.concatenate(A),K=np.concatenate(K),names=np.array(names),SARM=np.pad(SARM,(0,off-len(SARM))));print('sommets',off)
