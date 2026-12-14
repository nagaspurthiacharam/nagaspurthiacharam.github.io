// Shared nursery layout + line-drawing builders for the city, nursery and drone sheets.
// Everything is deterministic (rng), so the same 120 pots, the same pines and the same TC27
// appear in all three sheets. Plan coordinates in metres, bed centred on the origin, north = -Z.
import * as THREE from 'three';
import { PAL } from '../palette.js';
import { rng, lineMat } from '../cad.js';
import { paintMat, blob, INK } from '../paint.js';

export const SX = 0.6;          // pot spacing along a row (schematic)
export const SZ = 0.8;          // row spacing (schematic)
export const COLS = 30, ROWS = 4, BLOCK_COLS = 5, BLOCK_GAP = 0.35;   // real trial: 30 rows x 4 columns = 120
export const POT_H = 0.28, POT_R = 0.16, POT_RB = 0.12;
export const CULTIVARS = ["'Seiryu'", "'Tsukasa Silhouette'"];
export const CULT_COL = [PAL.label, 0xf2ede2];   // cream (not PAL.line) so inkLines() leaves the pots readable        // orange = Seiryu, white = Tsukasa Silhouette

let cached = null;
export function nurseryLayout() {
  if (cached) return cached;
  const r = rng(2027);
  const nBlocks = COLS / BLOCK_COLS;
  const bedW = (COLS - 1) * SX + (nBlocks - 1) * BLOCK_GAP;
  const bedD = (ROWS - 1) * SZ;
  const pots = [];
  const blocks = [];
  for (let b = 0; b < nBlocks; b++) {
    // 4 treatment combinations x 5 replicates, shuffled inside each block (RCBD)
    const combos = [];
    for (let k = 0; k < BLOCK_COLS * ROWS; k++) combos.push(k % 4);
    for (let i = combos.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [combos[i], combos[j]] = [combos[j], combos[i]]; }
    const x0 = -bedW / 2 + b * (BLOCK_COLS * SX + BLOCK_GAP);
    blocks.push({ x0: x0 - SX * 0.5, x1: x0 + (BLOCK_COLS - 1) * SX + SX * 0.5, z0: -bedD / 2 - SZ * 0.5, z1: bedD / 2 + SZ * 0.5 });
    let k = 0;
    for (let c = 0; c < BLOCK_COLS; c++) for (let row = 0; row < ROWS; row++) {
      const combo = combos[k++];
      pots.push({ x: x0 + c * SX, z: -bedD / 2 + row * SZ, row, block: b, cultivar: combo >> 1, biochar: (combo & 1) === 1 });
    }
  }
  // ids: cultivar letter + treatment letter + running number, counted row by row (north to south, west to east)
  const order = pots.map((p, i) => i).sort((a, b) => (pots[a].row - pots[b].row) || (pots[a].x - pots[b].x));
  const counters = {};
  for (const i of order) {
    const p = pots[i];
    const key = (p.cultivar ? 'T' : 'S') + (p.biochar ? 'B' : 'C');
    counters[key] = (counters[key] || 0) + 1;
    p.id = key + counters[key];
  }
  const tc27 = pots.findIndex(p => p.id === 'TC27');
  // sapling shapes (deterministic per pot)
  for (const p of pots) {
    p.h = 0.75 + r() * 0.45; p.lean = (r() - 0.5) * 0.08; p.leanA = r() * Math.PI * 2; p.seed = Math.floor(r() * 1e6);
  }
  // weed mat
  const mat = { x0: -bedW / 2 - 1.3, x1: bedW / 2 + 1.3, z0: -bedD / 2 - 1.1, z1: bedD / 2 + 1.1 };
  // pines around the bed (rejection sampling, kept off the mat and off the legend corner)
  const pines = [];
  const pr = rng(77);
  let guard = 0;
  while (pines.length < 30 && guard++ < 5000) {
    const x = (pr() - 0.5) * 40, z = (pr() - 0.5) * 28;
    const R = 1.2 + pr() * 0.9;
    if (x > mat.x0 - R - 1.2 && x < mat.x1 + R + 1.2 && z > mat.z0 - R - 1.4 && z < mat.z1 + R + 1.4) continue;
    if (x > mat.x0 - R - 1 && x < mat.x0 + 15.5 + R && z > mat.z1 && z < mat.z1 + 6.4 + R) continue;   // legend strip
    if (pines.some(q => Math.hypot(q.x - x, q.z - z) < q.R + R + 0.6)) continue;
    pines.push({ x, z, R, h: 9 + pr() * 6, seed: Math.floor(pr() * 1e6) });
  }
  // background forest (3D views only), a loose ring beyond the drawn extent
  const forest = [], fr = rng(909);
  guard = 0;
  while (forest.length < 90 && guard++ < 8000) {
    const a = fr() * Math.PI * 2, d = 21 + Math.pow(fr(), 0.7) * 45;
    const x = Math.cos(a) * d * 1.2, z = Math.sin(a) * d;
    if (Math.abs(x) < 21 && Math.abs(z) < 15) continue;
    const R = 1.3 + fr() * 1.0;
    if (forest.some(q => Math.hypot(q.x - x, q.z - z) < q.R + R + 1.2)) continue;
    forest.push({ x, z, R, h: 11 + fr() * 7, seed: Math.floor(fr() * 1e6) });
  }
  cached = { forest, pots, blocks, tc27, bedW, bedD, mat, pines, rows: ROWS, extent: { w: 40, d: 28 } };
  return cached;
}

// ---------- flat-array drawing helpers (merged LineSegments keep draw calls low) ----------
export function pushCircle(a, x, y, z, r, n = 16) {
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * Math.PI * 2, a1 = ((i + 1) / n) * Math.PI * 2;
    a.push(x + Math.cos(a0) * r, y, z + Math.sin(a0) * r, x + Math.cos(a1) * r, y, z + Math.sin(a1) * r);
  }
}
export function pushRect(a, x0, z0, x1, z1, y = 0) {
  a.push(x0, y, z0, x1, y, z0, x1, y, z0, x1, y, z1, x1, y, z1, x0, y, z1, x0, y, z1, x0, y, z0);
}
/** 45 degree hatch clipped to an axis-aligned rectangle. */
export function pushHatch(a, x0, z0, x1, z1, sp, y = 0, dir = 1) {
  const w = x1 - x0, d = z1 - z0;
  for (let c = sp * 0.5; c < w + d; c += sp) {
    // line u + v = c in local coords (u along x, v along z), clipped
    const u1 = Math.max(0, c - d), u2 = Math.min(w, c);
    if (u2 - u1 < 1e-6) continue;
    if (dir > 0) a.push(x0 + u1, y, z0 + (c - u1), x0 + u2, y, z0 + (c - u2));
    else a.push(x1 - u1, y, z0 + (c - u1), x1 - u2, y, z0 + (c - u2));
  }
}
/** CAD deciduous tree symbol: circle with cross-hair centre. */
export function pushTreePlan(a, x, z, r, y = 0, n = 14) {
  pushCircle(a, x, y, z, r, n);
  const c = r * 0.35;
  a.push(x - c, y, z, x + c, y, z, x, y, z - c, x, y, z + c);
}
/** CAD conifer symbol: circle, spiky star ring, cross-hair centre. */
export function pushPinePlan(a, x, z, r, y = 0, seed = 1) {
  pushCircle(a, x, y, z, r, 28);
  const n = 13, rot = (seed % 100) / 100;
  let px, pz;
  for (let i = 0; i <= n * 2; i++) {
    const ang = (i / (n * 2) + rot / n) * Math.PI * 2, rr = r * (i % 2 ? 0.55 : 0.9);
    const qx = x + Math.cos(ang) * rr, qz = z + Math.sin(ang) * rr;
    if (i > 0) a.push(px, y, pz, qx, y, qz);
    px = qx; pz = qz;
  }
  const c = r * 0.22;
  a.push(x - c, y, z, x + c, y, z, x, y, z - c, x, y, z + c);
}
/** Line-drawn 3D pine: trunk and stacked crown tiers. */
export function pushPine3D(a, p) {
  const { x, z, R, h } = p;
  const r = rng(p.seed);
  a.push(x, 0, z, x, h, z);
  const tiers = 4, y0 = h * 0.38;
  for (let k = 0; k < tiers; k++) {
    const yb = y0 + (h - y0) * (k / tiers) * 0.92, rr = R * (1 - k * 0.2) * (0.92 + r() * 0.16);
    const apex = Math.min(h, yb + (h - y0) * 0.42);
    const n = 16, rot = r() * 6;
    for (let i = 0; i < n; i++) {
      const a0 = rot + (i / n) * Math.PI * 2, a1 = rot + ((i + 1) / n) * Math.PI * 2;
      const j0 = 1 + (i % 2 ? -0.12 : 0.05), j1 = 1 + ((i + 1) % 2 ? -0.12 : 0.05);
      a.push(x + Math.cos(a0) * rr * j0, yb - (i % 2) * 0.15, z + Math.sin(a0) * rr * j0,
             x + Math.cos(a1) * rr * j1, yb - ((i + 1) % 2) * 0.15, z + Math.sin(a1) * rr * j1);
      if (i % 2 === 0) a.push(x + Math.cos(a0) * rr * j0, yb, z + Math.sin(a0) * rr * j0, x, apex, z);
    }
  }
}
/** Tapered pot outline (bottom ring, top ring, 4 side lines). */
export function pushPot3D(a, x, z, n = 14) {
  pushCircle(a, x, 0, z, POT_RB, n);
  pushCircle(a, x, POT_H, z, POT_R, n);
  pushCircle(a, x, POT_H - 0.03, z, POT_R * 0.93, n);       // rim
  for (let i = 0; i < 4; i++) {
    const ang = Math.PI / 4 + i * Math.PI / 2;
    a.push(x + Math.cos(ang) * POT_RB, 0, z + Math.sin(ang) * POT_RB, x + Math.cos(ang) * POT_R, POT_H, z + Math.sin(ang) * POT_R);
  }
}
/** Stick-figure Acer palmatum sapling: trunk, a few branches, tiny palmate leaf marks. */
export function pushSapling(a, p, leaves = true) {
  const r = rng(p.seed);
  const bx = p.x, bz = p.z, y0 = POT_H - 0.02;
  const lx = Math.cos(p.leanA) * p.lean, lz = Math.sin(p.leanA) * p.lean;
  const top = [bx + lx * p.h, y0 + p.h, bz + lz * p.h];
  a.push(bx, y0, bz, ...top);
  const nb = 4 + Math.floor(r() * 3);
  const tips = [top];
  for (let i = 0; i < nb; i++) {
    const f = 0.42 + 0.5 * (i / nb) + r() * 0.06;
    const sx = bx + lx * p.h * f, sy = y0 + p.h * f, sz = bz + lz * p.h * f;
    const ang = i * 2.39996 + r() * 0.6, L = 0.12 + r() * 0.2 * (1 - f * 0.5), up = 0.55 + r() * 0.5;
    const ex = sx + Math.cos(ang) * L, ey = sy + L * up, ez = sz + Math.sin(ang) * L;
    a.push(sx, sy, sz, ex, ey, ez);
    if (r() < 0.6) { // small fork
      const fx = (sx + ex) / 2, fy = (sy + ey) / 2, fz = (sz + ez) / 2, a2 = ang + 0.8;
      const t2 = [fx + Math.cos(a2) * L * 0.45, fy + L * 0.4, fz + Math.sin(a2) * L * 0.45];
      a.push(fx, fy, fz, ...t2); tips.push(t2);
    }
    tips.push([ex, ey, ez]);
  }
  if (!leaves) return;
  for (const [x, y, z] of tips) {   // 5-lobed palmate mark
    for (let k = 0; k < 5; k++) {
      const ang = -Math.PI / 2 + (k - 2) * 0.62, L = 0.045;
      a.push(x, y, z, x + Math.cos(ang + p.leanA) * L * 0.6, y + Math.abs(Math.sin(ang)) * L * 0.7 + 0.01, z + Math.sin(ang + p.leanA) * L * 0.6);
    }
  }
}

export function segsFrom(flat, color, opacity = 1) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(flat, 3));
  return new THREE.LineSegments(g, lineMat(color, opacity));
}
export function dashedSegs(flat, color, dash, gap, opacity = 1) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(flat, 3));
  const l = new THREE.LineSegments(g, new THREE.LineDashedMaterial({ color, dashSize: dash, gapSize: gap, transparent: true, opacity }));
  l.computeLineDistances();
  return l;
}

/** Ground drawing of the nursery shared by nursery + drone sheets: weed mat, drip lines, plan pots. */
export function buildNurseryGround(L, { opacity = 1 } = {}) {
  const out = {};
  // weed mat: dark fill + woven cross hatch + outline
  const { mat } = L;
  const fill = new THREE.Mesh(new THREE.PlaneGeometry(mat.x1 - mat.x0, mat.z1 - mat.z0),
    new THREE.MeshBasicMaterial({ color: 0x12171c, transparent: true, opacity: 0.75 * opacity, depthWrite: false }));
  fill.rotation.x = -Math.PI / 2; fill.position.set((mat.x0 + mat.x1) / 2, -0.004, (mat.z0 + mat.z1) / 2);
  out.matFill = fill;
  const mh = [];
  pushHatch(mh, mat.x0, mat.z0, mat.x1, mat.z1, 0.35, 0, 1);
  pushHatch(mh, mat.x0, mat.z0, mat.x1, mat.z1, 0.35, 0, -1);
  out.matHatch = segsFrom(mh, PAL.muted, 0.16 * opacity);
  const mo = []; pushRect(mo, mat.x0, mat.z0, mat.x1, mat.z1);
  pushRect(mo, mat.x0 + 0.08, mat.z0 + 0.08, mat.x1 - 0.08, mat.z1 - 0.08);
  out.matLine = segsFrom(mo, PAL.muted, opacity);
  // drip lines: one per row + header main on the west end, emitter ticks at pots
  const drip = [], ticks = [];
  const xW = mat.x0 + 0.45, xE = L.bedW / 2 + 0.5;
  for (let row = 0; row < L.rows; row++) {
    const z = -L.bedD / 2 + row * SZ + 0.2;
    drip.push(xW, 0.01, z, xE, 0.01, z);
  }
  drip.push(xW, 0.01, -L.bedD / 2 + 0.2, xW, 0.01, L.bedD / 2 + 0.2);
  drip.push(xW, 0.01, L.bedD / 2 + 0.2, xW, 0.01, mat.z1 + 0.6);        // supply
  for (const p of L.pots) {
    const z = p.z + 0.2;
    ticks.push(p.x, 0.01, z, p.x, 0.01, p.z + POT_R * 0.6);          // emitter stake to pot
    ticks.push(p.x - 0.05, 0.01, z - 0.05, p.x + 0.05, 0.01, z + 0.05);
  }
  out.drip = segsFrom(drip, PAL.window, opacity);
  out.ticks = segsFrom(ticks, PAL.window, 0.8 * opacity);
  return out;
}

/** Plan pot symbols: rings for every pot (colour = cultivar), filled discs for biochar pots. */
export function buildPotSymbols(L) {
  const g = new THREE.Group();
  const rings = [[], []];
  const order = L.pots.map((p, i) => i).sort((a, b) => (L.pots[a].x + L.pots[a].z * 0.6) - (L.pots[b].x + L.pots[b].z * 0.6));
  for (const i of order) { const p = L.pots[i]; pushCircle(rings[p.cultivar], p.x, 0.02, p.z, POT_R, 18); }
  const ringObjs = rings.map((a, k) => segsFrom(a, CULT_COL[k]));
  ringObjs.forEach(o => g.add(o));
  const disc = new THREE.CircleGeometry(POT_R * 0.78, 18).rotateX(-Math.PI / 2);
  const discs = [0, 1].map(k => {
    const list = L.pots.filter(p => p.biochar && p.cultivar === k);
    const m = new THREE.InstancedMesh(disc, new THREE.MeshBasicMaterial({ color: CULT_COL[k], transparent: true, opacity: 0.9, depthWrite: false }), list.length);
    const M = new THREE.Matrix4();
    list.forEach((p, i) => { M.makeTranslation(p.x, 0.015, p.z); m.setMatrixAt(i, M); });
    g.add(m);
    return m;
  });
  return { group: g, rings: ringObjs, discs };
}

/** 3D pots + saplings, drawn pot by pot (west to east) so reveal() sweeps across the bed. */
export function buildPots3D(L, { leaves = true, skip = -1 } = {}) {
  const pots = [[], []], sap = [];
  const order = L.pots.map((p, i) => i).sort((a, b) => L.pots[a].x - L.pots[b].x || L.pots[a].z - L.pots[b].z);
  for (const i of order) {
    if (i === skip) continue;
    const p = L.pots[i];
    pushPot3D(pots[p.cultivar], p.x, p.z);
    pushSapling(sap, p, leaves);
  }
  const g = new THREE.Group();
  const potObjs = pots.map((a, k) => segsFrom(a, CULT_COL[k], k ? 0.85 : 1));
  potObjs.forEach(o => g.add(o));
  const sapObj = segsFrom(sap, PAL.plant);
  g.add(sapObj);
  return { group: g, pots: potObjs, saplings: sapObj };
}

// ---------- framing: keep the subject in the free area left of the text panel ----------
export function frameCam(cam, ctx, fx = 0.42, fy = 0.5) {
  const w = ctx.width || innerWidth, h = ctx.height || innerHeight;
  const mobile = ctx.mobile || w < 760;
  if (mobile) { fx = 0.5; fy = 0.33; }
  cam.aspect = w / h;
  cam.setViewOffset(w, h, (0.5 - fx) * w, (0.5 - fy) * h, w, h);
  cam.updateMatrixWorld();
}
const _v = new THREE.Vector3();
export function screenOf(cam, x, y, z) {
  _v.set(x, y, z).project(cam);
  return [Math.min(0.98, Math.max(0.02, (_v.x + 1) / 2)), Math.min(0.98, Math.max(0.02, (1 - _v.y) / 2))];
}

// ---------- paint layer shared by nursery + drone (style C) ----------
/** Merge several (indexed or not) geometries with position+uv into one non-indexed geometry. */
function merge(geos) {
  const pos = [], uv = [];
  for (const g0 of geos) {
    const g = g0.index ? g0.toNonIndexed() : g0;
    pos.push(...g.attributes.position.array); uv.push(...g.attributes.uv.array);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return g;
}
export function linesOnTop(root) {
  root.traverse(o => { if (o.isLine || o.isLineSegments) { o.renderOrder = 2; o.material.transparent = true; } });
}

export function buildPaintLayer(L, { mob = false, pineFilter = () => true } = {}) {
    const crowns = [], pineBlobs = [];
    const paintG = new THREE.Group();
    const groundP = new THREE.Mesh(new THREE.PlaneGeometry(160, 160).rotateX(-Math.PI / 2), paintMat(0xc4ad80, { edge: 0, scale: 1.1, opacity: 0.95 }));
    groundP.position.y = -0.03; groundP.renderOrder = -3; paintG.add(groundP);   // flat washes draw first (no depth write)
    const matP = new THREE.Mesh(new THREE.PlaneGeometry(L.mat.x1 - L.mat.x0, L.mat.z1 - L.mat.z0).rotateX(-Math.PI / 2), paintMat(INK.mat, { edge: 0.6, scale: 2.5, opacity: 0.92 }));
    matP.position.set((L.mat.x0 + L.mat.x1) / 2, -0.01, (L.mat.z0 + L.mat.z1) / 2); matP.renderOrder = -2; paintG.add(matP);
    // pine needle shadows on the ground (flat washes)
    for (const p of L.pines) {
      const b = blob(p.R * 1.25, INK.pine, { seed: p.seed % 91, opacity: 0.22 }); b.rotation.x = -Math.PI / 2; b.position.set(p.x + 0.8, -0.02, p.z + 0.6); b.renderOrder = -2; paintG.add(b);
    }
    // painted pots + soil tops (rise with the 3D pots)
    const potPaint = new THREE.Group();
    const potG = [], soilG = [], charG = [];
    for (const p of L.pots) {
      potG.push(new THREE.CylinderGeometry(POT_R * 0.97, POT_RB * 0.97, POT_H, 14, 1, true).translate(p.x, POT_H / 2, p.z));
      (p.biochar ? charG : soilG).push(new THREE.CircleGeometry(POT_R * 0.9, 14).rotateX(-Math.PI / 2).translate(p.x, POT_H - 0.03, p.z));
    }
    potPaint.add(new THREE.Mesh(merge(potG), paintMat(INK.pot, { edge: 0.3, scale: 6, opacity: 0.95 })));
    potPaint.add(new THREE.Mesh(merge(soilG), paintMat(INK.soil, { edge: 0.2, scale: 9 })));
    potPaint.add(new THREE.Mesh(merge(charG), paintMat(INK.char, { edge: 0.2, scale: 9 })));
    // sapling crowns (billboards, a few shared materials)
    const cMats = [INK.leaf, INK.leafLight, INK.leafDark, INK.leaf, INK.leafLight, INK.leaf].map((c, i) => blob(1, c, { seed: i * 13.7 + 3, opacity: 0.62 }).material);
    const quad = new THREE.PlaneGeometry(2, 2);
    for (const p of L.pots) {
      const lx = Math.cos(p.leanA) * p.lean * p.h, lz = Math.sin(p.leanA) * p.lean * p.h;
      const n = mob ? 1 : 2;
      for (let k = 0; k < n; k++) {
        const m = new THREE.Mesh(quad, cMats[(p.seed + k * 3) % cMats.length]);
        const r = 0.12 + ((p.seed >> (k * 3)) % 7) * 0.012;
        m.userData = { x: p.x + lx * 0.9 + (k ? 0.06 : -0.04), y: POT_H + p.h * (k ? 0.88 : 0.72), z: p.z + lz * 0.9 + (k ? -0.03 : 0.04), r };
        m.scale.setScalar(r);
        crowns.push(m); paintG.add(m);
      }
    }
    // pine crowns
    const pMats = [INK.pine, INK.leafDark, INK.pine, 0x355e43].map((c, i) => blob(1, c, { seed: i * 7.1 + 1, opacity: 0.85 }).material);
    for (const p of [...L.pines, ...L.forest]) {
      if (!pineFilter(p)) continue;
      const y0 = p.h * 0.38;
      const nk = mob ? 2 : 3;
      for (let k = 0; k < nk; k++) {
        const m = new THREE.Mesh(quad, pMats[(p.seed + k) % pMats.length]);
        const y = y0 + (p.h - y0) * (0.14 + k * 0.72 / nk), r = p.R * (1.08 - k * 0.6 / nk);
        m.position.set(p.x, y, p.z); m.scale.setScalar(r);
        pineBlobs.push(m); paintG.add(m);
      }
    }

    return { group: paintG, potPaint, crowns, pineBlobs };
}
