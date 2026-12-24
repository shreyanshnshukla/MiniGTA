// The big machines in the collection: jets, rockets and submarines. Sculpted for this game (assets/rides), three levels of detail,
// painted by one shader with panel wear, stripes and lettering drawn from a sheet.
import * as THREE from 'three';
import { patch } from '../render/atmos.js';
import { loadArmour } from '../actors/armour.js';
const SCALE = { jet: 9, sub: 5.5, rocket: 26 }, KIND = { jet: 0, sub: 1, rocket: 2 };
// 0 paint 1 trim 2 glass 3 carbon 4 steel 5 rubber/crew 6 lamp 7 beacon 8 engine glow 9 brushed metal
const MAT = { paint: 0, s1_paint: 0, s2_paint: 0, missile: 1, trim: 1, duct: 1, s1_fin: 1, cap_paint: 1, glass: 2, port: 2, cap_glass: 2, frame: 3, under: 3, s1_dark: 3, cap_dark: 3, nozzle: 4, s1_nozzle: 4, s2_nozzle: 4, prop: 4, housing: 9, gear: 9, wheel: 5, pilot: 5, lamp: 6, nav: 6, beacon: 7, glow: 8 };
const GROUP = { jet: n => /gear|wheel/.test(n) ? 'gear' : /missile/.test(n) ? 'missile' : 'body', sub: n => n === 'prop' ? 'prop' : 'body', rocket: n => n.startsWith('s1') || n === 'beacon' ? 's1' : n.startsWith('s2') ? 's2' : 'cap' };
const D = {}, G = {}; let sheet = null;
export const rideReady = k => !!D[k];
const pending = {};
export function loadRide(kind, base = 'assets/') { return pending[kind] ||= loadArmour(kind, base, 'rides/').then(d => { D[kind] = d; return d; }).catch(e => { delete pending[kind]; throw e; }); }
function geo(kind) {
  if (G[kind]) return G[kind]; const d = D[kind], S = SCALE[kind], n = d.pid.length, pos = new Float32Array(n * 3), nor = new Int8Array(n * 4), aM = new Float32Array(n), aux = new Uint8Array(n * 4), mat = d.parts.map(p => MAT[p.name] ?? 3), grp = d.parts.map(p => GROUP[kind](p.name));
  for (let i = 0; i < n; i++) { for (let k = 0; k < 3; k++) { pos[i * 3 + k] = d.pos[i * 3 + k] * S; nor[i * 4 + k] = d.nor[i * 4 + k]; aux[i * 4 + k] = d.aux[i * 4 + k]; } aM[i] = mat[d.pid[i]]; }
  const at = { position: new THREE.BufferAttribute(pos, 3), normal: new THREE.BufferAttribute(nor, 4, true), aM: new THREE.BufferAttribute(aM, 1), aO: new THREE.BufferAttribute(aux, 4, true) }, out = {};
  for (const g of new Set(grp)) out[g] = d.lod.map(l => { const ix = []; for (let i = 0; i < l.length; i += 3) if (grp[d.pid[l[i]]] === g) ix.push(l[i], l[i + 1], l[i + 2]); const q = new THREE.BufferGeometry(); for (const k in at) q.setAttribute(k, at[k]); q.setIndex(new THREE.BufferAttribute(new Uint32Array(ix), 1)); return q; }); return G[kind] = out; }
// lettering and marks, one row each: jet tail code, jet mark, submarine name, rocket name
function draw() { const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 512; const c = cv.getContext('2d'), F = (s, w = 800) => `${w} ${s}px Saira,sans-serif`; c.textBaseline = 'middle'; c.fillStyle = '#fff';
  c.font = F(84); c.fillText('AE 07', 20, 68); c.font = F(40, 600); c.fillText('NO STEP', 420, 44); c.fillText('RESCUE', 420, 96); c.save(); c.translate(860, 64); c.lineWidth = 7; c.strokeStyle = '#fff'; c.beginPath(); c.arc(0, 0, 50, 0, 7); c.stroke(); c.beginPath(); c.moveTo(-34, -6); c.quadraticCurveTo(-12, -26, 0, -4); c.quadraticCurveTo(12, -26, 34, -6); c.quadraticCurveTo(14, -10, 0, 26); c.quadraticCurveTo(-14, -10, -34, -6); c.fill(); c.restore();
  c.font = F(92); c.fillText('GANNET', 24, 196); c.font = F(44, 600); c.fillText('AE-S 2', 560, 200); c.font = F(110, 900); c.fillText('A E R I E', 24, 324); c.font = F(48, 600); c.fillText('HUDSON RANGE', 600, 326); c.font = F(80); c.fillText('01', 24, 448); c.fillText('LIFT HERE', 300, 448); sheet = new THREE.CanvasTexture(cv); sheet.flipY = false; sheet.anisotropy = 8; }
export const PAINT = { prim: '#5b646b', sec: '#23272b', acc: '#ff7a2c', glow: '#ffb468', pat: 0 };
function material(kind, q, P) {
  if (!sheet) draw(); const hi = !!q.clearcoat, u = { uPr: { value: new THREE.Color(P.prim) }, uSe: { value: new THREE.Color(P.sec) }, uAc: { value: new THREE.Color(P.acc) }, uGl: { value: new THREE.Color(P.glow) }, uPat: { value: P.pat || 0 }, uHot: { value: 0 }, uBulb: { value: 1 }, uDmg: { value: 0 }, uHeat: { value: 0 }, tMk: { value: sheet } };
  const m = patch(new (hi ? THREE.MeshPhysicalMaterial : THREE.MeshStandardMaterial)({ roughness: .4, metalness: .3, ...(hi ? { clearcoat: 1, clearcoatRoughness: .08 } : {}) }), { key: 'ride' + kind + (hi ? 'h' : ''), studio: 'vec3(pC*.5)', uniforms: u, defines: '#define RK ' + KIND[kind] + '\n',
    vPars: 'attribute float aM;attribute vec4 aO;varying float vM;varying vec4 vO;varying vec3 vOP,vON;', vNormal: 'vON=objectNormal;', vBegin: 'vM=aM;vO=aO;vOP=position;',
    fPars: 'varying float vM;varying vec4 vO;varying vec3 vOP,vON;uniform sampler2D tMk;uniform vec3 uPr,uSe,uAc,uGl;uniform float uPat,uHot,uBulb,uDmg,uHeat;float gM,pR,pM,pC;vec3 pE;float mk(vec2 a,vec2 b,vec2 p,vec4 r){vec2 t=(p-a)/(b-a);if(t.x<0.||t.x>1.||t.y<0.||t.y>1.)return 0.;return texture2D(tMk,mix(r.xy,r.zw,vec2(t.x,1.-t.y))).a;}',
    fColor: /* glsl */`{gM=floor(vM+.5);pE=vec3(0.);pC=0.;vec3 n=normalize(vON),q=vOP;vec3 c=uPr;pR=.4;pM=.35;float side=step(abs(n.y),.72);
      if(gM<1.5){c=gM<.5?uPr:uSe;pC=.8;
        #if RK==0
          float nz=vn(q.xz*.55+q.y*.3)*.6+vn(q.xz*1.7)*.4;if(uPat<.5){c=mix(c,c*.62,smoothstep(.47,.53,nz));c=mix(c,uPr*1.25,step(n.y,-.35)*.6);}else if(uPat<1.5){float s=abs(fract(q.z*.12-abs(q.x)*.21)-.5);c=mix(c,uSe,smoothstep(.10,.09,s));}else{c=mix(c,uSe,smoothstep(.02,-.02,q.y-1.78+.05*q.z));}
          if(gM<.5){c=mix(c,vec3(.022),smoothstep(6.55,6.60,q.z));c=mix(c,uSe*.8,smoothstep(.62,.60,abs(q.x))*step(1.98,q.y)*step(4.6,q.z)*step(q.z,6.4));float le=smoothstep(.0,.02,abs(q.x)-1.4)*step(abs(q.z-3.3+abs(q.x)*.95),.16);c=mix(c,vec3(.10),le*.0);
            float tl=step(2.55,q.y)*step(q.z,-3.6);c=mix(c,uAc,tl*step(3.42,q.y)*step(q.y,3.62));vec2 f=vec2(q.x>0.?q.z:-q.z,q.y);float m=q.x>0.?mk(vec2(-4.55,2.72),vec2(-6.05,3.28),f,vec4(.02,.02,.30,.24)):mk(vec2(4.55,2.72),vec2(6.05,3.28),f,vec4(.02,.02,.30,.24));c=mix(c,vec3(.86),m*tl);
            float w=q.x>0.?mk(vec2(3.05,-2.75),vec2(4.05,-1.75),vec2(q.x,q.z),vec4(.79,.02,.89,.23)):mk(vec2(-4.05,-2.75),vec2(-3.05,-1.75),vec2(q.x,q.z),vec4(.79,.02,.89,.23));c=mix(c,vec3(.80),w*step(.4,n.y));c=mix(c,vec3(.72,.06,.04),mk(vec2(1.6,.4),vec2(2.5,.62),vec2(abs(q.x),q.z),vec4(.41,.03,.60,.15))*step(.5,n.y));}
          pR=.52;pC=.25;pM=.45;
        #elif RK==1
          if(gM<.5){float b=smoothstep(.012,.0,abs(q.y-1.50)-.16)*step(-3.4,q.z);c=mix(c,vec3(.86,.85,.80),b*side);c=mix(c,uSe,smoothstep(.0,.05,.62-q.y+.2*sin(q.z*.6)*.3));c=mix(c,uAc,step(3.42,q.y)*step(abs(q.z+.1),1.2));vec2 f=vec2(q.x>0.?-q.z:q.z,q.y);c=mix(c,uSe*.7,mk(vec2(-1.6,1.98),vec2(1.0,2.42),f,vec4(.01,.27,.42,.49))*side*step(uPat,.5));c=mix(c,vec3(.12),mk(vec2(-.55,2.72),vec2(.55,2.98),f,vec4(.53,.29,.74,.48))*side);}
          pR=.30;pM=.10;
        #else
          float an=atan(q.x,q.z);if(gM<.5){float rl=step(q.y,30.)*step(0.,sin(an*2.));c=mix(c,vec3(.018),step(2.6,q.y)*step(q.y,6.2)*step(0.,sin(an*2.)));c=mix(c,vec3(.018),step(20.6,q.y)*step(q.y,25.4)*step(0.,-sin(an*2.)));c=mix(c,uAc,step(11.,q.y)*step(q.y,11.9));c=mix(c,uAc,step(34.,q.y)*step(q.y,34.6));float r=1.86;for(int k=0;k<2;k++){float a=an-(k<1?.0:3.14159);a-=6.28318*floor(a/6.28318+.5);vec2 f=vec2(20.2-q.y,-a*r);c=mix(c,uSe*.55,mk(vec2(.2,-.75),vec2(7.8,.75),f,vec4(.01,.51,.52,.76)));}}
          else{c=mix(c,vec3(.035),step(36.3,q.y)*smoothstep(39.4,39.5,q.y));c=mix(c,uAc,step(37.05,q.y)*step(q.y,37.25));}
          pR=.34;pM=.05;
        #endif
        float e=vO.y,cv=vO.z;c=mix(c,vec3(.42,.43,.44),smoothstep(.62,.95,e)*.35);c*=1.-.35*smoothstep(.55,.95,cv);float dirt=vn(q.xy*2.1+q.z*1.3)*vn(q.zx*5.+q.y*3.);c=mix(c,c*.55,dirt*.45);pR+=dirt*.18;}
      else if(gM<2.5){c=RK==1?vec3(.02,.045,.05):vec3(.035,.022,.008);pR=.03;pM=RK==0?.55:.1;pC=1.;pE+=uBulb*uNight*vec3(.05,.10,.12)*(RK==1?1.4:.35);}
      else if(gM<3.5){c=vec3(.020)*(.8+.4*step(.5,fract((q.x+q.y+q.z)*22.)));pR=.42;pM=.2;pC=.3;}
      else if(gM<4.5){c=mix(vec3(.46,.43,.40),vec3(.30,.24,.30),vn(q.yz*3.)*.7);pM=.95;pR=.30;pE=vec3(1.,.25,.06)*uHot*smoothstep(.2,.9,vO.x)*RIDEH;}
      else if(gM<5.5){c=vec3(.028,.030,.034);pR=.75;pM=0.;}
      else if(gM<6.5){c=vec3(.7);pR=.1;pM=0.;pE=(RK==0?(q.x>0.?vec3(.05,1.,.25):vec3(1.,.05,.03))*5.:vec3(1.,.93,.80)*13.)*uBulb;}
      else if(gM<7.5){c=uAc*.4;pE=vec3(1.,.08,.03)*step(.82,fract(uTime*.9))*11.*uBulb;pR=.2;pM=0.;}
      else if(gM<8.5){c=vec3(.03);pR=.5;pM=.2;pE=mix(uGl,vec3(.55,.70,1.),.35)*uHot*13.;}
      else{c=vec3(.45,.46,.47);pM=.9;pR=.34;}
      if(uDmg>0.){float s=vn(q.xz*1.3+q.y)*.6+vn(q.zy*4.1+q.x*2.)*.4;c=mix(c,vec3(.02),smoothstep(1.-uDmg*.75,1.05-uDmg*.6,s));pC*=1.-uDmg;}
      if(uHeat>0.){float h=smoothstep(.2,1.,dot(n,normalize(vec3(0.,-1.,.0)))+.35);pE+=mix(vec3(1.,.18,.03),vec3(1.,.62,.30),h)*h*uHeat*9.;}
      diffuseColor.rgb=c;}`.replace('RIDEH', '4.5'),
    fRough: 'roughnessFactor=clamp(pR-uWet*.08,.03,1.);', fNormal: 'metalnessFactor=pM;', fMat: hi ? 'material.clearcoat*=pC;' : '', fEmis: 'totalEmissiveRadiance+=pE;', fAO: 'float ao_=mix(.18,1.,vO.x);reflectedLight.indirectDiffuse*=ao_;reflectedLight.directDiffuse*=mix(1.,vO.x,.35);reflectedLight.indirectSpecular*=clamp(vO.x*1.5-.2,0.,1.);' });
  return { m, u }; }
// one machine in the scene: a group whose parts can be hidden or thrown away separately
export class RideModel {
  constructor(kind, q, paint = {}) { this.kind = kind; const P = this.P = { ...PAINT, ...paint }, { m, u } = material(kind, q, P); this.mat = m; this.u = u; this.root = new THREE.Group(); this.parts = {}; this.q = q; const g = geo(kind); this.lod = -1; for (const k in g) { const o = this.parts[k] = new THREE.Mesh(g[k][0], m); o.castShadow = true; o.receiveShadow = true; o.userData.g = g[k]; this.root.add(o); } if (kind === 'sub') { const o = this.parts.prop, y = 1.55; o.geometry = null; o.userData.g = g.prop.map(x => { const c = x.clone(); c.setAttribute('position', x.attributes.position.clone()); c.translate(0, -y, 0); return c; }); o.position.y = y; } this.setLod(0); }
  setLod(l) { l = Math.min(2, Math.max(0, l)); if (this.lod === l) return; this.lod = l; for (const k in this.parts) this.parts[k].geometry = this.parts[k].userData.g[l]; }
  eye(d) { const k = this.q.bloom > 4 ? 1 : .5; this.setLod(d < 70 * k ? 0 : d < 260 * k ? 1 : 2); }
  paint(P) { Object.assign(this.P, P); this.u.uPr.value.set(this.P.prim); this.u.uSe.value.set(this.P.sec); this.u.uAc.value.set(this.P.acc); this.u.uGl.value.set(this.P.glow); this.u.uPat.value = this.P.pat || 0; }
  dispose() { this.root.removeFromParent(); this.mat.dispose(); }
}
