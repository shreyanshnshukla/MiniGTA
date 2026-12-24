# Rest-posed body (arms down, same pose the game rig uses) and smooth polar fields for each limb, for the armour sculptor.
import os,sys; ROOT=os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)),'../..'))+'/'; WORK=os.environ.get('AERIE_WORK',ROOT+'work')+'/'
import numpy as np, json, sys
from scipy.ndimage import gaussian_filter
O=WORK+'out/'; who=sys.argv[1] if len(sys.argv)>1 else 'mira'
info=json.load(open(O+who+'.json')); names=info['joints']; par=info['par']; ix={n:i for i,n in enumerate(names)}
J=np.fromfile(O+who+'.J',np.float32).reshape(-1,3).astype(float); pos=np.fromfile(O+who+'.pos',np.float32).reshape(-1,3).astype(float); sw=np.fromfile(O+who+'.sw',np.float32).reshape(-1,4); si=np.fromfile(O+who+'.si',np.uint8).reshape(-1,4); pid=np.fromfile(O+who+'.pid',np.uint8); tri=np.fromfile(O+who+'.tri',np.uint32).reshape(-1,3)
def rot(a,b):
    a=a/np.linalg.norm(a);b=np.array(b,float);b/=np.linalg.norm(b);v=np.cross(a,b);c=a@b;K=np.array([[0,-v[2],v[1]],[v[2],0,-v[0]],[-v[1],v[0],0]]);return np.eye(3)+K+K@K/(1+c)
D={'armL':('foreL',(.066,-.997,0)),'foreL':('handL',(0,-.998,.05)),'handL':('f31L',(0,-.995,.09)),'thighL':('shinL',(.012,-1,.012)),'shinL':('footL',(0,-1,-.03))}
for k in list(D): D[k[:-1]+'R']=(D[k][0][:-1]+'R',(-D[k][1][0],D[k][1][1],D[k][1][2]))
A={};P={}
for n in names:
    A[n]=rot(J[ix[D[n][0]]]-J[ix[n]],D[n][1]) if n in D else (A['hand'+n[-1]] if n[0]=='f' and n[1].isdigit() else np.eye(3)); p=par[ix[n]]; P[n]=J[ix[n]].copy() if not p else P[p]+A[p]@(J[ix[n]]-J[ix[p]])
V=np.zeros_like(pos)
for k in range(4):
    for n in names:
        m=si[:,k]==ix[n]
        if m.any(): V[m]+=sw[m,k:k+1]*((pos[m]-J[ix[n]])@A[n].T+P[n])
keep=np.isin(pid,(0,1)); t=tri[keep[tri].all(1)]; W=np.zeros((len(V),len(names)),np.float32)
for k in range(4): np.add.at(W,(np.arange(len(V)),si[:,k]),sw[:,k])
grp=lambda f:W[:,[i for i,n in enumerate(names) if f(n)]].sum(1)
arm=grp(lambda n:n in('armL','foreL','handL') or (n.endswith('L') and n[0]=='f' and n[1].isdigit())); leg=grp(lambda n:n in('thighL','shinL','footL')); tor=grp(lambda n:n in('hips','spineA','spineB','chest','neck','clavL','clavR','thighL','thighR','armL','armR')); hd=grp(lambda n:n in('head','neck','jaw'))
def field(sel,y0,y1,dy,axis,sg,nt=180,hull=0,lim=.4):
    T=t[(sel[t]).all(1)]; tv=V[T]; ys=np.arange(y0,y1+1e-6,dy); th=np.arange(nt)/nt*2*np.pi; R=np.full((len(ys),nt),np.nan); C=np.zeros((len(ys),2))
    lo=tv[:,:,1].min(1);hi=tv[:,:,1].max(1)
    for k,y in enumerate(ys):
        cx,cz=axis(y); C[k]=cx,cz; q=tv[(lo<=y)&(hi>y)]
        if not len(q): continue
        s=[]
        for a,b in((0,1),(1,2),(2,0)):
            p,r=q[:,a],q[:,b]; f=(y-p[:,1])/np.where(np.abs(r[:,1]-p[:,1])<1e-9,1e-9,r[:,1]-p[:,1]); s.append(np.where(((p[:,1]<=y)!=(r[:,1]<=y))[:,None],p+(r-p)*f[:,None],np.nan))
        s=np.stack(s,1)[:,:,[0,2]]; seg=[]
        for w in s:
            w=w[~np.isnan(w[:,0])]
            if len(w)>=2: seg.append(w[:2])
        seg=np.array(seg)-[cx,cz]; dx=np.sin(th)[:,None];dz=np.cos(th)[:,None]; a=seg[:,0][None];e=(seg[:,1]-seg[:,0])[None]
        den=dx*e[...,1]-dz*e[...,0]; den=np.where(np.abs(den)<1e-12,1e-12,den); rr=(a[...,0]*e[...,1]-a[...,1]*e[...,0])/den; uu=(a[...,0]*dz-a[...,1]*dx)/den; ok=(uu>=-1e-6)&(uu<=1+1e-6)&(rr>0)&(rr<lim); rr=np.where(ok,rr,-1).max(1); R[k]=np.where(rr>0,rr,np.nan)
        if hull and np.isfinite(R[k]).sum()>8:
            from scipy.spatial import ConvexHull
            g=np.isfinite(R[k]); pts=np.stack([R[k,g]*np.sin(th[g]),R[k,g]*np.cos(th[g])],1); h=ConvexHull(pts); eq=h.equations; d=np.stack([np.sin(th),np.cos(th)],1)@eq[:,:2].T; rr=np.where(d>1e-6,-eq[:,2]/np.maximum(d,1e-6),9).min(1); R[k]=R[k]*(1-hull)+rr*hull if g.all() else rr
    for k in range(len(ys)): # fill open directions around the ring
        g=np.isfinite(R[k])
        if g.any() and not g.all(): i=np.arange(nt); R[k]=np.interp(i,np.concatenate([i[g]-nt,i[g],i[g]+nt]),np.tile(R[k,g],3))
    g=np.isfinite(R[:,0]); i=np.arange(len(ys))
    for c in range(nt): R[:,c]=np.interp(i,i[g],R[g,c])
    R=gaussian_filter(R,(sg[1]/dy,sg[0]/360*nt),mode=('nearest','wrap')); return ys,C,R
F={}
ax=lambda pts:(lambda y:(np.interp(y,[p[0] for p in pts],[p[1] for p in pts]),np.interp(y,[p[0] for p in pts],[p[2] for p in pts])))
aL,fL,hL=P['armL'],P['foreL'],P['handL']; tL,sL,oL=P['thighL'],P['shinL'],P['footL']
F['arm']=field(arm>.35,.90,1.50,.005,ax([(hL[1],hL[0],hL[2]),(fL[1],fL[0],fL[2]-.004),(aL[1],aL[0]+.004,aL[2]-.006)]),(9,.012))
F['leg']=field(leg>.35,.10,1.01,.005,ax([(oL[1],oL[0],oL[2]),(sL[1],sL[0],sL[2]-.012),(tL[1],tL[0]+.012,tL[2]-.002)]),(8,.012))
F['torso']=field((tor-arm*1.6)>.35,.92,1.60,.005,lambda y:(0,.012),(7,.014))
F['chest']=field((tor-arm*2)>.3,1.06,1.60,.005,lambda y:(0,.012),(12,.026),hull=.92)
F['bust']=field((tor-arm*2)>.3,1.06,1.60,.005,lambda y:(0,.012),(26,.050),hull=.98)
ys_,C_,R_=F['bust']; raw=field((tor-arm*2)>.3,1.06,1.60,.005,lambda y:(0,.012),(4,.006))[2]; top=np.maximum(R_,raw+.0035); top[:,60:120]=R_[:,60:120]; F['bust']=(ys_,C_,np.maximum(gaussian_filter(top,(3.2,5),mode=('nearest','wrap')),gaussian_filter(top,(1.6,2.5),mode=('nearest','wrap'))*.985))
F['neck']=field(hd>.4,1.50,1.66,.005,ax([(1.50,0,.000),(1.66,0,.028)]),(12,.012),lim=.12)
with open('fields.bin','wb') as f:
    f.write(np.int32([len(F)]).tobytes())
    for k,(ys,C,R) in F.items(): f.write(k.encode().ljust(16,b'\0')); f.write(np.int32([len(ys),R.shape[1]]).tobytes()); f.write(np.float32([ys[0],ys[1]-ys[0]]).tobytes()); f.write(C.astype(np.float32).tobytes()); f.write(R.astype(np.float32).tobytes()); print(k,'y %.2f..%.2f'%(ys[0],ys[-1]),'r front/left/back/right at quarters',[[round(float(R[int(len(ys)*q),c]),3) for c in (0,45,90,135)] for q in(.05,.25,.5,.75,.95)])
with open('body.bin','wb') as f: f.write(np.int32([len(V),len(t)]).tobytes()); f.write(V.astype(np.float32).tobytes()); f.write(t.astype(np.int32).tobytes())
json.dump({n:[round(float(x),4) for x in P[n]] for n in names if not (n[0]=='f' and n[1].isdigit()) or n.endswith('L')},open('joints.json','w')); print({n:np.round(P[n],3).tolist() for n in ('hips','spineA','spineB','chest','neck','head','clavL','armL','foreL','handL','thighL','shinL','footL','toeL')}); h=V[(hd>.6)&keep]; print('head box',h.min(0).round(3),h.max(0).round(3)); print('hand box',V[(arm>.9)&(V[:,1]<P['handL'][1])&keep].min(0).round(3),V[(arm>.9)&(V[:,1]<P['handL'][1])&keep].max(0).round(3)); ft=V[(leg>.0)&(V[:,1]<.1)&(V[:,0]>0)]; print('foot box',ft.min(0).round(3),ft.max(0).round(3))
