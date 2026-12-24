# CMU motion capture -> looping clips on our 22-joint skeleton (global rotations, retargeted from the capture's T-pose)
import os,sys; ROOT=os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)),'../..'))+'/'; WORK=os.environ.get('AERIE_WORK',ROOT+'work')+'/'
import sys
import numpy as np, json, bv, mh
B=WORK+'bvh/'; FPS=30
MAP={'hips':'Hips','spineA':'LowerBack','spineB':'Spine','chest':'Spine1','neck':'Neck','head':'Head'}
for s,S in (('L','Left'),('R','Right')): MAP.update({'clav'+s:S+'Shoulder','arm'+s:S+'Arm','fore'+s:S+'ForeArm','hand'+s:S+'Hand','thigh'+s:S+'UpLeg','shin'+s:S+'Leg','foot'+s:S+'Foot','toe'+s:S+'ToeBase'})
NEXT={'arm':'ForeArm','fore':'Hand','thigh':'Leg','shin':'Foot','foot':'ToeBase'}
REF=np.load(WORK+'out/m1.npz')['J']; JX={n:i for i,n in enumerate(mh.JN)}
KID={'arm':'fore','fore':'hand','thigh':'shin','shin':'foot','foot':'toe'}
def align(a,b):
    a=a/np.linalg.norm(a);b=b/np.linalg.norm(b);v=np.cross(a,b);c=a@b;K=np.array([[0,-v[2],v[1]],[v[2],0,-v[0]],[-v[1],v[0],0]]);return np.eye(3)+K+K@K/(1+c)
def q_of(R):
    m=R; t=np.trace(m,axis1=-2,axis2=-1); q=np.empty(m.shape[:-2]+(4,))
    q[...,3]=np.sqrt(np.maximum(0,1+t))/2; q[...,0]=np.copysign(np.sqrt(np.maximum(0,1+m[...,0,0]-m[...,1,1]-m[...,2,2]))/2,m[...,2,1]-m[...,1,2]); q[...,1]=np.copysign(np.sqrt(np.maximum(0,1-m[...,0,0]+m[...,1,1]-m[...,2,2]))/2,m[...,0,2]-m[...,2,0]); q[...,2]=np.copysign(np.sqrt(np.maximum(0,1-m[...,0,0]-m[...,1,1]+m[...,2,2]))/2,m[...,1,0]-m[...,0,1]); return q/np.linalg.norm(q,axis=-1,keepdims=True)
def smooth_q(Q,k):
    for _ in range(k):
        P=np.concatenate([Q[:1],Q,Q[-1:]]); P=P*np.where((P*P[len(P)//2:len(P)//2+1]).sum(-1,keepdims=True)<0,-1,1); Q=(P[:-2]+2*P[1:-1]+P[2:]); Q/=np.linalg.norm(Q,axis=-1,keepdims=True)
    return Q
def clip(f,t0=None,t1=None,loop='walk',arms=4,name=''):
    J,D,ft=bv.load(B+f+'.bvh'); st=max(1,round(1/FPS/ft)); G,P=bv.fk(J,D); nm=[j[0] for j in J]; ix={n:i for i,n in enumerate(nm)}
    leg=np.linalg.norm(P[ix['LeftUpLeg']][0]-P[ix['LeftLeg']][0])+np.linalg.norm(P[ix['LeftLeg']][0]-P[ix['LeftFoot']][0]); myleg=np.linalg.norm(REF[JX['thighL']]-REF[JX['shinL']])+np.linalg.norm(REF[JX['shinL']]-REF[JX['footL']]); sc=myleg/leg
    a=1 if t0 is None else max(1,int(t0/ft)); b=len(D) if t1 is None else min(len(D),int(t1/ft)); F=np.arange(a,b,st); R=np.empty((len(F),22,3,3))
    for n,i in JX.items():
        s=ix[MAP[n]]; rel=G[s][F]@G[s][0].T; k=n[:-1] if n[-1] in 'LR' else n; A=np.eye(3)
        if k in KID: S='Left' if n[-1]=='L' else 'Right'; A=align(REF[JX[KID[k]+n[-1]]]-REF[i],P[ix[S+NEXT[k]]][0]-P[s][0])
        if k=='hand': s2=ix[MAP['fore'+n[-1]]]; S='Left' if n[-1]=='L' else 'Right'; A=align(REF[JX['hand'+n[-1]]]-REF[JX['fore'+n[-1]]],P[ix[S+'Hand']][0]-P[s2][0]); rel2=G[s2][F]@G[s2][0].T; qa=q_of(rel2@A);qb=q_of(rel@A); qb*=np.where((qa*qb).sum(-1,keepdims=True)<0,-1,1); q=qa*.55+qb*.45; q/=np.linalg.norm(q,axis=-1,keepdims=True); R[:,i]=mat(q); continue
        if k=='toe': S='Left' if n[-1]=='L' else 'Right'; A=np.eye(3)
        R[:,i]=rel@A
    H=P[0][F]*sc; H0=REF[0]; 
    # travel direction -> +z
    d=H[-1]-H[0]; sp=np.hypot(d[0],d[2])/((len(F)-1)*st*ft)
    if loop=='walk': th=np.arctan2(d[0],d[2])
    else: fw=R[:,0]@np.array([0,0,1.]); m=fw.mean(0); th=np.arctan2(m[0],m[2])
    Y=bv.ry(np.array(-th)); R=Y@R; H=H@Y.T
    Q=q_of(R); 
    for i in range(22): # hemisphere continuity
        for t in range(1,len(Q)):
            if (Q[t,i]*Q[t-1,i]).sum()<0: Q[t,i]*=-1
    # arms a touch away from the body: clothes are bulkier than a capture suit
    dt=st*ft; key=[JX[k] for k in ('thighL','shinL','thighR','shinR','armL','armR','foreL','foreR','spineB')]
    if loop in('walk','idle'):
        best=(1e9,0,0); n=len(Q); lo,hi=(int(.62/dt),int(1.7/dt)) if loop=='walk' else (int(3.6/dt),int(7.5/dt))
        for i in range(2,n-lo-3):
            for j in range(i+lo,min(n-3,i+hi)):
                e=0
                for o in (-2,0,2): e+=(1-np.abs((Q[i+o,key]*Q[j+o,key]).sum(-1))).sum()
                if loop=='idle': e+=((H[i]-H[j])**2).sum()*2
                if e<best[0]: best=(e,i,j)
        e,i,j=best; L=j-i; q=Q[i:j].copy(); h=H[i:j].copy(); w=np.linspace(0,1,L,endpoint=False)[:,None]; endh=H[j]; drift=(endh-H[i]); sp=np.hypot(drift[0],drift[2])/(L*dt) if loop=='walk' else 0
        if loop=='walk': h=h-w*drift
        else: h=h-w*drift
        qe=Q[j]*np.where((Q[j]*Q[i]).sum(-1,keepdims=True)<0,-1,1); err=qe-Q[i]; q=q-w[...,None]*err[None]; q/=np.linalg.norm(q,axis=-1,keepdims=True)
        h[:,[0,2]]-=h[:,[0,2]].mean(0) if loop=='walk' else h[0,[0,2]]
    else: q=Q;h=H.copy();h[:,[0,2]]-=h[0,[0,2]];e=0
    # ground the feet: put the lowest sole point at the floor over the clip
    Rq=mat(q); low=1e9; lows=[]
    for t in range(len(q)):
        pos=fk(Rq[t],h[t]); lows.append(min(pos[JX['toeL']][1],pos[JX['toeR']][1],pos[JX['footL']][1]-.045,pos[JX['footR']][1]-.045))
    lows=np.array(lows); fl=np.percentile(lows,20); h[:,1]-=fl-REF[JX['toeL']][1]
    # resample to 24 fps to save space
    n2=max(8,int(round(len(q)*dt*24))); u=np.linspace(0,len(q),n2,endpoint=False); i0=np.floor(u).astype(int); i1=(i0+1)%len(q) if loop!='once' else np.minimum(i0+1,len(q)-1); f=(u-i0)[:,None]; qa=q[i0];qb=q[i1]; qb=qb*np.where((qa*qb).sum(-1,keepdims=True)<0,-1,1); qn=qa*(1-f[...,None])+qb*f[...,None]; qn/=np.linalg.norm(qn,axis=-1,keepdims=True); hn=h[i0]*(1-f)+h[i1]*f
    print(name or f,'frames',n2,'dur %.2f'%(n2/24),'speed %.2f'%sp,'err %.3f'%e,'hip y %.2f..%.2f (rest %.2f)'%(hn[:,1].min(),hn[:,1].max(),REF[0][1])); return dict(name=name,q=qn,h=hn-REF[0],speed=float(sp),loop=loop!='once')
def mat(q):
    x,y,z,w=np.moveaxis(q,-1,0); return np.stack([np.stack([1-2*(y*y+z*z),2*(x*y-z*w),2*(x*z+y*w)],-1),np.stack([2*(x*y+z*w),1-2*(x*x+z*z),2*(y*z-x*w)],-1),np.stack([2*(x*z-y*w),2*(y*z+x*w),1-2*(x*x+y*y)],-1)],-2)
def fk(R,h):
    P=np.empty((22,3))
    for n,i in JX.items():
        p=mh.PAR[n]
        P[i]=h if p is None else P[JX[p]]+R[JX[p]]@(REF[i]-REF[JX[p]])
    return P
if __name__=='__main__':
    C=[clip('07_01',name='walk1'),clip('35_01',name='walk2'),clip('08_04',name='walk3'),clip('16_15',name='walk4'),clip('02_01',name='walk5'),clip('16_35',name='run1'),clip('35_17',name='run2'),clip('82_08',0,6,'idle',name='idle1'),clip('18_08',2.1,9.9,'idle',name='idle2'),clip('18_08',9.0,17.2,'idle',name='talk1'),clip('19_08',1,16,'idle',name='talk2'),clip('79_36',.3,4.2,'idle',name='phone'),clip('113_27',.1,2.9,'once',name='wave'),clip('79_73',.5,6.5,'once',name='scared')]
    q=np.concatenate([c['q'] for c in C]); h=np.concatenate([c['h'] for c in C]); m=[];o=0
    for c in C: m.append(dict(name=c['name'],start=o,frames=len(c['q']),speed=round(c['speed'],3),loop=c['loop'])); o+=len(c['q'])
    (np.clip(np.round(q*32767),-32767,32767).astype('<i2')).tofile(WORK+'out/anim.q'); (np.round(h*10000).astype('<i2')).tofile(WORK+'out/anim.h'); json.dump(m,open(WORK+'out/anim.json','w')); print('total frames',o)
