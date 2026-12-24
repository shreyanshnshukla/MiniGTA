# Offline human builder: MakeHuman base mesh + CC0 targets, clothes, hair -> game-ready skinned characters
import os,sys; ROOT=os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)),'../..'))+'/'; WORK=os.environ.get('AERIE_WORK',ROOT+'work')+'/'
import numpy as np, json, os, re, glob
R=WORK; MH=R+'mh/makehuman/data/'; PX=R+'npm/mhd/public/data/proxies/'; SK=R+'npm/mhd/public/data/skins/'
def _obj():
    V=[];VT=[];F=[];g='';G=[]
    for l in open(MH+'3dobjs/base.obj'):
        if l.startswith('v '): V.append([float(x) for x in l.split()[1:4]])
        elif l.startswith('vt '): VT.append([float(x) for x in l.split()[1:3]])
        elif l.startswith('g '): g=l.split()[1]
        elif l.startswith('f '): F.append([[int(y)-1 for y in x.split('/')[:2]] for x in l.split()[1:]]); G.append(g)
    return np.array(V),np.array(VT),F,G
V0,VT,F,G=_obj(); BODYF=[f for f,g in zip(F,G) if g=='body']
_t={}
def target(name):
    if name not in _t:
        p=MH+'targets/'+name+'.target'; I=[];D=[]
        for l in open(p):
            if l[0]=='#' or not l.strip(): continue
            a=l.split(); I.append(int(a[0])); D.append([float(x) for x in a[1:4]])
        _t[name]=(np.array(I,dtype=int),np.array(D,dtype=float).reshape(-1,3))
    return _t[name]
def has(name): return os.path.exists(MH+'targets/'+name+'.target')
def tri3(v): return {'max':max(0,v*2-1),'min':max(0,1-v*2),'average':1-abs(v*2-1)}
def shape(s):
    """s: gender 0 female..1 male, age 0.5 young..1 old, muscle, weight, height, prop 0..1, race {african,asian,caucasian}, mods {target:weight}"""
    V=V0.copy()
    def add(n,w):
        if w>1e-3 and has(n): i,d=target(n); V[i]+=d*w
    g={'male':s['gender'],'female':1-s['gender']}; a=s.get('age',.5); ag={'young':1-(a-.5)*2,'old':(a-.5)*2}; mu=tri3(s.get('muscle',.5)); we=tri3(s.get('weight',.5)); h=s.get('height',.5); pr=s.get('prop',.65)
    for gn,gw in g.items():
        for an,aw in ag.items():
            for r,rw in s['race'].items(): add(f'macrodetails/{r}-{gn}-{an}',gw*aw*rw)
            for mn,mw in mu.items():
                for wn,ww in we.items():
                    w=gw*aw*mw*ww; k=f'{gn}-{an}-{mn}muscle-{wn}weight'
                    add('macrodetails/universal-'+k,w); add('macrodetails/height/'+k+'-maxheight',w*max(0,h*2-1)); add('macrodetails/height/'+k+'-minheight',w*max(0,1-h*2)); add('macrodetails/proportions/'+k+'-idealproportions',w*max(0,pr*2-1)); add('macrodetails/proportions/'+k+'-uncommonproportions',w*max(0,1-pr*2))
    for n,w in s.get('mods',{}).items():
        if not has(n): print('no target',n); continue
        add(n,w)
    return V
# ── skeleton
SKEL=json.load(open(MH+'rigs/default.mhskel')); WJ=json.load(open(MH+'rigs/default_weights.mhw'))['weights']
JN=['hips','spineA','spineB','chest','neck','head']+[b+s for s in 'LR' for b in ('clav','arm','fore','hand')]+[b+s for s in 'LR' for b in ('thigh','shin','foot','toe')]
PAR={'hips':None,'spineA':'hips','spineB':'spineA','chest':'spineB','neck':'chest','head':'neck'}
SRC={'hips':'root','spineA':'spine05','spineB':'spine03','chest':'spine01','neck':'neck01','head':'head'}
for s in 'LR':
    PAR.update({'clav'+s:'chest','arm'+s:'clav'+s,'fore'+s:'arm'+s,'hand'+s:'fore'+s,'thigh'+s:'hips','shin'+s:'thigh'+s,'foot'+s:'shin'+s,'toe'+s:'foot'+s})
    SRC.update({'clav'+s:'clavicle.'+s,'arm'+s:'upperarm01.'+s,'fore'+s:'lowerarm01.'+s,'hand'+s:'wrist.'+s,'thigh'+s:'upperleg01.'+s,'shin'+s:'lowerleg01.'+s,'foot'+s:'foot.'+s,'toe'+s:'toe1-1.'+s})
FING=[]
for s in 'LR':
    for f in range(1,6):
        for k in (1,2,3): FING.append(f'f{f}{k}{s}'); SRC[f'f{f}{k}{s}']=f'finger{f}-{k}.{s}'; PAR[f'f{f}{k}{s}']='hand'+s if k==1 else f'f{f}{k-1}{s}'
SRC['jaw']='jaw';PAR['jaw']='head'
for s in 'LR': SRC['eye'+s]='eye.'+s;PAR['eye'+s]='head'
CASTJ=JN+FING+['jaw','eyeL','eyeR']
def jpos(V,b,end='head'):
    j=SKEL['joints'][SKEL['bones'][b][end]]; return V[j].mean(0)
def bonemap(names):
    inv={SRC[n]:n for n in names}; out={}
    for b in SKEL['bones']:
        q=b
        while q not in inv:
            p=SKEL['bones'][q]['parent']
            if p is None: q='root'; break
            q=p
        n=inv.get(q,'hips')
        if b.startswith('upperleg') : n='thigh'+b[-1]
        if b.startswith('pelvis'): n='hips'
        if b.startswith('spine05') or b.startswith('spine04'): n='spineA'
        if b.startswith('spine03') or b.startswith('spine02') or b.startswith('breast'): n='spineB' if not b.startswith('breast') else 'chest'
        if b.startswith('shoulder01'): n='clav'+b[-1]
        if b.startswith('toe'): n='toe'+b[-1]
        out[b]=n
    return out
def weights(names):
    M=bonemap(names); W=np.zeros((len(V0),len(names)),np.float32); ix={n:i for i,n in enumerate(names)}
    for b,l in WJ.items():
        a=np.array(l); W[a[:,0].astype(int),ix[M[b]]]+=a[:,1]
    s=W.sum(1,keepdims=True); W[s[:,0]<1e-6,0]=1; s=W.sum(1,keepdims=True); return W/s
# ── proxies
_p={}
def proxy(kind,name):
    k=kind+'/'+name
    if k not in _p:
        j=json.load(open(PX+k+'/'+name+'.json') if os.path.exists(PX+k+'/'+name+'.json') else open(glob.glob(PX+k+'/*.json')[0])); f=j['faces']; Q=[];i=0
        while i<len(f):
            t=f[i]; n=4 if t&1 else 3; v=f[i+1:i+1+n]; i+=1+n
            if t&2: i+=1
            u=f[i:i+n] if t&8 else [0]*n; i+=n if t&8 else 0
            if t&16: i+=1
            if t&32: i+=n
            if t&64: i+=1
            if t&128: i+=n
            Q.append((v,u))
        _p[k]=dict(ref=np.array(j['ref_vIdxs']),w=np.array(j['weights']),off=np.array(j['offsets']),uv=np.array(j['uvs'][0]).reshape(-1,2),faces=Q,dele=np.array(j['metadata'].get('deleteVerts') or [0]*len(V0)).astype(bool),dir=PX+k)
    return _p[k]
TOR=np.where((V0[:,1]>0)&(V0[:,1]<5)&(np.abs(V0[:,0])<2)&(np.arange(len(V0))<13380))[0]
def fit(P,V,extra=0):
    sc=(V[TOR].max(0)-V[TOR].min(0))/(V0[TOR].max(0)-V0[TOR].min(0)); sc=np.clip(sc,.7,1.35)
    return np.einsum('ij,ijk->ik',P['w'],V[P['ref']])+P['off']*sc
def vnormals(V,T):
    n=np.cross(V[T[:,1]]-V[T[:,0]],V[T[:,2]]-V[T[:,0]]); N=np.zeros_like(V)
    for k in range(3): np.add.at(N,T[:,k],n)
    return N/np.maximum(np.linalg.norm(N,axis=1,keepdims=True),1e-9)
def tris(faces):
    """faces: list of (v,u) polygons -> tri vertex idx, tri uv idx"""
    A=[];B=[]
    for v,u in faces:
        for k in range(1,len(v)-1): A.append([v[0],v[k],v[k+1]]); B.append([u[0],u[k],u[k+1]])
    return np.array(A),np.array(B)

def curl(V,ang=(24,34,22),spread=1.0):
    """relax the splayed rest-pose hands into a natural half-closed shape"""
    V=V.copy()
    for s,sg in (('L',1),('R',-1)):
        j=lambda f,k:jpos(V,f'finger{f}-{k}.{s}'); w=jpos(V,'wrist.'+s); k2,k5=j(2,1),j(5,1); u=(k5-k2)/np.linalg.norm(k5-k2); a=(j(3,1)-w); a/=np.linalg.norm(a); n=np.cross(a,u); n/=np.linalg.norm(n)
        if n@np.array([-sg*.5,-1,0])<0: n=-n
        sgn=1 if np.cross(u,a)@n>0 else -1; out=V.copy(); acc=np.zeros(len(V)); D=np.zeros_like(V)
        def rot(ax,t): K=np.array([[0,-ax[2],ax[1]],[ax[2],0,-ax[0]],[-ax[1],ax[0],0]]); return np.eye(3)+np.sin(t)*K+(1-np.cos(t))*K@K
        for f in range(1,6):
            M=np.eye(4); sc=[.35,.92,1.0,1.08,1.18][f-1]
            if f==1: ax=a*(-sgn)*1.0; ax=ax if np.cross(ax,(j(1,2)-j(1,1)))@n>0 else -ax
            else: ax=u*sgn
            for k in (1,2,3):
                t=np.radians(ang[k-1]*sc*(1 if f>1 else (1.1 if k==1 else .7))); c=j(f,k); Rm=np.eye(4); Rm[:3,:3]=rot(ax,t); Rm[:3,3]=c-Rm[:3,:3]@c; M=M@Rm; b=f'finger{f}-{k}.{s}'
                if b in WJ: l=np.array(WJ[b]); i=l[:,0].astype(int); q=np.c_[V[i],np.ones(len(i))]@M.T; D[i]+=(q[:,:3]-V[i])*l[:,1:2]
        V=V+D
    return V
