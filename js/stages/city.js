// Opening hero: a line-drawn city drafts itself on the CAD grid while the quadcopter flies over it.
// The camera rides just behind the drone (a gentle oblique), the drone's survey frustum sweeps the streets,
// and the flight heads for the tree-nursery block among pines. Composed right of centre while the hero text is up.
import * as THREE from 'three';
import { PAL } from '../palette.js';
import { blob, setPaint, INK } from '../paint.js';
import { makeScene, makeCamera, grid, reveal, seg, ease, lerp, clamp, rng, flatLabel, label } from '../cad.js';
import {
  nurseryLayout, pushCircle, pushRect, pushHatch, pushTreePlan, pushPinePlan, pushPine3D, segsFrom, dashedSegs, screenOf, buildPots3D,
} from './_nursery_layout.js';
import { buildDrone, buildFrustum, chasePose, lerpPose, HANDOFF, frameAt, freeBandY } from './_drone_model.js';

const IDLE0 = +(new URLSearchParams(location.search).get('idle') || 0);   // test hook: pretend the page idled this long
let cam, scene, paintG, objs = {}, NB, L, labels = [], drone, frus, track, trackN = 0, target, idle = IDLE0;
let S, C1, C2, E, BED, veil;                          // flight path (cubic Bezier), world coordinates
const HERO = { back: 4.6, side: -1.4, up: 2.5, ahead: 60, down: 27, lookSide: 3 };
const HERO_M = { back: 7.5, side: -0.8, up: 4.3, ahead: 60, down: 27, lookSide: 0.5 };   // phones: smaller drone, low in the frame
const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), hd = new THREE.Vector3();

function pushRoundRect(a, x0, z0, x1, z1, rad, n = 4, y = 0) {
  rad = Math.min(rad, (x1 - x0) / 2, (z1 - z0) / 2);
  const corners = [[x1 - rad, z0 + rad, -Math.PI / 2], [x1 - rad, z1 - rad, 0], [x0 + rad, z1 - rad, Math.PI / 2], [x0 + rad, z0 + rad, Math.PI]];
  const pts = [];
  for (const [cx, cz, a0] of corners) for (let i = 0; i <= n; i++) {
    const ang = a0 + (i / n) * Math.PI / 2; pts.push([cx + Math.cos(ang) * rad, cz + Math.sin(ang) * rad]);
  }
  for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; a.push(p[0], y, p[1], q[0], y, q[1]); }
}
function smoothClosed(a, ctrl, y = 0, steps = 10) {  // Catmull-Rom closed curve into segments
  const n = ctrl.length, pts = [];
  for (let i = 0; i < n; i++) {
    const p0 = ctrl[(i - 1 + n) % n], p1 = ctrl[i], p2 = ctrl[(i + 1) % n], p3 = ctrl[(i + 2) % n];
    for (let s = 0; s < steps; s++) {
      const t = s / steps, t2 = t * t, t3 = t2 * t;
      const f = (k) => 0.5 * ((2 * p1[k]) + (-p0[k] + p2[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t2 + (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * t3);
      pts.push([f(0), f(1)]);
    }
  }
  for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; a.push(p[0], y, p[1], q[0], y, q[1]); }
}
// cruise altitude, then a long descent into the hand-off point above the nursery
const altAt = u => lerp(S.y, E.y, ease.inOut(seg(u, 0.5, 1)));
function bez(u, out) {
  const q = 1 - u;
  out.set(0, 0, 0).addScaledVector(S, q * q * q).addScaledVector(C1, 3 * q * q * u).addScaledVector(C2, 3 * q * u * u).addScaledVector(E, u * u * u);
  out.y = altAt(u);
  return out;
}
function bezD(u, out) {
  const q = 1 - u;
  return out.set(0, 0, 0).addScaledVector(C1.clone().sub(S), 3 * q * q).addScaledVector(C2.clone().sub(C1), 6 * q * u).addScaledVector(E.clone().sub(C2), 3 * u * u);
}
// flight progress along the path; moving from the first scroll, settled at the nursery by t = 0.84
const progress = t => { const x = seg(t, 0, 0.84); return 0.4 * x + 0.6 * ease.inOut(x); };

export default {
  async build(ctx) {
    scene = makeScene();
    scene.fog = new THREE.Fog(PAL.bg, 150, 1100);
    paintG = new THREE.Group(); scene.add(paintG);
    const addWash = (x, z, R, col, seed, op = 0.5) => {
      const b = blob(R, col, { seed, opacity: op }); b.rotation.x = -Math.PI / 2; b.position.set(x, -0.1, z); paintG.add(b);
    };
    const mob = ctx.mobile;
    const r = rng(101);
    L = nurseryLayout();
    const G = grid(4000, 20, 5, -0.5); scene.add(G); objs.grid = G;

    // ---- street network ----
    const xs = [], zs = [];
    for (let x = -1000; x < 1000; x += 88 + r() * 52) xs.push(x);
    for (let z = -700; z < 700; z += 74 + r() * 40) zs.push(z);
    const avX = xs.reduce((b, x, i) => Math.abs(x - 190) < Math.abs(xs[b] - 190) ? i : b, 0);
    const avZ = zs.reduce((b, z, i) => Math.abs(z + 150) < Math.abs(zs[b] + 150) ? i : b, 0);
    const hwX = xs.map((_, i) => i === avX ? 13 : 7.5), hwZ = zs.map((_, i) => i === avZ ? 13 : 7.5);

    let best = null;
    for (let i = 0; i < xs.length - 1; i++) for (let j = 0; j < zs.length - 1; j++) {
      const cx = (xs[i] + xs[i + 1]) / 2, cz = (zs[j] + zs[j + 1]) / 2;
      if (Math.hypot(cx + 120, cz - 60) > 220) continue;
      const area = (xs[i + 1] - xs[i]) * (zs[j + 1] - zs[j]);
      if (!best || area > best.area) best = { i, j, area };
    }
    const NI = best.i, NJ = best.j;
    const PI_ = NI + 1, PJ = NJ + 1;                       // park: the next block along the flight, south-east of the nursery
    const nk = { x0: xs[NI] + hwX[NI], x1: xs[NI + 1] - hwX[NI + 1], z0: zs[NJ] + hwZ[NJ], z1: zs[NJ + 1] - hwZ[NJ + 1] };
    NB = new THREE.Vector3(lerp(nk.x0, nk.x1, 0.42), 0, lerp(nk.z0, nk.z1, 0.55));

    // flight path: from the south-east, over the city, curving in to the hand-off point above the nursery
    E = NB.clone().add(HANDOFF.pos);
    { const lk = new THREE.Vector3(); chasePose(E, HANDOFF.heading, HANDOFF.cam, new THREE.Vector3(), lk); BED = lk; }   // where the hand-off view looks
    S = E.clone().add(new THREE.Vector3(470, 0, 330)); S.y = 118;
    C1 = S.clone().add(new THREE.Vector3(-190, -4, -40));
    C2 = E.clone().addScaledVector(HANDOFF.heading, -190);
    const S0 = new THREE.Vector3(S.x, 0, S.z);             // drafting radiates from under the drone's start
    const dS = (x, z) => Math.hypot(x - S0.x, z - S0.z) * 0.6 + Math.hypot(x - NB.x, z - NB.z) * 0.4;

    const cl = [], med = [], kerbL = [], trees = [], blds = [];
    const x0w = xs[0], x1w = xs[xs.length - 1], z0w = zs[0], z1w = zs[zs.length - 1];
    // road centre lines are cut into 60 m pieces so they can draft outward from the drone
    const clPieces = [];
    const addLine = (arr, ax, az, bx, bz) => {
      const len = Math.hypot(bx - ax, bz - az), n = Math.ceil(len / 60);
      for (let s = 0; s < n; s++) {
        const f0 = s / n, f1 = (s + 1) / n, x0 = lerp(ax, bx, f0), z0 = lerp(az, bz, f0), x1 = lerp(ax, bx, f1), z1 = lerp(az, bz, f1);
        arr.push({ d: dS((x0 + x1) / 2, (z0 + z1) / 2), p: [x0, 0, z0, x1, 0, z1] });
      }
    };
    const medPieces = [];
    xs.forEach((x, i) => { if (i === avX) { addLine(medPieces, x - 1.5, z0w, x - 1.5, z1w); addLine(medPieces, x + 1.5, z0w, x + 1.5, z1w); } else addLine(clPieces, x, z0w, x, z1w); });
    zs.forEach((z, j) => { if (j === avZ) { addLine(medPieces, x0w, z - 1.5, x1w, z - 1.5); addLine(medPieces, x0w, z + 1.5, x1w, z + 1.5); } else addLine(clPieces, x0w, z, x1w, z); });
    clPieces.sort((a, b) => a.d - b.d); medPieces.sort((a, b) => a.d - b.d);
    for (const p of clPieces) cl.push(...p.p);
    for (const p of medPieces) med.push(...p.p);

    const kerbs = [];
    for (let i = 0; i < xs.length - 1; i++) for (let j = 0; j < zs.length - 1; j++) {
      const k = { x0: xs[i] + hwX[i], x1: xs[i + 1] - hwX[i + 1], z0: zs[j] + hwZ[j], z1: zs[j + 1] - hwZ[j + 1] };
      const cx = (k.x0 + k.x1) / 2, cz = (k.z0 + k.z1) / 2;
      const ka = []; pushRoundRect(ka, k.x0, k.z0, k.x1, k.z1, 7, mob ? 2 : 4); kerbs.push({ d: dS(cx, cz), a: ka });
      const dist = Math.hypot(cx / 1.25, cz);
      const special = (i === NI && j === NJ) || (i === PI_ && j === PJ);
      if (dist < 620 && !special) {
        const sides = [
          [k.x0, k.z0, k.x1, k.z0, 0, 1, j === avZ || j % 2 === 0], [k.x0, k.z1, k.x1, k.z1, 0, -1, j + 1 === avZ || (j + 1) % 2 === 0],
          [k.x0, k.z0, k.x0, k.z1, 1, 0, i === avX || i % 3 === 0], [k.x1, k.z0, k.x1, k.z1, -1, 0, i + 1 === avX || (i + 1) % 3 === 0]];
        for (const [ax, az, bx, bz, nx, nz, on] of sides) {
          if (!on || (mob && r() < 0.5)) continue;
          const len = Math.hypot(bx - ax, bz - az), n = Math.floor((len - 16) / 11);
          for (let s = 0; s <= n; s++) {
            const f = (8 + s * ((len - 16) / Math.max(1, n))) / len;
            const x = lerp(ax, bx, f) + nx * 3, z = lerp(az, bz, f) + nz * 3;
            trees.push({ x, z, d: dS(x, z) });
          }
        }
      }
      if (special || dist > (mob ? 520 : 760)) continue;
      // building lots
      const ix0 = k.x0 + 3, ix1 = k.x1 - 3, iz0 = k.z0 + 3, iz1 = k.z1 - 3;
      const bands = (iz1 - iz0) > 64 ? [[iz0, (iz0 + iz1) / 2, 1], [(iz0 + iz1) / 2, iz1, -1]] : [[iz0, iz1, 0]];
      for (const [z0, z1, face] of bands) {
        const w = ix1 - ix0, nx = Math.max(1, Math.round(w / (20 + r() * 22)));
        const cuts = [ix0];
        for (let c = 1; c < nx; c++) cuts.push(ix0 + w * (c / nx) + (r() - 0.5) * (w / nx) * 0.3);
        cuts.push(ix1);
        for (let c = 0; c < nx; c++) {
          if (r() < 0.1) continue;
          const sFront = 1.5 + r() * 3, sBack = face ? 2 + r() * 8 : 1.5 + r() * 3, sSide = 1 + r() * 3.5;
          const bx0 = cuts[c] + sSide, bx1 = cuts[c + 1] - sSide * (0.5 + r());
          const bz0 = z0 + (face === -1 ? sBack : sFront), bz1 = z1 - (face === 1 ? sBack : sFront);
          if (bx1 - bx0 < 7 || bz1 - bz0 < 7) continue;
          const mx = (bx0 + bx1) / 2, mz = (bz0 + bz1) / 2;
          // massing height: a taller core near the city centre, low around the nursery and the park
          const core = Math.exp(-Math.pow(Math.hypot(mx - 60, mz + 40) / 260, 2));
          const calm = clamp(Math.hypot(mx - NB.x, mz - NB.z) / 260);
          const hgt = (6 + r() * 10 + core * (20 + Math.pow(r(), 2) * 70)) * lerp(0.45, 1, calm);
          blds.push({ x0: bx0, x1: bx1, z0: bz0, z1: bz1, h: hgt, d: dS(mx, mz) });
        }
      }
    }
    kerbs.sort((a, b) => a.d - b.d);
    for (const k of kerbs) kerbL.push(...k.a);
    blds.sort((a, b) => a.d - b.d);
    const bOut = [], bRoof = [], bHatch = [], bVert = [];
    for (const b of blds) {
      pushRect(bOut, b.x0, b.z0, b.x1, b.z1);
      pushRect(bRoof, b.x0, b.z0, b.x1, b.z1, b.h);
      for (const [x, z] of [[b.x0, b.z0], [b.x1, b.z0], [b.x1, b.z1], [b.x0, b.z1]]) bVert.push(x, 0, z, x, b.h, z);
      if (!mob || b.d < 300) pushHatch(bHatch, b.x0, b.z0, b.x1, b.z1, 3.4, b.h);
    }
    trees.sort((a, b) => a.d - b.d);
    const tArr = [];
    for (const t of trees) pushTreePlan(tArr, t.x, t.z, 2.8, 0, mob ? 8 : 12);

    objs.cl = dashedSegs(cl, PAL.muted, 9, 4, 0.9);
    objs.med = segsFrom(med, PAL.muted, 0.9);
    objs.kerb = segsFrom(kerbL, PAL.line, 0.7);
    objs.bOut = segsFrom(bOut, PAL.wall, 0.5);
    objs.bRoof = segsFrom(bRoof, PAL.wall, 0.9);
    objs.bVert = segsFrom(bVert, PAL.wall, 0.42);
    objs.bHatch = segsFrom(bHatch, PAL.wall, 0.32);
    objs.trees = segsFrom(tArr, PAL.plant, 0.9);
    for (const k of ['cl', 'med', 'kerb', 'bOut', 'bHatch', 'bVert', 'bRoof', 'trees']) scene.add(objs[k]);
    // a faint dark fill on the roofs so the massing reads as solid blocks in the oblique view
    {
      const pos = [];
      for (const b of blds) pos.push(b.x0, b.h, b.z0, b.x1, b.h, b.z0, b.x1, b.h, b.z1, b.x0, b.h, b.z0, b.x1, b.h, b.z1, b.x0, b.h, b.z1);
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      objs.roofFill = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: PAL.bg, transparent: true, opacity: 0.7, depthWrite: false, side: THREE.DoubleSide }));
      objs.roofFill.renderOrder = 1; objs.roofN = blds.length;
      scene.add(objs.roofFill);
    }

    // ---- park ----
    {
      const k = { x0: xs[PI_] + hwX[PI_], x1: xs[PI_ + 1] - hwX[PI_ + 1], z0: zs[PJ] + hwZ[PJ], z1: zs[PJ + 1] - hwZ[PJ + 1] };
      const cx = (k.x0 + k.x1) / 2, cz = (k.z0 + k.z1) / 2, w = k.x1 - k.x0, d = k.z1 - k.z0;
      const pk = [], path = [], pond = [], ptree = [];
      pushRoundRect(pk, k.x0 + 2, k.z0 + 2, k.x1 - 2, k.z1 - 2, 6);
      const loop = [], loop2 = [];
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * Math.PI * 2, rr = 0.36 + 0.05 * Math.sin(i * 2.3);
        loop.push([cx + Math.cos(a) * w * rr, cz + Math.sin(a) * d * rr]);
        loop2.push([cx + Math.cos(a) * (w * rr - 2.2), cz + Math.sin(a) * (d * rr - 2.2)]);
      }
      smoothClosed(path, loop); smoothClosed(path, loop2);
      path.push(k.x0 + 2, 0, k.z0 + 2, cx - w * 0.27, 0, cz - d * 0.27, k.x1 - 2, 0, k.z1 - 2, cx + w * 0.26, 0, cz + d * 0.26);
      const pc = [], pc2 = [];
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2, rr = 0.16 + 0.04 * Math.sin(i * 1.7 + 1);
        pc.push([cx + 4 + Math.cos(a) * w * rr, cz - 3 + Math.sin(a) * d * rr * 0.8]);
        pc2.push([cx + 4 + Math.cos(a) * (w * rr - 2.5), cz - 3 + Math.sin(a) * (d * rr * 0.8 - 2.5)]);
      }
      smoothClosed(pond, pc); smoothClosed(pond, pc2);
      const tl = [];
      for (let g = 0; g < 400 && tl.length < (mob ? 30 : 55); g++) {
        const x = lerp(k.x0 + 7, k.x1 - 7, r()), z = lerp(k.z0 + 7, k.z1 - 7, r()), R = 3 + r() * 4;
        if (Math.hypot((x - cx - 4) / (w * 0.22), (z - cz + 3) / (d * 0.18)) < 1.1) continue;
        if (tl.some(q => Math.hypot(q[0] - x, q[1] - z) < q[2] + R)) continue;
        tl.push([x, z, R]);
      }
      for (const [x, z, R] of tl) pushTreePlan(ptree, x, z, R, 0, 18);
      tl.forEach(([x, z, R], i) => addWash(x, z, R * 1.15, [INK.leaf, INK.leafLight, INK.leafDark][i % 3], i));
      addWash(cx + 4, cz - 3, Math.min(w, d) * 0.2, INK.water, 7, 0.45);
      objs.park = new THREE.Group();
      objs.park.add(segsFrom(pk, PAL.plant, 0.6), dashedSegs(path, PAL.line, 2, 1.4, 0.55), segsFrom(pond, PAL.window, 0.9), segsFrom(ptree, PAL.plant));
      const pl = flatLabel('PARK', { height: 9, color: PAL.label });
      pl.position.set(cx - w * 0.05, 0.2, k.z0 + 12); objs.park.add(pl); labels.push(pl);
      scene.add(objs.park);
    }

    // ---- nursery block among pines (3D pines, the bed with its 120 pots) ----
    {
      const nG = new THREE.Group(); nG.position.copy(NB);
      const k = { x0: nk.x0 - NB.x, x1: nk.x1 - NB.x, z0: nk.z0 - NB.z, z1: nk.z1 - NB.z };
      const fc = [], fx = [];
      pushRect(fc, k.x0 + 3, k.z0 + 3, k.x1 - 3, k.z1 - 3);
      for (const [ax, az, bx, bz] of [[k.x0 + 3, k.z0 + 3, k.x1 - 3, k.z0 + 3], [k.x1 - 3, k.z0 + 3, k.x1 - 3, k.z1 - 3], [k.x1 - 3, k.z1 - 3, k.x0 + 3, k.z1 - 3], [k.x0 + 3, k.z1 - 3, k.x0 + 3, k.z0 + 3]]) {
        const len = Math.hypot(bx - ax, bz - az);
        for (let s = 6; s < len - 3; s += 9) { const x = lerp(ax, bx, s / len), z = lerp(az, bz, s / len); fx.push(x - 1, 0, z - 1, x + 1, 0, z + 1, x - 1, 0, z + 1, x + 1, 0, z - 1); }
      }
      const plan = [], p3 = [];
      const all = [...L.pines];
      const pr = rng(303), extra = [];
      for (let g = 0; g < 3000 && extra.length < (mob ? 30 : 55); g++) {
        const x = lerp(k.x0 + 7, k.x1 - 7, pr()), z = lerp(k.z0 + 7, k.z1 - 7, pr()), R = 1.6 + pr() * 1.6;
        if (Math.abs(x) < 21 + R && Math.abs(z) < 15 + R) continue;
        if (x > k.x1 - 26 && z > k.z1 - 22) continue;               // shed + yard
        if (extra.some(q => Math.hypot(q.x - x, q.z - z) < q.R + R + 0.4)) continue;
        extra.push({ x, z, R, h: 10 + pr() * 8, seed: Math.floor(pr() * 1e6) });
      }
      all.push(...extra);
      all.sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z));
      all.forEach((p, i) => {
        pushPinePlan(plan, p.x, p.z, p.R, 0, p.seed);
        pushPine3D(p3, p);
        if (i < 60) addWash(NB.x + p.x, NB.z + p.z, p.R * 1.15, i % 2 ? INK.pine : INK.leafDark, p.seed % 97, 0.6);
      });
      const shed = [], shH = [];
      pushRect(shed, k.x1 - 20, k.z1 - 17, k.x1 - 8, k.z1 - 9); pushHatch(shH, k.x1 - 20, k.z1 - 17, k.x1 - 8, k.z1 - 9, 1.6);
      const drive = [k.x1 - 14, 0, k.z1 - 9, k.x1 - 14, 0, k.z1 + 0.5, k.x1 - 10, 0, k.z1 - 9, k.x1 - 10, 0, k.z1 + 0.5];
      const bed = [], pots = [];
      pushRect(bed, L.mat.x0, L.mat.z0, L.mat.x1, L.mat.z1);
      for (const p of L.pots) pushCircle(pots, p.x, 0.01, p.z, 0.16, 8);
      objs.nFence = new THREE.Group(); objs.nFence.add(segsFrom(fc, PAL.muted), segsFrom(fx, PAL.muted));
      objs.nPinePlan = segsFrom(plan, PAL.plant, 0.5);
      objs.nPine3D = segsFrom(p3, PAL.plant, 0.38);
      objs.nShed = new THREE.Group(); objs.nShed.add(segsFrom(shed, PAL.wall), segsFrom(shH, PAL.wall, 0.4), segsFrom(drive, PAL.line, 0.6));
      objs.nBed = new THREE.Group(); objs.nBed.add(segsFrom(bed, PAL.line), segsFrom(pots, PAL.label));
      const P3 = buildPots3D(L, { leaves: !mob });
      objs.nPots = P3.group;
      nG.add(objs.nFence, objs.nPinePlan, objs.nPine3D, objs.nShed, objs.nBed, objs.nPots);
      objs.nursery = nG; scene.add(nG);
      // callout: billboard label with a leader down to the bed
      const nl = label('tree nursery among pines', { height: 1, color: PAL.label, weight: 600 });
      nl.center.set(0, 0); nl.material.depthTest = false; nl.renderOrder = 6; nl.material.fog = false;
      scene.add(nl); objs.nLabel = nl;
      const ld = new THREE.BufferGeometry(); ld.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(6), 3));
      objs.nLead = new THREE.Line(ld, new THREE.LineBasicMaterial({ color: PAL.label, transparent: true, depthTest: false, fog: false }));
      objs.nLead.frustumCulled = false; objs.nLead.renderOrder = 6; scene.add(objs.nLead);
    }

    // ---- flight: ground track ahead of the drone, target ring at the nursery, drone + survey frustum ----
    {
      const N = 120, tr = [];
      let prev = bez(0, new THREE.Vector3());
      for (let i = 1; i <= N; i++) { const p = bez(i / N, new THREE.Vector3()); tr.push(prev.x, 0.4, prev.z, p.x, 0.4, p.z); prev = p; }
      track = dashedSegs(tr, PAL.window, 6, 4, 0.75); trackN = N; scene.add(track);
      const tg = [];
      pushCircle(tg, 0, 0, 0, 26, 64); pushCircle(tg, 0, 0, 0, 30, 64);
      for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + Math.PI / 4; tg.push(Math.cos(a) * 32, 0, Math.sin(a) * 32, Math.cos(a) * 40, 0, Math.sin(a) * 40); }
      target = segsFrom(tg, PAL.window, 0.8); target.position.set(NB.x, 0.5, NB.z); scene.add(target);
    }
    frus = buildFrustum(PAL.window); scene.add(frus.group);
    drone = buildDrone(); scene.add(drone.group);
    drone.group.traverse(o => { if (o.material) { o.material.fog = false; o.renderOrder = 8; o.material.depthTest = false; } });

    // legibility veil behind the hero text (screen space): darkens the left of the picture (top on phones)
    veil = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
      transparent: true, depthTest: false, depthWrite: false,
      uniforms: { uK: { value: 1 }, uRes: { value: new THREE.Vector2(1, 1) }, uMob: { value: 0 }, uCol: { value: new THREE.Color(PAL.bg) } },
      vertexShader: 'void main(){ gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: `uniform float uK, uMob; uniform vec2 uRes; uniform vec3 uCol;
        void main(){ vec2 f = gl_FragCoord.xy / uRes;
          float a = uMob > 0.5 ? 0.82 * (1.0 - smoothstep(0.28, 0.62, 1.0 - f.y)) : 0.72 * (1.0 - smoothstep(0.26, 0.5, f.x));
          gl_FragColor = vec4(uCol, a * uK);
          #include <colorspace_fragment>
        }`,
    }));
    veil.frustumCulled = false; veil.renderOrder = 7; scene.add(veil);

    cam = makeCamera(42);
    return { scene, camera: cam };
  },

  update(t, dt, ctx) {
    t = 0.5 + t * 0.5;               // start with the drone already hovering near the nursery block (short, calm opening)
    dt = dt || 0.016;
    idle += dt;
    const mob = ctx.mobile || (ctx.width || innerWidth) < 760;
    // ---- drafting: radiates outward from under the drone; idle time drafts on its own, scrolling finishes it ----
    const iT = (a, d) => ease.out(clamp((idle - a) / d));
    const dk = (a, d, s0, s1, base = 0) => Math.max(base, iT(a, d), ease.inOut(seg(t, s0, s1)));
    reveal(objs.cl, dk(0, 2.2, 0, 0.25, 0.22));
    reveal(objs.med, dk(0, 2.2, 0, 0.25, 0.22));
    reveal(objs.kerb, dk(0.3, 3, 0, 0.3, 0.16));
    const bk = dk(0.8, 4.2, 0.02, 0.4, 0.1);
    reveal(objs.bOut, bk); reveal(objs.bVert, Math.max(0, bk * 1.02 - 0.02)); reveal(objs.bRoof, Math.max(0, bk * 1.04 - 0.04)); reveal(objs.bHatch, Math.max(0, bk * 1.08 - 0.08));
    objs.roofFill.geometry.setDrawRange(0, Math.floor(objs.roofN * clamp(bk * 1.04 - 0.04)) * 6);
    reveal(objs.trees, dk(1.6, 4, 0.05, 0.45, 0.05));
    reveal(objs.park, ease.inOut(seg(t, 0.2, 0.5)) * 0.4 + 0.6 * dk(2.5, 3, 0.2, 0.5));
    reveal(objs.nFence, ease.out(seg(t, 0.3, 0.45)));
    reveal(objs.nPinePlan, ease.inOut(seg(t, 0.34, 0.56)));
    reveal(objs.nPine3D, ease.inOut(seg(t, 0.4, 0.68)));
    reveal(objs.nShed, ease.out(seg(t, 0.42, 0.55)));
    reveal(objs.nBed, ease.out(seg(t, 0.5, 0.62)));
    reveal(objs.nPots, ease.inOut(seg(t, 0.58, 0.8)));
    const lo = ease.out(seg(t, 0.3, 0.45));
    for (const l of labels) { l.material.opacity = lo; l.visible = lo > 0.01; }

    // ---- drone on its path ----
    const u = progress(t);
    const D = bez(u, v1);
    bezD(Math.min(0.999, u), hd).setY(0).normalize();
    bezD(Math.min(1, u + 0.04), v2).setY(0).normalize();
    const turn = Math.atan2(hd.x * v2.z - hd.z * v2.x, hd.dot(v2));          // signed heading change ahead
    if (u > 0.97) hd.lerp(HANDOFF.heading, seg(u, 0.97, 1)).normalize();
    const bob = Math.sin(idle * 1.7) * 0.09 + Math.sin(idle * 0.63) * 0.05;
    D.y += bob;
    drone.group.position.copy(D);
    drone.group.rotation.order = 'YXZ';
    drone.group.rotation.y = Math.atan2(-hd.x, -hd.z) + Math.sin(idle * 0.5) * 0.03;
    const speed = clamp(seg(t, 0, 0.06) * (1 - seg(t, 0.78, 0.86)));
    drone.group.rotation.x = -0.1 * speed - 0.03;                             // nose down while cruising
    drone.group.rotation.z = clamp(-turn * 2.2, -0.3, 0.3) * speed + Math.sin(idle * 0.9) * 0.025;
    drone.group.scale.setScalar(1.4);
    drone.spin(dt, 1);

    // survey frustum: footprint grows with altitude
    const alt = D.y;
    const lens = v3.copy(D); lens.y -= 0.12;
    frus.set(lens, hd, alt * 0.42, alt * 0.32, 0.6, 0.8 * (1 - 0.5 * seg(t, 0.8, 0.86)), Math.max(0.9, alt * 0.06));

    // ground track ahead + target ring
    const first = Math.min(trackN - 1, Math.floor(u * trackN));
    track.geometry.setDrawRange(first * 2, (trackN - first) * 2);
    track.visible = u < 0.995;
    track.material.opacity = 0.75 * dk(0.6, 1.5, 0, 0.1);
    target.scale.setScalar(lerp(1, 0.75, seg(t, 0.5, 0.84)));
    target.rotation.y = idle * 0.15;
    reveal(target, dk(1, 1.5, 0, 0.12));
    target.material.opacity = 0.8 * (1 - 0.7 * seg(t, 0.6, 0.8));

    // ---- camera: rides just behind the drone, then rises into the hand-off view over the nursery ----
    const hk = ease.inOut(seg(t, 0.36, 0.84));
    const pose = lerpPose(mob ? HERO_M : HERO, HANDOFF.cam, hk);
    pose.side += Math.sin(idle * 0.31) * 0.25 * (1 - hk);
    pose.up += Math.sin(idle * 0.43 + 1) * 0.12 * (1 - hk);
    const camD = v2.copy(D); camD.y -= bob * 0.6;                            // camera lags the bob a little
    chasePose(camD, hd, pose, cam.position, v3);
    v3.lerp(BED, ease.inOut(seg(t, 0.45, 0.84)));                                // late: keep the nursery bed in view
    cam.up.set(0, 1, 0);
    cam.lookAt(v3);
    cam.fov = lerp(mob ? 52 : 42, HANDOFF.fov + (mob ? 8 : 0), hk); cam.updateProjectionMatrix();
    scene.fog.near = lerp(160, 120, hk); scene.fog.far = lerp(1150, 650, hk);
    // composition: right of centre under the hero text, then centred-left (the next sheets have a panel on the right)
    const ck = ease.inOut(seg(t, 0.3, 0.7));
    if (mob) frameAt(cam, ctx, 0.5, clamp(freeBandY(['hero'], 0.72) - lerp(0.07, 0, ck), 0.3, 0.8));   // phones: below the hero (the nursery panel sits there too)
    else frameAt(cam, ctx, lerp(0.66, 0.42, ck), lerp(0.53, 0.5, ck));

    const vk = 1 - seg(t, 0.26, 0.42);
    veil.visible = vk > 0.01;
    veil.material.uniforms.uK.value = vk; veil.material.uniforms.uMob.value = mob ? 1 : 0;
    ctx.renderer.getDrawingBufferSize(veil.material.uniforms.uRes.value);

    // nursery callout (late)
    const nk = ease.out(seg(t, 0.58, 0.68)) * (1 - seg(t, 0.8, 0.86));
    objs.nLabel.visible = objs.nLead.visible = nk > 0.01;
    if (nk > 0.01) {
      const a = v2.set(NB.x + L.mat.x1, 0.3, NB.z + L.mat.z0);
      const dist = a.distanceTo(cam.position);
      const b = v3.copy(a); b.y += dist * 0.12; b.x += mob ? 0 : dist * 0.05;
      objs.nLabel.center.set(mob ? 0.5 : 0, 0);
      objs.nLabel.position.copy(b);
      const sh = dist * 0.026; objs.nLabel.scale.set(sh * objs.nLabel.scale.x / objs.nLabel.scale.y, sh, 1);
      objs.nLabel.material.opacity = nk;
      const lp = objs.nLead.geometry.attributes.position; lp.setXYZ(0, a.x, a.y, a.z); lp.setXYZ(1, b.x, b.y, b.z); lp.needsUpdate = true;
      objs.nLead.material.opacity = nk;
    }
    // paint: only a faint wash on the park and the nursery pines near the end (city paint ~0.25)
    setPaint(paintG, 0.9 * ease.inOut(seg(t, 0.45, 0.84)));
    cam.updateMatrixWorld(true);
  },

  focus(t) {
    return screenOf(cam, NB.x, 0, NB.z);
  },
};
