// One small JSON document in the browser's storage. Everything the player owns or changed lives here; the city state does not.
const KEY = 'aerie.save.v1';
const DEF = () => ({ v: 1, started: false, callsign: 'Kestrel', suit: 'kestrel', last: { kestrel: 'kestrel', halyard: 'dockhand' }, colors: {}, pos: null, time: 17.4, missions: {}, beacons: [], rep: 0, cash: 0, up: {}, paint: {}, finds: [], stats: { broken: 0, drones: 0, km: 0 }, settings: { quality: null, difficulty: 'normal', master: 80, music: 55, sfx: 90, ambient: 70, mute: false, voice: true, sens: 100, invert: false, shake: 100, hud: true, adaptive: true, weather: 'auto', clock: 'normal', hurt: true, police: true } });
export class Save {
  constructor() { this.d = DEF(); this.ok = true; try { const s = localStorage.getItem(KEY); if (s) { const o = JSON.parse(s), b = DEF(); this.d = { ...b, ...o, settings: { ...b.settings, ...o.settings }, stats: { ...b.stats, ...o.stats }, last: { ...b.last, ...o.last } }; } } catch { this.ok = false; } }
  write() { try { localStorage.setItem(KEY, JSON.stringify(this.d)); this.ok = true; } catch { this.ok = false; } return this.ok; }
  fresh() { const s = this.d.settings; this.d = DEF(); this.d.settings = s; }
}
