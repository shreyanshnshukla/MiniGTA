# mixes the score with the sounds recorded from the game. python3 mix.py dir -> dir/mix.wav
import numpy as np, json, sys, wave, os
from scipy.signal import fftconvolve, butter, sosfilt
D=sys.argv[1]; SR=48000; rng=np.random.default_rng(3)
cuts=[l.split() for l in open(D+'/cuts.txt')]; total=float(cuts[-1][1])+float(cuts[-1][2]); N=int(round(total*SR))
s=np.fromfile(D+'/score.f32',np.float32).reshape(-1,4)[:N]
# a big dark hall
n=int(3.4*SR); t=np.arange(n)/SR; ir=np.zeros((n,2),np.float32)
for c in range(2):
    w=rng.standard_normal(n).astype(np.float32); lo=sosfilt(butter(2,1600,'low',fs=SR,output='sos'),w); mid=sosfilt(butter(2,[1600,5200],'band',fs=SR,output='sos'),w)
    x=lo*np.exp(-t/.78)+mid*np.exp(-t/.36)*.55; x*=np.clip((t-.018)/.03,0,1); 
    for d,g in [(.021,.7),(.037,.5),(.052,.45),(.071,.35)]: x[int((d+c*.004)*SR)]+=g*6
    ir[:,c]=sosfilt(butter(2,140,'high',fs=SR,output='sos'),x)
ir/=np.sqrt((ir**2).sum(0))
wet=np.stack([fftconvolve(s[:,2+c],ir[:,c])[:N] for c in range(2)],1); mus=s[:,:2]+wet*.62
mus+=sosfilt(butter(1,2400,'high',fs=SR,output='sos'),mus,axis=0)*1.1 # air
sfx=np.zeros((N,2),np.float32)
if os.path.exists(D+'/sfx.f32'):
    m=json.load(open(D+'/marks.json')); raw=np.fromfile(D+'/sfx.f32',np.float32).reshape(-1,2); f=int(.004*SR); pos=0
    for i,(name,a,frames,late,sr) in enumerate(m):
        assert sr==SR; L=int(round(frames/30*SR)); seg=raw[a:a+L+f].copy()
        if len(seg)<L+f: seg=np.pad(seg,((0,L+f-len(seg)),(0,0)))
        k=np.linspace(0,1,f)[:,None]; seg[-f:]*=1-k
        if i: seg[:f]*=k
        e=min(N,pos+L+f); sfx[pos:e]+=seg[:e-pos]; pos+=L
    print('sfx peak %.2f rms %.3f'%(np.abs(sfx).max(),sfx.std()))
print('score peak %.2f rms %.3f'%(np.abs(mus).max(),mus.std()))
mus*=.20/max(mus.std(),1e-6); g=float(os.environ.get('SFX','.62')); 
if sfx.any(): sfx*=.20*g/max(sfx.std(),1e-6)
# music steps back a little when something blows up
e=np.abs(sfx).max(1); h=480; ee=e[:N//h*h].reshape(-1,h).max(1); env=np.zeros_like(ee); v=0
for i,x in enumerate(ee): v=max(x,v*.965); env[i]=v
duck=1-.38*np.clip((env-.35)/.8,0,1); duck=np.interp(np.arange(N),np.arange(len(duck))*h,duck).astype(np.float32)
x=mus*duck[:,None]+sfx; x=sosfilt(butter(2,28,'high',fs=SR,output='sos'),x,axis=0)
# gentle bus compression, then a soft ceiling
p=np.abs(x).max(1)[:N//h*h].reshape(-1,h).max(1); g=np.ones_like(p); q=1.
for i,a in enumerate(p):
    w=min(1.,(.72/a)**.45) if a>.72 else 1.; q=min(w,q+(w-q)*.08); g[i]=q
x*=np.interp(np.arange(N),np.arange(len(g))*h,g)[:,None]; x=np.tanh(x*1.05)*.93
fo=int(1.1*SR); x[-fo:]*=np.linspace(1,0,fo)[:,None]**1.3
w=wave.open(D+'/mix.wav','wb'); w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((np.clip(x,-1,1)*32767).astype('<i2').tobytes()); w.close()
r=[20*np.log10(max(1e-5,x[int(k*SR):int((k+1)*SR)].std())) for k in range(int(total))]; print('dB by second',' '.join('%.0f'%a for a in r))
