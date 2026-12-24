// Keeps the picture as sharp as this device can draw smoothly. Resolution moves in small steps: down when frames run late,
// up when there is room. If lowering it does not help (a phone in low-power mode, or a busy processor) it settles for a steady
// thirty frames a second and spends the time on sharpness instead.
const F60 = 17.6, F30 = 34.8;
export class Governor {
  constructor(o = {}) { this.min = o.min ?? .5; this.floor = o.floor ?? .72; this.max = o.max ?? 1; this.s = Math.min(this.max, o.start ?? 1); this.T = o.half ? F30 : F60; this.reset(o.grace ?? 3); }
  get half() { return this.T === F30; }
  reset(grace = 2) { this.buf = []; this.sum = 0; this.wait = Math.max(this.wait || 0, grace * 1000); this.ceil = 99; this.ceilT = 0; this.back = 24; this.ok = 0; this.late = 0; this.flat = 0; this.prev = null; this.fast = 0; this.settled = 0; this.bad = 0; }
  // the state changed or something heavy is loading: let it pass before judging
  rest(sec) { this.wait = Math.max(this.wait, sec * 1000); this.buf.length = 0; this.sum = 0; }
  // returns { s } when the scale should change, { drop: true } when even the lowest is not enough, otherwise null
  push(ms) {
    if (ms > 260) return null; if (this.wait > 0) { this.wait -= ms; return null; } this.buf.push(ms); this.sum += ms; if (this.ceilT > 0 && (this.ceilT -= ms / 1000) <= 0) this.ceil = 99; if (this.sum < 1000 || this.buf.length < 12) return null;
    const b = this.buf.sort((x, y) => x - y), k = Math.max(6, Math.floor(b.length * .86)); let m = 0; for (let i = 0; i < k; i++) m += b[i]; m /= k; this.ft = m; this.buf = []; this.sum = 0; return this._judge(m); }
  _set(s) { s = Math.min(this.max, Math.max(this.min, s)); if (Math.abs(s - this.s) < .012) return null; this.s = s; this.wait = 240; this.settled = 0; return { s }; }
  _judge(m) {
    const T = this.T, s = this.s, slow = m > T * (T === F60 ? 1.2 : 1.13); this.settled++;
    if (this.prev && this.prev.up) { const p = this.prev; this.prev = null; if (slow) { this.ceil = p.s; this.ceilT = this.back; this.back = Math.min(240, this.back * 2); this.ok = 0; return this._set(p.s); } }
    if (slow) { this.ok = 0; if (++this.late < 2 && m < T * 1.8) return null; this.late = 0;
      // did the last step down buy anything?
      if (this.prev && !this.prev.up) { this.flat = m > this.prev.m * .93 ? this.flat + 1 : 0; } if (T === F60 && (this.flat >= 2 || s <= this.floor + .001)) { if (m < 60) { this.T = F30; this.flat = 0; this.prev = null; this.ceil = 99; this.ceilT = 0; this.fast = 0; this.top = s; if (m <= F30 * 1.13) return this._set(Math.min(this.max, Math.max(s, .9))); } }
      if (s <= this.min + .001) { return m > 46 && ++this.bad > 3 ? (this.bad = 0, { drop: true }) : null; }
      this.prev = { s, m }; this.ceil = Math.min(this.ceil, s); this.ceilT = Math.max(this.ceilT, 14); return this._set(s * Math.min(.92, Math.max(.76, Math.sqrt(T / m)))); }
    this.late = 0; this.bad = 0; if (this.prev && !this.prev.up) this.prev = null;
    // thirty was the goal but the device has started to hit sixty at this size: aim for sixty again
    if (T === F30) { this.fast = m < 19 ? this.fast + 1 : 0; if (this.fast >= 6) { this.T = F60; this.fast = 0; this.flat = 0; this.ceil = s; this.ceilT = 20; } }
    if (m <= T * 1.04 && s < this.max - .001) { if (++this.ok >= 2) { const n = Math.min(this.max, s * 1.1, this.ceil * .985); if (n > s * 1.02) { this.ok = 0; this.prev = { s, m, up: true }; const r = this._set(n); if (!r) this.prev = null; return r; } } } else this.ok = 0;
    return null; }
}
