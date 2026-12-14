// Shared line-drawn quadcopter, its survey frustum, the laser-scanner tripod and the chase-camera rig.
// Used by the city (hero) and nursery sheets so the same drone flies across both.
import * as THREE from 'three';
import { PAL } from '../palette.js';
import { pushCircle, pushRect, segsFrom } from './_nursery_layout.js';

/** Quadcopter (about 0.7 m across), nose toward -Z. Returns { group, blades, spin(dt, speed) }. */
export function buildDrone() {
  const g = new THREE.Group();
  const a = [];
  // body: chamfered top plate, lower plate, battery
  const body = [[-0.09, -0.16], [0.09, -0.16], [0.12, -0.1], [0.12, 0.12], [0.08, 0.17], [-0.08, 0.17], [-0.12, 0.12], [-0.12, -0.1]];
  for (const y of [0.05, -0.02]) for (let i = 0; i < body.length; i++) { const p = body[i], q = body[(i + 1) % body.length]; a.push(p[0], y, p[1], q[0], y, q[1]); }
  for (const p of body) a.push(p[0], 0.05, p[1], p[0], -0.02, p[1]);
  pushRect(a, -0.06, -0.08, 0.06, 0.12, 0.08); a.push(-0.06, 0.08, -0.08, -0.06, 0.05, -0.08, 0.06, 0.08, 0.12, 0.06, 0.05, 0.12);
  // arms + motors
  const M = [[0.32, -0.3], [-0.32, -0.3], [0.32, 0.3], [-0.32, 0.3]];
  for (const [x, z] of M) {
    const s = 0.1 / Math.hypot(x, z);
    a.push(x * s, 0.02, z * s, x, 0.02, z, x * s, 0.0, z * s, x, 0.0, z);
    pushCircle(a, x, 0.03, z, 0.035, 12); pushCircle(a, x, 0.07, z, 0.035, 12);
    for (let i = 0; i < 4; i++) { const an = i * Math.PI / 2; a.push(x + Math.cos(an) * 0.035, 0.03, z + Math.sin(an) * 0.035, x + Math.cos(an) * 0.035, 0.07, z + Math.sin(an) * 0.035); }
  }
  // landing legs (two skids)
  for (const sx of [-1, 1]) {
    a.push(sx * 0.07, -0.02, -0.08, sx * 0.14, -0.2, -0.1, sx * 0.07, -0.02, 0.1, sx * 0.14, -0.2, 0.12);
    a.push(sx * 0.14, -0.2, -0.2, sx * 0.14, -0.2, 0.22);
  }
  // gimbal camera under the nose
  pushRect(a, -0.035, -0.2, 0.035, -0.13, -0.06); a.push(0, -0.02, -0.16, 0, -0.06, -0.16);
  pushCircle(a, 0, -0.085, -0.2, 0.02, 10);
  const frame = segsFrom(a, PAL.line);
  g.add(frame);
  // rotor discs (outline + faint fill) and spinning blades
  const disc = [];
  for (const [x, z] of M) { pushCircle(disc, x, 0.075, z, 0.2, 40); pushCircle(disc, x, 0.075, z, 0.06, 16); }
  const discs = segsFrom(disc, PAL.window, 0.55);
  g.add(discs);
  const fillMat = new THREE.MeshBasicMaterial({ color: PAL.window, transparent: true, opacity: 0.07, depthWrite: false, side: THREE.DoubleSide });
  const fillGeo = new THREE.CircleGeometry(0.2, 32).rotateX(-Math.PI / 2);
  for (const [x, z] of M) { const f = new THREE.Mesh(fillGeo, fillMat); f.position.set(x, 0.075, z); g.add(f); }
  // body fill so the drone reads against busy linework
  const bf = new THREE.Shape(body.map(([x, z]) => new THREE.Vector2(x, -z)));
  const bodyFill = new THREE.Mesh(new THREE.ShapeGeometry(bf).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: PAL.bg, transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide }));
  bodyFill.position.y = 0.05; g.add(bodyFill);
  const blades = [];
  const bladeGeo = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(
    [-0.19, 0, 0, -0.03, 0, 0.014, 0.03, 0, -0.014, 0.19, 0, 0, -0.19, 0, 0, -0.03, 0, -0.014, 0.03, 0, 0.014, 0.19, 0, 0,
      -0.19, 0, 0, -0.17, 0, 0.012, 0.19, 0, 0, 0.17, 0, -0.012], 3));
  const bladeMat = new THREE.LineBasicMaterial({ color: PAL.line, transparent: true });
  for (const [x, z] of M) {
    const bl = new THREE.LineSegments(bladeGeo, bladeMat); bl.position.set(x, 0.082, z);
    g.add(bl); blades.push(bl);
  }
  let ang = 0;
  const spin = (dt, speed = 1) => {
    ang += (dt || 0.016) * 46 * speed;
    blades.forEach((b, i) => { b.rotation.y = (i % 3 ? 1 : -1) * ang + i * 0.9; });
    fillMat.opacity = 0.07 * Math.min(1, speed);
  };
  spin(0);
  g.userData = { frame, discs, blades, fillMat };
  return { group: g, blades, spin };
}

/** Survey frustum from the gimbal to a rectangular ground footprint (dashed) + footprint outline + faint fill. */
export function buildFrustum(color = PAL.window) {
  const fg = new THREE.BufferGeometry(); fg.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(8 * 3), 3));
  const rays = new THREE.LineSegments(fg, new THREE.LineDashedMaterial({ color, dashSize: 0.9, gapSize: 0.6, transparent: true }));
  rays.frustumCulled = false;
  const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(5 * 3), 3));
  const foot = new THREE.Line(pg, new THREE.LineBasicMaterial({ color, transparent: true })); foot.frustumCulled = false;
  const fill = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.1, depthWrite: false }));
  fill.frustumCulled = false;
  const group = new THREE.Group(); group.add(rays, foot, fill);
  const _f = new THREE.Vector3(), _r = new THREE.Vector3();
  /** lens: Vector3; heading: unit Vector3 (horizontal); hw/hd half sizes across / along heading; y ground height; k opacity; dash length. */
  function set(lens, heading, hw, hd, y, k, dash = 0.9) {
    _f.copy(heading).setY(0).normalize(); _r.set(-_f.z, 0, _f.x);
    const c = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [lens.x + _r.x * a * hw + _f.x * b * hd, lens.z + _r.z * a * hw + _f.z * b * hd]);
    const pr = rays.geometry.attributes.position, pf = foot.geometry.attributes.position;
    c.forEach(([x, z], i) => { pr.setXYZ(i * 2, lens.x, lens.y, lens.z); pr.setXYZ(i * 2 + 1, x, y, z); });
    [0, 1, 2, 3, 0].forEach((q, i) => pf.setXYZ(i, c[q][0], y, c[q][1]));
    pr.needsUpdate = pf.needsUpdate = true;
    rays.material.dashSize = dash; rays.material.gapSize = dash * 0.65;
    rays.computeLineDistances();
    fill.position.set(lens.x, y - 0.01, lens.z); fill.scale.set(hw * 2, 1, hd * 2); fill.rotation.y = Math.atan2(_f.x, _f.z);
    rays.material.opacity = 0.85 * k; foot.material.opacity = k; fill.material.opacity = 0.1 * k;
    group.visible = k > 0.01;
  }
  return { group, set, rays, foot, fill };
}

/** Line-drawn terrestrial laser scanner on a tripod (head about 1.4 m). Returns { g, s } (s = rotating head). */
export function buildTripod(x, z) {
  const g = new THREE.Group(); g.position.set(x, 0, z);
  const a = [], head = 1.35;
  for (let i = 0; i < 3; i++) {
    const an = i * Math.PI * 2 / 3 + 0.4, fx = Math.cos(an) * 0.55, fz = Math.sin(an) * 0.55;
    a.push(Math.cos(an) * 0.05, head, Math.sin(an) * 0.05, fx, 0, fz);
    a.push(Math.cos(an) * 0.03, head - 0.05, Math.sin(an) * 0.03, fx * 0.98, 0.02, fz * 0.98);
    a.push(fx * 0.4, head * 0.6, fz * 0.4, 0, head * 0.45, 0);
    a.push(fx - 0.04, 0, fz, fx + 0.04, 0, fz);
  }
  a.push(0, head * 0.45, 0, 0, head + 0.04, 0);
  pushCircle(a, 0, head, 0, 0.07, 20); pushCircle(a, 0, head + 0.04, 0, 0.07, 20);
  g.add(segsFrom(a, PAL.line));
  const s = new THREE.Group(); s.position.y = head + 0.04;
  const b = [];
  const box = (x0, y0, z0, x1, y1, z1) => {
    for (const y of [y0, y1]) b.push(x0, y, z0, x1, y, z0, x1, y, z0, x1, y, z1, x1, y, z1, x0, y, z1, x0, y, z1, x0, y, z0);
    for (const xx of [x0, x1]) for (const zz of [z0, z1]) b.push(xx, y0, zz, xx, y1, zz);
  };
  box(-0.12, 0, -0.08, 0.12, 0.05, 0.08);
  box(-0.12, 0.05, -0.08, -0.06, 0.3, 0.08);
  box(0.06, 0.05, -0.08, 0.12, 0.3, 0.08);
  for (let i = 0; i < 18; i++) {
    const a0 = i / 18 * Math.PI * 2, a1 = (i + 1) / 18 * Math.PI * 2;
    for (const xx of [-0.055, 0.055]) b.push(xx, 0.19 + Math.cos(a0) * 0.06, Math.sin(a0) * 0.06, xx, 0.19 + Math.cos(a1) * 0.06, Math.sin(a1) * 0.06);
  }
  b.push(-0.055, 0.19, 0.06, 0.055, 0.19, 0.06, -0.055, 0.19, -0.06, 0.055, 0.19, -0.06);
  s.add(segsFrom(b, PAL.window));
  g.add(s);
  return { g, s };
}

// ---------- chase camera rig ----------
// A pose is described relative to the drone and its horizontal heading:
//   back/side/up: camera offset (metres, side > 0 = to the drone's right); ahead/down: look point offset.
const _h = new THREE.Vector3(), _r = new THREE.Vector3();
export function chasePose(drone, heading, p, outPos, outLook) {
  _h.copy(heading).setY(0).normalize(); _r.set(-_h.z, 0, _h.x);
  outPos.copy(drone).addScaledVector(_h, -p.back).addScaledVector(_r, p.side); outPos.y += p.up;
  outLook.copy(drone).addScaledVector(_h, p.ahead).addScaledVector(_r, p.lookSide || 0); outLook.y -= p.down;
}
export function lerpPose(a, b, k) {
  const o = {};
  for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) o[key] = (a[key] || 0) + ((b[key] || 0) - (a[key] || 0)) * k;
  return o;
}

// Hand-over between the city and nursery sheets, in nursery coordinates (bed centred on the origin, metres).
// The city ends exactly where the nursery begins: drone at HANDOFF.pos, heading HANDOFF.heading, camera HANDOFF.cam.
export const HANDOFF = {
  pos: new THREE.Vector3(14, 34, 18),
  heading: new THREE.Vector3(-0.62, 0, -0.78).normalize(),
  cam: { back: 8, side: -2, up: 10, ahead: 22.8, down: 34, lookSide: 0 },
  fov: 40,
};

/** Set a camera's view offset so the look point lands at screen fraction (fx, fy). */
export function frameAt(cam, ctx, fx, fy) {
  const w = ctx.width || innerWidth, h = ctx.height || innerHeight;
  cam.aspect = w / h;
  cam.setViewOffset(w, h, (0.5 - fx) * w, (0.5 - fy) * h, w, h);
  cam.updateMatrixWorld();
}

/**
 * Phones: vertical centre (0..1) of the largest screen band not covered by the given HTML overlays
 * (hero text, text panel). Reads their rects at most twice a second, so CSS changes are followed.
 */
const _band = new Map();
export function freeBandY(ids, fallback = 0.5) {
  const key = ids.join(','), now = performance.now(), c = _band.get(key);
  if (c && now - c.t < 500 && c.h === innerHeight) return c.v;
  const H = innerHeight;
  let v = fallback;
  try {
    let lo = H, hi = 0;
    for (const id of ids) {
      const el = document.getElementById(id);
      if (!el) continue;
      const r = el.getBoundingClientRect(), cs = getComputedStyle(el);
      if (cs.display === 'none' || r.height < 20) continue;
      lo = Math.min(lo, r.top); hi = Math.max(hi, r.bottom);
    }
    if (hi > lo) {
      const top = 60, above = lo - top, below = H - hi;
      if (Math.max(above, below) > H * 0.18) v = below >= above ? (hi + H) / 2 / H : (top + lo) / 2 / H;
    }
  } catch (e) { /* no DOM: keep fallback */ }
  _band.set(key, { t: now, v, h: H });
  return v;
}
