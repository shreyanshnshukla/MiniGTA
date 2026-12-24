// The city, block by block. block(i, j, E) decides what stands on a block and calls E.mass() for every volume, always with
// the same random sequence. Run once with a light sink it produces simple boxes for the whole map (far view, light map,
// collision); run again for a nearby block with a detail sink it produces cornices, bulkheads, fire escapes and roof plant.
import { AV, ST, AVH, STH, CURB, GRID, cellAt, nodeAt, stSeg, avSeg, shore, shoreE, shoreW } from '../core/config.js';
import { rng, clamp, smooth } from '../core/util.js';
import { Geo, S, rect, chamfer, ngon, inset } from './facade.js';
import { reserved } from './landmarks.js';

const BRICKS = [[.30, .15, .105], [.36, .19, .13], [.25, .15, .115], [.42, .30, .21], [.34, .25, .19], [.20, .14, .12], [.50, .44, .36], [.57, .55, .51], [.46, .36, .27]];
const STONES = [[.54, .49, .41], [.47, .44, .39], [.58, .55, .49], [.42, .40, .37], [.50, .43, .34], [.60, .58, .54]];
const GLASSES = [[.20, .27, .32], [.16, .22, .26], [.26, .30, .32], [.14, .19, .25], [.24, .25, .24], [.10, .13, .15], [.22, .30, .33]];
const CONCS = [[.46, .45, .43], [.40, .385, .37], [.55, .53, .50], [.33, .33, .34], [.62, .61, .59]];
const d2 = (x, z, a, b) => Math.hypot(x - a, z - b);
// what kind of place is this? d = how strongly it wants towers
export function district(x, z, r) {
  if (r === 1) {
    const mid = smooth(-1000, -480, z) * smooth(1020, 640, z) * (1 - .4 * smooth(440, 900, Math.abs(x))), down = smooth(1220, 1520, z);
    if (down > .3) return { k: 'fidi', d: down }; if (mid > .25) return { k: 'mid', d: mid };
    if (z < -1980) return { k: 'harlem', d: .08 }; if (z < -650) return { k: 'pre', d: .2 }; return { k: 'vill', d: .12 };
  }
  if (r === 2) {
    const a = smooth(620, 160, d2(x, z, 2150, 1900)), b = smooth(560, 150, d2(x, z, 1960, -380)), c = smooth(2020, 1720, x) * smooth(300, 520, z) * smooth(1150, 950, z) * .6, e = smooth(420, 120, d2(x, z, 5100, -2700)) * .55, m = Math.max(a, b, c, e);
    if (m > .22) return { k: 'bkd', d: m }; if ((x > 2300 && x < 3500 && z > 120 && z < 620) || (x < 1990 && z > 3000 && z < 3950)) return { k: 'ind', d: 0 }; return x > 4700 || z > 4900 || z < -4300 ? { k: 'sub', d: 0 } : { k: 'bk', d: .05 };
  }
  const a = smooth(640, 160, d2(x, z, -2480, 1300)), b = smooth(-2700, -2350, x) * smooth(200, 500, z) * smooth(2200, 1700, z) * .5, c = smooth(380, 100, d2(x, z, -4500, 1100)) * .7, m = Math.max(a, b, c);
  if (m > .22) return { k: 'bkd', d: m }; if (x < -3300 && x > -4300 && z > -600 && z < 2900) return { k: 'ind', d: 0 }; return x < -4700 ? { k: 'sub', d: 0 } : { k: 'bk', d: .05 };
}
const TRIM = [.44, .41, .35], DARK = [.16, .165, .17];
const O = (R, style, col, bay, floor) => { const j = R.range(.86, 1.14); return { style, seed: Math.floor(R() * 1024) / 1024, bay, floor, col: [col[0] * j, col[1] * j, col[2] * j], trim: style === S.GLASS || style === S.FIN || style === S.STRIP ? DARK : TRIM, tone: R.range(.16, .5) }; };

// ───────── building types. E.mass(x0,z0,x1,z1,y0,y1,o): solid volume; o.sides 1 = no windows on east/west walls, 2 = on north/south walls
const T = {
  // a run of narrow houses or tenements sharing one roof line
  row(E, R, x0, z0, x1, z1, h, front, stoop) { const o = O(R, S.ROW, R.pick(BRICKS), 2.4, 3.3); o.sides = front & 3 ? 1 : 2; E.mass(x0, z0, x1, z1, 0, h, o); E.low?.(x0, z0, x1, z1, h, o, front, stoop); },
  walk(E, R, x0, z0, x1, z1, h, front, shop) { const o = O(R, S.BRICK, R.pick(BRICKS), R.range(2.3, 2.9), 3.25); o.sides = front & 3 ? 1 : 2; E.mass(x0, z0, x1, z1, 0, h, o, shop ? 4.4 : 0); E.low?.(x0, z0, x1, z1, h, o, front, false, shop); },
  loft(E, R, x0, z0, x1, z1, h, front) { const o = O(R, S.LOFT, R.pick(STONES), R.range(2.6, 3.8), 4.1); o.sides = front & 3 ? 1 : 2; E.mass(x0, z0, x1, z1, 0, h, o, 4.8); E.low?.(x0, z0, x1, z1, h, o, front, false, true); },
  shed(E, R, x0, z0, x1, z1, h) { const o = O(R, S.SHED, R.pick([[.42, .43, .43], [.3, .34, .37], [.5, .47, .4], [.34, .2, .15], [.55, .55, .54]]), 7, 5); o.tone = R.range(.3, .62); E.mass(x0, z0, x1, z1, 0, h, o); E.roof?.(x0, z0, x1, z1, h, o, 'shed'); },
  apt(E, R, x0, z0, x1, z1, h, front) { // pre-war block: courts at the back, set-back penthouse
    const o = O(R, S.PREWAR, R.pick(BRICKS.slice(3)), R.range(2.9, 3.5), 3.25), w = x1 - x0, d = z1 - z0, b = h > 40 ? h - 6.6 : h; const court = w > 26 && d > 22 && R.chance(.7);
    if (court) { const c = w * R.range(.16, .24), m = (x0 + x1) / 2, k = d * R.range(.28, .42), n = front & 1; E.mass(x0, z0, m - c / 2, z1, 0, b, o, 5); E.mass(m + c / 2, z0, x1, z1, 0, b, o, 5); E.mass(m - c / 2, n ? z0 : z0 + k, m + c / 2, n ? z1 - k : z1, 0, b, o, 5); } else E.mass(x0, z0, x1, z1, 0, b, o, 5);
    if (b < h) { const i = R.range(2.4, 4.2); E.mass(x0 + i, z0 + i, x1 - i, z1 - i, b, h, { ...o, v0: b }); E.roof?.(x0 + i, z0 + i, x1 - i, z1 - i, h, o, 'pre'); } else E.roof?.(x0, z0, x1, z1, h, o, 'pre');
  },
  proj(E, R, x, z, h) { const o = O(R, S.BRICK, R.pick([[.33, .2, .15], [.38, .26, .2], [.3, .18, .14]]), 3, 2.8), a = R.range(8, 10), b = R.range(22, 27); E.mass(x - b, z - a, x + b, z + a, 0, h, o); E.mass(x - a, z - b * .8, x + a, z + b * .8, 0, h + .02, o); E.mass(x - 5, z - 4, x + 5, z + 4, h, h + 5, { ...o, v0: h, sides: 3 }); },
  deco(E, R, x0, z0, x1, z1, h) { // stepped pre-war office tower
    const o = O(R, S.STONE, R.pick(R.chance(.7) ? STONES : BRICKS), R.range(2.5, 3.6), 3.7), w = x1 - x0, d = z1 - z0, n = R.int(3, 5); let a = x0, b = z0, c = x1, e = z1, y = 0, left = h;
    for (let k = 0; k < n; k++) { const hh = k === n - 1 ? left : left * R.range(.26, .5); E.mass(a, b, c, e, y, y + hh, { ...o, v0: y }, k ? 0 : 6.5); y += hh; left -= hh; if (k < n - 1) { E.terrace?.(a, b, c, e, y, o); const ix = w * R.range(.06, .12), iz = d * R.range(.05, .11); a += ix; c -= ix; b += iz; e -= iz; } }
    if (h > 120 && R.chance(.55)) { const m = (a + c) / 2, q = (b + e) / 2, r = Math.min(c - a, e - b) * .3; E.mass(m - r, q - r, m + r, q + r, y, y + 11, { ...o, v0: y }); E.mass(m - r * .55, q - r * .55, m + r * .55, q + r * .55, y + 11, y + 24, { ...o, v0: y + 11, style: S.METAL, sides: 0, col: R.pick([[.24, .42, .36], [.50, .37, .16], [.30, .30, .31]]) }, 0, .72); E.spire?.(m, y + 24, q, R.range(14, 34), o); } else E.roof?.(a, b, c, e, y, o, 'tower');
  },
  slab(E, R, x0, z0, x1, z1, h) { // sixties slab
    const k = R(), o = k < .36 ? O(R, S.GRID, R.pick(CONCS), R.range(1.7, 3), 3.7) : k < .7 ? O(R, S.STRIP, R.pick(CONCS), R.range(5, 7.5), 3.8) : O(R, S.FIN, R.pick([[.12, .11, .10], [.15, .13, .11], [.2, .21, .22]]), R.range(1.4, 1.9), 3.8), w = x1 - x0, d = z1 - z0;
    let a = x0, b = z0, c = x1, e = z1, y = 0; if (h > 60 && R.chance(.72)) { y = R.range(10, 20); E.mass(a, b, c, e, 0, y, { ...o, seed: o.seed }, 7); E.terrace?.(a, b, c, e, y, o); const ix = w * R.range(.05, .2), iz = d * R.range(.06, .2); a += ix; c -= ix; b += iz; e -= iz; }
    E.mass(a, b, c, e, y, h, { ...o, v0: y }, y ? 0 : 7); const m = R.range(.1, .22), W = c - a, D = e - b, ph = h > 90 ? R.range(6, 10) : 4.5; E.mass(a + W * m, b + D * m, c - W * m, e - D * m, h, h + ph, { ...o, style: S.LOUVER, v0: h, col: o.col.map(v => v * .7) }); E.roof?.(a, b, c, e, h, o, 'mech');
  },
  glass(E, R, x0, z0, x1, z1, h) { // modern curtain wall
    const o = O(R, S.GLASS, R.pick(GLASSES), R.range(1.4, 1.9), 4), w = x1 - x0, d = z1 - z0; let a = x0, b = z0, c = x1, e = z1, y = 0;
    if (h > 55 && R.chance(.75)) { y = R.range(12, 26); E.mass(a, b, c, e, 0, y, { ...o, style: R.chance(.5) ? S.STONE : S.GLASS, bay: 3 }, 7.5); E.terrace?.(a, b, c, e, y, o); const ix = w * R.range(.06, .2), iz = d * R.range(.06, .18); a += ix; c -= ix; b += iz; e -= iz; }
    const cut = R(); if (cut < .22) E.poly('cham', a, b, c, e, y, h, { ...o, v0: y }, Math.min(c - a, e - b) * R.range(.1, .2));
    else if (cut < .4) E.mass(a, b, c, e, y, h, { ...o, v0: y }, 0, R.range(.12, .34));
    else if (cut < .58 && c - a > 28) { const m = a + (c - a) * R.range(.4, .6), g = y + (h - y) * R.range(.62, .86); E.mass(a, b, m, e, y, h, { ...o, v0: y }); E.mass(m, b + 2, c, e - 2, y, g, { ...o, v0: y }); E.roof?.(m, b + 2, c, e - 2, g, o, 'mech'); c = m; }
    else if (cut < .72) { const g = y + (h - y) * R.range(.5, .72), ix = (c - a) * .14, iz = (e - b) * .14; E.mass(a, b, c, e, y, g, { ...o, v0: y }); E.terrace?.(a, b, c, e, g, o); a += ix; c -= ix; b += iz; e -= iz; E.mass(a, b, c, e, g, h, { ...o, v0: g }); }
    else E.mass(a, b, c, e, y, h, { ...o, v0: y }, y ? 0 : 7.5);
    if (cut >= .4) { const m = .12, W = c - a, D = e - b; if (R.chance(.5)) E.mass(a + .6, b + .6, c - .6, e - .6, h, h + R.range(4, 9), { ...o, style: S.LOUVER, v0: h, col: DARK }); else E.mass(a + W * m, b + D * m, c - W * m, e - D * m, h, h + 5, { ...o, style: S.LOUVER, v0: h, col: DARK }); }
    if (h > 190 && R.chance(.4)) E.spire?.((a + c) / 2, h + 5, (b + e) / 2, R.range(20, 48), o);
  },
  pencil(E, R, x, z, h) { const g = R.chance(.45), o = g ? O(R, S.GLASS, R.pick(GLASSES), 1.6, 4.2) : O(R, S.GRID, CONCS[4], 3.1, 4.4), r = R.range(9.5, 13); E.mass(x - r * 2, z - r * 1.5, x + r * 2, z + r * 1.5, 0, 24, { ...o, style: S.STONE, bay: 3 }, 8); E.mass(x - r, z - r, x + r, z + r, 24, h, { ...o, v0: 24 }); E.mass(x - r * .8, z - r * .8, x + r * .8, z + r * .8, h, h + 12, { ...o, style: S.LOUVER, v0: h }); },
};
const tower = (E, R, x0, z0, x1, z1, h, old) => { const k = R(); if (k < old) T.deco(E, R, x0, z0, x1, z1, h); else if (k < old + (1 - old) * .45) T.slab(E, R, x0, z0, x1, z1, h); else T.glass(E, R, x0, z0, x1, z1, h); };

export function block(i, j, E) {
  if (cellAt(i, j) !== 1 || reserved(i, j)) return;
  const r = nodeAt(i, j), X0 = i * AV + AVH, X1 = (i + 1) * AV - AVH, Z0 = j * ST + STH, Z1 = (j + 1) * ST - STH, cx = (X0 + X1) / 2, cz = (Z0 + Z1) / 2, R = rng((i + 90) * 7919 + (j + 90) * 104729 + 17), D = district(cx, cz, r), d = D.d, s = 4.6, x0 = X0 + s, x1 = X1 - s, z0 = Z0 + s, z1 = Z1 - s, zm = (z0 + z1) / 2;
  // split [a,b] into pieces between lo and hi metres
  const cut = (a, b, lo, hi, f) => { let x = a; while (x < b - 1) { let w = R.range(lo, hi); if (b - x - w < lo * .8) w = b - x; f(x, x + w); x += w; } };
  const big = d > .3;
  if (D.k === 'ind') { if (R.chance(.12)) return; cut(x0, x1, 38, 90, (a, b) => { if (R.chance(.16)) return; const m = R.chance(.5); if (m) T.shed(E, R, a + 1, z0 + R.range(0, 6), b - 2, z1 - R.range(0, 8), R.range(7, 14)); else { T.shed(E, R, a + 1, z0, b - 2, zm - 4, R.range(6, 12)); if (R.chance(.8)) R.chance(.4) ? T.loft(E, R, a + 1, zm + 4, b - 2, z1, R.range(16, 26), 1) : T.shed(E, R, a + 1, zm + 4, b - 2, z1, R.range(6, 12)); } }); return; }
  if ((D.k === 'harlem' || D.k === 'bk') && R.chance(D.k === 'harlem' ? .10 : .035)) { const h = R.pick([19, 36, 39, 42, 56]); for (const [a, b] of [[-52, -14], [6, 15], [58, -13]]) T.proj(E, R, cx + a, cz + b, h); E.green?.(i, j); return; }
  if (big) { // commercial core
    const f = D.k === 'fidi', top = f ? 230 : D.k === 'mid' ? 250 : 190, old = f ? .42 : D.k === 'mid' ? .34 : .08, H = () => { const q = R(); return q < .30 * d + .12 ? R.range(95, 130 + top * d * R.range(.35, 1)) : q < .72 ? R.range(48, 105) : R.range(22, 50); };
    const any = (a, b, c, e, h) => { if (h > 62) tower(E, R, a, b, c, e, h, old); else if (R.chance(.36)) T.loft(E, R, a, b, c, e, Math.min(h, 46), 3); else if (R.chance(.45)) T.apt(E, R, a, b, c, e, h, 3); else if (R.chance(.5)) T.walk(E, R, a, b, c, e, Math.min(h, 30), 3, true); else T.slab(E, R, a, b, c, e, h); };
    if (D.k === 'mid' && r === 1 && cz < -520 && Math.abs(cx) < 420 && R.chance(.6)) { T.pencil(E, R, cx + R.range(-40, 40), cz + R.range(-12, 12), R.range(300, 420)); cut(x0, cx - 66, 16, 26, (a, b) => T.apt(E, R, a, z0, b, z1, R.range(40, 62), 3)); cut(cx + 66, x1, 16, 26, (a, b) => T.apt(E, R, a, z0, b, z1, R.range(40, 62), 3)); return; }
    if (R.chance(.34 + .2 * d)) cut(x0, x1, 42, 76, (a, b) => { const h = H() * 1.1; h > 62 && b - a > 50 && R.chance(.4) ? (T.glass(E, R, a + 3, z0 + 4, b - 3, z1 - 6, h)) : any(a, z0, b - .3, z1, h); });
    else for (const [a, b] of [[z0, zm], [zm, z1]]) cut(x0, x1, 18, 44, (p, q) => any(p, a, q - .15, b - .15, H()));
    return;
  }
  if (D.k === 'pre' && Math.abs(cx) < 640) { // apartment houses around the park
    for (const [a, b, f] of [[x0, x0 + R.range(26, 34), 8], [x1 - R.range(26, 34), x1, 4]]) if (R.chance(.16)) tower(E, R, a, z0, b, z1, R.range(75, 130), .5); else cut(z0, z1, 24, 40, (p, q) => T.apt(E, R, a, p, b, q - .2, R.range(38, 62), f));
    const a = x0 + 34.5, b = x1 - 34.5; for (const [p, q, f] of [[z0, z0 + R.range(24, 30), 1], [z1 - R.range(24, 30), z1, 2]]) cut(a, b, 12, 30, (u, v) => v - u > 19 && R.chance(.5) ? T.apt(E, R, u, p, v - .1, q, R.range(28, 52), f) : T.row(E, R, u, p, v - .1, q, R.pick([13.6, 16.9, 16.9, 20.2]), f)); return;
  }
  const sub = D.k === 'sub', bk = D.k === 'bk', dep = sub ? R.range(11, 14) : R.range(17, 23), ew = sub ? 0 : R.range(17, 24);
  // avenue ends: shops with flats above
  if (ew) for (const [a, b, f] of [[x0, x0 + ew, 8], [x1 - ew, x1, 4]]) { if (R.chance(D.k === 'vill' ? .16 : .09)) { T.apt(E, R, a, z0, b, z1, R.range(28, bk ? 40 : 56), f); continue; } if (R.chance(.05)) { tower(E, R, a, z0 + 6, b, z1 - 6, R.range(48, 82), .2); continue; } cut(z0, z1, 11, 27, (p, q) => { const h = R.pick(bk ? [10.4, 13.6, 13.6, 16.9] : [16.9, 16.9, 20.2, 20.2, 23.4]); D.k === 'vill' && R.chance(.35) ? T.loft(E, R, a, p, b, q - .1, R.range(20, 34), f) : T.walk(E, R, a, p, b, q - .1, h, f, true); }); }
  const a = x0 + (ew ? ew + (R.chance(.5) ? 0 : 5) : 0), b = x1 - (ew ? ew + (R.chance(.5) ? 0 : 5) : 0);
  for (const [p, q, f] of [[z0, z0 + dep, 1], [z1 - dep, z1, 2]]) cut(a, b, sub ? 9 : 13, sub ? 22 : 39, (u, v) => {
    if (sub) { if (R.chance(.05)) return; T.row(E, R, u, p, v - R.range(2, 4), q, R.pick([6.8, 7.2, 10]), f); return; } if (R.chance(.025)) return;
    if (v - u > 20 && R.chance(D.k === 'harlem' ? .2 : .1)) T.apt(E, R, u, p, v - .1, f === 1 ? q + 5 : q, R.range(20, 26), f); else if (D.k === 'vill' && R.chance(.24)) T.loft(E, R, u, p, v - .1, q, R.range(18, 34), f); else T.row(E, R, u, p, v - .1, q, R.pick(bk ? [10.4, 10.4, 13.6, 13.6, 10.4] : [13.6, 16.9, 16.9, 20.2]), f, bk || D.k === 'harlem'); });
}

// Sink 1: every volume in the region as plain records
export class MassSink {
  constructor(light) { this.light = light; this.tiles = new Map(); this.n = 0; this.box = new Float32Array(6 * 60000); this.count = 0; }
  _push(x0, z0, x1, z1, y0, y1) { if (this.n * 6 + 6 > this.box.length) { const B = new Float32Array(this.box.length * 2); B.set(this.box); this.box = B; } const k = this.n++ * 6, b = this.box; b[k] = x0; b[k + 1] = y0; b[k + 2] = z0; b[k + 3] = x1; b[k + 4] = y1; b[k + 5] = z1; }
  mass(x0, z0, x1, z1, y0, y1, o, shop = 0, taper = 0) {
    const t = this.cur, h = y1 - y0 + 1; this._push(x0, z0, x1, z1, y0, y1); this.light.stamp(x0 + (x1 - x0) * taper * .5, z0 + (z1 - z0) * taper * .5, x1 - (x1 - x0) * taper * .5, z1 - (z1 - z0) * taper * .5, y1);
    t.a.push(x0, y0, z0, o.style + o.seed * .999); t.b.push(x1 - x0, h, z1 - z0, y0 + (o.lift || 0)); t.c.push(o.col[0], o.col[1], o.col[2], o.tone ?? .3); t.d.push(o.bay, o.floor, taper, o.sides || 0); t.h.push(y1); if (!y0) this.count++; void shop;
  }
  poly(kind, x0, z0, x1, z1, y0, y1, o) { this.mass(x0, z0, x1, z1, y0, y1, o); }
  begin(k) { let t = this.tiles.get(k); if (!t) this.tiles.set(k, t = { a: [], b: [], c: [], d: [], h: [] }); this.cur = t; }
}
// Sink 2: full detail for one tile
export class DetailSink {
  constructor(add, solid) { this.g = new Geo(4096); this.add = add; this.solid = solid; }
  _walls(poly, y0, y1, o, shop, top) {
    const g = this.g, H = y1 + 1.1, v0 = o.v0 ?? y0, w = { ...o, v0, H }; let y = y0;
    if (shop) { g.walls(poly, y0 + CURB, y0 + shop, { style: S.SHOP, seed: o.seed, bay: shop > 6 ? 7 : 5.2, floor: shop, col: o.col }); y = y0 + shop; w.v0 = v0 + shop; }
    if (poly.length === 4 && !top && o.sides) { const blank = { ...w, bay: 60, col: o.style === S.ROW ? [.27, .19, .155] : o.col, style: S.BRICK }; for (let k = 0; k < 4; k++) { const a = poly[k], b = poly[(k + 1) % 4], xs = Math.abs(a[0] - b[0]) < .01, bl = o.sides === 3 || (o.sides === 1 && xs) || (o.sides === 2 && !xs), q = bl ? blank : w, dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz); g.quad([a[0], y, a[1]], [b[0], y, b[1]], [b[0], H, b[1]], [a[0], H, a[1]], [-dz / L, 0, dx / L], [0, w.v0, L, w.v0, L, w.v0 + H - y, 0, w.v0 + H - y], [q.style, q.seed, q.bay, q.floor], q.col, [L, H - y0 + v0]); } }
    else g.walls(poly, y, H, { ...w, H: H - y0 + v0 }, top);
    const P = top || poly, inn = inset(P, .36), n = P.length, st = [0, o.seed, 4, 4], c = o.trim || o.col;
    for (let k = 0; k < n; k++) { const a = P[k], b = P[(k + 1) % n], e = inn[(k + 1) % n], d = inn[k]; g.quad([a[0], H, a[1]], [b[0], H, b[1]], [e[0], H, e[1]], [d[0], H, d[1]], [0, 1, 0], [0, 20, 1, 20, 1, 21, 0, 21], st, c); const dx = e[0] - d[0], dz = e[1] - d[1], L = Math.hypot(dx, dz) || 1; g.quad([e[0], y1, e[1]], [d[0], y1, d[1]], [d[0], H, d[1]], [e[0], H, e[1]], [dz / L, 0, -dx / L], [0, 20, L, 20, L, 21, 0, 21], st, c); }
    g.cap(inn, y1, { style: S.ROOF, seed: o.seed, col: [o.tone, o.tone, o.tone] });
  }
  mass(x0, z0, x1, z1, y0, y1, o, shop = 0, taper = 0) { const p = rect(x0, z0, x1, z1); if (taper) { const w = (x1 - x0) * taper / 2, d = (z1 - z0) * taper / 2; this._walls(p, y0, y1, o, shop, rect(x0 + w, z0 + d, x1 - w, z1 - d)); } else this._walls(p, y0, y1, o, shop); }
  poly(kind, x0, z0, x1, z1, y0, y1, o, k) { this._walls(chamfer(x0, z0, x1, z1, k), y0, y1, o, 0); }
  blk(x0, y0, z0, x1, y1, z1, o) { this.g.box(x0, y0, z0, x1, y1, z1, o); this.solid(x0, y0, z0, x1, y1, z1); }
  low(x0, z0, x1, z1, h, o, front, stoop, shop) {
    const R = rng(Math.floor(o.seed * 99991 + x0 * 13 + z0 * 7)), g = this.g, w = x1 - x0, d = z1 - z0, along = front & 3; // front: 1 = faces north street, 2 = south, 4 = east avenue, 8 = west avenue, 3 = both streets
    // projecting cornice on the street face
    const cc = R.pick([[.17, .17, .16], [.42, .39, .34], [.11, .15, .13], [.24, .13, .1]]), cst = { style: S.PLAIN, seed: 0, bay: 4, floor: 4, col: cc, v0: 20 };
    const faces = []; if (front & 1) faces.push([x0, z0, x1, z0, 0, -1]); if (front & 2) faces.push([x0, z1, x1, z1, 0, 1]); if (front & 4) faces.push([x1, z0, x1, z1, 1, 0]); if (front & 8) faces.push([x0, z0, x0, z1, -1, 0]);
    for (const [a, b, c, e, nx, nz] of faces) { const p = .5; g.box(Math.min(a, a + nx * p), h + .15, Math.min(b, b + nz * p), Math.max(c, c + nx * p), h + 1.25, Math.max(e, e + nz * p), { ...cst, bottom: 1 }); const L = Math.hypot(c - a, e - b), ry = Math.atan2(nx, nz);
      const lots = Math.max(1, Math.round(L / 6.4)), lw = L / lots; const old = h > 12 && h < 24;
      for (let k = 0; k < lots; k++) { const t = (k + .5) * lw, px = a + (c - a) * t / L, pz = b + (e - b) * t / L; if (old && !stoop && R.chance(.62) && L > 5) { const off = R.chance(.5) ? lw * .22 : -lw * .22, fx = px + (c - a) / L * off, fz = pz + (e - b) / L * off; for (let y = (shop ? 4.4 : 3.3) + .8; y < h - 2.4; y += 3.27) this.add('escape', fx + nx * .02, y, fz + nz * .02, ry); }
        if (stoop && o.style === S.ROW) this.add('stoop', px + (c - a) / L * lw * .26, CURB, pz + (e - b) / L * lw * .26, ry); else if (shop && R.chance(.6)) this.add('awning', px, 3.05, pz, ry, R.range(.8, 1.05), R.pick([0x7a2a22, 0x1f4a36, 0x23395a, 0x8a6a2a, 0x2a2a2c, 0x6a6a66])); } }
    this.roof(x0, z0, x1, z1, h, o, 'low'); void w; void d; void along;
  }
  terrace(x0, z0, x1, z1, y, o) { const R = rng(Math.floor(o.seed * 7777 + y * 31)); if (R.chance(.5)) for (let k = 0; k < 6; k++) { const s = R.int(0, 3), t = R(), x = s < 2 ? x0 + (x1 - x0) * t : s === 2 ? x0 + 1.6 : x1 - 1.6, z = s >= 2 ? z0 + (z1 - z0) * t : s ? z0 + 1.6 : z1 - 1.6; this.add('planter', x, y, z, 0, .9); } }
  spire(x, y, z, h) { this.g.walls(ngon(x, z, 1.1, 6), y, y + h, { style: S.METAL, col: [.5, .51, .53], bay: 4, floor: 4, v0: 20 }, ngon(x, z, .16, 6)); this.add('beacon', x, y + h, z, 0, 1.2); }
  roof(x0, z0, x1, z1, y, o, kind) {
    const w = x1 - x0, d = z1 - z0; if (w < 6 || d < 6) return; const R = rng(Math.floor(o.seed * 55555 + x0 * 3 + z0 * 11 + y)), n = Math.min(w, d), g = this.g; const put = (m) => [R.range(x0 + m, x1 - m), R.range(z0 + m, z1 - m)];
    if (kind === 'shed') { for (let k = 0; k < w * d / 500; k++) { const [x, z] = put(4); this.add(R.chance(.6) ? 'acu' : 'vent', x, y, z, 0, R.range(1, 1.7)); } if (R.chance(.4)) for (let z = z0 + 5; z < z1 - 5; z += 9) g.box(x0 + 4, y, z, x1 - 4, y + 1.5, z + 2, { style: S.GLASS, seed: o.seed, bay: 1.5, floor: 1.6, col: [.3, .35, .36], v0: 20 }); return; }
    // stair and lift bulkheads
    const units = kind === 'low' ? Math.max(1, Math.round(w / 11)) : kind === 'pre' ? 2 : 1; for (let k = 0; k < units; k++) { const bw = kind === 'low' ? R.range(2, 2.8) : R.range(4, Math.min(8, w * .34)), bd = kind === 'low' ? R.range(3, 4.4) : R.range(4, Math.min(8, d * .34)), x = kind === 'low' ? x0 + w * (k + R.range(.25, .7)) / units : R.range(x0 + 3, x1 - 3 - bw), z = R.range(z0 + 3, Math.max(z0 + 3.1, z1 - 3 - bd)), hh = kind === 'low' ? 2.6 : kind === 'pre' ? R.range(3.4, 5.2) : R.range(4, 7); if (kind === 'mech') break; this.blk(x, y, z, Math.min(x + bw, x1 - .8), y + hh, Math.min(z + bd, z1 - .8), { style: S.BRICK, seed: o.seed, bay: 90, floor: 30, v0: 20, col: o.col.map(v => v * .92), top: S.ROOF, topCol: [.2, .2, .2] }); }
    if (y > 15 && y < 95 && kind !== 'mech' && R.chance(kind === 'low' ? .26 : .8)) { const [x, z] = put(3.4); this.add('tank', x, y, z, R() * 6.28, R.range(.85, 1.2), 0, true); if (kind === 'pre' && R.chance(.4)) { const [a, b] = put(3.4); if (Math.hypot(a - x, b - z) > 5) this.add('tank', a, y, b, R() * 6, .95, 0, true); } }
    for (let k = 0, m = clamp(Math.round(w * d / (kind === 'low' ? 130 : 95)), 1, 9); k < m; k++) { const [x, z] = put(1.8), u = R(); this.add(u < .5 ? 'acu' : u < .82 ? 'vent' : 'duct', x, y, z, R.chance(.5) ? 0 : 1.5708, kind === 'low' ? R.range(.55, .8) : R.range(.9, 1.6)); }
    if (y > 9 && y < 40 && R.chance(.2)) { const [x, z] = put(2.5); this.add('dish', x, y, z, R() * 6, 1); }
    if (n > 16 && y > 150) this.add('beacon', (x0 + x1) / 2, y + 8, (z0 + z1) / 2, 0, 1);
  }
}
void Geo; void GRID; void stSeg; void avSeg; void shore; void shoreE; void shoreW;
