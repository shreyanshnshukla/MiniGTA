// Time of day: sun and moon, colour keyframes, the sky dome (atmosphere.js does the physics) and the image based
// light that everything reflects.
import * as THREE from 'three';
import { U, rawMat } from './atmos.js';
import { Atmosphere, SU } from './atmosphere.js';
import { clamp, lerp, smooth } from '../core/util.js';

const C = h => new THREE.Color(h);
// sun elevation°, light colour, light power, sky gain (stands in for the eye adapting), exposure, haze extinction ×1e-5, cloud tint, city glow
const K = [
  [-18, C('#a3a4f2'), .62, 0,    1.75, 5,  C('#dccbff'), C(.150, .078, .104)],
  [-11, C('#a3a4f2'), .55, 2600, 1.7,  5,  C('#cdbcff'), C(.140, .072, .098)],
  [-7,  C('#b0a6ea'), .3,  620,  1.6,  6.5,  C('#c6b4ff'), C(.10, .064, .070)],
  [-4,  C('#ff9a78'), .12, 170,  1.55, 9,  C('#c9b0ff'), C(.055, .036, .036)],
  [-1.5,C('#ff8f5e'), .7,  62,   1.5,  10, C('#cdb6ff'), C(.03, .02, .02)],
  [1.2, C('#ff9f63'), 2.5, 26,   1.42, 11, C('#d3c0ff'), C(.01, .008, .008)],
  [5,   C('#ffb06c'), 4.3, 15.5, 1.38, 11, C('#d8caff'), C(0, 0, 0)],
  [11,  C('#ffc891'), 5.0, 11,   1.34, 10, C('#e2dcff'), C(0, 0, 0)],
  [20,  C('#ffdfba'), 5.3, 8.6,  1.26, 9,  C('#f0f0ff'), C(0, 0, 0)],
  [40,  C('#fff0dc'), 5.5, 7.2,  1.16, 8,  C('#ffffff'), C(0, 0, 0)],
  [90,  C('#fff6ea'), 5.6, 6.6,  1.12, 8,  C('#ffffff'), C(0, 0, 0)],
];
const h2f = THREE.DataUtils.fromHalfFloat;
export class Sky {
  constructor(renderer, scene, q) {
    this.renderer = renderer; this.scene = scene; this.q = q; this.time = 17.6; this.speed = 1 / 60; this.cover = .45; this.gloom = 0; this.high = .75;
    this.sun = new THREE.Vector3(0, 1, 0); this.light = new THREE.DirectionalLight(0xffffff, 3); this.lightDir = new THREE.Vector3(0, 1, 0); this.exposure = 1; this.elev = 20; this.off = new THREE.Vector2(3.1, 7.7);
    scene.add(this.light, this.light.target);
    if (q.shadow) { const L = this.light; L.castShadow = true; L.shadow.mapSize.set(q.shadow, q.shadow); Object.assign(L.shadow.camera, { left: -70, right: 70, top: 70, bottom: -70, near: 1, far: 420 }); L.shadow.bias = -.0006; L.shadow.normalBias = .06; L.shadow.radius = 2; }
    this.atm = new Atmosphere(renderer, q); Object.assign(U, SU);
    const cu = this.cu = { uAlt: { value: .066 }, uSunT: { value: this.sun }, uStar: { value: 0 }, uEnv: { value: 0 }, uMoonDir: { value: new THREE.Vector3(0, 1, 0) }, uDisc: { value: new THREE.Vector3() } };
    this.mat = rawMat({
      uniforms: cu, side: THREE.DoubleSide, depthWrite: false, depthTest: true,
      vert: 'varying vec3 vD;void main(){vec4 q=inverse(projectionMatrix)*vec4(position.xy,1.,1.);vD=transpose(mat3(viewMatrix))*(q.xyz/q.w);gl_Position=vec4(position.xy,.999995,1.);}',
      frag: /* glsl */`varying vec3 vD;uniform float uStar,uEnv;uniform vec3 uSunT,uMoonDir,uDisc;
      uniform float uAlt;
      float h31(vec3 p){p=fract(p*.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);}float n3(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z);}
      float f3(vec3 p){float a=.5,s=0.;for(int i=0;i<6;i++){s+=a*n3(p);p=p.yzx*2.04+vec3(13.1,7.7,3.3);a*=.5;}return s;}
      vec3 starsAt(vec3 d){vec3 c=vec3(0.);for(int k=0;k<2;k++){vec3 q=d*(k<1?170.:330.),i=floor(q);float h=h31(i+float(k)*17.);if(h>.985){vec3 o=vec3(h31(i+3.),h31(i+5.),h31(i+9.));float r=length(q-i-.2-.6*o);c+=mix(vec3(.75,.85,1.),vec3(1.,.85,.68),h31(i+1.))*smoothstep(.16,.0,r)*pow((h-.985)/.015,3.)*(k<1?3.2:1.4);}}float mw=exp(-pow(dot(d,normalize(vec3(.4,.55,-.73)))*3.2,2.));return c*(1.+mw*2.)+vec3(.012,.012,.017)*mw*f3(d*7.);}
      // the planet from orbit: oceans, land, cloud, night-side cities and a thin band of air
      vec3 spaceCol(vec3 d){float R=1.,H=1.+uAlt;vec3 o=vec3(0.,H,0.);float b=dot(o,d),c=H*H-1.,q=b*b-c;vec3 S=uSunDir;vec3 L=vec3(1.,.96,.90);if(b<0.&&q>0.){float t=-b-sqrt(q);vec3 n=normalize(o+d*t);float w=uTime*.0016;vec3 m=vec3(n.x,n.y*cos(w)-n.z*sin(w),n.y*sin(w)+n.z*cos(w))+vec3(0.,0.,.0);float e=f3(m*4.6+4.1)+.34*(f3(m*17.+1.)-.5);float land=smoothstep(.505,.53,e);float lat=abs(m.y);vec3 g=mix(vec3(.050,.085,.024),vec3(.26,.19,.095),smoothstep(.42,.60,f3(m*13.+9.)));g=mix(g,vec3(.10,.085,.06),smoothstep(.58,.70,e));g=mix(g,vec3(.75),smoothstep(.80,.90,lat+.1*e));vec3 sea=mix(vec3(.004,.020,.052),vec3(.010,.075,.095),smoothstep(.45,.51,e));vec3 al=mix(sea,g,land);float dl=dot(n,S),day=smoothstep(-.10,.22,dl);vec3 hv=normalize(S-d);float sp=pow(max(dot(n,hv),0.),70.)*(1.-land)*1.1;
        vec3 cq=m*13.;cq+=.9*vec3(f3(m*8.+w*2.),f3(m.zxy*8.6),f3(m.yzx*7.7))*2.;float cl=smoothstep(.51,.67,f3(cq)+.22*(f3(m*64.)-.5));float csh=smoothstep(.51,.67,f3(cq+S*.10));vec3 c0=al*(1.-csh*.55)*max(dl,0.)*1.25*L+sp*L;c0=mix(c0,vec3(.92,.94,.97)*(max(dl,0.)*1.9+.015)*L*(.66+.6*(cl-csh*.45)),cl);float tw=exp(-pow(dl*9.,2.));c0+=vec3(1.,.38,.12)*tw*(.05+.16*cl);float ci=pow(n3(m*260.),5.)*smoothstep(.5,.72,n3(m*46.+3.))*land*(1.-cl*.85);c0+=vec3(1.,.66,.28)*ci*(1.-day)*5.5;float mu=max(dot(n,-d),0.),f=pow(1.-mu,3.2);c0=mix(c0,vec3(.20,.42,.95)*(day*1.05+.012),clamp(f*.74+.06*day,0.,.95));return c0;}
        vec3 c1=starsAt(d);float a=length(o-d*b)-1.;if(b>0.)a=uAlt;float k=exp(-max(a,0.)/.0085),k2=exp(-max(a,0.)/.0032);vec3 nn=normalize(o-d*min(b,0.));float day=smoothstep(-.22,.16,dot(nn,S));float sunf=pow(max(dot(d,S),0.),7.);c1*=1.-k;c1+=vec3(.10,.30,1.)*k*(day*.95+.01)+vec3(.55,.78,1.)*k2*day*.9+vec3(1.,.50,.16)*k*sunf*1.3*smoothstep(-.4,.0,dot(nn,S));float m=max(dot(d,S),0.);c1+=vec3(1.,.95,.86)*(smoothstep(.99984,.99992,m)*60.+pow(m,900.)*1.6+pow(m,60.)*.10);return c1;}
      void main(){vec3 d=normalize(vD);vec3 e=d;e.y=max(e.y,.0);
        float up_=uDomePB.w>.5?1.:step(.004,d.y);if(uDomePB.w>.5)e=d;vec4 k=cloudAt(e);
        if(uEnv<.5&&up_>.5&&abs(d.y)>.004){ // sharpen the panorama: cauliflower detail finer than its own pixels
          float ey=abs(e.y)+.12;vec2 g=vec2(vn(e.xz/ey*46.),vn(e.zx/ey*46.+9.))-.5+.5*(vec2(vn(e.xz/ey*105.),vn(e.zx/ey*105.+4.))-.5);float ed=k.a*(1.-k.a)*4.;vec3 r=normalize(e+vec3(g.x,(g.x-g.y)*.5,g.y)*.0085*(.25+ed));k=cloudAt(r);}
        vec3 c=skyClear(e);
        if(uStar>.01){vec3 q=d*240.;vec3 ip=floor(q);float h=h21(ip.xy+ip.z*37.);vec3 f=fract(q)-.5;float s=smoothstep(.11,.0,length(f))*step(.9905,h);c+=mix(vec3(1.,.86,.7),vec3(.8,.9,1.2),h21(ip.zy+3.))*s*uStar*(1.5+3.*step(.9985,h))*smoothstep(.03,.4,d.y)*(.65+.35*sin(uTime*3.+h*900.));
          float md=dot(d,uMoonDir);float mk=smoothstep(.99960,.99968,md);if(mk>0.){vec3 mx=normalize(cross(uMoonDir,vec3(0,1,0))),my=cross(mx,uMoonDir);vec2 mp=vec2(dot(d,mx),dot(d,my))*36.;float cr=fbm(mp*2.6+4.);float lim=sqrt(max(0.,1.-dot(mp,mp)));c+=vec3(1.,.97,.9)*mk*(.55+.75*smoothstep(.62,.36,cr))*(.55+.45*lim)*2.1*uStar;}c+=vec3(.34,.42,.62)*(pow(max(md,0.),420.)*.5+pow(max(md,0.),40.)*.05)*uStar;}
        float sd=dot(d,uSunT);if(sd>.9){float th=acos(min(sd,1.));float disc=smoothstep(.0062,.0052,th);c+=uDisc*(disc*(1.-uEnv*.7)*46.*(.55+.45*sqrt(max(0.,1.-th*th/3.4e-5)))+exp(-th*62.)*.62+exp(-th*16.)*.16);}
        c=c*k.a+k.rgb;
        float lo=smoothstep(.05,.0,d.y);vec3 hz=hazeCol(vec3(d.x,max(d.y,.004),d.z));c=mix(c,hz,lo*lo*.82);
        c+=vec3(.75,.8,1.)*uLightning*(.3+.7*(1.-k.a));
        if(d.y<0.){vec3 g=hazeCol(d);g=uEnv>.5?mix(g*.8,g*.34,smoothstep(0.,-.35,d.y)):g;c=uDomePB.w>.5?g*k.a+k.rgb:g;}
        if(uEnv<.5){if(uSea>.5)c=seaCol(d);else if(uSpace>=.999)c=spaceCol(d);else if(uSpace>.001){float up=smoothstep(-.02,.35,d.y);c=mix(c,c*vec3(.05,.07,.13)+starsAt(d)*uSpace,uSpace*(.35+.65*up));}}
        gl_FragColor=vec4(c,1.);}`
    });
    const tri = new THREE.BufferGeometry(); tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)); this.dome = new THREE.Mesh(tri, this.mat); this.dome.frustumCulled = false; this.dome.renderOrder = 900; scene.add(this.dome);
    this.pm = new THREE.PMREMGenerator(renderer);
    this.envScene = new THREE.Scene(); this.envDome = new THREE.Mesh(this.dome.geometry, this.mat.clone()); this.envDome.frustumCulled = false; this.envDome.renderOrder = -1;
    this.envDome.material.uniforms = { ...this.mat.uniforms, uEnv: { value: 1 } }; this.envScene.add(this.envDome);
    // rough skyline so polished metal reflects a city, not just empty sky
    this.envBox = new THREE.MeshBasicMaterial({ color: 0x222833 }); this.envWin = new THREE.MeshBasicMaterial({ color: 0xffc98a }); const g = new THREE.BoxGeometry(1, 1, 1);
    for (let i = 0; i < 26; i++) { const a = i / 26 * 6.283, h = 6 + ((i * 7919) % 23) * .8, m = new THREE.Mesh(g, this.envBox); m.position.set(Math.cos(a) * 60, h / 2 - 8, Math.sin(a) * 60); m.scale.set(7, h, 7); this.envScene.add(m);
      for (let k = 0; k < 2; k++) { const w = new THREE.Mesh(g, this.envWin); w.position.set(Math.cos(a + .03 * k) * 55, -4 + ((i * 31 + k * 17) % 10) * h / 14, Math.sin(a + .03 * k) * 55); w.scale.set(2.4, 1, 2.4); this.envScene.add(w); } }
    this.lastEnv = -99; this.age = 0; this.hb = new Uint16Array(64 * 64 * 4); this.sb = new Uint16Array(96 * 64 * 4); this.tiles = q.domeRate || 1; this.fresh = false;
  }
  key(e) {
    let i = 0; while (i < K.length - 2 && e > K[i + 1][0]) i++; const a = K[i], b = K[i + 1], t = clamp((e - a[0]) / (b[0] - a[0]));
    const g = a[3] > 0 && b[3] > 0 ? Math.exp(lerp(Math.log(a[3]), Math.log(b[3]), t)) : lerp(a[3], b[3], t);
    return { col: a[1].clone().lerp(b[1], t), p: lerp(a[2], b[2], t), gain: g, ex: lerp(a[4], b[4], t), haze: lerp(a[5], b[5], t) * 1e-5, tint: a[6].clone().lerp(b[6], t), glow: a[7].clone().lerp(b[7], t) };
  }
  update(dt, focus, force) {
    this.time = (this.time + dt * this.speed * (this.elev < -8 ? 1.7 : 1)) % 24;
    const a = (this.time - 6) / 12 * Math.PI, tilt = .52, g = this.gloom, A = this.atm, P = A.P;
    this.sun.set(Math.cos(a), Math.sin(a) * Math.cos(tilt), Math.sin(a) * Math.sin(tilt) + .12).normalize(); this.elev = Math.asin(this.sun.y) * 57.3;
    const s = this.key(this.elev), night = this.elev < -5.5, moon = this.cu.uMoonDir.value.set(-this.sun.x * .7, Math.max(.45, -this.sun.y), -this.sun.z + .25).normalize();
    this.lightDir.copy(night ? moon : this.sun); if (this.lightDir.y < .03) { this.lightDir.y = .03; this.lightDir.normalize(); }
    U.uSunDir.value.copy(this.lightDir);
    const pw = s.p * (1 - g * .92) * (night ? smooth(-5.5, -9, this.elev) : smooth(-4.5, -.6, this.elev));
    this.light.color.copy(s.col); this.light.intensity = pw; U.uSunCol.value.copy(s.col).multiplyScalar(pw); this.off.x += dt * .006; this.off.y += dt * .0026;
    // sky lookup tables
    P.uTurb.value = 1.35 + g * 1.2; P.uSunD.value.copy(this.sun); const dark = 1 - g * .62; P.uArt.value.set(smooth(16, 3, this.elev) * smooth(-9, -5, this.elev), smooth(-.5, -5.5, this.elev) * smooth(-13.5, -8, this.elev) * (1 - g * .5), smooth(-1.5, -6.5, this.elev) * (1 - g * .6)); P.uSunE.value.set(1, 1, 1).multiplyScalar(s.gain * dark);
    SU.uSunAz.value.set(this.sun.x, this.sun.z).normalize(); SU.uNightSky.value = smooth(-4, -14, this.elev) * (1 - g * .4) + g * .15; SU.uGlow.value.copy(s.glow);
    U.uNight.value = smooth(4, -6, this.elev + g * -3); U.uLamp.value = smooth(3, -4, this.elev - g * 5) * .55;
    this.cu.uStar.value = smooth(-5, -14, this.elev) * (1 - g); const vis = smooth(-1.2, 1.5, this.elev) * (1 - g); this.cu.uDisc.value.set(s.col.r, s.col.g * .96, s.col.b * .9).multiplyScalar(vis);
    const hz = A.hz, sk = smooth(-4, 1, this.elev) * smooth(34, 6, this.elev) * (1 - g * .9); hz.uSunK.value.set(s.col.r, s.col.g * .86, s.col.b * .7).multiplyScalar(.62 * sk); hz.uHz.value.set(Math.cos(this.elev / 57.3), Math.max(0, this.sun.y), 0); hz.uGl.value = U.uNight.value; hz.uDim.value = (1 - .25 * g) * lerp(1, .60, smooth(-4, -11, this.elev));
    U.uCloudP.value.set(lerp(this.cover, 1.08, g), this.off.x, this.off.y, (1 - U.uNight.value) * .8 * (1 - g) * smooth(-1, 6, this.elev)); A.clear(); this.hazeK = s.haze; U.uFogP.value.x = lerp(s.haze, 6e-4, g * .8) * (this.fogMul || 1);
    this.exposure = s.ex; this.ambient = 1;
    this.light.target.position.copy(focus); this.light.position.copy(focus).addScaledVector(this.lightDir, 220); this.dome.position.set(0, 0, 0);
    // clouds
    const o = () => { const c = s.col, low = smooth(9, 0, this.elev), e = night ? new THREE.Vector3(.5, .62, 1).multiplyScalar(.16 * smooth(-5.5, -10, this.elev)) : new THREE.Vector3(1, 1, 1).multiplyScalar(s.gain * dark * lerp(.62, .34, low)); void c; return { cover: lerp(this.cover, 1.08, g), gloom: g, dir: night ? moon : this.sun, energy: e, cam: focus, off: this.off, tint: s.tint, high: this.high * (1 - g) }; };
    this.age += dt; SU.uDomeF.value = Math.min(1, SU.uDomeF.value + dt * .55); A.C.uFlash.value = U.uLightning.value * .5;
    if (force) { A.full(o()); this.readback(true); this.bakeEnv(); this.age = 0; }
    else if (A.live) { if (A.step(this.tiles)) { this.fresh = true; this.readback(false); } }
    else if (SU.uDomeF.value >= 1) { if (this.fresh) { this.fresh = false; if (Math.abs(this.time - this.lastEnv) > .1 || this.age > 30) { this.bakeEnv(); this.age = 0; } } A.begin(o()); }
    this.scene.environmentIntensity = this.ambient;
  }
  // average colours for the parts of the game that want plain numbers (particles, water, HUD)
  readback(sync) {
    const A = this.atm, R = this.renderer, done = () => { const H = this.hb, S = this.sb, px = (b, w, x, y, o) => { const k = (y * w + x) * 4; return o.setRGB(h2f(b[k]), h2f(b[k + 1]), h2f(b[k + 2])); }; px(H, 64, 40, 33, U.uFogCol.value); px(H, 64, 1, 33, U.uFogSun.value); px(S, 96, 60, 6, U.uHor.value); px(S, 96, 60, 58, U.uZen.value); const n = SU.uNightSky.value; U.uHor.value.r += n * .06; U.uHor.value.g += n * .042; U.uHor.value.b += n * .072; U.uZen.value.r += n * .010; U.uZen.value.g += n * .010; U.uZen.value.b += n * .032; };
    if (sync) { R.readRenderTargetPixels(A.rtH, 0, 0, 64, 64, this.hb); R.readRenderTargetPixels(A.rtS, 0, 0, 96, 64, this.sb); done(); return; }
    if (this._rb) return; this._rb = true; Promise.all([R.readRenderTargetPixelsAsync(A.rtH, 0, 0, 64, 64, this.hb), R.readRenderTargetPixelsAsync(A.rtS, 0, 0, 96, 64, this.sb)]).then(done, () => { }).finally(() => { this._rb = false; });
  }
  bakeEnv() {
    this.lastEnv = this.time; this.envBox.color.copy(U.uFogCol.value).multiplyScalar(.4); this.envWin.color.set(0xffc98a).multiplyScalar(U.uNight.value * 2.2 + .02);
    const rt = this.pm.fromScene(this.envScene, .02, .1, 200); if (this.envRT) this.envRT.dispose(); this.envRT = rt; this.scene.environment = rt.texture;
  }
}
