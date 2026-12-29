"""Anatomical posing: one-way hinges for elbows and knees, twist spread along the limb, hands that close on the bar."""
import numpy as np
n=lambda v:np.asarray(v,float)/(np.linalg.norm(v)+1e-12)
ss=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((np.asarray(x)-a)/(b-a),0,1))
def rot(ax,a):
    ax=n(ax);K=np.array([[0,-ax[2],ax[1]],[ax[2],0,-ax[0]],[-ax[1],ax[0],0]]);return np.eye(3)+np.sin(a)*K+(1-np.cos(a))*K@K
def swing(a,b):
    a,b=n(a),n(b);c=np.cross(a,b);s=np.linalg.norm(c);return np.eye(3) if s<1e-7 else rot(c,np.arctan2(s,a@b))
def frame(u,h):u=n(u);h=n(h-u*(h@u));return np.stack([u,h,np.cross(u,h)],1)
def ang(ax,a,b):a=n(a-ax*(a@ax));b=n(b-ax*(b@ax));return np.arctan2(np.cross(a,b)@ax,a@b)
def spin(P,o,ax,th):  # per-vertex rotation about one axis
    d=P-o;ax=n(ax);c=np.cos(th)[:,None];s=np.sin(th)[:,None];return o+d*c+np.cross(ax,d)*s+ax*(d@ax)[:,None]*(1-c)
J={'S':(.168,.025,1.385),'E':(.223,.035,1.095),'W':(.262,-.018,.862),'H':(.082,.008,.87),'K':(.078,.030,.43),'A':(.075,.04,.085)}
def clavicle(ul,sd=1,shrug=0):  # the collarbone follows an upper arm pointing along ul (chest frame)
    up=max(0,np.arcsin(np.clip(ul[2],-1,1))+np.pi/6)+shrug;return rot((0,1,0),-sd*.30*up)@rot((0,0,1),-sd*.16*max(0,-ul[1]))
BALL=np.array([0,.125,.073])  # from the ball of the foot to the ankle
HIP=np.array([0,.008,.87]);SP=np.array([0,.03,1.06]);NK=np.array([0,.045,1.46]);CL=np.array([.02,0,1.40]);ARM={'deltoids','triceps','biceps','forearm','arm'};SPAN={'chest','lats','upper-back','trapezius'}
def toes(v,A0,a):  # toes bend at the ball of the foot, so they stay flat on the floor
    return spin(v,A0-BALL,np.array([1.,0,0]),-a*ss(-.02,.02,A0[1]-BALL[1]-v[:,1])) if a else v
class Body:
    def __init__(s,path):
        d=np.load(path);s.V=d['V'].astype(float);s.F=d['F'];s.A=d['A'];s.K=d['K'];s.names=list(d['names']);V=s.V;x=np.abs(V[:,0]);z=V[:,2]
        ga=np.isin(s.A,[i for i,g in enumerate(s.names) if g in ARM]);s.span=np.isin(s.A,[i for i,g in enumerate(s.names) if g in SPAN]);sk=s.K==1
        s.arm=ga|(sk&d['SARM']);s.side=np.where(V[:,0]>=0,1,-1)
        # The flat tendon of the obliques covers the abs: what shows there is the abs.
        i=s.names.index;s.A=np.where((s.A==i('obliques'))&(x<np.interp(z,[.90,1.0,1.30],[.045,.070,.080]))&(V[:,1]<0),i('abs'),s.A)
        s._clean()
    def _clean(s):
        # The model is two halves: join them in the middle.
        V=s.V;x=np.abs(V[:,0]);z=V[:,2];sg=np.where(V[:,0]>=0,1,-1);L=.05;b=~s.arm&(s.K<2)
        g=np.where(z>1.5,.0028,.0115)*ss(.93,.97,z);m=b&(x<L);V[m,0]=sg[m]*np.maximum(0,L*(x[m]-g[m])/(L-g[m]))
    def frame(s,root,P,bend=0):
        Rc=root@rot((1,0,0),bend);Cs=(SP-HIP)@root.T+P;s.W=lambda v:(np.asarray(v,float)-SP)@Rc.T+Cs;s.Rc=Rc;s.Rp=root;s.H=lambda sd:(np.array(J['H'])*[sd,1,1]-HIP)@root.T+P
    def pose(s,root,P,bend=0,head=0,arms=None,legs=None):
        V=s.V;Rr=root;Rc=Rr@rot((1,0,0),bend);z=V[:,2];x=np.abs(V[:,0])
        pel=lambda v:(v-HIP)@Rr.T+P;Cs=(SP-HIP)@Rr.T+P;che=lambda v:(v-SP)@Rc.T+Cs
        w=ss(.96,1.18,z)[:,None];O=pel(V)*(1-w)+che(V)*w
        Rh=Rc@rot((1,0,0),head);Nk=che(NK);w=(ss(1.44,1.53,z)*(~s.arm))[:,None];O=O*(1-w)+((V-NK)@Rh.T+Nk)*w
        s.W=che;s.out={}
        for sd in (1,-1):
            m=np.array([sd,1,1]);j={k:np.array(v)*m for k,v in J.items()};me=s.side==sd
            if arms:s._arm(O,V,me,sd,j,Rc,che,arms(sd),m)
            if legs:s._leg(O,V,me,sd,j,Rr,pel,legs(sd))
        return O
    def _arm(s,O,V,me,sd,j,Rc,che,a,m):
        S0,E0,W0=j['S'],j['E'],j['W'];u0=n(E0-S0);f0=n(W0-E0);l1=np.linalg.norm(E0-S0);l2=np.linalg.norm(W0-E0);h0=np.array([-1.,0,0])
        g0=n(np.array([.045*sd,-.05,-.165]));p0=np.array([0,-1.,0]);p0=n(p0-g0*(p0@g0));c0=CL*m
        B=np.array(a['grip'],float)*m;pole=np.array(a['pole'],float)*m;palm=np.array(a['palm'],float)*m;g=n(np.array(a.get('dir',(0,0,1)),float)*m);Rcl=np.eye(3);S=che(S0)
        for _ in range(8):
            p=n(palm-g*(palm@g));Wt=B-g*.078-p*.030;d=Wt-S;D=min(np.linalg.norm(d),(l1+l2)*.992);d=n(d);Wt=S+d*D
            ca=(l1*l1+D*D-l2*l2)/(2*l1*D);q=n(pole-d*(pole@d));E=S+d*l1*ca+q*l1*np.sqrt(max(0,1-ca*ca));f=n(Wt-E)
            g=n(.75*f+.25*g) if not a.get('fix') else g
            Rcl=clavicle(Rc.T@n(E-S),sd,a.get('shrug',0))
            S=che((S0-c0)@Rcl.T+c0)
        u=n(E-S);h=n(np.cross(u,f));s.out[sd]=(S,E,Wt,B,np.degrees(np.arccos(np.clip(u@f,-1,1))),n(g),n(p-n(g)*(p@n(g))))
        clav=lambda v:che((v-c0)@Rcl.T+c0)
        arm=me&s.arm;tr=me&~s.arm&(s.K<2)&(V[:,2]>1.1);x=np.abs(V[:,0]);z=V[:,2]
        Rp=Rc@Rcl;Rs=swing(Rp@u0,u)@Rp;H0=n(h0-u0*(h0@u0));th=ang(u,Rs@H0,h);s.out[sd]+=(np.degrees(th),)
        def upper(v):t=ss(.0,.24,(v-S0)@u0);return spin((v-S0)@Rs.T+S,S,u,th*t)
        w=(ss(.03,.13,x)*ss(1.2,1.34,z)*ss(1.54,1.46,z))[tr][:,None];O[tr]=O[tr]*(1-w)+clav(V[tr])*w
        w=(ss(.112,.182,x)*ss(1.19,1.33,z)*ss(1.54,1.46,z)*np.where(s.span,1,.85))[tr][:,None];O[tr]=O[tr]*(1-w)+upper(V[tr])*w
        v=V[arm];Rf=frame(f,h)@frame(f0,h0).T;gh=n(g);ph=n(p-gh*(p@gh));Rh=np.stack([gh,ph,np.cross(gh,ph)],1)@np.stack([g0,p0,np.cross(g0,p0)],1).T
        tw=ang(f,Rf@p0,Rh@p0);t=(v-E0)@f0;fo=spin((v-E0)@Rf.T+E,E,f,tw*ss(.02,l2,t))
        d0=v-W0;q=d0@g0;k=d0@p0;b=np.cross(g0,p0);l=d0@b;rc=.027;c=q>.088;ph1=np.clip((q-.088)/rc,0,3.9);ex=np.maximum(0,(q-.088)-3.9*rc)
        c&=not a.get('open');thumb=(l*np.sign(b[0])*sd>.034)&(q<.115);c&=~thumb
        qn=np.where(c,.088+(rc-k)*np.sin(ph1)+ex*np.cos(ph1),q);kn=np.where(c,rc-(rc-k)*np.cos(ph1)+ex*np.sin(ph1),k);d1=np.outer(qn,g0)+np.outer(kn,p0)+np.outer(l,b)
        ha=d1@Rh.T+Wt
        w1=ss(-.05,.055,(v-S0)@u0+.35*(np.abs(v[:,0])-.168))[:,None];w2=ss(-.045,.045,(v-E0)@n(u0+f0))[:,None];w3=ss(-.028,.012,(v-W0)@f0)[:,None]
        o=clav(v)*(1-w1)+upper(v)*w1;o=o*(1-w2)+fo*w2;O[arm]=o*(1-w3)+ha*w3
    def _leg(s,O,V,me,sd,j,Rr,pel,a):
        m=np.array([sd,1,1]);H0,K0,A0=j['H'],j['K'],j['A'];u0=n(K0-H0);f0=n(A0-K0);l1=np.linalg.norm(K0-H0);l2=np.linalg.norm(A0-K0);h0=np.array([1.,0,0])
        A=np.array(a['ankle'],float)*m;pole=np.array(a['pole'],float)*m;H=pel(H0);d=A-H;D=min(np.linalg.norm(d),(l1+l2)*.995);d=n(d);A=H+d*D;ca=(l1*l1+D*D-l2*l2)/(2*l1*D);q=n(pole-d*(pole@d));K=H+d*l1*ca+q*l1*np.sqrt(max(0,1-ca*ca))
        u=n(K-H);f=n(A-K);h=n(np.cross(u,f));s.out[('L',sd)]=(H,K,A,np.degrees(np.arccos(np.clip(u@f,-1,1))))
        Rs=swing(Rr@u0,u)@Rr;H1=n(h0-u0*(h0@u0));th=ang(u,Rs@H1,h);leg=me&~s.arm&(V[:,2]<1.0)&(s.K!=9);v=V[leg]
        up=spin((v-H0)@Rs.T+H,H,u,th*ss(0,.35,(v-H0)@u0));Rf=frame(f,h)@frame(f0,h0).T;lo=(v-K0)@Rf.T+K;Rt=(Rf@rot((1,0,0),a['free']) if 'free' in a else rot((0,0,1),sd*a.get('out',.2))@rot((1,0,0),a.get('pitch',0)));ft=(toes(v,j['A'],a.get('toe',0))-A0)@Rt.T+A
        back=np.clip(v[:,1]*3,0,.12);w1=ss(-.05,.09+0,(v-H0)@u0+.0-back*.2)[:,None];w1=w1*np.where(s.K[leg]==2,np.maximum(ss(.0,.06,np.abs(v[:,0])),ss(.835,.79,v[:,2])),1)[:,None];w2=ss(-.05,.05,(v-K0)@n(u0+f0))[:,None];w3=ss(-.05,.03,(v-A0)@f0)[:,None]
        o=O[leg]*(1-w1)+up*w1;o=o*(1-w2)+lo*w2;O[leg]=o*(1-w3)+ft*w3
R_=lambda deg:rot((1,0,0),np.radians(deg));mix=lambda a,b,t:np.array(a,float)*(1-t)+np.array(b,float)*t
def breathe(b,t):  # shoulders and ribs rise, the hips sway, the feet stay down
    V=b.pose(np.eye(3),HIP);z=b.V[:,2];x=b.V[:,0];ch=np.where(b.arm,1,ss(1.0,1.36,z));V[:,2]+=.013*t*ch
    rib=ss(1.02,1.2,z)*ss(1.46,1.34,z)*~b.arm;V[:,0]+=.022*t*rib*x+np.where(b.arm,.006*t*b.side,0);V[:,1]-=.012*t*rib*(b.V[:,1]<.03);V[:,0]+=.007*(t-.5)*ss(.08,1.0,z);return V
