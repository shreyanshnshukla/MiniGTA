// Hand-authored places. Real public landmarks are simplified interpretations at reduced scale;
// Aerie Tower, Raizada Aerospace and the Downtown Spire are original designs for this game.
import * as THREE from 'three';
import { AV, ST, AVH, STH, CURB, WATER_Y } from '../core/config.js';
import { Geo, S, rect, chamfer, ngon, inset } from './facade.js';

export const AERIE = { x: -300, z: -550, top: 392, deckY: 330, hangar: { x0: -326, x1: -274, z0: -568, z1: -532, y0: 330, y1: 344 }, pad: { x: -352, z: -550, r: 24 } };
// blocks (i,j) taken out of the procedural fill
const RES = new Set(['-2,-6', '0,5', '-1,1', '1,1', '2,4', '-1,17', '-3,8', '1,-3']);
export const reserved = (i, j) => RES.has(i + ',' + j);
export const PLAZA = { x0: -200 + AVH, x1: -AVH, z0: 100 + STH, z1: 200 - STH };
export const CONSTRUCTION = { x: -500, z: 850 };

export function buildLandmarks(world, light, addProp, billboards) {
  const G = [], geo = () => { const g = new Geo(); G.push(g); return g; };
  const bb = p => { let a = 1e9, b = 1e9, c = -1e9, d = -1e9; p.forEach(q => { a = Math.min(a, q[0]); c = Math.max(c, q[0]); b = Math.min(b, q[1]); d = Math.max(d, q[1]); }); return [a, b, c, d]; };
  const solid = (p, y0, y1, tag) => { const [a, b, c, d] = bb(p); light.stamp(a, b, c, d, y1); return world.add(a, y0, b, c, y1, d, tag); };

  // ───────── Aerie Tower: three sail-shaped blades around a core, a clear hangar slot near the top and a cantilevered pad.
  {
    const g = geo(), { x, z, deckY, top } = AERIE, glass = [.3, .44, .5], bone = [.78, .77, .73];
    const o = { style: S.GLASS, seed: .37, bay: 1.7, floor: 4.2, col: glass, trim: bone, roofCol: [.3, .3, .3] };
    const pod = chamfer(x - 74, z - 34, x + 74, z + 34, 10); g.walls(pod, CURB, 9, { style: S.SHOP, seed: .6, bay: 9, floor: 8.8, col: bone }); g.tower(pod, 9, 26, { ...o, style: S.STONE, bay: 3, col: bone, v0: 9 }); solid(pod, 0, 26);
    // main shaft leans in as it rises, plan rotates slightly every storey band
    const lv = 18; let prev = null;
    for (let k = 0; k <= lv; k++) {
      const t = k / lv, y = 26 + (deckY - 26) * t, r = 30 - 7 * t + Math.sin(t * 3.14) * 2.5, p = ngon(x, z, r, 6, .5236 + t * .9, 1.12, .82);
      if (prev) { g.walls(prev.p, prev.y, y, { ...o, v0: prev.y }, p); for (let e = 0; e < 6; e += 2) g.beam([prev.p[e][0], prev.y, prev.p[e][1]], [p[e][0], y, p[e][1]], 1.7, { style: S.PLAIN, col: bone, seed: .2 }); solid(rect(x - r * .92, z - r * .7, x + r * .92, z + r * .7), prev.y, y); }
      prev = { p, y };
    }
    // hangar slab, roof slab, back wall, side fins (open to the west)
    const H = AERIE.hangar, st = { style: S.PLAIN, seed: .5, bay: 4, floor: 4, col: [.5, .5, .5] };
    g.box(H.x0 - 6, deckY - 3.4, H.z0 - 3, H.x1 + 3, deckY, H.z1 + 3, { ...st, col: bone, bottom: 1, topCol: [.16, .165, .17] }); world.add(H.x0 - 6, deckY - 3.4, H.z0 - 3, H.x1 + 3, deckY, H.z1 + 3, 'hangar');
    g.box(H.x0 - 7, H.y1, H.z0 - 3, H.x1 + 3, H.y1 + 3, H.z1 + 3, { ...st, col: bone, bottom: 1 }); world.add(H.x0 - 7, H.y1, H.z0 - 3, H.x1 + 3, H.y1 + 3, H.z1 + 3, 'hangar'); light.stamp(H.x0 - 7, H.z0 - 3, H.x1 + 3, H.z1 + 3, H.y1 + 3);
    for (const [a, b, c, d] of [[H.x0 - 2, H.z0 - 2, H.x1 + 2, H.z0], [H.x0 - 2, H.z1, H.x1 + 2, H.z1 + 2]]) {
      for (let q = 0; q < 6; q++) { const w = (c - a) / 6; if (q % 2 === 0 || q === 5) g.box(a + q * w, deckY, b, a + (q + 1) * w, H.y1, d, { ...st, col: [.3, .31, .32], bay: 2 }); else { g.box(a + q * w, deckY, b, a + (q + 1) * w, deckY + 1, d, { ...st, col: [.22, .22, .23] }); g.box(a + q * w, H.y1 - 2, b, a + (q + 1) * w, H.y1, d, { ...st, col: [.22, .22, .23], bottom: 1 }); } }
      world.add(a, deckY, b, c, H.y1, d, 'hangar'); }
    g.box(H.x1, deckY, H.z0 - 2, H.x1 + 2, H.y1, H.z1 + 2, { ...st, col: [.3, .31, .32] }); world.add(H.x1, deckY, H.z0 - 2, H.x1 + 2, H.y1, H.z1 + 2, 'hangar');
    // crown: three blades
    for (let k = 0; k < 3; k++) {
      const a = k * 2.094 + .4, c = Math.cos(a), s = Math.sin(a), px = x + c * 13, pz = z + s * 9, hh = top + (k === 0 ? 62 : k === 1 ? 30 : 8), b = ngon(px, pz, 11, 5, a, 1, .62), y0 = H.y1 + 3;
      g.walls(b, y0, hh, { ...o, v0: y0 }, ngon(px - c * 6, pz - s * 4, 1.6, 5, a)); g.cap(ngon(px - c * 6, pz - s * 4, 1.6, 5, a), hh, { col: bone, style: S.METAL }); solid(rect(px - 7, pz - 5, px + 7, pz + 5), y0, y0 + (hh - y0) * .6);
      const e = ngon(px, pz, 11.2, 5, a), f = ngon(px - c * 6, pz - s * 4, 1.7, 5, a); g.beam([e[0][0], y0, e[0][1]], [f[0][0], hh, f[0][1]], .5, { style: S.NEON, col: [1, .74, .36] });
      if (!k) addProp('beacon', px - c * 6, hh + 1, pz - s * 4, 0, 1.6);
    }
    // landing pad
    const P = AERIE.pad, disc = ngon(P.x, P.z, P.r, 24), D = deckY; g.walls(disc, D - 2, D, { ...st, col: bone }); g.cap(disc, D, { style: S.DECK, col: [.15, .155, .16] }); g.under(disc, D - 2, { style: S.PLAIN, col: [.3, .3, .3] });
    g.box(P.x + 16, D - 2, P.z - 9, H.x0 - 5, D - .02, P.z + 9, { ...st, col: bone, top: S.DECK, topCol: [.15, .155, .16], bottom: 1 }); world.add(P.x + 14, D - 2, P.z - 9, H.x0 - 5, D, P.z + 9, 'pad');
    for (const [q, w] of [[.97, .34], [.72, .7], [.4, .9]]) world.add(P.x - P.r * q, D - 2, P.z - P.r * w, P.x + P.r * q, D, P.z + P.r * w, 'pad'); light.stamp(P.x - 18, P.z - 18, P.x + 18, P.z + 18, 0);
    const ring = (r, w, col, sty, yy) => { for (let k = 0; k < 40; k++) { const a = k / 40 * 6.2832, b = (k + 1) / 40 * 6.2832, q = (t, rr) => [P.x + Math.sin(t) * rr, yy, P.z + Math.cos(t) * rr]; g.quad(q(a, r), q(b, r), q(b, r - w), q(a, r - w), [0, 1, 0], [0, 0, 1, 0, 1, 1, 0, 1], [sty, .1, 4, 4], col); } };
    ring(P.r - .6, .5, [1, .72, .32], S.NEON, D + .04); ring(15, .7, [.85, .84, .8], S.PLAIN, D + .03);
    // pad glyph: a folded-wing chevron, the Aerie mark
    for (const s of [1, -1]) for (let k = 0; k < 3; k++) { const a = [P.x + 6 - k * 4.2, P.z], w = 1.5, e = 7 - k * 1.4; g.quad([a[0], D + .05, a[1]], [a[0] - w, D + .05, a[1]], [a[0] - e - w, D + .05, a[1] + s * e], [a[0] - e, D + .05, a[1] + s * e], [0, 1, 0], [0, 0, 1, 0, 1, 1, 0, 1], [S.PLAIN, .1, 4, 4], [.93, .6, .18]); if (s < 0) g.flipLast(); }
    for (const sz of [-1, 1]) g.beam([P.x + 4, D - 2, P.z + sz * 8], [x - 20, D - 44, z + sz * 6], 1.6, { style: S.PLAIN, col: bone });
    billboards.push({ kind: 'mark', x: x - 26.5, y: 300, z: z, w: 15, h: 15, ry: -Math.PI / 2 }, { kind: 'mark', x: x + 26, y: 296, z: z, w: 15, h: 15, ry: Math.PI / 2 }, { kind: 'aerie', x: x, y: 20, z: z + 34.3, w: 40, h: 6, ry: 0 }, { kind: 'aerie', x: x, y: 20, z: z - 34.3, w: 40, h: 6, ry: Math.PI });
  }
  // ───────── Empire State Building
  {
    const g = geo(), x = 100, z = 550, col = [.66, .62, .55], o = { style: S.STONE, seed: .21, bay: 3, floor: 3.8, col, trim: col, roofCol: [.3, .28, .26] };
    const T = [[82, 41, 5, 26], [66, 34, 26, 92], [50, 30, 92, 118], [40, 26, 118, 282], [32, 21, 282, 300], [22, 16, 300, 312]];
    T.forEach(([w, d, a, b], k) => { const p = k > 2 ? chamfer(x - w, z - d, x + w, z + d, 6) : rect(x - w * .95, z - d, x + w * .95, z + d); if (!k) g.walls(p, CURB, 5, { ...o, style: S.SHOP, bay: 6, floor: 5 }); g.tower(p, a, b, { ...o, v0: a }); solid(p, k ? a : 0, b); });
    for (const s of [-1, 1]) for (const e of [-1, 1]) g.box(x + s * 40 - 1.4, 118, z + e * 11 - 5, x + s * 40 + 1.4, 270, z + e * 11 + 5, { ...o, bay: 2.5 });
    const c1 = ngon(x, z, 11, 8, .39), c2 = ngon(x, z, 7.5, 8, .39); g.walls(c1, 312, 340, { ...o, style: S.NEON, col: [.95, .8, .55] }, c2); for (let k = 0; k < 8; k++) g.beam([c1[k][0], 312, c1[k][1]], [c2[k][0], 341, c2[k][1]], 1.2, { style: S.METAL, col: [.6, .6, .6] });
    g.walls(c2, 340, 350, { ...o, style: S.METAL, col: [.55, .55, .55] }, ngon(x, z, 2, 8, .39)); g.beam([x, 348, z], [x, 402, z], 1.3, { style: S.METAL, col: [.5, .5, .52] }); solid(rect(x - 8, z - 8, x + 8, z + 8), 312, 346); addProp('beacon', x, 403, z, 0, 1.6);
    for (const [w, d, y] of [[31, 20, 282.2], [39, 25, 262]]) { const p = chamfer(x - w - .3, z - d - .3, x + w + .3, z + d + .3, 6); g.walls(p, y, y + 1.2, { style: S.NEON, seed: 0, bay: 3, floor: 3, col: [.95, .75, .45] }); }
  }
  // ───────── Times Square: a real plaza with a stair, screen tower and signed facades (billboard panels are added by billboards.js)
  {
    const g = geo(), P = PLAZA, dark = [.2, .2, .22];
    const blocks = [[P.x0 + 70, P.z0 + 3, P.x1 - 4, P.z1 - 3, 128, S.GLASS], [P.x0 + 44, P.z0 + 22, P.x0 + 69, P.z1 - 22, 86, S.FIN]];
    for (const [a, b, c, d, h, st] of blocks) { const p = rect(a, b, c, d); g.walls(p, CURB, 7, { style: S.SHOP, seed: a, bay: 6, floor: 7, col: dark }); g.tower(p, 7, h, { style: st, seed: .3 + a % 1, bay: 1.8, floor: 4, col: [.34, .42, .5], trim: dark }); solid(p, 0, h); }
    for (let k = 0; k < 14; k++) { const w = .85, x = P.x0 + 16 + k * w, h = CURB + .34 * (k + 1); g.box(x, CURB, P.z0 + 26, x + w, h, P.z1 - 26, { style: S.PLAIN, seed: 0, bay: 9, floor: 9, col: [.86, .5, .16] }); world.add(x, 0, P.z0 + 26, x + w, h, P.z1 - 26); }
    const put = (x, y, z, w, h, ry, kind = 'ad') => billboards.push({ kind, x, y, z, w, h, ry });
    put(P.x0 + 43.4, 40, (P.z0 + P.z1) / 2, 40, 58, -Math.PI / 2, 'mega'); put(P.x0 + 43.4, 9, (P.z0 + P.z1) / 2, 40, 5, -Math.PI / 2, 'ticker');
    for (let j = -2; j <= 4; j++) for (const s of [-1, 1]) { // west and east facades along the avenue
      const x = -200 + s * (AVH + 4.15), z = j * 100 + 50; if (s > 0 && j === 1) continue;
      for (let k = 0; k < 3; k++) { const h = [9, 14, 7][(k + j + 9) % 3], w = [16, 20, 24][(k * 2 + j + 9) % 3]; put(x - s * .5, 13 + ((k * 5 + j * 3 + 20) % 9) + h / 2, z - 27 + k * 27, w, h, s > 0 ? -Math.PI / 2 : Math.PI / 2); }
    }
    put(P.x1 - 40, 58, P.z1 - 2.5, 44, 24, 0); put(P.x1 - 40, 58, P.z0 + 2.5, 44, 24, Math.PI);
  }
  // ───────── Grand Central Terminal
  {
    const g = geo(), x = 300, z = 150, w = 72, d = 33, st = [.68, .63, .54], o = { style: S.PLAIN, seed: .4, bay: 4, floor: 4, col: st, trim: st, roofCol: [.32, .4, .36] };
    g.tower(rect(x - w, z - d, x + w, z + d), CURB, 27, { ...o, parapet: 1.6 }); solid(rect(x - w, z - d, x + w, z + d), 0, 27);
    g.tower(rect(x - 30, z - 20, x + 30, z + 20), 27, 36, o); solid(rect(x - 30, z - 20, x + 30, z + 20), 27, 36);
    for (const s of [1, -1]) {
      const zf = z + s * (d + .1), F = (x0, y0, x1, y1, off, sty, col, bay = 1.6) => { const zz = zf + s * off, a = s > 0 ? x0 : x1, b = s > 0 ? x1 : x0; g.quad([a, y0, zz], [b, y0, zz], [b, y1, zz], [a, y1, zz], [0, 0, s], [0, 0, x1 - x0, 0, x1 - x0, y1 - y0, 0, y1 - y0], [sty, .3, bay, 2.4], col); };
      for (const cx of [-34, 0, 34]) { // three great arched windows
        F(x + cx - 9, 6, x + cx + 9, 17, .05, S.GLASS, [.4, .36, .28]); for (let k = 0; k < 10; k++) { const a = k / 10 * Math.PI, b = (k + 1) / 10 * Math.PI, P = (t, r) => [x + cx + Math.cos(t) * r * s, 17 + Math.sin(t) * r * .75, zf + s * .05]; g.tri(P(a, 0), P(a, 9), P(b, 9), [0, 0, s], [0, 0, 9, 0, 9, 3], [S.GLASS, .3, 1.6, 2.4], [.4, .36, .28]); }
      }
      for (const cx of [-52, -48, -20, -14, 14, 20, 48, 52]) { const c = ngon(x + cx, zf + s * 1.1, 1.15, 10); g.walls(c, 4, 23, { ...o, bay: 1 }, ngon(x + cx, zf + s * 1.1, .95, 10)); g.box(x + cx - 1.7, 23, zf + s * 1.1 - 1.5, x + cx + 1.7, 24, zf + s * 1.1 + 1.5, o); g.box(x + cx - 1.6, CURB, zf + s * 1.1 - 1.5, x + cx + 1.6, 4, zf + s * 1.1 + 1.5, o); }
      g.box(x - 58, 24, zf + (s > 0 ? 0 : -2.8), x + 58, 26.5, zf + (s > 0 ? 2.8 : 0), { ...o, bottom: 1 });
      // clock with flanking stone blocks
      const c = ngon(0, 0, 3.6, 20); for (let k = 0; k < 20; k++) { const a = c[k], b = c[(k + 1) % 20], zz = zf + s * 2.9; g.tri([x, 32, zz], [x + a[0] * s, 32 + a[1], zz], [x + b[0] * s, 32 + b[1], zz], [0, 0, s], [0, 0, 1, 0, 1, 1], [S.NEON, 0, 4, 4], [.98, .9, .68]); }
      for (const q of [-1, 1]) g.box(x + q * 7 - 3, 28, zf - (s > 0 ? 0 : 3), x + q * 7 + 3, 32 + (q < 0 ? 1 : 0), zf + (s > 0 ? 3 : 0), o); g.box(x - 11, 26.5, zf - (s > 0 ? 1 : 2), x + 11, 28.2, zf + (s > 0 ? 2 : 1), o);
      g.beam([x, 32, zf + s * 3], [x, 34.6, zf + s * 3], .25, { style: S.PLAIN, col: [.1, .1, .1] }); g.beam([x, 32, zf + s * 3], [x + 1.7 * s, 31.4, zf + s * 3], .3, { style: S.PLAIN, col: [.1, .1, .1] });
      F(x - 60, CURB, x + 60, 4.2, .03, S.SHOP, [.4, .34, .25], 10);
    }
    billboards.push({ kind: 'terminal', x, y: 25.3, z: z + d + 3.1, w: 46, h: 1.9, ry: 0 }, { kind: 'terminal', x, y: 25.3, z: z - d - 3.1, w: 46, h: 1.9, ry: Math.PI });
  }
  // ───────── Raizada Aerospace: wing-shaped low campus with a test-cell tower
  {
    const g = geo(), x = 500, z = 450, w = [.8, .8, .78];
    const o = { style: S.STRIP, seed: .8, bay: 6, floor: 4.4, col: w, trim: w, roofCol: [.4, .4, .4] };
    g.tower(rect(x - 78, z - 30, x + 30, z + 30), CURB, 24, o); solid(rect(x - 78, z - 30, x + 30, z + 30), 0, 24);
    const A = chamfer(x + 34, z - 32, x + 80, z + 32, 12); g.walls(A, CURB, 118, { ...o, style: S.GLASS, bay: 1.7, col: [.4, .5, .55] }, inset(A, 6)); g.cap(inset(A, 6), 118, { col: w }); solid(A, 0, 118);
    for (let k = 0; k < 7; k++) g.beam([x - 74 + k * 15, 24, z - 27], [x - 70 + k * 15, 33, z + 27], 1.4, { style: S.PLAIN, col: [.93, .6, .18] });
    billboards.push({ kind: 'raizada', x: x - 24, y: 19, z: z + 30.4, w: 62, h: 7, ry: 0 }, { kind: 'raizada', x: x + 57, y: 104, z: z + 29, w: 34, h: 6, ry: 0 }, { kind: 'raizada', x: x + 57, y: 104, z: z - 29, w: 34, h: 6, ry: Math.PI });
  }
  // ───────── Downtown Spire: twisted square needle
  {
    const g = geo(), x = -100, z = 1750, o = { style: S.GLASS, seed: .55, bay: 1.6, floor: 4.2, col: [.36, .48, .58], trim: [.6, .62, .64] };
    const pod = rect(x - 40, z - 34, x + 40, z + 34); g.walls(pod, CURB, 8, { style: S.SHOP, seed: .9, bay: 8, floor: 8, col: [.4, .4, .42] }); g.tower(pod, 8, 22, { ...o, style: S.LOUVER, bay: 4 }); solid(pod, 0, 22);
    let prev = null; for (let k = 0; k <= 14; k++) { const t = k / 14, y = 22 + 330 * t, p = ngon(x, z, 33 - 12 * t, 8, .3927 + t * .7854, 1, 1); if (prev) { g.walls(prev.p, prev.y, y, { ...o, v0: prev.y }, p); const r = (33 - 12 * t) * .84; solid(rect(x - r, z - r, x + r, z + r), prev.y, y); } prev = { p, y }; }
    g.cap(prev.p, prev.y, { col: [.4, .4, .4] }); g.walls(ngon(x, z, 8, 8), 352, 358, { ...o, style: S.NEON, col: [.6, .85, 1] }); g.beam([x, 352, z], [x, 440, z], 2, { style: S.METAL, col: [.6, .62, .64] }); addProp('beacon', x, 441, z, 0, 1.8);
  }
  // ───────── A stainless art-deco crown east of Grand Central
  {
    const g = geo(), x = 300, z = -250, o = { style: S.STONE, seed: .66, bay: 2.8, floor: 3.7, col: [.6, .59, .56], trim: [.5, .5, .5] }, chrome = { style: S.METAL, seed: .1, bay: 4, floor: 4, col: [.72, .74, .77] };
    [[58, 34, 0, 60], [40, 28, 60, 96], [22, 20, 96, 214]].forEach(([w, d, a, b]) => { const p = rect(x - w, z - d, x + w, z + d); if (!a) g.walls(p, CURB, 5, { ...o, style: S.SHOP, bay: 6, floor: 5 }); g.tower(p, a || 5, b, { ...o, v0: a }); solid(p, a, b); });
    let y = 214; for (let k = 0; k < 6; k++) { const r = 20 - k * 3.1, p = ngon(x, z, r * 1.3, 4, .7854), q = ngon(x, z, (r - 3.1) * 1.3 + 1.5, 4, .7854), h = 12 - k * .6; g.walls(p, y, y + h, chrome, q); g.cap(q, y + h, chrome); for (let e = 0; e < 4; e++) for (let t = -1; t <= 1; t++) { const a = e * 1.5708, c = Math.cos(a), s = Math.sin(a), f = r * .92 - 1.4, px = x + c * f - s * t * r * .5, pz = z + s * f + c * t * r * .5; g.beam([px, y + 1, pz], [px - c * 1.6, y + h * .72, pz - s * 1.6], 1.2, { style: S.NEON, col: [1, .9, .7] }); } y += h; }
    g.walls(ngon(x, z, 3, 8), y, y + 46, chrome, ngon(x, z, .3, 8)); solid(rect(x - 14, z - 14, x + 14, z + 14), 214, y - 10); addProp('beacon', x, y + 46, z, 0, 1.2);
  }
  // ───────── Construction site (designated destruction zone): steel frame + tower crane
  {
    const g = geo(), { x, z } = CONSTRUCTION, rust = { style: S.PLAIN, col: [.45, .2, .13], seed: .2 }, sl = { style: S.PLAIN, seed: .3, bay: 4, floor: 4, col: [.5, .49, .47] };
    for (let f = 0; f < 9; f++) { const y = CURB + f * 5; for (let i = 0; i < 6; i++) for (let k = 0; k < 4; k++) { const px = x - 50 + i * 20, pz = z - 27 + k * 18; if (f < 8) g.beam([px, y, pz], [px, y + 5, pz], .7, rust); if (i < 5) g.beam([px, y + 5, pz], [px + 20, y + 5, pz], .5, rust); if (k < 3) g.beam([px, y + 5, pz], [px, y + 5, pz + 18], .5, rust); } if (f && f < 6) { g.box(x - 50, y - .3, z - 27, x + 50, y, z + 27, { ...sl, bottom: 1 }); world.add(x - 50, y - .3, z - 27, x + 50, y, z + 27); } }
    const cx = x + 66, cz = z, Y = { style: S.PLAIN, col: [.92, .66, .12], seed: .1 }; for (let y = 0; y < 90; y += 4) { for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) g.beam([cx + a, y, cz + b], [cx + a, y + 4, cz + b], .25, Y); g.beam([cx - 1, y, cz - 1], [cx + 1, y + 4, cz - 1], .15, Y); g.beam([cx - 1, y, cz + 1], [cx + 1, y + 4, cz + 1], .15, Y); }
    world.add(cx - 1.2, 0, cz - 1.2, cx + 1.2, 90, cz + 1.2); g.beam([cx + 18, 90, cz], [cx - 66, 90, cz], .5, Y); g.beam([cx + 18, 92.5, cz], [cx - 66, 91, cz], .35, Y); for (let k = 0; k < 20; k++) g.beam([cx + 16 - k * 4, 90, cz], [cx + 14 - k * 4, 92, cz], .2, Y); g.beam([cx, 90, cz], [cx, 101, cz], .6, Y); g.beam([cx, 101, cz], [cx - 50, 91.5, cz], .15, Y); g.beam([cx, 101, cz], [cx + 17, 92, cz], .15, Y); g.box(cx + 12, 87, cz - 1.5, cx + 18, 90, cz + 1.5, { ...sl, bottom: 1 }); g.beam([cx - 44, 90, cz], [cx - 44, 60, cz], .12, { style: S.PLAIN, col: [.1, .1, .1] }); addProp('beacon', cx, 102, cz, 0, 1);
  }
  // ───────── Pier 60 proving ground
  {
    const g = geo(), p = [-1200, 590, -925, 690], deck = { style: S.PLAIN, seed: .2, bay: 4, floor: 4, col: [.42, .4, .37], topCol: [.36, .345, .32] };
    g.box(p[0], WATER_Y - 2, p[1], p[2], CURB, p[3], deck); world.add(p[0], WATER_Y - 2, p[1], p[2], CURB, p[3], 'pier'); for (let k = 0; k < 14; k++) for (const zz of [p[1] - .8, p[3] + .8]) { g.walls(ngon(p[0] + 10 + k * 20, zz, .7, 8), WATER_Y - 2, 1.2, { ...deck, col: [.25, .2, .16] }); }
    g.box(-960, CURB, 596, -936, 9, 612, { ...deck, style: S.LOUVER, col: [.3, .4, .42], top: S.ROOF }); world.add(-960, 0, 596, -936, 9, 612); billboards.push({ kind: 'range', x: -948, y: 6.8, z: 612.2, w: 20, h: 3, ry: 0 });
    for (const zz of [300, 420, -80, -1180]) { g.box(-1090, WATER_Y - 2, zz, -920, CURB, zz + 34, deck); world.add(-1090, WATER_Y - 2, zz, -920, CURB, zz + 34); g.box(-1080, CURB, zz + 4, -945, 9, zz + 30, { ...deck, style: S.STRIP, bay: 5, floor: 4.5, col: [.45, .5, .5], top: S.ROOF, topCol: [.4, .42, .42] }); world.add(-1080, 0, zz + 4, -945, 9, zz + 30); light.stamp(-1080, zz + 4, -945, zz + 30, 9); }
  }
  // ───────── Bridges
  const bridge = (z, xa, xb, ta, tb, H, deckY, style) => {
    const g = geo(), stone = style === 'stone', c = stone ? [.52, .45, .37] : [.33, .38, .4], o = { style: stone ? S.PLAIN : S.METAL, seed: .3, bay: 4, floor: 4, col: c }, hw = 14;
    const dy = x => deckY * Math.min(1, Math.max(0, Math.min((x - xa) / (ta - xa) * 1.15, (xb - x) / (xb - tb) * 1.15)) ** .8) + 4 * Math.sin(Math.min(1, Math.max(0, (x - ta) / (tb - ta))) * Math.PI);
    const N = 64; for (let k = 0; k < N; k++) { const x0 = xa + (xb - xa) * k / N, x1 = xa + (xb - xa) * (k + 1) / N, y0 = dy(x0), y1 = dy(x1);
      g.quad([x0, y0, z + hw], [x1, y1, z + hw], [x1, y1, z - hw], [x0, y0, z - hw], [0, 1, 0], [x0, 0, x1, 0, x1, 28, x0, 28], [S.PLAIN, .1, 4, 4], [.2, .2, .21]);
      for (const s of [1, -1]) { g.beam([x0, y0 - 1, z + s * hw], [x1, y1 - 1, z + s * hw], 1, o, 3); g.beam([x0, y0 + 3.4, z + s * 5], [x1, y1 + 3.4, z + s * 5], .3, o); if (k % 2 === 0) { g.beam([x0, y0, z + s * hw], [x1, y1 + 3, z + s * hw], .22, o); g.beam([x0, y0, z + s * 5], [x0, y0 + 3.4, z + s * 5], .25, o); } g.quad(...(s > 0 ? [[x0, y0 + .03, z + 9.6], [x1, y1 + .03, z + 9.6], [x1, y1 + .03, z + 9.4], [x0, y0 + .03, z + 9.4]] : [[x0, y0 + .03, z - 9.4], [x1, y1 + .03, z - 9.4], [x1, y1 + .03, z - 9.6], [x0, y0 + .03, z - 9.6]]), [0, 1, 0], [0, 0, 1, 0, 1, 1, 0, 1], [S.PLAIN, 0, 4, 4], [.8, .8, .78]); }
      g.quad([x0, y0 - 2, z - hw], [x1, y1 - 2, z - hw], [x1, y1 - 2, z + hw], [x0, y0 - 2, z + hw], [0, -1, 0], [0, 0, 1, 0, 1, 1, 0, 1], [S.PLAIN, 0, 4, 4], [.2, .18, .16]);
      world.add(x0, Math.min(y0, y1) - 3, z - hw, x1, Math.max(y0, y1), z + hw, 'bridge'); }
    for (const tx of [ta, tb]) {
      const D = dy(tx);
      if (stone) { // granite tower with two pointed arches
        const w = 7; g.box(tx - w - 2, WATER_Y - 3, z - 21, tx + w + 2, D - 3, z + 21, o); world.add(tx - w - 2, WATER_Y - 3, z - 21, tx + w + 2, D - 3, z + 21, 'bridge');
        for (const [a, b] of [[-20, -14.5], [-3, 3], [14.5, 20]]) { g.box(tx - w, D - 3, z + a, tx + w, H - 6, z + b, o); world.add(tx - w, D - 3, z + a, tx + w, H - 6, z + b, 'bridge'); }
        for (const s of [-1, 1]) for (let k = 0; k < 8; k++) { const t = k / 8, zz = z + s * 8.75, ww = 5.75 * (1 - Math.pow(t, 1.7)), y = H - 24 + k * 2.3; for (const q of [-1, 1]) { const a = zz + q * ww, b = zz + q * 5.75; if (Math.abs(b - a) > .1) g.box(tx - w, y, Math.min(a, b), tx + w, y + 2.35, Math.max(a, b), { ...o, bottom: 1 }); } }
        g.box(tx - w, H - 6, z - 20, tx + w, H, z + 20, { ...o, bottom: 1 }); g.box(tx - w - 1, H, z - 21, tx + w + 1, H + 1.6, z + 21, { ...o, bottom: 1 }); world.add(tx - w, H - 6, z - 20, tx + w, H + 1.6, z + 20, 'bridge');
      } else { for (const s of [-1, 1]) { g.box(tx - 3, WATER_Y - 3, z + s * 17 - 2.4, tx + 3, H, z + s * 17 + 2.4, o); world.add(tx - 3, WATER_Y - 3, z + s * 17 - 2.4, tx + 3, H, z + s * 17 + 2.4, 'bridge'); } for (let y = D + 14; y < H; y += 20) { g.beam([tx, y, z - 17], [tx, y + 18, z + 17], 1.4, o); g.beam([tx, y + 18, z - 17], [tx, y, z + 17], 1.4, o); } g.box(tx - 3, H - 5, z - 17, tx + 3, H, z + 17, { ...o, bottom: 1 }); }
      addProp('beacon', tx, H + 3, z, 0, 1);
    }
    for (let k = 1; k < 50; k++) for (const s of [-1, 1]) { const x = xa + (xb - xa) * (k + (s > 0 ? .5 : 0)) / 50; addProp('decklamp', x, dy(x) + 5.5, z + s * (hw - 1.5), 0, 1); }
    // main cables (parabolic), suspenders and a string of lamps
    const cy = x => x < ta ? H + (dy(xa) + 2 - H) * ((ta - x) / (ta - xa)) ** 1.25 : x > tb ? H + (dy(xb) + 2 - H) * ((x - tb) / (xb - tb)) ** 1.25 : dy((ta + tb) / 2) + 5 + (H - dy((ta + tb) / 2) - 5) * ((x - (ta + tb) / 2) / ((tb - ta) / 2)) ** 2;
    const M = 84; for (const s of [-1, 1]) { const zc = z + s * (stone ? hw : 15); for (let k = 0; k < M; k++) { const x0 = xa + (xb - xa) * k / M, x1 = xa + (xb - xa) * (k + 1) / M; g.beam([x0, cy(x0), zc], [x1, cy(x1), zc], .55, { style: S.METAL, col: [.4, .4, .4] }); if (cy(x0) > dy(x0) + 1) g.beam([x0, cy(x0), zc], [x0, dy(x0), zc], .14, { style: S.METAL, col: [.45, .45, .45] }); addProp('bulb', x0, cy(x0) + .5, zc, 0, 1);
        if (stone && Math.min(Math.abs(x0 - ta), Math.abs(x0 - tb)) < 90 && k % 2) { const tw = Math.abs(x0 - ta) < Math.abs(x0 - tb) ? ta : tb; g.beam([tw, H - 2, zc], [x0, dy(x0), zc], .12, { style: S.METAL, col: [.45, .45, .45] }); } } }
    return dy;
  };
  const brooklyn = bridge(1500, 620, 1580, 860, 1300, 96, 40, 'stone'), queens = bridge(-300, 860, 1600, 1010, 1440, 118, 44, 'steel');
  return { geos: G, brooklyn, queens };
}
