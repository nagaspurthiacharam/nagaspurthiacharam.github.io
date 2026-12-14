// Shared CAD drawing helpers. Every stage uses these so the whole site reads as one drawing set.
// Conventions: world Y is up. Plan drawings lie on the XZ plane (y = 0). Units are metres.
import * as THREE from 'three';
import { PAL, FONT_MONO } from './palette.js';

// ---------- maths ----------
export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
/** Map t from [a,b] to [0,1], clamped. */
export const seg = (t, a, b) => clamp((t - a) / (b - a));
export const ease = {
  inOut: t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  out: t => 1 - Math.pow(1 - t, 3),
  in: t => t * t * t,
};
/** Deterministic random generator so drawings look the same on every visit. */
export function rng(seed = 1) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

// ---------- materials ----------
// One material per call (not cached) so a stage can recolour its own lines (e.g. inkLines) without touching other sheets.
export function lineMat(color = PAL.line, opacity = 1) {
  return new THREE.LineBasicMaterial({ color, transparent: opacity < 1, opacity, depthWrite: opacity >= 1 });
}
export function dashMat(color = PAL.line, dash = 0.4, gap = 0.25, opacity = 1) {
  return new THREE.LineDashedMaterial({ color, dashSize: dash, gapSize: gap, transparent: opacity < 1, opacity });
}

// ---------- primitives ----------
/** Line segments from a flat array [x1,y1,z1, x2,y2,z2, ...] (pairs of points). */
export function segs(flat, color = PAL.line, opacity = 1) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(flat, 3));
  return new THREE.LineSegments(g, lineMat(color, opacity));
}
/** Polyline through Vector3 points. */
export function polyline(points, color = PAL.line, closed = false, opacity = 1) {
  const pts = closed ? [...points, points[0]] : points;
  const g = new THREE.BufferGeometry().setFromPoints(pts);
  return new THREE.Line(g, lineMat(color, opacity));
}
/** Circle on the XZ plane centred at (x,y,z). */
export function circle(r, color = PAL.line, seg = 48, x = 0, y = 0, z = 0, opacity = 1) {
  const pts = [];
  for (let i = 0; i < seg; i++) { const a = (i / seg) * Math.PI * 2; pts.push(new THREE.Vector3(x + Math.cos(a) * r, y, z + Math.sin(a) * r)); }
  return polyline(pts, color, true, opacity);
}
/** Rectangle outline on the XZ plane, centred. */
export function rect(w, d, color = PAL.line, x = 0, y = 0, z = 0, opacity = 1) {
  const hw = w / 2, hd = d / 2;
  return polyline([
    new THREE.Vector3(x - hw, y, z - hd), new THREE.Vector3(x + hw, y, z - hd),
    new THREE.Vector3(x + hw, y, z + hd), new THREE.Vector3(x - hw, y, z + hd)], color, true, opacity);
}
/** Rectangle with 45 degree hatch, like the red walls in the floor plan. */
export function hatchRect(w, d, spacing = 0.15, color = PAL.wall, x = 0, y = 0, z = 0) {
  const g = new THREE.Group();
  g.add(rect(w, d, color, x, y, z));
  const flat = [], hw = w / 2, hd = d / 2;
  for (let c = -hw - d; c <= hw + d; c += spacing) {
    // line x - z = c, clipped to rectangle
    let x1 = Math.max(-hw, c - hd), x2 = Math.min(hw, c + hd);
    if (x2 <= x1) continue;
    flat.push(x + x1, y, z + (x1 - c), x + x2, y, z + (x2 - c));
  }
  g.add(segs(flat, color, 0.7));
  return g;
}
/** Grid on the XZ plane (model space). */
export function grid(size = 200, step = 1, majorEvery = 10, y = -0.01) {
  const minor = [], major = [], h = size / 2;
  for (let i = -h, k = 0; i <= h + 1e-6; i += step, k++) {
    const arr = (Math.round(i / step) % majorEvery === 0) ? major : minor;
    arr.push(i, y, -h, i, y, h, -h, y, i, h, y, i);
  }
  const g = new THREE.Group();
  g.add(segs(minor, PAL.gridMinor));
  g.add(segs(major, PAL.gridMajor));
  return g;
}

// ---------- progressive drawing ----------
/** Reveal a Line/LineSegments (or every line inside a Group) from 0..1, as if being drafted. */
export function reveal(obj, t) {
  obj.traverse(o => {
    if (!(o.isLine || o.isLineSegments || o.isPoints)) return;
    const n = o.geometry.attributes.position.count;
    let k = Math.floor(n * clamp(t));
    if (o.isLineSegments) k -= k % 2;
    o.geometry.setDrawRange(0, k);
    o.visible = k > 0;
  });
}

// ---------- text ----------
const texCache = new Map();
function textTexture(text, color, px, weight, bg = null) {
  const key = [text, color, px, weight, bg].join('|');
  if (texCache.has(key)) return texCache.get(key);
  const c = document.createElement('canvas'), ctx = c.getContext('2d');
  const font = `${weight} ${px}px ${FONT_MONO}`;
  ctx.font = font;
  const lines = String(text).split('\n');
  const w = Math.ceil(Math.max(...lines.map(l => ctx.measureText(l).width))) + px * 0.4;
  const h = Math.ceil(px * 1.25 * lines.length) + px * 0.2;
  c.width = w; c.height = h;
  ctx.font = font;
  if (bg) { // rounded plate behind the text
    const r = px * 0.35; ctx.fillStyle = bg; ctx.beginPath();
    ctx.moveTo(r, 0); ctx.arcTo(w, 0, w, h, r); ctx.arcTo(w, h, 0, h, r); ctx.arcTo(0, h, 0, 0, r); ctx.arcTo(0, 0, w, 0, r); ctx.fill();
  }
  ctx.fillStyle = '#' + color.toString(16).padStart(6, '0'); ctx.textBaseline = 'top';
  lines.forEach((l, i) => ctx.fillText(l, px * 0.2, px * 0.1 + i * px * 1.25));
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const out = { tex, aspect: w / h };
  texCache.set(key, out);
  return out;
}
/** Camera-facing label. height = world units of the text block. */
export function label(text, { color = PAL.label, height = 1, px = 64, weight = 500, bg = null } = {}) {
  const { tex, aspect } = textTexture(text, color, px, weight, bg);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
  s.scale.set(height * aspect, height, 1);
  return s;
}
/** Label lying flat on the XZ plane, reading from above (for plan drawings). */
export function flatLabel(text, { color = PAL.label, height = 1, px = 64, weight = 500, rotation = 0 } = {}) {
  const { tex, aspect } = textTexture(text, color, px, weight);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(height * aspect, height),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
  m.rotation.x = -Math.PI / 2; m.rotation.z = rotation;
  return m;
}

/** CAD dimension between a and b (Vector3 on a plan), offset along `off` (Vector3), magenta text. */
export function dimension(a, b, off, text, { color = PAL.dim, textHeight = 0.4 } = {}) {
  const g = new THREE.Group();
  const a2 = a.clone().add(off), b2 = b.clone().add(off);
  const dir = b2.clone().sub(a2).normalize();
  const tick = new THREE.Vector3(dir.x + dir.z, 0, dir.z - dir.x).multiplyScalar(textHeight * 0.35);
  g.add(segs([
    a.x, a.y, a.z, a2.x + off.x * 0.15, a2.y, a2.z + off.z * 0.15,
    b.x, b.y, b.z, b2.x + off.x * 0.15, b2.y, b2.z + off.z * 0.15,
    a2.x, a2.y, a2.z, b2.x, b2.y, b2.z,
    a2.x - tick.x, a2.y, a2.z - tick.z, a2.x + tick.x, a2.y, a2.z + tick.z,
    b2.x - tick.x, b2.y, b2.z - tick.z, b2.x + tick.x, b2.y, b2.z + tick.z,
  ], color));
  const t = flatLabel(text, { color, height: textHeight, rotation: -Math.atan2(dir.z, dir.x) });
  t.position.copy(a2.clone().add(b2).multiplyScalar(0.5)).add(off.clone().normalize().multiplyScalar(textHeight * 0.7));
  g.add(t);
  return g;
}

/** Standard perspective camera every stage can start from. */
export function makeCamera(fov = 40) {
  return new THREE.PerspectiveCamera(fov, innerWidth / innerHeight, 0.01, 5000);
}
/** Empty stage scene with the CAD background colour. */
export function makeScene() {
  const s = new THREE.Scene();
  s.background = new THREE.Color(PAL.bg);
  return s;
}
