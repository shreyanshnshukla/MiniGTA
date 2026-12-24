import numpy as np,cv2,sys
from PIL import Image
f,pw,out,mode=sys.argv[1],int(sys.argv[2]),sys.argv[3],sys.argv[4]; ph=pw*3//4; a=np.fromfile(f,np.float32).reshape(-1,ph,pw,9)
def den(q):
    c,al,n=q[...,:3],q[...,3:6],q[...,6:9]; ir=c/(al+.02); L=np.log1p(np.clip(ir,0,60)); g=np.concatenate([al*3,n*1.2],-1); acc=np.zeros_like(L); w=np.zeros(L.shape[:2]+(1,),np.float32); R=5
    m=cv2.medianBlur(L.astype(np.float32),3); d=L-m; L=np.where(d>.9,m,L)
    for dy in range(-R,R+1):
        for dx in range(-R,R+1):
            M=np.float32([[1,0,dx],[0,1,dy]]); sh=lambda z:np.dstack([cv2.warpAffine(z[...,i],M,(z.shape[1],z.shape[0]),borderMode=cv2.BORDER_REPLICATE) for i in range(z.shape[2])]); gs=sh(g); ls=sh(L); k=np.exp(-((gs-g)**2).sum(-1)*14-((ls-L)**2).sum(-1)*1.1-(dx*dx+dy*dy)/14.)[...,None]; acc+=ls*k; w+=k
    return np.expm1(acc/w)*(al+.02)
ims=[]
for q in a:
    c=den(q); e=.42/np.exp(np.log(np.clip(c.mean(-1),.02,8)).mean()); c=c*min(e,2.2)*.75; c=c*(1+c/9)/(1+c); ims.append((np.clip(c,0,1)**(1/2.2)*255+.5).astype(np.uint8))
k=int(np.ceil(len(ims)/4)); sheet=np.vstack([np.hstack(ims[i*4:i*4+4]) for i in range(k)]); print(sheet.shape)
Image.fromarray(sheet).save(out,quality=88 if mode=='webp' else 90,**({'method':6} if mode=='webp' else {}))
