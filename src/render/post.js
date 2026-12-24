// HDR post chain: scene (MSAA) -> volumetric light and mist marched through the city light map -> optional SSAO ->
// dual-filter bloom -> lens, grade and film curve. Everything reads the same atmosphere as the world.
import * as THREE from 'three';
import { U, GLSL_COMMON } from './atmos.js';
import { CLOUD_GLSL } from './atmosphere.js';
const VS = 'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}';
// vol(): add the volumetric layer over a scene sample, picking low-res texels at a similar depth
const VOL = `uniform sampler2D vt,dt;uniform vec2 vs;uniform float useV,useC;uniform mat4 ivp;uniform vec2 nf;
  float ld(float z){float n=z*2.-1.;return 2.*nf.x*nf.y/(nf.y+nf.x-n*(nf.y-nf.x));}
  vec3 vol(vec3 c,vec2 v){if(useC>.5){float z=texture2D(dt,v).r;if(z<.999999){vec4 w=ivp*vec4(vec3(v,z)*2.-1.,1.);vec3 q=w.xyz/w.w;if(q.y<1150.){vec4 k=cloudAt(normalize(q-uCam));c=c*k.a+k.rgb;}}}
    if(useV<.5)return c;float z=ld(texture2D(dt,v).r);vec2 p=v*vs-.5,i=floor(p),f=p-i;vec4 s=vec4(0);float w=0.;for(int k=0;k<16;k++){vec2 o=vec2(k&3,k>>2)-1.;vec2 q=(i+o+.5)/vs;float d=ld(texture2D(dt,q).r);vec2 e=max(vec2(0.),2.-abs(o-f));float a=e.x*e.y+.002;a/=.03+abs(d-z)/z;s+=texture2D(vt,q)*a;w+=a;}s/=w;return c*s.a+s.rgb;}`;
export class Post {
  constructor(renderer, q) {
    this.r = renderer; this.q = q; this.scene = new THREE.Scene(); this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.quad.frustumCulled = false; this.scene.add(this.quad); const V = (v) => ({ value: v });
    const M = (f, u) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: f, uniforms: u, depthTest: false, depthWrite: false });
    const vu = this.vu = { ...U, vt: V(null), dt: V(null), vs: V(new THREE.Vector2(1, 1)), useV: V(0), useC: V(0), ivp: V(new THREE.Matrix4()), nf: V(new THREE.Vector2(.3, 15000)), uCam: V(new THREE.Vector3()) };
    const GC = 'uniform vec3 uCam;' + GLSL_COMMON.replace(/cameraPosition/g, 'uCam');
    // ── volumetrics: march from the eye to the scene, asking the light map at every step whether the sun gets there
    const N = q.vol || 0; if (N) this.mV = M(GC + CLOUD_GLSL + `varying vec2 u;uniform sampler2D dt;uniform mat4 ivp;uniform float frame,uMistK,uMistT;
      float hg(float c,float g){float g2=g*g;return .0795775*(1.-g2)/pow(max(1.+g2-2.*g*c,1e-4),1.5);}
      void main(){float z=texture2D(dt,u).r;vec4 w=ivp*vec4(vec3(u,z)*2.-1.,1.);vec3 q=w.xyz/w.w,v=q-uCam;float d=length(v);v/=d;float mx=min(d,1500.);float j=fract(52.9829189*fract(dot(gl_FragCoord.xy+frame*5.588,vec2(.06711056,.00583715))));
        float c=dot(v,uSunDir);float day=1.-uNight;vec3 sc=uSunCol*(hg(c,.72)*.75+hg(c,.25)*.5)*mix(1.,.22,uNight);vec3 am=hazeCol(vec3(v.x,.02,v.z))*.075;vec3 L=vec3(0);float T=1.,a0=0.;bool inC=uCam.y>850.;
        for(int i=0;i<${N};i++){float f=(float(i)+1.)/${N}.;float t1=mx*pow(f,1.75),dt_=t1-a0;vec3 p=uCam+v*(a0+dt_*j);a0=t1;
          if(inC){float k=cloudDens(p)*.030;if(k>0.){float st=exp(-k*dt_);vec3 S=sc*.9*exp(-cloudDens(p+uSunDir*130.)*2.6)+uSunCol*.045*exp(-cloudDens(p+uSunDir*130.)*1.2)+(uZen*1.3+uHor*.4)*.5+hazeCol(v)*.10;L+=T*(1.-st)*S;T*=st;}if(T<.01)break;continue;}
          if(p.y>420.)continue;float y=max(p.y,0.);vec3 np=vec3(p.x+uTime*2.2,p.y*1.7,p.z+uTime*.9);float n=textureLod(uN3,np*.00135,0.).r;float n2=textureLod(uN3,np*.0062,0.).g;
          float wisp=smoothstep(.60-.09*uMistT,.86-.05*uMistT,n*.72+n2*.36)*smoothstep(mix(0.,10.,uMistT),mix(22.,48.,uMistT),y)*smoothstep(mix(150.,235.,uMistT),mix(60.,95.,uMistT),y);float k=(.00016*exp(-y*.011)+(.0046+.0062*uMistT)*wisp*uMistK)*(1.+uRain*1.5);if(k<1e-6)continue;
          vec4 lm=lmAt(p.xz);float sh=smoothstep(-5.,5.,p.y-lm.r);k*=mix(.36,1.,max(sh,uNight));float occ=exp(-max(lm.g-p.y,0.)/70.);vec3 S=sc*sh*(1.+2.2*(1.-wisp))+am*(1.6+2.4*wisp)*mix(.45,1.,occ)*(.3+.7*day+.35*uNight);
          float av=gridAt(vec2(floor(p.x/200.+.5),floor(p.z/100.))).g*smoothstep(26.,6.,abs(p.x-floor(p.x/200.+.5)*200.));S+=vec3(1.,.62,.32)*uLamp*(.020+.16*av)*exp(-y*.05);
          float st=exp(-k*dt_);L+=T*(1.-st)*S*3.2;T*=st;}
        gl_FragColor=vec4(max(L,vec3(0.)),T);}`, { ...vu, frame: V(0), uMistK: V(.5), uMistT: V(0), uN3: U.uN3 });
    this.down = M(GC + `varying vec2 u;uniform sampler2D t;uniform vec2 px;uniform float th;` + VOL + `
      vec3 q(vec2 v){vec3 c=texture2D(t,v).rgb;c=(c.r+c.g+c.b>=0.&&c.r+c.g+c.b<1e4)?c:vec3(0.);return th>0.?vol(c,v):c;}
      void main(){vec3 c=q(u)*4.;c+=q(u+px*vec2(1,1))+q(u+px*vec2(-1,1))+q(u+px*vec2(1,-1))+q(u+px*vec2(-1,-1));c/=8.;
      if(th>0.){c=min(c,vec3(22.));float l=max(c.r,max(c.g,c.b));c*=smoothstep(th*.6,th*1.9,l);}gl_FragColor=vec4(c,1.);}`, { ...vu, t: V(null), px: V(new THREE.Vector2()), th: V(0) });
    this.up = M(`varying vec2 u;uniform sampler2D t;uniform sampler2D b;uniform vec2 px;uniform float k;
      void main(){vec3 c=texture2D(t,u+px*vec2(2,0)).rgb+texture2D(t,u-px*vec2(2,0)).rgb+texture2D(t,u+px*vec2(0,2)).rgb+texture2D(t,u-px*vec2(0,2)).rgb;
      c+=2.*(texture2D(t,u+px).rgb+texture2D(t,u-px).rgb+texture2D(t,u+px*vec2(1,-1)).rgb+texture2D(t,u+px*vec2(-1,1)).rgb);gl_FragColor=vec4(texture2D(b,u).rgb+c/12.*k,1.);}`, { t: V(null), b: V(null), px: V(new THREE.Vector2()), k: V(.92) });
    this.ao = M(`varying vec2 u;uniform sampler2D d;uniform mat4 ip;uniform vec2 px;
      vec3 P(vec2 v){float z=texture2D(d,v).r;vec4 p=ip*vec4(vec3(v,z)*2.-1.,1.);return p.xyz/p.w;}
      void main(){vec3 p=P(u);if(-p.z>420.){gl_FragColor=vec4(1.);return;}
        vec3 a=P(u+vec2(px.x,0.))-p,a2=p-P(u-vec2(px.x,0.)),b=P(u+vec2(0.,px.y))-p,b2=p-P(u-vec2(0.,px.y));
        vec3 n=normalize(cross(abs(a.z)<abs(a2.z)?a:a2,abs(b.z)<abs(b2.z)?b:b2));
        float rad=clamp(1.6/-p.z,.004,.14);float an=fract(52.98*fract(dot(gl_FragCoord.xy,vec2(.0671,.00584))))*6.28,s=0.;
        for(int i=0;i<10;i++){float f=(float(i)+.5)/10.;an+=2.4;vec2 o=vec2(cos(an),sin(an))*rad*f;o.x*=px.x/px.y;vec3 v=P(u+o)-p;float l=length(v);s+=max(0.,dot(n,v/l)-.12)/(1.+l*l*.35);}
        gl_FragColor=vec4(vec3(clamp(1.-s*.17,0.,1.)),1.);}`, { d: V(null), ip: V(new THREE.Matrix4()), px: V(new THREE.Vector2()) });
    // ── depth of field for close-ups: a half-res gather that respects what is in front
    this.dofM = M(`varying vec2 u;uniform sampler2D t,dt;uniform vec2 px,nf;uniform float fd,ap;float ld(float z){float n=z*2.-1.;return 2.*nf.x*nf.y/(nf.y+nf.x-n*(nf.y-nf.x));}
      float coc(float d){return clamp(abs(d-fd)/d*ap,0.,1.);}void main(){float d0=ld(texture2D(dt,u).r),c0=coc(d0);vec3 s=min(texture2D(t,u).rgb,vec3(14.));float w=1.;float a=6.2832*fract(52.9829*fract(dot(gl_FragCoord.xy,vec2(.06711,.005837))));for(int i=0;i<44;i++){a+=2.39996;float r=sqrt((float(i)+.5)/44.);vec2 o=vec2(cos(a),sin(a))*r;vec2 v=u+o*px*15.;float d=ld(texture2D(dt,v).r),c=coc(d);if(d>d0)c=min(c,c0*1.6);float k=smoothstep(r-.12,r+.12,c);vec3 q=min(texture2D(t,v).rgb,vec3(14.));s+=q*k;w+=k;}gl_FragColor=vec4(s/w,c0);}`, { t: V(null), dt: V(null), px: V(new THREE.Vector2()), nf: vu.nf, fd: V(3), ap: V(0) });
    this.final = M(GC + `varying vec2 u;uniform sampler2D t,b,ao,dofT;uniform float ex,time,vig,ca,blur,fade,bk,hurt,focus,sat,useAO,rays,useD,split,flare,bars,mbK,mbZ,grain,ana;uniform vec4 shw[3];uniform mat4 rep;uniform vec2 sun,px;uniform vec3 sunC,shT,hiT;` + VOL + `
      vec3 aces(vec3 v){v=mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777)*v;vec3 a=v*(v+.0245786)-.000090537,b=v*(.983729*v+.4329510)+.238081;v=a/b;return clamp(mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602)*v,0.,1.);}
      vec3 S(vec2 v){vec3 c=texture2D(t,v).rgb;c=(c.r+c.g+c.b>=0.&&c.r+c.g+c.b<1e4)?c:texture2D(b,v).rgb;if(useD>.5){vec4 d=texture2D(dofT,v);c=mix(c,d.rgb,smoothstep(.04,.3,d.a));}return c;}
      void main(){vec2 uu=u;{float asp=px.y/px.x;for(int i=0;i<3;i++){vec4 w=shw[i];if(w.w>.0001){vec2 d=(u-w.xy)*vec2(asp,1.);float l=length(d),th=max(w.z*.16,.012),x=(l-w.z)/th;float f=exp(-x*x)*w.w;uu-=d/max(l,1e-4)/vec2(asp,1.)*f;}}}vec2 c=uu-.5;float r2=dot(c,c);vec3 col;
        vec2 mv=vec2(0.);if(mbK>.001){float z=texture2D(dt,uu).r;if(ld(z)>mbZ){vec4 p=rep*vec4(vec3(uu,z)*2.-1.,1.);mv=(uu-(p.xy/p.w*.5+.5))*mbK;float l=length(mv);mv*=min(l,.055)/max(l,1e-5);}}
        if(dot(mv,mv)>1.2e-6){col=S(uu);float w=1.,j=fract(52.98*fract(dot(gl_FragCoord.xy,vec2(.0671,.00584))))-.5;for(int i=0;i<10;i++){float f=(float(i)+.5+j)/10.-.5;vec2 v=uu+mv*f;float a=ld(texture2D(dt,v).r)>mbZ?1.:0.;col+=S(v)*a;w+=a;}col/=w;}
        else if(blur>.002){col=vec3(0);float j=fract(52.98*fract(dot(gl_FragCoord.xy,vec2(.0671,.00584))));for(int i=0;i<8;i++){float f=(float(i)+j)/8.;col+=S(uu-c*f*blur*smoothstep(.02,.4,r2));}col/=8.;}
        else if(ca>.0005)col=vec3(S(uu-c*ca*r2).r,S(uu).g,S(uu+c*ca*r2).b);else col=S(uu);
        if(useAO>.5){float a=0.;a+=texture2D(ao,uu+px*vec2(1,1)).r+texture2D(ao,uu+px*vec2(-1,1)).r+texture2D(ao,uu+px*vec2(1,-1)).r+texture2D(ao,uu+px*vec2(-1,-1)).r+texture2D(ao,uu+px*vec2(3,0)).r+texture2D(ao,uu-px*vec2(3,0)).r+texture2D(ao,uu+px*vec2(0,3)).r+texture2D(ao,uu-px*vec2(0,3)).r;col*=mix(1.,a/8.,.9);}
        col=vol(col,uu);vec3 bl=texture2D(b,uu).rgb;col+=bl*bk;
        if(rays>.01&&useV<.5){vec2 d=(sun-uu)/14.;vec2 q=uu;vec3 s=vec3(0);float w=1.;for(int i=0;i<14;i++){q+=d;if(q.x>0.&&q.x<1.&&q.y>0.&&q.y<1.)s+=min(texture2D(b,q).rgb,vec3(.9))*w;w*=.9;}col+=s*sunC*rays*.022;}
        if(flare>.01){vec2 a=vec2(px.y/px.x,1.);float oc=0.;for(int i=0;i<5;i++){float g=float(i)*1.2566;vec3 q=texture2D(b,sun+vec2(cos(g),sin(g))*.004/a).rgb;oc+=smoothstep(1.2,5.,max(q.r,q.g));}oc*=.2*flare;if(oc>.01){vec2 s=(sun-.5)*a,p=c*a;float ed=smoothstep(.75,.35,max(abs(sun.x-.5),abs(sun.y-.5)));oc*=ed;
          for(int i=0;i<5;i++){float k=i==0?-.35:i==1?-.62:i==2?-1.05:i==3?.42:-1.5,r=i==0?.035:i==1?.09:i==2?.055:i==3?.022:.16;float d=length(p-s*k);vec3 h=i==0?vec3(1.,.55,.3):i==1?vec3(.35,.6,1.):i==2?vec3(1.,.8,.45):i==3?vec3(.5,1.,.8):vec3(.5,.45,1.);col+=h*sunC*oc*.05*smoothstep(r,r*.82,d)*(.35+.65*smoothstep(r*.55,r,d));}
          vec2 q=p-s;col+=sunC*vec3(.55,.7,1.)*oc*.10*exp(-abs(q.y)*90.)*exp(-abs(q.x)*2.2);}}
        if(ana>.001){vec3 s=vec3(0.);for(int i=1;i<9;i++){float f=float(i),o=f*f*.0042+f*.004;vec3 q=texture2D(b,uu+vec2(o,0.)).rgb+texture2D(b,uu-vec2(o,0.)).rgb;s+=max(q-vec3(1.6),vec3(0.))/(1.+f*.55);}col+=min(s,vec3(9.))*vec3(.62,.78,1.)*ana;}
        col*=ex;col=mix(col,col*vec3(1.35,.45,.4),hurt*smoothstep(.05,.5,r2));
        col*=1.-vig*smoothstep(.12,.75,r2);col=aces(col*1.15);
        float l=dot(col,vec3(.2126,.7152,.0722));col=mix(vec3(l),col,sat);col*=mix(vec3(1.),shT,(1.-l)*(1.-l)*split)*mix(vec3(1.),hiT,l*split);
        if(focus>.01)col=mix(col,mix(vec3(l),vec3(l)*vec3(.78,.96,1.08),.6),focus*.75);
        col=pow(max(col,vec3(0.)),vec3(1./2.2));col=mix(col,col*col*(3.-2.*col),.16);col+=(fract(sin(dot(gl_FragCoord.xy+time,vec2(12.9898,78.233)))*43758.5)-.5)*grain;
        if(bars>.01){float h=.5*min(1.,px.y/px.x/2.39);col*=1.-smoothstep(0.,px.y,abs(uu.y-.5)-mix(.5,h,bars));}gl_FragColor=vec4(col*fade,1.);}`,
      { ...vu, t: V(null), b: V(null), ao: V(null), dofT: V(null), ex: V(1), time: V(0), vig: V(.5), ca: V(0), blur: V(0), fade: V(1), bk: V(.075), hurt: V(0), focus: V(0), sat: V(1.1), useAO: V(0), useD: V(0), rays: V(0), sun: V(new THREE.Vector2(.5, .5)), px: V(new THREE.Vector2()), sunC: V(new THREE.Color(1, 1, 1)), split: V(1), flare: V(0), bars: V(0), mbK: V(0), mbZ: V(0), grain: V(.014), ana: V(0), rep: V(new THREE.Matrix4()), shw: V([0, 1, 2].map(() => new THREE.Vector4())), shT: V(new THREE.Color(.93, .96, 1.10)), hiT: V(new THREE.Color(1.03, 1, .95)) });
    // edges: smooth stair-steps left after the film curve, then a touch of sharpening and the grain
    if (q.bloom > 4) this.aaM = M(`varying vec2 u;uniform sampler2D t;uniform vec2 px;uniform float time,sh;float L(vec3 c){return dot(c,vec3(.299,.587,.114));}
      void main(){vec3 m=texture2D(t,u).rgb,a=texture2D(t,u+px*vec2(-1,-1)).rgb,b=texture2D(t,u+px*vec2(1,-1)).rgb,c=texture2D(t,u+px*vec2(-1,1)).rgb,d=texture2D(t,u+px*vec2(1,1)).rgb;float lm=L(m),la=L(a),lb=L(b),lc=L(c),ld=L(d),mn=min(lm,min(min(la,lb),min(lc,ld))),mx=max(lm,max(max(la,lb),max(lc,ld)));vec3 o;
        if(mx-mn>max(.035,mx*.13)){vec2 g=vec2((lc+ld)-(la+lb),(la+lc)-(lb+ld));float r=max((la+lb+lc+ld)*.03125,.0078);g=clamp(g/(min(abs(g.x),abs(g.y))+r),-8.,8.)*px;vec3 A=.5*(texture2D(t,u-g*.1667).rgb+texture2D(t,u+g*.1667).rgb),B=A*.5+.25*(texture2D(t,u-g*.5).rgb+texture2D(t,u+g*.5).rgb);float l=L(B);o=l<mn||l>mx?A:B;}
        else o=max(m+(m-(a+b+c+d)*.25)*sh,vec3(0.));
        o+=(fract(sin(dot(gl_FragCoord.xy+time,vec2(12.9898,78.233)))*43758.5)-.5)*.015;gl_FragColor=vec4(o,1.);}`, { t: V(null), px: V(new THREE.Vector2()), time: V(0), sh: V(.35) });
    this.pV = new THREE.Matrix4(); this.pP = new THREE.Matrix4(); this.cutPos = new THREE.Vector3();
    // eye adaptation: average log brightness of the frame, read back without stalling
    this.lumM = M(`varying vec2 u;uniform sampler2D t;void main(){float s=0.;for(int j=0;j<4;j++)for(int i=0;i<4;i++){vec3 c=texture2D(t,u+(vec2(i,j)-1.5)*vec2(.0156,.0277)).rgb;float l=dot(c,vec3(.25,.6,.15));l=(l>=0.&&l<1e4)?min(l,6.):.1;s+=log2(l+.004);}gl_FragColor=vec4(s/16.);}`, { t: V(null) }); this.lumRT = new THREE.WebGLRenderTarget(16, 9, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false }); this.lumB = new Uint16Array(16 * 9 * 4); this.avg = .2; this.lumN = 0;
    this.frame = 0; this.mist = .4;
  }
  setSize(w, h) {
    if (this.w === w && this.h === h) return; this.w = w; this.h = h; this.dispose(); const q = this.q;
    const o = { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
    this.rt = new THREE.WebGLRenderTarget(w, h, { ...o, samples: q.msaa });
    this.rt.depthTexture = new THREE.DepthTexture(w, h); this.rt.depthTexture.type = THREE.UnsignedIntType; if (q.ssao) this.aoRT = new THREE.WebGLRenderTarget(w >> 1, h >> 1, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false });
    if (q.vol) { const k = q.vol > 12 ? 3 : 4; this.vRT = new THREE.WebGLRenderTarget(Math.ceil(w / k), Math.ceil(h / k), { ...o, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); }
    this.mips = []; this.ups = []; let a = w, b = h;
    for (let i = 0; i < q.bloom; i++) { a = Math.max(2, a >> 1); b = Math.max(2, b >> 1); this.mips.push(new THREE.WebGLRenderTarget(a, b, { ...o, depthBuffer: false })); this.ups.push(new THREE.WebGLRenderTarget(a, b, { ...o, depthBuffer: false })); }
  }
  dispose() { [this.rt, this.aoRT, this.vRT, this.dRT, this.lRT, ...(this.mips || []), ...(this.ups || [])].forEach(x => x && x.dispose()); this.aoRT = this.vRT = this.dRT = this.lRT = null; }
  pass(m, rt) { this.quad.material = m; this.r.setRenderTarget(rt); this.r.render(this.scene, this.cam); }
  render(scene, camera, p) {
    const r = this.r, n = this.mips.length, u = this.vu; r.setRenderTarget(this.rt); r.clear(); r.render(scene, camera); this.frame = (this.frame + 1) % 8;
    u.dt.value = this.rt.depthTexture; u.nf.value.set(camera.near, camera.far); u.ivp.value.copy(camera.projectionMatrixInverse).premultiply(camera.matrixWorld); u.uCam.value.setFromMatrixPosition(camera.matrixWorld); u.useC.value = U.uDomePB.value.w > .5 && camera.position.y > 1150 ? 1 : 0;
    if (this.vRT && U.uSea.value < .5 && U.uSpace.value < .5) { this.mV.uniforms.frame.value = this.frame; this.mV.uniforms.uMistK.value = this.mist; this.mV.uniforms.uMistT.value = this.mistT || 0; this.pass(this.mV, this.vRT); u.vt.value = this.vRT.texture; u.vs.value.set(this.vRT.width, this.vRT.height); u.useV.value = 1; } else u.useV.value = 0;
    if (this.aoRT) { const a = this.ao.uniforms; a.d.value = this.rt.depthTexture; a.ip.value.copy(camera.projectionMatrixInverse); a.px.value.set(2 / this.w, 2 / this.h); this.pass(this.ao, this.aoRT); }
    const f = this.final.uniforms; if (p.dof > .01) { if (!this.dRT) this.dRT = new THREE.WebGLRenderTarget(this.w >> 1, this.h >> 1, { type: THREE.HalfFloatType, depthBuffer: false }); const d = this.dofM.uniforms; d.t.value = this.rt.texture; d.dt.value = this.rt.depthTexture; d.px.value.set(1 / this.h * this.h / this.w, 1 / this.h); d.px.value.multiplyScalar(this.h / 700); d.px.value.set(.0014 * this.h / this.w, .0014); d.fd.value = p.focusDist; d.ap.value = p.dof; this.pass(this.dofM, this.dRT); f.dofT.value = this.dRT.texture; f.useD.value = 1; } else f.useD.value = 0;
    let src = this.rt.texture, w = this.w, h = this.h;
    for (let i = 0; i < n; i++) { const d = this.down.uniforms; d.t.value = src; d.px.value.set(1 / w, 1 / h); d.th.value = i ? 0 : p.threshold ?? 1.15; this.pass(this.down, this.mips[i]); src = this.mips[i].texture; w = this.mips[i].width; h = this.mips[i].height; }
    for (let i = n - 2; i >= 0; i--) { const d = this.up.uniforms, s = i === n - 2 ? this.mips[n - 1] : this.ups[i + 1]; d.t.value = s.texture; d.b.value = this.mips[i].texture; d.px.value.set(1 / s.width, 1 / s.height); this.pass(this.up, this.ups[i]); }
    f.t.value = this.rt.texture; f.b.value = this.ups[0].texture; f.ao.value = this.aoRT?.texture ?? null; f.useAO.value = this.q.ssao; f.px.value.set(2 / this.w, 2 / this.h);
    for (const k in p) if (f[k]) { const v = f[k].value; if (v && v.copy) v.copy(p[k]); else f[k].value = p[k]; }
    // where was each pixel last frame? (film-style blur for a moving camera; skipped across cuts)
    { const M = f.rep.value, cut = this.cutPos.distanceTo(camera.position) > 14 || !this.seen; M.copy(camera.projectionMatrixInverse).premultiply(camera.matrixWorld).premultiply(this.pV).premultiply(this.pP); if (cut) f.mbK.value = 0; if (!p.still) { this.pV.copy(camera.matrixWorldInverse); this.pP.copy(camera.projectionMatrix); this.cutPos.copy(camera.position); this.seen = true; } }
    if (this.aaM) { if (!this.lRT) this.lRT = new THREE.WebGLRenderTarget(this.w, this.h, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false }); f.grain.value = .002; this.pass(this.final, this.lRT); const a = this.aaM.uniforms; a.t.value = this.lRT.texture; a.px.value.set(1 / this.w, 1 / this.h); a.time.value = p.time; this.pass(this.aaM, null); } else this.pass(this.final, null);
    if (!this.lumBusy && ++this.lumN % 10 === 1) { this.lumM.uniforms.t.value = this.rt.texture; this.pass(this.lumM, this.lumRT); r.setRenderTarget(null); this.lumBusy = true; r.readRenderTargetPixelsAsync(this.lumRT, 0, 0, 16, 9, this.lumB).then(() => { let s = 0, w = 0; for (let j = 0; j < 9; j++) for (let i = 0; i < 16; i++) { const k = 1 - .5 * Math.hypot((i - 7.5) / 8, (j - 4) / 4.5); s += THREE.DataUtils.fromHalfFloat(this.lumB[(j * 16 + i) * 4]) * k; w += k; } const v = 2 ** (s / w); if (v > 0 && v < 100) this.avg = v; }, () => { }).finally(() => { this.lumBusy = false; }); }
  }
}
