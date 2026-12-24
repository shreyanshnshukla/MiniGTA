// Film-style effects: fire, smoke and grit baked from our own 3D gas simulation into lit sprite sheets, flying window glass,
// and the shock waves that bend the picture as they pass.
import * as THREE from 'three';
import { rawMat, U } from '../render/atmos.js';
import { rand, clamp, TAU } from '../core/util.js';
// sheets hold 64 moments of one blast: opacity, heat, and how light from the front, right, left and top reaches each point
export const FLIP = { tBA: { value: null }, tBB: { value: null }, tGA: { value: null }, tGB: { value: null }, uFB: { value: 0 } };
export async function loadFlip(q, base = 'assets/fx/') {
  const one = async (n, size) => { const r = await fetch(base + n + '.webp'); if (!r.ok) throw new Error(n); const b = await r.blob(); let im; const o = { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }; try { im = await createImageBitmap(b, size ? { ...o, resizeWidth: size, resizeHeight: size, resizeQuality: 'medium' } : o); } catch { im = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = URL.createObjectURL(b); }); } const t = new THREE.Texture(im); t.flipY = false; t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t; };
  const s = q.bloom > 5 ? 0 : 1024; const [a, b, c, d] = await Promise.all([one('boom_a', s), one('boom_b', s), one('grit_a', q.bloom > 4 ? 0 : 512), one('grit_b', q.bloom > 4 ? 0 : 512)]); FLIP.tBA.value = a; FLIP.tBB.value = b; FLIP.tGA.value = c; FLIP.tGB.value = d; FLIP.uFB.value = 1;
}
export const flipReady = () => FLIP.uFB.value > 0;
export const FLIP_FRAG = /* glsl */`
  vec4 sheet(vec4 X,vec2 U_,vec3 L,vec3 tint,float al0,float ty,out float al){
    float k=clamp(X.w,0.,.9999)*63.,f0=floor(k),fr=k-f0,f1=min(f0+1.,63.);vec2 q=clamp(vec2(U_.x,-U_.y)*.5+.5,.012,.988);vec2 c0=vec2(mod(f0,8.),floor(f0*.125)),c1=vec2(mod(f1,8.),floor(f1*.125));vec3 A,B;
    if(ty<10.5){A=mix(texture2D(tBA,(c0+q)*.125).rgb,texture2D(tBA,(c1+q)*.125).rgb,fr);B=mix(texture2D(tBB,(c0+q)*.125).rgb,texture2D(tBB,(c1+q)*.125).rgb,fr);}
    else{A=mix(texture2D(tGA,(c0+q)*.125).rgb,texture2D(tGA,(c1+q)*.125).rgb,fr);B=mix(texture2D(tGB,(c0+q)*.125).rgb,texture2D(tGB,(c1+q)*.125).rgb,fr);}
    float gr_=vn(U_*31.+X.w*5.+c0*.7)*.6+vn(U_*67.+9.)*.4;al=A.r*al0;al=clamp(al*mix(1.,.45+1.05*gr_,ty<10.5?.30*(1.-A.r*.6):.62),0.,1.);vec3 P=max(L,0.),N=max(-L,0.);P*=P;N*=N;float s=B.r*P.x+B.g*N.x+B.b*P.y+A.b*.55*N.y+A.b*A.b*1.12*P.z+(exp(-A.r*3.2)*1.7+.07)*N.z;
    vec3 c=tint*(uSunCol*.34*s*vSh+uFogCol*(ty<10.5?.18+.95*(B.b*.6+A.b*.4):.08+1.0*(B.b*.6+A.b*.4)*(B.b*.6+A.b*.4))+.010)+tint*dynLights(vWP,normalize(cameraPosition-vWP))*.30*A.b;
    float e=ty<10.5?A.g*A.g*X.y:0.;vec3 fire=vec3(15.*pow(e,1.55),6.3*pow(e,2.2),1.5*pow(e,3.1))*al0;return vec4(applyFog(c,vWP)*al+fire,al);}`;
// Window glass: thin mirror-bright slivers that tumble, catch the sun, fall to the street and settle
export class Shards {
  constructor(scene, world, q) {
    const N = this.N = q.props > 200 ? 460 : q.bloom > 4 ? 240 : 120; this.world = world; this.o = Array.from({ length: N }, () => ({ on: 0 })); this.h = 0; const P = [], C = [], R = [], co = [[-.35, -.5], [.42, -.46], [.5, .34], [-.22, .55]], g = new THREE.BufferGeometry(); for (let i = 0; i < 4; i++) { const a = co[i], b = co[(i + 1) % 4]; P.push(0, 0, 0, ...a, 0, ...b, 0); C.push(-1, i, (i + 1) % 4); R.push(1, 0, 0); } g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aC', new THREE.Float32BufferAttribute(C, 1)); g.setAttribute('aR', new THREE.Float32BufferAttribute(R, 1));
    this.m = new THREE.InstancedMesh(g, rawMat({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      vert: /* glsl */`attribute float aC,aR;varying vec3 vWP,vN;varying float vR,vI;float hs(float p){return fract(sin(p*91.345)*47453.5453);}
        void main(){float id=float(gl_InstanceID);vI=hs(id*1.7+3.);vR=aR;vec2 p=position.xy;if(aC>-.5)p*=mix(.5,1.3,hs(id*3.1+aC*7.7));vec4 w=instanceMatrix*vec4(p,0.,1.);vWP=w.xyz;vN=normalize((instanceMatrix*vec4(0.,0.,1.,0.)).xyz);gl_Position=projectionMatrix*viewMatrix*w;}`,
      // clear when seen straight on, a mirror at a slant, with a cut edge that holds the light
      frag: /* glsl */`varying vec3 vWP,vN;varying float vR,vI;
        void main(){vec3 V=normalize(cameraPosition-vWP),N=normalize(vN);if(dot(N,V)<0.)N=-N;float nv=max(dot(N,V),0.),F=.05+.95*pow(1.-nv,4.2);vec3 R=reflect(-V,N);vec2 cs=cityShade(vWP,N);
          vec3 sk=skyAll(normalize(vec3(R.x,max(R.y,.015),R.z)))*mix(.16,1.,smoothstep(-.12,.16,R.y));float gl=pow(max(dot(R,uSunDir),0.),240.)*22.+pow(max(dot(R,uSunDir),0.),30.)*.35;
          float w=fwidth(vR),ed=smoothstep(.055+w*1.3,.0,vR);vec3 amb=uFogCol*.7+uSunCol*.07*cs.x+dynLights(vWP,N)*.25+uNight*.02;
          float a=clamp(.07+.05*vI+F*.62+ed*.42,0.,.94);vec3 c=sk*F*1.15+uSunCol*gl*cs.x*(.25+F*2.)+amb*vec3(.62,.92,.84)*(ed*.75+.05);
          vec3 f0=applyFog(vec3(0.),vWP),f1=applyFog(vec3(1.),vWP)-f0;gl_FragColor=vec4(min(c*f1+f0*a,vec3(90.)),a);}` }), N); this.m.frustumCulled = false; this.m.renderOrder = 940; const z = new THREE.Matrix4().makeScale(0, 0, 0); for (let i = 0; i < N; i++) this.m.setMatrixAt(i, z); scene.add(this.m); this.M = new THREE.Matrix4(); this.Q = new THREE.Quaternion(); this.E = new THREE.Euler(); this.V = new THREE.Vector3(); this.S = new THREE.Vector3(); this.live = 0; this.m.visible = false; }
  // w,h: size of the pane that broke. push: how hard. v: carried along with whatever broke it
  burst(p, n, w, h, k, push = 7, v = null, z = 1) { for (let i = 0; i < k; i++) { const o = this.o[this.h]; this.h = (this.h + 1) % this.N; const a = rand(-.5, .5) * w, b = rand(-.5, .5) * h, tx = -n.z, tz = n.x, s = (rand(.04, .16) + (Math.random() < .18 ? rand(.1, .34) : 0)) * z, sp = push * rand(.25, 1.2); o.on = 1; o.x = p.x + tx * a + n.x * .12; o.y = p.y + b; o.z = p.z + tz * a + n.z * .12; o.vx = n.x * sp + tx * rand(-1, 1) * push * .45 + (v ? v.x * rand(.1, .5) : 0); o.vz = n.z * sp + tz * rand(-1, 1) * push * .45 + (v ? v.z * rand(.1, .5) : 0); o.vy = n.y * sp + rand(-.2, .75) * push * .7 + (v ? v.y * rand(.05, .3) : 0); o.a = rand(TAU); o.b = rand(TAU); o.c = rand(TAU); o.wa = rand(-14, 14); o.wb = rand(-14, 14); o.wc = rand(-9, 9); o.sx = s * rand(.6, 1.3); o.sy = s * rand(.8, 1.9); o.t = 0; o.L = rand(5, 9); o.rest = 0; } this.live = 1; this.m.visible = true; }
  update(dt) { if (!this.live) return; let n = 0; for (let i = 0; i < this.N; i++) { const o = this.o[i]; if (!o.on) continue; n++; o.t += dt; if (o.t > o.L) { o.on = 0; this.M.makeScale(0, 0, 0); this.m.setMatrixAt(i, this.M); continue; } if (!o.rest) { const d = Math.exp(-.55 * dt); o.vx = o.vx * d + U.uWind.value.x * dt * .3; o.vy = o.vy * Math.exp(-.25 * dt) - 9.8 * dt * 1.35; o.vz *= d; o.x += o.vx * dt; o.y += o.vy * dt; o.z += o.vz * dt; o.a += o.wa * dt; o.b += o.wb * dt; o.c += o.wc * dt; if (o.vy < 0) { const g = this.world.ground(o.x, o.z, o.y + 1, 0) + .02; if (o.y < g) { if (g < -2.5) { o.t = o.L; continue; } o.y = g; if (Math.abs(o.vy) < 3) { o.rest = 1; o.a = Math.PI / 2; o.b = 0; } o.vy *= -.28; o.vx *= .5; o.vz *= .5; o.wa *= .5; o.wb *= .5; } } }
      const s = clamp((o.L - o.t) * 2); this.M.compose(this.V.set(o.x, o.y, o.z), this.Q.setFromEuler(this.E.set(o.a, o.b, o.c)), this.S.set(o.sx * s, o.sy * s, Math.max(.01, s))); this.m.setMatrixAt(i, this.M); } this.m.instanceMatrix.needsUpdate = true; if (!n) { this.live = 0; this.m.visible = false; } }
  clear() { const z = new THREE.Matrix4().makeScale(0, 0, 0); this.o.forEach((o, i) => { o.on = 0; this.m.setMatrixAt(i, z); }); this.m.instanceMatrix.needsUpdate = true; this.live = 0; this.m.visible = false; }
}
// Smoke trails: rockets, burning scraps, machines going down. Soft strips in one draw call, lit like round columns of smoke;
// noise eats their edges as they widen and drift, and the first metres still glow.
export class Trails {
  constructor(scene, q) {
    const K = this.K = q.bloom > 4 ? 30 : 14, M = this.M = 26, V = K * M * 2, g = new THREE.BufferGeometry(), ix = [], at = (n, s) => { const a = new THREE.BufferAttribute(new Float32Array(V * s), s); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, a); return a; };
    this.P = at('position', 3); this.A = at('aA', 4); this.C = at('aC', 4); this.S = at('aS', 3); for (let k = 0; k < K; k++) for (let m = 0; m < M - 1; m++) { const a = (k * M + m) * 2; ix.push(a, a + 1, a + 3, a, a + 3, a + 2); } g.setIndex(ix); g.setDrawRange(0, 0);
    this.t = []; // live trails; whoever started one keeps feeding it, and a cleared one is simply forgotten
    this.m = new THREE.Mesh(g, rawMat({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      vert: 'attribute vec4 aA,aC;attribute vec3 aS;varying vec4 vA,vC;varying vec3 vS,vWP;void main(){vA=aA;vC=aC;vS=aS;vWP=position;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}',
      frag: /* glsl */`varying vec4 vA,vC;varying vec3 vS,vWP;
        void main(){vec3 V=cameraPosition-vWP;float dc=length(V);V/=max(dc,.01);float s=vA.x,e=1.-abs(s),g=vA.w;
          float n=vn(vec2(vA.z*.62,s*1.2+vA.z*.13))*.5+vn(vec2(vA.z*1.7+3.,s*2.7-vA.z*.2))*.32+vn(vec2(vA.z*4.3,s*5.5))*.18;
          float d=smoothstep(.02,.62+.25*g,e+(n-.56)*(.55+1.1*g)),a=vA.y*d*smoothstep(1.2,6.,dc);if(a+vC.a<.003)discard;
          vec3 N=normalize(normalize(vS)*s+V*sqrt(max(1.-s*s,.04)));float l=.5+.5*dot(N,uSunDir);l*=l;vec2 cs=cityShade(vWP,vec3(0.,1.,0.));
          vec3 c=vC.rgb*(uSunCol*(.05+.30*l)*cs.x*(.55+.8*n)+uFogCol*(.55+.25*N.y+.35*n)+vec3(.075,.068,.078)*uNight*(.4+.8*n)+.010)+vC.rgb*dynLights(vWP,N)*.30;
          float h=vC.a*e*e*e*(.5+n)*smoothstep(1.2,6.,dc);gl_FragColor=vec4(applyFog(c,vWP)*a+vec3(1.,.46,.16)*h*2.4+vec3(.9,.62,.30)*h*h*2.2,a);}` })); this.m.frustumCulled = false; this.m.renderOrder = 958; this.m.visible = false; scene.add(this.m);
  }
  // w: width at the source, grow: metres gained as it ages, hot: how long the source glows, step: metres between joints
  start(o) { if (this.t.length >= this.K) return null; const t = { on: 1, live: 1, w: .1, grow: .8, life: 1.8, a: .8, hot: 1, cool: 20, c: [.5, .49, .47], step: 1, L: rand(300), p: [], ...o }; this.t.push(t); return t; }
  feed(t, x, y, z) { const h = t.p[0], d = h ? Math.hypot(x - h[0], y - h[1], z - h[2]) : 1e9; if (d > t.step) { if (h) t.L += d; t.p.unshift([x, y, z, 0, t.L]); if (t.p.length > this.M - 1) t.p.pop(); } t.h = [x, y, z, 0, t.L + (h && d <= t.step ? d : 0)]; }
  stop(t) { if (t) t.live = 0; }
  update(dt, eye) {
    let any = 0; const P = this.P.array, A = this.A.array, C = this.C.array, S = this.S.array, M = this.M, wx = U.uWind.value.x * dt * .5; let k = 0;
    if (this.t.some(t => !t.on)) this.t = this.t.filter(t => t.on); for (const t of this.t) { const q = t.p; for (const j of q) { j[3] += dt; j[0] += wx; j[1] += .4 * dt; } while (q.length && q[q.length - 1][3] > t.life) q.pop(); if (!t.live) { t.h = null; if (!q.length) { t.on = 0; continue; } }
      const J = t.h ? [t.h, ...q] : q, n = Math.min(J.length, M); if (n < 2) continue; let sx = 0, sy = 1, sz = 0;
      for (let m = 0; m < M; m++) { const j = J[Math.min(m, n - 1)], r = J[Math.min(m + 1, n - 1)], i = (k * M + m) * 2, dx = j[0] - r[0], dy = j[1] - r[1], dz = j[2] - r[2]; if (dx * dx + dy * dy + dz * dz > 1e-5) { const vx = eye.x - j[0], vy = eye.y - j[1], vz = eye.z - j[2], cx = dy * vz - dz * vy, cy = dz * vx - dx * vz, cz = dx * vy - dy * vx, l = Math.hypot(cx, cy, cz); if (l > 1e-4) { sx = cx / l; sy = cy / l; sz = cz / l; } }
        const g = Math.min(1, j[3] / t.life), w = t.w + t.grow * (1 - Math.exp(-j[3] * 1.7)), a = m >= n - 1 ? 0 : t.a * (1 - g) ** 1.25 * Math.min(1, (n - 1 - m) / 5), h = t.hot * Math.exp(-j[3] * t.cool) * Math.min(1, (n - 1 - m) / 3);
        for (let b = 0; b < 2; b++) { const o = i + b, d = b ? -1 : 1; P[o * 3] = j[0] + sx * w * d; P[o * 3 + 1] = j[1] + sy * w * d; P[o * 3 + 2] = j[2] + sz * w * d; S[o * 3] = sx; S[o * 3 + 1] = sy; S[o * 3 + 2] = sz; A[o * 4] = d; A[o * 4 + 1] = a; A[o * 4 + 2] = j[4]; A[o * 4 + 3] = g; C[o * 4] = t.c[0]; C[o * 4 + 1] = t.c[1]; C[o * 4 + 2] = t.c[2]; C[o * 4 + 3] = h; } }
      k++; any = 1; }
    this.m.visible = !!any; if (any) { this.m.geometry.setDrawRange(0, k * (M - 1) * 6); for (const a of [this.P, this.A, this.C, this.S]) { a.clearUpdateRanges(); a.addUpdateRange(0, k * M * 2 * a.itemSize); a.needsUpdate = true; } }
  }
  clear() { this.t = []; this.m.visible = false; }
}
// Shock fronts in the world, handed to the lens as circles that push the image outwards
export class Waves {
  constructor() { this.l = []; this.u = [0, 1, 2].map(() => new THREE.Vector4(0, 0, 0, 0)); this.v = new THREE.Vector3(); }
  add(p, R, life = .55, k = 1) { this.l.push({ x: p.x, y: p.y, z: p.z, R, life, t: 0, k }); if (this.l.length > 6) this.l.shift(); }
  update(dt) { for (const w of this.l) w.t += dt; this.l = this.l.filter(w => w.t < w.life); }
  project(cam) { const n = this.u; let i = 0; const f = 1 / Math.tan(cam.fov * Math.PI / 360); for (let j = this.l.length - 1; j >= 0 && i < 3; j--) { const w = this.l[j], v = this.v.set(w.x, w.y, w.z), d = v.distanceTo(cam.position), k = w.t / w.life; v.applyMatrix4(cam.matrixWorldInverse); if (v.z > -1) continue; const z = -v.z; v.applyMatrix4(cam.projectionMatrix); const r = w.R * (1 - (1 - k) ** 2.4) * f / z * .5; n[i++].set(v.x * .5 + .5, v.y * .5 + .5, r, w.k * (1 - k) ** 1.5 * .035 * clamp(60 / d, .15, 1) * clamp(d / (w.R * .8))); } while (i < 3) n[i++].w = 0; return n; }
}
