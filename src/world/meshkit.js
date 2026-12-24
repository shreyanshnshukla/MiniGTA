// Tiny modelling kit: coloured primitives that merge into one geometry with a material-id attribute (aM).
import * as THREE from 'three';
const M4 = new THREE.Matrix4(), E = new THREE.Euler(), Qt = new THREE.Quaternion(), V1 = new THREE.Vector3(), V2 = new THREE.Vector3(1, 1, 1);
const place = (g, col, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => { g.applyMatrix4(M4.compose(V1.set(x, y, z), Qt.setFromEuler(E.set(rx, ry, rz)), V2)); return { g, col, m: 0 }; };
export const prim = {
  box: (w, h, d, col, ...t) => place(new THREE.BoxGeometry(w, h, d), col, ...t),
  cyl: (a, b, h, n, col, ...t) => place(new THREE.CylinderGeometry(a, b, h, n, 1), col, ...t),
  sphere: (r, n, col, ...t) => place(new THREE.SphereGeometry(r, n, Math.max(4, n >> 1)), col, ...t),
  torus: (r, t, n, m, col, ...p) => place(new THREE.TorusGeometry(r, t, n, m), col, ...p),
  geo: (g, col, ...t) => place(g, col, ...t),
  emit: (p, m) => { p.m = m; return p; }, glass: p => { p.m = 7; return p; }, id: (p, m) => { p.m = m; return p; },
};
export function mergeParts(list) {
  let nv = 0, ni = 0; for (const p of list) { nv += p.g.attributes.position.count; ni += p.g.index ? p.g.index.count : p.g.attributes.position.count; }
  const P = new Float32Array(nv * 3), N = new Float32Array(nv * 3), C = new Float32Array(nv * 3), A = new Float32Array(nv), UVs = new Float32Array(nv * 2), I = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni); let v = 0, i = 0;
  for (const { g, col, m } of list) {
    const n = g.attributes.position.count; if (!g.attributes.normal) g.computeVertexNormals(); P.set(g.attributes.position.array, v * 3); N.set(g.attributes.normal.array, v * 3); if (g.attributes.uv) UVs.set(g.attributes.uv.array, v * 2);
    for (let k = 0; k < n; k++) { C[(v + k) * 3] = col[0]; C[(v + k) * 3 + 1] = col[1]; C[(v + k) * 3 + 2] = col[2]; A[v + k] = m; }
    if (g.index) for (let k = 0; k < g.index.count; k++) I[i++] = g.index.array[k] + v; else for (let k = 0; k < n; k++) I[i++] = k + v; v += n; g.dispose();
  }
  const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.BufferAttribute(P, 3)); o.setAttribute('normal', new THREE.BufferAttribute(N, 3)); o.setAttribute('color', new THREE.BufferAttribute(C, 3)); o.setAttribute('aM', new THREE.BufferAttribute(A, 1)); o.setAttribute('uv', new THREE.BufferAttribute(UVs, 2)); o.setIndex(new THREE.BufferAttribute(I, 1)); return o;
}
// Loft: closed skin through elliptical/superelliptical rings. rings: [y, rx, rz, ox, oz, n]
export function loft(rings, seg = 12, caps = true, axis = 'y') {
  const P = [], UV = [], I = [], R = rings.length; for (let j = 0; j < R; j++) { const [y, rx, rz, ox = 0, oz = 0, n = 2] = rings[j]; for (let i = 0; i <= seg; i++) { const a = i / seg * Math.PI * 2, s = Math.sin(a), c = Math.cos(a), e = 2 / n; const x = ox + rx * Math.sign(s) * Math.abs(s) ** e, z = oz + rz * Math.sign(c) * Math.abs(c) ** e; axis === 'y' ? P.push(x, y, z) : P.push(x, z, y); UV.push(i / seg, j / (R - 1)); } }
  const flip = (rings[R - 1][0] > rings[0][0]) === (axis === 'y'); const tri = (a, b, c) => flip ? I.push(a, b, c) : I.push(a, c, b);
  for (let j = 0; j < R - 1; j++) for (let i = 0; i < seg; i++) { const a = j * (seg + 1) + i, b = a + seg + 1; tri(a, a + 1, b + 1); tri(a, b + 1, b); }
  if (caps) for (const [j, s] of [[0, 1], [R - 1, 0]]) { const [y, , , ox = 0, oz = 0] = rings[j], c = P.length / 3; axis === 'y' ? P.push(ox, y, oz) : P.push(ox, oz, y); UV.push(.5, j ? 1 : 0); for (let i = 0; i < seg; i++) { const a = j * (seg + 1) + i; s ? tri(c, a + 1, a) : tri(c, a, a + 1); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2)); g.setIndex(I); g.computeVertexNormals();
  // weld the seam normals
  const N = g.attributes.normal; for (let j = 0; j < R; j++) { const a = j * (seg + 1), b = a + seg, x = N.getX(a) + N.getX(b), y = N.getY(a) + N.getY(b), z = N.getZ(a) + N.getZ(b), l = Math.hypot(x, y, z) || 1; N.setXYZ(a, x / l, y / l, z / l); N.setXYZ(b, x / l, y / l, z / l); }
  return g;
}
