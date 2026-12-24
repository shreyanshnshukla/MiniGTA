// Static world collision: axis-aligned boxes in a uniform spatial hash. Raycasts, capsule push-out, ground queries.
import { parkHeight, regionAt, CURB, WATER_Y } from '../core/config.js';
const CELL = 40, OFF = 7200, NC = 400, KEY = (a, b) => a * 512 + b;
export class World {
  constructor() { this.grid = new Map(); this.stamp = 0; this.sobj = new Map(); this.st = null; }
  // The city's main volumes arrive as one typed array; per-cell object lists are only made for places something visits.
  setStatic(box, n) {
    const S = new Uint32Array(NC * NC + 1), c = v => Math.min(NC - 1, Math.max(0, Math.floor((v + OFF) / CELL))); const each = f => { for (let k = 0; k < n; k++) { const o = k * 6, a = c(box[o]), b = c(box[o + 3]), d = c(box[o + 2]), e = c(box[o + 5]); for (let i = a; i <= b; i++) for (let j = d; j <= e; j++) f(i * NC + j, k); } };
    each(q => { S[q + 1]++; }); for (let q = 0; q < NC * NC; q++) S[q + 1] += S[q]; const I = new Uint32Array(S[NC * NC]), at = S.slice(0, NC * NC); each((q, k) => { I[at[q]++] = k; }); this.st = { box, S, I };
  }
  _cell(i, j) {
    const k = KEY(i, j); let c = this.grid.get(k); if (c !== undefined) return c; if (!this.st || i < 0 || j < 0 || i >= NC || j >= NC) return undefined; const { box, S, I } = this.st, q = i * NC + j, a = S[q], b = S[q + 1]; if (a === b) { this.grid.set(k, null); return null; }
    c = []; for (let t = a; t < b; t++) { const id = I[t]; let o = this.sobj.get(id); if (!o) { const m = id * 6; o = { x0: box[m], y0: box[m + 1], z0: box[m + 2], x1: box[m + 3], y1: box[m + 4], z1: box[m + 5], tag: null, on: true, m: 0 }; this.sobj.set(id, o); } c.push(o); } this.grid.set(k, c); return c;
  }
  add(x0, y0, z0, x1, y1, z1, tag = null) {
    const o = { x0, y0, z0, x1, y1, z1, tag, on: true, m: 0 };
    for (let i = Math.floor((x0 + OFF) / CELL); i <= Math.floor((x1 + OFF) / CELL); i++) for (let j = Math.floor((z0 + OFF) / CELL); j <= Math.floor((z1 + OFF) / CELL); j++) { let c = this._cell(i, j); if (!c) this.grid.set(KEY(i, j), c = []); c.push(o); }
    return o;
  }
  // plain copies of the static volumes that pass a test (used to pick rooftops for missions and holograms)
  list(f) { const out = [], { box, S } = this.st; void S; for (let k = 0; k < box.length / 6; k++) { const m = k * 6; if (!box[m + 4]) continue; const o = { x0: box[m], y0: box[m + 1], z0: box[m + 2], x1: box[m + 3], y1: box[m + 4], z1: box[m + 5] }; if (f(o)) out.push(o); } return out; }
  remove(o) { for (let i = Math.floor((o.x0 + OFF) / CELL); i <= Math.floor((o.x1 + OFF) / CELL); i++) for (let j = Math.floor((o.z0 + OFF) / CELL); j <= Math.floor((o.z1 + OFF) / CELL); j++) { const c = this.grid.get(KEY(i, j)); if (c) { const k = c.indexOf(o); if (k >= 0) { c[k] = c[c.length - 1]; c.pop(); } } } }
  cell(x, z) { return this._cell(Math.floor((x + OFF) / CELL), Math.floor((z + OFF) / CELL)); }
  // Terrain height without buildings. Returns WATER_Y over water.
  terrain(x, z) { const r = regionAt(x, z); return !r ? WATER_Y : r === 1 ? CURB + parkHeight(x, z) : CURB; }
  // highest roof over a point
  roof(x, z) { let h = 0; const c = this.cell(x, z); if (c) for (const b of c) if (b.on && x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1 && b.y1 > h) h = b.y1; return h; }
  overWater(x, z) { return this.terrain(x, z) <= WATER_Y + .01; }
  // Highest walkable surface at or below y
  ground(x, z, y, r = .3) {
    let g = this.terrain(x, z), hit = null;
    const c = this.cell(x, z); if (c) for (const b of c) if (b.on && x > b.x0 - r && x < b.x1 + r && z > b.z0 - r && z < b.z1 + r && b.y1 <= y + .05 && b.y1 > g) { g = b.y1; hit = b; }
    this.hit = hit; return g;
  }
  // Ray vs world. d must be normalised. Returns {t, x,y,z, nx,ny,nz, box} or null
  ray(ox, oy, oz, dx, dy, dz, max, filter) {
    let best = max, box = null, ax = 0, sg = 0; const st = ++this.stamp;
    let i = Math.floor((ox + OFF) / CELL), j = Math.floor((oz + OFF) / CELL);
    const si = dx > 0 ? 1 : -1, sj = dz > 0 ? 1 : -1;
    let tx = Math.abs(dx) > 1e-9 ? ((i + (dx > 0 ? 1 : 0)) * CELL - OFF - ox) / dx : 1e9, tz = Math.abs(dz) > 1e-9 ? ((j + (dz > 0 ? 1 : 0)) * CELL - OFF - oz) / dz : 1e9;
    const ddx = Math.abs(dx) > 1e-9 ? CELL / Math.abs(dx) : 1e9, ddz = Math.abs(dz) > 1e-9 ? CELL / Math.abs(dz) : 1e9;
    let t = 0;
    for (let n = 0; n < 400 && t <= best; n++) {
      const c = this._cell(i, j);
      if (c) for (const b of c) {
        if (!b.on || b.m === st) continue; b.m = st; if (filter && !filter(b)) continue;
        let t0 = 0, t1 = best, a = -1, s = 0;
        for (let k = 0; k < 3; k++) {
          const o = k === 0 ? ox : k === 1 ? oy : oz, d = k === 0 ? dx : k === 1 ? dy : dz, lo = k === 0 ? b.x0 : k === 1 ? b.y0 : b.z0, hi = k === 0 ? b.x1 : k === 1 ? b.y1 : b.z1;
          if (Math.abs(d) < 1e-9) { if (o < lo || o > hi) { t0 = 1; t1 = 0; break; } continue; }
          let p = (lo - o) / d, q = (hi - o) / d, ss = -1; if (p > q) { const w = p; p = q; q = w; ss = 1; }
          if (p > t0) { t0 = p; a = k; s = ss; } if (q < t1) t1 = q; if (t0 > t1) break;
        }
        if (t0 <= t1 && a >= 0 && t0 < best) { best = t0; box = b; ax = a; sg = s; }
      }
      if (tx < tz) { t = tx; tx += ddx; i += si; } else { t = tz; tz += ddz; j += sj; }
    }
    // ground plane / water
    if (dy < -1e-5) { const gy = this.terrain(ox + dx * Math.min(best, -oy / dy), oz + dz * Math.min(best, -oy / dy)); const tg = (gy - oy) / dy; if (tg >= 0 && tg < best) return { t: tg, x: ox + dx * tg, y: gy, z: oz + dz * tg, nx: 0, ny: 1, nz: 0, box: null, ground: true }; }
    if (!box) return null;
    return { t: best, x: ox + dx * best, y: oy + dy * best, z: oz + dz * best, nx: ax === 0 ? sg : 0, ny: ax === 1 ? sg : 0, nz: ax === 2 ? sg : 0, box };
  }
  // Push a vertical capsule (feet at p.y, height h, radius r) out of boxes. Mutates p and v. Returns contact info.
  resolve(p, v, r, h, step = .45) {
    const out = { wall: null, nx: 0, nz: 0, hitSpeed: 0, ceil: false };
    for (let it = 0; it < 3; it++) {
      let any = false;
      for (const [ox, oz] of [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]]) {
        const c = this.cell(p.x + ox, p.z + oz); if (!c) continue;
        for (const b of c) {
          if (!b.on || p.y + h <= b.y0 || p.y >= b.y1 - .001) continue;
          const cx = Math.max(b.x0, Math.min(p.x, b.x1)), cz = Math.max(b.z0, Math.min(p.z, b.z1)); let dx = p.x - cx, dz = p.z - cz; const d2 = dx * dx + dz * dz;
          if (d2 >= r * r) continue;
          if (b.y1 - p.y <= step && v.y <= 1) { p.y = b.y1; if (v.y < 0) v.y = 0; any = true; continue; }
          const topPen = b.y1 - p.y, botPen = p.y + h - b.y0;
          if (d2 > 1e-8) { const d = Math.sqrt(d2), k = (r - d) / d; dx *= k; dz *= k; if (Math.hypot(dx, dz) > botPen && v.y > 0) { p.y = b.y0 - h; out.hitSpeed = Math.max(out.hitSpeed, v.y); v.y = Math.min(0, v.y); out.ceil = true; any = true; continue; } p.x += dx; p.z += dz; const l = Math.hypot(dx, dz) || 1; this._slide(v, dx / l, 0, dz / l, out, b); }
          else { // centre is inside: leave through the nearest face
            const e = [p.x - b.x0 + r, b.x1 - p.x + r, p.z - b.z0 + r, b.z1 - p.z + r, topPen, botPen]; let m = 0; for (let k = 1; k < 6; k++) if (e[k] < e[m]) m = k;
            if (m === 0) { p.x = b.x0 - r; this._slide(v, -1, 0, 0, out, b); } else if (m === 1) { p.x = b.x1 + r; this._slide(v, 1, 0, 0, out, b); } else if (m === 2) { p.z = b.z0 - r; this._slide(v, 0, 0, -1, out, b); } else if (m === 3) { p.z = b.z1 + r; this._slide(v, 0, 0, 1, out, b); }
            else if (m === 4) { p.y = b.y1; out.hitSpeed = Math.max(out.hitSpeed, -v.y); if (v.y < 0) v.y = 0; } else { p.y = b.y0 - h; if (v.y > 0) v.y = 0; out.ceil = true; }
          }
          any = true;
        }
      }
      if (!any) break;
    }
    return out;
  }
  _slide(v, nx, ny, nz, out, b) { const d = v.x * nx + v.z * nz; if (d < 0) { out.hitSpeed = Math.max(out.hitSpeed, -d); v.x -= d * nx; v.z -= d * nz; } out.wall = b; out.nx = nx; out.nz = nz; }
}
