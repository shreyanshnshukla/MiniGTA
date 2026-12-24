// Thruster exhaust: camera-facing jets with a white-hot core, standing shock diamonds and a ragged tail, plus nozzle glare.
import * as THREE from 'three';
import { rawMat } from '../render/atmos.js';
const N = 8, up = new THREE.Vector3();
export class Plume {
  // noz: [bone, [x,y,z], [dx,dy,dz], radius] in the bone's own space
  constructor(noz) {
    this.noz = noz.slice(0, N).map(([b, p, d, r]) => ({ b, p: new THREE.Vector3(...p), d: new THREE.Vector3(...d).normalize(), r })); const n = this.noz.length, P = new Float32Array(n * 12 * 3), I = []; for (let i = 0; i < n; i++) for (let k = 0; k < 2; k++) { const o = (i * 2 + k) * 4; for (let c = 0; c < 4; c++) P.set([c === 1 || c === 2 ? 1 : -1, c > 1 ? 1 : 0, i + (k ? 100 : 0)], (o + c) * 3); I.push(o, o + 1, o + 2, o, o + 2, o + 3); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setIndex(I);
    this.u = { uP: { value: Array.from({ length: N }, () => new THREE.Vector4()) }, uD: { value: Array.from({ length: N }, () => new THREE.Vector4()) }, uC: { value: new THREE.Color(1, .7, .4) }, uT: { value: 0 } };
    this.mesh = new THREE.Mesh(g, rawMat({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: this.u, side: THREE.DoubleSide,
      vert: `uniform vec4 uP[${N}],uD[${N}];uniform float uT;varying vec2 vU;varying float vK,vI,vL;void main(){float id=position.z;vK=step(50.,id);int i=int(mod(id,100.)+.5);vI=float(i);vec3 c=uP[i].xyz,d=uD[i].xyz;float r=uP[i].w,L=uD[i].w;vL=L/r;vec3 e=normalize(cameraPosition-c);vec3 w;
        if(vK<.5){vec3 s=normalize(cross(d,e)+vec3(1e-4));vU=vec2(position.x,position.y);w=c+d*(position.y*L-r*.5)+s*position.x*r*(2.1+1.2*position.y);}
        else{vec3 s=normalize(cross(vec3(0.,1.,0.),e)+vec3(1e-4)),q=cross(e,s);vU=vec2(position.x,position.y*2.-1.);w=c+(s*position.x+q*(position.y*2.-1.))*r*(3.2+3.*uT)+e*r*.8;}
        gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);}`,
      frag: `varying vec2 vU;varying float vK,vI,vL;uniform vec3 uC;uniform float uT;void main(){vec3 c;
        if(vK<.5){float y=vU.y,x=abs(vU.x)*(2.1+1.2*y);float n=vn(vec2(vU.x*3.+vI*7.,y*vL*.55-uTime*34.)),n2=vn(vec2(vU.x*7.-vI*3.,y*vL*1.4-uTime*52.));float wob=x+(n-.5)*(.25+1.1*y)+(n2-.5)*.35*y;
          float w=mix(1.02,.42,smoothstep(0.,1.,y));float body=exp(-pow(max(wob,0.)/w,2.)*2.2);float core=exp(-pow(max(wob,0.)/(w*.42),2.)*2.);float cell=y*vL*.62;float dm=pow(.5+.5*cos(cell*6.2832-uTime*3.),6.)*exp(-y*4.2)*core;float fall=pow(1.-y,1.7)*smoothstep(0.,.03,y);
          c=(uC*body*1.5+mix(uC,vec3(1.),.72)*core*3.4*(1.-y*.6)+vec3(1.)*dm*4.)*fall*(.7+.5*n)*uT;c=mix(c,c*vec3(1.25,.62,.34),smoothstep(.25,.95,y));}
        else{float d=length(vU);float g=pow(max(0.,1.-d),2.6);c=mix(uC,vec3(1.),.35)*g*uT*(.55+.12*sin(uTime*61.+vI*2.));}
        gl_FragColor=vec4(c*1.9,1.);}` })); this.mesh.frustumCulled = false; this.mesh.renderOrder = 960; this.mesh.visible = false; }
  set(t, color) { this.t = t; this.mesh.visible = t > .02; this.u.uT.value = Math.min(1.25, t * 1.15); if (color) this.u.uC.value.copy(color); if (!this.mesh.visible) return; this.noz.forEach((n, i) => { const m = n.b.matrixWorld, P = this.u.uP.value[i], D = this.u.uD.value[i]; up.copy(n.p).applyMatrix4(m); P.set(up.x, up.y, up.z, n.r); up.copy(n.d).transformDirection(m); D.set(up.x, up.y, up.z, n.r * (5 + t * 17) * (.86 + Math.random() * .28)); }); }
}
