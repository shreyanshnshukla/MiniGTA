// The three people in the story, close enough to camera to need everything: 25,000-vertex bodies, separate eyes, teeth,
// lashes and brows, eleven facial expressions blended live, posable fingers, and skin that lets a little light through.
// Built from MakeHuman's CC0 base with our own proportions, faces, clothes and colours.
import * as THREE from 'three';
import { JOINTS } from './rig.js';
import { patch } from '../render/atmos.js';
import { damp, clamp, lerp, rand } from '../core/util.js';
import { mocapFile, Performer } from './mocap.js';
import { unpack } from '../core/pack.js';
let DATA = null, loading = null, MO = null;
export function loadCast(base = 'assets/') {
  return loading ||= (async () => {
    const [buf, mo] = await Promise.all([unpack(base + 'cast.txt'), mocapFile(base)]); MO = mo; const dv = new DataView(buf); if (dv.getUint32(0, true) !== 0x31504541) throw new Error('cast file'); const jl = dv.getUint32(4, true), M = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, jl))), O = 8 + jl, A = (T, [o, n]) => new T(buf, O + o, n), out = {};
    const tex = async (u, srgb) => { const b = await createImageBitmap(await (await fetch(u)).blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }), t = new THREE.Texture(b); t.flipY = false; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.needsUpdate = true; return t; };
    for (const n in M.cast) {
      const c = M.cast[n], N = c.v, g = new THREE.BufferGeometry(), q = A(Uint16Array, c.pos), pos = new Float32Array(N * 3), pid = new Float32Array(N); for (let i = 0; i < N; i++) { for (let k = 0; k < 3; k++) pos[i * 3 + k] = q[i * 4 + k] / 65535 * M.sz[k] + M.lo[k]; pid[i] = q[i * 4 + 3]; }
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aPid', new THREE.BufferAttribute(pid, 1)); const n4 = A(Int8Array, c.nor), nor = new Float32Array(N * 3); for (let i = 0; i < N; i++) for (let k = 0; k < 3; k++) nor[i * 3 + k] = n4[i * 4 + k] / 127; g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.BufferAttribute(A(Uint16Array, c.uv), 2, true)); g.setAttribute('skinIndex', new THREE.BufferAttribute(A(Uint8Array, c.si), 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(A(Uint8Array, c.sw), 4, true)); g.setIndex(new THREE.BufferAttribute(A(Uint16Array, c.idx), 1));
      // how far each bit of scalp is from the first strands, so the hairline can be drawn as fine hair instead of an edge
      { const hr = new Float32Array(N).fill(1); if (n !== 'ines') { const S = .016, H = new Map(), ky = (x, y, z) => (Math.floor(x / S) + 64) * 40000 + (Math.floor(y / S) + 20) * 200 + Math.floor(z / S) + 64, y0 = new THREE.Vector3().fromArray(A(Float32Array, c.J), c.joints.indexOf('neck') * 3).y + .05; for (let i = 0; i < N; i++) if (pid[i] > 3.5 && pid[i] < 4.5) { const k = ky(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]); (H.get(k) || H.set(k, []).get(k)).push(i); }
        for (let i = 0; i < N; i++) { if (pid[i] > .5 || pos[i * 3 + 1] < y0) continue; const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2]; let b = .0011; for (let a = -2; a <= 2; a++) for (let e = -2; e <= 2; e++) for (let f = -2; f <= 2; f++) { const l = H.get(ky(x + a * S, y + e * S, z + f * S)); if (l) for (const j of l) { const q = (pos[j * 3] - x) ** 2 + (pos[j * 3 + 1] - y) ** 2 + (pos[j * 3 + 2] - z) ** 2; if (q < b) b = q; } } hr[i] = Math.max(0, Math.sqrt(b) - .0035); } } g.setAttribute('aHr', new THREE.BufferAttribute(hr, 1)); }
      const d = A(Int16Array, c.md); g.morphTargetsRelative = true; g.morphAttributes.position = c.morphs.map((m, k) => { const f = new Float32Array(N * 3), s = k * c.nm * 3; for (let i = 0; i < c.nm * 3; i++) f[i] = d[s + i] * c.ms; return new THREE.BufferAttribute(f, 3); });
      const [map, nm] = await Promise.all([tex(base + 'cast/' + n + '.webp', true), tex(base + 'cast/' + n + '_n.webp', false)]); const J = A(Float32Array, c.J), at = k => new THREE.Vector3().fromArray(J, c.joints.indexOf(k) * 3), W = at('handL'), F = at('foreL'); out[n] = { c, g, J, map, nm, under: !!c.under, bump: n === 'jun' ? .35 : 1.1, nk: at('neck'), wr: W, wd: W.clone().sub(F).normalize() };
    }
    return DATA = out;
  })();
}
export const castReady = () => !!DATA, castData = n => DATA[n];
const LOOK = { mira: { hair: [.020, .012, .009], suit: [.030, .042, .050], pipe: [.62, .27, .07] }, ines: { hair: [.010, .008, .008], suit: [.03, .03, .03], pipe: [.4, .4, .4] }, jun: { hl: .38, hair: [.011, .009, .008], suit: [.03, .03, .03], pipe: [.4, .4, .4] } };
function material(D, L, soft, H_) { // soft = second pass for fine hair, brows, lashes and the wet surface of the eye
  const m = new THREE.MeshStandardMaterial({ map: D.map, roughness: .6, side: THREE.DoubleSide, ...(soft ? { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor } : { alphaToCoverage: true }) }), v3 = a => `vec3(${a.map(x => x.toFixed(4)).join(',')})`;
  return patch(m, { studio: 'pSS>.5?vec3(.80,.40,.30)*clamp(dot(diffuseColor.rgb,vec3(1.1))+.12,0.,1.):pSS>.2?vec3(.44,.36,.26):vec3(.0)', key: 'cast' + v3(L.hair) + (D.under ? 'u' : '') + (soft ? 's' : ''), noFog: soft, fOut: soft ? 'if(vP>11.5)gl_FragColor.a=0.;else gl_FragColor.rgb*=gl_FragColor.a;' : '', uniforms: { uNM: { value: D.nm }, uNk: { value: D.nk }, uWr: { value: D.wr }, uWd: { value: D.wd }, uBump: { value: D.bump ?? 1.1 }, uHelm: H_[0], uGlove: H_[1] }, defines: (D.under ? '#define UNDER\n' : '') + (soft ? '#define SOFT\n' : ''), vPars: 'attribute float aPid,aHr;varying float vHr;flat varying float vP;varying vec3 vRP;uniform float uHelm;uniform vec3 uNk;', vBegin: 'vP=aPid;vHr=aHr;vRP=position;if(uHelm>0.&&uHelm<.5){vec3 position=vec3(position.x,position.y-(uNk.y-1.454),position.z);transformed.y-=uNk.y-1.454;float k_=uHelm/.45,zf_=mix(-.09,.235,k_);vec3 c_=vec3(0.,1.60,.0);float m_=min(1.,smoothstep(1.646,1.672,position.y)+smoothstep(.0,-.045,position.z)*smoothstep(1.49,1.56,position.y)+.62*smoothstep(1.536,1.512,position.y)*smoothstep(1.44,1.48,position.y));transformed=mix(transformed,c_+(transformed-c_)*.865,m_*smoothstep(zf_+.012,zf_-.02,position.z));transformed=mix(transformed,c_,smoothstep(-.095,-.125,position.z)*smoothstep(1.40,1.44,position.y)*min(k_*9.,1.));transformed.y+=uNk.y-1.454;}', fPars: 'flat varying float vP;varying float vHr;varying vec3 vRP;uniform sampler2D uNM;uniform vec3 uNk,uWr,uWd;uniform float uBump,uHelm,uGlove;float pR,pM,pSS;float gCol;vec3 pBase;\n#define lumA(u) dot(texture2D(map,u).rgb,vec3(.3,.55,.15))\n',
    fColor: /* glsl */`pR=.8;pM=0.;pSS=0.;vec3 tc=diffuseColor.rgb;float lm=dot(tc,vec3(.3,.55,.15)),a_=diffuseColor.a;
      float P_=vP;if(uHelm>.5&&(P_>3.5&&P_<8.5||P_>9.5||vRP.y>uNk.y+.03))discard;
      #ifndef UNDER
      if(uGlove>.5){if(P_<.5&&vRP.y<uNk.y+.03){float kn=.5+.5*sin(vRP.y*1500.+abs(vRP.x)*1100.);diffuseColor.rgb=vec3(.020,.022,.026)*(.65+.55*kn);pR=.80;P_=20.;}else if(P_>.5&&P_<2.5){float up=smoothstep(1.02,1.09,vRP.y);float tw=.5+.5*sin((vRP.y+vRP.x+vRP.z)*1700.);diffuseColor.rgb=mix(vec3(.060,.064,.074),vec3(.028,.031,.037),up)*(.35+1.5*lm/(lm+.22))*(.82+.25*tw);pR=.9;P_=21.;}}
      #endif
      #ifdef UNDER
      if(P_<.5||(P_>8.5&&P_<9.5)){float c=vRP.y-(uNk.y+.045-(vRP.z-uNk.z)*.42);vec3 h=vec3(abs(vRP.x),vRP.yz);float w=h.x<uWr.x*.62||uGlove>.5?-1.:dot(h-uWr,uWd)+.012;gCol=min(-c,-w);P_=max(c,w)<0.?9.:0.;}
      #endif
      if(P_>15.){}else if(P_<.5){pSS=1.;pR=.47+.1*vn(vMapUv*260.);diffuseColor.a=1.;vec2 mb_=abs(vMapUv-vec2(.7104,.7312))-vec2(.0237,.0181);float red=clamp((tc.r-tc.g*1.5)*2.2,0.,1.);pR=mix(pR,.34,red);
        float fr_=smoothstep(.024,.050,vRP.z+.35*(vRP.y-uNk.y-.15))*smoothstep(uNk.y+.070,uNk.y+.120,vRP.y);if(vHr<.034&&fr_>.01){float th=atan(vRP.x,vRP.y-uNk.y-.12),e_=vHr*${(1 / (L.hl || 1)).toFixed(3)}+.004*(vn(vec2(th*9.,1.))-.5)+.003*(vn(vec2(th*34.,4.))-.5);float p_=smoothstep(.0215,.0065,e_)*fr_,n_=.55*vn(vec2(th*300.,vHr*70.))+.45*vn(vec2(th*760.+5.,vHr*120.));float hm=smoothstep(1.-p_-.13,1.-p_+.13,n_+.04);hm=mix(hm,p_,smoothstep(.35,1.1,fwidth(th)*420.));hm=max(hm,smoothstep(.0095,.0065,e_)*fr_);diffuseColor.rgb=mix(diffuseColor.rgb,${v3(L.hair)}*(.30+.75*n_),hm*.985);diffuseColor.rgb*=1.-.13*smoothstep(.034,.016,e_)*fr_*(1.-hm);pR=mix(pR,.70,hm);pSS=1.-hm;}
        if(max(mb_.x,mb_.y)<0.){diffuseColor.rgb=min(diffuseColor.rgb,vec3(.075,.016,.012));pSS=0.;pR=.42;}} // the inside of the mouth is dark
      else if(P_<2.5){pR=.86;}else if(P_<3.5){pR=.5;diffuseColor.a=1.;
      #ifdef UNDER
      diffuseColor.rgb=vec3(.022,.025,.029)*(.55+lm*1.6);pR=.42;
      #endif
      }
      else if(P_<4.5){diffuseColor.rgb=${v3(L.hair)}*(.25+3.6*lm*lm+1.2*lm);pR=.74-.26*lm;}
      else if(P_<5.5){pR=.04;diffuseColor.a=1.;diffuseColor.rgb=pow(tc,vec3(1.08))*.86;}
      else if(P_<7.5){diffuseColor.rgb=${v3(L.hair)}*.6;}
      else if(P_<9.5){ // flight suit: ribbed technical cloth, darker panels, copper piping along the seams
        diffuseColor.a=1.;vec3 q=vRP;float rib=.5+.5*sin(q.y*900.);float ax=abs(q.x);float pan=smoothstep(.004,.0,abs(ax-(.060+.05*smoothstep(1.25,1.45,q.y)))-.0012)*step(q.y,1.5)*step(.98,q.y);float side=smoothstep(.0,.03,ax-.085)*step(.95,q.y)*step(q.y,1.36);
        vec3 b=${v3(L.suit)}*(.8+.35*rib);b=mix(b,b*.45,side);float hexa=smoothstep(.46,.5,max(abs(fract(q.y*48.)-.5),abs(fract((q.x+q.z)*48.+.5*step(.5,fract(q.y*24.)))-.5)));b=mix(b,b*1.5,hexa*side);float zip=smoothstep(.0022,.0012,ax)*step(0.,q.z)*step(1.0,q.y);float cuff=smoothstep(.006,.004,abs(q.y-1.0));
        float hem=smoothstep(.0075,.006,gCol);if(uHelm>.5){pan=zip=cuff=hem=0.;}diffuseColor.rgb=mix(b,${v3(L.pipe)}*(1.-.35*step(.5,fract(gCol*500.))*hem),max(max(pan,hem),max(zip*.7,cuff)));pR=mix(.62,.42,pan);pBase=diffuseColor.rgb;}
      else if(P_>11.5){diffuseColor=vec4(0.,0.,0.,1.);pR=.03;}
      else if(P_<10.5){pR=.30;pSS=.3;diffuseColor.a=1.;diffuseColor.rgb=mix(vec3(lm),tc,.35)*vec3(1.25,1.11,.90);}else {pR=.35;diffuseColor.a=1.;diffuseColor.rgb=vec3(.42,.12,.11);}
      #ifdef SOFT
      if(vP<11.5){diffuseColor.a=vP>5.5?a_*.9:smoothstep(.02,.75,a_);if(diffuseColor.a<.01)discard;}
      #else
      if((vP>3.5&&vP<4.5)||(vP>5.5&&vP<7.5)||(vP>.5&&vP<2.5)){float w_=fwidth(a_),c_=vP>5.5?.93:vP>3.5?.55:.38;diffuseColor.a=clamp((a_-c_)/max(w_,.02)+.5,0.,1.);if(diffuseColor.a<.02)discard;}else diffuseColor.a=1.;
      #endif`,
    fRough: 'roughnessFactor=pR;', fNormal: /* glsl */`if(!gl_FrontFacing)normal=-normal;if(!gl_FrontFacing&&vP>3.5&&vP<4.5)normal=normalize(vNormal);{vec3 q0=dFdx(-vViewPosition),q1=dFdy(-vViewPosition);vec2 s0=dFdx(vMapUv),s1=dFdy(vMapUv);vec3 S=cross(q1,normal),R1=cross(normal,q0);vec3 Tt=S*s0.x+R1*s1.x,Bt=S*s0.y+R1*s1.y;float mm=inversesqrt(max(max(dot(Tt,Tt),dot(Bt,Bt)),1e-14));
        if(vP>.5&&vP<2.5){vec3 tn=texture2D(uNM,(vMapUv-vec2(.5,0.))*vec2(2.,4.)).xyz*2.-1.;normal=normalize(Tt*mm*tn.x*1.2-Bt*mm*tn.y*1.2+normal*max(tn.z,.3));}
        else if(vP<.5){vec2 e=vec2(1./2048.,0.);float l0=lumA(vMapUv);vec2 b=vec2(lumA(vMapUv+e.xy)-l0,lumA(vMapUv+e.yx)-l0)/max(l0,.03);float n=smoothstep(3.2,.6,length(vViewPosition));vec2 po=vec2(vn(vMapUv*1500.)-.5,vn(vMapUv.yx*1500.+7.)-.5)*.10*n;b=clamp(b,-.22,.22);normal=normalize(normal-Tt*mm*(b.x*uBump+po.x)-Bt*mm*(b.y*uBump+po.y));}}`,
    fAO: /* glsl */`if(pSS>.5){vec3 wn=inverseTransformDirection(normal,viewMatrix);float d=dot(wn,uSunDir);reflectedLight.directDiffuse+=diffuseColor.rgb*vec3(.55,.13,.055)*uSunCol*cs_.x*.3183*max(0.,smoothstep(-.35,.25,d)-max(d,0.));float rim=pow(1.-max(dot(normal,geometryViewDir),0.),3.);reflectedLight.indirectDiffuse+=diffuseColor.rgb*vec3(.30,.10,.06)*rim*.35;}
      if(vP>4.5&&vP<5.5){reflectedLight.indirectDiffuse*=.8;}if(vP>3.5&&vP<4.5){reflectedLight.indirectSpecular*=.45;float k=dot(normalize(vNormal),normalize(vViewPosition));reflectedLight.indirectSpecular+=${v3(L.hair)}*6.*pow(max(0.,1.-abs(k-.55)*2.6),3.)*(uSunCol*.05*cs_.x+hazeCol(vec3(0.,.3,1.))*.22);}
      if(vP>9.5){reflectedLight.indirectDiffuse*=.4;reflectedLight.directDiffuse*=.35;}` });
}
const SRCJ = { hips: 'hips', spine: 'spineA', chest: 'chest', neck: 'neck', head: 'head', shL: 'armL', elL: 'foreL', wrL: 'handL', shR: 'armR', elR: 'foreR', wrR: 'handR', hipL: 'thighL', knL: 'shinL', anL: 'footL', hipR: 'thighR', knR: 'shinR', anR: 'footR' };
const VIS = { a: 'aa', e: 'ee', i: 'ee', y: 'ee', o: 'oo', u: 'oo', w: 'oo', m: 'mm', b: 'mm', p: 'mm', f: 'mm', v: 'mm', l: 'ee', r: 'oo', s: 'ee', t: 'ee', n: 'ee', d: 'ee', h: 'aa', k: 'aa', g: 'aa', c: 'ee', j: 'oo' };
export function buildHuman(o) {
  const key = o.key || o.name.split(' ')[0].toLowerCase(), D = DATA[key], mats = soft => material(D, L, soft, helm), c = D.c, idx = Object.fromEntries(c.joints.map((n, i) => [n, i])), H = n => new THREE.Vector3().fromArray(D.J, idx[n] * 3), root = new THREE.Group(), bones = {}, A = {}, V = THREE.Vector3;
  // turn the mesh's relaxed A-pose into the arms-down rest that every pose in anim.js is written for
  const dir = { armL: ['foreL', [.066, -.997, 0]], foreL: ['handL', [0, -.998, .05]], handL: ['f31L', [0, -.995, .09]], thighL: ['shinL', [.012, -1, .012]], shinL: ['footL', [0, -1, -.03]] }; for (const k in { ...dir }) dir[k.replace(/L$/, 'R')] = [dir[k][0].replace(/L$/, 'R'), [-dir[k][1][0], dir[k][1][1], dir[k][1][2]]];
  for (const n of c.joints) { const p = c.par[c.joints.indexOf(n)]; A[n] = new THREE.Quaternion(); if (dir[n]) A[n].setFromUnitVectors(H(dir[n][0]).sub(H(n)).normalize(), new V(...dir[n][1]).normalize()); else if (/^f\d/.test(n)) A[n].copy(A['hand' + n.slice(-1)]); const b = bones[n] = new THREE.Bone(); b.name = n; if (p) { b.position.copy(H(n).sub(H(p)).applyQuaternion(A[p])); bones[p].add(b); } else { b.position.copy(H(n)); root.add(b); } }
  const list = c.joints.map(n => bones[n]), inv = c.joints.map(n => new THREE.Matrix4().makeRotationFromQuaternion(A[n]).multiply(new THREE.Matrix4().makeTranslation(H(n).negate()))), L = LOOK[key] || LOOK[o.look || 'ines'], helm = [{ value: 0 }, { value: 0 }], mesh = new THREE.SkinnedMesh(D.g, [mats(false), mats(true)]); if (!D.g.groups.length) { D.g.addGroup(0, c.clear, 0); D.g.addGroup(c.soft, D.g.index.count - c.soft, 1); } mesh.frustumCulled = false; mesh.castShadow = mesh.receiveShadow = true; root.add(mesh); root.updateMatrixWorld(true); mesh.bind(new THREE.Skeleton(list, inv), new THREE.Matrix4()); mesh.morphTargetInfluences = c.morphs.map(() => 0);
  const J = {}; for (const n of JOINTS) J[n] = SRCJ[n] ? bones[SRCJ[n]] : new THREE.Group(); J.chest.add(J.back); J.back.add(J.wgL, J.wgR);
  const mi = Object.fromEntries(c.morphs.map((m, i) => [m, i])), W = mesh.morphTargetInfluences, face = { talk: 0, jaw: 0, blink: rand(1, 3), sm: 0, look: [0, 0], brow: 0, text: '', dur: 1 }, cur = { aa: 0, ee: 0, oo: 0, mm: 0, sm: 0, br: 0 }; let sx = 0, sy = 0, st = 0;
  const fr = [1, 2, 3, 4, 5].flatMap(f => [1, 2, 3].flatMap(k => ['L', 'R'].map(s => ({ b: bones[`f${f}${k}${s}`], f, k, s: s === 'L' ? 1 : -1 }))));
  const rig = { root, J, mesh, bones, meshes: [mesh], name: key, helm: helm[0], glove: helm[1], material: mats, rest: Object.fromEntries(JOINTS.map(n => [n, J[n].position.clone()])), pose: Object.fromEntries(JOINTS.map(n => [n, new V()])), feathers: [], face, grip: 0,
    tickFace(dt, t) {
      const f = face, on = f.talk > 0, w = { aa: 0, ee: 0, oo: 0, mm: 0 }; if (on) { const T = f.text || 'and so on we go', u = (1 - f.talk / Math.max(f.dur, .1)) * T.length, ch = T[Math.min(T.length - 1, Math.max(0, Math.floor(u)))]?.toLowerCase(), v = VIS[ch]; if (v) w[v] = v === 'mm' ? .9 : .62 + .3 * Math.sin(t * 9.1); }
      for (const k in w) cur[k] = damp(cur[k], w[k], k === 'mm' ? 26 : 17, dt); cur.sm = damp(cur.sm, f.sm, 4, dt); cur.br = damp(cur.br, f.brow, 5, dt); W[mi.aa] = cur.aa * .8; W[mi.ee] = cur.ee * .55; W[mi.oo] = cur.oo * .7; W[mi.mm] = cur.mm * .7; f.jaw = cur.aa * .8 + cur.ee * .3 + cur.oo * .3; W[mi.open] = 0; W[mi.smile] = clamp(cur.sm) * .85; W[mi.frown] = clamp(-cur.sm) * .6; W[mi.squint] = clamp(cur.sm) * .35 + clamp(-cur.br) * .3; W[mi.browup] = clamp(cur.br); W[mi.browdn] = clamp(-cur.br);
      f.blink -= dt; const cl = f.blink < .15 && f.blink > 0 ? Math.sin(f.blink / .15 * Math.PI) : 0; if (f.blink < 0) f.blink = rand(1.8, 5); W[mi.blink] = Math.max(cl, f.shut || 0); st -= dt; if (st < 0) { st = rand(.5, 2.2); sx = rand(-.09, .09); sy = rand(-.05, .05); }
      const ex = f.look[0] + sx, ey = f.look[1] + sy; for (const e of [bones.eyeL, bones.eyeR]) { e.rotation.y = damp(e.rotation.y, clamp(ex, -.6, .6), 22, dt); e.rotation.x = damp(e.rotation.x, clamp(-ey, -.4, .4), 22, dt); }
      // shoulders lift with the arms, forearms carry some of the twist, fingers relax or close
      for (const s of ['L', 'R']) { const q = s === 'L' ? 1 : -1, a = J['sh' + s].rotation, up = clamp(Math.abs(a.z) * .22 + Math.max(0, -a.x - 1.2) * .2, 0, .5); bones['clav' + s].rotation.z = damp(bones['clav' + s].rotation.z, q * up, 9, dt); } const G = rig.grip; for (const e of fr) { if (e.f === 1) { e.b.rotation.x = -.2 * G; continue; } const wv = Math.sin(t * 1.1 + e.f * .6) * .03, k = (G * [0, .85, 1.0, .7][e.k] + wv) ; e.b.rotation.z = -e.s * k; }
    } };
  rig.restInv = list.map(b => new THREE.Matrix4().copy(b.matrixWorld).invert()); rig.perf = new Performer(MO, rig, A, H); rig.play = (n, q) => rig.perf.play(n, q); void lerp; return rig;
}
