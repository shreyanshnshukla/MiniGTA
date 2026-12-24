// Shared atmosphere + lighting model injected into every world material.
//  - height fog with sun in-scatter
//  - city light map lookup (long building shadows + sky visibility, see lightmap.js)
//  - analytic street-lamp pools, four cheap dynamic lights (explosions, thrusters, hangar)
import * as THREE from 'three';
import { SKY_GLSL, SU } from './atmosphere.js';
import { GRID } from '../core/config.js';

export const U = {
  uTime: { value: 0 }, uNight: { value: 0 }, uWet: { value: 0 }, uRain: { value: 0 }, uLamp: { value: 0 },
  uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSunCol: { value: new THREE.Color(1, 1, 1) },
  uFogCol: { value: new THREE.Color(.5, .6, .7) }, uFogSun: { value: new THREE.Color(1, .8, .6) },
  uFogP: { value: new THREE.Vector4(.0001, .0016, 1, 0) }, uMist: { value: new THREE.Vector4(.00022, .022, 0, 0) },
  uZen: { value: new THREE.Color() }, uHor: { value: new THREE.Color() },
  uLM: { value: null }, uLMR: { value: new THREE.Vector4() }, uLMOn: { value: 0 }, uLMF: { value: null }, uLFR: { value: new THREE.Vector4() }, uGrid: { value: null }, uCloudP: { value: new THREE.Vector4(0, 0, 0, 0) },
  uDL: { value: Array.from({ length: 6 }, () => new THREE.Vector4(0, -1e4, 0, 1)) },      // xyz + radius
  uDLC: { value: Array.from({ length: 6 }, () => new THREE.Vector3()) },
  uKL: { value: Array.from({ length: 3 }, () => new THREE.Vector4(0, -1e4, 0, 1)) }, uKC: { value: Array.from({ length: 3 }, () => new THREE.Vector3()) }, uStudio: { value: 0 }, uSea: { value: 0 }, uSeaL: { value: new THREE.Vector3(1, 1, 1) }, uSpace: { value: 0 },      // film lights for close-ups: position + softness, colour
  uHero: { value: new THREE.Vector3() }, uWind: { value: new THREE.Vector2(1, .4) }, uLightning: { value: 0 }, uInt: { value: 0 }, uRef: { value: 0 },
  ...SU,
};

export const GLSL_COMMON = SKY_GLSL + `#define GRID_I ${-GRID.i0}\n#define GRID_J ${-GRID.j0}\n` + /* glsl */`
uniform float uTime,uNight,uWet,uRain,uLamp,uLMOn,uLightning,uInt,uRef; uniform vec3 uSunDir,uSunCol,uFogCol,uFogSun,uZen,uHor,uHero; uniform vec4 uFogP,uMist,uLMR; uniform vec2 uWind;
uniform sampler2D uLM,uLMF,uGrid,uWea; uniform vec4 uLFR,uCloudP; uniform vec4 uDL[6],uKL[3]; uniform vec3 uDLC[6],uKC[3]; uniform float uStudio,uSea,uSpace; uniform vec3 uSeaL;
float h11(float p){p=fract(p*.1031);p*=p+33.33;p*=p+p;return fract(p);}
float h21(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
vec2 h22(vec2 p){vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));q+=dot(q,q.yzx+33.33);return fract((q.xx+q.yz)*q.zy);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*vn(p);p=p*2.03+17.;a*=.5;}return s;}
float fogOD(float d,float y0,float y1,vec2 k){y0=max(y0,0.);y1=max(y1,0.);float dy=(y1-y0)*k.y,a=exp(-y0*k.y);return k.x*d*(abs(dy)>1e-3?(a-exp(-y1*k.y))/dy:a);}
// broad haze plus a thinner blanket of low mist; blue light is scattered out of the view first
// under the surface: red goes first, the light comes from above, and the sun throws a moving net on everything
vec3 seaCol(vec3 v){float dk=exp(-max(-3.-cameraPosition.y,0.)*.0135);vec3 c=mix(vec3(.006,.034,.052),vec3(.030,.155,.200),smoothstep(-.75,.95,v.y));vec3 s=normalize(vec3(uSunDir.x*.75,max(uSunDir.y,.15)*.75+.45,uSunDir.z*.75));c+=vec3(.10,.24,.22)*pow(max(dot(v,s),0.),6.)*.9;return c*uSeaL*dk;}
float caustic(vec3 p){vec2 q=(p.xz+uSunDir.xz/max(uSunDir.y,.3)*p.y)*.34;float t=uTime*.55,a=0.;for(int i=0;i<3;i++){vec2 g=q+vec2(cos(t+q.y*1.7+float(i)*2.1),sin(t*1.13+q.x*1.5+float(i)));a+=1.-abs(vn(g*1.35+float(i)*7.)*2.-1.);q=q*1.12+3.1;}a/=3.;return pow(a,6.)*3.6;}
vec3 seaFog(vec3 c,vec3 p){vec3 v=p-cameraPosition;float d=length(v);v/=max(d,1e-3);float dp=max(-3.-p.y,0.);c*=exp(-dp*vec3(.034,.010,.008));vec3 a=exp(-d*vec3(.040,.0150,.0132));return c*a+seaCol(v)*(1.-a);}
vec3 applyFog(vec3 c,vec3 p){
  if(uSea>.5)return seaFog(c,p);if(uSpace>.02)c=c;
  vec3 v=p-cameraPosition;float d=length(v);v/=max(d,1e-3);
  float f=fogOD(d,cameraPosition.y,p.y,uFogP.xy)+fogOD(d,cameraPosition.y,p.y,uMist.xy);vec3 a=exp(-f*vec3(.86,1.,1.2));
  return c*a+hazeCol(v)*(1.-a);}
// City light map: a sharp window around the player and a coarse map of everything (lightmap.js).
// r = height below which the sun is blocked, g = blurred roof height, b = roof height
vec4 lmAt(vec2 p){vec2 q=(p-uLMR.xy)*uLMR.zw,e=abs(q-.5);if(max(e.x,e.y)<.494)return vec4(textureLod(uLM,q,0.).rgb,1.);return vec4(textureLod(uLMF,(p-uLFR.xy)*uLFR.zw,0.).rgb,0.);}
float cityH(vec2 p){return lmAt(p).g;}
float cloudShade(vec3 p){if(uCloudP.w<.01)return 1.;vec2 q=p.xz*.001+uSunDir.xz/max(uSunDir.y,.14)*1.7+uCloudP.yz;float c=clamp((textureLod(uWea,q/34.,0.).r*.62+textureLod(uWea,(q.yx-vec2(uCloudP.z,uCloudP.y)*1.6)/113.+.31,0.).r*.42)-(.735-uCloudP.x*.62),0.,1.)*3.4;return 1.-uCloudP.w*smoothstep(.1,.95,c);}
// x: sun visibility, y: sky visibility
vec2 cityShade(vec3 p,vec3 n){
  if(uLMOn<.5)return vec2(1.);vec4 a=lmAt(p.xz+n.xz*4.);
  float sun=a.w>.5?smoothstep(-3.,.4,p.y-a.r):smoothstep(-9.,3.,p.y-a.r);float occ=max(a.g-p.y,0.);
  return vec2(sun*cloudShade(p),mix(.40+.13*(1.-uNight),1.,exp(-occ/52.)));}
vec4 gridAt(vec2 c){return texelFetch(uGrid,ivec2(c)+ivec2(GRID_I,GRID_J),0);}
vec3 lampPool(vec3 p,vec3 n){
  if(uLamp<.01||p.y>16.)return vec3(0);
  float i=floor(p.x/200.+.5),j=floor(p.z/100.+.5);float av=gridAt(vec2(i,floor(p.z/100.))).g,sr=gridAt(vec2(floor(p.x/200.),j)).b;if(av+sr<.5)return vec3(0);
  float ax=abs(p.x-i*200.)-13.2;float az=p.z-floor(p.z/25.+.5)*25.;float sz=abs(p.z-j*100.)-7.6;float sx=p.x-floor(p.x/40.+.5)*40.;
  float y=p.y-7.2;float d1=ax*ax+az*az+y*y,d2=sz*sz+sx*sx+y*y;float f=max(n.y,0.)*.75+.25;
  return vec3(1.,.70,.40)*uLamp*f*(av*46./(d1+16.)+sr*30./(d2+16.))+vec3(.9,.62,.42)*uLamp*.20*exp(-p.y*.1);}
// soft film lights with a proper highlight; sss lets red light creep past the terminator on skin
vec3 studio(vec3 p,vec3 n,vec3 v,vec3 al,vec3 f0,float r,vec3 sss){vec3 o=vec3(0);if(uStudio<.01)return o;float a=max(r*r,.004);for(int i=0;i<3;i++){if(dot(uKC[i],uKC[i])<1e-6)continue;vec3 l=uKL[i].xyz-p;float d2=dot(l,l);l*=inversesqrt(d2);float sr=uKL[i].w;float at=1./(1.+d2/(sr*sr));float nl=dot(n,l);vec3 h=normalize(l+v);float nh=max(dot(n,h),0.),nv=max(dot(n,v),.05);float a2=min(a+.10*a+.015,1.);a2*=a2;float D=a2/(3.1416*pow(nh*nh*(a2-1.)+1.,2.));vec3 F=f0+(1.-f0)*pow(1.-max(dot(h,v),0.),5.);
    vec3 df=al*.3183*(max(nl,0.)+sss*max(0.,smoothstep(-.42,.35,nl)-max(nl,0.))*.6);o+=uKC[i]*at*(df+F*D*max(nl,0.)*.25/max(nv*.7+.3,.2));}return o*uStudio;}
vec3 dynLights(vec3 p,vec3 n){vec3 s=vec3(0);
  for(int i=0;i<6;i++){vec3 l=uDL[i].xyz-p;float d=length(l);float r=uDL[i].w;if(d<r*4.){float a=1.-min(d/(r*4.),1.);s+=uDLC[i]*(max(dot(n,l/max(d,.01)),0.)*.8+.2)*a*a/(1.+d*d/(r*r));}}
  return s;}
`;
const VPARS = 'varying vec3 vWP;\n', VMAIN = `
vec4 wp_=vec4(transformed,1.);
#ifdef USE_INSTANCING
wp_=instanceMatrix*wp_;
#endif
wp_=modelMatrix*wp_;vWP=wp_.xyz;
`;
let keyN = 0;
/* patch(material, opts): opts.vPars, vNormal, vBegin, vEnd, fPars, fColor (diffuseColor), fNormal (normal), fRough, fEmis, defines, noCity */
export function patch(mat, o = {}) {
  const key = 'a' + (o.key ?? ++keyN);
  mat.customProgramCacheKey = () => key + (mat.userData.k || '');
  mat.fog = false;
  const st = o.studio ?? 'vec3(0.)'; mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, U, o.uniforms || {});
    let v = sh.vertexShader, f = sh.fragmentShader;
    v = v.replace('#include <common>', '#include <common>\n' + VPARS + (o.vPars || ''));
    if (o.vNormal) v = v.replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n' + o.vNormal);
    v = v.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + (o.vBegin || ''));
    v = v.replace('#include <project_vertex>', '#include <project_vertex>\n' + VMAIN + (o.vEnd || ''));
    f = f.replace('#include <common>', '#include <common>\nvarying vec3 vWP;\n' + GLSL_COMMON + (o.fPars || ''));
    f = f.replace('#include <color_fragment>', '#include <color_fragment>\n' + (o.fColor || ''));
    f = f.replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n' + (o.fRough || ''));
    f = f.replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + (o.fNormal || '') + '\nvec3 wN_=inverseTransformDirection(normal,viewMatrix);vec2 cs_=' + (o.noCity ? 'vec2(1.)' : 'cityShade(vWP,wN_)') + ';');
    f = f.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + (o.fEmis || '') + '\ntotalEmissiveRadiance+=diffuseColor.rgb*(lampPool(vWP,wN_)+dynLights(vWP,wN_));');
    let lb = THREE.ShaderChunk.lights_fragment_begin.replace('getDirectionalLightInfo( directionalLight, directLight );', 'getDirectionalLightInfo( directionalLight, directLight );\ndirectLight.color*=cs_.x;');
    f = f.replace('#include <lights_fragment_begin>', lb);
    f = f.replace('#include <aomap_fragment>', `
      reflectedLight.indirectDiffuse*=cs_.y;reflectedLight.indirectDiffuse+=diffuseColor.rgb*uNight*vec3(.085,.075,.085)*(.45+.55*exp(-max(vWP.y,0.)*.012));reflectedLight.indirectDiffuse+=diffuseColor.rgb*uSunCol*vec3(1.,.9,.77)*(.016+.088*(1.-cs_.y))*clamp(uSunDir.y*.85+.26,0.,1.)*(.55+.45*max(-dot(wN_.xz,uSunDir.xz),0.)+.25*max(-wN_.y,0.));
      float so_=mix(cs_.y,1.,smoothstep(-.1,.8,inverseTransformDirection(reflect(-geometryViewDir,normal),viewMatrix).y));
      reflectedLight.indirectSpecular*=so_;if(uSea>.5&&vWP.y<-2.9){float ct_=caustic(vWP)*max(wN_.y*.8+.2,0.)*exp((vWP.y+3.)*.035);reflectedLight.directDiffuse*=.45+ct_*1.7;reflectedLight.directDiffuse+=diffuseColor.rgb*uSeaL*vec3(.10,.17,.17)*(1.+ct_*1.5)*(.55+.45*wN_.y);reflectedLight.indirectSpecular*=.35;}` + (o.studio !== undefined ? `reflectedLight.directDiffuse+=studio(vWP,wN_,normalize(cameraPosition-vWP),diffuseColor.rgb*(1.-metalnessFactor),mix(vec3(.04),diffuseColor.rgb,metalnessFactor),roughnessFactor,${st});` : '') + (o.fAO || ''));
    if (o.fMat) f = f.replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n' + o.fMat);
    if (o.fOut) f = f.replace('#include <opaque_fragment>', '#include <opaque_fragment>\n' + o.fOut);
    f = f.replace('#include <fog_fragment>', 'gl_FragColor.rgb=min(max(gl_FragColor.rgb,vec3(0.)),vec3(120.));' + (o.noFog ? '' : 'gl_FragColor.rgb=applyFog(gl_FragColor.rgb,vWP);'));
    if (o.defines) f = f.replace('#define STANDARD', '#define STANDARD\n' + o.defines);
    sh.vertexShader = v; sh.fragmentShader = f;
    mat.userData.shader = sh;
  };
  return mat;
}
// Raw shader helper that shares the same uniforms.
export function rawMat({ vert, frag, uniforms = {}, ...rest }) {
  return new THREE.ShaderMaterial({ uniforms: { ...U, ...uniforms }, vertexShader: vert, fragmentShader: GLSL_COMMON + frag, ...rest });
}
// Dynamic light slots. 0 = thrusters, 1..3 = explosions (ring), 4..5 = hangar.
let ring = 0; const decay = [0, 0, 0, 0, 0, 0];
export function setLight(i, x, y, z, r, cr, cg, cb) { U.uDL.value[i].set(x, y, z, r); U.uDLC.value[i].set(cr, cg, cb); decay[i] = 0; }
export function flash(p, r, color, k, rate = 5) { const i = 1 + (ring++ % 3); setLight(i, p.x, p.y, p.z, r, color.r * k, color.g * k, color.b * k); decay[i] = rate; }
export function tickLights(dt) { for (let i = 1; i < 4; i++) if (decay[i]) U.uDLC.value[i].multiplyScalar(Math.exp(-decay[i] * dt)); }
