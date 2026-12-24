// Motion capture (CMU database) on our 22-joint skeleton, shared by the crowd and by the story cast. Clips hold global
// joint rotations at 24 fps; here they are blended, layered (looking, reaching) and handed to a rig as local rotations.
import * as THREE from 'three';
import { clamp } from '../core/util.js';
import { unpack } from '../core/pack.js';
export const JN = ['hips', 'spineA', 'spineB', 'chest', 'neck', 'head', 'clavL', 'armL', 'foreL', 'handL', 'clavR', 'armR', 'foreR', 'handR', 'thighL', 'shinL', 'footL', 'toeL', 'thighR', 'shinR', 'footR', 'toeR'];
export const JP = [-1, 0, 1, 2, 3, 4, 3, 6, 7, 8, 3, 10, 11, 12, 0, 14, 15, 16, 0, 18, 19, 20];
const files = {};
export const peopleFile = base => open('people', base), mocapFile = base => open('mocap', base);
function open(name, base = 'assets/') {
  return files[name] ||= (async () => { const buf = await unpack(base + name + '.txt'), dv = new DataView(buf); if (dv.getUint32(0, true) !== 0x31504541) throw new Error('people file'); const jl = dv.getUint32(4, true), M = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, jl))), O = 8 + jl, A = (T, [o, n]) => new T(buf, O + o, n), clips = {}; for (const c of M.anim.clips) clips[c.name] = c; return { M, A, clips, q: A(Int16Array, M.anim.q), h: A(Int16Array, M.anim.h) }; })();
}
const N = JN.length, s = 1 / 32767, qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), qc = new THREE.Quaternion(), va = new THREE.Vector3(), vb = new THREE.Vector3();
// One performer: call play() to change what they are doing, tick() every frame.
export class Performer {
  constructor(D, rig, A, H) { // D: people file, A: per-joint quaternion that turns the mesh pose into the rig's rest pose
    this.D = D; this.rig = rig; this.Ai = JN.map(n => A[n].clone().invert()); this.G = JN.map(() => new THREE.Quaternion()); this.L = JN.map(() => new THREE.Quaternion()); this.from = JN.map(() => new THREE.Quaternion()); this.off = new THREE.Vector3(); this.fromOff = new THREE.Vector3(); this.k = H('hips').y / .98; this.rest = H('hips'); this.dir = {}; for (const [a, b] of [['armL', 'foreL'], ['foreL', 'handL'], ['armR', 'foreR'], ['foreR', 'handR'], ['thighL', 'shinL'], ['shinL', 'footL'], ['thighR', 'shinR'], ['shinR', 'footR']]) this.dir[a] = H(b).sub(H(a)).normalize(); this.dir.handL = this.dir.foreL; this.dir.handR = this.dir.foreR; this.w = 1; this.fade = 0; this.yaw = this.pitch = 0; this.reach = []; }
  release() { for (const n of JN) this.rig.bones[n].quaternion.identity(); this.rig.bones.hips.position.copy(this.rest); this.c = null; this.name = null; }
  play(name, o = {}) { if (this.name === name && !o.restart) { this.rate = o.rate ?? 1; return; } this.name = name; this.c = this.D.clips[name]; this.t = o.t ?? 0; this.rate = o.rate ?? 1; this.fade = o.fade ?? .4; this.w = this.fade > 0 ? 0 : 1; JN.forEach((n, i) => this.from[i].copy(this.rig.bones[n].quaternion)); this.fromOff.copy(this.off); }
  // turn one limb segment so it points along d (chest space), by weight w
  aim(j, d, w) { const i = JN.indexOf(j); va.set(...d).normalize(); qa.setFromUnitVectors(this.dir[j], va); qb.copy(this.G[3]).multiply(qa); this.G[i].slerp(qb, w); }
  sample() {
    const c = this.c, q = this.D.q, h = this.D.h, n = c.frames; let f = this.t * 24; if (c.loop) { f %= n; if (f < 0) f += n; } else f = clamp(f, 0, n - 1.001); const i = Math.floor(f), k = f - i, i1 = c.loop ? (i + 1) % n : Math.min(n - 1, i + 1); let a = (c.start + i) * N * 4, b = (c.start + i1) * N * 4;
    for (let j = 0; j < N; j++, a += 4, b += 4) this.G[j].set(q[a] * s, q[a + 1] * s, q[a + 2] * s, q[a + 3] * s).slerp(qa.set(q[b] * s, q[b + 1] * s, q[b + 2] * s, q[b + 3] * s), k).normalize(); a = (c.start + i) * 3; b = (c.start + i1) * 3; va.set(h[a], h[a + 1], h[a + 2]).lerp(vb.set(h[b], h[b + 1], h[b + 2]), k).multiplyScalar(1e-4 * this.k); }
  tick(dt, layers) {
    if (!this.c) return; this.t += dt * this.rate; this.sample(); const off = vb.copy(va).clone(), G = this.G; layers?.(this); this.w = this.fade > 0 ? Math.min(1, this.w + dt / this.fade) : 1; const w = this.w * this.w * (3 - 2 * this.w), B = this.rig.bones;
    if (this.yaw || this.pitch) for (const [j, k] of [[3, .18], [4, .42], [5, 1]]) { qa.setFromAxisAngle(va.set(0, 1, 0), this.yaw * k); qb.setFromAxisAngle(va.set(1, 0, 0), -this.pitch * k); qc.copy(G[3]); qa.multiply(qb); G[j].premultiply(qa); if (j === 3) { const d = G[3].clone().multiply(qc.invert()); for (let m = 6; m < 14; m++) G[m].premultiply(d); } }
    for (let j = 0; j < N; j++) { const p = JP[j], L = this.L[j].copy(G[j]).multiply(this.Ai[j]); if (p >= 0) L.premultiply(qa.copy(G[p]).multiply(this.Ai[p]).invert()); const b = B[JN[j]]; if (w >= 1) b.quaternion.copy(L); else b.quaternion.copy(this.from[j]).slerp(L, w); }
    this.off.copy(this.fromOff).lerp(off, w); B.hips.position.copy(this.rest).add(this.off); }
}
