// Streets, sidewalks, waterfront, park terrain and the rivers. No textures: lane paint, asphalt, paving,
// grass and puddles are all evaluated analytically in world space.
import * as THREE from 'three';
import { AV, ST, AVH, STH, CURB, JN, JS, Z_NORTH, Z_SOUTH, WATER_Y, PARK, PARKS, LAKE, GRID, WORLD, shore, shoreE, shoreW, nodeAt, cellAt, avSeg, stSeg, parkHeight } from '../core/config.js';
import { NEAR } from './facade.js';
import { U, patch, rawMat, GLSL_COMMON } from '../render/atmos.js';

const FARX = 26000, SUP = 1600;
export function buildGround(q) {
  const chunks = new Map(); let C = null; const at = (x, z) => { const k = Math.floor((x + 8000) / SUP) * 100 + Math.floor((z + 8000) / SUP); C = chunks.get(k); if (!C) chunks.set(k, C = { P: [], N: [], T: [], I: [] }); };
  const quad = (a, b, c, d, n, k, uv) => { const { P, N, T, I } = C, s = P.length / 3; P.push(...a, ...b, ...c, ...d); for (let i = 0; i < 4; i++) { N.push(n[0] * 127, n[1] * 127, n[2] * 127, 0); T.push(uv[i * 2], uv[i * 2 + 1], k); } I.push(s, s + 1, s + 2, s, s + 2, s + 3); };
  // kinds: 0 avenue, 1 street, 2 intersection, 3 block, 4 esplanade, 5 curb or quay face, 6 land beyond the map, 7 green
  const U4 = [0, 0, 1, 0, 1, 1, 0, 1], flat = (x0, z0, x1, z1, y, k) => { at((x0 + x1) / 2, (z0 + z1) / 2); quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], [0, 1, 0], k, [x0, z1, x1, z1, x1, z0, x0, z0]); };
  const curbs = (x0, z0, x1, z1) => { const h = CURB; quad([x0, 0, z1], [x1, 0, z1], [x1, h, z1], [x0, h, z1], [0, 0, 1], 5, U4); quad([x1, 0, z0], [x0, 0, z0], [x0, h, z0], [x1, h, z0], [0, 0, -1], 5, U4); quad([x1, 0, z1], [x1, 0, z0], [x1, h, z0], [x1, h, z1], [1, 0, 0], 5, U4); quad([x0, 0, z0], [x0, 0, z1], [x0, h, z1], [x0, h, z0], [-1, 0, 0], 5, U4); };
  // strip of waterfront between the last road (x = xi) and the shore line f(z); s = +1 when the water is to the east
  const strip = (s, xi, f, z0, z1) => { const n = Math.max(1, Math.round((z1 - z0) / 25)), y = CURB, lo = WATER_Y - 2; for (let k = 0; k < n; k++) { const a = z0 + (z1 - z0) * k / n, b = z0 + (z1 - z0) * (k + 1) / n, sa = f(a), sb = f(b), wa = Math.abs(sa - xi), wb = Math.abs(sb - xi); at(xi, a);
    if (s > 0) { quad([xi, y, b], [sb, y, b], [sa, y, a], [xi, y, a], [0, 1, 0], 4, [wb, b, 0, b, 0, a, wa, a]); quad([sb, lo, b], [sa, lo, a], [sa, y, a], [sb, y, b], [1, 0, 0], 5, U4); quad([xi, 0, a], [xi, 0, b], [xi, y, b], [xi, y, a], [-1, 0, 0], 5, U4); }
    else { quad([sb, y, b], [xi, y, b], [xi, y, a], [sa, y, a], [0, 1, 0], 4, [0, b, wb, b, wa, a, 0, a]); quad([sa, lo, a], [sb, lo, b], [sb, y, b], [sa, y, a], [-1, 0, 0], 5, U4); quad([xi, 0, b], [xi, 0, a], [xi, y, a], [xi, y, b], [1, 0, 0], 5, U4); } } };
  const J0 = GRID.j0 + 1, J1 = GRID.j1 - 1; // first/last node of each region on a street
  const span = (r, j) => { let lo = 99, hi = -99; for (let i = GRID.i0; i <= GRID.i1; i++) if (nodeAt(i, j) === r) { lo = Math.min(lo, i); hi = Math.max(hi, i); } return hi < lo ? null : [lo, hi]; }, SP = [1, 2, 3].map(r => { const o = {}; for (let j = J0; j <= J1; j++) o[j] = span(r, j); return o; });
  const sides = (r, lo, hi, a, b) => { const L = lo * AV - AVH, H = hi * AV + AVH; if (r === 1) { strip(1, H, shore, a, b); strip(-1, L, z => -shore(z), a, b); } else if (r === 2) { strip(-1, L, shoreE, a, b); flat(H, a, FARX, b, CURB, 6); } else { strip(1, H, shoreW, a, b); flat(-FARX, a, L, b, CURB, 6); } };
  for (let r = 1; r <= 3; r++) for (let j = J0; j <= J1; j++) { const s = SP[r - 1][j], t = SP[r - 1][j + 1], z = j * ST; if (!s) continue; sides(r, s[0], s[1], z - STH, z + STH); if (t) sides(r, Math.max(s[0], t[0]), Math.min(s[1], t[1]), z + STH, z + ST - STH); }
  for (let j = GRID.j0; j <= GRID.j1; j++) for (let i = GRID.i0; i <= GRID.i1; i++) { const x = i * AV, z = j * ST; if (nodeAt(i, j)) flat(x - AVH, z - STH, x + AVH, z + STH, 0, 2); if (stSeg(i, j)) flat(x + AVH, z - STH, x + AV - AVH, z + STH, 0, 1); if (avSeg(i, j)) flat(x - AVH, z + STH, x + AVH, z + ST - STH, 0, 0); if (cellAt(i, j) === 1) { flat(x + AVH, z + STH, x + AV - AVH, z + ST - STH, CURB, 3); curbs(x + AVH, z + STH, x + AV - AVH, z + ST - STH); } }
  for (const p of PARKS) { const a = p.i0 * AV + AVH, b = p.j0 * ST + STH, c = p.i1 * AV - AVH, d = p.j1 * ST - STH; for (let i = p.i0; i < p.i1; i++) for (let j = p.j0; j < p.j1; j++) flat(Math.max(a, i * AV), Math.max(b, j * ST), Math.min(c, (i + 1) * AV), Math.min(d, (j + 1) * ST), CURB, 7); curbs(a, b, c, d); }
  // rounded ends of Manhattan
  const capz = (z0, z1) => { const n = 14; for (let k = 0; k < n; k++) { const a = z0 + (z1 - z0) * k / n, b = z0 + (z1 - z0) * (k + 1) / n, sa = shore(a), sb = shore(b); at(0, a); quad([-sb, CURB, b], [sb, CURB, b], [sa, CURB, a], [-sa, CURB, a], [0, 1, 0], 4, [0, b, 0, b, 0, a, 0, a]); for (const s of [1, -1]) { const A = [s * sa, 0, a], B = [s * sb, 0, b], lo = WATER_Y - 2, v = [[B[0], lo, b], [A[0], lo, a], [A[0], CURB, a], [B[0], CURB, b]]; quad(...(s > 0 ? v : [v[1], v[0], v[3], v[2]]), [s, 0, 0], 5, U4); } } };
  capz(Z_NORTH + 2, JN * ST - STH); capz(JS * ST + STH, Z_SOUTH);
  // everything past the edge of the map: the mainland north of the Harlem River, Long Island, New Jersey, Staten Island
  flat(shoreE(J0 * ST), -FARX, FARX, J0 * ST - STH, CURB, 6); flat(-FARX, -FARX, shoreW(J0 * ST), J0 * ST - STH, CURB, 6); flat(-FARX, -FARX, FARX, -6330, CURB - .02, 6); { at(0, -6330); quad([-2300, WATER_Y - 2, -6330], [2300, WATER_Y - 2, -6330], [2300, CURB, -6330], [-2300, CURB, -6330], [0, 0, 1], 5, U4); } flat(shoreE(J1 * ST), J1 * ST + STH, FARX, 15000, CURB, 6); flat(-FARX, J1 * ST + STH, shoreW(J1 * ST), FARX, CURB, 6);
  const shared = /* glsl */`
    float gR;vec3 gE;float pud;vec3 gN;
    float ln(float x,float c,float w,float f){return smoothstep(w+f,w-f*.2,abs(x-c));}
    vec3 asphalt(vec2 p,float d){float n=fbm(p*.35),m=vn(p*9.)*.5+vn(p*23.)*.5;float near=smoothstep(60.,8.,d);vec3 c=vec3(.125,.123,.12)*(.72+.6*n)*(1.+(m-.5)*.6*near);c*=1.+(vn(p*62.)*.6+vn(p*140.)*.4-.5)*.8*smoothstep(16.,2.,d);
      vec2 cw_=p*.55+7.+.42*vec2(vn(p*2.7),vn(p*2.7+9.))+.10*vec2(vn(p*11.),vn(p*11.+5.));float cr=smoothstep(.011,.0,abs(vn(cw_)-.5))*near*step(.60,vn(p*.09))*.62;c*=1.-.45*cr;float pt=step(.86,h21(floor(p/vec2(5.,9.))));c*=1.-.28*pt;return c;}
    vec3 paving(vec2 p,float s,float d){vec2 q=p/s;vec2 f=fract(q);float w=fwidth(q.x)+fwidth(q.y);float e=min(min(f.x,1.-f.x),min(f.y,1.-f.y));float j=(1.-smoothstep(.003,.009+w*.8,e))*smoothstep(.5,.08,w);float r=h21(floor(q)),near=smoothstep(26.,5.,d);
      vec3 c=mix(vec3(.37,.36,.34),vec3(.33,.325,.32),h21(floor(q)+7.))*(.86+.2*r)*(.80+.36*fbm(p*.5));c*=1.-.20*smoothstep(.52,.80,fbm(p*1.15+4.));c*=1.+(vn(p*46.)*.5+vn(p*110.)*.5-.5)*.26*near;c*=1.-.16*smoothstep(.10,.0,e)*(1.-j);
      vec2 g=p*1.9,gi=floor(g);float gd=length(fract(g)-.5-(h22(gi)-.5)*.7);c*=1.-.34*smoothstep(.045,.028,gd)*step(.62,h21(gi+3.))*near;return c*(1.-.40*j);}
    vec3 grass(vec2 p){float n=fbm(p*.09),m=vn(p*3.)*.5+vn(p*11.)*.5;return mix(vec3(.045,.072,.022),vec3(.11,.118,.045),n)*(.65+.7*m);}
    vec3 leaves(vec2 p,float k){return mix(vec3(.040,.060,.020),vec3(.13,.075,.022),smoothstep(.55,.95,k)*.8)*(.5+.9*vn(p*1.3));}
    // tree crowns painted on the ground where the real ones are not loaded: x = coverage, y = tint
    vec2 crowns(vec2 p,float g,float den){vec2 c=floor(p/g),o=h22(c+3.);vec2 q=p-(c+.5+(o-.5)*.5)*g;float r=g*(.30+.2*o.x);return vec2(step(1.-den,h21(c+9.))*smoothstep(r,r*.72,length(q)+(vn(p*1.7)-.5)*1.3),h21(c+5.));}`;
  const mat = patch(new THREE.MeshStandardMaterial({ roughness: 1 }), {
    key: 'ground', uniforms: { uNearR: NEAR }, vPars: 'attribute vec3 aT;varying vec3 vT;', vBegin: 'vT=aT;',
    fPars: 'varying vec3 vT;uniform vec4 uNearR;' + shared,
    fColor: /* glsl */`
      vec2 p=vWP.xz;float k=floor(vT.z+.5),dist=length(vViewPosition);bool out_=p.x<uNearR.x||p.x>uNearR.z||p.y<uNearR.y||p.y>uNearR.w;float zone=gridAt(vec2(floor(p.x/200.),floor(p.y/100.))).a;gR=.92;gE=vec3(0);pud=0.;gN=vec3(0);vec3 c;
      float ax=p.x-floor(p.x/200.+.5)*200.,sz=p.y-floor(p.y/100.+.5)*100.;float fx=fwidth(p.x)+1e-3,fz=fwidth(p.y)+1e-3;
      if(k<2.5){
        c=asphalt(p,dist);float wear=.55+.45*vn(p*1.7);float paint=0.;vec3 pc=vec3(.72);
        if(k<.5){float aw=abs(ax);float dash=smoothstep(.0,.1,abs(fract(p.y/9.)-.5)-.17);
          paint=max(max(ln(aw,1.85,.07,fx),ln(aw,5.55,.07,fx))*dash,ln(aw,9.35,.07,fx));
          float e=43.5-abs(abs(sz)-50.);float ed=abs(sz)-6.5; // distance from intersection edge
          float zeb=step(1.2,ed)*step(ed,4.6)*smoothstep(-.08,.08,abs(fract(ax/1.3)-.5)-.24);zeb*=smoothstep(1.6,.3,fx);paint=mix(paint*step(6.8,ed),1.,zeb*step(1.2,ed)*step(ed,4.6));paint=max(paint,ln(ed,5.9,.22,fz));
          if(aw>9.35&&ed>7.){float bay=ln(fract(p.y/6.)*6.,3.,.05,fz);paint=max(paint,bay*.8);}
          c*=1.-.18*smoothstep(1.2,.2,abs(abs(mod(ax+1.85,3.7)-1.85)-.85))*(1.-paint);
        }else if(k<1.5){float ed=100.-abs(abs(ax)-0.)-100.+0.;ed=min(abs(ax),200.-abs(ax))-12.;float dash=smoothstep(.0,.1,abs(fract(p.x/9.)-.5)-.17);
          paint=max(ln(sz,0.,.06,fz)*dash,ln(abs(sz),4.1,.06,fz));float zeb=smoothstep(-.08,.08,abs(fract(sz/1.3)-.5)-.24)*smoothstep(1.6,.3,fz);
          paint=mix(paint*step(6.8,ed),zeb,step(1.2,ed)*step(ed,4.6));paint=max(paint,ln(ed,5.9,.22,fx));
        }
        vec2 mh=vec2(abs(ax)-3.7,mod(p.y,50.)-25.);if(k<.5){float md=length(mh);c=mix(c,vec3(.05)*(.6+.8*step(.5,fract(md*6.))),smoothstep(.48,.44,md));}
        c=mix(c,pc*wear,paint*(.55+.35*wear)*(1.-.35*uWet));if(out_&&k<1.5&&zone>.1&&zone<.8){vec2 e=k<.5?vec2(abs(ax)-12.8,0.):vec2(abs(sz)-7.4,0.);vec2 t=crowns(p,8.6,zone<.25?.55:.4);c=mix(c,leaves(p,t.y),t.x*smoothstep(4.4,2.6,abs(e.x)));}
        pud=smoothstep(.5,.72,fbm(p*.16+3.)+.18*smoothstep(8.,12.,abs(ax))*step(k,.5));
      }else if(k<3.5){
        c=paving(p,1.52,dist);vec2 lp=vec2(abs(ax)-12.,abs(sz)-6.5);float edge=min(lp.x,lp.y);c=mix(c,vec3(.42,.41,.39),smoothstep(.28,.2,edge));
        c*=mix(.62,1.,smoothstep(0.,2.4,abs(4.6-min(lp.x,lp.y))))*1.05; pud=smoothstep(.55,.75,fbm(p*.3))*.7;
        float yard=step(5.2,lp.x)*step(5.2,lp.y);float gy=zone>.1&&zone<.25?.85:zone>.4&&zone<.8?.55:.0;vec3 yc=mix(vec3(.15,.145,.135)*(.7+.6*fbm(p*.8)),grass(p),smoothstep(.62-gy*.5,.7-gy*.5,vn(p*.11+3.))*step(.01,gy));c=mix(c,yc,yard);
        if(out_&&gy>.0){vec2 t=crowns(p,7.6,.62*gy);c=mix(c,leaves(p,t.y),t.x*yard);}
      }else if(k<4.5){float d=vT.x;float path=smoothstep(12.5,12.,d)+smoothstep(1.6,1.4,abs(d-22.-3.*sin(p.y*.05)));path=max(path,step(vT.x,.001));path=clamp(path,0.,1.);
        c=mix(grass(p),paving(p,2.2,dist)*1.05,path);if(out_){vec2 t=crowns(p,10.,.5);c=mix(c,leaves(p,t.y),t.x*(1.-path));}if(d>3.4&&d<6.4&&vT.x>.001){c=vec3(.1,.13,.12)*(.8+.4*fbm(p));c=mix(c,vec3(.7),ln(d,4.9,.06,.02)*step(.4,fract(p.y*.2)));}pud=path*.5*smoothstep(.5,.7,fbm(p*.2));
      }else if(k<5.5){c=vec3(.33,.32,.3)*(.6+.6*fbm(p*.7+vWP.y));if(vWP.y<-.1)c*=mix(.35,1.,smoothstep(-2.6,-1.4,vWP.y));
      }else if(k<6.5){ // suburbs to the horizon: a street grid, roofs and trees
        vec2 g=p/vec2(200.,100.);vec2 f=abs(fract(g+.5)-.5)*vec2(200.,100.);float rd=1.-smoothstep(4.,6.+fx,min(f.x,f.y));vec2 b=floor(p/vec2(15.,24.));float rf=step(.42,h21(b))*step(8.,min(f.x,f.y));vec3 rc=mix(vec3(.10,.095,.09),vec3(.26,.24,.22),h21(b+4.));c=mix(grass(p),rc,rf*.8);vec2 t=crowns(p,10.,.7);c=mix(c,leaves(p,t.y),t.x*(1.-rf*.6));c=mix(c,vec3(.10),rd);
        gE+=vec3(1.,.66,.36)*uNight*.16*(rd*step(.7,h21(floor(p/25.)))+.25*step(.8,h21(b+2.)))*smoothstep(0.,1.,uLamp*2.);
      }else{ // neighbourhood greens
        float pa=abs(p.x-(sin(p.y*.011)*60.+floor(p.x/170.+.5)*170.)),pb=abs(p.y-(sin(p.x*.013)*46.+floor(p.y/230.+.5)*230.));float path=max(smoothstep(2.9,2.4,pa),smoothstep(2.6,2.1,pb));c=mix(grass(p),paving(p,1.9,dist)*vec3(1.05,1.,.92),path);if(out_){float cl=smoothstep(.42,.55,vn(p*.012+4.));vec2 t=crowns(p,9.,.35+.6*cl);c=mix(c,leaves(p,t.y),t.x*(1.-path));}}
      float wet=uWet;c*=1.-.5*wet*(.6+.4*pud);gR=mix(k<2.5?.88:.93,.32,wet*.85);float pw=pud*wet;gR=mix(gR,.035,smoothstep(.15,.6,pw));
      if(wet>.05){vec2 rp=p*2.2;vec2 ri=floor(rp);vec2 rf=fract(rp)-.5;vec2 ho=h22(ri+floor(uTime*1.6+h21(ri)*7.))-.5;float rt=fract(uTime*1.6+h21(ri)*7.);float rr=length(rf-ho*.5);float ring=sin((rr-rt*.45)*50.)*smoothstep(.08,.0,abs(rr-rt*.45))*(1.-rt)*uRain*smoothstep(40.,10.,dist);gN.xz+=(rf-ho*.5)*ring*pw*1.6;}
      diffuseColor.rgb=c;`,
    fRough: 'roughnessFactor=gR;', fNormal: `{vec3 wn=inverseTransformDirection(normal,viewMatrix);if(wn.y>.5){float bs=smoothstep(35.,5.,dist)*(1.-.9*smoothstep(.2,.6,pud*uWet));vec2 e=vec2(.04,0.);float b0=vn(p*14.);wn.xz-=vec2(vn((p+e.xy)*14.)-b0,vn((p+e.yx)*14.)-b0)*bs*.5;wn+=gN;normal=normalize((viewMatrix*vec4(normalize(wn),0.)).xyz);}}`,
    fEmis: `totalEmissiveRadiance+=gE;if(uWet>.02&&vWP.y<1.){ // long wet streaks under the street lamps and shop windows
        vec3 V=normalize(vWP-cameraPosition);vec3 R=reflect(V,vec3(0,1,0));float amt=uWet*mix(.25,1.,pud);
        float t=7.2/max(R.y,.03);vec2 q=vWP.xz+R.xz*t;float qx=abs(q.x-floor(q.x/200.+.5)*200.)-13.2,qz=q.y-floor(q.y/25.+.5)*25.;vec2 along=normalize(R.xz+1e-4);vec2 o=vec2(qx*sign(q.x-floor(q.x/200.+.5)*200.),qz);float la=dot(o,along),lc=dot(o,vec2(-along.y,along.x));
        float s=exp(-lc*lc*.9)*exp(-la*la*.0025*max(R.y*8.,.3));s*=max(0.,1.-qz*qz/156.);s*=max(0.,1.-qx*qx/90.);totalEmissiveRadiance+=vec3(1.,.7,.4)*s*uLamp*amt*1.5*gridAt(vec2(floor(q.x/200.+.5),floor(q.y/100.))).g;
        if(uRef>1.5){vec3 ro=vWP;float tt=1.;for(int i=0;i<14;i++){vec3 h=ro+R*tt;float H=lmAt(h.xz).b;if(h.y<H){float w=step(.62,h21(floor(vec2(h.x+h.z,h.y)*vec2(.5,.26))));totalEmissiveRadiance+=vec3(1.,.7,.42)*w*uNight*.35*amt*pud;break;}tt+=2.+tt*.22;}}
      }`,
  });
  const meshes = []; for (const { P, N, T, I } of chunks.values()) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(N), 4, true)); g.setAttribute('aT', new THREE.Float32BufferAttribute(T, 3)); g.setIndex(I); const m = new THREE.Mesh(g, mat); m.receiveShadow = true; m.matrixAutoUpdate = false; meshes.push(m); } chunks.clear();
  // ── Park terrain
  const x0 = PARK.x0 + AVH, x1 = PARK.x1 - AVH, z0 = PARK.z0 + STH, z1 = PARK.z1 - STH, nx = 72, nz = 220;
  const pg = new THREE.PlaneGeometry(x1 - x0, z1 - z0, nx, nz); pg.rotateX(-Math.PI / 2); pg.translate((x0 + x1) / 2, 0, (z0 + z1) / 2); const pp = pg.attributes.position; for (let k = 0; k < pp.count; k++) pp.setY(k, CURB + parkHeight(pp.getX(k), pp.getZ(k))); pg.computeVertexNormals();
  const pmat = patch(new THREE.MeshStandardMaterial({ roughness: .95 }), {
    key: 'park', fPars: shared,
    fColor: `vec2 p=vWP.xz;float dist=length(vViewPosition);gR=.95;vec3 c=grass(p);
      float a=abs(p.x-(38.*sin(p.y*.008)+60.*sin(p.y*.0031+1.)));float b=abs(p.y+1300.-(60.*sin(p.x*.013)+(floor((p.y+1300.)/210.+.5))*210.));float path=max(smoothstep(3.2,2.7,a),smoothstep(2.6,2.1,b));
      float ed=min(min(p.x+188.,188.-p.x),min(p.y+1893.5,-706.5-p.y));path=max(path,smoothstep(6.,5.4,ed));c=mix(c,paving(p,1.9,dist)*vec3(1.05,1.,.92),path);
      vec2 bf=(p-vec2(110.,-1620.))/vec2(1.,1.);float bd=length(bf);c=mix(c,vec3(.34,.24,.15)*(.8+.3*vn(p*4.)),smoothstep(34.,32.,bd)*step(bf.x+bf.y,18.)*step(18.,length(bf-vec2(-4.,-4.))));
      vec2 lk=(p-vec2(-20.,-1250.))/vec2(95.,150.);c=mix(c,vec3(.12,.1,.07),smoothstep(1.12,.98,dot(lk,lk)));c*=1.-.35*uWet;pud=0.;diffuseColor.rgb=c;`, fRough: 'roughnessFactor=mix(gR,.6,uWet);',
  });
  const park = new THREE.Mesh(pg, pmat); park.receiveShadow = true;
  meshes.push(park); return { meshes, park };
}

// Rivers and harbour: filtered wind waves, sky and skyline mirrored by marching the city height field, a proper
// sun glitter path, and at night the lights of the shore and the lit bridges drawn out into streaks.
// how tall the city stands around each spot, blurred: what still water keeps of a far shore after dark
const SK = 320;
function skylineMap(box, n) {
  const W = new Float32Array(SK * SK), H = new Float32Array(SK * SK), cw = (WORLD.x1 - WORLD.x0) / SK, cd = (WORLD.z1 - WORLD.z0) / SK; for (let k = 0; k < n; k++) { const o = k * 6, h = box[o + 4], x = (box[o] + box[o + 3]) / 2, z = (box[o + 2] + box[o + 5]) / 2, a = (box[o + 3] - box[o]) * (box[o + 5] - box[o + 2]) / (cw * cd), i = Math.floor((x - WORLD.x0) / cw), j = Math.floor((z - WORLD.z0) / cd); if (i < 0 || j < 0 || i >= SK || j >= SK || h < 4) continue; W[j * SK + i] += a * h; H[j * SK + i] += a * h * h; }
  let E = new Float32Array(SK * SK); for (let k = 0; k < E.length; k++) E[k] = W[k] > 0 ? H[k] / W[k] : 0; const blur = (S, dx) => { const O = new Float32Array(S.length); for (let j = 0; j < SK; j++) for (let i = 0; i < SK; i++) { let v = 0; for (let k = -2; k <= 2; k++) { const a = dx ? Math.min(SK - 1, Math.max(0, i + k)) : i, b = dx ? j : Math.min(SK - 1, Math.max(0, j + k)); v += S[b * SK + a] * [1, 4, 6, 4, 1][k + 2]; } O[j * SK + i] = v / 16; } return O; }; E = blur(blur(blur(blur(E, 1), 0), 1), 0);
  const d = new Uint8Array(SK * SK * 4); for (let k = 0; k < E.length; k++) d[k * 4] = Math.min(255, E[k] / 320 * 255); const t = new THREE.DataTexture(d, SK, SK); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t; }
export function buildWater(q, box, n) {
  const mat = rawMat({ uniforms: { uSkyl: { value: skylineMap(box, n) }, uSkR: { value: new THREE.Vector4(WORLD.x0, WORLD.z0, 1 / (WORLD.x1 - WORLD.x0), 1 / (WORLD.z1 - WORLD.z0)) } },
    vert: 'varying vec3 vWP;void main(){vec4 p=modelMatrix*vec4(position,1.);vWP=p.xyz;gl_Position=projectionMatrix*viewMatrix*p;}',
    frag: /* glsl */`varying vec3 vWP;uniform sampler2D uSkyl;uniform vec4 uSkR;
      vec2 wv(vec2 p,float t){vec2 g=vec2(0);float a=1.;vec2 d=vec2(.8,.6);for(int i=0;i<4;i++){float ph=dot(p,d)+t+vn(p*.6)*2.;g+=d*cos(ph)*a;d=mat2(.36,.93,-.93,.36)*d;p*=1.83;t*=1.35;a*=.62;}return g;}
      // a cable-stayed row of bulbs seen in the mirror: bridge along x at z=bz between x0..x1, towers at ta,tb
      vec3 bridge(vec3 p,vec3 R,float bz,float x0,float x1,float ta,float tb,float top,float deck,vec3 col){float t=(bz-p.z)/R.z;if(t<0.||t>1900.)return vec3(0);float x=p.x+R.x*t,y=p.y+R.y*t;if(x<x0||x>x1||y<0.||y>top+30.)return vec3(0);
        float m=.5*(ta+tb),h=.5*(tb-ta);float u=clamp(abs(x-m)/h,0.,2.);float cy=u<1.?mix(deck+6.,top,u*u):mix(top,deck,clamp((abs(x-m)-h)/max(ta-x0,1.),0.,1.));float w=3.+t*.012;
        float c=exp(-pow((y-cy)/w,2.))*(.6+.4*sin(x*.9))*.55*.8+exp(-pow((y-deck-4.)/(w*.55),2.))*.30*pow(.5+.5*sin(x*.31),4.);float tw=(exp(-pow((x-ta)/(8.+t*.01),2.))+exp(-pow((x-tb)/(8.+t*.01),2.)))*step(y,top+4.);return (c*vec3(1.5,1.2,.95)*.42*(.35+1.3*vn(vec2(x*.16,p.z*.05)))+tw*col*.36)*exp(-t*.0012);}
      // light of a whole shore, blurred up and down by the waves: only the sideways position keeps its detail
      vec3 streak(vec2 q){float a=(q.x+q.y)*.066,k=vn(vec2(a,3.7)),k2=vn(vec2(a*.43,9.1)),k3=vn(vec2(a*.19+40.,1.3)),k4=vn(vec2(a*2.3,21.));float b=pow(k,2.6)*2.1+.08+pow(k2,3.)*.8+pow(k4,6.)*2.4;vec3 c=mix(vec3(1.,.60,.30),vec3(.80,.85,1.),smoothstep(.52,.72,k2));c=mix(c,vec3(1.,.24,.38),smoothstep(.60,.84,k3)*.55);c=mix(c,vec3(.40,.88,.88),smoothstep(.36,.22,k3)*.30);return c*b;}
      void main(){vec3 V=vWP-cameraPosition;float dist=length(V);V/=dist;vec2 p=vWP.xz;float ft=length(fwidth(p));float f0=1./(1.+ft*ft*.16),f1=1./(1.+ft*ft*4.),f2=1./(1.+ft*ft*40.);
        vec2 g=wv(p*.23,uTime*1.0)*.017*f0+wv(p*.95+9.,uTime*1.8)*.030*f1+wv(p.yx*2.7+3.,uTime*2.9)*.030*f2*(1.+uRain);g*=.55+.9*vn(p*.011+uTime*.03);
        float un=1.-f1;vec3 n=normalize(vec3(-g.x,1.,-g.y));float cv=max(dot(-V,n),.001);float fr=.02+.98*pow(1.-cv,5.);fr=min(fr,mix(.92,.72,un));
        vec3 R=reflect(V,n);R.y=abs(R.y)+un*.055;R=normalize(R);vec3 sky=uRef>.5?skyAll(R):skyClear(R);vec2 cs=cityShade(vWP,vec3(0,1,0));
        if(uRef>.5&&uNight<.97){float t=8.;vec3 hit=vec3(0);float hA=0.;for(int i=0;i<26;i++){vec3 h=vWP+R*t;float H=lmAt(h.xz).b;if(h.y<H&&H>2.){float fa=.35+.65*smoothstep(-.3,.6,dot(normalize(vec3(-R.x,0.,-R.z)),uSunDir));
            hit=hazeCol(vec3(R.x,0.,R.z))*.30+uSunCol*.05*fa;float a=1.-exp(-t*uFogP.x*1.1);hit=mix(hit,hazeCol(vec3(R.x,.01,R.z)),a);hA=1.;break;}t+=7.+t*.17;}sky=mix(sky,hit,hA*.95*(1.-uNight));}
        if(uNight>.03){vec2 d=normalize(V.xz),sd=vec2(-d.y,d.x);float up=(abs(V.y)/length(V.xz)+.004)*.40,ac=0.,far=0.,t=50.;for(int i=0;i<11;i++){vec2 q=p+d*t;vec2 sq=(q-uSkR.xy)*uSkR.zw;float Hb=textureLod(uSkyl,sq,0.).r*320.;float o=smoothstep(-.1,.95,(Hb*1.25-up*t)/max(Hb,14.))*smoothstep(5.,42.,Hb)*exp(-t*.0003);if(o>ac){ac=o;far=t;}t*=1.45;}
          float sw=dot(vec2(g.x,g.y),sd)*mix(150.,900.,smoothstep(100.,1400.,dist))*f0;vec2 q=cameraPosition.xz+d*950.+sd*sw;float rip=mix(1.,.22+1.55*vn(vec2(dot(p,sd)*.10,dot(p,d)*.30+uTime*.6)),f0);
          sky=mix(sky,hazeCol(vec3(d.x,.01,d.y))*.12,ac*.7*uNight);sky+=streak(q)*ac*ac*rip*uNight*.42*exp(-far*uFogP.x*.8);}
        if(uNight>.05&&p.x>300.&&abs(p.y-600.)<1700.){vec3 b=bridge(vWP,R,1500.,620.,1580.,860.,1300.,84.,42.,vec3(1.,.78,.5))+bridge(vWP,R,-300.,860.,1600.,1010.,1440.,96.,48.,vec3(.7,.85,1.));sky+=b*uNight*1.5;}
        vec3 deep=mix(vec3(.010,.026,.032),vec3(.022,.052,.054),max(uSunDir.y,0.))*(uSunCol*.2*cs.x+hazeCol(vec3(V.x,.2,V.z))*.9+.01);vec3 c=mix(deep,sky,fr);
        // glitter: Gaussian slope statistics for the waves too small to see
        vec3 H=normalize(uSunDir-V);vec2 sl=H.xz/max(H.y,.05)+vec2(g.x,g.y);float s2=mix(.0022,.016,un)+.004;float gl=exp(-dot(sl,sl)/(2.*s2))/(6.283*s2);float fh=.02+.98*pow(1.-max(dot(uSunDir,H),0.),5.);c+=uSunCol*vec3(1.,.95,.85)*min(gl*fh*.16/max(cv,.08),9.)*cs.x*mix(1.,.45+1.1*vn(p*.9+uTime*.7),f1);
        float foam=smoothstep(.80,.92,vn(p*.045+uTime*.01)*.6+vn(p*.31-uTime*.05)*.45)*f1*.05;c+=foam*(uSunCol*.2*cs.x+hazeCol(vec3(0.,.1,1.)));c+=dynLights(vWP,n)*.12;gl_FragColor=vec4(applyFog(c,vWP),1.);}`,
  });
  const g = new THREE.PlaneGeometry(60000, 60000, 1, 1); g.rotateX(-Math.PI / 2); const m = new THREE.Mesh(g, mat); m.position.y = WATER_Y; m.renderOrder = 5; mat.polygonOffset = true; mat.polygonOffsetFactor = 1; mat.polygonOffsetUnits = 6; m.onBeforeRender = (r, sc, cam) => { m.position.y = WATER_Y - Math.max(0, cam.position.y - 260) * .016; m.updateMatrixWorld(); m.modelViewMatrix.multiplyMatrices(cam.matrixWorldInverse, m.matrixWorld); };
  const lg = new THREE.CircleGeometry(1, 48); lg.rotateX(-Math.PI / 2); const lake = new THREE.Mesh(lg, mat); lake.scale.set(LAKE.rx * 1.06, 1, LAKE.rz * 1.06); lake.position.set(LAKE.x, LAKE.y, LAKE.z); void q;
  return { river: m, lake };
}
