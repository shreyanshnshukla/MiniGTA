import os,sys; ROOT=os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)),'../..'))+'/'; WORK=os.environ.get('AERIE_WORK',ROOT+'work')+'/'
import sys
import mh, mkhuman as mk, numpy as np, cv2, os, json, glob
OUT=mk.OUT; AT=2048; rd=mk.rd
EXP={ # morph -> [(expression unit, weight)]
 'open':[('mouth-open',.75)], 'aa':[('mouth-open',.55),('mouth-parling',.35)], 'ee':[('mouth-retraction',.75),('mouth-open',.18),('mouth-parling',.35)], 'oo':[('mouth-pursing',.8),('mouth-protusion',.35),('mouth-open',.2)], 'mm':[('mouth-compression',.8)], 'smile':[('mouth-corner-puller',.8),('mouth-upward-retraction',.15)], 'frown':[('mouth-depression',.7)],
 'blink':[('eye-left-closure',1),('eye-right-closure',1)], 'squint':[('eye-left-slit',.6),('eye-right-slit',.6)], 'browup':[('eyebrows-left-up',.8),('eyebrows-right-up',.8),('eyebrows-left-inner-up',.3),('eyebrows-right-inner-up',.3)], 'browdn':[('eyebrows-left-down',.9),('eyebrows-right-down',.9)] }
def pores(im,seed):
    """break up the soft photo skin with fine pores and faint blotches"""
    r=np.random.default_rng(seed); h,w=im.shape[:2]; n=r.normal(0,1,(h,w)).astype(np.float32); f=cv2.GaussianBlur(n,(0,0),1.1)-cv2.GaussianBlur(n,(0,0),2.6); f/=f.std(); b=cv2.GaussianBlur(r.normal(0,1,(h//8,w//8)).astype(np.float32),(0,0),3); b=cv2.resize(b/b.std(),(w,h),interpolation=cv2.INTER_CUBIC); o=im.astype(np.float32); o*=(1-np.clip(f,0,3)*.022+np.clip(-f,0,3)*.012)[...,None]; o[...,2]*=1+b*.012; o[...,1]*=1-b*.008; return np.clip(o,0,255).astype(np.uint8)
def build(name,s):
    V=mh.curl(mh.shape(s),(20,30,20)); names=mh.CASTJ; BW=mh.weights(names); joints={n:mh.jpos(V,mh.SRC[n]) for n in names}; joints['hips']=(joints['thighL']+joints['thighR'])/2; race=max(s['race'],key=s['race'].get)
    VM={}
    for k,l in EXP.items():
        D=np.zeros_like(V)
        for u,w in l:
            for r_,rw in s['race'].items(): i,d=mh.target(f'expression/units/{r_}/{u}'); D[i]+=d*w*rw
        VM[k]=V+D
    cl=[mh.proxy('clothes',c) for c in s['wear']]; dele=np.zeros(len(mh.V0),bool)
    for P in cl: dele|=P['dele']
    A=np.zeros((AT,AT,4),np.uint8); A[...,3]=255; NM=np.full((1024,1024,3),(255,128,128),np.uint8); parts=[]
    sk=mk.skin(s['skin'],'male' if s['gender']>.5 else 'female'); tone=np.array(s.get('tone',[1,1,1]),np.float32)[::-1]; sk=np.clip(sk*tone,0,255).astype(np.uint8); u0,v0,w,h=mk.HEADR; crop=sk[int(v0*2048):int((v0+h)*2048),int(u0*2048):int((u0+w)*2048)]
    head=cv2.resize(crop,(1024,2048),interpolation=cv2.INTER_CUBIC); head=pores(head,len(name)*7+3)
    if s.get('paint'): head=s['paint'](head)
    A[0:2048,0:1024,:3]=head; bodyR=(1024,1024,512,512); A[1024:1536,1024:1536,:3]=cv2.resize(sk,(512,512),interpolation=cv2.INTER_AREA); hand=sk[int(.79*2048):2048,int(.355*2048):int(.775*2048)]; A[1536:1792,1024:1536,:3]=cv2.resize(hand,(512,256),interpolation=cv2.INTER_AREA)
    u_,v_=mh.VT[:,0],mh.VT[:,1]; t_=1-v_; hd=(u_>u0-.004)&(t_>v0-.01)&(t_<v0+h+.01); ha=(t_>.795)&(u_>.357)&(u_<.772); nv=len(u_)
    buv=np.concatenate([np.stack([(1024+u_*512)/AT,(1024+t_*512)/AT],1),np.stack([(u_-u0)/w*1024/AT,(t_-v0)/h*2048/AT],1),np.stack([(1024+(u_-.355)/.42*512)/AT,(1536+(t_-.79)/.21*256)/AT],1)])
    bt,bu=mh.tris([([c[0] for c in f],[c[1] for c in f]) for f in mh.BODYF]); N=mh.vnormals(V,bt); off=np.zeros_like(V); off[dele]=-N[dele]*.06
    under=np.zeros(len(V),bool)
    if s.get('undersuit'): # a close-fitting flight suit grown out of the body itself
        nk=joints['neck'][1]+.55; hx=np.minimum(np.abs(V[:,0]-joints['handL'][0]),np.abs(V[:,0]-joints['handR'][0])); iw=np.maximum(BW[:,[names.index(n) for n in names if n[0]=='f' and n[1].isdigit()]].sum(1),np.maximum(BW[:,names.index('handL')],BW[:,names.index('handR')])); under=(V[:,1]<nk)&(iw<.55); under&=~((BW[:,names.index('head')]>.3)); off[under&~dele]+=N[under&~dele]*.055
    vis=[([c[0] for c in f],[c[1] for c in f]) for f in mh.BODYF if not all(dele[c[0]] for c in f)]; vis=[(a,[q+(nv if all(hd[z] for z in b) else 2*nv if all(ha[z] for z in b) else 0) for q in b]) for a,b in vis]; vm={k:q+off for k,q in VM.items()}; pid_b=np.where(under,9,0); parts.append((V+off,vis,buv,BW,None,vm,pid_b))
    def px(kind,n,rect,pid,img=None,alpha=False,top=None):
        P=mh.proxy(kind,n); Q=mh.fit(P,V); w=np.einsum('ij,ijk->ik',np.clip(P['w'],0,None),BW[P['ref']]); w/=np.maximum(w.sum(1,keepdims=True),1e-6); x,y,W,H=rect; uv=np.stack([(x+P['uv'][:,0]*W)/AT,(y+(1-P['uv'][:,1])*H)/AT],1)
        if img is not None:
            r=cv2.resize(img,(W,H),interpolation=cv2.INTER_AREA if img.shape[0]>H else cv2.INTER_CUBIC); r=cv2.cvtColor(r,cv2.COLOR_GRAY2BGR) if r.ndim==2 else r; A[y:y+H,x:x+W,:3]=r[...,:3]; A[y:y+H,x:x+W,3]=r[...,3] if alpha and r.shape[2]==4 else 255
        parts.append((Q,P['faces'],uv,w,top,{k:mh.fit(P,q) for k,q in VM.items()},pid)); return P
    et=glob.glob(mh.PX+'eyes/HighPolyEyes/textures/'+s.get('eye','brown')+'*')+glob.glob(mh.MH+'eyes/materials/brown_eye.png'); px('eyes','HighPolyEyes',(1536,1536,256,256),5,rd(et[0],1)); Q,F,U,W_,tp,vm_,_=parts.pop(); clear=[((U[f[1],0]*AT-1536)/256>.855).all() and ((U[f[1],1]*AT-1536)/256>.855).all() for f in F]; parts.append((Q,[f for f,c in zip(F,clear) if not c],U,W_,tp,vm_,5)); parts.append((Q,[f for f,c in zip(F,clear) if c],U,W_,tp,vm_,12)); print('cornea faces',sum(clear),'of',len(F))
    tn=[d for d in glob.glob(mh.PX+'teeth/*') if 'base' in d.lower()] or glob.glob(mh.PX+'teeth/*'); tn=os.path.basename(tn[0]); T=mh.proxy('teeth',tn); im=mk.tex(T,'') ; px('teeth',tn,(1792,1536,256,256),10,im)
    tg=glob.glob(mh.PX+'tongue/*'); 
    if tg: g=os.path.basename(tg[0]); im=mk.tex(mh.proxy('tongue',g),''); px('tongue',g,(1536,1792,128,128),11,im if im is not None else np.full((8,8,3),(90,80,170),np.uint8))
    P=mh.proxy('hair',s['hair']); im=mk.tex(P,'diffuse'); g=im[...,:3].astype(np.float32).mean(2); al=im[...,3]>40; m=np.percentile(g[al],70); g=np.clip(g/m*150,0,255).astype(np.uint8); im=np.dstack([g,g,g,im[...,3]]); im=cv2.resize(im,(1024,512),interpolation=cv2.INTER_CUBIC); k=cv2.GaussianBlur(im[...,:3],(0,0),9); im[...,:3]=np.where(im[...,3:]>20,im[...,:3],np.maximum(k,90)); px('hair',s['hair'],(1024,512,1024,512),4,im,True)
    b='eyebrow'+s.get('brow','006'); px('eyebrows',b,(1664,1792,384,128),6,mk.tex(mh.proxy('eyebrows',b),'eyebrow'),True); l='eyelashes02' if s['gender']<.5 else 'Eyelashes01'; px('eyelashes',l,(1664,1920,384,128),7,mk.tex(mh.proxy('eyelashes',l),'eyelash'),True)
    waist=joints['spineB'][1]*.55+joints['spineA'][1]*.45
    for c,P in zip(s['wear'],cl):
        im=mk.tex(P,'diffuse'); im=im if im.ndim==3 else cv2.cvtColor(im,cv2.COLOR_GRAY2BGR)
        if c.startswith('shoes'): px('clothes',c,(1024,1792,512,256),3,im); continue
        im=mk.unlogo(im,c); ao=mk.tex(P,'_ao'); nm=mk.tex(P,'normal'); n=len(P['uv']); par=np.arange(n)
        def fd(a):
            while par[a]!=a: par[a]=par[par[a]]; a=par[a]
            return a
        Q=mh.fit(P,V); yy=np.zeros(n)
        for v,u in P['faces']:
            for a,b_ in zip(v,u): yy[b_]=Q[a,1]
            for b_ in u[1:]: par[fd(b_)]=fd(u[0])
        r=np.array([fd(i) for i in range(n)]); top=np.zeros(n,bool)
        for q in np.unique(r): m_=r==q; top[m_]=yy[m_].max()>waist+1.2
        f=im[...,:3].astype(np.float32); hh,ww=f.shape[:2]
        if s.get('dyes'):
            for sel,col in ((True,s['dyes'][0]),(False,s['dyes'][1])):
                if col is None: continue
                mkk=np.zeros((hh,ww),np.uint8)
                for v,u in P['faces']:
                    if top[u[0]]==sel: cv2.fillPoly(mkk,[np.round(np.stack([P['uv'][u,0]*ww,(1-P['uv'][u,1])*hh],1)).astype(np.int32)],255)
                mkk=cv2.dilate(mkk,np.ones((5,5)))>0; g=f@np.array([.114,.587,.299],np.float32); g=g/max(np.median(g[mkk]),12); f[mkk]=np.clip(g[mkk][:,None]*np.array(col[::-1],np.float32),0,255)
        if ao is not None: a=cv2.resize((ao if ao.ndim==2 else ao[...,:3].mean(2)).astype(np.float32)/255,(ww,hh)); f*=(.42+.58*a)[...,None]
        im=np.dstack([np.clip(f,0,255).astype(np.uint8),im[...,3] if im.shape[2]==4 else np.full((hh,ww),255,np.uint8)]); px('clothes',c,(1024,0,1024,512),np.where(top,1,2),im,True,top=True)
        if nm is not None: NM=cv2.resize(nm[...,:3],(1024,1024),interpolation=cv2.INTER_CUBIC)
    pos=[];nor=[];uv=[];sw=[];pid=[];TT=[];MO={k:[] for k in EXP};base=0
    for Q,F,U,W,top,vm,pf in parts:
        t,tu=mh.tris(F); n=mh.vnormals(Q,bt) if len(Q)==len(V) else mh.vnormals(Q,t); key=t.reshape(-1).astype(np.int64)*100000+tu.reshape(-1); uq,ix,inv=np.unique(key,return_index=True,return_inverse=True); vi=t.reshape(-1)[ix]; ui=tu.reshape(-1)[ix]; pos.append(Q[vi]); nor.append(n[vi]); uv.append(U[ui]); sw.append(W[vi]); pid.append(np.full(len(vi),pf) if np.isscalar(pf) else (pf[ui] if top else pf[vi])); TT.append(inv.reshape(-1,3)+base); base+=len(vi)
        for k in EXP: MO[k].append(vm[k][vi]-Q[vi])
    pos=np.concatenate(pos);nor=np.concatenate(nor);uv=np.concatenate(uv);sw=np.concatenate(sw);pid=np.concatenate(pid);TT=np.concatenate(TT); fl=pos[:,1].min(); o=np.argsort(-sw,1)[:,:4]; w=np.take_along_axis(sw,o,1); w/=w.sum(1,keepdims=True); sc=.1*s['h']/((pos[:,1].max()-fl)*.1)
    pos=(pos-[0,fl,0])*sc; J=np.array([(joints[n]-[0,fl,0])*sc for n in names]); mo=np.stack([np.concatenate(MO[k])*sc for k in EXP]); f=lambda a,n,t:a.astype(t).tofile(OUT+f'{name}.{n}')
    f(pos,'pos',np.float32);f(nor,'nor',np.float32);f(uv,'uv',np.float32);f(w,'sw',np.float32);f(o,'si',np.uint8);f(pid,'pid',np.uint8);f(TT,'tri',np.uint32);f(J,'J',np.float32);f(mo,'mo',np.float32); json.dump(dict(joints=names,par=[mh.PAR[n] for n in names],morphs=list(EXP),under=bool(s.get('undersuit'))),open(OUT+name+'.json','w'))
    cv2.imwrite(OUT+name+'_c.png',A); cv2.imwrite(OUT+name+'_n.png',NM); print(name,'verts',len(pos),'tris',len(TT),'morph max',[round(float(np.abs(m).max())*1000,1) for m in mo],'teeth',tn)
def stubble(k):
    def f(im): # jaw, chin and lip in the rotated head sheet: u to the right is down the face
        h,w=im.shape[:2]; y,x=np.mgrid[0:h,0:w].astype(np.float32); cx,cy=.70*w,.50*h; a=np.exp(-(((x-.76*w)/(.13*w))**2+((y-cy)/(.20*h))**2)**2)*k; lip=np.exp(-(((x-.655*w)/(.035*w))**2+((y-cy)/(.036*h))**2)**2); a*=1-lip*.95; n=np.random.default_rng(3).normal(0,1,(h,w)).astype(np.float32); n=cv2.GaussianBlur(n,(0,0),.9); n=np.clip(n/n.std()*.5+.6,0,1.4); return np.clip(im*(1-(a*n*.62))[...,None],0,255).astype(np.uint8)
    return f
C={
 'mira':dict(gender=0,age=.60,muscle=.62,weight=.44,height=.60,prop=.8,h=1.72,race={'caucasian':.78,'african':.12,'asian':.10},skin='young_lightskinned_female_diffuse',tone=[.88,.79,.73],hair='ponytail01',brow='001',eye='brown',undersuit=1,wear=['shoes02'],mods={'nose/nose-hump-incr':.4,'nose/nose-point-down':.2,'nose/nose-scale-horiz-decr':.3,'chin/chin-prominent-incr':.15,'chin/chin-width-decr':.35,'eyes/l-eye-height2-incr':.3,'eyes/r-eye-height2-incr':.3,'cheek/l-cheek-bones-incr':.5,'cheek/r-cheek-bones-incr':.5,'eyes/l-eye-scale-incr':.25,'eyes/r-eye-scale-incr':.25,'mouth/mouth-lowerlip-volume-incr':.55,'mouth/mouth-upperlip-volume-incr':.5,'head/head-diamond':.3,'head/head-oval':.35}),
 'ines':dict(gender=0,age=.70,muscle=.45,weight=.52,height=.5,prop=.75,h=1.68,race={'african':.85,'caucasian':.15},skin='middleage_darkskinned_female_diffuse',tone=[1.10,1.12,1.12],hair='Braid01',brow='010',eye='brown',wear=['female_elegantsuit01','shoes03'],dyes=([52,104,110],[34,36,42]),mods={'head/head-oval':.6,'nose/nose-scale-horiz-decr':.25,'mouth/mouth-scale-horiz-incr':.2,'cheek/l-cheek-volume-incr':.25,'cheek/r-cheek-volume-incr':.25}),
 'jun':dict(gender=1,age=.57,muscle=.72,weight=.52,height=.6,prop=.8,h=1.83,race={'african':.6,'asian':.4},skin='young_darkskinned_male_diffuse',tone=[1.26,1.24,1.22],hair='short01',brow='001',eye='brown',paint=stubble(.42),wear=['male_worksuit01','shoes02'],mods={'chin/chin-width-incr':.4,'head/head-square':.4,'nose/nose-volume-incr':.2,'chin/chin-cleft-incr':.3}),
}
for a_ in [x for x in sys.argv[1:] if '@' in x]: # name@base,key=val,...
    n_,q_=a_.split('@'); q_=q_.split(','); C[n_]={**C[q_[0]],**{k:(v if not v.startswith('[') else eval(v.replace(';',','))) for k,v in (z.split('=') for z in q_[1:])}}
if __name__=='__main__':
    for k in ([x.split('@')[0] for x in sys.argv[1:]] or C): build(k,C[k])
