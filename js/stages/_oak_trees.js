// Shared oak drawings for the oaks, genomes and expression sheets (style C: painted fills + ink lines).
//
// STABLE API (other sheets import these; keep signatures backwards compatible):
//
//   buildRedOak({ pos, rand, mobile, billboards })  -> Tree      northern red oak (Quercus rubra), ~19.5 m
//   buildCorkOak({ pos, rand, mobile, billboards }) -> Tree      cork oak (Quercus suber), ~11 m, crown ~17 m wide
//       pos: THREE.Vector3 trunk base (default origin); rand: rng() from cad.js (default rng(361));
//       mobile: fewer crown blobs; billboards: array that receives every crown blob (copy the camera
//       quaternion onto each one per frame so the washes face the camera).
//       Tree = { g, lines: [Line...], crown: Group, paint: Group, H, crownCentre: Vector3 (local), crownR }
//         g: add to the scene. lines: reveal() each one to draw the tree (trunk/limbs, twigs, bark, drip line).
//         crown / paint: setPaint() targets (crown blobs / bark washes). Lines are ink brown (0x3b2f26).
//
//   leafOutline(kind) -> THREE.Vector2[]   closed outline of one leaf, midrib on +Y, base (0,-0.5), tip (0,0.5).
//       kind 'rubra' (bristle-tipped lobes) or 'suber' (small ovate, spiny-toothed). Schematic, not traced.
//   buildLeaf(kind, { color, ink, paintOpacity }) -> { g, fill, lines }   painted blade + ink outline + veins.
//
//   buildNucleus({ seed, mobile }) -> { g, glow, env, pores, nucleolus, chrom, chromPaths }
//       Unit-radius schematic nucleus in its local XY plane (envelope, pores, nucleolus, chromatin threads).
//       The same seed gives the same drawing, so oaks.js (end) and genomes.js (start) match exactly.
//       Seeds used: NUC_SEED.rubra / NUC_SEED.suber.
//
//   nucleiLayout(w, h, mobile, bandY) -> { left: [px, py], right: [px, py], r }
//       Screen pixels of the two nuclei at the oaks -> genomes hand-over (left = red oak, right = cork oak).
//       bandY: vertical centre (0..1) of the free band on phones; pass handoffBandY(h) so both sheets agree.
//   handoffBandY(h) -> number   phones: centre of the band above the text panel at its tallest (42vh).
//   pxToCam(px, py, w, h, fov, dist, ox = 0, oy = 0) -> THREE.Vector3   camera-space point at depth `dist`
//       that lands on screen pixel (px, py); ox/oy = the camera's setViewOffset x/y (if any).
import * as THREE from 'three';
import { paintMat, blob, INK } from '../paint.js';
import { segs, lerp, rng } from '../cad.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const TAU = Math.PI * 2;
export const INKC = 0x3b2f26;
export const NUC_SEED = { rubra: 36, suber: 25 };

function pushCircle(a, x, y, z, r, n = 16) {
  for (let i = 0; i < n; i++) {
    const a0 = i / n * TAU, a1 = (i + 1) / n * TAU;
    a.push(x + Math.cos(a0) * r, y, z + Math.sin(a0) * r, x + Math.cos(a1) * r, y, z + Math.sin(a1) * r);
  }
}
function pushPath(a, pts) { for (let i = 0; i < pts.length - 1; i++) a.push(pts[i].x, pts[i].y, pts[i].z || 0, pts[i + 1].x, pts[i + 1].y, pts[i + 1].z || 0); }
const lines = (flat, color = INKC, op = 1) => { const l = segs(flat, color, op); l.material.transparent = true; return l; };

// Tapered tube along a path: paint geometry (uv for watercolour edges) + CAD rings/generators.
function taperTube(pts, r0, r1, { radial = 10, ringEvery = 3, gens = 4, lineOut = 1.03 } = {}) {
  const n = pts.length, pos = [], uv = [], idx = [], ring = [], gen = [];
  const N = new THREE.Vector3(1, 0, 0), T = new THREE.Vector3(), B = new THREE.Vector3();
  const rings = [];
  for (let i = 0; i < n; i++) {
    T.copy(pts[Math.min(n - 1, i + 1)]).sub(pts[Math.max(0, i - 1)]).normalize();
    N.addScaledVector(T, -N.dot(T)); if (N.lengthSq() < 1e-6) N.set(0, 0, 1).addScaledVector(T, -T.z);
    N.normalize(); B.crossVectors(T, N);
    const r = lerp(r0, r1, i / (n - 1)), rr = [];
    for (let j = 0; j <= radial; j++) {
      const a = j / radial * TAU, c = Math.cos(a), s = Math.sin(a);
      const p = pts[i].clone().addScaledVector(N, c * r).addScaledVector(B, s * r);
      pos.push(p.x, p.y, p.z); uv.push(j / radial, i / (n - 1));
      rr.push(pts[i].clone().addScaledVector(N, c * r * lineOut).addScaledVector(B, s * r * lineOut));
    }
    rings.push(rr);
    if (i < n - 1) for (let j = 0; j < radial; j++) { const o = i * (radial + 1) + j, q = o + radial + 1; idx.push(o, q, o + 1, o + 1, q, q + 1); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  for (let i = 0; i < n; i += ringEvery) for (let j = 0; j < radial; j++) ring.push(...rings[i][j].toArray(), ...rings[i][j + 1].toArray());
  for (let k = 0; k < gens; k++) {
    const j = Math.round(k / gens * radial);
    for (let i = 0; i < n - 1; i++) gen.push(...rings[i][j].toArray(), ...rings[i + 1][j].toArray());
  }
  return { geo: g, ring, gen, rings };
}
const smoothPath = (ctrl, n = 16) => new THREE.CatmullRomCurve3(ctrl, false, 'centripetal').getPoints(n);

function crownBlob(group, p, r, color, seed, op, billboards) {
  const b = blob(r, color, { seed, opacity: op });
  b.position.copy(p); group.add(b); billboards.push(b);
  return b;
}
function dripLine(g, x, z, r) {
  const dl = []; pushCircle(dl, x, 0.03, z, r, 80);
  const drip = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(dl, 3)),
    new THREE.LineDashedMaterial({ color: 0x2f5a3c, dashSize: 0.5, gapSize: 0.35, transparent: true, opacity: 0.7 }));
  drip.computeLineDistances(); g.add(drip);
  return drip;
}

/** Northern red oak: straight central leader, narrow round-topped crown, stout branches at a consistent angle. */
export function buildRedOak({ pos = V(0, 0, 0), rand = rng(361), mobile = false, billboards = [] } = {}) {
  const R = rand;
  const g = new THREE.Group(); g.position.copy(pos);
  const lineA = [], fine = [], barkL = [];
  const paint = new THREE.Group(), crown = new THREE.Group();
  const barkMat = paintMat(0x6f6258, { opacity: 0.95, scale: 2.2, edge: 0.5 }); barkMat.depthWrite = true;
  const H = 19.5;
  const leader = [];
  for (let i = 0; i <= 20; i++) { const y = i / 20 * H; leader.push(V(Math.sin(y * 0.35) * 0.06, y, Math.cos(y * 0.27) * 0.05)); }
  const lt = taperTube(leader, 0.42, 0.05, { ringEvery: 4, gens: 6 });
  lineA.push(...lt.ring, ...lt.gen);
  paint.add(new THREE.Mesh(lt.geo, barkMat));
  for (let k = 0; k < 7; k++) { const a = k / 7 * TAU + 0.3; lineA.push(Math.cos(a) * 0.43, 0.6, Math.sin(a) * 0.43, Math.cos(a) * 0.85, 0, Math.sin(a) * 0.85); }
  for (let k = 0; k < 9; k++) {
    const a = k / 9 * TAU + R() * 0.3;
    for (let y = 0.4; y < 7; y += 0.5 + R() * 0.4) {
      if (R() < 0.35) continue;
      const r = lerp(0.42, 0.05, y / H) * 1.04, r2 = lerp(0.42, 0.05, (y + 0.5) / H) * 1.04;
      barkL.push(Math.cos(a) * r, y, Math.sin(a) * r, Math.cos(a + 0.05) * r2, y + 0.45, Math.sin(a + 0.05) * r2);
    }
  }
  const Rc = h => 3.9 * Math.sqrt(Math.max(0.04, 1 - ((h - 11.5) / 9) ** 2));
  const ang = THREE.MathUtils.degToRad(55);
  const leaf = [0x7fb55f, INK.leafDark, 0x6aa253, 0x9ccc73];
  for (let i = 0; i < 12; i++) {
    const h = 5.2 + i * 1.05, az = i * 2.39996 + (R() - 0.5) * 0.15;
    const L = Rc(h) / Math.sin(ang) * (0.92 + R() * 0.12);
    const dir = V(Math.sin(ang) * Math.cos(az), Math.cos(ang), Math.sin(ang) * Math.sin(az));
    const base = V(0, h, 0);
    const pts = smoothPath([0, 0.33, 0.66, 1].map(s => base.clone().addScaledVector(dir, L * s).add(V(0, L * 0.12 * s * s, 0))), 8);
    const bt = taperTube(pts, 0.2 - i * 0.009, 0.03, { radial: 8, ringEvery: 4, gens: 3 });
    lineA.push(...bt.ring, ...bt.gen);
    paint.add(new THREE.Mesh(bt.geo, barkMat));
    for (const s of [0.45, 0.75]) {
      const p0 = pts[Math.round(s * 8)];
      const side = (s > 0.5 ? 1 : -1);
      const d2 = dir.clone().applyAxisAngle(V(0, 1, 0), side * 0.6).add(V(0, 0.35, 0)).normalize();
      const p1 = p0.clone().addScaledVector(d2, L * 0.32);
      fine.push(...p0.toArray(), ...p1.toArray());
      const tw = p1.clone().addScaledVector(d2.clone().applyAxisAngle(V(0, 1, 0), 0.5), L * 0.12).add(V(0, 0.3, 0));
      fine.push(...p1.toArray(), ...tw.toArray());
      crownBlob(crown, p1.clone().add(V(0, 0.5, 0)), 1.45 + R() * 0.4, leaf[(i + 1) % 4], i * 3 + s * 10, 0.82, billboards);
    }
    crownBlob(crown, pts[pts.length - 1].clone().add(V(0, 0.4, 0)), 1.7 + R() * 0.5, leaf[i % 4], i * 5.1, 0.85, billboards);
  }
  for (const [y, r, c] of [[19.4, 2.0, 1], [17.6, 2.5, 0], [15.2, 2.8, 2], [12.6, 3.0, 1], [10, 2.9, 0], [7.4, 2.4, 1]]) {
    if (mobile && y < 11) continue;
    crownBlob(crown, V((R() - 0.5) * 0.8, y, (R() - 0.5) * 0.8), r, leaf[c], y * 3.3, 0.8, billboards);
  }
  crown.children.forEach(b => { b.position.y += (R() - 0.5) * 0.3; });
  const L1 = lines(lineA, INKC, 0.95), L2 = lines(fine, INKC, 0.85), L3 = lines(barkL, INKC, 0.55);
  g.add(paint, crown, L1, L2, L3);
  const drip = dripLine(g, 0, 0, 5.2);
  return { g, lines: [L1, L2, L3, drip], crown, paint, H, crownCentre: V(0, 12.5, 0), crownR: 4.5 };
}

/** Cork oak: short thick trunk, twisted spreading limbs, broad rounded crown, thick fissured cork bark. */
export function buildCorkOak({ pos = V(0, 0, 0), rand = rng(362), mobile = false, billboards = [] } = {}) {
  const R = rand;
  const g = new THREE.Group(); g.position.copy(pos);
  const lineA = [], fine = [], fiss = [];
  const paint = new THREE.Group(), crown = new THREE.Group();
  const corkMat = paintMat(0xa98a63, { opacity: 0.97, scale: 3.0, edge: 0.6 }); corkMat.depthWrite = true;
  const limbMat = paintMat(0x8f6f4f, { opacity: 0.95, scale: 2.5, edge: 0.5 }); limbMat.depthWrite = true;
  const top = V(0.35, 2.7, 0.15);
  const trunkCtrl = [V(0, 0, 0), V(0.08, 1.0, 0.02), V(0.22, 2.0, 0.1), top];
  const tt = taperTube(smoothPath(trunkCtrl, 10), 0.72, 0.52, { radial: 14, ringEvery: 10, gens: 0 });
  lineA.push(...tt.ring);
  paint.add(new THREE.Mesh(tt.geo, corkMat));
  // thick fissured cork: wandering vertical furrows joined by short cross-cracks into blocky plates
  const fissures = (tube, n0, nMax, sh = 0) => {
    const rings = tube.rings, nr = rings.length, rad = rings[0].length - 1;
    const cols = [];
    for (let k = 0; k < n0; k++) {
      let j = k / n0 * rad + (R() - 0.5) * 0.8;
      const col = [];
      for (let i = 0; i < Math.min(nr, nMax); i++) {
        j += (R() - 0.5) * 0.7;
        const jj = ((j % rad) + rad) % rad, j0 = Math.floor(jj), f = jj - j0;
        col.push(rings[i][j0].clone().lerp(rings[i][j0 + 1], f));
      }
      cols.push(col);
      for (let i = 0; i < col.length - 1; i++) if (R() > 0.12) fiss.push(...col[i].toArray(), ...col[i + 1].toArray());
    }
    for (let k = 0; k < cols.length; k++) {
      const a = cols[k], b = cols[(k + 1) % cols.length];
      for (let i = 1; i < a.length - 1; i++) if (R() < 0.33 + sh) fiss.push(...a[i].toArray(), ...b[Math.min(b.length - 1, i + (R() < 0.5 ? 0 : 1))].toArray());
    }
  };
  fissures(taperTube(smoothPath(trunkCtrl, 22), 0.72, 0.52, { radial: 28, lineOut: 1.02 }), 22, 23, 0.1);
  for (let k = 0; k < 8; k++) { const a = k / 8 * TAU + 0.2; lineA.push(Math.cos(a) * 0.74, 0.55, Math.sin(a) * 0.74, Math.cos(a) * 1.25, 0, Math.sin(a) * 1.25); }
  const fol = [0x6f8f4e, 0x55744a, 0x88a862, 0x4c6a43];
  const nL = 5;
  for (let i = 0; i < nL; i++) {
    let az = i / nL * TAU + 0.4 + (R() - 0.5) * 0.4;
    const len = 6.8 + R() * 1.8, ctrl = [top.clone().add(V(Math.cos(az) * 0.2, -0.1, Math.sin(az) * 0.2))];
    let p = ctrl[0].clone(), el = 0.75 + R() * 0.2;
    const twist = (R() < 0.5 ? -1 : 1) * (0.35 + R() * 0.3);
    for (let k = 1; k <= 5; k++) {
      az += twist * (k % 2 ? 1 : -0.6);
      el = lerp(el, 0.2 + (k === 2 ? 0.35 : 0), 0.45);
      const step = len / 5;
      p = p.clone().add(V(Math.cos(az) * Math.cos(el) * step, Math.sin(el) * step + (R() - 0.3) * 0.5, Math.sin(az) * Math.cos(el) * step));
      ctrl.push(p);
    }
    const pts = smoothPath(ctrl, 16);
    const lt = taperTube(pts, 0.36, 0.07, { radial: 10, ringEvery: 4, gens: 3 });
    lineA.push(...lt.ring, ...lt.gen);
    paint.add(new THREE.Mesh(lt.geo, i % 2 ? limbMat : corkMat));
    fissures(taperTube(pts.slice(0, 9), 0.36, 0.2, { radial: 14, lineOut: 1.03 }), 8, 9, 0);
    for (const s of [0.35, 0.6, 0.85]) {
      if (mobile && s === 0.6) continue;
      const q0 = pts[Math.round(s * 16)];
      let a2 = az + (R() - 0.5) * 2.2;
      const sc = [q0];
      let q = q0.clone();
      for (let k = 0; k < 4; k++) { a2 += (R() - 0.5) * 1.2; q = q.clone().add(V(Math.cos(a2) * 0.9, 0.12 + R() * 0.3, Math.sin(a2) * 0.9)); sc.push(q); }
      pushPath(fine, smoothPath(sc, 8));
      crownBlob(crown, q.clone().add(V(0, 0.6, 0)), 2.2 + R() * 0.7, fol[(i + Math.round(s * 4)) % 4], i * 9 + s * 7, 0.86, billboards);
    }
    crownBlob(crown, pts[16].clone().add(V(0, 0.8, 0)), 2.5 + R() * 0.5, fol[i % 4], i * 4.4, 0.85, billboards);
  }
  const nd = mobile ? 10 : 18;
  for (let k = 0; k < nd; k++) {
    const a = k * 2.39996, rr = Math.sqrt((k + 0.5) / nd);
    const x = Math.cos(a) * rr * 7.2, z = Math.sin(a) * rr * 7.2;
    const y = 6.6 + 3.6 * Math.sqrt(Math.max(0, 1 - rr * rr)) + (R() - 0.5) * 0.6;
    crownBlob(crown, V(x + 0.4, y, z + 0.2), 2.5 + R() * 0.8, fol[k % 4], 100 + k * 1.7, 0.8, billboards);
  }
  const L1 = lines(lineA, INKC, 0.95), L2 = lines(fine, INKC, 0.8), L3 = lines(fiss, 0x2c2119, 0.9);
  g.add(paint, crown, L1, L2, L3);
  const drip = dripLine(g, 0.4, 0.2, 8.6);
  return { g, lines: [L1, L2, L3, drip], crown, paint, H: 11, crownCentre: V(0.4, 8, 0.2), crownR: 7.5 };
}

// ---------- leaves (schematic outlines) ----------
const q2 = (a, c, b, n, out) => { for (let i = 1; i <= n; i++) { const t = i / n, u = 1 - t; out.push(new THREE.Vector2(u * u * a.x + 2 * u * t * c.x + t * t * b.x, u * u * a.y + 2 * u * t * c.y + t * t * b.y)); } };
const _leafCache = {};
/** Closed leaf outline (Vector2[]), base (0,-0.5), tip (0,0.5). Also returns lobe/tooth tips in .tips. */
export function leafOutline(kind = 'rubra') {
  if (_leafCache[kind]) return _leafCache[kind];
  const right = [], tips = [];
  const P = (x, y) => new THREE.Vector2(x, y);
  if (kind === 'rubra') {
    // 4 lobe pairs + 3-pointed terminal lobe, deep rounded sinuses, bristle-tipped
    const lobes = [[-0.3, 0.2], [-0.1, 0.3], [0.1, 0.33], [0.27, 0.26]];   // [y of lobe tip, x reach]
    let prev = P(0.035, -0.5);
    right.push(prev);
    const sinusY = [-0.38, -0.2, 0.0, 0.19, 0.33];
    const sinusX = [0.07, 0.1, 0.11, 0.1, 0.08];
    for (let k = 0; k < 4; k++) {
      const s = P(sinusX[k], sinusY[k]);
      q2(prev, P(prev.x + 0.02, (prev.y + s.y) / 2), s, 6, right);
      const tip = P(lobes[k][1], lobes[k][0] + 0.07);
      q2(s, P(s.x + 0.07, s.y + 0.02), tip, 6, right);
      tips.push(tip.clone());
      const s2 = P(sinusX[k + 1], sinusY[k + 1]);
      q2(tip, P(tip.x - 0.08, tip.y + 0.03), s2, 6, right);
      prev = s2;
    }
    const t1 = P(0.13, 0.43); q2(prev, P(0.12, 0.36), t1, 5, right); tips.push(t1.clone());
    const s3 = P(0.05, 0.42); q2(t1, P(0.08, 0.41), s3, 4, right);
    const tip = P(0, 0.5); q2(s3, P(0.03, 0.46), tip, 4, right); tips.push(tip.clone());
  } else {
    // cork oak: small ovate-oblong leaf with ~6 spiny teeth per side
    const n = 60;
    for (let i = 0; i <= n; i++) {
      const u = i / n, y = -0.5 + u;
      let w = 0.29 * Math.pow(Math.sin(Math.PI * Math.pow(u, 0.85)), 0.75);
      const ph = (u * 6.5) % 1;
      const tooth = u > 0.18 && u < 0.92 ? Math.max(0, 1 - Math.abs(ph - 0.85) / 0.15) : 0;
      w *= 1 + 0.15 * Math.pow(tooth, 2);
      const p = P(w, y);
      right.push(p);
      if (tooth > 0.95) tips.push(p.clone());
    }
  }
  const out = [...right, ...right.slice(0, -1).reverse().map(p => P(-p.x, p.y))];
  const mirrored = tips.filter(p => p.x > 0.001).map(p => P(-p.x, p.y));
  out.tips = [...tips, ...mirrored];
  _leafCache[kind] = out;
  return out;
}

/** Painted leaf blade + ink outline, midrib, veins and petiole, in local XY. */
export function buildLeaf(kind = 'rubra', { color = kind === 'rubra' ? INK.leaf : 0x7d9a5a, ink = INKC, paintOpacity = 0.9 } = {}) {
  const ol = leafOutline(kind);
  const g = new THREE.Group();
  const shape = new THREE.Shape(ol);
  const geo = new THREE.ShapeGeometry(shape, 4);
  // normalise uv to 0..1 over the leaf box so the watercolour edge darkening works
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) + 0.4) / 0.8, uv.getY(i) + 0.5);
  const fill = new THREE.Mesh(geo, paintMat(color, { opacity: paintOpacity, scale: 9, edge: 0.6 }));
  g.add(fill);
  const a = [];
  pushPath(a, [...ol, ol[0]].map(p => V(p.x, p.y, 0)));
  const v = [];
  v.push(0, -0.62, 0, 0, 0.48, 0);                                      // petiole + midrib
  for (const tp of ol.tips) {
    if (Math.abs(tp.x) < 0.01) continue;
    const y0 = tp.y - (kind === 'rubra' ? 0.12 : 0.1);
    pushPath(v, smoothPath([V(0, y0, 0), V(tp.x * 0.5, (y0 + tp.y) / 2 + 0.01, 0), V(tp.x * 0.93, tp.y - 0.005, 0)], 6));
    if (kind === 'rubra') { const d = new THREE.Vector2(tp.x, tp.y - y0).normalize(); a.push(tp.x, tp.y, 0, tp.x + d.x * 0.03, tp.y + d.y * 0.03, 0); }   // bristle
  }
  const outline = lines(a, ink, 1), veins = lines(v, ink, 0.6);
  g.add(outline, veins);
  return { g, fill, lines: [outline, veins] };
}

// ---------- nucleus (shared hand-over picture between oaks.js and genomes.js) ----------
export function buildNucleus({ seed = 36, mobile = false } = {}) {
  const R = rng(seed * 7919 + 13);
  const g = new THREE.Group();
  const glow = blob(1.25, INK.nucleus, { seed: seed * 0.37, opacity: 0.55 });
  glow.position.z = -0.001;
  const env = [], pores = [], nuc = [], chrom = [], chromPaths = [];
  for (const k of [1, 0.93]) { const r = []; for (let i = 0; i <= 96; i++) { const a = i / 96 * TAU; r.push(V(Math.cos(a) * k, Math.sin(a) * k, 0)); } pushPath(env, r); }
  for (let i = 0; i < 22; i++) { const a = i / 22 * TAU + R() * 0.1; pores.push(Math.cos(a) * 0.9, Math.sin(a) * 0.9, 0, Math.cos(a) * 1.03, Math.sin(a) * 1.03, 0); }
  const nx = -0.28 + R() * 0.2, ny = 0.18 + R() * 0.15;
  const ring = []; for (let i = 0; i <= 40; i++) { const a = i / 40 * TAU; ring.push(V(nx + Math.cos(a) * 0.2, ny + Math.sin(a) * 0.17, 0)); } pushPath(nuc, ring);
  const nT = mobile ? 7 : 10;
  for (let s = 0; s < nT; s++) {
    let x = (R() - 0.5) * 1.1, y = (R() - 0.5) * 1.1, an = R() * TAU;
    const path = [V(x, y, 0)];
    for (let i = 0; i < 46; i++) {
      an += (R() - 0.5) * 1.5;
      let px = x + Math.cos(an) * 0.055, py = y + Math.sin(an) * 0.055;
      if (Math.hypot(px, py) > 0.82 || Math.hypot(px - nx, py - ny) < 0.22) { an += Math.PI * (0.6 + R() * 0.4); px = x; py = y; continue; }
      x = px; y = py; path.push(V(x, y, 0));
    }
    chromPaths.push(path);
    pushPath(chrom, path);
  }
  const envL = lines(env, 0xc9b6ec, 1), poreL = lines(pores, 0xc9b6ec, 0.7), nucL = lines(nuc, 0x9f8bd0, 0.9), chromL = lines(chrom, 0xe3a35c, 0.95);
  const nf = blob(0.22, 0x7b66b0, { seed: seed + 1, opacity: 0.8 }); nf.position.set(nx, ny, -0.0005);
  g.add(glow, nf, envL, poreL, nucL, chromL);
  return { g, glow, nucleolusFill: nf, env: envL, pores: poreL, nucleolus: nucL, chrom: chromL, chromPaths };
}

/** Screen pixels of the two nuclei at the oaks -> genomes hand-over. */
export function nucleiLayout(w, h, mobile, bandY = 0.3) {
  if (mobile || w < 760) {
    const cy = bandY * h, sep = 0.48 * w, r = Math.min(0.17 * w, 0.1 * h);
    return { left: [0.5 * w - sep / 2, cy], right: [0.5 * w + sep / 2, cy], r };
  }
  const cx = 0.35 * w, cy = 0.53 * h, sep = Math.min(0.27 * w, 0.62 * h), r = Math.min(0.08 * w, 0.14 * h);
  return { left: [cx - sep / 2, cy], right: [cx + sep / 2, cy], r };
}

/** Phones: centre (0..1) of the band above the text panel when the panel is at its tallest (42vh, 14 px from the bottom). */
export function handoffBandY(h) { return (58 + (h - 14 - 0.42 * h)) / 2 / h; }

/** Camera-space point at depth `dist` that lands on screen pixel (px, py) for a camera with vertical fov `fov` (deg). */
export function pxToCam(px, py, w, h, fov, dist, ox = 0, oy = 0) {
  const u = 2 * dist * Math.tan(THREE.MathUtils.degToRad(fov) / 2) / h;
  return V((px + ox - w / 2) * u, (h / 2 - (py + oy)) * u, -dist);
}
