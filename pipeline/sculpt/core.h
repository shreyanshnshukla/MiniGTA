// Tiny sculpting kit: signed-distance shapes wrapped around a real body, meshed, with edge wear and occlusion baked in.
#pragma once
#include <cstdio>
#include <cstdlib>
#include <cmath>
#include <cstring>
#include <vector>
#include <string>
#include <functional>
#include <algorithm>
#include <map>
#include <thread>
#include <atomic>
#include <mutex>
#include <chrono>
using namespace std;
struct V { float x, y, z; };
static inline V operator+(V a, V b) { return {a.x + b.x, a.y + b.y, a.z + b.z}; } static inline V operator-(V a, V b) { return {a.x - b.x, a.y - b.y, a.z - b.z}; } static inline V operator*(V a, float s) { return {a.x * s, a.y * s, a.z * s}; } static inline V operator*(float s, V a) { return a * s; } static inline V operator*(V a, V b) { return {a.x * b.x, a.y * b.y, a.z * b.z}; } static inline V operator/(V a, V b) { return {a.x / b.x, a.y / b.y, a.z / b.z}; }
static inline float dot(V a, V b) { return a.x * b.x + a.y * b.y + a.z * b.z; } static inline V cross(V a, V b) { return {a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x}; } static inline float len(V a) { return sqrtf(dot(a, a)); } static inline V norm(V a) { float l = len(a); return l > 1e-12f ? a * (1 / l) : V{0, 1, 0}; }
static inline float cl(float x, float a = 0, float b = 1) { return x < a ? a : x > b ? b : x; } static inline float mixf(float a, float b, float t) { return a + (b - a) * t; } static inline float ss(float a, float b, float x) { float t = cl((x - a) / (b - a)); return t * t * (3 - 2 * t); } static inline float sq(float x) { return x * x; }
static inline float smin(float a, float b, float k) { float h = max(k - fabsf(a - b), 0.f) / k; return min(a, b) - h * h * k * .25f; } static inline float smax(float a, float b, float k) { return -smin(-a, -b, k); }
const float D2R = .01745329f, R2D = 57.29578f;
struct M3 { V a, b, c; }; // rows
static inline V mul(const M3 &m, V p) { return {dot(m.a, p), dot(m.b, p), dot(m.c, p)}; }
static M3 rotXYZ(float rx, float ry, float rz) { // degrees; returns inverse rotation (world -> local)
  float cx = cosf(rx * D2R), sx = sinf(rx * D2R), cy = cosf(ry * D2R), sy = sinf(ry * D2R), cz = cosf(rz * D2R), sz = sinf(rz * D2R);
  // R = Rz*Ry*Rx ; inverse = transpose
  float r00 = cz * cy, r01 = cz * sy * sx - sz * cx, r02 = cz * sy * cx + sz * sx, r10 = sz * cy, r11 = sz * sy * sx + cz * cx, r12 = sz * sy * cx - cz * sx, r20 = -sy, r21 = cy * sx, r22 = cy * cx;
  return {{r00, r10, r20}, {r01, r11, r21}, {r02, r12, r22}}; }
typedef function<float(V)> SDF;
// ── primitives
static inline float ell(V p, V r) { float k0 = len(p / r), k1 = len(p / (r * r)); return k1 < 1e-6f ? -min(r.x, min(r.y, r.z)) : k0 * (k0 - 1) / k1; }
static inline float rbox3(V p, V b, float r) { V q = {fabsf(p.x) - b.x + r, fabsf(p.y) - b.y + r, fabsf(p.z) - b.z + r}; V m = {max(q.x, 0.f), max(q.y, 0.f), max(q.z, 0.f)}; return len(m) + min(max(q.x, max(q.y, q.z)), 0.f) - r; }
static inline float caps(V p, V a, V b, float ra, float rb) { V pa = p - a, ba = b - a; float h = cl(dot(pa, ba) / dot(ba, ba)); return len(pa - ba * h) - mixf(ra, rb, h); }
static inline float r2(float a, float b, float r) { float x = a + r, y = b + r; return sqrtf(sq(max(x, 0.f)) + sq(max(y, 0.f))) + min(max(x, y), 0.f) - r; } // rounded intersection of two half spaces
static inline float cyl(V p, V a, V b, float r, float bev) { V ba = b - a; float L = len(ba); V n = ba * (1 / L); float h = dot(p - a, n); V q = p - a - n * h; return r2(len(q) - r, max(-h, h - L), bev); }
static inline float cone(V p, V a, V b, float ra, float rb, float bev) { V ba = b - a; float L = len(ba); V n = ba * (1 / L); float h = dot(p - a, n); V q = p - a - n * h; float r = mixf(ra, rb, cl(h / L)), g = 1 / sqrtf(1 + sq((ra - rb) / L)); return r2((len(q) - r) * g, max(-h, h - L), bev); }
static inline float torus(V p, V c, V n, float R, float r) { V q = p - c; float h = dot(q, n); return hypotf(len(q - n * h) - R, h) - r; }
// ── polar body fields made by bodyprep.py
struct Field {
  int ny = 0, nt = 0; float y0 = 0, dy = 1; vector<float> cx, cz, r, g;
  static void bs(float t, float *w) { float a = 1 - t; w[0] = a * a * a / 6; w[1] = (3 * t * t * t - 6 * t * t + 4) / 6; w[2] = (3 * a * a * a - 6 * a * a + 4) / 6; w[3] = t * t * t / 6; }
  void axis(float y, float &x, float &z) const { float f = cl((y - y0) / dy, 0, ny - 1.001f); int i = (int)f; f -= i; float w[4]; bs(f, w); x = z = 0; for (int k = 0; k < 4; k++) { int j = min(max(i + k - 1, 0), ny - 1); x += cx[j] * w[k]; z += cz[j] * w[k]; } }
  float samp(const vector<float> &A, float th, float y) const { float f = cl((y - y0) / dy, 0, ny - 1.001f); int i = (int)f; f -= i; float u = th / 6.2831853f; u = (u - floorf(u)) * nt; int j = (int)u; u -= j; float wy[4], wt[4], s = 0; bs(f, wy); bs(u, wt); for (int a = 0; a < 4; a++) { const float *q = &A[min(max(i + a - 1, 0), ny - 1) * nt]; float t = 0; for (int b = 0; b < 4; b++) t += q[(j + b - 1 + nt) % nt] * wt[b]; s += t * wy[a]; } return s; }
  void prep() { g.assign(ny * nt, 1); for (int i = 0; i < ny; i++) for (int j = 0; j < nt; j++) { float a = r[min(i + 1, ny - 1) * nt + j], b = r[max(i - 1, 0) * nt + j], c = r[i * nt + (j + 1) % nt], d = r[i * nt + (j + nt - 1) % nt], R = r[i * nt + j]; float ry = (a - b) / (2 * dy), rt = (c - d) / (2 * 6.2831853f / nt) / max(R, .01f); g[i * nt + j] = 1 / sqrtf(1 + ry * ry + rt * rt); } }
  struct S { float h, u, r; };
  S at(V p) const { float ax, az; axis(p.y, ax, az); float qx = p.x - ax, qz = p.z - az, rho = hypotf(qx, qz), th = atan2f(qx, qz), R = samp(r, th, p.y); return {(rho - R) * samp(g, th, p.y), th * R2D, R}; }
  float rad(float deg, float y) const { return samp(r, deg * D2R, y); }
  V pt(float deg, float y, float off) const { float ax, az; axis(y, ax, az); float R = rad(deg, y) + off; return {ax + sinf(deg * D2R) * R, y, az + cosf(deg * D2R) * R}; }
};
static map<string, Field> FL;
struct Body { vector<V> v; vector<int> t; } BODY;
static void loadFields(const char *dir) { string d = dir; FILE *f = fopen((d + "/fields.bin").c_str(), "rb"); int n; fread(&n, 4, 1, f); while (n--) { char nm[17] = {0}; fread(nm, 1, 16, f); Field F; fread(&F.ny, 4, 1, f); fread(&F.nt, 4, 1, f); fread(&F.y0, 4, 1, f); fread(&F.dy, 4, 1, f); vector<float> c(F.ny * 2); fread(c.data(), 4, F.ny * 2, f); for (int i = 0; i < F.ny; i++) { F.cx.push_back(c[i * 2]); F.cz.push_back(c[i * 2 + 1]); } F.r.resize(F.ny * F.nt); fread(F.r.data(), 4, F.ny * F.nt, f); F.prep(); FL[nm] = F; } fclose(f);
  f = fopen((d + "/body.bin").c_str(), "rb"); int m[2]; fread(m, 4, 2, f); BODY.v.resize(m[0]); fread(BODY.v.data(), 12, m[0], f); BODY.t.resize(m[1] * 3); fread(BODY.t.data(), 4, m[1] * 3, f); fclose(f); }
// ── outlines. Points marked with s are smooth, the rest are corners; everything ends up in metres
struct P2 { float u, v; int s = 0; };
struct Poly { vector<P2> p; float x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; bool open = false;
  void box() { for (auto &q : p) { x0 = min(x0, q.u); x1 = max(x1, q.u); y0 = min(y0, q.v); y1 = max(y1, q.v); } }
  float sd(float x, float y) const { float bx = max(max(x0 - x, x - x1), max(y0 - y, y - y1)); if (bx > .02f) return bx; float d = 1e9; bool c = false; int n = p.size(); for (int i = open ? 1 : 0, j = open ? 0 : n - 1; i < n; j = i++) { float ex = p[j].u - p[i].u, ey = p[j].v - p[i].v, wx = x - p[i].u, wy = y - p[i].v, t = cl((wx * ex + wy * ey) / (ex * ex + ey * ey + 1e-12f)), bx2 = wx - ex * t, by = wy - ey * t; d = min(d, bx2 * bx2 + by * by); if (((p[i].v > y) != (p[j].v > y)) && (x < (p[j].u - p[i].u) * (y - p[i].v) / (p[j].v - p[i].v) + p[i].u)) c = !c; } d = sqrtf(d); return open ? d : (c ? -d : d); } };
static int PSEG = 7; static float NE = .00045f;
static Poly mkpoly(vector<P2> k, bool open = false) { // Catmull-Rom through smooth points, straight into corners
  Poly o; o.open = open; int n = k.size(), m = open ? n - 1 : n; auto K = [&](int i) { return open ? k[min(max(i, 0), n - 1)] : k[((i % n) + n) % n]; };
  for (int i = 0; i < m; i++) { P2 a = K(i - 1), b = K(i), c = K(i + 1), d = K(i + 2); if (!b.s && !c.s) { o.p.push_back({b.u, b.v}); continue; } if (!b.s) a = {2 * b.u - c.u, 2 * b.v - c.v}; if (!c.s) d = {2 * c.u - b.u, 2 * c.v - b.v}; const int N = PSEG; for (int q = 0; q < N; q++) { float t = q / (float)N, t2 = t * t, t3 = t2 * t; auto f = [&](float A, float B, float C, float D) { return .5f * (2 * B + (C - A) * t + (2 * A - 5 * B + 4 * C - D) * t2 + (3 * B - A - 3 * C + D) * t3); }; o.p.push_back({f(a.u, b.u, c.u, d.u), f(a.v, b.v, c.v, d.v)}); } } if (open) o.p.push_back({k[n - 1].u, k[n - 1].v}); o.box(); return o; }
static vector<P2> grow(vector<P2> p, float k) { float cx = 0, cy = 0; for (auto &q : p) { cx += q.u; cy += q.v; } cx /= p.size(); cy /= p.size(); for (auto &q : p) { q.u = cx + (q.u - cx) * k; q.v = cy + (q.v - cy) * k; } return p; }
// ── surface features on a plate, all in the plate's own flat coordinates
struct Feat { int k; Poly p; float a, w, d; float x, y, r; int n; float dx, dy; }; // k 0 raise/inset area, 1 groove along a line, 2 round dimple, 3 row of slots
static float feat(const Feat &f, float x, float y) {
  if (f.k == 0) { float e = f.p.sd(x, y); return f.a * (1 - ss(-f.w, f.w, e)); }
  if (f.k == 1) { float e = f.p.sd(x, y); return -f.d * (1 - ss(f.w * .15f, f.w * 1.15f, e)); }
  if (f.k == 2) { float e = hypotf(x - f.x, y - f.y) - f.r; return f.a * (1 - ss(-f.w, f.w, e)); }
  if (f.k == 3) { float m = 1e9; for (int i = 0; i < f.n; i++) { float c = i - (f.n - 1) * .5f, px = x - f.x - f.dx * c, py = y - f.y - f.dy * c; float ca = cosf(f.d * D2R), sa = sinf(f.d * D2R), qx = px * ca + py * sa, qy = -px * sa + py * ca; float e = hypotf(max(fabsf(qx) - f.r + f.w, 0.f), qy) - f.w; m = min(m, e); } return f.a * (1 - ss(-.0012f, .0012f, m)); }
  return 0; }
struct PO { float off = .004f, t = .007f, crown = 0, cw = .025f, bev = .0016f, lift = 0; vector<Feat> f; int sym = 0; float ridge = 0, rw = .02f; float uc = 1e9; float und = 0; };
struct Meta { V c; };
// Plate wrapped on a limb: outline in (degrees around, height)
static Poly wrapPoly(const Field &F, const vector<P2> &pts, float uc, bool open = false) { vector<P2> q; for (auto &p : pts) q.push_back({(p.u - uc) * D2R * F.rad(p.u, p.v), p.v, p.s}); return mkpoly(q, open); }
static float midU(const vector<P2> &p) { float a = 1e9, b = -1e9; for (auto &q : p) { a = min(a, q.u); b = max(b, q.u); } return (a + b) / 2; }
static inline float profile(float e, float h, const PO &o, float x, float y) { float top = o.off + o.t; if (o.crown) top += o.crown * (1 - expf(min(e, 0.f) / o.cw)); if (o.lift) top += o.lift * ss(-.012f, 0, e); if (o.ridge) top += o.ridge * expf(-fabsf(x) / o.rw); for (auto &f : o.f) { if (f.k <= 1 && (x < f.p.x0 - .006f || x > f.p.x1 + .006f || y < f.p.y0 - .006f || y > f.p.y1 + .006f)) continue; top += feat(f, x, y); } return max(r2(e, h - top, o.bev), max(e, o.off - h) - 0.f); }
static SDF plate(const string &fn, vector<P2> pts, PO o) { const Field *F = &FL[fn]; float uc = o.uc < 1e8 ? o.uc : o.sym ? 0 : midU(pts); if (o.sym) { vector<P2> m; for (int i = (int)pts.size() - 1; i >= 0; i--) if (pts[i].u > .01f) m.push_back({-pts[i].u, pts[i].v, pts[i].s}); for (auto &q : m) pts.push_back(q); } Poly P = wrapPoly(*F, pts, uc);
  return [=](V p) { Field::S s = F->at(p); float du = s.u - uc; du -= 360 * floorf(du / 360 + .5f); float x = du * D2R * s.r, e = P.sd(x, p.y); return profile(e, s.h, o, o.sym ? fabsf(x) : x, p.y); }; }
// coordinates helper so features can be written in the same (degrees, height) terms as the outline
struct Wrap { const Field *F; float uc; P2 operator()(float u, float v, int s = 0) const { return {(u - uc) * D2R * F->rad(u, v), v, s}; } };
// Plate cut from any base shape by an outline drawn on a flat plane (origin o, axes U and W, facing N = U x W)
struct Frame { V o, U, W, N; };
static Frame frame(V o, V U, V W) { U = norm(U); W = norm(W - U * dot(U, W)); return {o, U, W, cross(U, W)}; }
static SDF plateP(SDF base, Frame fr, vector<P2> pts, PO o, float back = 0) { Poly P = mkpoly(pts); return [=](V p) { V q = p - fr.o; float x = dot(q, fr.U), y = dot(q, fr.W), n = dot(q, fr.N), e = P.sd(x, y), h = base(p); return max(profile(max(e, back - n), h, o, x, y), back - n); }; }
static Feat raiseF(vector<P2> p, float a, float w = .0015f) { Feat f{}; f.k = 0; f.p = mkpoly(p); f.a = a; f.w = w; return f; }
static Feat grooveF(vector<P2> p, float w = .0021f, float d = .0022f, bool open = true) { Feat f{}; f.k = 1; f.p = mkpoly(p, open); f.w = w; f.d = d; return f; }
static Feat dimple(float x, float y, float r, float a, float w = .0012f) { Feat f{}; f.k = 2; f.x = x; f.y = y; f.r = r; f.a = a; f.w = w; return f; }
static Feat slots(float x, float y, int n, float half, float w, float dx, float dy, float ang, float a) { Feat f{}; f.k = 3; f.x = x; f.y = y; f.n = n; f.r = half; f.w = w; f.dx = dx; f.dy = dy; f.d = ang; f.a = a; return f; }
// ── parts
enum { PRIM, SEC, ACC, METAL, RUBBER, GLOW, GLASS, HEAT, CARBON, STEEL };
struct Part { string name, bone; int slot; float order; int sym; vector<V> p, n; vector<float> wear, cav, ao; vector<int> t; };
static vector<Part> PARTS; static mutex MX; struct Job { Part h; SDF f; V lo, hi; float vs; }; static vector<Job> JOBS;
static void sculpt(string name, string bone, int slot, float order, SDF f, V lo, V hi, float vs = .0013f, int sym = 1) { Part h; h.name = name; h.bone = bone; h.slot = slot; h.order = order; h.sym = sym; JOBS.push_back({h, f, lo, hi, vs}); }
static V grad(const SDF &f, V p, float e) { return {f({p.x + e, p.y, p.z}) - f({p.x - e, p.y, p.z}), f({p.x, p.y + e, p.z}) - f({p.x, p.y - e, p.z}), f({p.x, p.y, p.z + e}) - f({p.x, p.y, p.z - e})}; }
static void meshJob(Job &J) {
  const SDF &f = J.f; float h = J.vs; V lo = J.lo; int nx = (int)ceilf((J.hi.x - lo.x) / h) + 1, ny = (int)ceilf((J.hi.y - lo.y) / h) + 1, nz = (int)ceilf((J.hi.z - lo.z) / h) + 1; const int B = 8; nx = (nx + B - 1) / B * B + 1; ny = (ny + B - 1) / B * B + 1; nz = (nz + B - 1) / B * B + 1; size_t N = (size_t)nx * ny * nz; vector<float> G(N, 1e3f); auto id = [&](int x, int y, int z) { return ((size_t)z * ny + y) * nx + x; }; auto P = [&](float x, float y, float z) { return V{lo.x + x * h, lo.y + y * h, lo.z + z * h}; };
  float R = B * .5f * 1.7321f * h; vector<char> act((nx / B) * (ny / B) * (nz / B), 0); int bx = nx / B, by = ny / B, bz = nz / B;
  for (int z = 0; z < bz; z++) for (int y = 0; y < by; y++) for (int x = 0; x < bx; x++) { float d = f(P(x * B + B / 2.f, y * B + B / 2.f, z * B + B / 2.f)); if (fabsf(d) < R * 1.9f + .001f) act[(z * by + y) * bx + x] = 1; else { float s = d > 0 ? 1e3f : -1e3f; if (s < 0) for (int c = 0; c <= B; c++) for (int b = 0; b <= B; b++) for (int a = 0; a <= B; a++) { float &q = G[id(x * B + a, y * B + b, z * B + c)]; if (q == 1e3f) q = s; } } }
  vector<char> done(N, 0); for (int z = 0; z < bz; z++) for (int y = 0; y < by; y++) for (int x = 0; x < bx; x++) if (act[(z * by + y) * bx + x]) for (int c = 0; c <= B; c++) for (int b = 0; b <= B; b++) for (int a = 0; a <= B; a++) { size_t i = id(x * B + a, y * B + b, z * B + c); if (!done[i]) { done[i] = 1; G[i] = f(P(x * B + a, y * B + b, z * B + c)); } }
  vector<int> C(N, -1); Part &O = J.h; static const int E[12][2] = {{0, 1}, {2, 3}, {4, 5}, {6, 7}, {0, 2}, {1, 3}, {4, 6}, {5, 7}, {0, 4}, {1, 5}, {2, 6}, {3, 7}};
  for (int z = 0; z < nz - 1; z++) for (int y = 0; y < ny - 1; y++) for (int x = 0; x < nx - 1; x++) { float v[8]; int m = 0; for (int k = 0; k < 8; k++) { v[k] = G[id(x + (k & 1), y + ((k >> 1) & 1), z + (k >> 2))]; if (v[k] < 0) m |= 1 << k; } if (!m || m == 255) continue; float sx = 0, sy = 0, sz = 0; int c = 0; for (auto &e : E) { float a = v[e[0]], b = v[e[1]]; if ((a < 0) == (b < 0)) continue; float t = cl(a / (a - b)); if (fabsf(a) > 9 || fabsf(b) > 9) t = .5f; int i = e[0], j = e[1]; sx += mixf(i & 1, j & 1, t); sy += mixf((i >> 1) & 1, (j >> 1) & 1, t); sz += mixf(i >> 2, j >> 2, t); c++; } C[id(x, y, z)] = O.p.size(); V m0 = P(x + sx / c, y + sy / c, z + sz / c);
    // put the vertex where the tangent planes meet, so creases stay straight
    float A[6] = {0, 0, 0, 0, 0, 0}; V rh = {0, 0, 0}; for (auto &e : E) { float a = v[e[0]], b = v[e[1]]; if ((a < 0) == (b < 0) || fabsf(a) > 9 || fabsf(b) > 9) continue; float t = cl(a / (a - b)); int i = e[0], j = e[1]; V q = P(x + mixf(i & 1, j & 1, t), y + mixf((i >> 1) & 1, (j >> 1) & 1, t), z + mixf(i >> 2, j >> 2, t)); { float d = f(q); V dir = norm(P(j & 1, (j >> 1) & 1, j >> 2) - P(i & 1, (i >> 1) & 1, i >> 2)); float s = (a < 0 ? -1.f : 1.f); q = q + dir * cl(d * s, -h * .3f, h * .3f); } V n = norm(grad(f, q, h * .12f)); A[0] += n.x * n.x; A[1] += n.x * n.y; A[2] += n.x * n.z; A[3] += n.y * n.y; A[4] += n.y * n.z; A[5] += n.z * n.z; rh = rh + n * dot(n, q - m0); }
    { float l = .07f * c; A[0] += l; A[3] += l; A[5] += l; float d00 = A[3] * A[5] - A[4] * A[4], d01 = A[2] * A[4] - A[1] * A[5], d02 = A[1] * A[4] - A[2] * A[3], det = A[0] * d00 + A[1] * d01 + A[2] * d02; if (fabsf(det) > 1e-9f) { float iv = 1 / det; V r = {(d00 * rh.x + d01 * rh.y + d02 * rh.z) * iv, (d01 * rh.x + (A[0] * A[5] - A[2] * A[2]) * rh.y + (A[1] * A[2] - A[0] * A[4]) * rh.z) * iv, (d02 * rh.x + (A[1] * A[2] - A[0] * A[4]) * rh.y + (A[0] * A[3] - A[1] * A[1]) * rh.z) * iv}; float L = len(r); if (L > h * .95f) r = r * (h * .95f / L); m0 = m0 + r; } }
    O.p.push_back(m0); }
  auto quad = [&](int a, int b, int c, int d, bool flip) { if (a < 0 || b < 0 || c < 0 || d < 0) return; if (flip) { swap(b, d); } auto dd = [&](int i, int j) { V q = O.p[i] - O.p[j]; return dot(q, q); }; if (dd(a, c) < dd(b, d)) { int t[6] = {a, b, c, a, c, d}; O.t.insert(O.t.end(), t, t + 6); } else { int t[6] = {a, b, d, b, c, d}; O.t.insert(O.t.end(), t, t + 6); } };
  for (int z = 1; z < nz - 1; z++) for (int y = 1; y < ny - 1; y++) for (int x = 1; x < nx - 1; x++) { float a = G[id(x, y, z)]; float b = G[id(x + 1, y, z)]; if ((a < 0) != (b < 0)) quad(C[id(x, y - 1, z - 1)], C[id(x, y, z - 1)], C[id(x, y, z)], C[id(x, y - 1, z)], !(a < 0)); b = G[id(x, y + 1, z)]; if ((a < 0) != (b < 0)) quad(C[id(x - 1, y, z - 1)], C[id(x - 1, y, z)], C[id(x, y, z)], C[id(x, y, z - 1)], !(a < 0)); b = G[id(x, y, z + 1)]; if ((a < 0) != (b < 0)) quad(C[id(x - 1, y - 1, z)], C[id(x, y - 1, z)], C[id(x, y, z)], C[id(x - 1, y, z)], !(a < 0)); }
  size_t n = O.p.size(); O.n.resize(n); O.wear.resize(n); O.cav.resize(n); for (size_t i = 0; i < n; i++) { V p = O.p[i], q0 = p; for (int k = 0; k < 1; k++) { float d = f(p); V g = grad(f, p, .00035f) * (1 / .0007f); float l2 = max(dot(g, g), .2f); V s = g * (d / l2); float l = len(s); if (l > h * .25f) s = s * (h * .25f / l); p = p - s; } if (len(p - q0) > h * 1.3f) p = q0; O.p[i] = p; V N = norm(grad(f, p, NE)); O.n[i] = N;
    auto curv = [&](float e) { V a = norm(fabsf(N.y) < .8f ? cross(N, V{0, 1, 0}) : cross(N, V{1, 0, 0})), b = cross(N, a); float s = 0; for (int k = 0; k < 8; k++) { float t = k * .7854f; V q = p + (a * cosf(t) + b * sinf(t)) * e; s += f(q); } return s / 8 / e; }; O.wear[i] = cl(curv(.0022f) * 2.2f); O.cav[i] = cl(-curv(.0035f) * 2.4f); }
}
// direct meshes: tubes, lathes, bolts
static int mesh(string name, string bone, int slot, float order, vector<V> p, vector<int> t, int sym = 1, float wear = .25f) { Part h; h.name = name; h.bone = bone; h.slot = slot; h.order = order; h.sym = sym; h.p = p; h.t = t; h.n.assign(p.size(), {0, 0, 0}); for (size_t i = 0; i < t.size(); i += 3) { V a = p[t[i]], b = p[t[i + 1]], c = p[t[i + 2]], n = cross(b - a, c - a); for (int k = 0; k < 3; k++) h.n[t[i + k]] = h.n[t[i + k]] + n; } for (auto &q : h.n) q = norm(q); h.wear.assign(p.size(), wear); h.cav.assign(p.size(), 0); PARTS.push_back(h); return PARTS.size() - 1; }
static vector<V> spline(vector<V> k, int per) { vector<V> o; int n = k.size(); for (int i = 0; i < n - 1; i++) { V a = k[max(i - 1, 0)], b = k[i], c = k[i + 1], d = k[min(i + 2, n - 1)]; for (int q = 0; q < per; q++) { float t = q / (float)per, t2 = t * t, t3 = t2 * t; auto f = [&](float A, float B, float C, float D) { return .5f * (2 * B + (C - A) * t + (2 * A - 5 * B + 4 * C - D) * t2 + (3 * B - A - 3 * C + D) * t3); }; o.push_back({f(a.x, b.x, c.x, d.x), f(a.y, b.y, c.y, d.y), f(a.z, b.z, c.z, d.z)}); } } o.push_back(k[n - 1]); return o; }
static void tube(string name, string bone, int slot, float order, vector<V> k, float r, int per = 8, int nr = 10, float rib = 0, float pitch = .006f, int sym = 1) { // rib > 0 makes a corrugated hose
  vector<V> c = spline(k, per); if (rib > 0) { vector<V> d; float acc = 0; float st = pitch / 4; d.push_back(c[0]); for (size_t i = 1; i < c.size(); i++) { V a = c[i - 1], b = c[i]; float L = len(b - a), s = st - acc; while (s < L) { d.push_back(a + (b - a) * (s / L)); s += st; } acc = L - (s - st); } c = d; } vector<V> p; vector<int> t; V u = {0, 0, 0}; for (size_t i = 0; i < c.size(); i++) { V d = norm(c[min(i + 1, c.size() - 1)] - c[i ? i - 1 : 0]); if (!i) u = norm(cross(d, fabsf(d.y) < .9f ? V{0, 1, 0} : V{1, 0, 0})); else u = norm(u - d * dot(u, d)); V w = cross(d, u); float R = r; if (rib > 0) R += (i % 4 == 0 ? rib : i % 4 == 2 ? -rib * .4f : rib * .45f); for (int j = 0; j < nr; j++) { float a = j * 6.2831853f / nr; p.push_back(c[i] + (u * cosf(a) + w * sinf(a)) * R); } } int m = c.size(); for (int i = 0; i < m - 1; i++) for (int j = 0; j < nr; j++) { int a = i * nr + j, b = i * nr + (j + 1) % nr, q[6] = {a, b, b + nr, a, b + nr, a + nr}; t.insert(t.end(), q, q + 6); } for (int e = 0; e < 2; e++) { int k0 = p.size(); p.push_back(c[e ? m - 1 : 0]); for (int j = 0; j < nr; j++) { int a = (e ? (m - 1) * nr : 0) + j, b = (e ? (m - 1) * nr : 0) + (j + 1) % nr; if (e) { int q[3] = {k0, a, b}; t.insert(t.end(), q, q + 3); } else { int q[3] = {k0, b, a}; t.insert(t.end(), q, q + 3); } } } mesh(name, bone, slot, order, p, t, sym, .15f); }
// hex-socket bolt sitting on a surface
static void bolt(string bone, float order, V c, V n, float r, int slot = METAL, int sym = 1) { n = norm(n); V u = norm(cross(n, fabsf(n.y) < .9f ? V{0, 1, 0} : V{1, 0, 0})), w = cross(n, u); vector<V> p; vector<int> t; const int S = 12; float prof[6][2] = {{1.0f, -.4f}, {1.0f, .28f}, {.86f, .46f}, {.56f, .46f}, {.50f, .40f}, {.48f, .08f}}; for (int k = 0; k < 6; k++) for (int j = 0; j < S; j++) { float a = j * 6.2831853f / S, R = prof[k][0]; if (k >= 4) { float hx = cosf(fmodf(a + .5236f, 1.0472f) - .5236f); R *= .92f / hx; } p.push_back(c + (u * cosf(a) + w * sinf(a)) * (R * r) + n * (prof[k][1] * r)); } for (int k = 0; k < 5; k++) for (int j = 0; j < S; j++) { int a = k * S + j, b = k * S + (j + 1) % S, q[6] = {a, b, b + S, a, b + S, a + S}; t.insert(t.end(), q, q + 6); } int k0 = p.size(); p.push_back(c + n * (.06f * r)); for (int j = 0; j < S; j++) { int q[3] = {k0, 5 * S + j, 5 * S + (j + 1) % S}; t.insert(t.end(), q, q + 3); } mesh("bolt", bone, slot, order, p, t, sym, .55f); }
static void boltOn(const string &fn, string bone, float order, float u, float y, float off, float r, int slot = METAL, int sym = 1) { const Field &F = FL[fn]; V c = F.pt(u, y, off), a = F.pt(u + 4, y, off), b = F.pt(u - 4, y, off), d = F.pt(u, y + .006f, off), e = F.pt(u, y - .006f, off); V n = cross(a - b, d - e); if (dot(n, V{sinf(u * D2R), 0, cosf(u * D2R)}) < 0) n = n * -1; bolt(bone, order, c, n, r, slot, sym); }
// lathe around an arbitrary axis: profile = (radius, height) pairs from the outside in
static void lathe(string name, string bone, int slot, float order, V c, V n, vector<array<float, 2>> prof, int S = 28, int sym = 1, float wear = .3f, int lobes = 0, float la = 0) { n = norm(n); V u = norm(cross(n, fabsf(n.y) < .9f ? V{0, 1, 0} : V{1, 0, 0})), w = cross(n, u); vector<V> p; vector<int> t; int m = prof.size(); // hard edges: duplicate rings
  int row = 0; vector<int> rs; for (int k = 0; k < m; k++) { bool dup = k > 0 && k < m - 1; if (dup) { float ax = prof[k][0] - prof[k - 1][0], ay = prof[k][1] - prof[k - 1][1], bx = prof[k + 1][0] - prof[k][0], by = prof[k + 1][1] - prof[k][1]; float co = (ax * bx + ay * by) / (hypotf(ax, ay) * hypotf(bx, by) + 1e-9f); dup = co < .8f; } for (int q = 0; q < (dup ? 2 : 1); q++) { for (int j = 0; j < S; j++) { float a = j * 6.2831853f / S; float R = prof[k][0] * (1 + (lobes ? la * cosf(a * lobes) : 0)); p.push_back(c + (u * cosf(a) + w * sinf(a)) * R + n * prof[k][1]); } rs.push_back(k); row++; } } for (int k = 0; k < row - 1; k++) if (rs[k] != rs[k + 1]) for (int j = 0; j < S; j++) { int a = k * S + j, b = k * S + (j + 1) % S, q[6] = {a, b, b + S, a, b + S, a + S}; t.insert(t.end(), q, q + 6); } mesh(name, bone, slot, order, p, t, sym, wear); }
