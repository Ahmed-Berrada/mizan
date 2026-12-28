"""Smooth skin under the muscles (morphological closing): neutral pelvis, clean hips, knees and shins.
Run from the data folder: python build_pelvis.py (reads work/body-raw.npz, writes work/body.npz)."""
import numpy as np
from scipy import ndimage as nd
from skimage.measure import marching_cubes
d=dict(np.load('work/body-raw.npz'));V,F,A,K,S=d['V'].astype(float),d['F'],d['A'],d['K'],d['SARM'];names=list(d['names'])
arm=np.isin(A,[names.index(g) for g in('deltoids','triceps','biceps','forearm','arm')])|S
# same seam as pose.py: the two halves meet in the middle
h=.004;lo=np.array([-.24,-.20,.05]);hi=np.array([.24,.24,1.46]);n=np.ceil((hi-lo)/h).astype(int)
x=np.abs(V[:,0]);z=V[:,2];g=.0115*np.clip((z-.93)/.04,0,1);W=V.copy();m=x<.05;W[m,0]=np.sign(V[m,0])*np.maximum(0,.05*(x[m]-g[m])/(.05-g[m]))
f=F[(K[F[:,0]]==0)&~arm[F].any(1)];t=W[f];t=t[(t[...,2].max(1)>.05)&(t[...,2].min(1)<1.46)]
r=np.random.default_rng(1);P=[]
for _ in range(14):
    a,b=r.random((2,len(t)));s=a+b>1;a[s],b[s]=1-a[s],1-b[s];P.append(t[:,0]+a[:,None]*(t[:,1]-t[:,0])+b[:,None]*(t[:,2]-t[:,0]))
i=((np.concatenate(P)-lo)/h).astype(int);i=i[((i>=0)&(i<n)).all(1)];O=np.zeros(n,bool);O[tuple(i.T)]=1
def close(o,rad):
    q=int(rad/h)+2;o=np.pad(o,q);e=nd.distance_transform_edt(~o)<=rad/h;e=np.stack([nd.binary_fill_holes(e[...,k]) for k in range(e.shape[2])],2);c=nd.distance_transform_edt(e)>rad/h;return c[q:-q,q:-q,q:-q]
X=lo[0]+h*(np.arange(n[0])+.5);Z=lo[2]+h*(np.arange(n[2])+.5)
top=close(O,.034);top[:,:,Z<.835]=0;C=top
for sd in(1,-1):
    o=O.copy();o[X*sd<.004]=0;C|=close(o,.03);u=close(o,.06);u[:,:,(Z<.70)|(Z>.88)]=0;C|=u
D=nd.gaussian_filter(nd.distance_transform_edt(C)-nd.distance_transform_edt(~C),[2.2]*3)*h   # smoothed signed distance
v,fc,_,_=marching_cubes(D,.0045,spacing=(h,)*3);v=v+lo+h/2;print('surface',len(v))
keep=(v[:,2]>.085)&(v[:,2]<1.44);fc=fc[keep[fc].all(1)]
# dropped: the old fabric, torn skin of the hips and trunk
tr=(K==1)&~S&(z>.135)&(z<1.20)&(x<.20)&(A==-1);ad=(K==0)&np.isin(A,[names.index('adductors')])&(x<.06)&(z>.78)&(V[:,1]<.01);drop=(K>=2)|tr|ad;F0=F[~drop[F].any(1)];off=len(V)
V=np.concatenate([V,v]);F=np.concatenate([F0,fc[:,::-1]+off]);A=np.concatenate([A,np.full(len(v),-1)]);K=np.concatenate([K,np.full(len(v),2)]);S=np.concatenate([S,np.zeros(len(v),bool)])
u=np.unique(F);mp=np.full(len(V),-1);mp[u]=np.arange(len(u));np.savez('work/body.npz',V=V[u].astype('f'),F=mp[F],A=A[u],K=K[u],names=d['names'],SARM=S[u]);print(len(u))
