// Planar reflection for the hangar floor: the room and everyone in it drawn once more, upside down, into a small HDR target.
import * as THREE from 'three';
const LAYER = 1, S = new THREE.Vector4(), P = new THREE.Plane(), Q4 = new THREE.Vector4();
export class Mirror {
  constructor(renderer, y) { this.r = renderer; this.y = y; this.cam = new THREE.PerspectiveCamera(); this.cam.layers.set(LAYER); this.m = new THREE.Matrix4(); this.k = { value: 0 }; this.tex = { value: null }; this.mat = { value: this.m }; }
  mark(o) { o.traverse(c => c.layers.enable(LAYER)); }
  render(scene, camera, w, h) {
    const W = Math.max(8, w >> 1), H = Math.max(8, h >> 1); if (!this.rt || this.rt.width !== W || this.rt.height !== H) { this.rt?.dispose(); this.rt = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true }); this.tex.value = this.rt.texture; }
    const c = this.cam, y = this.y; c.matrixAutoUpdate = false; c.fov = camera.fov; c.aspect = camera.aspect; c.near = camera.near; c.far = 400; c.projectionMatrix.copy(camera.projectionMatrix); // reflect the camera about the floor
    c.matrixWorld.copy(camera.matrixWorld).premultiply(this.m.set(1, 0, 0, 0, 0, -1, 0, 2 * y, 0, 0, 1, 0, 0, 0, 0, 1)); c.matrixWorld.multiply(new THREE.Matrix4().makeScale(1, -1, 1)); c.matrixWorldInverse.copy(c.matrixWorld).invert(); c.position.setFromMatrixPosition(c.matrixWorld);
    this.m.set(.5, 0, 0, .5, 0, -.5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(camera.projectionMatrix).multiply(new THREE.Matrix4().copy(camera.matrixWorld).invert());
    // oblique near plane so nothing below the floor leaks in
    P.set(new THREE.Vector3(0, 1, 0), -y - .004).applyMatrix4(c.matrixWorldInverse); const M = c.projectionMatrix.elements; S.set(P.normal.x, P.normal.y, P.normal.z, P.constant); Q4.set((Math.sign(S.x) + M[8]) / M[0], (Math.sign(S.y) + M[9]) / M[5], -1, (1 + M[10]) / M[14]); S.multiplyScalar(2 / S.dot(Q4)); M[2] = S.x; M[6] = S.y; M[10] = S.z + 1; M[14] = S.w; c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
    const r = this.r, bg = scene.background, au = r.shadowMap.autoUpdate, cc = new THREE.Color(), ca = r.getClearAlpha(); r.getClearColor(cc); scene.background = null; r.shadowMap.autoUpdate = false; r.setRenderTarget(this.rt); r.setClearColor(0, 0); r.clear(); r.render(scene, c); r.setRenderTarget(null); r.setClearColor(cc, ca); r.shadowMap.autoUpdate = au; scene.background = bg; this.k.value = 1; }
}
