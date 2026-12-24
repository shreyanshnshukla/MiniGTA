// Character construction. Bodies are made of lofted surfaces; armour is made of thin bevelled shells that follow those
// surfaces, so plates overlap and leave real gaps. Everything is rigid per joint (it is a machine, after all).
import * as THREE from 'three';
import { patch } from '../render/atmos.js';
import { loft } from '../world/meshkit.js';
import { rng, clamp } from '../core/util.js';

export const JOINTS = ['hips', 'spine', 'chest', 'neck', 'head', 'shL', 'elL', 'wrL', 'shR', 'elR', 'wrR', 'hipL', 'knL', 'anL', 'hipR', 'knR', 'anR', 'back', 'wgL', 'wgR'];
const PARENT = { hips: null, spine: 'hips', chest: 'spine', neck: 'chest', head: 'neck', shL: 'chest', elL: 'shL', wrL: 'elL', shR: 'chest', elR: 'shR', wrR: 'elR', hipL: 'hips', knL: 'hipL', anL: 'knL', hipR: 'hips', knR: 'hipR', anR: 'knR', back: 'chest', wgL: 'back', wgR: 'back' };
// character faces +z, its left is +x
export const DIMS = { hips: [0, 1.0, 0], spine: [0, .12, 0], chest: [0, .22, 0], neck: [0, .245, -.01], head: [0, .09, .01], shL: [.215, .165, -.01], elL: [.02, -.3, 0], wrL: [0, -.27, .01], hipL: [.1, -.05, 0], knL: [.01, -.44, .01], anL: [0, -.43, -.02], back: [0, .08, -.15], wgL: [.1, .04, -.06] };

// Smooth superelliptic tube given by control rings [t, rx, rz, ox, oz, n]; returns S(u,v) with u around (0=front,+ = left), v along rings.
export function surface(rings) {
  const cr = (a, b, c, d, t) => .5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t), n = rings.length, R = rings.map(r => [r[0], r[1], r[2], r[3] || 0, r[4] || 0, r[5] || 2.2]);
  return (u, v, out) => {
    const f = clamp(v) * (n - 1), i = Math.min(n - 2, Math.floor(f)), t = f - i, A = R[Math.max(0, i - 1)], B = R[i], C = R[i + 1], D = R[Math.min(n - 1, i + 2)], g = k => cr(A[k], B[k], C[k], D[k], t);
    const y = g(0), rx = Math.max(.002, g(1)), rz = Math.max(.002, g(2)), ox = g(3), oz = g(4), e = 2 / g(5), a = u * Math.PI * 2, s = Math.sin(a), c = Math.cos(a);
    return out.set(ox + rx * Math.sign(s) * Math.abs(s) ** e, y, oz + rz * Math.sign(c) * Math.abs(c) ** e);
  };
}
const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), Dv = new THREE.Vector3();
function normalAt(S, u, v, out) { const e = .004; S(u + e, v, A); S(u - e, v, B); S(u, Math.min(1, v + e), C); S(u, Math.max(0, v - e), Dv); A.sub(B); C.sub(Dv); out.crossVectors(A, C).normalize(); return C.y < 0 ? out.negate() : out; }
// Skin of a surface
export function skin(S, nu = 20, nv = 14, v0 = 0, v1 = 1, off = 0) {
  const P = [], UV = [], I = [], p = new THREE.Vector3(), n = new THREE.Vector3(); for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const u = i / nu, v = v0 + (v1 - v0) * j / nv; S(u, v, p); if (off) p.addScaledVector(normalAt(S, u, v, n), off); P.push(p.x, p.y, p.z); UV.push(u * 1.2, p.y * 2); }
  S(0, v0, p); const y0 = p.y; S(0, v1, p); const up = p.y > y0; for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, b = a + nu + 1; up ? I.push(a, a + 1, b + 1, a, b + 1, b) : I.push(a, b + 1, a + 1, a, b, b + 1); }
  const cap = (j, v, f) => { let cx = 0, cy = 0, cz = 0; for (let i = 0; i < nu; i++) { S(i / nu, v, p); cx += p.x; cy += p.y; cz += p.z; } const k = P.length / 3; P.push(cx / nu, cy / nu, cz / nu); UV.push(0, 0); for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i; (f === up) ? I.push(k, a + 1, a) : I.push(k, a, a + 1); } }; cap(0, v0, true); cap(nv, v1, false);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2)); g.setIndex(I); g.computeVertexNormals();
  const N = g.attributes.normal; for (let j = 0; j <= nv; j++) { const a = j * (nu + 1), b = a + nu, x = N.getX(a) + N.getX(b), y = N.getY(a) + N.getY(b), z = N.getZ(a) + N.getZ(b), l = Math.hypot(x, y, z) || 1; N.setXYZ(a, x / l, y / l, z / l); N.setXYZ(b, x / l, y / l, z / l); } return g;
}
/* Armour plate on a surface. q = [u0,v0,u1,v1] or four corners [[u,v]*4] (bottom-left, bottom-right, top-right, top-left).
   o: t thickness, off gap above skin, chev (v shift towards the middle), bev bevel width, nu,nv, crown (extra bulge) */
export function plate(S, q, o = {}) {
  const { t = .014, off = .004, chev = 0, bev = .1, nu = 8, nv = 6, crown = 0, notch = 0 } = o; const K = Array.isArray(q[0]) ? q : [[q[0], q[1]], [q[2], q[1]], [q[2], q[3]], [q[0], q[3]]];
  const P = [], UV = [], I = [], p = new THREE.Vector3(), n = new THREE.Vector3(), si = [0, 0], ti = [0, 0]; const ax = (N, b) => { const a = [0, .0001, b]; for (let k = 1; k < N; k++) a.push(b + (1 - 2 * b) * k / N); a.push(1 - b, .9999, 1); return a; };
  const us = ax(nu, bev), vs = ax(nv, bev), W = us.length, H = vs.length;
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const s = us[i], w = vs[j], a = 1 - s, b = 1 - w; let u = K[0][0] * a * b + K[1][0] * s * b + K[2][0] * s * w + K[3][0] * a * w, v = K[0][1] * a * b + K[1][1] * s * b + K[2][1] * s * w + K[3][1] * a * w; const m = 1 - Math.abs(2 * s - 1); v += chev * m; if (notch) v += notch * m * w;
    S(u, clamp(v, .001, .999), p); normalAt(S, u, clamp(v, .01, .99), n); const edge = i === 0 || j === 0 || i === W - 1 || j === H - 1, e2 = i === 1 || j === 1 || i === W - 2 || j === H - 2; const h = edge ? -.004 : e2 ? off + t * .45 : off + t + crown * (1 - (2 * s - 1) ** 2) * (1 - (2 * w - 1) ** 2); p.addScaledVector(n, h); P.push(p.x, p.y, p.z); UV.push((u - .5) * .9 + 3, v * 1.3); }
  S(K[0][0], K[0][1], p); const y0 = p.y; S(K[3][0], K[3][1], p); const flip = (p.y > y0) === (K[1][0] > K[0][0]);
  for (let j = 0; j < H - 1; j++) for (let i = 0; i < W - 1; i++) { const a = j * W + i, b = a + W; flip ? I.push(a, a + 1, b + 1, a, b + 1, b) : I.push(a, b + 1, a + 1, a, b, b + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2)); g.setIndex(I); g.computeVertexNormals(); return g;
}
// Swept blade (feather/fin) along +y: length L, chord c at root → tip, slight airfoil camber
export function blade(L, c0, c1, th = .012, sweep = .1, n = 10, curve = .06) {
  const rings = []; for (let k = 0; k <= n; k++) { const t = k / n, c = c0 + (c1 - c0) * t ** 1.3, tip = t > .9 ? Math.sqrt(Math.max(.02, 1 - ((t - .9) / .1) ** 2)) : 1; rings.push([t * L, c * .5 * tip, th * (1 - .6 * t) * tip, sweep * t * t * L, curve * Math.sin(t * 2.2) * L, 2.6]); } const g = loft(rings, 14); return g;
}
export const G = {
  box: (w, h, d, ...t) => tf(new THREE.BoxGeometry(w, h, d), ...t), cyl: (a, b, h, n = 18, ...t) => tf(new THREE.CylinderGeometry(a, b, h, n, 1), ...t), sph: (r, n = 16, ...t) => tf(new THREE.SphereGeometry(r, n, n >> 1), ...t), tor: (r, w, n = 8, m = 24, ...t) => tf(new THREE.TorusGeometry(r, w, n, m), ...t), lathe: (pts, n = 20, ...t) => tf(new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(p[0], p[1])), n), ...t), tf: (g, ...t) => tf(g, ...t),
};
export function tf(g, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, s = 1) { const S3 = typeof s === 'number' ? new THREE.Vector3(s, s, s) : new THREE.Vector3(...s); g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), S3)); if (S3.x * S3.y * S3.z < 0) flipWind(g); return g; }
function flipWind(g) { const i = g.index; if (i) for (let k = 0; k < i.count; k += 3) { const a = i.getX(k); i.setX(k, i.getX(k + 2)); i.setX(k + 2, a); } }
export const mirror = g => { const m = g.clone(); m.applyMatrix4(new THREE.Matrix4().makeScale(-1, 1, 1)); flipWind(m); return m; };

// ── Surface detail textures (panel seams, fasteners, micro scratches), generated once.
let detail;
export function detailMaps(size = 512) {
  if (detail) return detail; const cv = document.createElement('canvas'); cv.width = cv.height = size; const c = cv.getContext('2d'), R = rng(77), s = size; c.fillStyle = '#808080'; c.fillRect(0, 0, s, s);
  const line = (x0, y0, x1, y1, w, v) => { c.strokeStyle = `rgb(${v},${v},${v})`; c.lineWidth = w; c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke(); };
  const px = s / 512; const seam = pts => { for (const [w, v, o] of [[4 * px, 150, 1.6 * px], [2.6 * px, 40, 0]]) { c.strokeStyle = `rgb(${v},${v},${v})`; c.lineWidth = w; c.lineJoin = 'round'; c.beginPath(); pts.forEach((p, i) => i ? c.lineTo(p[0] * s + o, p[1] * s + o) : c.moveTo(p[0] * s + o, p[1] * s + o)); c.stroke(); } };
  seam([[0, .22], [.3, .22], [.36, .3], [.7, .3], [.76, .22], [1, .22]]); seam([[0, .7], [.22, .7], [.28, .62], [.56, .62], [.62, .7], [1, .7]]); seam([[.3, 0], [.3, .22]]); seam([[.7, .3], [.7, .62]]); seam([[.28, .62], [.28, .3]]); seam([[.56, .7], [.56, 1]]); seam([[.1, .22], [.1, .7]]); seam([[.86, .7], [.86, 1]]); seam([[.86, 0], [.86, .22]]);
  for (const [x, y] of [[.05, .27], [.15, .27], [.25, .65], [.33, .57], [.65, .35], [.75, .57], [.8, .27], [.92, .65], [.5, .75], [.62, .95], [.35, .05], [.25, .05]]) { c.fillStyle = '#4a4a4a'; c.beginPath(); c.arc(x * s, y * s, 3.6 * px, 0, 7); c.fill(); c.fillStyle = '#8f8f8f'; c.beginPath(); c.arc(x * s, y * s, 2.2 * px, 0, 7); c.fill(); }
  for (let k = 0; k < 5; k++) { c.fillStyle = '#5a5a5a'; c.fillRect(.4 * s + k * .03 * s, .42 * s, .014 * s, .09 * s); }
  const src = c.getImageData(0, 0, s, s).data, nrm = new Uint8Array(s * s * 4), rgh = new Uint8Array(s * s * 4), h = (x, y) => src[(((y + s) % s) * s + ((x + s) % s)) * 4] / 255;
  const sc = new Float32Array(s * s); for (let k = 0; k < 420; k++) { let x = R() * s, y = R() * s; const a = R() * 6.28, l = R() * 40 * px + 6; for (let q = 0; q < l; q++) { sc[((y | 0) % s + s) % s * s + ((x | 0) % s + s) % s] = .35 + R() * .4; x += Math.cos(a); y += Math.sin(a); } }
  for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) { const i = (y * s + x) * 4, dx = (h(x - 1, y) - h(x + 1, y)) * 1.7, dy = (h(x, y - 1) - h(x, y + 1)) * 1.7, l = Math.hypot(dx, dy, 1); nrm[i] = (dx / l * .5 + .5) * 255; nrm[i + 1] = (dy / l * .5 + .5) * 255; nrm[i + 2] = (1 / l * .5 + .5) * 255; nrm[i + 3] = 255; const seamD = clamp((.45 - h(x, y)) * 4), v = 150 + sc[y * s + x] * 90 + seamD * 100; rgh[i] = 255 - seamD * 150; rgh[i + 1] = Math.min(255, v); rgh[i + 2] = 255; rgh[i + 3] = 255; }
  const mk = d => { const t = new THREE.DataTexture(d, s, s); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1.5, 1.5); t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t; };
  return detail = { normal: mk(nrm), rough: mk(rgh) };
}
export const FINISH = { gloss: { rough: .28, metal: .35, coat: 1 }, satin: { rough: .5, metal: .4, coat: .35 }, matte: { rough: .92, metal: .08, coat: 0 }, brushed: { rough: .42, metal: .95, coat: .15 } };
// Material set for a suit. uAsm drives the plate-by-plate assembly, uPow glow strength, uHide first person.
export function suitMaterials(q) {
  const d = detailMaps(q.tex), uni = { uAsm: { value: 1.3 }, uPow: { value: 1 }, uHurt: { value: 0 }, uCloak: { value: 0 } }; const vp = 'attribute vec4 aAsm;uniform float uAsm;varying float vEdge;';
  const vb = `{float o=aAsm.w;float t=clamp((uAsm-o)/.22,0.,1.);float e=1.-(1.-t)*(1.-t)*(1.-t);vEdge=(1.-e)*step(.001,t);float sp=(1.-e);transformed+=aAsm.xyz*sp*.55;transformed*=step(.0005,t);
      }`;
  const mk = (over, extra = {}) => { const Mt = q.clearcoat ? THREE.MeshPhysicalMaterial : THREE.MeshStandardMaterial; const m = new Mt({ roughness: .4, metalness: .4, ...(q.clearcoat ? { clearcoat: .6, clearcoatRoughness: .12 } : {}), normalMap: d.normal, normalScale: new THREE.Vector2(.55, .55), roughnessMap: d.rough, ...over }); return patch(m, { studio: 'vec3(0.)', key: 'suit' + (extra.k || ''), uniforms: uni, vPars: vp, vBegin: vb, fPars: 'varying float vEdge;uniform float uPow,uHurt;' + (extra.p || ''), fEmis: (extra.e || '') + 'totalEmissiveRadiance+=vec3(1.,.6,.25)*vEdge*2.5;', fColor: 'diffuseColor.rgb*=mix(1.,.45+.55*vn(vWP.xy*30.),uHurt*.6);' }); };
  const cc = q.clearcoat ? 0 : undefined;
  const M = { prim: mk({}), sec: mk({}), acc: mk({}), metal: mk({ color: 0x8a8d90, metalness: 1, roughness: .38, ...(q.clearcoat ? { clearcoat: 0 } : {}) }), under: mk({ color: 0x16181b, metalness: .2, roughness: .72, normalScale: new THREE.Vector2(.9, .9), ...(q.clearcoat ? { clearcoat: 0 } : {}) }),
    cloth: mk({ color: 0x333333, metalness: 0, roughness: .95, roughnessMap: null, normalMap: null, side: THREE.DoubleSide, ...(q.clearcoat ? { clearcoat: 0 } : {}) }, { k: 'cl' }),
    visor: mk({ color: 0x0a0c10, metalness: .9, roughness: .06, normalMap: null, roughnessMap: null }, { k: 'v' }), glow: patch(new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xffffff }), { key: 'suitglow', uniforms: uni, vPars: vp, vBegin: vb, fPars: 'varying float vEdge;uniform float uPow;', fEmis: 'totalEmissiveRadiance*=uPow*5.;' }) };
  M.uni = uni; return M;
}
export function paintSuit(M, c) {
  const f = FINISH[c.finish] || FINISH.gloss; for (const k of ['prim', 'sec', 'acc']) { M[k].color.set(c[k]); M[k].roughness = f.rough; M[k].metalness = f.metal; if (M[k].clearcoat !== undefined) M[k].clearcoat = f.coat; }
  M.glow.emissive.set(c.glow); M.visor.color.set(c.visor || '#0a0c10'); M.cloth.color.set(c.sec); }
// Collects geometry per joint+slot, bakes the assembly attribute, and returns an animated skeleton.
export class RigBuilder {
  constructor(dims = {}, scale = 1) { this.d = { ...DIMS, ...dims }; for (const k of ['sh', 'el', 'wr', 'hip', 'kn', 'an', 'wg']) if (!this.d[k + 'R']) { const a = this.d[k + 'L']; this.d[k + 'R'] = [-a[0], a[1], a[2]]; } this.parts = []; this.scale = scale; this.n = 0; this.R = rng(9); }
  add(joint, slot, geo, order, sym = true) { // sym: joints ending in L are mirrored to R; centre joints with |sym==='x'| are mirrored in place
    const o = order ?? (.1 + (this.n++ % 37) / 37 * .8); this.parts.push([joint, slot, geo, o]); if (joint.endsWith('L') && sym) this.parts.push([joint.slice(0, -1) + 'R', slot, mirror(geo), o + .03]); else if (sym === 'x') this.parts.push([joint, slot, mirror(geo), o + .03]); return this; }
  build(M) {
    const root = new THREE.Group(), J = {}; for (const n of JOINTS) { const g = J[n] = new THREE.Group(); g.position.set(...this.d[n]); (PARENT[n] ? J[PARENT[n]] : root).add(g); g.name = n; } root.scale.setScalar(this.scale);
    const bins = {}; for (const [j, s, g, o] of this.parts) ((bins[j + '|' + s] ||= []).push([g, o]));
    const meshes = []; for (const k in bins) { const [j, s] = k.split('|'); const m = new THREE.Mesh(mergeSuit(bins[k], this.R, j), M[s]); m.castShadow = true; m.receiveShadow = false; m.frustumCulled = false; J[j].add(m); meshes.push(m); }
    return { root, J, meshes, mats: M, rest: Object.fromEntries(JOINTS.map(n => [n, J[n].position.clone()])), pose: Object.fromEntries(JOINTS.map(n => [n, new THREE.Vector3()])), feathers: [] };
  }
}
function mergeSuit(list, R, j) {
  let nv = 0, ni = 0; for (const [g] of list) { nv += g.attributes.position.count; ni += g.index ? g.index.count : g.attributes.position.count; } const P = new Float32Array(nv * 3), N = new Float32Array(nv * 3), U2 = new Float32Array(nv * 2), As = new Float32Array(nv * 4), I = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni); let v = 0, i = 0;
  for (const [g, o] of list) { const n = g.attributes.position.count; P.set(g.attributes.position.array, v * 3); if (!g.attributes.normal) g.computeVertexNormals(); N.set(g.attributes.normal.array, v * 3); if (g.attributes.uv) U2.set(g.attributes.uv.array, v * 2); g.computeBoundingSphere(); const c = g.boundingSphere.center, l = Math.hypot(c.x, c.y * .3, c.z) || 1, dx = c.x / l + (R() - .5) * .5, dy = (R() - .3) * .5, dz = c.z / l + (R() - .5) * .5; for (let k = 0; k < n; k++) As.set([dx, dy, dz, o], (v + k) * 4); if (g.index) for (let k = 0; k < g.index.count; k++) I[i++] = g.index.getX(k) + v; else for (let k = 0; k < n; k++) I[i++] = k + v; v += n; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.BufferAttribute(U2, 2)); g.setAttribute('aAsm', new THREE.BufferAttribute(As, 4)); g.setIndex(new THREE.BufferAttribute(I, 1)); return g;
}
// Freeze the current pose into one static mesh per material (used for suits on display).
export function bakeRig(rig) {
  rig.root.updateMatrixWorld(true); const inv = rig.root.matrixWorld.clone().invert(), bins = new Map(); rig.root.traverse(o => { if (o.isMesh && o.visible) { const g = o.geometry.clone(); g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld)); if (!bins.has(o.material)) bins.set(o.material, []); bins.get(o.material).push([g, 0]); } });
  const out = new THREE.Group(); for (const [m, l] of bins) { const g = mergeSuit(l, rng(1), ''), k = new THREE.Mesh(g, m); k.castShadow = true; out.add(k); } out.scale.copy(rig.root.scale); return out;
}
