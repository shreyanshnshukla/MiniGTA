import os,sys; ROOT=os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)),'../..'))+'/'; WORK=os.environ.get('AERIE_WORK',ROOT+'work')+'/'
import sys
import mh, numpy as np, cv2, os, json, glob
OUT=WORK+'out/'; os.makedirs(OUT,exist_ok=True)
AT=1024
rd=lambda p,f=cv2.IMREAD_UNCHANGED: cv2.imread(p,f)
def hsv_gray(im): return cv2.cvtColor(im,cv2.COLOR_BGR2GRAY)
HI={}
def hi(sex):
    if sex not in HI:
        a=rd(mh.R+f'skins2k/young_lightskinned_{sex}_diffuse.png',1).astype(np.float32); HI[sex]=a/np.maximum(cv2.GaussianBlur(a,(0,0),14),1)
    return HI[sex]
def skin(name,sex,size=2048,k=1.0):
    p=glob.glob(mh.SK+'*/textures/'+name+'.png')[0]; a=cv2.resize(rd(p,1),(2048,2048),interpolation=cv2.INTER_CUBIC).astype(np.float32); low=cv2.GaussianBlur(a,(0,0),7)
    d=hi(sex)**k; out=np.clip(low*d*.75+a*d.mean()*.25,0,255).astype(np.uint8)
    return out if size==2048 else cv2.resize(out,(size,size),interpolation=cv2.INTER_AREA)
def tex(P,kind):
    f=[x for x in glob.glob(P['dir']+'/textures/*') if kind in os.path.basename(x)]; return rd(f[0]) if f else None
def unlogo(im,name):
    """paint out the printed chest logos"""
    b=im[...,:3].astype(int); 
    if name in('male_casualsuit02','male_casualsuit04','female_casualsuit01','female_casualsuit02','female_sportsuit01'): m=((b[...,2]>b[...,0]*.85)&(b[...,2]>50))|((np.abs(b[...,2]-b[...,0])<34)&(b[...,2]>70))
    elif name=='male_casualsuit06': m=(b[...,2]-b[...,0]>38)
    else: return im
    n,l,s,c=cv2.connectedComponentsWithStats(cv2.dilate(m.astype(np.uint8),np.ones((5,5))));out=np.zeros(m.shape,np.uint8)
    for i in range(1,n):
        x,y,w,h,a=s[i]
        if 60<a<16000 and w<230 and h<230 and w>14 and h>14: out[l==i]=1
    r=cv2.inpaint(im[...,:3],cv2.dilate(out,np.ones((7,7))),5,cv2.INPAINT_TELEA); im=im.copy(); im[...,:3]=r; return im
HEADR=(.637,.145,.363,.71) # u0,v0(top-down),w,h of the head island in the skin sheet
def build(name,s,cast=False):
    V=mh.shape(s); V=mh.curl(V) if not s.get('flat') else V; names=mh.CASTJ if cast else mh.JN; BW=mh.weights(names); joints={n:mh.jpos(V,mh.SRC[n]) for n in names}; joints['hips']=(joints['thighL']+joints['thighR'])/2
    parts=[] # (verts, faces[(v,u)], uv, weights, part id fn, atlas rect)
    cl=[mh.proxy('clothes',c) for c in s['wear']]; dele=np.zeros(len(mh.V0),bool)
    for P in cl: dele|=P['dele']
    if s.get('keep'): dele&=~s['keep'](V)
    A=np.zeros((AT,AT,4),np.uint8); A[...,3]=255; NM=np.full((512,512,3),(255,128,128),np.uint8) # BGR: B=ao R=nx G=ny stored later
    # skin: head + body + hands from one sheet
    sk=skin(s['skin'],'male' if s['gender']>.5 else 'female'); tone=np.array(s.get('tone',[1,1,1]),np.float32)[::-1]; sk=np.clip(sk*tone,0,255).astype(np.uint8)
    if s.get('stub'): # beard shadow over jaw and lip
        pass
    u0,v0,w,h=HEADR; crop=sk[int(v0*2048):int((v0+h)*2048),int(u0*2048):int((u0+w)*2048)]; hr=(0,512,340,512) # tall strip
    A[512:1024,0:340,:3]=cv2.resize(crop,(340,512),interpolation=cv2.INTER_AREA); A[512:852,340:680,:3]=cv2.resize(sk,(340,340),interpolation=cv2.INTER_AREA)
    hand=sk[int(.79*2048):2048,int(.355*2048):int(.775*2048)]; A[852:1024,340:680,:3]=cv2.resize(hand,(340,172),interpolation=cv2.INTER_AREA)
    vis=[([c[0] for c in f],[c[1] for c in f]) for f in mh.BODYF if not all(dele[c[0]] for c in f)]
    u_,v_=mh.VT[:,0],mh.VT[:,1]; t_=1-v_; hd=(u_>u0-.004)&(t_>v0-.01)&(t_<v0+h+.01); ha=(t_>.795)&(u_>.357)&(u_<.772); nv=len(u_)
    buv=np.concatenate([np.stack([(340+u_*340)/AT,(512+t_*340)/AT],1),np.stack([(u_-u0)/w*340/AT,(512+(t_-v0)/h*512)/AT],1),np.stack([(340+(u_-.355)/.42*340)/AT,(852+(t_-.79)/.21*172)/AT],1)])
    vis=[(a,[q+(nv if all(hd[z] for z in b) else 2*nv if all(ha[z] for z in b) else 0) for q in b]) for a,b in vis]
    B=V.copy(); inn=dele[:len(V)]; bt,bu=mh.tris([([c[0] for c in f],[c[1] for c in f]) for f in mh.BODYF]); N=mh.vnormals(V,bt); B[inn]-=N[inn]*.06
    parts.append((B,vis,buv,BW,lambda y,i:0))
    # eyes, brows, lashes
    def px(kind,n,rect,pid,img=None,alpha=False,noshift=None):
        P=mh.proxy(kind,n); Q=mh.fit(P,V); w=np.einsum('ij,ijk->ik',np.clip(P['w'],0,None),BW[P['ref']]); w/=np.maximum(w.sum(1,keepdims=True),1e-6)
        x,y,W,H=rect; uv=np.stack([(x+P['uv'][:,0]*W)/AT,(y+(1-P['uv'][:,1])*H)/AT],1)
        if img is not None:
            r=cv2.resize(img,(W,H),interpolation=cv2.INTER_AREA); 
            if r.ndim==2: r=cv2.cvtColor(r,cv2.COLOR_GRAY2BGR)
            A[y:y+H,x:x+W,:3]=r[...,:3]; A[y:y+H,x:x+W,3]=r[...,3] if alpha and r.shape[2]==4 else 255
        parts.append((Q,P['faces'],uv,w,pid)); return P,Q
    ey=s.get('eye','brown_eye'); et=glob.glob(mh.MH+'eyes/materials/'+ey+'.png')+glob.glob(mh.PX+'eyes/*/textures/'+ey+'*.png')
    px('eyes','HighPolyEyes' if cast else 'Low-Poly',(680,900,124,124),lambda y,i:5,rd(et[0],1))
    # hair
    if s.get('hair'):
        P=mh.proxy('hair',s['hair']); im=tex(P,'diffuse'); g=im[...,:3].astype(np.float32).mean(2); al=im[...,3]>40; m=np.percentile(g[al],70) if al.any() else 100; g=np.clip(g/m*150,0,255).astype(np.uint8); im=np.dstack([g,g,g,im[...,3]])
        # bleed colour under the alpha edge
        k=im.copy(); 
        for _ in range(6): b=cv2.blur(k[...,:3],(9,9)); bw=cv2.blur((k[...,3]>20).astype(np.float32),(9,9)); q=(k[...,3]<=20)&(bw>0); k[q,:3]=np.clip(b[q]/bw[q][:,None],0,255)
        im[...,:3]=np.where(im[...,3:]>20,im[...,:3],np.where(k[...,:3]>0,k[...,:3],110)); px('hair',s['hair'],(512,0,512,512),lambda y,i:4,im,True)
    bp=glob.glob(mh.PX+'eyebrows/eyebrow'+s.get('brow','006')+'/*.json')
    if bp: P=mh.proxy('eyebrows','eyebrow'+s.get('brow','006')); im=tex(P,'eyebrow'); px('eyebrows','eyebrow'+s.get('brow','006'),(808,900,216,60),lambda y,i:6,im,True)
    if cast or True:
        P=mh.proxy('eyelashes','Eyelashes01' if s['gender']>.5 else 'eyelashes02'); im=tex(P,'eyelash'); px('eyelashes','Eyelashes01' if s['gender']>.5 else 'eyelashes02',(808,964,216,60),lambda y,i:7,im,True)
    # clothes
    waist=joints['spineB'][1]*.55+joints['spineA'][1]*.45
    for c,P in zip(s['wear'],cl):
        shoe=c.startswith('shoes'); im=tex(P,'diffuse') if not c.startswith('fedora') else tex(P,'texture'); im=im if im.ndim==3 else cv2.cvtColor(im,cv2.COLOR_GRAY2BGR); im=unlogo(im,c); ao=tex(P,'_ao'); nm=tex(P,'normal'); isl=None
        if not shoe and not c.startswith('fedora'):
            # uv islands -> shirt or trousers
            n=len(P['uv']); par=np.arange(n)
            def fd(a):
                while par[a]!=a: par[a]=par[par[a]]; a=par[a]
                return a
            Q=mh.fit(P,V); yy=np.zeros(n); 
            for v,u in P['faces']:
                for a,b in zip(v,u): yy[b]=Q[a,1]
                for b in u[1:]: par[fd(b)]=fd(u[0])
            r=np.array([fd(i) for i in range(n)]); top=np.zeros(n,bool); hw=joints['handL'][1]
            for q in np.unique(r):
                m=r==q; hi_=yy[m].max(); lo=yy[m].min(); top[m]=(hi_>waist+1.2) if not s.get('onepiece') else True
            # mask image of the shirt area so it can be re-dyed
            mk=np.zeros(im.shape[:2],np.uint8); hh,ww=mk.shape
            for v,u in P['faces']:
                if top[u[0]]: cv2.fillPoly(mk,[np.round(np.stack([P['uv'][u,0]*ww,(1-P['uv'][u,1])*hh],1)).astype(np.int32)],255)
            mk=cv2.dilate(mk,np.ones((5,5))); b=im[...,:3].astype(np.float32); g=b@np.array([.114,.587,.299],np.float32); sel=mk>0; med=np.median(g[sel]) if sel.any() else 100; g2=np.clip(g/max(med,12)*138,0,255)
            if s.get('dye',True): b[sel]=np.repeat(g2[sel][:,None],3,1)
            if ao is not None: a=(ao if ao.ndim==2 else ao[...,:3].mean(2)).astype(np.float32)/255; a=cv2.resize(a,(ww,hh)); b*=(.45+.55*a)[...,None]
            im=np.dstack([np.clip(b,0,255).astype(np.uint8),im[...,3] if im.shape[2]==4 else np.full(im.shape[:2],255,np.uint8)]); 
            if nm is not None: NM[...,:3]=cv2.resize(nm[...,:3],(512,512)); 
            px('clothes',c,(0,0,512,512),(lambda t:lambda y,i:np.where(t[i],1,2))(top),im,True)
        elif shoe: px('clothes',c,(680,512,344,344),lambda y,i:3,im)
        else: px('clothes',c,(680,640,344,216),lambda y,i:8,im)
    # assemble
    pos=[];nor=[];uv=[];sw=[];pid=[];T=[];base=0
    for Q,F,U,W,pf in parts:
        t,tu=mh.tris(F); n=mh.vnormals(Q,t) if len(Q)!=len(V) else mh.vnormals(Q,bt); key=t.reshape(-1).astype(np.int64)*100000+tu.reshape(-1); uq,ix,inv=np.unique(key,return_index=True,return_inverse=True); vi=t.reshape(-1)[ix]; ui=tu.reshape(-1)[ix]
        pos.append(Q[vi]); nor.append(n[vi]); uv.append(U[ui]); sw.append(W[vi]); p=pf(Q[vi,1],ui); pid.append(np.full(len(vi),p) if np.isscalar(p) else np.asarray(p)); T.append(inv.reshape(-1,3)+base); base+=len(vi)
    pos=np.concatenate(pos);nor=np.concatenate(nor);uv=np.concatenate(uv);sw=np.concatenate(sw);pid=np.concatenate(pid);T=np.concatenate(T); fl=pos[:,1].min()
    o=np.argsort(-sw,1)[:,:4]; w=np.take_along_axis(sw,o,1); w/=w.sum(1,keepdims=True); pos=(pos-[0,fl,0])*.1; J=np.array([(joints[n]-[0,fl,0])*.1 for n in names])
    np.savez(OUT+name+'.npz',pos=pos.astype(np.float32),nor=nor.astype(np.float32),uv=uv.astype(np.float32),si=o.astype(np.uint8),sw=w.astype(np.float32),pid=pid.astype(np.uint8),tri=T.astype(np.uint32),J=J.astype(np.float32))
    for f,a in (('pos',pos),('nor',nor),('uv',uv),('sw',w),('J',J)): a.astype(np.float32).tofile(OUT+f'{name}.{f}')
    o.astype(np.uint8).tofile(OUT+name+'.si'); pid.astype(np.uint8).tofile(OUT+name+'.pid'); T.astype(np.uint32).tofile(OUT+name+'.tri')
    cv2.imwrite(OUT+name+'_c.png',A); cv2.imwrite(OUT+name+'_n.png',NM); print(name,'verts',len(pos),'tris',len(T),'height %.2f'%pos[:,1].max()); return pos
