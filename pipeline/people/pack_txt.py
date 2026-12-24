# .bin -> deflated base64 text next to the game's other assets
import os,sys; ROOT=os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)),'../..'))+'/'; WORK=os.environ.get('AERIE_WORK',ROOT+'work')+'/'
import sys,zlib,base64,os
B=WORK+'bin/'; G=ROOT+'assets/'
for f in sys.argv[1:] or [x[:-4] for x in os.listdir(B) if x.endswith('.bin')]:
    b=open(B+f+'.bin','rb').read(); t=base64.b64encode(zlib.compress(b,9)); os.makedirs(os.path.dirname(G+f),exist_ok=True); open(G+f+'.txt','wb').write(t); print(f,len(b),'->',len(t))
