// Physically based sky. Small lookup tables hold sunlight transmittance, multiple scattering and the clear sky
// (Rayleigh + Mie + ozone). Clouds are ray marched through 3D noise, lit through their own shadow, and written a few
// tiles per frame into a panorama that the sky dome, glass, water and every reflection then share.
import * as THREE from 'three';

const VS = 'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}';
const PHYS = /* glsl */`
const float RG=6360.,RT=6440.;uniform float uTurb;
vec2 rs(vec3 o,vec3 d,float r){float b=dot(o,d),c=dot(o,o)-r*r,h=b*b-c;if(h<0.)return vec2(1e9,-1e9);h=sqrt(h);return vec2(-b-h,-b+h);}
void med(float h,out vec3 sR,out float sM,out vec3 ex){float dR=exp(-h/8.),dM=exp(-h/1.2);sR=vec3(5.802,13.558,33.1)*1e-3*dR;sM=3.996e-3*dM*uTurb;ex=sR+sM*1.11+vec3(.65,1.881,.085)*1e-3*max(0.,1.-abs(h-25.)/15.);}
vec2 tuv(float h,float mu){return vec2(.5+.5*sign(mu)*sqrt(abs(mu)),sqrt(clamp(h/80.,0.,1.)));}
float phR(float c){return .0596831*(1.+c*c);}
float hg(float c,float g){float g2=g*g;return .0795775*(1.-g2)/pow(max(1.+g2-2.*g*c,1e-4),1.5);}
`;
const NOISE = /* glsl */`
vec3 h33(vec3 p){p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yxz+33.33);return fract((p.xxy+p.yxx)*p.zyx);}
float gn(vec3 x,float P){vec3 i=floor(x),f=fract(x),w=f*f*f*(f*(f*6.-15.)+10.);
  #define G(o) dot(h33(mod(i+o,P)+P*.37)*2.-1.,f-o)
  return mix(mix(mix(G(vec3(0,0,0)),G(vec3(1,0,0)),w.x),mix(G(vec3(0,1,0)),G(vec3(1,1,0)),w.x),w.y),mix(mix(G(vec3(0,0,1)),G(vec3(1,0,1)),w.x),mix(G(vec3(0,1,1)),G(vec3(1,1,1)),w.x),w.y),w.z);}
float wn(vec3 x,float P){vec3 i=floor(x),f=fract(x);float m=1.;for(int a=-1;a<=1;a++)for(int b=-1;b<=1;b++)for(int c=-1;c<=1;c++){vec3 o=vec3(a,b,c);vec3 r=o+h33(mod(i+o,P)+7.1)-f;m=min(m,dot(r,r));}return 1.-sqrt(m);}
float pf(vec3 p,float P){float s=0.,a=.5;for(int k=0;k<5;k++){s+=gn(p*P,P)*a;P*=2.;a*=.55;}return s;}
float rm(float x,float a,float b,float c,float d){return c+(x-a)/(b-a)*(d-c);}
`;
// Panorama coordinates: u = azimuth, v = sqrt(elevation), so the horizon gets most of the pixels.
export const SKY_GLSL = /* glsl */`
uniform sampler2D uSkyT,uDomeA,uDomeB,uHaze;uniform float uDomeF,uNightSky;uniform vec2 uSunAz;uniform vec3 uGlow;uniform vec4 uDomePA,uDomePB;
vec2 domeUV(vec3 d,float m){float e=asin(clamp(d.y,-1.,1.))*.63661977;return vec2(atan(d.z,d.x)*.15915494+.5,m>.5?.5+.5*sign(e)*sqrt(abs(e)):sqrt(max(e,0.)));}
vec3 domeDir(vec3 d,vec4 P){vec3 c=cameraPosition;float h=1850.-c.y;float t=h/(abs(d.y)<.012?(d.y<0.?-.012:.012):d.y);if(t<0.||t>60000.||abs(h)<250.)return d;return normalize(c+d*t-P.xyz);}
float sunU(vec2 h){return sqrt(max(.5-.5*dot(h/max(length(h),1e-5),uSunAz),0.));}
vec3 skyClear(vec3 d){float e=max(asin(clamp(d.y,-1.,1.)),0.);vec3 c=texture2D(uSkyT,vec2(sunU(d.xz)*.98958+.0052,sqrt(e*.63661977)*.98437+.0078)).rgb;
  return c+uNightSky*(mix(vec3(.034,.0235,.056),vec3(.0088,.0088,.029),sqrt(clamp(d.y,0.,1.)))+uGlow*exp(-max(d.y,0.)*7.));}
vec4 cloudAt(vec3 d){vec4 b=textureLod(uDomeB,domeUV(domeDir(d,uDomePB),uDomePB.w),0.);if(uDomeF>.999)return b;return mix(textureLod(uDomeA,domeUV(domeDir(d,uDomePA),uDomePA.w),0.),b,uDomeF);}
vec3 skyAll(vec3 d){vec4 k=cloudAt(d);return skyClear(d)*k.a+k.rgb;}
vec3 hazeCol(vec3 v){return texture2D(uHaze,vec2(sunU(v.xz)*.9844+.0078,.5+.4844*sign(v.y)*sqrt(abs(v.y)))).rgb;}
`;
// Local cloud density in world metres, for the stretch of cloud the player is actually inside
export const CLOUD_GLSL = /* glsl */`uniform sampler3D uN3;
float cloudDens(vec3 wp){vec3 p=wp*.001;float h=(p.y-1.15)/2.2;if(h<=0.||h>=1.)return 0.;vec2 o=uCloudP.yz;float cov=clamp((textureLod(uWea,(p.xz+o)/34.,0.).r*.62+textureLod(uWea,(p.zx-o*.6)/113.+.31,0.).r*.42)-(.735-uCloudP.x*.62),0.,1.)*3.4;cov=min(cov,1.);if(cov<=0.)return 0.;
  float ty=textureLod(uWea,(p.xz+o)/34.,0.).g;float top=mix(.42,1.,clamp(ty*.7+cov*.5,0.,1.));float pr=smoothstep(0.,.07,h)*smoothstep(top,top*.35,h);vec3 q=(p+vec3(o.x*1.1,0.,o.y*1.1))*vec3(.19,.23,.19);vec4 n=textureLod(uN3,q,0.);float b=((n.r+(1.-n.g)*.72)/(1.+(1.-n.g)*.72))*pr;float d=(b-(1.-cov*.72))/(cov*.72);if(d<=0.)return 0.;vec4 m=textureLod(uN3,q*5.3+vec3(.3,0.,.1),0.);float hf=m.g*.55+m.b*.3+m.a*.15;hf=mix(hf,1.-hf,clamp(h*7.,0.,1.));return clamp((d*mix(.55,1.,cov)-hf*.4)/(1.-hf*.4)*1.6,0.,1.);}`;
export const SU = {
  uSkyT: { value: null }, uDomeA: { value: null }, uDomeB: { value: null }, uHaze: { value: null }, uDomeF: { value: 1 }, uDomePA: { value: new THREE.Vector4() }, uDomePB: { value: new THREE.Vector4() }, uNightSky: { value: 0 }, uSunAz: { value: new THREE.Vector2(1, 0) }, uGlow: { value: new THREE.Color(.05, .034, .03) },
  uN3: { value: null }, uWea: { value: null },
};

export class Atmosphere {
  constructor(renderer, q) {
    this.r = renderer; this.q = q; this.scene = new THREE.Scene(); this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.quad.frustumCulled = false; this.scene.add(this.quad);
    const hf = { type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
    const RT = (w, h, o) => new THREE.WebGLRenderTarget(w, h, { ...hf, ...o }), M = (f, u) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: 'varying vec2 u;\n' + f, uniforms: u, depthTest: false, depthWrite: false });
    const P = this.P = { uTurb: { value: 1.5 }, uSunE: { value: new THREE.Vector3(6, 6, 6) }, uSunD: { value: new THREE.Vector3(0, 1, 0) }, uArt: { value: new THREE.Vector3() }, tT: { value: null }, tM: { value: null } };
    // 1. transmittance
    this.rtT = RT(256, 64); this.mT = M(PHYS + `void main(){float x=u.x*2.-1.;float mu=sign(x)*x*x,h=max(u.y*u.y*80.,.01);vec3 o=vec3(0.,RG+h,0.),d=vec3(sqrt(max(0.,1.-mu*mu)),mu,0.);if(mu<0.&&rs(o,d,RG).x>0.&&rs(o,d,RG).x<1e8){gl_FragColor=vec4(0.,0.,0.,1.);return;}
      float t=rs(o,d,RT).y,dt=t/40.;vec3 s=vec3(0);for(int i=0;i<40;i++){vec3 p=o+d*(float(i)+.5)*dt;vec3 a,e;float m;med(max(length(p)-RG,0.),a,m,e);s+=e*dt;}gl_FragColor=vec4(exp(-s),1.);}`, { uTurb: P.uTurb });
    // 2. multiple scattering (isotropic, two bounces and up)
    this.rtM = RT(32, 32); this.mM = M(PHYS + `uniform sampler2D tT;void main(){float ms=u.x*2.-1.,h=max(u.y*80.,.02);vec3 o=vec3(0.,RG+h,0.),sd=vec3(sqrt(max(0.,1.-ms*ms)),ms,0.);vec3 L=vec3(0),F=vec3(0);
      for(int i=0;i<8;i++)for(int j=0;j<8;j++){float th=6.2831853*(float(i)+.5)/8.,c=1.-2.*(float(j)+.5)/8.,s=sqrt(1.-c*c);vec3 d=vec3(cos(th)*s,c,sin(th)*s);vec2 g=rs(o,d,RG);bool hit=g.x>0.&&g.x<1e8;float t=hit?g.x:rs(o,d,RT).y,dt=t/20.;vec3 T=vec3(1.),l=vec3(0),f=vec3(0);
        for(int k=0;k<20;k++){vec3 p=o+d*(float(k)+.3)*dt;float r=length(p);vec3 a,e;float m;med(max(r-RG,0.),a,m,e);vec3 st=exp(-e*dt),in_=(1.-st)/e;vec3 sc=a+m;vec3 Ts=texture2D(tT,tuv(r-RG,dot(p,sd)/r)).rgb;l+=T*sc*Ts*in_*.0795775;f+=T*sc*in_;T*=st;}
        if(hit){vec3 p=o+d*t;float nl=max(dot(normalize(p),sd),0.);l+=T*texture2D(tT,tuv(0.,nl)).rgb*nl*.25*.3183;}
        L+=l/64.;F+=f/64.;}
      gl_FragColor=vec4(L/(1.-F),1.);}`, { uTurb: P.uTurb, tT: P.tT });
    // 3. clear sky for the current sun, sun-relative azimuth
    this.rtS = RT(96, 64); this.rtSB = RT(96, 64);
    this.mS = M(PHYS + `uniform sampler2D tT,tM;uniform vec3 uSunE,uSunD;uniform vec3 uArt;void main(){vec2 q=vec2((u.x-.0052)/.98958,(u.y-.0078)/.98437);q=clamp(q,0.,1.);float ca=1.-2.*q.x*q.x,e=q.y*q.y*1.5707963;float se=asin(uSunD.y);vec3 s=vec3(cos(se),uSunD.y,0.);float ce=cos(e);vec3 d=vec3(ce*ca,sin(e),ce*sqrt(max(0.,1.-ca*ca)));
      vec3 o=vec3(0.,RG+.25,0.);float t=rs(o,d,RT).y;float c=dot(d,s),pr=phR(c),pm=mix(hg(c,.8),hg(c,.45),.3);vec3 L=vec3(0),T=vec3(1.);float a0=0.;
      for(int i=0;i<34;i++){float f=(float(i)+1.)/34.;float t1=t*f*f,dt=t1-a0;vec3 p=o+d*(a0+dt*.35);a0=t1;float r=length(p);vec3 a,ex;float m;med(max(r-RG,0.),a,m,ex);vec3 st=exp(-ex*dt),in_=(1.-st)/ex;float ms=dot(p,s)/r;vec3 Ts=texture2D(tT,tuv(r-RG,ms)).rgb;vec3 mm=texture2D(tM,vec2(ms*.5+.5,(r-RG)/80.)).rgb;L+=T*((a*pr+m*pm)*Ts+(a+m)*mm)*in_;T*=st;}
      L*=uSunE;float away=1.-smoothstep(-.35,.9,ca*ce);L=mix(L,dot(L,vec3(.32,.5,.18))*vec3(1.04,.86,1.34),away*uArt.x*.62*exp(-e*1.1));
      L=mix(L,dot(L,vec3(.3,.5,.2))*mix(vec3(1.72,.78,.98),vec3(1.0,.80,1.50),pow(sin(e),.42)),uArt.z*.60);L+=uArt.y*mix(vec3(.080,.052,.108),vec3(.018,.024,.088),pow(sin(e),.55))*(1.-.35*away);gl_FragColor=vec4(L,1.);}`, P);
    // 4. haze colour for every view direction: what distant buildings dissolve into
    this.rtH = RT(64, 64); SU.uHaze.value = this.rtH.texture; this.hz = { uGl: { value: 0 }, uSunK: { value: new THREE.Vector3() }, uHz: { value: new THREE.Vector3() }, uDim: { value: 1 } };
    this.mH = M(SKY_GLSL.replace(',uHaze', '').replace(/vec3 hazeCol[^\n]*\n/, '') + `uniform float uGl,uDim;uniform vec3 uSunK,uHz;void main(){float s=clamp((u.x-.0078)/.9844,0.,1.),y=(u.y-.5)/.4844;y=sign(y)*y*y;float ca=1.-2.*s*s,sa=sqrt(max(0.,1.-ca*ca));vec2 a=uSunAz,b=vec2(-a.y,a.x);vec2 h=a*ca+b*sa;
      vec3 c=vec3(0);float w=0.;for(int i=0;i<5;i++){float e=clamp(y,.012,.16)+float(i)*.022;float k=1./(1.+float(i));c+=skyClear(normalize(vec3(h.x,e,h.y)))*k;w+=k;}c/=w;
      c*=uDim*mix(1.,.62,smoothstep(0.,-.5,y));float cs=ca*sqrt(max(0.,1.-y*y))*uHz.x+y*uHz.y;c+=uSunK*(pow(max(cs,0.),7.)*.55+pow(max(cs,0.),40.)*.8);c+=uGlow*uGl*exp(-max(y,0.)*5.);gl_FragColor=vec4(c,1.);}`, { ...SU, uHaze: { value: null }, ...this.hz });
    // 5. noise volumes
    const N = 64; this.rtN = new THREE.WebGL3DRenderTarget(N, N, N, { format: THREE.RGBAFormat, type: THREE.UnsignedByteType, depthBuffer: false }); const nt = this.rtN.texture; nt.wrapS = nt.wrapT = nt.wrapR = THREE.RepeatWrapping; nt.minFilter = nt.magFilter = THREE.LinearFilter;
    const mN = M(NOISE + `uniform float z;void main(){vec3 p=vec3(u,z);float w4=wn(p*4.,4.),w8=wn(p*8.,8.),w14=wn(p*14.,14.),w28=wn(p*26.,26.);float f0=w4*.625+w8*.25+w14*.125,f1=w8*.625+w14*.25+w28*.125,f2=w14*.7+w28*.3;float pe=clamp(pf(p,4.)*1.15+.5,0.,1.);pe=mix(1.,pe,.5);pe=abs(pe*2.-1.);float pw=rm(pe,0.,1.,f0,1.);gl_FragColor=vec4(clamp(pw,0.,1.),f0,f1,f2);}`, { z: { value: 0 } });
    this.rtW = RT(512, 512, { type: THREE.UnsignedByteType, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping });
    const mW = M(NOISE + `void main(){vec3 p=vec3(u,.37);float a=pf(p,3.)*.95+.5;float b=pf(p+vec3(0.,0.,.31),7.)*.9+.5;float w=wn(vec3(u*9.,.3),9.)*.6+wn(vec3(u*19.,.7),19.)*.4;float cov=clamp(a*.62+b*.24+w*.2-.02,0.,1.);
      float ty=clamp(pf(p+vec3(0.,0.,.7),2.)*1.5+.5,0.,1.);vec2 q=u+vec2(pf(vec3(u,.11),4.),pf(vec3(u,.53),4.))*.09;float ci=pf(vec3(q.x*1.,q.y*1.,.2),4.)*.6+pf(vec3(q*vec2(1.,1.),.9),12.)*.55+.5;float ac=wn(vec3(q*26.,.2),26.)*.6+wn(vec3(q*52.,.6),52.)*.4;gl_FragColor=vec4(cov,ty,clamp(ci,0.,1.),clamp(ac,0.,1.));}`, {});
    const old = renderer.getRenderTarget(), ac = renderer.autoClear; renderer.autoClear = false;
    for (let z = 0; z < N; z++) { mN.uniforms.z.value = (z + .5) / N; this.quad.material = mN; renderer.setRenderTarget(this.rtN, z); renderer.render(this.scene, this.cam); }
    this.pass(mW, this.rtW); SU.uN3.value = nt; SU.uWea.value = this.rtW.texture;
    this.lut(); renderer.setRenderTarget(old); renderer.autoClear = ac; mN.dispose(); mW.dispose();
    // 6. cloud panorama, double buffered
    const [dw, dh] = q.dome || [2048, 512]; this.dw = dw; this.dh = dh; this.rtD = [0, 1].map(() => RT(dw, dh, { wrapS: THREE.RepeatWrapping })); this.back = 0; this.rtR = RT(dw, dh, { wrapS: THREE.RepeatWrapping }); this.mR = M(`uniform sampler2D t;uniform vec2 px;void main(){vec4 c=vec4(0);for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++)c+=texture2D(t,vec2(u.x+float(i)*px.x,clamp(u.y+float(j)*px.y,px.y*.5,1.-px.y*.5)));gl_FragColor=c/9.;}`, { t: { value: this.rtR.texture }, px: { value: new THREE.Vector2(1 / dw, 1 / dh) } }); SU.uSkyT.value = this.rtS.texture; SU.uDomeA.value = this.rtD[1].texture; SU.uDomeB.value = this.rtD[1].texture; SU.uDomeF.value = 1;
    this.C = { ...P, uSkyT: { value: this.rtSB.texture }, uSunAz: { value: new THREE.Vector2() }, uNightSky: { value: 0 }, uGlow: SU.uGlow, uN3: SU.uN3, uWea: SU.uWea, uCover: { value: .4 }, uGloom: { value: 0 }, uLD: { value: new THREE.Vector3(0, 1, 0) }, uLE: { value: new THREE.Vector3() }, uCamK: { value: new THREE.Vector3() }, uOff: { value: new THREE.Vector2() }, uTint: { value: new THREE.Color(1, 1, 1) }, uFlash: { value: 0 }, uHigh: { value: .5 }, uFull: { value: 0 } };
    const ST = q.cloudSteps || 40, LS = q.cloudLight || 5;
    this.mC = M(PHYS + /* glsl */`uniform sampler2D tT,uSkyT,uWea;uniform sampler3D uN3;uniform vec3 uLD,uLE,uCamK,uTint;uniform vec2 uSunAz,uOff;uniform vec3 uArt;uniform float uCover,uGloom,uNightSky,uFlash,uHigh,uFull;uniform vec3 uGlow;
      float sunU(vec2 h){return sqrt(max(.5-.5*dot(h/max(length(h),1e-5),uSunAz),0.));}
      vec3 skyClear(vec3 d){float e=max(asin(clamp(d.y,-1.,1.)),0.);return texture2D(uSkyT,vec2(sunU(d.xz)*.98958+.0052,sqrt(e*.63661977)*.98437+.0078)).rgb+uNightSky*(mix(vec3(.034,.0235,.056),vec3(.0088,.0088,.029),sqrt(clamp(d.y,0.,1.)))+uGlow*exp(-max(d.y,0.)*7.));}
      float rm(float x,float a,float b,float c,float d){return c+(x-a)/(b-a)*(d-c);}
      const float B0=1.15,B1=3.35;
      float dens(vec3 p,float h,bool fine){
        vec4 w=texture2D(uWea,(p.xz+uOff)/34.);float w2=texture2D(uWea,(p.zx-uOff*.6)/113.+.31).r;
        float cov=clamp((w.r*.62+w2*.42)-(.735-uCover*.62),0.,1.)*3.4;cov=min(cov,1.);if(cov<=0.)return 0.;
        float top=mix(.42,1.,clamp(w.g*.7+cov*.5,0.,1.));top=mix(top,.6,uGloom);float pr=smoothstep(0.,.07,h)*smoothstep(top,top*.35,h);if(pr<=0.)return 0.;
        vec3 q=(p+vec3(uOff.x*1.1,p.y*.0,uOff.y*1.1))*vec3(.19,.23,.19);vec4 n=texture(uN3,q);
        float b=rm(n.r,-(1.-n.g)*.72,1.,0.,1.)*pr;float d=rm(b,1.-cov*mix(.72,.94,uGloom),1.,0.,1.);if(d<=0.)return 0.;d*=mix(.55,1.,cov);
        if(fine){vec4 m=texture(uN3,q*5.3+vec3(.3,n.b*.05,.1));float hf=m.g*.55+m.b*.3+m.a*.15;hf=mix(hf,1.-hf,clamp(h*7.,0.,1.));d=rm(d,hf*mix(.40,.2,uGloom),1.,0.,1.);if(d>0.&&d<.6){vec4 m2=texture(uN3,q*19.);float h2=mix(m2.g,1.-m2.g,clamp(h*7.,0.,1.));d=rm(d,h2*.16*(1.-d),1.,0.,1.);}}
        return clamp(d*1.6,0.,1.);}
      float hf_(vec3 p){return clamp((length(p)-RG-B0)/(B1-B0),0.,1.);}
      void main(){vec2 uv=gl_FragCoord.xy/vec2(${dw}.,${dh}.);float az=(uv.x-.5)*6.2831853,e;if(uFull>.5){float y=uv.y*2.-1.;e=sign(y)*y*y*1.5707963;}else e=uv.y*uv.y*1.5707963;vec3 d=vec3(cos(e)*cos(az),sin(e),cos(e)*sin(az));
        vec3 o=vec3(0.,RG+max(uCamK.y,.05),0.);vec3 hc=vec3(uCamK.x,0.,uCamK.z);float ct=dot(d,uLD);
        vec3 T1=vec3(1.),col=vec3(0);float tr=1.;vec3 sky=skyClear(d);
        // ambient that fills the clouds: sky above, haze and city glow below
        vec3 up=skyClear(vec3(uSunAz.x*.2,.97,uSunAz.y*.2)),sd=skyClear(normalize(vec3(-uSunAz.y,.22,uSunAz.x))),bk=skyClear(normalize(vec3(-uSunAz.x,.2,-uSunAz.y)));
        vec3 aT=(up*1.5+sd*.5+bk*.4)*uTint,aB=(sd*.34+bk*.34+up*.5)*uTint+uGlow*uNightSky*.75;
        vec2 a=rs(o,d,RG+B0),b=rs(o,d,RG+B1),gr=rs(o,d,RG);bool grd=gr.x>0.&&gr.x<1e8;float r0=length(o),t0,t1;
        if(r0<RG+B0){t0=a.y;t1=grd?0.:b.y;}else if(r0<RG+B1){t0=0.;t1=a.x>0.&&a.x<1e8?a.x:b.y;}else{t0=b.x;t1=b.x<0.||b.x>1e8?-1.:(a.x>0.&&a.x<1e8?a.x:b.y);}if(t0<0.||t1<0.){t0=0.;t1=-1.;}float mx=62.;t1=min(t1,t0+mx);
        float fade=smoothstep(150.,60.,t0);
        if(t1>t0&&fade>.001){float n=mix(${ST}.,${Math.round(ST * .62)}.,smoothstep(.05,.7,abs(d.y)));float dt=(t1-t0)/n;float j=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));float t=t0+dt*j,sd_=0.,sw=0.;
          vec3 E=uLE*texture2D(tT,tuv(2.,uLD.y)).rgb;E=mix(E,dot(E,vec3(.34,.5,.16))*vec3(1.42,.93,.74),uArt.x*.62);float ph0=mix(hg(ct,.82),hg(ct,-.22),.32),ph1=mix(hg(ct,.45),hg(ct,-.12),.35),ph2=.0795775;
          for(int i=0;i<${ST};i++){if(float(i)>=n||tr<.012)break;vec3 p=o+d*t;float h=hf_(p);vec3 q=p+hc-vec3(0.,RG,0.);float k=dens(q,h,true);
            if(k>.004){float od=0.,s=.045;vec3 lp=p;for(int l=0;l<${LS};l++){lp+=uLD*s;float lh=hf_(lp);od+=dens(lp+hc-vec3(0.,RG,0.),lh,l<2)*s;s*=2.05;}od*=26.;
              float pw=1.-.62*exp(-k*9.-od*1.4);float ms=ph0*exp(-od)+ph1*.62*exp(-od*.34)+ph2*mix(.62,.30,uArt.x)*exp(-od*.10);
              vec3 S=E*ms*pw*3.6+mix(aB,aT,smoothstep(0.,.9,h))*.30*(.45+.55*exp(-k*1.6))+uFlash*vec3(.7,.8,1.)*exp(-length(p.xz-o.xz)*.25);
              float sg=k*30.,st=exp(-sg*dt);col+=tr*(1.-st)*S;sd_+=tr*(1.-st)*t;sw+=tr*(1.-st);tr*=st;}
            t+=dt;}
          if(sw>0.){float dm=sd_/sw;float A=exp(-dm*mix(.0125,.04,uGloom));col=col*A+sky*(1.-A)*(1.-tr);col*=fade;tr=mix(1.,tr,fade);}}
        // high ice cloud: thin, streaky, still catching red light after sunset
        vec2 c2=rs(o,d,RG+7.6);if(c2.y>0.&&tr>.02&&!grd){vec3 p=o+d*c2.y;vec2 q=(p.xz+hc.xz)/71.+uOff*.02;vec4 w=texture2D(uWea,q*vec2(1.,.42)),w1=texture2D(uWea,q*3.1+.2),w3=texture2D(uWea,q.yx*.55+.6);
          float k=smoothstep(.40,.95,w.b*.72+w1.b*.3)*.75;k+=smoothstep(.42,.72,w1.a)*smoothstep(.46,.72,w3.r)*.6;k*=uHigh*smoothstep(260.,60.,c2.y);k=clamp(k,0.,.86);
          vec3 E=uLE*texture2D(tT,tuv(7.6,uLD.y)).rgb;E=mix(E,dot(E,vec3(.34,.5,.16))*vec3(1.45,.88,.80),uArt.x*.5);vec3 S=E*(hg(ct,.7)*.9+hg(ct,.2)*.8+.05)*1.15+aT*.17;float A=exp(-c2.y*.006);S=S*A+sky*(1.-A);col+=tr*k*S;tr*=1.-k;}
        gl_FragColor=vec4(max(col,vec3(0.)),clamp(tr,0.,1.));}`, this.C);
    this.tile = 0; this.live = false; this.nx = q.domeTiles?.[0] || 8; this.ny = q.domeTiles?.[1] || 4;
  }
  pass(m, rt) { this.quad.material = m; this.r.setRenderTarget(rt); this.r.render(this.scene, this.cam); }
  guard(f) { const r = this.r, old = r.getRenderTarget(), ac = r.autoClear; r.autoClear = false; f(); r.setRenderTarget(old); r.autoClear = ac; }
  lut() { this.P.tT.value = null; this.pass(this.mT, this.rtT); this.P.tT.value = this.rtT.texture; this.P.tM.value = null; this.pass(this.mM, this.rtM); this.P.tM.value = this.rtM.texture; }
  // Clear sky + haze for this instant (cheap, every frame)
  clear() { this.guard(() => { this.pass(this.mS, this.rtS); this.pass(this.mH, this.rtH); }); }
  // o: {cover, gloom, light dir, light energy, cam (metres), off (km), tint, high}
  begin(o) {
    const c = this.C; this.guard(() => this.pass(this.mS, this.rtSB)); c.uSunAz.value.copy(SU.uSunAz.value); c.uNightSky.value = SU.uNightSky.value; c.uCover.value = o.cover; c.uGloom.value = o.gloom; c.uLD.value.copy(o.dir); c.uLE.value.copy(o.energy); c.uCamK.value.set(o.cam.x / 1000, o.cam.y / 1000 + .02, o.cam.z / 1000); c.uOff.value.copy(o.off); c.uTint.value.copy(o.tint); c.uHigh.value = o.high; c.uFull.value = o.cam.y > 780 ? 1 : 0; this.bp = new THREE.Vector4(o.cam.x, o.cam.y + 20, o.cam.z, c.uFull.value); this.tile = 0; this.live = true;
  }
  step(n) {          // bake n tiles; returns true when a panorama has just been finished
    if (!this.live) return false; const N = this.nx * this.ny, rt = this.rtR, out = this.rtD[this.back], w = this.dw / this.nx, h = this.dh / this.ny;
    this.guard(() => { rt.scissorTest = true; for (let k = 0; k < n && this.tile < N; k++, this.tile++) { rt.scissor.set((this.tile % this.nx) * w, Math.floor(this.tile / this.nx) * h, w, h); this.pass(this.mC, rt); } });
    if (this.tile < N) return false; this.live = false; this.guard(() => this.pass(this.mR, out)); SU.uDomeA.value = SU.uDomeB.value; SU.uDomePA.value.copy(SU.uDomePB.value); SU.uDomeB.value = out.texture; SU.uDomePB.value.copy(this.bp); SU.uDomeF.value = 0; this.back = 1 - this.back; return true;
  }
  full(o) { this.begin(o); this.step(1e9); SU.uDomeA.value = SU.uDomeB.value; SU.uDomePA.value.copy(SU.uDomePB.value); SU.uDomeF.value = 1; }
}
