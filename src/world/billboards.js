// Animated screens. Every advert is an invented brand drawn to one canvas atlas; the shader scrolls, wipes and flickers them.
import * as THREE from 'three';
import { patch } from '../render/atmos.js';
const F = '"Saira",system-ui,sans-serif';
export function drawMark(c, x, y, s, col) {           // Aerie mark: three stacked wing chevrons
  c.save(); c.translate(x, y); c.scale(s, s); c.fillStyle = col;
  for (let k = 0; k < 3; k++) { const e = 1 - k * .2, o = k * .34; for (const q of [-1, 1]) { c.beginPath(); c.moveTo(0, -.55 + o); c.lineTo(q * e, .12 + o - .5 * k * .1); c.lineTo(q * e * .82, .3 + o); c.lineTo(0, -.32 + o); c.fill(); } }
  c.restore();
}
const ADS = [
  ['HUMMINGBIRD AIR', 'Mumbai — New York, non-stop', '#0b5a6b', '#ffd9a0', 'bird'], ['SAFFRON NIGHTS', 'A musical. Now at the Lyceum', '#7a1230', '#ffb52e', 'sun'],
  ['KOPI KOPI', 'Cold brew, warm people', '#e8dcc6', '#5a2c16', 'cup'], ['ORBIT 98.8', 'The sound above the city', '#15123a', '#ff5fa2', 'wave'],
  ['TALL ORDER', 'Slices bigger than your plans', '#d4421e', '#fff1d0', 'slice'], ['NEEM & CO', 'Skincare from the garden', '#0f4d33', '#d8f0c0', 'leaf'],
  ['VOLTA', 'The bike that climbs for you', '#f2c31b', '#17181a', 'bolt'], ['GLASSHOUSE', 'Rooftop garden, open till 2', '#0e2f46', '#8fe0d0', 'grid'],
];
export class Billboards {
  constructor(list, q) {
    const cv = document.createElement('canvas'), W = q.tex * 2, H = q.tex * 2; cv.width = W; cv.height = H; const c = cv.getContext('2d'); this.cv = cv;
    const cell = (i, fn) => { const x = (i % 4) * W / 4, y = Math.floor(i / 4) * H / 4; c.save(); c.beginPath(); c.rect(x, y, W / 4, H / 4); c.clip(); c.translate(x, y); fn(W / 4, H / 4); c.restore(); };
    ADS.forEach((a, i) => cell(i, (w, h) => {
      const gr = c.createLinearGradient(0, 0, w, h); gr.addColorStop(0, a[2]); gr.addColorStop(1, new THREE.Color(a[2]).lerp(new THREE.Color(a[3]), .28).getStyle()); c.fillStyle = gr; c.fillRect(0, 0, w, h); c.fillStyle = a[3]; c.strokeStyle = a[3]; c.lineWidth = w * .02; const X = w * .5, Y = h * .38, r = h * .2;
      c.beginPath();
      if (a[4] === 'sun') { for (let k = 0; k < 16; k++) { const t = k / 16 * 6.283; c.moveTo(X + Math.cos(t) * r * 1.2, Y + Math.sin(t) * r * 1.2); c.lineTo(X + Math.cos(t) * r * 1.7, Y + Math.sin(t) * r * 1.7); } c.stroke(); c.beginPath(); c.arc(X, Y, r, 0, 7); c.fill(); }
      else if (a[4] === 'bird') { c.moveTo(X - r * 2, Y - r * .6); c.quadraticCurveTo(X - r * .4, Y - r * .2, X, Y + r * .5); c.quadraticCurveTo(X + r * .4, Y - r * 1.4, X + r * 2.1, Y - r * 1.2); c.quadraticCurveTo(X + r * .8, Y - r * .2, X + r * .3, Y + r * 1.1); c.lineTo(X - r * .3, Y + r * .9); c.quadraticCurveTo(X - r * .7, Y + r * .1, X - r * 2, Y - r * .6); c.fill(); }
      else if (a[4] === 'wave') { for (let k = 0; k < 21; k++) { const hh = r * (.3 + 1.3 * Math.abs(Math.sin(k * 1.7) * Math.cos(k * .6))); c.fillRect(w * .16 + k * w * .033, Y - hh / 2, w * .02, hh); } }
      else if (a[4] === 'slice') { c.moveTo(X, Y + r * 1.3); c.lineTo(X - r, Y - r); c.quadraticCurveTo(X, Y - r * 1.6, X + r, Y - r); c.fill(); c.fillStyle = a[2]; for (const [p, q2] of [[-.35, -.5], [.3, -.6], [0, .2]]) { c.beginPath(); c.arc(X + p * r, Y + q2 * r, r * .17, 0, 7); c.fill(); } c.fillStyle = a[3]; }
      else if (a[4] === 'leaf') { c.moveTo(X, Y - r * 1.4); c.quadraticCurveTo(X + r * 1.6, Y, X, Y + r * 1.4); c.quadraticCurveTo(X - r * 1.6, Y, X, Y - r * 1.4); c.fill(); }
      else if (a[4] === 'bolt') { c.moveTo(X + r * .3, Y - r * 1.4); c.lineTo(X - r * .9, Y + r * .2); c.lineTo(X - r * .05, Y + r * .2); c.lineTo(X - r * .3, Y + r * 1.4); c.lineTo(X + r * .9, Y - r * .3); c.lineTo(X + r * .05, Y - r * .3); c.fill(); }
      else if (a[4] === 'cup') { c.fillRect(X - r, Y - r * .7, r * 1.7, r * 1.7); c.arc(X + r * .8, Y + r * .1, r * .5, -1.6, 1.6); c.stroke(); }
      else { for (let k = 0; k < 4; k++) for (let m = 0; m < 3; m++) c.strokeRect(X - r * 1.5 + k * r * .78, Y - r + m * r * .7, r * .66, r * .58); }
      c.textAlign = 'center'; c.font = `800 ${h * .135}px ${F}`; c.fillText(a[0], w / 2, h * .8, w * .92); c.font = `500 ${h * .062}px ${F}`; c.fillText(a[1], w / 2, h * .91, w * .9);
    }));
    const plate = (i, txt, bg, fg, wt = 700, mark) => cell(i, (w, h) => { c.fillStyle = bg; c.fillRect(0, 0, w, h); c.fillStyle = fg; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = `${wt} ${h * .62}px ${F}`; c.save(); if (mark) { c.translate(w / 2, h / 2); drawMark(c, 0, 0, h * .4, fg); } else { c.translate(w / 2, h / 2); const m = c.measureText(txt).width; c.scale(w * .94 / m, 1.3); c.fillText(txt, 0, 0); } c.restore(); });
    plate(8, '', '#0a0f14', '#ffd28a', 700, true); plate(9, 'AERIE TOWER', '#16181a', '#ffe9c4'); plate(10, 'RAIZADA AEROSPACE', '#e8e6df', '#1b2a30'); plate(11, 'GRAND CENTRAL TERMINAL', '#8d8068', '#2a241a', 600); plate(12, 'PIER 60 PROVING GROUND', '#e0a21a', '#17181a');
    plate(13, 'HARBOR WIND 14 KT  ·  DRONE CORRIDOR CLOSED  ·  SUBWAY RUNNING NORMALLY', '#060606', '#ffb040', 600);
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8; this.tex = tex;
    const P = [], UV = [], A = [], N = [], I = []; const cellOf = { mark: 8, aerie: 9, raizada: 10, terminal: 11, range: 12, ticker: 13 };
    list.forEach((b, i) => {
      const k = P.length / 3, c0 = Math.cos(b.ry), s0 = Math.sin(b.ry), ci = cellOf[b.kind] ?? (i * 5) % 8, anim = b.kind === 'ad' || b.kind === 'mega' ? 1 : b.kind === 'ticker' ? 2 : 0;
      for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) { P.push(b.x + c0 * (u - .5) * b.w, b.y + (v - .5) * b.h, b.z - s0 * (u - .5) * b.w); N.push(s0, 0, c0); UV.push(u, v); A.push(ci, anim, b.w, b.h); }
      I.push(k, k + 1, k + 2, k, k + 2, k + 3);
      if (anim === 1) { // casing
        const q = P.length / 3, d = .5; for (const [u, v] of [[-.02, -.03], [1.02, -.03], [1.02, 1.03], [-.02, 1.03]]) { P.push(b.x + c0 * (u - .5) * b.w - s0 * .12, b.y + (v - .5) * b.h, b.z - s0 * (u - .5) * b.w - c0 * .12); N.push(s0, 0, c0); UV.push(0, 0); A.push(-1, 0, 1, 1); } I.push(q, q + 1, q + 2, q, q + 2, q + 3); }
    });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('aT', new THREE.Float32BufferAttribute(UV, 2)); g.setAttribute('aB', new THREE.Float32BufferAttribute(A, 4)); g.setIndex(I);
    const m = patch(new THREE.MeshStandardMaterial({ color: 0x111111, roughness: .3 }), {
      key: 'bill', uniforms: { uAds: { value: tex } }, vPars: 'attribute vec2 aT;attribute vec4 aB;varying vec2 vT;varying vec4 vB;', vBegin: 'vT=aT;vB=aB;', fPars: 'varying vec2 vT;varying vec4 vB;uniform sampler2D uAds;vec3 ad(float c,vec2 u){u=clamp(u,.004,.996);return texture2D(uAds,vec2((mod(c,4.)+u.x)*.25,1.-(floor(c/4.)+1.-u.y)*.25)).rgb;}',
      fEmis: `if(vB.x>=0.){float id=floor(vB.x+.5);vec2 u=vT;vec3 e;
        if(vB.y>1.5){u.x=fract(u.x*.45+uTime*.03);e=ad(id,u);}
        else if(vB.y>.5){float t=uTime*.11+id*.37+vB.z;float k=floor(t),f=fract(t);float n0=mod(id+k*3.,8.),n1=mod(id+(k+1.)*3.,8.);float w=smoothstep(.9,1.,f);float m0=step(u.x+.08*sin(u.y*9.),w*1.2-.1);vec2 z=(u-.5)*(1.-.05*f)+.5;e=mix(ad(n0,z),ad(n1,u),m0);
          vec2 px=u*vB.zw*5.;float led=.8+.2*step(.25,fract(px.x))*step(.25,fract(px.y));e*=mix(1.,led*1.1,smoothstep(80.,20.,length(vViewPosition)));}
        else e=ad(id,u);
        totalEmissiveRadiance+=e*(vB.y>.5?mix(.75,2.1,uNight):mix(.35,1.3,uNight));}`
    });
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false;
    if (document.fonts) document.fonts.ready.then(() => { tex.needsUpdate = true; });
  }
}
