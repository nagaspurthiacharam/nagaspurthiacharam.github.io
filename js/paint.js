// Style C: "the drawing paints in". Linework (cad.js) stays on top; these soft, hand-painted fills
// fade in underneath as the camera gets closer to living things. Data (scan points, genes, protein) stays crisp.
// Every paint material has a 0..1 "paint" amount: setPaint(objOrMaterial, k).
import * as THREE from 'three';

// Warm storybook palette (fills only; lines keep PAL).
export const INK = {
  skyTop: 0x9fd0e0, skyLow: 0xf6e2bd, haze: 0xf3e6cf,
  leaf: 0x8cc46b, leafLight: 0xb4dc84, leafDark: 0x5f9a4a, maple: 0xd9603b, mapleLight: 0xf08a4b,
  pine: 0x3f6f4f, bark: 0x7a4f2a, soil: 0xa9774a, soilDark: 0x6e4a2c, mat: 0x3a3d3f, pot: 0x2f3133,
  char: 0x3a3836, stone: 0xc8b89a, water: 0x9ccbd6, cell: 0xe9d9a8, cellWall: 0xc7a86a, nucleus: 0xb9a3d9,
  paper: 0xf3e3c3,
};

const NOISE = /* glsl */`
  float h(vec3 p){ p = fract(p*0.3183099 + .1); p *= 17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
  float n3(vec3 x){ vec3 i=floor(x), f=fract(x); f=f*f*(3.0-2.0*f);
    return mix(mix(mix(h(i),h(i+vec3(1,0,0)),f.x),mix(h(i+vec3(0,1,0)),h(i+vec3(1,1,0)),f.x),f.y),
               mix(mix(h(i+vec3(0,0,1)),h(i+vec3(1,0,1)),f.x),mix(h(i+vec3(0,1,1)),h(i+vec3(1,1,1)),f.x),f.y),f.z); }
  float fbm(vec3 p){ return n3(p)*.55 + n3(p*2.1)*.28 + n3(p*4.3)*.17; }`;

/**
 * Watercolour fill material. Pigment varies with world position, edges bleed (needs vUv on the geometry; set edge=0 to skip).
 * opts: opacity (max alpha, default .85), scale (noise frequency per metre, default 1.5), edge (0..1 edge darkening/fade), side.
 */
export function paintMat(color, { opacity = 0.85, scale = 1.5, edge = 0.5, side = THREE.DoubleSide } = {}) {
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side,
    uniforms: { uColor: { value: new THREE.Color(color) }, uPaint: { value: 0 }, uOpacity: { value: opacity }, uScale: { value: scale }, uEdge: { value: edge } },
    vertexShader: /* glsl */`varying vec3 vW; varying vec2 vUv;
      void main(){ vUv = uv; vec4 w = modelMatrix*vec4(position,1.); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }`,
    fragmentShader: /* glsl */`uniform vec3 uColor; uniform float uPaint, uOpacity, uScale, uEdge; varying vec3 vW; varying vec2 vUv; ${NOISE}
      void main(){
        float n = fbm(vW*uScale);
        vec3 c = uColor*(0.86 + 0.28*n);
        float d = min(min(vUv.x,1.-vUv.x),min(vUv.y,1.-vUv.y));      // distance to uv edge
        float rim = smoothstep(0.0, 0.08 + 0.1*n, d);
        c *= mix(1.0, 0.82, uEdge*(1.0-rim));                         // pigment pools at the edge
        // paint arrives as a ragged wash, not a fade
        float wash = smoothstep(n - 0.15, n + 0.15, uPaint*1.3 - 0.15);
        float a = uOpacity*wash*mix(1.0, rim*0.6+0.4, uEdge);
        if (a < 0.004) discard;
        gl_FragColor = vec4(c, a);
        #include <colorspace_fragment>
      }`,
  });
  m.userData.paint = true;
  return m;
}

/** Soft round watercolour blob (tree crown, cell, cloud). Lies in its local XY plane; billboard it or rotate it yourself. */
export function blob(radius, color, opts = {}) {
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: { uColor: { value: new THREE.Color(color) }, uPaint: { value: 0 }, uOpacity: { value: opts.opacity ?? 0.8 }, uSeed: { value: opts.seed ?? Math.random() * 100 } },
    vertexShader: /* glsl */`varying vec2 vUv; varying vec3 vW; void main(){ vUv=uv; vW=(modelMatrix*vec4(position,1.)).xyz; gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(position,1.); }`,
    fragmentShader: /* glsl */`uniform vec3 uColor; uniform float uPaint, uOpacity, uSeed; varying vec2 vUv; varying vec3 vW; ${NOISE}
      void main(){
        vec2 p = vUv*2.-1.; float r = length(p);
        float ang = atan(p.y,p.x);
        float edge = 0.78 + 0.16*n3(vec3(cos(ang)*2.,sin(ang)*2.,uSeed));
        float inside = 1.0 - smoothstep(edge-0.06, edge, r);
        float n = fbm(vec3(p*3., uSeed));
        vec3 c = uColor*(0.85 + 0.3*n) * mix(1.0, 0.8, smoothstep(edge-0.25, edge, r)); // darker rim
        c *= 1.0 + 0.12*(1.0 - smoothstep(0.0, 0.7, length(p - vec2(-0.25, 0.3))));   // soft light from upper left
        float wash = smoothstep(n - 0.2, n + 0.2, uPaint*1.4 - 0.2);
        float a = uOpacity*inside*wash;
        if (a < 0.004) discard;
        gl_FragColor = vec4(c, a);
        #include <colorspace_fragment>
      }`,
  });
  m.userData.paint = true;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(radius * 2, radius * 2), m);
  return mesh;
}

/** Painted sky dome: CAD background at paint 0, warm gradient sky with soft cloud wash at paint 1. Add to scene. */
export function skyDome(bg = 0x1f262e, { top = INK.skyTop, low = INK.skyLow, radius = 2000 } = {}) {
  const m = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    uniforms: { uBg: { value: new THREE.Color(bg) }, uTop: { value: new THREE.Color(top) }, uLow: { value: new THREE.Color(low) }, uPaint: { value: 0 } },
    vertexShader: /* glsl */`varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: /* glsl */`uniform vec3 uBg,uTop,uLow; uniform float uPaint; varying vec3 vD; ${NOISE}
      void main(){
        float y = clamp(vD.y*1.4+0.15, 0., 1.);
        vec3 sky = mix(uLow, uTop, smoothstep(0.,1.,y));
        float cl = smoothstep(0.55, 0.8, fbm(vec3(vD.xz*3./(vD.y+0.35), 1.)))*smoothstep(0.05,0.35,vD.y);
        sky = mix(sky, vec3(1.,0.98,0.94), cl*0.7);
        float n = fbm(vD*6.);
        float wash = smoothstep(n-0.2, n+0.2, uPaint*1.4-0.2);
        gl_FragColor = vec4(mix(uBg, sky, wash), 1.);
        #include <colorspace_fragment>
      }`,
  });
  m.userData.paint = true;
  const s = new THREE.Mesh(new THREE.SphereGeometry(radius, 32, 16), m);
  s.renderOrder = -10;
  s.frustumCulled = false;
  return s;
}

/** Set the paint amount (0..1) on a material, a mesh, or every paint material inside a group. */
export function setPaint(obj, k) {
  if (!obj) return;
  if (obj.isMaterial) { if (obj.uniforms?.uPaint) obj.uniforms.uPaint.value = k; return; }
  obj.traverse(o => { const m = o.material; if (m && m.userData?.paint) m.uniforms.uPaint.value = k; });
}

/**
 * When the scene is painted, white CAD lines read better as dark ink. Call with k = paint amount:
 * lerps every LineBasicMaterial whose colour is PAL.line (white) towards ink brown.
 */
const _white = new THREE.Color(0xe6edf2), _ink = new THREE.Color(0x3b2f26);
export function inkLines(group, k) {
  group.traverse(o => {
    const m = o.material;
    if (!m || !(o.isLine || o.isLineSegments) || !m.color) return;
    if (m.userData.base === undefined) m.userData.base = m.color.getHex();
    if (m.userData.base === 0xe6edf2) m.color.copy(_white).lerp(_ink, k);
  });
}
