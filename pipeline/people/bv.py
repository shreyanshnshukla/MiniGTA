import os,sys; ROOT=os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)),'../..'))+'/'; WORK=os.environ.get('AERIE_WORK',ROOT+'work')+'/'
import numpy as np,glob,sys,os
def load(p):
    L=open(p).read().split('\n'); J=[];stk=[];i=0
    while True:
        l=L[i].strip(); i+=1
        if l.startswith('ROOT') or l.startswith('JOINT'): J.append([l.split()[1],stk[-1] if stk else -1,None,None]); cur=len(J)-1
        elif l.startswith('End'): J.append(['end',cur,None,0]); cur=len(J)-1
        elif l=='{': stk.append(cur)
        elif l=='}': stk.pop(); cur=stk[-1] if stk else -1
        elif l.startswith('OFFSET'): J[cur][2]=[float(x) for x in l.split()[1:]]
        elif l.startswith('CHANNELS'): J[cur][3]=int(l.split()[1])
        elif l.startswith('Frames'): n=int(l.split()[1])
        elif l.startswith('Frame Time'): ft=float(l.split()[2]); break
    D=np.array([[float(x) for x in l.split()] for l in L[i:i+n] if l.strip()]); return J,D,ft
def rz(a): c,s=np.cos(a),np.sin(a); o=np.zeros(a.shape+(3,3)); o[...,0,0]=c;o[...,0,1]=-s;o[...,1,0]=s;o[...,1,1]=c;o[...,2,2]=1; return o
def ry(a): c,s=np.cos(a),np.sin(a); o=np.zeros(a.shape+(3,3)); o[...,0,0]=c;o[...,0,2]=s;o[...,2,0]=-s;o[...,2,2]=c;o[...,1,1]=1; return o
def rx(a): c,s=np.cos(a),np.sin(a); o=np.zeros(a.shape+(3,3)); o[...,1,1]=c;o[...,1,2]=-s;o[...,2,1]=s;o[...,2,2]=c;o[...,0,0]=1; return o
def fk(J,D):
    G=[];P=[];c=0
    for n,p,o,ch in J:
        if ch==6: pos=D[:,c:c+3]; c+=3
        if ch: R=rz(np.radians(D[:,c]))@ry(np.radians(D[:,c+1]))@rx(np.radians(D[:,c+2])); c+=3
        else: R=np.repeat(np.eye(3)[None],len(D),0)
        if p<0: G.append(R);P.append(pos)
        else: P.append(P[p]+np.einsum('tij,j->ti',G[p],np.array(o))); G.append(G[p]@R)
    return np.array(G),np.array(P)
if __name__=='__main__':
    for f in sorted(glob.glob(WORK+'bvh/*.bvh')):
        J,D,ft=load(f); G,P=fk(J,D); nm=[j[0] for j in J]; h=P[0]; hd=nm.index('Head'); H=P[hd][0,1]-P[nm.index('LeftFoot')][0,1]; sc=1.55/H
        v=np.linalg.norm(np.diff(h[1:,[0,2]],axis=0),axis=1)*sc/ft; d=np.linalg.norm(h[-1,[0,2]]-h[1,[0,2]])*sc; ln=np.sum(v)*ft
        print(os.path.basename(f),'frames',len(D),'dt',ft,'dur %.1f'%(len(D)*ft),'speed med %.2f'%np.median(v),'dist %.1f path %.1f'%(d,ln))
