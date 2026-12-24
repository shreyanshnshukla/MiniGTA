// Assembles the world. Every building in the region exists all the time as an instanced box (one draw per 1.6 km square);
// a window of 400 m tiles around the player is swapped for fully detailed geometry as you move.
import * as THREE from 'three';
import { GRID, WORLD, nodeAt, cellAt, avSeg, stSeg } from '../core/config.js';
import { World } from './collision.js';
import { CityLight } from '../render/lightmap.js';
import { U } from '../render/atmos.js';
import { MassSink, DetailSink, block, district } from './citygen.js';
import { buildLandmarks } from './landmarks.js';
import { Billboards } from './billboards.js';
import { buildGround, buildWater } from './ground.js';
import { Props } from './props.js';
import { facadeMaterial, NEAR } from './facade.js';
import { clamp } from '../core/util.js';

const TILE = 400, SUP = 1600;
export async function buildWorld(renderer, scene, q, progress) {
  const tick = async (p, t) => { progress(p, t); await new Promise(r => setTimeout(r, 0)); };
  const world = new World(), light = new CityLight(renderer, q.lm), props = new Props(scene, world, q), boards = [], add = props.add.bind(props);
  gridTexture(); await tick(.06, 'Surveying five miles of coastline');
  const lm = buildLandmarks(world, light, add, boards); await tick(.12, 'Raising landmarks');
  // plan every block once
  const sink = new MassSink(light), NI = GRID.i1 - GRID.i0; for (let i = GRID.i0; i < GRID.i1; i++) { for (let j = GRID.j0; j < GRID.j1; j++) { if (cellAt(i, j) !== 1) continue; sink.begin(Math.floor((i * 200 - WORLD.x0) / SUP) * 100 + Math.floor((j * 100 - WORLD.z0) / SUP)); block(i, j, sink); } if (i % 6 === 0) await tick(.12 + .3 * (i - GRID.i0) / NI, `Framing ${sink.count.toLocaleString()} buildings`); }
  world.setStatic(sink.box, sink.n); await tick(.46, `Framing ${sink.count.toLocaleString()} buildings`);
  const mat = facadeMaterial(q), bmat = facadeMaterial(q, true), meshes = [], far = [];
  for (const g of lm.geos) { if (g.empty) continue; const m = new THREE.Mesh(g.build(), mat); m.receiveShadow = true; m.matrixAutoUpdate = false; scene.add(m); meshes.push(m); }
  for (const t of sink.tiles.values()) far.push(farMesh(t, bmat, scene)); sink.tiles = null; await tick(.62, 'Paving streets');
  const ground = buildGround(q); for (const m of ground.meshes) scene.add(m); const water = buildWater(q, sink.box, sink.n); scene.add(water.river, water.lake); await tick(.72, 'Planting trees, fitting lamps');
  props.scatter(); props.finalize(); await tick(.8, 'Switching on the screens');
  const bill = new Billboards(boards, q); scene.add(bill.mesh); light.build(); await tick(.83, 'Filling the harbour');
  const W = { world, light, props, bill, ground, water, facade: mat, meshes, far, landmarks: lm, buildings: sink.count, tiles: (props.tiles = new Map()), queue: [], R: q.near >= 1400 ? 3 : q.near >= 1000 ? 2 : 1, tc: null, mat, scene, q,
    // nearby building chunks cast crisp shadow-map shadows, everything further uses the light map
    shadowCull(p) { for (const m of this.meshes) { const s = m.geometry.boundingSphere; m.castShadow = q.shadow > 1500 && s.center.distanceTo(p) < s.radius + 90; } for (const t of this.tiles.values()) if (t.mesh) { const s = t.mesh.geometry.boundingSphere; t.mesh.castShadow = q.shadow > 1500 && s.center.distanceTo(p) < s.radius + 60; } },
    stream(p, all) { streamTiles(this, p, all); } };
  return W;
}
function gridTexture() { // region map the shaders read: cell type, which road segments exist, how dense the district is
  const w = GRID.i1 - GRID.i0 + 1, h = GRID.j1 - GRID.j0 + 1, d = new Uint8Array(w * h * 4); for (let j = GRID.j0; j <= GRID.j1; j++) for (let i = GRID.i0; i <= GRID.i1; i++) { const k = ((j - GRID.j0) * w + i - GRID.i0) * 4; d[k] = cellAt(i, j) * 60; d[k + 1] = avSeg(i, j) ? 255 : 0; d[k + 2] = stSeg(i, j) ? 255 : 0; const r = nodeAt(i, j); const D = r ? district(i * 200 + 100, j * 100 + 50, r) : null; d[k + 3] = !D ? 0 : D.k === 'sub' ? 40 : D.k === 'ind' ? 80 : D.d > .3 ? 250 : D.k === 'bk' ? 120 : 170; }
  const t = new THREE.DataTexture(d, w, h); t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true; U.uGrid.value = t;
}
const BOX = (() => { const g = new THREE.BoxGeometry(1, 1, 1); g.translate(0, .5, 0); const I = [...g.index.array], P = g.attributes.normal, keep = []; for (let k = 0; k < I.length; k += 3) if (P.getY(I[k]) > -.5) keep.push(I[k], I[k + 1], I[k + 2]); g.setIndex(keep); return g; })();
function farMesh(t, mat, scene) {
  const n = t.h.length, ord = [...Array(n).keys()].sort((a, b) => t.h[b] - t.h[a]), A = new Float32Array(n * 4), B = new Float32Array(n * 4), C = new Uint8Array(n * 4), D = new Float32Array(n * 4); let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9, top = 0;
  ord.forEach((k, m) => { for (let c = 0; c < 4; c++) { A[m * 4 + c] = t.a[k * 4 + c]; B[m * 4 + c] = t.b[k * 4 + c]; C[m * 4 + c] = Math.min(255, t.c[k * 4 + c] * 255); D[m * 4 + c] = t.d[k * 4 + c]; } x0 = Math.min(x0, t.a[k * 4]); z0 = Math.min(z0, t.a[k * 4 + 2]); x1 = Math.max(x1, t.a[k * 4] + t.b[k * 4]); z1 = Math.max(z1, t.a[k * 4 + 2] + t.b[k * 4 + 2]); top = Math.max(top, t.h[k]); });
  const g = new THREE.InstancedBufferGeometry(); g.index = BOX.index; g.setAttribute('position', BOX.attributes.position); g.setAttribute('normal', BOX.attributes.normal); g.setAttribute('iA', new THREE.InstancedBufferAttribute(A, 4)); g.setAttribute('iB', new THREE.InstancedBufferAttribute(B, 4)); g.setAttribute('iC', new THREE.InstancedBufferAttribute(C, 4, true)); g.setAttribute('iD', new THREE.InstancedBufferAttribute(D, 4)); g.instanceCount = n;
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3((x0 + x1) / 2, top / 2, (z0 + z1) / 2), Math.hypot(x1 - x0, z1 - z0, top) / 2); const m = new THREE.Mesh(g, mat); m.receiveShadow = false; m.matrixAutoUpdate = false; scene.add(m); let tall = 0; while (tall < n && t.h[ord[tall]] > 15) tall++; m.userData = { n, tall }; return m;
}
const TK = (a, b) => a * 1000 + b;
function streamTiles(W, p, all) {
  const R = W.R, ti = clamp(Math.floor(p.x / TILE), Math.floor(GRID.i0 / 2), Math.floor(GRID.i1 / 2)), tj = clamp(Math.floor(p.z / TILE), Math.floor(GRID.j0 / 4), Math.floor(GRID.j1 / 4));
  // stay on the current centre until the player is clearly inside the next tile
  if (!W.tc || (Math.max(Math.abs(p.x / TILE - W.tc[0] - .5), Math.abs(p.z / TILE - W.tc[1] - .5)) > .62 && (W.want?.[0] !== ti || W.want?.[1] !== tj))) { W.want = [ti, tj]; W.queue = []; for (let a = ti - R; a <= ti + R; a++) for (let b = tj - R; b <= tj + R; b++) if (!W.tiles.has(TK(a, b))) W.queue.push([a, b]); W.queue.sort((u, v) => Math.hypot(u[0] - ti, u[1] - tj) - Math.hypot(v[0] - ti, v[1] - tj)); W.dirty = true; }
  if (!W.dirty) return; const t0 = performance.now(), lim = all ? 1e9 : 3.2;
  while (W.queue.length || W.job) {
    if (!W.job) { const [a, b] = W.queue.shift(), t = { a, b, boxes: [], mesh: null }; t.sink = new DetailSink((...v) => W.props.tileAdd(t, ...v), (...v) => t.boxes.push(W.world.add(...v))); t.cells = []; for (let i = a * 2; i < a * 2 + 2; i++) for (let j = b * 4; j < b * 4 + 4; j++) t.cells.push([i, j]); W.job = t; }
    const t = W.job; if (t.cells.length) { const [i, j] = t.cells.pop(); block(i, j, t.sink); W.props.loadCell(t, i, j); } else { if (!t.sink.g.empty) { const m = new THREE.Mesh(t.sink.g.build(), W.mat); m.receiveShadow = true; m.matrixAutoUpdate = false; m.visible = false; W.scene.add(m); t.mesh = m; } t.sink = null; W.tiles.set(TK(t.a, t.b), t); W.job = null; }
    if (performance.now() - t0 > lim) return;
  }
  // everything for the new window is ready: switch over in one frame
  W.dirty = false; const [a, b] = W.tc = W.want; NEAR.value.set((a - R) * TILE, (b - R) * TILE, (a + R + 1) * TILE, (b + R + 1) * TILE);
  for (const [k, t] of W.tiles) { const out = Math.abs(t.a - a) > R || Math.abs(t.b - b) > R; if (out) { if (t.mesh) { W.scene.remove(t.mesh); t.mesh.geometry.dispose(); } for (const o of t.boxes) W.world.remove(o); W.props.unloadTile(t); W.tiles.delete(k); } else if (t.mesh) t.mesh.visible = true; }
  W.props.dirty = true;
}
