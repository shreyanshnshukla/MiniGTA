import os,sys; ROOT=os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)),'../..'))+'/'; WORK=os.environ.get('AERIE_WORK',ROOT+'work')+'/'
import numpy as np,cv2,os
from PIL import Image
OUT=ROOT+'assets/fx/'; os.makedirs(OUT,exist_ok=True)
def go(f,name,size):
    a=np.fromfile(f,np.uint8).reshape(64,256,256,6).copy(); px=size//8; A=np.zeros((size,size,3),np.uint8); B=np.zeros((size,size,3),np.uint8)
    for i in range(64):
        q=a[i].astype(np.float32)/255; al=q[...,0]; w=al+1e-4
        L=q[...,2:6].copy()
        # carry the light values outwards past the edge so filtering never picks up black
        nb=cv2.GaussianBlur(L*w[...,None],(0,0),7)/cv2.GaussianBlur(w,(0,0),7)[...,None]; far=(L*w[...,None]).sum((0,1))/w.sum(); k=np.clip(al*6,0,1)[...,None]; cov=np.clip(cv2.GaussianBlur(al,(0,0),7)*40,0,1)[...,None]; L=L*k+(nb*cov+far*(1-cov))*(1-k)
        cell=np.concatenate([q[...,0:2],L],-1)
        if px!=256: cell=cv2.resize(cell,(px,px),interpolation=cv2.INTER_AREA)
        # keep a clean border around every cell
        m=np.minimum(np.arange(px),px-1-np.arange(px)); m=np.clip((np.minimum(m[:,None],m[None,:])-1)/3,0,1); cell[...,0]*=m; cell[...,1]*=m
        y,x=divmod(i,8); c=(np.clip(cell,0,1)*255+.5).astype(np.uint8); A[y*px:y*px+px,x*px:x*px+px]=c[...,[0,1,2]]; B[y*px:y*px+px,x*px:x*px+px]=c[...,[3,4,5]]
    for n,im,ql in ((name+'_a',A,84),(name+'_b',B,74)):
        Image.fromarray(im).save(OUT+n+'.webp',quality=ql,method=6,use_sharp_yuv=True); print(n,im.shape,os.path.getsize(OUT+n+'.webp'))
go('a_boom.raw','boom',2048); go('g_dust.raw','grit',1024)
