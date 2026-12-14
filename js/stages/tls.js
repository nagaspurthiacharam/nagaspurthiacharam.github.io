// S-202 Laser scan. Her real TLS point cloud of one Acer palmatum sapling (TC27), revealed by a
// rotating laser sweep from a line-drawn FARO Focus Premium 350, then a schematic QSM.
import * as THREE from 'three';
import { PAL } from '../palette.js';
import { paintMat, blob, skyDome, setPaint, inkLines, INK } from '../paint.js';
import { makeScene, makeCamera, grid, circle, segs, polyline, label, reveal, seg, ease, lerp, clamp, rng } from '../cad.js';

const TREE_H = 1.5;          // display height of the sapling (m)
const POT_TOP = 0.32, POT_R1 = 0.17, POT_R0 = 0.12, SOIL_Y = 0.29;
const SCAN = new THREE.Vector3(-2.3, 0, 1.1);   // tripod foot centre
const HEAD_Y = 0.95;                             // scanner mirror height
const SHIFT = 0.15;                               // push subject left of centre (fraction of width)

let cam, pts, pmat, sorted, total = 0, sweepGrp, sweepMat, sweepFill, qsm, qsmLen = 0;
const notes = [];
let a0 = 0, azMin = 0, azMax = 0, mobile = false;
const tmpV = new THREE.Vector3();
const PAINT = 0.8, QSM_COL = 0xc98a00;
let sceneRef, forest, crowns = [], gridObj;

const VERT = /* glsl */`
  attribute vec3 color;
  attribute float az;
  uniform float uSweep, uSize, uPix, uTrue, uDim;
  uniform vec3 uGreen;
  varying vec3 vCol;
  varying float vA;
  void main() {
    float d = uSweep - az;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    if (d < 0.0) { gl_PointSize = 0.0; vA = 0.0; vCol = vec3(0.0); gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
    float flash = exp(-d / 0.006);
    float lum = dot(color, vec3(0.3, 0.55, 0.15));
    vec3 cad = uGreen * (0.55 + 0.7 * lum);
    vec3 settled = mix(cad, color, uTrue) * uDim;
    vCol = mix(settled, vec3(1.0, 0.45, 0.4), flash * 0.85) + flash * 0.25;
    vA = 1.0;
    gl_PointSize = max(1.5, uSize * uPix / -mv.z) * (1.0 + flash * 1.6);
  }`;
const FRAG = /* glsl */`
  varying vec3 vCol;
  varying float vA;
  void main() {
    if (vA < 0.5) discard;
    vec2 c = gl_PointCoord - 0.5;
    if (dot(c, c) > 0.25) discard;
    gl_FragColor = vec4(vCol, 1.0);
    #include <colorspace_fragment>
  }`;

// Leader-line note: text sprite + thin leader to an anchor. Own materials so opacity can animate.
function note(scene, text, anchor, offset, color = PAL.label, h = 0.065) {
  // offset is in camera space (x = screen right, y = screen up), metres
  const g = new THREE.Group();
  const l = label(text, { color: 0x2a221c, height: h * 1.25, bg: 'rgba(255,250,240,0.94)' });
  l.material = l.material.clone();
  l.center.set(offset.x < 0 ? 1 : 0, 0.15);
  const lm = new THREE.LineBasicMaterial({ color, transparent: true });
  const lg = new THREE.BufferGeometry();
  lg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3));
  const line = new THREE.Line(lg, lm); line.frustumCulled = false;
  g.add(l, line);
  scene.add(g);
  const n = {
    g, l, line, lm, anchor: anchor.clone(), offset: offset.clone(),
    set(k) { g.visible = k > 0.001; l.material.opacity = k; lm.opacity = k; },
    place(right, up) {
      const e = this.anchor.clone().addScaledVector(right, this.offset.x).addScaledVector(up, this.offset.y);
      const e2 = e.clone().addScaledVector(right, Math.sign(this.offset.x || 1) * 0.05);
      l.position.copy(e2);
      const a = lg.attributes.position;
      a.setXYZ(0, this.anchor.x, this.anchor.y, this.anchor.z); a.setXYZ(1, e.x, e.y, e.z); a.setXYZ(2, e2.x, e2.y, e2.z);
      a.needsUpdate = true;
    },
  };
  n.set(0); notes.push(n);
  return n;
}

// ---- painted pine-forest surroundings (paint layer; the scan stays crisp) ----
function buildForest(scene) {
  const r = rng(202);
  forest = new THREE.Group();
  forest.add(skyDome(PAL.bg, { top: INK.skyTop, low: INK.haze }));
  const ground = new THREE.Mesh(new THREE.CircleGeometry(40, 64), paintMat(0x8a6440, { scale: 0.6, opacity: 0.95, edge: 0 }));
  ground.rotation.x = -Math.PI / 2; ground.position.y = -0.015; ground.material.depthWrite = true; ground.renderOrder = -1;
  forest.add(ground);
  // needle-litter patches
  for (let i = 0; i < 26; i++) {
    const a = r() * 6.283, d = 1.2 + r() * 9;
    const b = blob(0.6 + r() * 1.4, r() < 0.5 ? INK.bark : INK.soilDark, { seed: i * 2.3, opacity: 0.45 });
    b.rotation.x = -Math.PI / 2; b.position.set(Math.cos(a) * d, -0.01 + i * 0.0002, Math.sin(a) * d); forest.add(b);
  }
  const trunks = [];
  for (let i = 0; i < 46; i++) {
    const a = i / 46 * 6.283 + r() * 0.12, d = 5 + r() * 10, x = Math.cos(a) * d, z = Math.sin(a) * d;
    const h = 11 + r() * 8, w = 0.12 + r() * 0.1;
    trunks.push(x - w, 0, z, x - w * 0.4, h, z, x + w, 0, z, x + w * 0.4, h, z);
    // a few dead branch stubs
    for (let k = 0; k < 3; k++) { const y = h * (0.35 + r() * 0.3), s = r() < 0.5 ? -1 : 1; trunks.push(x, y, z, x + s * (0.4 + r() * 0.5), y + 0.3, z); }
    const nC = 3 + Math.floor(r() * 3);
    for (let k = 0; k < nC; k++) {
      const c = blob(1.4 + r() * 1.4, [INK.pine, INK.leafDark, 0x2f5a40][k % 3], { seed: i * 7 + k, opacity: 0.85 });
      c.position.set(x + (r() - 0.5) * 2, h * (0.72 + r() * 0.3), z + (r() - 0.5) * 2);
      forest.add(c); crowns.push(c);
    }
    const trunkWash = new THREE.Mesh(new THREE.PlaneGeometry(w * 1.5, h), paintMat(0x5e3e22, { scale: 2, opacity: 0.75 }));
    trunkWash.position.set(x, h / 2, z); forest.add(trunkWash); crowns.push(trunkWash);
  }
  // understory shrubs
  for (let i = 0; i < 18; i++) {
    const a = r() * 6.283, d = 3.2 + r() * 6;
    const c = blob(0.4 + r() * 0.5, r() < 0.5 ? INK.leafDark : INK.leaf, { seed: 300 + i, opacity: 0.75 });
    c.position.set(Math.cos(a) * d, 0.18, Math.sin(a) * d); c.scale.y = 0.55; forest.add(c); crowns.push(c);
  }
  const tl = segs(trunks, 0x3b2f26, 1); tl.renderOrder = 1; tl.material.transparent = true;
  forest.add(tl);
  // pot paint
  const potW = new THREE.Mesh(new THREE.CylinderGeometry(POT_R1, POT_R0, POT_TOP, 32, 1, true), paintMat(INK.pot, { scale: 8, opacity: 0.85 }));
  potW.position.y = POT_TOP / 2; forest.add(potW);
  const soil = new THREE.Mesh(new THREE.CircleGeometry(POT_R1 - 0.02, 32), paintMat(INK.soil, { scale: 10, edge: 0 }));
  soil.rotation.x = -Math.PI / 2; soil.position.y = SOIL_Y - 0.002; forest.add(soil);
  scene.add(forest);
}

function smooth(path, iters = 2) {
  let p = path.map(v => v.clone());
  for (let k = 0; k < iters; k++) p = p.map((v, i) => (i === 0 || i === p.length - 1) ? v : p[i - 1].clone().add(v).add(v).add(p[i + 1]).multiplyScalar(0.25));
  return p;
}

// ---- schematic QSM: stem from height-binned medians, leaders by local tracking (raw Z-up coords) ----
function estimateQSM(P, n) {
  const zs = new Float32Array(n); let zmin = 1e9;
  for (let i = 0; i < n; i++) { zs[i] = P[i * 3 + 2]; zmin = Math.min(zmin, zs[i]); }
  const median = a => { a.sort((x, y) => x - y); return a.length ? a[a.length >> 1] : 0; };
  // index points by height bin (1 cm) for quick slab queries
  const BIN = 0.01, nb = 120, bins = Array.from({ length: nb }, () => []);
  for (let i = 0; i < n; i++) bins[clamp(Math.floor((zs[i] - zmin) / BIN), 0, nb - 1)].push(i);
  const slab = (zc, hw) => { const out = []; for (let b = Math.max(0, Math.floor((zc - hw - zmin) / BIN)); b <= Math.min(nb - 1, Math.floor((zc + hw - zmin) / BIN)); b++) for (const i of bins[b]) if (Math.abs(zs[i] - zc) < hw) out.push(i); return out; };
  const centre = (ids, cx, cy, r) => {
    const xs = [], ys = [];
    for (const i of ids) { const dx = P[i * 3] - cx, dy = P[i * 3 + 1] - cy; if (r === Infinity || dx * dx + dy * dy < r * r) { xs.push(P[i * 3]); ys.push(P[i * 3 + 1]); } }
    return xs.length < 5 ? null : [median(xs), median(ys)];
  };
  // stem: binned centroid (trimmed median) up to where the crown starts
  const stem = [];
  for (let z = zmin; z < -0.3; z += 0.03) {
    const ids = slab(z + 0.015, 0.015); let c = centre(ids, 0, 0, Infinity); if (!c) continue;
    c = centre(ids, c[0], c[1], 0.03) || c; stem.push(new THREE.Vector3(c[0], c[1], z + 0.015));
  }
  const track = (start, dir, up, stop) => {
    let pos = start.clone(), d = dir.clone().normalize(); const out = [pos.clone()];
    for (let k = 0; k < 60; k++) {
      const pred = pos.clone().addScaledVector(d, 0.035);
      const c = centre(slab(pred.z, 0.015), pred.x, pred.y, up ? 0.035 : 0.03); if (!c) break;
      const nw = new THREE.Vector3(c[0], c[1], pred.z);
      d.multiplyScalar(0.6).addScaledVector(nw.clone().sub(pos).normalize(), 0.4).normalize();
      pos = nw; out.push(pos.clone());
      if (stop && stop(pos, out)) break;
      if (pos.z > 0.47 || pos.z < zmin) break;
    }
    return out;
  };
  const main = stem.concat(track(stem[stem.length - 1], new THREE.Vector3(0.05, -0.1, 1), true).slice(1));
  // branches: track down from the highest point of a side region until meeting the main stem
  const branches = [];
  const tipOf = f => { let best = -1; for (let i = 0; i < n; i++) if (f(P[i * 3], P[i * 3 + 1], zs[i]) && (best < 0 || zs[i] > zs[best])) best = i; return best < 0 ? null : new THREE.Vector3(P[best * 3], P[best * 3 + 1], zs[best]); };
  const toMain = (pos, out) => {
    let bd = 1e9, bi = 0; main.forEach((m, i) => { const d = m.distanceTo(pos); if (d < bd) { bd = d; bi = i; } });
    if (bd < 0.02 && out.length > 3) { out.push(main[bi].clone()); return true; } return false;
  };
  for (const f of [(x, y, z) => x > 0.06, (x, y, z) => x > -0.07 && x < -0.01 && y > -0.02 && z > 0.15 && z < 0.4]) {
    const tip = tipOf(f); if (!tip) continue;
    const b = track(tip, new THREE.Vector3(0, 0, -1), false, toMain);
    if (b.length > 6 && toMain(b[b.length - 1], [1, 2, 3, 4])) branches.push(b.reverse());
  }
  return { main, branches, zmin };
}

function cylinders(paths, toWorld) {
  const flat = [];
  const ring = (c, dir, r, seg = 14) => {
    const a = new THREE.Vector3(1, 0, 0); if (Math.abs(dir.x) > 0.9) a.set(0, 0, 1);
    const u = a.clone().cross(dir).normalize(), v = dir.clone().cross(u).normalize(), out = [];
    for (let i = 0; i <= seg; i++) { const t = (i / seg) * Math.PI * 2; out.push(c.clone().addScaledVector(u, Math.cos(t) * r).addScaledVector(v, Math.sin(t) * r)); }
    return out;
  };
  const push = (p, q) => flat.push(p.x, p.y, p.z, q.x, q.y, q.z);
  for (const { path, r0, r1 } of paths) {
    const w = smooth(path, 3).map(toWorld);
    // resample into ~6-8 cm cylinders
    const pts = [w[0]];
    for (const p of w) if (p.distanceTo(pts[pts.length - 1]) > 0.075) pts.push(p);
    if (pts[pts.length - 1] !== w[w.length - 1]) pts.push(w[w.length - 1]);
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1], dir = b.clone().sub(a).normalize();
      const r = lerp(r0, r1, i / (pts.length - 1)), rb = lerp(r0, r1, (i + 1) / (pts.length - 1));
      const ra = ring(a, dir, r), rbb = ring(b, dir, rb);
      for (let k = 0; k < ra.length - 1; k++) push(ra[k], ra[k + 1]);
      if (i === pts.length - 2) for (let k = 0; k < rbb.length - 1; k++) push(rbb[k], rbb[k + 1]);
      for (const k of [0, 4, 7, 11]) push(ra[k], rbb[k]);
      push(a, b); // axis
    }
  }
  return segs(flat, QSM_COL, 1);
}

export default {
  async build(ctx) {
    mobile = ctx.mobile;
    const scene = makeScene();
    sceneRef = scene;
    gridObj = grid(30, 0.25, 4); scene.add(gridObj);
    buildForest(scene);

    // ---- point cloud ----
    const buf = await (await fetch(ctx.asset('data/tree_pointcloud.bin'))).arrayBuffer();
    const n = new DataView(buf).getUint32(0, true);
    const P = new Float32Array(buf, 4, n * 3);
    const C = new Uint8Array(buf, 4 + n * 12, n * 3);
    total = n;
    let zmin = 1e9, zmax = -1e9;
    for (let i = 0; i < n; i++) { zmin = Math.min(zmin, P[i * 3 + 2]); zmax = Math.max(zmax, P[i * 3 + 2]); }
    const s = TREE_H / (zmax - zmin);
    // stem base (median xy of lowest 3 cm) goes on the pot centre
    let bx = 0, by = 0, bc = 0;
    for (let i = 0; i < n; i++) if (P[i * 3 + 2] < zmin + 0.03) { bx += P[i * 3]; by += P[i * 3 + 1]; bc++; }
    bx /= bc; by /= bc;
    const baseY = SOIL_Y - 0.01;
    const toWorld = v => new THREE.Vector3((v.x - bx) * s, (v.z - zmin) * s + baseY, -(v.y - by) * s);

    const pos = new Float32Array(n * 3), col = new Float32Array(n * 3), az = new Float32Array(n);
    const head = new THREE.Vector3(SCAN.x, HEAD_Y, SCAN.z);
    a0 = Math.atan2(0 - head.z, 0 - head.x);
    for (let i = 0; i < n; i++) {
      const x = (P[i * 3] - bx) * s, y = (P[i * 3 + 2] - zmin) * s + baseY, z = -(P[i * 3 + 1] - by) * s;
      pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z;
      for (let k = 0; k < 3; k++) col[i * 3 + k] = Math.min(1, C[i * 3 + k] / 255 * 1.4 + 0.08);
      let a = Math.atan2(z - head.z, x - head.x) - a0;
      a = Math.atan2(Math.sin(a), Math.cos(a));
      az[i] = a;
    }
    // colours are sRGB-ish: convert to linear so the output pass returns the intended values
    for (let i = 0; i < col.length; i++) col[i] = Math.pow(col[i], 2.2);
    sorted = Float32Array.from(az).sort();
    azMin = sorted[0]; azMax = sorted[n - 1];
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('az', new THREE.BufferAttribute(az, 1));
    const green = new THREE.Color(PAL.plant);
    pmat = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG,
      uniforms: { uSweep: { value: -10 }, uSize: { value: 0.006 }, uPix: { value: 800 }, uTrue: { value: 0 }, uDim: { value: 1 }, uGreen: { value: green } },
    });
    pts = new THREE.Points(g, pmat);
    pts.frustumCulled = false;
    scene.add(pts);

    // ---- pot (line drawing) ----
    const pot = new THREE.Group();
    pot.add(circle(POT_R1, PAL.line, 48, 0, POT_TOP, 0), circle(POT_R1 - 0.012, PAL.line, 48, 0, POT_TOP - 0.02, 0, 0.6),
      circle(POT_R0, PAL.line, 40, 0, 0, 0), circle(POT_R1 - 0.02, PAL.soil, 40, 0, SOIL_Y, 0));
    const pf = [];
    for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2; pf.push(Math.cos(a) * POT_R0, 0, Math.sin(a) * POT_R0, Math.cos(a) * POT_R1, POT_TOP, Math.sin(a) * POT_R1); }
    pot.add(segs(pf, PAL.line, 0.55));
    const sf = [], rs = POT_R1 - 0.02;   // soil-surface hatch
    for (let c = -rs; c <= rs; c += 0.03) { const h = Math.sqrt(Math.max(0, rs * rs - c * c)); sf.push(c, SOIL_Y, -h, c, SOIL_Y, h); }
    const soilHatch = segs(sf, PAL.soil, 0.6); soilHatch.rotation.y = Math.PI / 4; soilHatch.position.y = 0;
    pot.add(soilHatch);
    scene.add(pot);
    this._pot = pot;
    // soil core outline (foreshadows the next sheet): dashed cylinder inside the pot
    const cf = [], cr = 0.035, cx = 0.07;
    for (let i = 0; i < 24; i++) { const a = i / 24 * Math.PI * 2, b = (i + 1) / 24 * Math.PI * 2;
      for (const y of [SOIL_Y, 0.04]) cf.push(cx + Math.cos(a) * cr, y, Math.sin(a) * cr, cx + Math.cos(b) * cr, y, Math.sin(b) * cr); }
    for (let i = 0; i < 4; i++) { const a = i / 4 * Math.PI * 2 + 0.4; cf.push(cx + Math.cos(a) * cr, SOIL_Y, Math.sin(a) * cr, cx + Math.cos(a) * cr, 0.04, Math.sin(a) * cr); }
    const cg = new THREE.BufferGeometry(); cg.setAttribute('position', new THREE.Float32BufferAttribute(cf, 3));
    this._core = new THREE.LineSegments(cg, new THREE.LineBasicMaterial({ color: PAL.soil, transparent: true, opacity: 1 }));
    scene.add(this._core);

    // ---- tripod + FARO head ----
    const tri = new THREE.Group();
    const top = new THREE.Vector3(0, HEAD_Y - 0.26, 0), tf = [];
    for (let i = 0; i < 3; i++) { const a = i / 3 * Math.PI * 2 + 0.4; tf.push(top.x, top.y, top.z, Math.cos(a) * 0.5, 0, Math.sin(a) * 0.5); tf.push(Math.cos(a) * 0.5, 0, Math.sin(a) * 0.5, Math.cos(a) * 0.5, 0.03, Math.sin(a) * 0.5); }
    tf.push(0, top.y, 0, 0, HEAD_Y - 0.12, 0);              // centre column
    tf.push(0, top.y - 0.25, 0, 0, top.y, 0);
    for (let i = 0; i < 3; i++) { const a = i / 3 * Math.PI * 2 + 0.4; tf.push(0, top.y - 0.25, 0, Math.cos(a) * 0.17, top.y - 0.35 + 0.1 * 0.3, Math.sin(a) * 0.17); }
    tri.add(segs(tf, PAL.line, 0.85));
    const headGrp = new THREE.Group();
    const box = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(0.11, 0.24, 0.2)), new THREE.LineBasicMaterial({ color: PAL.window }));
    headGrp.add(box);
    const mir = circle(0.05, PAL.wall, 24); mir.rotation.z = Math.PI / 2; mir.position.x = 0.056; headGrp.add(mir);
    const mir2 = circle(0.05, PAL.wall, 24); mir2.rotation.z = Math.PI / 2; mir2.position.x = -0.056; headGrp.add(mir2);
    headGrp.position.set(0, HEAD_Y, 0);
    tri.add(headGrp);
    tri.add(circle(0.06, PAL.line, 20, 0, HEAD_Y - 0.12, 0));
    tri.position.copy(SCAN);
    scene.add(tri);
    this._head = headGrp;

    // ---- laser sweep plane (rotates about the scanner's vertical axis) ----
    sweepGrp = new THREE.Group();
    sweepGrp.position.copy(head);
    const R = 3.6, yb = -HEAD_Y, yt = 2.0 - HEAD_Y;
    sweepMat = new THREE.LineBasicMaterial({ color: PAL.wall, transparent: true, opacity: 0.9 });
    const sl = [];
    for (let k = 0; k <= 8; k++) { const y = lerp(yb, yt, k / 8); sl.push(0, 0, 0, R, y, 0); }
    sl.push(R, yb, 0, R, yt, 0);
    sweepGrp.add(new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(sl, 3)), sweepMat));
    const fg = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, R, yb, 0, R, yt, 0], 3));
    sweepFill = new THREE.MeshBasicMaterial({ color: PAL.wall, transparent: true, opacity: 0.08, side: THREE.DoubleSide, depthWrite: false });
    sweepGrp.add(new THREE.Mesh(fg, sweepFill));
    scene.add(sweepGrp);
    // swept arc on the ground (dashed construction feel)
    const arcPts = [];
    for (let k = 0; k <= 64; k++) { const a = a0 + lerp(-1.4, 1.4, k / 64); arcPts.push(new THREE.Vector3(head.x + Math.cos(a) * 1.0, 0.005, head.z + Math.sin(a) * 1.0)); }
    this._arc = polyline(arcPts, PAL.wall, false, 0.5); scene.add(this._arc);
    // dashed line of sight scanner -> sapling
    const los = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(head.x, 0.004, head.z), new THREE.Vector3(0, 0.004, 0)]), new THREE.LineDashedMaterial({ color: PAL.muted, dashSize: 0.06, gapSize: 0.05 }));
    los.computeLineDistances(); scene.add(los); this._los = los;

    // ---- QSM ----
    const q = estimateQSM(P, n);            // only used to anchor the notes
    // her real TreeQSM model of this sapling (rTwig-corrected cylinders, November scan), same coordinates as the cloud
    const cyl = await (await fetch(ctx.asset('data/tc27_qsm.json'))).json();
    cyl.sort((a, b) => a[7] - b[7]);
    {
      const flat = [], SEG = 10;
      const ringAt = (c, dir, r) => {
        const a = Math.abs(dir.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
        const u = a.clone().cross(dir).normalize(), v = dir.clone().cross(u).normalize(), out = [];
        for (let i = 0; i <= SEG; i++) { const th = i / SEG * Math.PI * 2; out.push(c.clone().addScaledVector(u, Math.cos(th) * r).addScaledVector(v, Math.sin(th) * r)); }
        return out;
      };
      const push = (p, q2) => flat.push(p.x, p.y, p.z, q2.x, q2.y, q2.z);
      for (const c of cyl) {
        const A = toWorld({ x: c[0], y: c[1], z: c[2] }), B = toWorld({ x: c[3], y: c[4], z: c[5] });
        const dir = B.clone().sub(A).normalize(), r = Math.max(0.004, c[6] * s * 1.6);
        const ra = ringAt(A, dir, r), rb = ringAt(B, dir, r);
        for (let k = 0; k < SEG; k++) { push(ra[k], ra[k + 1]); push(rb[k], rb[k + 1]); }
        for (const k of [0, 3, 5, 8]) push(ra[k], rb[k]);
      }
      qsm = segs(flat, QSM_COL, 1);
    }
    qsmLen = qsm.geometry.attributes.position.count;
    scene.add(qsm);
    // box counting: wire boxes on the voxels the scan fills, at three box sizes
    {
      let mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
      for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { const v = pos[i * 3 + k]; if (v < mn[k]) mn[k] = v; if (v > mx[k]) mx[k] = v; }
      const L = Math.max(mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]);
      this._boxes = [4, 8, 16].map(div => {
        const sz = L / div, seen = new Set(), flat = [];
        for (let i = 0; i < n; i++) {
          const a = Math.floor((pos[i * 3] - mn[0]) / sz), b = Math.floor((pos[i * 3 + 1] - mn[1]) / sz), c = Math.floor((pos[i * 3 + 2] - mn[2]) / sz);
          const key = a + ',' + b + ',' + c; if (seen.has(key)) continue; seen.add(key);
          const x0 = mn[0] + a * sz, y0 = mn[1] + b * sz, z0 = mn[2] + c * sz, x1 = x0 + sz, y1 = y0 + sz, z1 = z0 + sz;
          flat.push(x0,y0,z0,x1,y0,z0, x1,y0,z0,x1,y0,z1, x1,y0,z1,x0,y0,z1, x0,y0,z1,x0,y0,z0,
                    x0,y1,z0,x1,y1,z0, x1,y1,z0,x1,y1,z1, x1,y1,z1,x0,y1,z1, x0,y1,z1,x0,y1,z0,
                    x0,y0,z0,x0,y1,z0, x1,y0,z0,x1,y1,z0, x1,y0,z1,x1,y1,z1, x0,y0,z1,x0,y1,z1);
        }
        const o = segs(flat, PAL.window, 0.55); o.visible = false; scene.add(o);
        return { o, count: seen.size, div };
      });
      this._boxNotes = this._boxes.map(b => note(scene, `box size 1/${b.div}: ${b.count} boxes`, new THREE.Vector3(0, mx[1] * 0.85, 0), new THREE.Vector3(0.18, 0.06, 0), 0x0b5d7a, 0.07));
    }
    const mainW = q.main.map(toWorld);
    const midStem = mainW[Math.floor(mainW.length * 0.35)];

    // ---- notes ----
    const tip = mainW[mainW.length - 1];
    this._nFaro = note(scene, 'FARO Focus Premium 350', head.clone().add(new THREE.Vector3(0, 0.13, 0)), new THREE.Vector3(0.25, 0.3, 0), PAL.label, 0.09);
    this._nTC = note(scene, 'TC27', tip.clone(), new THREE.Vector3(-0.4, 0.05, 0), PAL.label, 0.09);
    this._nPts = note(scene, '71,609 points', new THREE.Vector3(0, 1.3, 0), new THREE.Vector3(-0.55, 0.2, 0), PAL.plant, 0.075);
    this._nSw = note(scene, 'FARO SCENE +\nCloudCompare', new THREE.Vector3(0.05, 0.75, 0), new THREE.Vector3(0.45, -0.1, 0), PAL.window, 0.13);
    this._nQ = note(scene, 'QSM path fraction = 0.66', midStem.clone(), new THREE.Vector3(0.1, -0.1, 0), 0x6b3d00, 0.07);
    this._nR = note(scene, 'box dimension Db = 1.62', mainW[Math.floor(mainW.length * 0.7)].clone(), new THREE.Vector3(0.24, -0.3, 0), 0x6b3d00, 0.07);

    scene.traverse(o => {
      if ((o.isLine || o.isLineSegments) && o.renderOrder === 0) { o.material.transparent = true; o.renderOrder = 1; }
      else if (o.isSprite) o.renderOrder = 2;
    });
    inkLines(scene, 1);
    cam = makeCamera(38);
    this._applyOffset(ctx.width, ctx.height);
    return { scene, camera: cam };
  },

  _applyOffset(w, h) {
    if (!cam) return;
    if (mobile || w < 760) cam.clearViewOffset();
    else cam.setViewOffset(w, h, w * SHIFT, 0, w, h);
    cam.aspect = w / h; cam.updateProjectionMatrix();
  },
  resize(w, h) { this._applyOffset(w, h); },

  _sweep(t) {
    // sweep angle relative to the sapling's direction; slow across the tree
    const lo = azMin - 0.01, hi = azMax + 0.01;
    if (t < 0.14) return lerp(-1.6, lo, ease.out(seg(t, 0.03, 0.14)));
    if (t < 0.52) return lerp(lo, hi, seg(t, 0.14, 0.52));
    return lerp(hi, 1.6, ease.in(seg(t, 0.52, 0.62)));
  },

  update(t, dt, ctx) {
    const T = t; t = Math.min(t, 0.74);   // old timeline up to 0.74; after that: box counting while the camera keeps orbiting
    setPaint(forest, PAINT);
    gridObj.traverse(o => { if (o.material) { o.material.transparent = true; o.material.opacity = 0.25; } });
    const sw = this._sweep(t);
    pmat.uniforms.uSweep.value = sw;
    pmat.uniforms.uTrue.value = ease.inOut(seg(t, 0.5, 0.62));
    pmat.uniforms.uDim.value = 1 - 0.25 * seg(t, 0.6, 0.68) + 0.25 * seg(t, 0.8, 0.86);
    pmat.uniforms.uSize.value = mobile ? 0.007 : 0.005;
    const dbh = ctx.renderer.getDrawingBufferSize(tmpV).y || ctx.height;
    pmat.uniforms.uPix.value = dbh / (2 * Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2));

    const scanning = t < 0.64;
    sweepGrp.visible = scanning && t > 0.02;
    sweepGrp.rotation.y = -(a0 + sw);
    const fade = 1 - seg(t, 0.58, 0.64);
    sweepMat.opacity = 0.9 * fade; sweepFill.opacity = 0.09 * fade;
    this._head.rotation.y = -(a0 + sw);
    reveal(this._arc, seg(t, 0.03, 0.62));
    reveal(this._core, seg(t, 0.8, 0.88));

    // QSM draws itself along stem then branches
    const qk = ease.inOut(seg(T, 0.58, 0.76));
    qsm.geometry.setDrawRange(0, Math.floor(qsmLen * qk / 2) * 2);
    qsm.visible = qk > 0;

    this._nFaro.set(seg(t, 0.05, 0.1) * (1 - seg(t, 0.5, 0.56)));
    this._nTC.set(0);   // client: no TC27 label
    this._nPts.set(seg(t, 0.5, 0.55) * (1 - seg(t, 0.62, 0.66)));
    this._nSw.set(seg(t, 0.52, 0.56) * (1 - seg(t, 0.62, 0.66)));
    this._nQ.set(seg(T, 0.64, 0.68) * (1 - seg(T, 0.77, 0.79)));
    this._nR.set(seg(T, 0.9, 0.93));
    const bi = T < 0.78 ? -1 : T < 0.83 ? 0 : T < 0.88 ? 1 : 2;
    this._boxes.forEach((b, i) => { b.o.visible = i === bi; });
    this._boxNotes.forEach((nn, i) => nn.set(i === bi ? 1 : 0));
    pmat.uniforms.uDim.value *= 1 - 0.35 * seg(T, 0.75, 0.78);

    // ---- camera: from behind the scanner, orbit round the sapling, then drop to the pot ----
    const ang0 = a0 + Math.PI;                 // direction from tree back to scanner
    const k = ease.inOut(seg(t, 0.0, 0.8));
    const ang = ang0 - 0.55 - k * 3.2;
    const dist = lerp(5.6, 3.5, ease.inOut(seg(t, 0.0, 0.45)));
    const camY = lerp(2.3, 1.35, ease.inOut(seg(t, 0.0, 0.6)));
    const head = sweepGrp.position;
    const look = new THREE.Vector3(head.x * 0.4, 0.85, head.z * 0.4).lerp(new THREE.Vector3(0, 1.0, 0), ease.inOut(seg(t, 0.05, 0.4)));
    const p = new THREE.Vector3(Math.cos(ang) * dist, camY, Math.sin(ang) * dist);
    // drop to the base of the pot
    const d = ease.inOut(seg(t, 0.76, 0.92));
    const pd = new THREE.Vector3(Math.cos(ang) * 1.05, 0.3, Math.sin(ang) * 1.05);
    p.lerp(pd, d);
    look.lerp(new THREE.Vector3(0, 0.22, 0), d);
    { const ex = (T - 0.74) * 2.6 * (T > 0.74 ? 1 : 0), c0 = Math.cos(ex), s0 = Math.sin(ex);   // keep orbiting during box counting
      const x = p.x, z = p.z; p.x = x * c0 - z * s0; p.z = x * s0 + z * c0; }
    cam.position.copy(p);
    cam.lookAt(look);
    cam.updateMatrixWorld();
    const right = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0);
    const up = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 1);
    for (const nn of notes) if (nn.g.visible) nn.place(right, up);
    for (const c of crowns) if (c.material.userData.paint && c.geometry.type === 'PlaneGeometry' && c.geometry.parameters.width === c.geometry.parameters.height) c.quaternion.copy(cam.quaternion);
    for (const c of crowns) if (c.geometry.parameters.width !== c.geometry.parameters.height) c.rotation.y = Math.atan2(cam.position.x - c.position.x, cam.position.z - c.position.z);
    this._look = look;
  },

  focus(t) {
    if (!cam) return [0.45, 0.5];
    const v = new THREE.Vector3(0.07, 0.95, 0).project(cam);
    return [clamp((v.x + 1) / 2, 0.05, 0.95), clamp((1 - v.y) / 2, 0.05, 0.95)];
  },

  readout(t) {
    if (!sorted) return 'PTS 0';
    const sw = this._sweep(t);
    let lo = 0, hi = sorted.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (sorted[m] <= sw) lo = m + 1; else hi = m; }
    return `PTS ${lo.toLocaleString('en-US')} / ${total.toLocaleString('en-US')}`;
  },
};
