// World layout constants. Units are metres. +x = east, +z = south, +y = up.
export const AV = 200, ST = 100;          // spacing of avenues / streets
export const AVW = 24, STW = 13;          // carriageway widths
export const AVH = AVW / 2, STH = STW / 2;
export const CURB = 0.18;
export const JN = -57, JS = 20;           // Manhattan: first and last street index
export const Z_NORTH = -6030, Z_SOUTH = 2210;
export const WATER_Y = -3;
export const PARK = { x0: -200, x1: 200, z0: -1900, z1: -700, j0: -19, j1: -7 };
// The whole playable map: Manhattan in the middle, Brooklyn and Queens to the east, New Jersey to the west.
export const WORLD = { x0: -6700, x1: 6900, z0: -6100, z1: 6500 };
export const GRID = { i0: -34, i1: 35, j0: -61, j1: 65 };         // lattice nodes stored in lookup tables
const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }, bump = (c, w, x) => { const t = Math.max(0, 1 - ((x - c) / w) ** 2); return t * t; };

// Half width of Manhattan at a given z. Tapers downtown and uptown like the real thing.
export function shore(z) {
  if (z > Z_SOUTH + 2 || z < Z_NORTH) return 0;
  let w = 930;
  if (z > 1000) { const t = Math.min(1, (z - 1000) / 1000); w = 930 - 480 * t * t * (3 - 2 * t); }
  if (z > 2000) { const t = (z - 2000) / 212; w *= Math.sqrt(Math.max(0, 1 - t * t)); }
  if (z < -2300) w = 930 - 330 * sm(-2300, -5400, z);
  if (z < -5800) { const t = (-5800 - z) / 230; w *= Math.sqrt(Math.max(0, 1 - t * t)); }
  return w + Math.sin(z * .0043) * 9;
}
// x of the Brooklyn / Queens waterfront and of the New Jersey waterfront
export const shoreE = z => 1545 + 22 * Math.sin(z * .0021 + 1) - 190 * bump(3500, 900, z) + 560 * sm(4200, 5600, z) + 210 * sm(-3000, -4600, z);
export const shoreW = z => -2105 - 26 * Math.sin(z * .0017) - 260 * sm(2300, 3400, z) + 330 * bump(4300, 700, z) - 200 * sm(4800, 6000, z) + 120 * sm(-3200, -5000, z);
export const REGION = { M: 1, B: 2, J: 3 };
export const PARKS = [ // big greens outside Central Park, in cells [i0, i1) x [j0, j1)
  { i0: 14, i1: 17, j0: 33, j1: 42, name: 'Prospect Park' }, { i0: 19, i1: 21, j0: -24, j1: -14, name: 'Queens Meadow' }, { i0: -13, i1: -11, j0: 24, j1: 33, name: 'Liberty Green' }, { i0: -20, i1: -18, j0: -16, j1: -8, name: 'Palisade Park' }, { i0: 26, i1: 29, j0: 8, j1: 18, name: 'Highland Park' }, { i0: 11, i1: 12, j0: 6, j1: 9, name: 'McCarren Field' }, { i0: 2, i1: 3, j0: -31, j1: -29, name: 'Garvey Square' }];
const NI = GRID.i1 - GRID.i0 + 1, NJ = GRID.j1 - GRID.j0 + 1, node = new Uint8Array(NI * NJ), cell = new Uint8Array(NI * NJ), K = (i, j) => (j - GRID.j0) * NI + (i - GRID.i0), ok = (i, j) => i >= GRID.i0 && i <= GRID.i1 && j >= GRID.j0 && j <= GRID.j1;
export const inParkJ = j => j > PARK.j0 && j < PARK.j1;
// node: region id (0 = no intersection there). cell: 0 none, 1 city block, 2 Central Park, 3 green
for (let j = GRID.j0; j <= GRID.j1; j++) for (let i = GRID.i0; i <= GRID.i1; i++) {
  const x = i * AV, z = j * ST; let r = 0;
  if (j >= JN && j <= JS && Math.abs(x) <= shore(z) - 55 && Math.abs(i) <= 4) r = 1; else if (i > 0 && x >= shoreE(z) + 42 && i < GRID.i1 && j > GRID.j0 && j < GRID.j1) r = 2; else if (i < 0 && x <= shoreW(z) - 42 && i > GRID.i0 && j > GRID.j0 && j < GRID.j1) r = 3;
  if (r === 1 && i === 0 && inParkJ(j)) r = 0; if (r) for (const p of PARKS) if (i > p.i0 && i < p.i1 && j > p.j0 && j < p.j1) r = 0;
  node[K(i, j)] = r;
}
const inGreen = (i, j) => PARKS.some(p => i >= p.i0 && i < p.i1 && j >= p.j0 && j < p.j1);
export const isParkCell = (i, j) => (i === -1 || i === 0) && j >= PARK.j0 && j < PARK.j1;
for (let j = GRID.j0; j < GRID.j1; j++) for (let i = GRID.i0; i < GRID.i1; i++) {
  if (isParkCell(i, j)) { cell[K(i, j)] = 2; continue; } if (inGreen(i, j)) { cell[K(i, j)] = 3; continue; }
  const a = node[K(i, j)]; if (a && node[K(i + 1, j)] === a && node[K(i, j + 1)] === a && node[K(i + 1, j + 1)] === a) cell[K(i, j)] = 1;
}
export const nodeAt = (i, j) => ok(i, j) ? node[K(i, j)] : 0;
export const nodeExists = (i, j) => nodeAt(i, j) > 0;
export const cellAt = (i, j) => ok(i, j) ? cell[K(i, j)] : 0;
export const avSeg = (i, j) => { const a = nodeAt(i, j); return a > 0 && nodeAt(i, j + 1) === a; };       // carriageway from node (i,j) to (i,j+1)
export const stSeg = (i, j) => { const a = nodeAt(i, j); return a > 0 && nodeAt(i + 1, j) === a && !(cellAt(i, j) === 3 && cellAt(i, j - 1) === 3) && !(cellAt(i, j) === 2 && cellAt(i, j - 1) === 2); };
export const regionAt = (x, z) => Math.abs(x) <= shore(z) ? 1 : x >= shoreE(z) ? 2 : x <= shoreW(z) ? 3 : 0;
export const inPark = (x, z) => x > PARK.x0 + AVH && x < PARK.x1 - AVH && z > PARK.z0 + STH && z < PARK.z1 - STH;
// One-way system: odd avenues run south, even run north; streets alternate too.
export const avDir = i => (i & 1) ? 1 : -1;
export const stDir = j => (j & 1) ? 1 : -1;
export const AV_LANES = [-7.4, -3.7, 0, 3.7, 7.4], ST_LANES = [-2, 2];

// Gentle hills inside the park, flat at the edges.
export function parkHeight(x, z) {
  if (!inPark(x, z)) return 0;
  const ex = Math.min(x - (PARK.x0 + AVH), PARK.x1 - AVH - x) / 40, ez = Math.min(z - (PARK.z0 + STH), PARK.z1 - STH - z) / 40;
  const e = Math.min(1, ex) * Math.min(1, ez);
  let h = 2.6 * Math.sin(x * .021 + 1) * Math.cos(z * .017) + 1.8 * Math.sin(x * .043 + z * .031) + 2.2;
  const lx = (x + 20) / 95, lz = (z + 1250) / 150, l = lx * lx + lz * lz;       // lake basin
  if (l < 1.6) h = h * Math.max(0, (l - 1) / .6) - 2.4 * Math.max(0, 1 - l) - (l < 1 ? 0 : 0);
  return h * e;
}
export const LAKE = { x: -20, z: -1250, rx: 95, rz: 150, y: -.25 };

export const LANDMARKS = [
  { id: 'aerie', name: 'Aerie Tower', x: -300, z: -550, note: 'home hangar' },
  { id: 'empire', name: 'Empire State Building', x: 100, z: 550 },
  { id: 'square', name: 'Times Square', x: -200, z: 200 },
  { id: 'park', name: 'Central Park', x: 0, z: -1300 },
  { id: 'bridge', name: 'Brooklyn Bridge', x: 1010, z: 1500 },
  { id: 'terminal', name: 'Grand Central Terminal', x: 300, z: 150 },
  { id: 'raizada', name: 'Raizada Aerospace', x: 500, z: 450 },
  { id: 'downtown', name: 'Downtown Spire', x: -100, z: 1750 },
  { id: 'range', name: 'Pier 60 Proving Ground', x: -1060, z: 640 },
  { id: 'hudson', name: 'Hudson River', x: -1300, z: -300 },
  { id: 'eastriver', name: 'East River', x: 1250, z: 400 },
  { id: 'northbridge', name: 'Queens Crossing', x: 1200, z: -300 },
  { id: 'harlem', name: 'Harlem', x: 400, z: -3200 },
  { id: 'dumbo', name: 'Downtown Brooklyn', x: 2000, z: 1900 },
  { id: 'prospect', name: 'Prospect Park', x: 3100, z: 3700 },
  { id: 'lic', name: 'Long Island City', x: 1800, z: -400 },
  { id: 'queens', name: 'Queens', x: 4200, z: -2200 },
  { id: 'jersey', name: 'Jersey City', x: -2400, z: 1300 },
  { id: 'hoboken', name: 'Hoboken', x: -2400, z: -100 },
];
export const QUALITY = {
  // dome: cloud panorama size, cloudSteps/cloudLight: ray march quality, near: metres of fully detailed city, vol: volumetric mist steps (0 = off)
  low:    { label: 'Low',    pr: .8,  msaa: 0, shadow: 0,    lm: 512,  ssao: 0, interiors: 0, reflect: 0, peds: 70,  cars: 60,  farCars: 1500, props: 130, bloom: 4, clearcoat: 0, tex: 512,  dome: [1536, 384], cloudSteps: 26, cloudLight: 4, domeTiles: [8, 4], near: 420,  vol: 0 },
  medium: { label: 'Medium', pr: 1,   msaa: 0, shadow: 1024, lm: 768,  ssao: 0, interiors: 1, reflect: 1, peds: 130, cars: 100, farCars: 3000, props: 190, bloom: 5, clearcoat: 1, tex: 512,  dome: [2048, 512], cloudSteps: 32, cloudLight: 5, domeTiles: [8, 6], near: 640,  vol: 14 },
  high:   { label: 'High',   pr: 1.25,msaa: 4, shadow: 2048, lm: 1024, ssao: 0, interiors: 1, reflect: 1, peds: 280, cars: 170, farCars: 5000, props: 280, bloom: 6, clearcoat: 1, tex: 1024, dome: [3072, 768], cloudSteps: 44, cloudLight: 6, domeTiles: [8, 8], near: 1000, vol: 18 },
  ultra:  { label: 'Ultra',  pr: 2,   msaa: 4, shadow: 4096, lm: 2048, ssao: 1, interiors: 1, reflect: 2, peds: 460, cars: 260, farCars: 8000, props: 420, bloom: 6, clearcoat: 1, tex: 1024, dome: [4096, 1024], cloudSteps: 56, cloudLight: 6, domeTiles: [8, 8], near: 1400, vol: 28 },
};
