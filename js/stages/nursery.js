// Nursery: the drone arrives from the city over the tree-nursery bed. Seen from just behind it, all 120 saplings
// stand in their rows (RCBD, two cultivars) and the drawing paints in. Then the drone comes down and the camera
// reaches ground level at sapling TC27, beside the laser-scanner tripod (hand-off to the TLS sheet).
import * as THREE from 'three';
import { PAL } from '../palette.js';
import { skyDome, setPaint, inkLines, blob, INK } from '../paint.js';
import { makeScene, makeCamera, grid, reveal, seg, ease, lerp, clamp, label } from '../cad.js';
import {
  nurseryLayout, buildNurseryGround, buildPots3D, buildPaintLayer, linesOnTop, pushCircle, pushRect, pushPinePlan, pushPine3D,
  pushPot3D, pushSapling, segsFrom, dashedSegs, screenOf, POT_H, CULT_COL,
} from './_nursery_layout.js';
import { buildDrone, buildFrustum, buildTripod, chasePose, HANDOFF, frameAt, freeBandY } from './_drone_model.js';


let L, TC, cam, scene, sky, gridG, P, O = {}, drone, frus, tripod, scanHead, path, idle = 0;
let CE, LE, OVP, OVL, HOVER;                      // end camera / look, overview camera / look, final hover point
const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), v4 = new THREE.Vector3(), hd = new THREE.Vector3();
const GROUND0 = new THREE.Color(0xc4ad80), GROUND1 = new THREE.Color(0x8a6440);   // nursery sand -> pine-litter brown of the TLS sheet

// Tripod and end camera copy the TLS sheet's opening arrangement around its sapling (scanner at (-2.3, 0, 1.1),
// camera 5.6 m out, 2.3 m up), so the zoom into TC27 lands on the same picture.
const SCAN_OFF = new THREE.Vector3(-2.3, 0, 1.1);
function tlsCam(tc) {
  const a0 = Math.atan2(-SCAN_OFF.z, -SCAN_OFF.x), ang = a0 + Math.PI - 0.55;
  const pos = new THREE.Vector3(tc.x + Math.cos(ang) * 5.6, 2.3, tc.z + Math.sin(ang) * 5.6);
  const look = new THREE.Vector3(tc.x + SCAN_OFF.x * 0.4, 0.85, tc.z + SCAN_OFF.z * 0.4);
  return { pos, look };
}

// drone progress: survey pass over the bed, then down to a low hover behind TC27
const flyK = t => ease.inOut(seg(t, 0, 0.78));

export default {
  async build(ctx) {
    L = nurseryLayout(); TC = L.pots[L.tc27];
    scene = makeScene();
    const mob = ctx.mobile; this._mob = mob;
    sky = skyDome(PAL.bg); scene.add(sky);
    gridG = grid(160, 1, 5, -0.02); scene.add(gridG);

    ({ pos: CE, look: LE } = tlsCam(TC));
    if (mob) CE.lerp(LE, -0.45);                 // phones: narrow view, step back a little
    OVP = new THREE.Vector3(7.5, 15, 15.5); OVL = new THREE.Vector3(2.2, 0, 0.9);
    HOVER = new THREE.Vector3(TC.x + 1.1, 1.95, TC.z - 1.7);

    // flight path (bed coordinates): hand-off point -> survey pass along the bed -> turn -> low hover behind TC27
    const H = HANDOFF.pos, h = HANDOFF.heading;
    path = new THREE.CatmullRomCurve3([
      H.clone().addScaledVector(h, -4).setY(H.y + 1),
      H.clone(),
      new THREE.Vector3(7.5, 17, 6.5),
      new THREE.Vector3(1, 12.5, 0.6),
      new THREE.Vector3(-6.5, 10, -0.4),
      new THREE.Vector3(-10.5, 7, 3.2),
      new THREE.Vector3(-6.5, 3.6, 3.4),
      new THREE.Vector3(-2.2, 2.3, -0.4),
      HOVER.clone(),
      HOVER.clone().add(new THREE.Vector3(0.6, 0, -0.4)),
    ], false, 'centripetal', 0.5);
    this._u0 = 1 / 9; this._u1 = 8 / 9;      // curve range between the hand-off point and the hover point (approx.)

    // keep pines out of the camera's descent corridor
    const clear = [];
    for (let tt = 0.3; tt <= 1.0001; tt += 0.01) { const c = this._cam(tt); for (const f of [0, 0.25, 0.5]) clear.push(c.pos.clone().lerp(c.look, f)); }
    const blocked = p => clear.some(c => c.y < p.h + 1.5 && Math.hypot(c.x - p.x, c.z - p.z) < p.R + 1.6);
    const keep = p => (!mob || p.seed % 2 === 0 || Math.hypot(p.x, p.z) < 22) && !blocked(p);

    // ---- paint (under the lines) ----
    P = buildPaintLayer(L, { mob, pineFilter: keep });
    P.group.add(P.potPaint); scene.add(P.group);
    O.ground = P.group.children[0];

    // ---- linework ----
    const G = buildNurseryGround(L);
    O.ground2 = new THREE.Group(); O.ground2.add(G.matFill, G.matHatch, G.matLine, G.drip, G.ticks);
    scene.add(O.ground2);
    const pp = [], p3 = [];
    for (const p of L.pines) pushPinePlan(pp, p.x, p.z, p.R, 0.01, p.seed);
    for (const p of [...L.pines, ...L.forest]) if (keep(p)) pushPine3D(p3, p);
    O.pinePlan = segsFrom(pp, PAL.plant, 0.5);
    O.pine3D = segsFrom(p3, PAL.plant, 0.55);
    scene.add(O.pinePlan, O.pine3D);
    O.p3 = buildPots3D(L, { skip: L.tc27, leaves: !mob });
    scene.add(O.p3.group);
    // RCBD blocks (dashed)
    const bl = [];
    for (const b of L.blocks) pushRect(bl, b.x0 - 0.06, b.z0 - 0.06, b.x1 + 0.06, b.z1 + 0.06, 0.02);
    O.blocks = dashedSegs(bl, PAL.line, 0.18, 0.12, 0.8); scene.add(O.blocks);
    // TC27 (drawn separately for the highlight)
    const tcA = [], tcS = [];
    pushPot3D(tcA, TC.x, TC.z, 24); pushSapling(tcS, TC, true);
    O.tcPot = segsFrom(tcA, PAL.door); O.tcSap = segsFrom(tcS, PAL.plant);
    scene.add(O.tcPot, O.tcSap);
    const ring = []; pushCircle(ring, TC.x, 0.03, TC.z, 0.32, 40); pushCircle(ring, TC.x, 0.03, TC.z, 0.38, 40);
    for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2; ring.push(TC.x + Math.cos(a) * 0.44, 0.03, TC.z + Math.sin(a) * 0.44, TC.x + Math.cos(a) * 0.58, 0.03, TC.z + Math.sin(a) * 0.58); }
    O.tcRing = segsFrom(ring, PAL.door); scene.add(O.tcRing);
    // TC27's own crown wash (the shared sapling crowns dim near the end, this one stays)
    O.tcCrowns = [[0.2, 0.7, INK.leaf, -0.05, 0.03], [0.17, 0.86, INK.leafLight, 0.06, -0.03], [0.14, 0.97, INK.leafDark, 0.0, 0.0]].map(([r, f, c, dx, dz], i) => {
      const m = blob(r, c, { seed: 40 + i * 3.3, opacity: 0.85 });
      const lx = Math.cos(TC.leanA) * TC.lean * TC.h, lz = Math.sin(TC.leanA) * TC.lean * TC.h;
      m.position.set(TC.x + lx * f + dx, POT_H + TC.h * f, TC.z + lz * f + dz); scene.add(m); return m;
    });
    O.crownMats = [...new Set(P.crowns.map(m => m.material))];
    linesOnTop(scene);

    // ---- annotation (billboards with leaders, sized per frame) ----
    O.notes = [];
    const note = (text, anchor, dir, color, h = 0.03) => {
      const s = label(text, { height: 1, color, weight: 600 });
      s.material.depthTest = false; s.renderOrder = 9; s.center.set(dir.x < 0 ? 1 : 0, 0.3);
      const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(6), 3));
      const ld = new THREE.Line(lg, new THREE.LineBasicMaterial({ color, transparent: true, depthTest: false })); ld.renderOrder = 9; ld.frustumCulled = false;
      scene.add(s, ld);
      const n = { s, ld, anchor, dir, h, k: 0 };
      O.notes.push(n);
      return n;
    };
    const seiryu = L.pots.find(p => p.cultivar === 0 && p.row === 0 && p.block === 0);
    const tsukasa = L.pots.find(p => p.cultivar === 1 && p.row === 0 && p.block === 2);
    O.nHead = note(mob ? '120 saplings\n2 cultivars' : '120 saplings  ·  2 cultivars', new THREE.Vector3(L.mat.x0 + 0.4, 0.05, L.mat.z0), new THREE.Vector2(0.3, 1.2), PAL.label, 0.034);
    O.nSei = note("'Seiryu'", new THREE.Vector3(seiryu.x, POT_H, seiryu.z), new THREE.Vector2(-0.9, 0.7), CULT_COL[0]);
    O.nTsu = note("'Tsukasa Silhouette'", new THREE.Vector3(tsukasa.x, POT_H, tsukasa.z), new THREE.Vector2(0.6, 1.1), CULT_COL[1]);
    O.nChar = note('RCBD blocks  (layout schematic)', new THREE.Vector3(L.blocks[0].x0, 0.03, L.blocks[0].z1 + 0.06), new THREE.Vector2(-0.3, -0.9), PAL.line);
    O.nTC = note('TC27', new THREE.Vector3(TC.x, POT_H + TC.h + 0.05, TC.z), new THREE.Vector2(0.25, 1), PAL.door, 0.05);
    O.nScan = note('laser scanner', new THREE.Vector3(), new THREE.Vector2(0.35, 1.0), PAL.label, 0.042);

    // ---- drone, survey frustum, tripod ----
    frus = buildFrustum(PAL.window); scene.add(frus.group);
    drone = buildDrone(); scene.add(drone.group);
    drone.group.traverse(o => { o.renderOrder = 8; });
    const tp = buildTripod(TC.x + SCAN_OFF.x, TC.z + SCAN_OFF.z); tripod = tp.g; scanHead = tp.s;
    tripod.scale.setScalar(0.78); scene.add(tripod);
    O.nScan.anchor.set(TC.x + SCAN_OFF.x, 1.36 * 0.78, TC.z + SCAN_OFF.z);

    tripod.traverse(o => { if (o.isLineSegments) { o.renderOrder = 2; o.material.transparent = true; } });
    cam = makeCamera(40);
    return { scene, camera: cam };
  },

  // drone position + heading for local t
  _drone(t, out, head) {
    const u = lerp(this._u0, this._u1, flyK(t));
    path.getPoint(u, out);
    path.getTangent(Math.min(0.999, u + 0.01), head).setY(0);
    if (head.lengthSq() < 1e-6) head.copy(HANDOFF.heading);
    head.normalize();
    return out;
  },
  // camera pose for local t (also used at build time to clear pines out of the way)
  _cam(t) {
    const pos = new THREE.Vector3(), look = new THREE.Vector3(), D = new THREE.Vector3(), h = new THREE.Vector3();
    this._drone(t, D, h);
    chasePose(D, h, HANDOFF.cam, pos, look);
    const w1 = ease.inOut(seg(t, 0.02, 0.3));                // chase -> overview of the whole bed
    const ovp = this._mob ? OVL.clone().lerp(OVP, 1.75) : OVP;  // phones: narrow view, stand further back
    pos.lerp(ovp, w1); look.lerp(OVL, w1);
    const w2 = ease.inOut(seg(t, 0.44, 0.8));                // overview -> ground level at TC27
    if (w2 > 0) {
      const ctrl = new THREE.Vector3(-3.5, 8.5, 14);
      const q = 1 - w2, p = ovp.clone().multiplyScalar(q * q).addScaledVector(ctrl, 2 * q * w2).addScaledVector(CE, w2 * w2);
      pos.lerp(p, Math.min(1, w2 * 3));
      look.lerp(LE, w2);
    }
    return { pos, look };
  },

  update(t, dt, ctx) {
    t = 0.3 + t * 0.7;               // skip the opening that repeats the end of the city scene
    dt = dt || 0.016; idle += dt;
    const mob = ctx.mobile || (ctx.width || innerWidth) < 760;

    // ---- drone ----
    const D = this._drone(t, v1, hd);
    const settle = seg(t, 0.72, 0.84);
    const bob = Math.sin(idle * 1.7) * 0.05 * (1 - 0.6 * settle) + Math.sin(idle * 0.63) * 0.03;
    D.y += bob;
    drone.group.position.copy(D);
    drone.group.rotation.order = 'YXZ';
    const yawEnd = Math.atan2(-(CE.x - D.x), -(CE.z - D.z)) + Math.PI;          // finally nose away from the camera, toward the bed
    drone.group.rotation.y = lerp(Math.atan2(-hd.x, -hd.z), yawEnd, ease.inOut(settle)) + Math.sin(idle * 0.5) * 0.03;
    const moving = 1 - settle;
    drone.group.rotation.x = -0.1 * moving - 0.02;
    drone.group.rotation.z = Math.sin(idle * 0.9) * 0.025;
    drone.group.scale.setScalar(lerp(1.4, 0.9, ease.inOut(seg(t, 0.4, 0.78))));
    drone.spin(dt, 1);

    // survey frustum + footprint during the pass over the bed
    const fk = seg(t, 0.0, 0.04) * (1 - seg(t, 0.42, 0.52));
    v2.copy(D); v2.y -= 0.12;
    frus.set(v2, hd, D.y * 0.42, D.y * 0.32, 0.06, 0.8 * fk, Math.max(0.3, D.y * 0.05));

    // ---- reveal / fade ----
    reveal(O.blocks, ease.out(seg(t, 0.12, 0.3)));
    O.blocks.material.opacity = 0.8 * (1 - seg(t, 0.5, 0.6));
    O.blocks.visible = t < 0.6;
    reveal(tripod, ease.out(seg(t, 0.48, 0.7)));
    scanHead.rotation.y = idle * 0.4;
    reveal(O.tcRing, ease.out(seg(t, 0.62, 0.74)));
    O.pinePlan.material.opacity = 0.5 * (1 - seg(t, 0.4, 0.7));
    // near the end the other 119 pots step back so TC27 reads
    const dim = 1 - 0.55 * ease.inOut(seg(t, 0.62, 0.78));
    O.p3.pots.forEach((m, k) => { m.material.opacity = (k ? 0.85 : 1) * dim; });
    O.p3.saplings.material.opacity = dim;
    for (const m of O.crownMats) m.uniforms.uOpacity.value = 0.62 * (0.45 + 0.55 * dim);
    const tk = ease.out(seg(t, 0.6, 0.74));
    for (const m of O.tcCrowns) { m.visible = tk > 0.01; m.material.uniforms.uOpacity.value = 0.9 * tk; }

    // ---- camera ----
    const { pos, look } = this._cam(t);
    cam.position.copy(pos); cam.up.set(0, 1, 0); cam.lookAt(look);
    const ek = ease.inOut(seg(t, 0.44, 0.8));
    cam.fov = lerp(HANDOFF.fov + (mob ? 8 : 0), mob ? 46 : 38, ek); cam.updateProjectionMatrix();
    if (mob) frameAt(cam, ctx, 0.5, freeBandY(['panel'], 0.36));
    else frameAt(cam, ctx, lerp(0.42, 0.4, ek), 0.5);
    cam.updateMatrixWorld(true);

    // ---- paint: 0.2 -> 0.9, the ground turns to pine litter as we come down ----
    const pk = 0.9 * ease.inOut(seg(t, 0.04, 0.62));
    setPaint(scene, pk);
    O.ground.material.uniforms.uColor.value.copy(GROUND0).lerp(GROUND1, ease.inOut(seg(t, 0.5, 0.8)));
    gridG.traverse(o => { if (o.material) { o.material.transparent = true; o.material.opacity = 1 - seg(pk, 0.25, 0.6); } });
    gridG.visible = pk < 0.6;
    inkLines(scene, seg(pk, 0.45, 0.9));
    const gk = seg(pk, 0.45, 0.9);
    O.pine3D.material.color.set(PAL.plant).lerp(new THREE.Color(0x2f5a3c), gk);
    O.p3.saplings.material.color.set(PAL.plant).lerp(new THREE.Color(0x3f7d3a), gk);
    O.tcSap.material.color.set(PAL.plant).lerp(new THREE.Color(0x3f7d3a), gk);
    for (const m of P.crowns) { const u = m.userData; m.position.set(u.x, u.y, u.z); m.scale.setScalar(u.r); m.quaternion.copy(cam.quaternion); }
    for (const m of P.pineBlobs) m.quaternion.copy(cam.quaternion);
    for (const m of O.tcCrowns) m.quaternion.copy(cam.quaternion);

    // ---- notes ----
    const nk = (a, b, c, d) => ease.out(seg(t, a, b)) * (1 - seg(t, c, d));
    O.nHead.k = nk(0.1, 0.18, 0.42, 0.5);
    O.nSei.k = mob ? 0 : nk(0.16, 0.24, 0.42, 0.5);           // phones: too narrow for the cultivar callouts
    O.nTsu.k = mob ? 0 : nk(0.2, 0.28, 0.42, 0.5);
    O.nChar.k = mob ? 0 : nk(0.24, 0.32, 0.42, 0.5);
    O.nTC.k = 0;   // client: no TC27 label
    O.nScan.k = nk(0.7, 0.78, 0.9, 1);
    const right = v3.setFromMatrixColumn(cam.matrixWorld, 0), up = v4.setFromMatrixColumn(cam.matrixWorld, 1);
    for (const n of O.notes) {
      const vis = n.k > 0.01;
      n.s.visible = n.ld.visible = vis;
      if (!vis) continue;
      const dist = n.anchor.distanceTo(cam.position), sc = dist * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)) * 2;
      const hgt = n.h * sc * (mob ? 1.15 : 1), off = 0.06 * sc;
      // keep labels on the open side of the screen (away from the panel / screen edge)
      const sx = screenOf(cam, n.anchor.x, n.anchor.y, n.anchor.z)[0];
      const flip = (n.dir.x > 0 && sx > (mob ? 0.5 : 0.52)) || (n.dir.x < 0 && sx < (mob ? 0.5 : 0.2)) ? -1 : 1;
      n.s.center.x = n.dir.x * flip < 0 ? 1 : 0;
      const b = v2.copy(n.anchor).addScaledVector(right, n.dir.x * flip * off).addScaledVector(up, n.dir.y * off);
      n.s.position.copy(b);
      n.s.scale.set(hgt * n.s.scale.x / n.s.scale.y, hgt, 1);
      n.s.material.opacity = n.k; n.ld.material.opacity = n.k;
      const lp = n.ld.geometry.attributes.position; lp.setXYZ(0, n.anchor.x, n.anchor.y, n.anchor.z); lp.setXYZ(1, b.x, b.y, b.z); lp.needsUpdate = true;
    }
  },

  focus(t) { return screenOf(cam, TC.x, 0.6, TC.z); },
};
