// One shader draws every building. Geometry carries style, seed, bay width, floor height and wall size; the fragment
// shader works out recessed windows (with real parallax and sun shadow inside the opening), frames, blinds, air
// conditioners, brick, ledges, curtain-wall panes that mirror the sky, and lit rooms. Nothing is a downloaded texture.
import { SHOP, SHOP_GLSL } from './shops.js';
import * as THREE from 'three';
import { patch } from '../render/atmos.js';
export const S = { PLAIN: 0, BRICK: 1, STONE: 2, GLASS: 3, STRIP: 4, FIN: 5, SHOP: 6, ROOF: 7, METAL: 8, EMIT: 9, NEON: 10, LOUVER: 11, LOFT: 12, GRID: 13, PREWAR: 14, ROW: 15, SHED: 16, DECK: 17 };

const FPARS = /* glsl */`
uniform sampler2D uShopT,uSignT;uniform float uShopOn;
flat varying vec4 vS;flat varying vec2 vW;varying vec2 vF;
float gRough,gMetal,gGl,gSh,gF0,gFk;vec3 gEmis,gBump;vec2 gTilt;
float bx(float x,float a,float b,float w){return smoothstep(a-w,a+w,x)-smoothstep(b-w,b+w,x);}
float bx2(vec2 p,vec2 a,vec2 b,vec2 w){return bx(p.x,a.x,b.x,w.x)*bx(p.y,a.y,b.y,w.y);}
vec3 room(vec2 f,vec2 cell,vec3 vt,vec2 bay,float lit,vec3 warm){ // a furnished box behind the pane
  vec3 o=vec3(f*bay,0.);vec3 b=vec3(bay,max(bay.x,4.5));vec3 d=vt;d.z=max(d.z,.02);
  vec2 t2=((step(0.,d.xy)*b.xy)-o.xy)/(d.xy+sign(d.xy)*1e-4);float tz=b.z/d.z;float t=min(min(t2.x,t2.y),tz);vec3 p=o+d*t;
  float k=h21(cell+3.7);vec3 wall=mix(vec3(.62,.58,.52),mix(vec3(.45,.5,.55),vec3(.6,.42,.32),step(.5,k)),k);
  vec3 c=wall;if(t==tz){c*=.9;float sh=step(.4,k)*bx(fract(p.x*.55+k),.12,.86,.02)*step(p.y,b.y*(.3+.35*k));c=mix(c,c*vec3(.3,.26,.24),sh);float art=step(.6,fract(k*7.))*bx(p.x,b.x*.3,b.x*.62,.02)*bx(p.y,b.y*.45,b.y*.72,.02);c=mix(c,vec3(.75,.45,.3)*(.4+k),art);}
  else if(t==t2.y){c=d.y>0.?vec3(.82):vec3(.25,.2,.17);if(d.y>0.){vec2 q=abs(vec2(p.x/b.x,p.z/b.z)-.5);c+=vec3(3.2)*lit*step(q.x,.3)*step(q.y,.07);}}
  else c*=.72;
  float dp=exp(-p.z*.14);return c*(warm*lit*(.3+.7*dp)*1.6+dp*.055*(1.-uNight*.9));}
// what a pane mirrors: the sky above the roofline across the way, and the fronts of those buildings below it
vec3 cityRefl(vec3 p,vec3 R){
  vec2 h=R.xz;float l=max(length(h),1e-3);h/=l;float tn=R.y/l;float hz=-9.,hd=60.;float d0=26.;
  for(int i=0;i<4;i++){float H=lmAt(p.xz+h*d0).b-p.y;float t=H/d0;if(t>hz){hz=t;hd=d0;}d0*=2.35;}
  float sf=mix(.02,.10,clamp(length(vViewPosition)/900.,0.,1.));float vis=smoothstep(hz-sf,hz+sf*.5,tn);vec3 dn=normalize(vec3(R.x,max(R.y,.012),R.z));vec3 sky=uRef>.5?skyAll(dn):skyClear(dn);if(vis>.99)return sky;
  vec2 q=p.xz+h*hd;vec2 blk=floor(q/vec2(31.,27.));float k=h21(blk),k2=h21(blk+17.);float y=p.y+tn*hd,u=dot(q,vec2(h.y,-h.x));vec3 al=k<.35?vec3(.30,.17,.12):k<.7?vec3(.46,.42,.35):vec3(.13,.17,.20);
  float wn=step(.35,fract(u/3.1))*step(.4,fract(y/3.8));al*=1.-.55*wn;vec3 am=hazeCol(vec3(h.x,.08,h.y))*(.42+.3*k2);float sl=max(dot(-h,uSunDir.xz)*(k2<.5?1.:.7)+.12,0.)*step(.25,k2+.3);vec3 bc=al*(am+uSunCol*.3183*sl*.55*(1.-uNight));
  bc+=vec3(1.,.66,.36)*uNight*.42*wn*step(.62,h21(floor(vec2(u/3.1,y/3.8))+blk));bc=mix(bc,hazeCol(vec3(h.x,.0,h.y)),1.-exp(-hd*uFogP.x*3.));return mix(bc,sky,vis);}
`;
const FCOLOR = /* glsl */`
float st=floor(vS.x+.5),sd=vS.y;vec2 px=max(fwidth(vF),vec2(1e-4));float dist=length(vViewPosition);
vec3 base=diffuseColor.rgb;gRough=.88;gMetal=0.;gEmis=vec3(0);gBump=vec3(0);gGl=0.;gSh=1.;gF0=.08;gFk=1.;gTilt=vec2(0.);
float lx=vW.x>.01?vW.x:1e4;float nb=vW.x>.01?max(1.,floor(vW.x/max(vS.z,.3)+.5)):1.;float bw=vW.x>.01?vW.x/nb:max(vS.z,.3),fh=max(vS.w,.3);
vec2 id=vec2(floor(vF.x/bw),floor(vF.y/fh));vec2 p=vF-id*vec2(bw,fh);float top=vW.y-vF.y;float s1=h11(sd*917.3+1.),s2=h11(sd*433.7+5.),s3=h11(sd*271.9+9.),s4=h11(sd*153.1+13.);
float fa=max(px.x/bw,px.y/fh);float det=smoothstep(.55,.2,fa),nr=smoothstep(170.,60.,dist);
vec3 wn0=normalize(inverseTransformDirection(normalize(vNormal),viewMatrix));vec3 V=normalize(vWP-cameraPosition);vec3 T=normalize(vec3(wn0.z,0.,-wn0.x)+1e-6);
vec3 vt=vec3(dot(V,T),V.y,max(-dot(V,wn0),.06));vec3 lt=vec3(dot(uSunDir,T),uSunDir.y,dot(uSunDir,wn0));float ls=max(lt.z,.07);
bool win=false;vec2 a=vec2(.6,.9),b=vec2(bw-.6,fh-.7);float D=.22,fr=.06;vec3 frc=vec3(.32,.31,.29);vec2 mu=vec2(1.,2.);float litP=.34,cool=0.,office=0.,ac=0.,blp=.62;vec3 tint=vec3(.02,.026,.03);float lot=0.;
float streak=fbm(vec2(vF.x*.55+sd*70.,vF.y*.035));float grime=mix(1.,.72+.5*streak,.75)*(.93+.14*vn(vF*vec2(.09,.11)+sd*31.));
float ledge=0.,ledS=0.; // protruding courses and the shadow they throw
#define LEDGE(Y,H,P) {float y_=vF.y-(Y);float w_=px.y*.6;ledge=max(ledge,bx(y_,0.,H,w_));if(lt.z>0.)ledS=max(ledS,bx(y_,-min((P)*max(lt.y,.0)/ls,3.),0.,w_+.03));}
float h1=h21(id+floor(sd*977.)),h2=h21(id*1.7+floor(sd*311.)+5.),h3=h21(id*2.3+floor(sd*177.)+11.);
if(st==1.||st==15.){ // brick walk-ups and row houses: each lot has its own colour, windows and cornice line
  if(st==15.){float lw=vW.x/max(1.,floor(vW.x/6.4+.5));lot=floor(vF.x/lw);float l1=h11(lot*3.1+sd*577.),l2=h11(lot*7.7+sd*191.),l3=h11(lot*5.3+sd*97.);float k=mix(l1,s1,step(.45,s2));
    vec3 c=k<.3?vec3(.30,.155,.11):k<.5?vec3(.24,.17,.135):k<.66?vec3(.40,.27,.2):k<.78?vec3(.50,.44,.36):k<.88?vec3(.33,.34,.35):vec3(.55,.53,.49);base=mix(base,c,.8)*(.82+.36*l2);s3=l3;s4=l2;bw=lw/(lw>7.?3.:2.);p.x=mod(vF.x-lot*lw,bw);id.x=floor(vF.x/bw);h1=h21(id+floor(sd*977.));h2=h21(id*1.7+floor(sd*311.)+5.);h3=h21(id*2.3+floor(sd*177.)+11.);
    float e=min(mod(vF.x,lw),lw-mod(vF.x,lw));base*=mix(.62,1.,smoothstep(0.,.10+px.x,e));}
  base*=grime;win=true;float ww=mix(.98,1.28,s3),wh=mix(1.55,1.95,s4);a=vec2(bw*.5-ww*.5,.86);b=vec2(bw*.5+ww*.5,min(.86+wh,fh-.32));litP=.36;ac=.24;D=.2;frc=s2<.6?vec3(.52,.51,.48):vec3(.12,.12,.12);
  if(dist<70.){vec2 q=vF*vec2(4.6,14.);q.x+=.5*mod(floor(q.y),2.);vec2 bf=fract(q);float w=max(px.x*4.6,px.y*14.);float mo=bx(bf.x,.035,.965,.02+w)*bx(bf.y,.09,.91,.05+w);float br=h21(floor(q));float n=smoothstep(70.,16.,dist)*smoothstep(.7,.2,w);base*=mix(1.,mix(1.28,.80+.38*br,mo),n);gBump.z+=(mo-.5)*n*.0;}
  float lin=bx(p.x,a.x-.13,b.x+.13,px.x*.6)*(bx(p.y,b.y,b.y+.24,px.y*.6)+bx(p.y,a.y-.13,a.y,px.y*.6));base=mix(base,(s1<.5?vec3(.46,.42,.36):base*1.35)*grime,lin*det*.9);if(lt.z>0.)gSh*=1.-.75*det*bx(p.x,a.x-.1,b.x+.1,px.x)*bx(p.y,a.y-.13-min(.12*lt.y/ls,.5),a.y-.13,px.y*.6);
  LEDGE(vW.y-1.25,.55,.5) LEDGE(vW.y-1.7,.2,.2) if(ledge>0.)base=mix(base,(s4<.5?vec3(.2,.2,.18):s4<.8?vec3(.48,.45,.4):vec3(.13,.17,.15))*grime,ledge*.9);
}else if(st==14.){ // pre-war apartment house: limestone base, brick shaft, belt courses, heavy cornice
  float fl=id.y,nf=floor(vW.y/fh);float bs=1.-step(3.,fl+floor(s2*1.5));float cr=step(nf-2.,fl);vec3 lime=vec3(.56,.52,.45);base=mix(base,lime,max(bs,cr*step(.4,s3)*.75))*grime;win=true;
  float k=mod(id.x,2.+floor(s1*2.99));float ww=k<.5?min(bw-.5,1.9):1.12;a=vec2(bw*.5-ww*.5,.82);b=vec2(bw*.5+ww*.5,min(2.62,fh-.42));mu=vec2(k<.5?2.:1.,2.);litP=.38;ac=.13;D=.24;frc=s4<.55?vec3(.40,.39,.36):vec3(.1,.11,.1);
  if(dist<70.&&bs<.5){vec2 q=vF*vec2(4.6,14.);q.x+=.5*mod(floor(q.y),2.);vec2 bf=fract(q);float w=max(px.x*4.6,px.y*14.);float mo=bx(bf.x,.035,.965,.02+w)*bx(bf.y,.09,.91,.05+w);float n=smoothstep(70.,16.,dist)*smoothstep(.7,.2,w);base*=mix(1.,mix(1.25,.82+.36*h21(floor(q)),mo),n);}
  if(bs>.5){float jy=fract(vF.y/.62);float jw=px.y/.62;base*=1.-.34*smoothstep(.05+jw,.0,min(jy,1.-jy))*smoothstep(.5,.15,jw);}
  float lin=bx(p.x,a.x-.1,b.x+.1,px.x*.6)*(bx(p.y,b.y,b.y+.26,px.y*.6)+bx(p.y,a.y-.12,a.y,px.y*.6));base=mix(base,lime*grime,lin*det*.75);
  LEDGE((3.-floor(s2*1.5))*fh-.25,.4,.35) LEDGE((nf-2.)*fh-.2,.34,.3) LEDGE(vW.y-1.5,.7,.8) LEDGE(vW.y-2.1,.25,.35) base=mix(base,lime*1.02*grime,ledge*.85);
}else if(st==2.){ // stone office tower: tall piers, recessed dark spandrels
  base*=grime;win=true;float pw=mix(.42,.8,s1);a=vec2(pw*.5+.1,.62);b=vec2(bw-pw*.5-.1,fh-.62);mu=vec2(bw>2.6?2.:1.,2.);litP=.3;cool=.35;office=.7;ac=.05;D=.34;frc=vec3(.2,.2,.19);
  float ch=bx(p.x,pw*.5,bw-pw*.5,px.x*.6);float sp=ch*(1.-bx(p.y,a.y,b.y,px.y*.6));vec3 sc=s2<.5?base*vec3(.5,.5,.52):s2<.8?vec3(.17,.16,.15):base*.78;base=mix(base,sc,sp*det+(1.-det)*.32*(bw-pw)/bw);
  if(lt.z>0.){float shx=min(.3*abs(lt.x)/ls,bw);float e=lt.x>0.?bw-pw*.5-p.x:p.x-pw*.5;gSh*=1.-ch*det*(1.-smoothstep(shx-.04-px.x,shx+.04+px.x,e))*step(0.,e);}
  gBump.x+=(bx(p.x,pw*.5-.1,pw*.5,px.x)-bx(p.x,bw-pw*.5,bw-pw*.5+.1,px.x))*.5*det;LEDGE(vW.y-1.1,.6,.4) float mb=floor(9.+s3*9.);LEDGE(floor(vF.y/fh/mb)*fh*mb+.0,.35,.3) base=mix(base,diffuseColor.rgb*1.06*grime,ledge*.6);
}else if(st==12.){ // cast-iron loft: huge panes, slim columns, a cornice on every floor
  base=mix(base,mix(vec3(.6,.57,.5),vec3(.42,.42,.4),s1),.45)*grime;win=true;a=vec2(.34,.55);b=vec2(bw-.34,fh-.62);mu=vec2(bw>3.?3.:2.,2.);litP=.34;office=.3;D=.4;frc=s2<.5?vec3(.1,.13,.11):vec3(.4,.39,.35);
  LEDGE(id.y*fh-.02,.26,.28) LEDGE((id.y+1.)*fh-.02,.26,.28) LEDGE(vW.y-1.3,.75,.8) base=mix(base,base*1.16,ledge);float cl=bx(p.x,-.2,.3,px.x)+bx(p.x,bw-.3,bw+.2,px.x);gBump.x+=((p.x<bw*.5?p.x:p.x-bw)/.3)*.5*cl*det;
}else if(st==13.){ // concrete egg-crate grid
  base*=mix(1.,grime,.7);win=true;float g=mix(.32,.55,s1);a=vec2(g*.5,g*.6);b=vec2(bw-g*.5,fh-g*.4);mu=vec2(s2<.5?1.:2.,1.);litP=.3;cool=.3;office=.5;D=mix(.45,.9,s3);frc=vec3(.12);blp=.5;tint=vec3(.02,.03,.035);gF0=.12;
}else if(st==3.){ // glass curtain wall
  win=true;float sp=mix(.0,1.15,step(.3,s1));a=vec2(.03,sp);b=vec2(bw-.03,fh-.03);mu=vec2(1.);D=.05;fr=.02;frc=mix(vec3(.1,.11,.12),vec3(.45,.46,.47),step(.55,s2));litP=.26;cool=.5;office=1.;blp=.3;gF0=mix(.14,.34,s3);tint=base*.10+vec3(.004,.007,.009);
  vec3 wc=mix(vec3(.12,.13,.14),vec3(.40,.41,.42),step(.55,s2));base=mix(base*.42,wc,.45);gMetal=.35;gRough=.3;if(s4>.62)LEDGE(floor(vF.y/fh/12.)*fh*12.,.9,.1)
}else if(st==4.){ // ribbon windows
  base*=grime;win=true;a=vec2(-.1,mix(.95,1.3,s1));b=vec2(bw+.1,fh-mix(.45,.8,s2));mu=vec2(floor(bw/1.5+.5),1.);litP=.28;cool=.4;office=1.;D=.28;frc=vec3(.16);blp=.5;gF0=.12;base*=1.-.25*det*(1.-bx(p.x,.02,bw-.02,px.x*.6));
}else if(st==5.){ // bronze tower with standing fins
  win=true;a=vec2(.16,.5);b=vec2(bw-.16,fh-.05);mu=vec2(1.);D=.12;litP=.24;cool=.3;office=1.;blp=.4;gF0=.16;tint=base*.05;base=mix(base*.34,vec3(.055,.05,.047),.6);gMetal=.6;gRough=.42;frc=base;
  float fx=min(p.x,bw-p.x);gBump.x+=(p.x<bw*.5?1.:-1.)*smoothstep(.16+px.x,.04,fx)*.8*det;if(lt.z>0.)gSh*=1.-.7*det*smoothstep(min(.32*abs(lt.x)/ls,bw*.8)+px.x,0.,lt.x>0.?bw-p.x:p.x);
}else if(st==6.)${SHOP_GLSL}else if(st==7.){ // roofs: tar, silver coat, gravel, pavers; far roofs get painted-on plant with its own shadow
  float k=s1;vec2 q=vF;float n=fbm(q*.22+sd*90.),m=vn(q*1.9)*.5+vn(q*6.3)*.5;float pn=smoothstep(.52,.62,fbm(q*.13+sd*33.));
  vec3 c=k<.34?vec3(.115,.112,.11):k<.6?vec3(.42,.42,.41):k<.8?vec3(.26,.245,.225):k<.92?vec3(.33,.2,.15):vec3(.55,.54,.52);c=mix(c,base,.25);c*=.72+.42*n+.16*(m-.5);c*=1.-.32*pn*(k<.34?-.5:1.);
  vec2 s=abs(fract(q/vec2(1.05,11.))-.5);c*=1.-.18*smoothstep(.47,.5,max(s.x,s.y))*smoothstep(.5,.1,px.x);float pt=step(.90,h21(floor(q/vec2(3.7,2.9))+floor(sd*200.)));c=mix(c,c*(.55+.9*h21(floor(q/vec2(3.7,2.9)))),pt*.6);
  if(vW.x>.5){vec2 e=min(q,vW-q);float ed=min(e.x,e.y);vec2 sl=uSunDir.xz/max(uSunDir.y,.12);float ss=0.;ss=max(ss,step(sl.x>0.?vW.x-q.x:q.x,1.05*abs(sl.x)));ss=max(ss,step(sl.y>0.?vW.y-q.y:q.y,1.05*abs(sl.y)));
    vec2 sz=vW;for(int i=0;i<4;i++){float fi=float(i);vec2 hh=h22(vec2(sd*311.+fi*7.,fi+3.));vec2 r=i==0?vec2(min(3.6,sz.x*.2),min(2.6,sz.y*.2)):mix(vec2(.9),vec2(2.6,1.9),h22(vec2(fi,sd*77.)));if(sz.x<8.||sz.y<8.)break;vec2 cc=vec2(2.6)+r+hh*(sz-5.2-2.*r);float hg=i==0?3.:1.5;vec2 o=q-cc;
      vec2 sh=-sl*hg;vec2 tq=clamp(dot(o,sh)/max(dot(sh,sh),.01),0.,1.)*sh;ss=max(ss,step(abs(o.x-tq.x),r.x)*step(abs(o.y-tq.y),r.y));float in_=bx(o.x,-r.x,r.x,px.x)*bx(o.y,-r.y,r.y,px.y);c=mix(c,i==0?mix(vec3(.3,.22,.18),vec3(.4),s2):vec3(.46,.47,.47),in_);ss*=1.-in_;}
    gSh*=1.-ss*.92;c=mix(c,vec3(.40,.37,.33),smoothstep(.42+px.x,.36,ed)*.8);}
  base=c;gRough=mix(.93,.16,uWet*smoothstep(.42,.6,n));base*=1.-.35*uWet;
}else if(st==8.){gMetal=.85;gRough=.38;base*=mix(1.,grime,.6);
}else if(st==17.){ // the landing deck: tread plate, seams, scorch, standing water, guide lights
  vec2 d=vWP.xz-vec2(-352.,-550.);float r=length(d),an=atan(d.y,d.x);vec2 q=d/vec2(2.4,1.2);q.x+=.5*mod(floor(q.y),2.);vec2 c=floor(q),f=fract(q),pw=max(fwidth(q),vec2(1e-4));float seam=max(1.-smoothstep(.007,.007+pw.x*1.2,min(f.x,1.-f.x)),1.-smoothstep(.014,.014+pw.y*1.2,min(f.y,1.-f.y)));
  float n=fbm(d*.35),m=vn(d*6.),near=smoothstep(16.,5.,dist);base=vec3(.120,.124,.128)*(.66+.55*h21(c))*(.7+.6*n);vec2 t=d*8.5,tc=floor(t),tf=fract(t)-.5;vec2 k=mod(tc.x+tc.y,2.)>.5?tf:tf.yx;float bar=smoothstep(.17,.09,abs(k.x))*smoothstep(.45,.35,abs(k.y))*near;base*=1.+.45*bar-.10*near;
  vec2 bo=abs(f-.5)*vec2(2.4,1.2);float bolt=smoothstep(.040,.028,length(bo-vec2(1.10,.50)))*near;base*=1.+.5*bolt;base*=1.-.72*seam;
  float ray=fbm(vec2(an*5.,r*.10));float burn=exp(-r*r*.012)*1.1+smoothstep(.45,.8,ray)*exp(-r*.10);base=mix(base,vec3(.018,.017,.018),clamp(burn,0.,.82));
  float ed=bx(r,21.9,23.0,max(fwidth(r),.002));float hz=smoothstep(.45,.55,abs(fract(an*22.+r*.55)-.5)*2.);base=mix(base,mix(vec3(.022),vec3(.62,.33,.05),hz)*(.55+.6*n)*(1.-.4*seam),ed);
  float pud=smoothstep(.50,.60,fbm(d*.15+7.)+.08*n)*(1.-.6*ed);pud=max(pud,uWet*.85);gMetal=.35;gRough=mix(.50+.22*(m-.5)-.18*bar-.12*bolt,.045,pud);gF0=mix(.08,.05,pud);base*=1.-.62*pud;
  vec2 g=vec2(mod(d.x,1.6)-.8,abs(d.y)-4.4);float lmp=smoothstep(.085,.05,length(g))*step(r,20.6);gEmis+=vec3(1.,.50,.16)*lmp*(1.2+3.5*uNight)*(.3+.7*smoothstep(.2,1.,sin(d.x*.45+uTime*4.5)));
}else if(st==9.){gEmis=base*2.2;base*=.2;
}else if(st==10.){gEmis=base*(.2+3.2*uNight);base*=.35;
}else if(st==11.){float l=fract(vF.y*3.);base*=mix(.7,.35+.65*l,smoothstep(.6,.2,px.y*3.));gMetal=.35;gRough=.6;
}else if(st==16.){ // corrugated sheds, big doors, high strip lights
  float l=fract(vF.x*2.4);base*=mix(.9,.72+.4*l,smoothstep(.6,.2,px.x*2.4))*grime;float dr=step(.6,h21(vec2(floor(vF.x/7.),sd*9.)))*bx(mod(vF.x,7.),1.2,5.8,px.x)*bx(vF.y,.1,4.6,px.y);base=mix(base,mix(vec3(.2,.27,.33),vec3(.42,.16,.1),s1)*(.8+.3*step(.5,fract(vF.y*1.6))),dr);float wl=bx(vF.y,vW.y-2.2,vW.y-1.,px.y)*bx(fract(vF.x/3.5),.08,.92,px.x/3.5);gGl=wl*.8;gEmis+=vec3(1.,.8,.5)*wl*uNight*.12;gRough=.55;gMetal=.2;
}else base*=grime;
if(ledS>0.)gSh*=1.-ledS*.88*(1.-ledge);
if(win){
  if(vF.y<0.||top<.7){b.y=a.y-1.;}
  vec2 w=px*.7;float cov=clamp((min(b.x,bw)-max(a.x,0.))/bw,0.,1.)*clamp((b.y-a.y)/fh,0.,1.);
  vec2 sft=clamp(vt.xy/vt.z,-3.,3.)*D;vec2 q=p+sft*det;float m0=bx2(p,a,b,w),mq=bx2(q,a,b,w);float open=m0*mq,rev=m0*(1.-mq);
  vec2 cs=(b-a)/mu;vec2 g=(q-a)/cs;vec2 gf=fract(g);vec2 gd=min(gf,1.-gf)*cs;float fm=1.-smoothstep(fr-w.x*.5,fr+w.x,gd.x)*smoothstep(fr-w.y*.5,fr+w.y,gd.y);if(mu.y>1.5&&(st==1.||st==15.||st==14.||st==2.))fm=max(fm*.999,0.);
  float gl=open*(1.-fm),fm1=open*fm;float son=0.;if(lt.z>0.){vec2 s=q+clamp(lt.xy/ls,-6.,6.)*D;son=bx2(s,a,b,w+.03);}
  // blinds, curtains, air conditioners
  float bh=h2<blp?mix(.12,.62,fract(h2*37.)):h2>.93?1.:0.;float bl=smoothstep(-w.y,w.y,q.y-(b.y-(b.y-a.y)*bh))*step(.01,bh);vec3 blc=mix(vec3(.50,.48,.43),vec3(.30,.29,.28),fract(h2*91.))*(st==3.||st==5.?.35:1.);if(st==4.||st==2.)blc*=.9+.1*step(.5,fract(q.y*14.));
  float acm=0.;if(ac>0.){vec2 ca=vec2((a.x+b.x)*.5,a.y+.21);acm=step(1.-ac,h3)*bx2(p,ca-vec2(.33,.21),ca+vec2(.33,.21),w);}
  // occupancy: homes light single rooms, offices light parts of floors; coarser cells when windows are smaller than a pixel
  float lod=max(0.,log2(max(fa*1.6,1.)));float l0=floor(lod),lf=fract(lod);vec3 wcol=vec3(0);float lit=0.;
  if(uNight>.01){for(int i=0;i<2;i++){float sc=exp2(l0+float(i));vec2 ci=floor(id/sc);float u=h21(ci*1.31+floor(sd*877.)+sc*3.),u2=h21(ci*2.1+floor(sd*571.)+sc);float P=litP;if(office>0.){float fl=h21(vec2(floor(id.y/sc),floor(sd*571.)));float zn=h21(vec2(floor(id.x/(sc*5.)),floor(id.y/sc))+sd*91.);P=mix(P,(fl<.30?.04:fl<.75?.42:.8)*step(.25,zn)*.8,office);}
      float amp=mix(1.,.62,min(lod*.3,1.));float on=step(1.-P,u);float br=on*(.22+1.05*u2*u2)*amp+(i==0?0.:0.);float cw=step(1.-cool,h21(ci*.7+sd*13.+2.));vec3 k=mix(mix(vec3(1.,.60,.28),vec3(1.,.74,.46),u2),vec3(.80,.90,1.),cw);k=mix(k,vec3(.42,.58,1.),step(.965,fract(u*57.))*(1.-office));float wt=i==0?1.-lf:lf;wcol+=k*br*wt;lit+=br*wt;}
    float nk=uNight*.78;wcol*=nk;lit*=nk;}
  vec3 inn=tint*(1.4-.4*uNight)*(.6+.8*h1);vec3 ge=wcol*(.62+.38*smoothstep(a.y,b.y,q.y));
  if(uInt>.5&&dist<150.&&gl>.01&&det>.5){vec3 wm=lit>.001?wcol/lit:vec3(1.);vec3 rc=room(clamp((q-a)/(b-a),0.,1.),id+floor(sd*400.),vt,vec2(bw,fh)*.96,lit,wm);float rk=smoothstep(150.,95.,dist);ge=mix(ge,rc*1.25,rk);inn=mix(inn,vec3(.004),rk);}
  ge=mix(ge,wcol*blc*1.5,bl);inn=mix(inn,blc*.62,bl);
  // compose: near detail blends to the average as windows shrink below a pixel
  vec3 wall=base;vec3 rc=wall*mix(.42,.9,q.y<a.y?1.:.35);vec3 near=mix(wall,rc,rev);near=mix(near,frc*(.85+.3*s1),fm1);near=mix(near,inn,gl);near=mix(near,vec3(.36,.36,.35)*(.75+.5*step(.5,fract(p.y*22.))*smoothstep(.02,.008,px.y)),acm);
  float fmA=clamp(fr*2.*mu.x/max(b.x-a.x,.1)+fr*2.*mu.y/max(b.y-a.y,.1),0.,.6);vec3 far=mix(wall,mix(mix(tint,blc*.62,blp*.45),frc,fmA),cov*(b.y>a.y?1.:0.));base=mix(far,near,det);
  float gn=gl*(1.-acm);gGl=mix(cov*(1.-fmA)*(b.y>a.y?1.:0.),gn,det);gEmis+=ge*gGl;float gA=mix(gGl,max(open,rev)*(1.-acm),det);gSh*=mix(1.,mix(son,.55,bl*.0),mix(cov*.35,gA,det)*(D>.08?1.:0.));
  if(st==3.||st==5.){float mln=det*(1.-smoothstep(.03,.05+px.x,min(p.x,bw-p.x)))+det*(1.-smoothstep(.03,.05+px.y,min(p.y,fh-p.y)));mln=min(mln,1.)*.8+(1.-det)*(.10/bw);float gw=gGl;gGl=max(gGl,.96*(1.-mln));gFk=mix(st==5.?.5:.66,1.,gw/max(gGl,.01))*(1.+(h1-.5)*.22*det);if(gw<gGl)base=mix(base,tint*1.4,.6*(gGl-gw));}
  gRough=mix(gRough,.05,gGl);gMetal*=1.-gGl;gSh*=1.-.0*gGl;vec2 pc=id*mu+floor(clamp(g,vec2(0.),mu-.01));gTilt=(h22(pc+floor(sd*50.))-.5)*(st==3.||st==5.?.016:.03)*smoothstep(.9,.3,fa);
  if(st!=3.&&st!=5.){float dr=smoothstep(.10,.0,abs(p.x-a.x-.05))+smoothstep(.10,.0,abs(p.x-b.x+.05));base*=1.-.18*dr*step(p.y,a.y)*det*streak;}
}
// street soot, wet darkening, lit crowns on some tall towers
base*=mix(.74,1.,smoothstep(-1.,11.,vF.y));base*=1.-.22*uWet*(1.-gGl);
if(vW.y>95.&&s4>.74&&st>.5&&st!=7.&&st<14.5){float g=exp(-max(top,0.)/mix(7.,26.,s2))*smoothstep(vW.y*.70,vW.y,vF.y);vec3 cc=s3<.5?vec3(1.,.72,.42):s3<.72?vec3(1.,.93,.84):s3<.86?vec3(.45,.62,1.):vec3(.55,1.,.78);gEmis+=cc*(base*.7+.10)*g*uNight*1.35;}
if(st<.5&&uNight>.01&&abs(vWP.z-1500.)<24.&&min(abs(vWP.x-860.),abs(vWP.x-1300.))<11.)gEmis+=vec3(1.,.60,.30)*base*uNight*(1.1*exp(-max(vWP.y-40.,0.)/26.)*step(37.,vWP.y)+.55*exp(-max(38.-vWP.y,0.)/14.)*step(vWP.y,38.))*(.55+.45*abs(wn0.x));
diffuseColor.rgb=base;`;
const FNORMAL = `metalnessFactor=gMetal;if(dot(gBump,gBump)>0.){vec3 w1=normalize(wn0+T*gBump.x+vec3(0,1,0)*gBump.y);normal=normalize((viewMatrix*vec4(w1,0.)).xyz);}`;
const FEMIS = /* glsl */`
cs_.x*=gSh;
if(gGl>.004){ // coated glass: Fresnel mirror of sky and streets, and the sun flaring off whole panes
  vec3 gn=normalize(wn0+T*gTilt.x+vec3(0.,1.,0.)*gTilt.y);if(uWet>.3){float w=vn(vF*vec2(5.,1.2)+vec2(0.,uTime*1.4));gn=normalize(gn+T*(w-.5)*.05*uWet);}
  float cv=max(dot(-V,gn),0.);float F=(gF0+(1.-gF0)*pow(1.-cv,5.))*gFk;vec3 R=reflect(V,gn);vec3 rf=cityRefl(vWP,R);rf*=mix(vec3(1.),diffuseColor.rgb*0.+vec3(.92,.98,1.04),step(.12,gF0));
  float sc=max(dot(R,uSunDir),0.);float fk=smoothstep(1.4,.3,fa);vec3 sg=uSunCol*vec3(1.,.93,.82)*(pow(sc,260.)*1.6+pow(sc,1500.)*7.+pow(sc,9000.)*22.*fk)*cs_.x/max(gSh,.2)*(1.-uNight);
  totalEmissiveRadiance+=(rf*F+sg*min(F*2.2,1.))*gGl;diffuseColor.rgb*=1.-gGl*F;}
totalEmissiveRadiance+=gEmis;`;
export function facadeMaterial(q, boxes) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: !boxes, roughness: .8, metalness: 0 });
  return patch(m, boxes ? { key: 'boxes', defines: '#define BOXI', vPars: 'attribute vec4 iA,iB,iC,iD;flat varying vec4 vS;flat varying vec2 vW;varying vec2 vF;varying vec3 vCol;uniform vec4 uNearR;',
    uniforms: { uNearR: NEAR, ...SHOP }, vNormal: 'vec3 bn_=objectNormal;',
    vBegin: `{vec3 sz=iB.xyz;vec2 c0=iA.xz+sz.xz*.5;float hide=step(uNearR.x,c0.x)*step(c0.x,uNearR.z)*step(uNearR.y,c0.y)*step(c0.y,uNearR.w);vec3 q=position;bool roof=bn_.y>.5;vec2 tp=mix(vec2(1.),vec2(1.-iD.z),position.y);
      transformed=vec3(c0.x+(q.x)*sz.x*tp.x,iA.y+q.y*sz.y,c0.y+(q.z)*sz.z*tp.y);if(hide>.5)transformed=vec3(0.,-900.,0.);float sty=floor(iA.w),sdd=fract(iA.w);
      if(roof){vS=vec4(7.,sdd,4.,4.);vW=sz.xz;vF=(q.xz+.5)*sz.xz;vCol=vec3(iC.a);}else{float L=abs(bn_.x)>.5?sz.z:sz.x;vec2 tt=vec2(bn_.z,-bn_.x);bool bl=iD.w>2.5||(iD.w>.5&&iD.w<1.5&&abs(bn_.x)>.5)||(iD.w>1.5&&abs(bn_.z)>.5);vS=bl?vec4(1.,sdd,60.,iD.y):vec4(sty,sdd,iD.x,iD.y);vW=vec2(L,iB.w+sz.y);vF=vec2(dot(q.xz*sz.xz,tt)+L*.5,iB.w+q.y*sz.y);vCol=iC.rgb;}}`,
    fPars: 'varying vec3 vCol;' + FPARS, fColor: 'diffuseColor.rgb=vCol;' + FCOLOR, fRough: 'roughnessFactor=clamp(gRough-uWet*.2*step(.3,gRough),.04,1.);', fNormal: FNORMAL, fEmis: FEMIS,
  } : { key: 'facade', uniforms: { ...SHOP }, vPars: 'attribute vec4 aS;attribute vec2 aUV,aW;flat varying vec4 vS;flat varying vec2 vW;varying vec2 vF;\n', vBegin: 'vS=aS;vF=aUV;vW=aW;', fPars: FPARS, fColor: FCOLOR, fRough: 'roughnessFactor=clamp(gRough-uWet*.2*step(.3,gRough),.04,1.);', fNormal: FNORMAL, fEmis: FEMIS });
}
// Rectangle (x0,z0,x1,z1) where the detailed city is loaded, so the simple boxes inside it step aside.
export const NEAR = { value: new THREE.Vector4(1e9, 1e9, -1e9, -1e9) };

// Growable geometry builder. Everything static in the city goes through this.
const h16 = THREE.DataUtils.toHalfFloat, q10 = v => Math.round(v * 1024) / 1024;
export class Geo {
  constructor(n = 512) { this.mx = n; this.nv = 0; this.ni = 0; this.f = new Float32Array(n * 5); this.b = new Uint8Array(n * 8); this.h = new Uint16Array(n * 6); this.ix = new Uint32Array(n * 2); }
  get empty() { return !this.nv; }
  _grow(v, i) { if (this.nv + v > this.mx) { this.mx = Math.max(this.mx * 2, this.nv + v); const g = (A, k) => { const B = new A.constructor(this.mx * k); B.set(A); return B; }; this.f = g(this.f, 5); this.b = g(this.b, 8); this.h = g(this.h, 6); } if (this.ni + i > this.ix.length) { const B = new Uint32Array(Math.max(this.ix.length * 2, this.ni + i)); B.set(this.ix); this.ix = B; } }
  v(x, y, z, nx, ny, nz, u, w, col) { const k = this.nv++, f = k * 5, b = k * 8, F = this.f, B = this.b; F[f] = x; F[f + 1] = y; F[f + 2] = z; F[f + 3] = u; F[f + 4] = w; B[b] = nx * 127; B[b + 1] = ny * 127; B[b + 2] = nz * 127; B[b + 4] = Math.min(255, col[0] * 255); B[b + 5] = Math.min(255, col[1] * 255); B[b + 6] = Math.min(255, col[2] * 255); B[b + 7] = 255; const h = k * 6, H = this.h; H[h] = this.s0; H[h + 1] = this.s1; H[h + 2] = this.s2; H[h + 3] = this.s3; H[h + 4] = this.s4; H[h + 5] = this.s5; return k; }
  _st(st, W) { this.s0 = h16(st[0]); this.s1 = h16(q10(st[1] - Math.floor(st[1]))); this.s2 = h16(st[2]); this.s3 = h16(st[3]); this.s4 = h16(W ? W[0] : 0); this.s5 = h16(W ? W[1] : 1e3); }
  quad(a, b, c, d, n, uv, st, col, W) { this._grow(4, 6); this._st(st, W); const k = this.v(a[0], a[1], a[2], n[0], n[1], n[2], uv[0], uv[1], col); this.v(b[0], b[1], b[2], n[0], n[1], n[2], uv[2], uv[3], col); this.v(c[0], c[1], c[2], n[0], n[1], n[2], uv[4], uv[5], col); this.v(d[0], d[1], d[2], n[0], n[1], n[2], uv[6], uv[7], col); const I = this.ix; let i = this.ni; I[i++] = k; I[i++] = k + 1; I[i++] = k + 2; I[i++] = k; I[i++] = k + 2; I[i++] = k + 3; this.ni = i; }
  tri(a, b, c, n, uv, st, col, W) { this._grow(3, 3); this._st(st, W); const k = this.v(a[0], a[1], a[2], n[0], n[1], n[2], uv[0], uv[1], col); this.v(b[0], b[1], b[2], n[0], n[1], n[2], uv[2], uv[3], col); this.v(c[0], c[1], c[2], n[0], n[1], n[2], uv[4], uv[5], col); const I = this.ix; I[this.ni++] = k; I[this.ni++] = k + 1; I[this.ni++] = k + 2; }
  flipLast() { const I = this.ix, i = this.ni - 6; let t = I[i + 1]; I[i + 1] = I[i + 2]; I[i + 2] = t; t = I[i + 4]; I[i + 4] = I[i + 5]; I[i + 5] = t; }
  // Vertical walls around a polygon [[x,z],...] ordered so that (-dz,dx) points outwards. top may be a scaled/offset polygon.
  // o.v0: height already below this wall (keeps floors aligned), o.H: where the parapet of the whole mass is, for cornices.
  walls(poly, y0, y1, o, top) {
    const t = top || poly, v0 = o.v0 ?? 0, h = y1 - y0, H = o.H ?? v0 + h, n = poly.length, st = [o.style, o.seed ?? 0, o.bay ?? 4, o.floor ?? 4];
    for (let k = 0; k < n; k++) {
      const a = poly[k], b = poly[(k + 1) % n], c = t[(k + 1) % n], d = t[k], dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz); if (L < .01) continue;
      const mx = (c[0] + d[0] - a[0] - b[0]) / 2, mz = (c[1] + d[1] - a[1] - b[1]) / 2; let nx = -dz / L, nz = dx / L; const out = mx * nx + mz * nz; let ny = -out / h; const nl = Math.hypot(1, ny); nx /= nl; nz /= nl; ny /= nl;
      this.quad([a[0], y0, a[1]], [b[0], y0, b[1]], [c[0], y1, c[1]], [d[0], y1, d[1]], [nx, ny, nz], [0, v0, L, v0, L, v0 + h, 0, v0 + h], st, o.col, [L, H]);
    }
  }
  cap(poly, y, o) { const st = [o.style ?? S.ROOF, o.seed ?? 0, 4, 4], col = o.col, a = poly[0]; for (let k = 1; k < poly.length - 1; k++) { const b = poly[k], c = poly[k + 1]; this.tri([a[0], y, a[1]], [b[0], y, b[1]], [c[0], y, c[1]], [0, 1, 0], [a[0], a[1], b[0], b[1], c[0], c[1]], st, col); } }
  under(poly, y, o) { const st = [o.style ?? S.PLAIN, o.seed ?? 0, 4, 4], a = poly[0]; for (let k = 1; k < poly.length - 1; k++) { const b = poly[k], c = poly[k + 1]; this.tri([a[0], y, a[1]], [c[0], y, c[1]], [b[0], y, b[1]], [0, -1, 0], [a[0], a[1], c[0], c[1], b[0], b[1]], st, o.col); } }
  box(x0, y0, z0, x1, y1, z1, o) { const p = rect(x0, z0, x1, z1); this.walls(p, y0, y1, o); this.cap(p, y1, { style: o.top ?? S.PLAIN, seed: o.seed, col: o.topCol || o.col }); if (o.bottom) this.under(p, y0, o); }
  // Prism with a parapet around the roof.
  tower(poly, y0, y1, o) {
    const pr = o.parapet ?? 1.1, rc = o.roofCol || [.2, .195, .19], n = poly.length; this.walls(poly, y0, y1 + pr, o);
    if (pr > 0) {
      const inn = inset(poly, .4), col = o.trim || o.col, st = [0, o.seed ?? 0, 4, 4], Y = y1 + pr;
      for (let k = 0; k < n; k++) { const a = poly[k], b = poly[(k + 1) % n], c = inn[(k + 1) % n], d = inn[k];
        this.quad([a[0], Y, a[1]], [b[0], Y, b[1]], [c[0], Y, c[1]], [d[0], Y, d[1]], [0, 1, 0], [0, 20, 1, 20, 1, 21, 0, 21], st, col);
        const dx = c[0] - d[0], dz = c[1] - d[1], L = Math.hypot(dx, dz) || 1; this.quad([c[0], y1, c[1]], [d[0], y1, d[1]], [d[0], Y, d[1]], [c[0], Y, c[1]], [dz / L, 0, -dx / L], [0, 20, L, 20, L, 20 + pr, 0, 20 + pr], st, col); }
      this.cap(inn, y1, { style: S.ROOF, seed: o.seed, col: rc });
    } else this.cap(poly, y1, { style: S.ROOF, seed: o.seed, col: rc });
  }
  // Beam between two points with square section
  beam(a, b, w, o, h = w) {
    const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), L = d.length(); d.normalize();
    const r = new THREE.Vector3().crossVectors(d, Math.abs(d.y) > .95 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0)).normalize(), u = new THREE.Vector3().crossVectors(r, d);
    const P = (e, s, t) => [e[0] + r.x * s * w / 2 + u.x * t * h / 2, e[1] + r.y * s * w / 2 + u.y * t * h / 2, e[2] + r.z * s * w / 2 + u.z * t * h / 2], st = [o.style ?? S.PLAIN, o.seed ?? 0, 4, 4];
    [[[1, -1], [1, 1], r, 1], [[-1, 1], [-1, -1], r, -1], [[1, 1], [-1, 1], u, 1], [[-1, -1], [1, -1], u, -1]].forEach(([p, q, n, s]) => this.quad(P(b, ...p), P(a, ...p), P(a, ...q), P(b, ...q), [n.x * s, n.y * s, n.z * s], [0, 20, L, 20, L, 20 + w, 0, 20 + w], st, o.col));
  }
  build() {
    const g = new THREE.BufferGeometry(), n = this.nv, pos = new Float32Array(n * 3), uv = new Float32Array(n * 2), nor = new Int8Array(n * 4), col = new Uint8Array(n * 4), F = this.f, B = this.b, B8 = new Int8Array(B.buffer, 0, n * 8), s = new Uint16Array(n * 4), w = new Uint16Array(n * 2), H = this.h;
    for (let k = 0; k < n; k++) { const f = k * 5, a = k * 4, b = k * 8, h = k * 6; pos[k * 3] = F[f]; pos[k * 3 + 1] = F[f + 1]; pos[k * 3 + 2] = F[f + 2]; uv[k * 2] = F[f + 3]; uv[k * 2 + 1] = F[f + 4]; nor[a] = B8[b]; nor[a + 1] = B8[b + 1]; nor[a + 2] = B8[b + 2]; col[a] = B[b + 4]; col[a + 1] = B[b + 5]; col[a + 2] = B[b + 6]; col[a + 3] = 255; s[a] = H[h]; s[a + 1] = H[h + 1]; s[a + 2] = H[h + 2]; s[a + 3] = H[h + 3]; w[k * 2] = H[h + 4]; w[k * 2 + 1] = H[h + 5]; }
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aUV', new THREE.BufferAttribute(uv, 2)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 4, true)); g.setAttribute('color', new THREE.BufferAttribute(col, 4, true)); g.setAttribute('aS', new THREE.Float16BufferAttribute(s, 4)); g.setAttribute('aW', new THREE.Float16BufferAttribute(w, 2));
    g.setIndex(new THREE.BufferAttribute(n > 65535 ? this.ix.slice(0, this.ni) : new Uint16Array(this.ix.subarray(0, this.ni)), 1)); g.computeBoundingSphere(); this.f = this.b = this.h = this.ix = null; return g;
  }
}
export const rect = (x0, z0, x1, z1) => [[x0, z1], [x1, z1], [x1, z0], [x0, z0]];
export const ngon = (cx, cz, r, n, rot = 0, sx = 1, sz = 1) => Array.from({ length: n }, (_, k) => { const a = rot - k / n * Math.PI * 2; return [cx + Math.sin(-a) * r * sx, cz + Math.cos(-a) * r * sz]; });
export const chamfer = (x0, z0, x1, z1, c) => [[x0 + c, z1], [x1 - c, z1], [x1, z1 - c], [x1, z0 + c], [x1 - c, z0], [x0 + c, z0], [x0, z0 + c], [x0, z1 - c]];
export function inset(poly, d) {      // shrink towards centroid, good enough for convex plans
  let cx = 0, cz = 0; poly.forEach(p => { cx += p[0]; cz += p[1]; }); cx /= poly.length; cz /= poly.length;
  return poly.map(p => { const x = p[0] - cx, z = p[1] - cz; return [cx + Math.sign(x) * Math.max(0, Math.abs(x) - d), cz + Math.sign(z) * Math.max(0, Math.abs(z) - d)]; });
}
