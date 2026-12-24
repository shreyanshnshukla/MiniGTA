// Sculpted armour: rigid plates modelled offline around the pilot's real body (see assets/suit), bound to her skeleton in one
// draw call. Vertices carry what they are made of, baked occlusion, and how worn the edge is; the shader does the metalwork.
import * as THREE from 'three';
import { patch, U } from '../render/atmos.js';
import { unpack } from '../core/pack.js';
const cache = {}; void U;
export function loadArmour(id, base = 'assets/', dir = 'suit/') {
  return cache[dir + id] ||= (async () => {
    const buf = await unpack(base + dir + id + '.txt'), dv = new DataView(buf); if (dv.getUint32(0, true) !== 0x31504541) throw new Error('suit file'); const jl = dv.getUint32(4, true), M = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, jl))), O = 8 + jl, A = (T, [o, n]) => new T(buf, O + o, n), und = (a, n) => { for (let k = 0; k < n; k++) for (let i = k + n; i < a.length; i += n) a[i] += a[i - n]; return a; };
    const n = M.v, P = und(A(Uint16Array, M.pos), 4), N8 = und(A(Uint8Array, M.nor), 4), N = new Int8Array(N8.buffer, N8.byteOffset, N8.length), X = und(A(Uint8Array, M.aux), 4), np = M.parts.length, right = new Int32Array(np).fill(-1); let tot = np; M.parts.forEach((p, i) => { if (p.y) right[i] = tot++; });
    let m = 0; for (let i = 0; i < n; i++) if (right[P[i * 4 + 3]] >= 0) m++; const V = n + m, pos = new Float32Array(V * 3), nor = new Int8Array(V * 4), aux = new Uint8Array(V * 4), sl = new Uint8Array(V * 4), pid = new Uint16Array(V), mir = new Int32Array(n).fill(-1); let w = n;
    for (let i = 0; i < n; i++) { const a = i * 4, b = i * 3; for (let k = 0; k < 3; k++) { pos[b + k] = P[a + k] / 65535 * M.sz[k] + M.lo[k]; nor[a + k] = N[a + k]; } for (let k = 0; k < 3; k++) aux[a + k] = X[a + k]; sl[a] = N[a + 3]; pid[i] = P[a + 3]; const r = right[P[a + 3]]; if (r >= 0) { mir[i] = w; const c = w * 4, d = w * 3; pos[d] = -pos[b]; pos[d + 1] = pos[b + 1]; pos[d + 2] = pos[b + 2]; nor[c] = -nor[a]; nor[c + 1] = nor[a + 1]; nor[c + 2] = nor[a + 2]; for (let k = 0; k < 3; k++) aux[c + k] = X[a + k]; sl[c] = sl[a]; pid[w] = r; w++; } }
    const lod = M.lod.map(l => { const d = A(Int32Array, l); let p = 0; const a = new Uint32Array(d.length); for (let i = 0; i < d.length; i++) a[i] = p += d[i]; const extra = []; for (let i = 0; i < a.length; i += 3) if (mir[a[i]] >= 0) extra.push(mir[a[i]], mir[a[i + 2]], mir[a[i + 1]]); const o = new Uint32Array(a.length + extra.length); o.set(a); o.set(extra, a.length); return o; });
    const parts = M.parts.map(p => ({ name: p.n, bone: p.b, slot: p.s, order: p.o, c: p.c, side: p.y ? 1 : 0 })); M.parts.forEach((p, i) => { if (right[i] >= 0) parts[right[i]] = { name: p.n, bone: p.b.replace(/L$/, 'R'), slot: p.s, order: p.o + .02, c: [-p.c[0], p.c[1], p.c[2]], side: -1 }; });
    return { pos, nor, aux, sl, pid, lod, parts, id };
  })();
}
// Levels of detail share one geometry: each keeps its own index on the graphics card, and shadows are cast by a lighter one.
function levels(mesh, g, lod) {
  const at = lod.map(() => null), get = k => at[k] ||= new THREE.BufferAttribute(lod[k], 1); let cur = 0;
  mesh.onBeforeShadow = () => { g.index = get(cur ? 2 : 1); }; mesh.onAfterShadow = () => { g.index = get(cur); };
  return k => { cur = Math.min(k, lod.length - 1); g.index = get(cur); }; }
const SLOT = { PRIM: 0, SEC: 1, ACC: 2, METAL: 3, RUBBER: 4, GLOW: 5, GLASS: 6, HEAT: 7, CARBON: 8, STEEL: 9 };
const QROT = 'vec3 qr_(vec4 q,vec3 v){return v+2.*cross(q.xyz,cross(q.xyz,v)+q.w*v);}';
// each part can be moved on its own during suit-up: texel 0 rotation, 1 offset + heat, 2 pivot + scale
const PART_V = 'uniform highp sampler2D uPT;uniform float uAsmOn;' + QROT + 'void part_(inout vec3 p,inout vec3 n,out float heat){heat=0.;if(uAsmOn>.5){int r=int(aPart+.5);vec4 a=texelFetch(uPT,ivec2(0,r),0),b=texelFetch(uPT,ivec2(1,r),0),c=texelFetch(uPT,ivec2(2,r),0);heat=b.w;if(c.w>5.)p+=n*b.x;else{p=c.xyz+qr_(a,(p-c.xyz)*c.w)+b.xyz;n=qr_(a,n);}}}';
export function armourMaterial(q, uni) {
  const hi = !!q.clearcoat, Mt = hi ? THREE.MeshPhysicalMaterial : THREE.MeshStandardMaterial, m = new Mt({ color: 0xffffff, roughness: .4, metalness: .5, side: hi ? THREE.DoubleSide : THREE.FrontSide, shadowSide: THREE.BackSide, ...(hi ? { clearcoat: 1, clearcoatRoughness: .07 } : {}) });
  return patch(m, { studio: 'vec3(0.)', key: 'armour' + (hi ? 'h' : ''), uniforms: uni, defines: hi ? '#define HI' : '', vPars: 'attribute float aPart;attribute vec4 aSl;attribute vec4 aAx;varying vec4 vAx;flat varying float vSl;varying vec3 vRP,vRN;varying float vHeat;varying vec2 vRv;' + PART_V, vNormal: 'vec3 pp_=position;vRN=objectNormal;part_(pp_,objectNormal,vHeat);vRv=vec2(2.,0.);if(uAsmOn>.5){int r_=int(aPart+.5);vec4 c_=texelFetch(uPT,ivec2(2,r_),0);if(c_.w>5.){vec4 a_=texelFetch(uPT,ivec2(0,r_),0);vRv=vec2((c_.w-10.)*1.12,max(((a_.z>.5?position.z:position.y)-a_.x)/max(a_.y-a_.x,.001),0.));}}', vBegin: 'transformed=pp_;vRP=position;vAx=aAx;vSl=aSl.x;',
    fPars: /* glsl */`varying vec4 vAx;flat varying float vSl;varying vec3 vRP,vRN;varying float vHeat;varying vec2 vRv;uniform vec3 uSPrim,uSSec,uSAcc,uSGlow,uSVis;uniform vec4 uFin;uniform float uPow,uHurt,uLid,uThr;float pR,pM,pCC,pAO,pWear;vec3 pE;
      vec2 plane_(vec3 p,vec3 n){n=abs(n);return n.x>n.y&&n.x>n.z?p.zy:n.y>n.z?p.xz:p.xy;}
      float hair_(vec2 q,float a,float d){float c=cos(a),s=sin(a);q=vec2(c*q.x+s*q.y,c*q.y-s*q.x);q.x*=520.;q.y*=11.;q.y+=vn(vec2(floor(q.x*.2),2.))*40.;float v=vn(q);return smoothstep(d,d+.05,v);}`,
    fColor: /* glsl */`float knit_=0.;if(vRv.x<1.1){float m_=vRv.y*.72+vn(vRP.xy*vec2(130.,95.)+vRP.z*110.)*.28;if(m_>vRv.x)discard;knit_=smoothstep(.10,.0,vRv.x-m_);}
      {float s=vSl;vec2 q=plane_(vRP,vRN);pAO=vAx.x;float cav=vAx.z;float n1=vn(q*170.),n2=vn(q*620.),n3=fbm(q*18.);float dist=length(vViewPosition);float near=smoothstep(3.6,1.1,dist);
      pWear=smoothstep(.60,.84,vAx.y+(n1*.55+n2*.45-.5)*.5+(n3-.5)*.42);float grime=clamp(cav*1.1+(1.-pAO)*.75-.12,0.,1.)*(.55+.6*n3);float smud=fbm(q*9.+4.);
      vec3 c;pE=vec3(0.);pCC=0.;vec3 bare=vec3(.50,.49,.47);
      if(s<.5||(s>1.5&&s<2.5)){ // painted ceramic and anodised accents
        bool ac=s>1.5;c=ac?uSAcc:uSPrim;c*=.94+.12*n3;pM=ac?.88:uFin.y;pR=ac?.27:uFin.x;pCC=ac?.75:uFin.z;pR+=(smud-.5)*.16;
        #ifdef HI
        if(near>.01){float sc=hair_(q,.5,.93)+hair_(q,2.1,.94)*.8+hair_(q,1.2,.955);sc*=near*smoothstep(.42,.66,vn(q*24.));c=mix(c,c*1.25+.03,clamp(sc,0.,1.)*.55);pR+=sc*.22;pCC*=1.-min(sc,1.)*.5;}
        #endif
        float w=pWear*uFin.w;c=mix(c,vec3(.10,.095,.09),smoothstep(.05,.35,w)*.45);c=mix(c,bare,smoothstep(.35,.8,w));pM=mix(pM,1.,smoothstep(.35,.8,w));pR=mix(pR,.34,w);pCC*=1.-smoothstep(.2,.6,w);
      }else if(s<1.5){c=(uSSec*3.2+.045)*(.85+.3*n3);pM=.92;pR=.33+(smud-.5)*.2;pCC=.35;c=mix(c,bare*.8,smoothstep(.35,.9,pWear)*.75*uFin.w);
        #ifdef HI
        if(near>.01){float sc=hair_(q,.9,.93)+hair_(q,2.6,.94);c+=sc*near*.05;pR+=sc*near*.1;}
        #endif
      }else if(s<3.5){float br=vn(vec2(q.x*30.,q.y*1400.))*.6+vn(vec2(q.x*60.,q.y*2600.))*.4;c=vec3(.52,.505,.48)*(.8+.3*br);pM=1.;pR=.24+.16*br+.1*smud;}
      else if(s<4.5){c=vec3(.018,.019,.021)*(.8+.5*n2);pM=0.;pR=.68+.2*(n1-.5);c=mix(c,vec3(.05),pWear*.6);}
      else if(s<5.5){c=vec3(.03);pM=0.;pR=.3;pE=uSGlow*uPow*(3.2+1.2*smoothstep(.2,.8,pAO));}
      else if(s<6.5){c=uSVis*.5;pM=.25;pR=.045;pCC=1.;float sl=.5+.5*sin(vRP.y*2400.);float sw=smoothstep(.02,.0,abs(vRP.y-mix(1.54,1.70,uLid)));pE=uSGlow*(.055+.05*sl)*uPow*uLid+uSGlow*sw*uPow*step(.001,uLid)*step(uLid,.999)*2.6;}
      else if(s<7.5){float t=clamp(vAx.y*1.4+n3*.25,0.,1.);c=mix(vec3(.30,.27,.25),mix(vec3(.42,.28,.13),vec3(.16,.17,.36),smoothstep(.35,.8,t)),.75);pM=1.;pR=.32+.15*n1;pE=uSGlow*uThr*(1.-pAO)*4.5+uSGlow*uThr*.25;}
      else if(s<8.5){vec2 w=q*330.;vec2 f=fract(w);float ch=mod(floor(w.x)+floor(w.y),2.);float tw=ch>.5?abs(f.x-.5):abs(f.y-.5);c=vec3(.030,.032,.036)*(ch>.5?1.5:.75)*(1.15-tw*.8);float far=smoothstep(.5,.2,fwidth(w.x)+fwidth(w.y));c=mix(vec3(.036),c,far);pM=.35;pR=.34;pCC=1.;}
      else if(s<9.5){c=vec3(.66,.655,.64);pM=1.;pR=.10+.12*smud;}
      else if(s<10.5){vec2 w=q*vec2(620.,620.);float f1_=smoothstep(.6,.1,fwidth(w.x)+fwidth(w.y));float wv_=.5+.5*sin(w.x*3.14159)*sin(w.y*3.14159);c=uSAcc*(.62+.25*n3)*mix(.82,.55+.62*wv_,f1_);c=mix(c,vec3(.10,.085,.07),clamp(pWear*.5+(1.-pAO)*.4,0.,.7));pM=0.;pR=.86;pCC=0.;}
      else{vec2 w=q*520.;float f1_=smoothstep(.6,.1,fwidth(w.x)+fwidth(w.y));float tw_=.5+.5*sin((w.x+w.y)*3.14159);c=mix(uSPrim,vec3(dot(uSPrim,vec3(.33))),.25)*(.55+.35*n3)*mix(.85,.62+.5*tw_,f1_);c=mix(c,c*1.7+.02,smoothstep(.35,.9,pWear)*.6);pM=0.;pR=.92;pCC=0.;}
      if(s<4.5||s>7.5&&s<9.7){c=mix(c,vec3(.055,.045,.036),grime*.62);pR=mix(pR,.86,grime*.6);pCC*=1.-grime*.7;pM*=1.-grime*.5;}
      if(uHurt>.01){float b=smoothstep(1.-uHurt,1.35-uHurt,n3*.7+vn(q*30.)*.5);c=mix(c,vec3(.02),b*.8);pR=mix(pR,.9,b);pCC*=1.-b;}
      diffuseColor.rgb=c;}`,
    fRough: 'roughnessFactor=clamp(pR+uWet*-.1,.035,1.);', fNormal: /* glsl */`metalnessFactor=pM;
      #ifdef HI
      {float dn=length(vViewPosition);float k=smoothstep(2.6,.7,dn);if(k>.01&&vSl<4.5){vec2 q=plane_(vRP,vRN)*(vSl>3.5?900.:420.);float e=.6;float a=vn(q),b=vn(q+vec2(e,0.)),c=vn(q+vec2(0.,e));float amp=vSl>3.5?.5:.026;vec3 g=vec3(a-b,a-c,0.)*amp*k;normal=normalize(normal+g);}}
      #endif`,
    fMat: hi ? 'material.clearcoat*=pCC;' : '', fEmis: 'totalEmissiveRadiance+=pE+vec3(1.,.42,.12)*knit_*knit_*3.2;if(vHeat>.01){float ed_=smoothstep(.42,.92,vAx.y+(vn(vRP.xy*420.)-.5)*.2),h_=vHeat*vHeat;totalEmissiveRadiance+=mix(vec3(1.,.13,.015),vec3(1.,.56,.22),h_)*h_*(ed_*2.6+.025);}',
    fAO: 'float ds_=mix(1.,pAO,.45);reflectedLight.directDiffuse*=ds_;reflectedLight.directSpecular*=mix(ds_,1.,.3);reflectedLight.indirectDiffuse*=pAO;{float nv=max(dot(normal,geometryViewDir),0.);float so=clamp(pow(nv+pAO,exp2(-16.*roughnessFactor-1.))-1.+pAO,0.,1.);reflectedLight.indirectSpecular*=so;' + (hi ? 'clearcoatSpecularIndirect*=so;' : '') + '}' });
}
export const FIN = { gloss: [.24, .55, 1, .45], satin: [.30, .50, .85, .5], matte: [.68, .25, .05, .8], brushed: [.36, .95, .2, .8] };
// skel: the pilot's skeleton (bones at rest in an upright, arms-down pose)
export const armourUniforms = () => ({ uSPrim: { value: new THREE.Color() }, uSSec: { value: new THREE.Color() }, uSAcc: { value: new THREE.Color() }, uSGlow: { value: new THREE.Color() }, uSVis: { value: new THREE.Color() }, uFin: { value: new THREE.Vector4() }, uPow: { value: 1 }, uHurt: { value: 0 }, uLid: { value: 1 }, uThr: { value: 0 }, uAsmOn: { value: 0 }, uPT: { value: null } });
export const paintUniforms = (uni, c) => { uni.uSPrim.value.set(c.prim); uni.uSSec.value.set(c.sec); uni.uSAcc.value.set(c.acc); uni.uSGlow.value.set(c.glow); uni.uSVis.value.set(c.visor || '#0a0c10'); uni.uFin.value.set(...(FIN[c.finish] || FIN.satin)); };
export function buildArmour(D, q, rig) {
  const uni = { uSPrim: { value: new THREE.Color() }, uSSec: { value: new THREE.Color() }, uSAcc: { value: new THREE.Color() }, uSGlow: { value: new THREE.Color() }, uSVis: { value: new THREE.Color() }, uFin: { value: new THREE.Vector4() }, uPow: { value: 1 }, uHurt: { value: 0 }, uLid: { value: 1 }, uThr: { value: 0 }, uAsmOn: { value: 0 }, uPT: { value: null } }, np = D.parts.length, pt = new Float32Array(np * 12), tex = new THREE.DataTexture(pt, 3, np, THREE.RGBAFormat, THREE.FloatType); uni.uPT.value = tex; D.parts.forEach((p, i) => pt.set([0, 0, 0, 1, 0, 0, 0, 0, ...p.c, 1], i * 12)); tex.needsUpdate = true;
  const g = new THREE.BufferGeometry(), n = D.pid.length, list = rig.mesh.skeleton.bones, ix = Object.fromEntries(list.map((b, i) => [b.name, i])), host = D.host || D; if (!host.at) { const si = new Uint8Array(n * 4), sw = new Uint8Array(n * 4), pf = new Float32Array(n); for (let i = 0; i < n; i++) { const b = ix[D.parts[D.pid[i]].bone]; si[i * 4] = b ?? 0; sw[i * 4] = 255; pf[i] = D.pid[i]; } host.at = { position: new THREE.BufferAttribute(D.pos, 3), normal: new THREE.BufferAttribute(D.nor, 4, true), aAx: new THREE.BufferAttribute(D.aux, 4, true), aSl: new THREE.BufferAttribute(D.sl, 4), aPart: new THREE.BufferAttribute(pf, 1), skinIndex: new THREE.BufferAttribute(si, 4), skinWeight: new THREE.BufferAttribute(sw, 4, true) }; }
  for (const k in host.at) g.setAttribute(k, host.at[k]); 
  const mat = armourMaterial(q, uni), mesh = new THREE.SkinnedMesh(g, mat); mesh.frustumCulled = false; mesh.castShadow = true; mesh.receiveShadow = true; mesh.bind(new THREE.Skeleton(list, rig.restInv), new THREE.Matrix4());
  // which plates wrap right around a limb (they knit into place) and which way the others come in from
  { const M4 = new THREE.Matrix4(), rest = list.map((b, i) => { M4.copy(rig.restInv[i]).invert(); return [M4.elements[12], M4.elements[13], M4.elements[14]]; }), kid = list.map(b => { const c = b.children.find(o => o.isBone && ix[o.name] !== undefined); return c ? rest[ix[c.name]] : null; }), B = D.parts.map(() => ({ y0: 9, y1: -9, bins: 0 })); if (!D.parts[0].dir) { for (let i = 0; i < n; i++) { const o = B[D.pid[i]], y = D.pos[i * 3 + 1]; if (y < o.y0) o.y0 = y; if (y > o.y1) o.y1 = y; } D.parts.forEach((p, k) => { const j = ix[p.bone] ?? 0, a = rest[j], c = kid[j], at = y => { if (!c || Math.abs(c[1] - a[1]) < .05) return [a[0], a[2]]; const t = Math.min(1.1, Math.max(-.1, (y - a[1]) / (c[1] - a[1]))); return [a[0] + (c[0] - a[0]) * t, a[2] + (c[2] - a[2]) * t]; }; const o = B[k]; o.at = at; const m = at(p.c[1]); p.dir = [p.c[0] - m[0], p.c[2] - m[1]]; p.y0 = o.y0; p.y1 = o.y1; if (p.name === 'h_shell') { p.y0 = -.07; p.y1 = .19; p.zk = 1; } }); for (let i = 0; i < n; i++) { const o = B[D.pid[i]], m = o.at(D.pos[i * 3 + 1]), an = Math.atan2(D.pos[i * 3] - m[0], D.pos[i * 3 + 2] - m[1]); o.bins |= 1 << Math.min(15, Math.floor((an + Math.PI) / (Math.PI * 2) * 16)); } D.parts.forEach((p, k) => { let c = 0; for (let b = 0; b < 16; b++) c += B[k].bins >> b & 1; p.wrap = p.name === 'h_shell' || c >= 12 && !/head|hand|foot|toe|thumb|index|mid|ring|pink|fing/i.test(p.bone); }); } }
  const dm = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }); dm.onBeforeCompile = s => { Object.assign(s.uniforms, { uPT: uni.uPT, uAsmOn: uni.uAsmOn }); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aPart;' + PART_V).replace('#include <begin_vertex>', 'vec3 transformed=position;vec3 n_=vec3(0.,1.,0.);float h_;part_(transformed,n_,h_);'); }; dm.customProgramCacheKey = () => 'armourDepth'; mesh.customDepthMaterial = dm; const setLod = levels(mesh, g, D.lod); setLod(1);
  return { mesh, uni, tex, pt, parts: D.parts, paint(c) { uni.uSPrim.value.set(c.prim); uni.uSSec.value.set(c.sec); uni.uSAcc.value.set(c.acc); uni.uSGlow.value.set(c.glow); uni.uSVis.value.set(c.visor || '#0a0c10'); uni.uFin.value.set(...(FIN[c.finish] || FIN.satin)); }, setLod };
}
void SLOT;
// Rigid sculpted parts copied onto any set of bones: inst = [{ b: bone index, f: name of the part group, s: side, sc: scale }]
export function instParts(D, q, uni, bones, inst) {
  const range = D.parts.map(() => [1e9, 0]); D.pid.forEach((p, i) => { const r = range[p]; r[0] = Math.min(r[0], i); r[1]++; });
  // copy each part once per place it is used
  let nv = 0; const jobs = []; for (const I of inst) D.parts.forEach((p, k) => { if (p.bone === I.f && (p.side === I.s || I.s === 0)) { jobs.push({ I, k, v: nv }); nv += range[k][1]; } }); const pos = new Float32Array(nv * 3), nor = new Int8Array(nv * 4), aux = new Uint8Array(nv * 4), sl = new Uint8Array(nv * 4), pf = new Float32Array(nv), si = new Uint8Array(nv * 4), sw = new Uint8Array(nv * 4), byPart = D.lod.map(l => { const o = D.parts.map(() => []); for (let i = 0; i < l.length; i += 3) o[D.pid[l[i]]].push(l[i], l[i + 1], l[i + 2]); return o; });
  jobs.forEach((j, n) => { const [a, c] = range[j.k]; for (let i = 0; i < c; i++) { const u = a + i, w = j.v + i; for (let k = 0; k < 3; k++) pos[w * 3 + k] = D.pos[u * 3 + k] * j.I.sc[k]; for (let k = 0; k < 4; k++) { nor[w * 4 + k] = D.nor[u * 4 + k]; aux[w * 4 + k] = D.aux[u * 4 + k]; sl[w * 4 + k] = D.sl[u * 4 + k]; } pf[w] = inst.indexOf(j.I); si[w * 4] = j.I.b; sw[w * 4] = 255; } void n; });
  const lod = byPart.map(P => { const o = []; for (const j of jobs) { const a = range[j.k][0]; for (const i of P[j.k]) o.push(i - a + j.v); } return new Uint32Array(o); }), g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 4, true)); g.setAttribute('aAx', new THREE.BufferAttribute(aux, 4, true)); g.setAttribute('aSl', new THREE.BufferAttribute(sl, 4)); g.setAttribute('aPart', new THREE.BufferAttribute(pf, 1)); g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4, true));
  const n = inst.length, pt = new Float32Array(n * 12), tex = new THREE.DataTexture(pt, 3, n, THREE.RGBAFormat, THREE.FloatType); inst.forEach((_, i) => pt.set([0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1], i * 12)); tex.needsUpdate = true; const U2 = { ...uni, uPT: { value: tex }, uAsmOn: { value: 0 } }, mesh = new THREE.SkinnedMesh(g, armourMaterial(q, U2)); mesh.frustumCulled = false; mesh.castShadow = mesh.receiveShadow = true; mesh.bind(new THREE.Skeleton(bones, bones.map(() => new THREE.Matrix4())), new THREE.Matrix4());
  const setLod = levels(mesh, g, lod); setLod(1); return { mesh, uni: U2, pt, tex, setLod };
}
// ───────── wings: a jointed arm with twelve flight feathers and nine coverts a side, each on its own bone
const D2 = Math.PI / 180, ez = t => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); }, mix = (a, b, t) => a + (b - a) * t;
const P_OPEN = [-6, -17, -28, -39, -50, -61], S_OPEN = [-70, -77, -83, -88], T_OPEN = [-93, -98];
export const WING = { root: [.087, .028, -.107], len: [.30, .34], arm: { fold: [-80, 84, -88], open: [28, -6, -14], swept: [6, -34, -58] },
  feathers: [...P_OPEN.map((o, k) => ({ f: 'fP', on: 'wC', x: .100 - k * .018, y: -.006, z: .006 - k * .0036, L: [1, 1, .97, .92, .86, .80][k], W: 1.18, fold: -89 - k * .5, open: o, swept: -58 - k * 5 })), ...S_OPEN.map((o, k) => ({ f: 'fS', on: 'wB', x: .312 - k * .068, y: -.012, z: -.016 - k * .0034, L: [1.08, 1.04, 1, .96][k], W: 1.22, fold: -92 - k * .5, open: o, swept: -84 - k * 3 })), ...T_OPEN.map((o, k) => ({ f: 'fS', on: 'wA', x: .255 - k * .085, y: -.014, z: -.026 - k * .0034, L: [.90, .82][k], W: 1.12, fold: -93 - k, open: o, swept: -94 - k * 2 })),
    ...[[.085, -20], [.040, -44]].map(([x, o], k) => ({ f: 'fC', on: 'wC', x, y: -.002, z: -.022 - k * .003, L: 1.12, W: 1.5, fold: -90, open: o, swept: -66 - k * 6 })), ...[[.325, -60], [.262, -68], [.198, -75], [.134, -81], [.070, -87]].map(([x, o], k) => ({ f: 'fC', on: 'wB', x, y: -.004, z: -.032 - k * .003, L: 1.12, W: 1.65, fold: -91, open: o, swept: -80 - k * 2 })), ...[[.235, -92], [.140, -97]].map(([x, o], k) => ({ f: 'fC', on: 'wA', x, y: -.004, z: -.030 - k * .003, L: 1.05, W: 1.65, fold: -92, open: o, swept: -95 }))] };
export function buildWing(D, q, uni, chest, cfg = WING) {
  const bones = [], inst = [];
  const sides = [1, -1].map(s => { const mk = (n, p, parent) => { const b = new THREE.Bone(); b.name = n; b.position.set(p[0] * s, p[1], p[2]); parent.add(b); bones.push(b); return b; }, wA = mk('wA', cfg.root, chest), wB = mk('wB', [cfg.len[0], 0, -.022], wA), wC = mk('wC', [cfg.len[1], 0, -.012], wB), B = { wA, wB, wC }; for (const n in B) inst.push({ b: bones.indexOf(B[n]), f: n, s, sc: [1, 1, 1], o: .1 }); const fe = cfg.feathers.map((f, k) => { const b = mk('f' + k, [f.x, f.y, f.z], B[f.on]); inst.push({ b: bones.indexOf(b), f: f.f, s, sc: [f.L, f.W || (.55 + .45 * f.L), 1], o: .3 + k * .03 }); return { ...f, b, cur: f.fold }; }); return { s, ...B, fe, a: [...cfg.arm.fold] }; });
  const { mesh, uni: U2, pt, tex, setLod } = instParts(D, q, uni, bones, inst);
  const W = { mesh, uni: U2, pt, tex, inst, sides, s: 0, sw: 0, grow: 1,
    setLod,
    // spread 0 folded … 1 open; sweep 0 broad … 1 dart; flap adds a slow beat
    update(dt, t, o) { const k = 1 - Math.exp(-dt * 7); W.s += ((o.spread || 0) - W.s) * k; W.sw += ((o.sweep || 0) - W.sw) * (1 - Math.exp(-dt * 4)); const s = W.s, e = [ez(s * 1.45), ez(s * 1.45 - .16), ez(s * 1.45 - .32)], ef = ez(s * 1.4 - .3), fl = (o.flap || 0) * ef, buzz = (o.thrust || 0) * .5 * ef;
      for (const S of sides) { const q = S.s, tl = (o.tilt || 0) * q, A = cfg.arm, a = [0, 1, 2].map(i => mix(A.fold[i], mix(A.open[i], A.swept[i], W.sw), e[i]) + (i === 0 ? tl * 9 * ef : 0)), rz = (b, v) => { b.rotation.z = q * v * D2; }; const beat = Math.sin(t * 5.2) * fl; S.wA.rotation.y = q * (mix(-.16, .14, e[0]) - beat * .5 - (o.cup || 0) * .4 * ef); S.wA.rotation.x = mix(.05, .0, e[0]) + tl * .25; rz(S.wA, a[0]); S.wB.rotation.y = q * (mix(.0, -.05, e[1]) - beat * .22); rz(S.wB, a[1] - a[0]); S.wC.rotation.y = q * (-.04 * e[2] - beat * .15); rz(S.wC, a[2] - a[1]);
        S.fe.forEach((f, i) => { const pa = f.on === 'wA' ? a[0] : f.on === 'wB' ? a[1] : a[2], lag = ez(s * 1.5 - .25 - (f.f === 'fP' ? .02 * (5 - i) : .02)), v = mix(f.fold, mix(f.open, f.swept, W.sw), lag) + Math.sin(t * (19 + i) + i * 1.7) * .35 * buzz; f.b.rotation.z = q * (v - pa) * D2; f.b.rotation.y = q * (Math.sin(t * 5.2 - .5 - i * .05) * fl * -.10 - .03 * lag); f.b.rotation.x = -.05 * lag * q * 0; }); } } };
  return W;
}
