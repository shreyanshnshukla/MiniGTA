// City light map, drawn on the GPU: every building footprint is stamped as an instanced quad into a height field seen
// from above, then blurred (sky visibility) and marched towards the sun (long moving shadows). Two scales: a sharp
// window that follows the player and one coarse map of the whole region.
import * as THREE from 'three';
import { WORLD } from '../core/config.js';
import { U } from './atmos.js';
const VS = 'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}';
export class CityLight {
  constructor(renderer, size) {
    this.r = renderer; this.N = size; this.span = size >= 1024 ? 2816 : 2304; this.n = 0; this.A = new Float32Array(5 * 40000); this.center = new THREE.Vector2(1e9, 0);
    const T = (w, h) => new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    this.w = WORLD.x1 - WORLD.x0; this.h = WORLD.z1 - WORLD.z0; const F = size >= 768 ? 1024 : 768; this.FH = Math.round(F * this.h / this.w); this.FW = F;
    this.near = [0, 1].map(() => ({ raw: T(size, size), blur: T(size >> 2, size >> 2), out: T(size, size), rect: new THREE.Vector4() })); this.tmp = T(size >> 2, size >> 2); this.cur = 0;
    this.far = { raw: T(F, this.FH), blur: T(F >> 1, this.FH >> 1), out: T(F, this.FH), rect: new THREE.Vector4(WORLD.x0, WORLD.z0, 1 / this.w, 1 / this.h) }; this.ftmp = T(F >> 1, this.FH >> 1);
    this.dir = new THREE.Vector3(0, 1, 0); this.row = 0; this.frow = 0; this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); this.scene = new THREE.Scene(); this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.quad.frustumCulled = false; this.scene.add(this.quad);
    const M = (f, u) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: 'varying vec2 u;\n' + f, uniforms: u, depthTest: false, depthWrite: false });
    this.mBlur = M('uniform sampler2D t;uniform vec2 d;void main(){float s=0.,w=0.;for(int i=-4;i<=4;i++){float k=5.-abs(float(i));s+=texture2D(t,u+d*float(i)).r*k;w+=k;}gl_FragColor=vec4(s/w,0.,0.,1.);}', { t: { value: null }, d: { value: new THREE.Vector2() } });
    // march: S = the height the shadow edge has fallen to when it reaches this point
    this.mSh = M(`uniform sampler2D h,b,f;uniform vec3 d;uniform vec4 R,FR;uniform float st,near;void main(){float raw=texture2D(h,u).r,bl=texture2D(b,u).r;vec2 p=u/R.zw+R.xy;vec2 dir=normalize(d.xz+1e-5);float tn=max(d.y,.02)/max(length(d.xz),1e-3);float S=-40.,t=st;
      for(int i=0;i<56;i++){vec2 q=(p+dir*t-R.xy)*R.zw;if(q.x<0.||q.y<0.||q.x>1.||q.y>1.||t*tn>520.)break;S=max(S,texture2D(h,q).r-t*tn);t+=st*.8+t*.05;}
      if(near>.5)for(int i=0;i<22;i++){if(t*tn>520.)break;S=max(S,texture2D(f,(p+dir*t-FR.xy)*FR.zw).r-t*tn);t+=20.+t*.09;}
      gl_FragColor=vec4(S,bl,raw,1.);}`, { h: { value: null }, b: { value: null }, f: { value: null }, d: { value: this.dir }, R: { value: new THREE.Vector4() }, FR: { value: this.far.rect }, st: { value: 4 }, near: { value: 1 } });
  }
  stamp(x0, z0, x1, z1, y) { if (this.n * 5 + 5 > this.A.length) { const B = new Float32Array(this.A.length * 2); B.set(this.A); this.A = B; } const a = this.A, k = this.n++ * 5; a[k] = x0; a[k + 1] = z0; a[k + 2] = x1; a[k + 3] = z1; a[k + 4] = y; }
  build() {
    const g = new THREE.InstancedBufferGeometry(), ib = new THREE.InstancedInterleavedBuffer(this.A.slice(0, this.n * 5), 5); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('iR', new THREE.InterleavedBufferAttribute(ib, 4, 0)); g.setAttribute('iY', new THREE.InterleavedBufferAttribute(ib, 1, 4)); g.instanceCount = this.n; this.A = null;
    this.stampM = new THREE.ShaderMaterial({ uniforms: { R: { value: new THREE.Vector4() } }, vertexShader: 'attribute vec4 iR;attribute float iY;uniform vec4 R;varying float y;void main(){y=iY;vec2 p=mix(iR.xy,iR.zw,position.xy);gl_Position=vec4((p-R.xy)*R.zw*2.-1.,0.,1.);}', fragmentShader: 'varying float y;void main(){gl_FragColor=vec4(y,0.,0.,1.);}', depthTest: false, depthWrite: false, side: THREE.DoubleSide, transparent: true, blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor });
    this.sScene = new THREE.Scene(); const m = new THREE.Mesh(g, this.stampM); m.frustumCulled = false; this.sScene.add(m);
    this.guard(() => { this._height(this.far, this.ftmp, 1.2); }); U.uLMF.value = this.far.out.texture; U.uLFR.value.copy(this.far.rect); U.uLMOn.value = 1; this.full(this.dir);
  }
  guard(f) { const r = this.r, old = r.getRenderTarget(), ac = r.autoClear; r.autoClear = false; f(); r.setRenderTarget(old); r.autoClear = ac; }
  pass(m, rt) { this.quad.material = m; this.r.setRenderTarget(rt); this.r.render(this.scene, this.cam); }
  _height(L, tmp, k) { const r = this.r; this.stampM.uniforms.R.value.copy(L.rect); r.setRenderTarget(L.raw); const c = r.getClearColor(this._cc || (this._cc = new THREE.Color())).clone(), al = r.getClearAlpha(); r.setClearColor(0, 1); r.clear(); r.setClearColor(c, al); r.render(this.sScene, this.cam); const b = this.mBlur.uniforms; b.t.value = L.raw.texture; b.d.value.set(k / tmp.width, 0); this.pass(this.mBlur, tmp); b.t.value = tmp.texture; b.d.value.set(0, k / tmp.height); this.pass(this.mBlur, L.blur); }
  _shadow(L, near, y, n) { const s = this.mSh.uniforms; s.h.value = L.raw.texture; s.b.value = L.blur.texture; s.f.value = near ? this.far.raw.texture : null; s.R.value.copy(L.rect); s.near.value = near ? 1 : 0; s.st.value = near ? 1.6 * this.span / this.N : 1.4 * this.w / this.FW; L.out.scissorTest = true; L.out.scissor.set(0, y, L.out.width, n); this.pass(this.mSh, L.out); }
  // Re-centre the sharp window when the player has moved far enough
  follow(p, force) {
    if (!force && Math.max(Math.abs(p.x - this.center.x), Math.abs(p.z - this.center.y)) < this.span * .14) return; const G = 64; this.center.set(Math.round(p.x / G) * G, Math.round(p.z / G) * G); this.cur = 1 - this.cur; const L = this.near[this.cur], s = this.span; L.rect.set(this.center.x - s / 2, this.center.y - s / 2, 1 / s, 1 / s);
    this.guard(() => { this._height(L, this.tmp, 1.5); this._shadow(L, true, 0, this.N); }); this.row = 0; U.uLM.value = L.out.texture; U.uLMR.value.copy(L.rect);
  }
  full(dir) { this.dir.copy(dir); this.guard(() => { this._shadow(this.far, false, 0, this.FH); }); if (this.center.x < 1e8) this.guard(() => this._shadow(this.near[this.cur], true, 0, this.N)); this.row = this.frow = 0; }
  step(dir, rows = 40) { if (!this.row && !this.frow) this.dir.copy(dir); this.guard(() => { if (this.center.x < 1e8) this._shadow(this.near[this.cur], true, this.row, rows); this._shadow(this.far, false, this.frow, 24); }); this.row += rows; if (this.row >= this.N) this.row = 0; this.frow += 24; if (this.frow >= this.FH) this.frow = 0; }
}
