// Scroll engine. One canvas, one active stage at a time.
// Each stage owns its own scene + camera; the core handles scrolling, the CAD "zoom window"
// transition between sheets, the title block HUD, the layer panel and the content panel.
import * as THREE from 'three';
import { clamp, seg, ease } from './cad.js';

const STAGE_VH = 120;      // scroll length of one sheet, in % of viewport height
const EXIT_AT = 0.9;      // local t where the zoom-out-to-next-sheet starts
const ENTER_TO = 0.08;     // local t where the fade-in from the previous sheet ends

export async function start({ stages, content }) {
  const canvas = document.getElementById('gl');
  const params = new URLSearchParams(location.search);
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: params.has('still') });
  } catch (e) {
    document.body.classList.add('no-gl');
    return;
  }
  const mobile = matchMedia('(max-width: 760px)').matches;
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  renderer.setSize(innerWidth, innerHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const N = stages.length;
  // per-sheet scroll length (TLS gets more room: sweep, QSM and box counting)
  const LEN = { tls: 2.4 };
  const W = stages.map(st => LEN[st.id] || 1), WT = W.reduce((a, b) => a + b, 0);
  const CUM = W.reduce((a, w, i) => (a.push((a[i] || 0) + w), a), [0]).map(v => v / WT);   // start of each sheet, 0..1
  document.getElementById('scroller').style.height = `${WT * STAGE_VH}vh`;
  const ctx = { THREE, renderer, mobile, asset: p => `assets/${(window.ASSET_ALIAS || {})[p] || p}`, width: innerWidth, height: innerHeight };

  // ---------- lazy build ----------
  const built = new Map();
  let nbQ = false;
  async function ensure(i) {
    if (i < 0 || i >= N) return null;
    const st = stages[i];
    if (!built.has(st.id)) {
      built.set(st.id, (async () => {
        try { const r = await st.build(ctx); st._scene = r.scene; st._camera = r.camera; }
        catch (e) { console.error('[stage ' + st.id + ']', e); st._failed = true; }
        return st;
      })());
    }
    return built.get(st.id);
  }

  // ---------- HUD ----------
  const $ = id => document.getElementById(id);
  const panel = $('panel');
  const hero = $('hero');
  const sw = $('seework');

  let shownPanel = -1;
  function showPanel(i) {
    if (i === shownPanel) return;
    shownPanel = i;
    const c = content[stages[i].id];
    panel.classList.remove('in');
    setTimeout(() => {
      panel.innerHTML = c ? c.html : '';
      panel.scrollTop = 0;
      panel.classList.toggle('empty', !c);
      requestAnimationFrame(() => panel.classList.add('in'));
    }, 180);
  }

  // ---------- scroll ----------
  const maxScroll = () => document.documentElement.scrollHeight - innerHeight;
  const tourEnd = () => $('scroller').offsetHeight - innerHeight;
  let target = 0, current = 0;
  const readScroll = () => { target = clamp(scrollY / Math.max(1, tourEnd())); };
  addEventListener('scroll', readScroll, { passive: true });
  readScroll(); current = target;

  // ---------- "one scroll = one shot": each wheel tick / swipe / key plays to the next stop like a video ----------
  const REST = { city: 0, nursery: 0.55, tls: 0.7, genes: 0.7 };
  const stops = stages.map((st, i) => CUM[i] + (REST[st.id] ?? 0.6) * W[i] / WT);
  let anim = null;                                     // { from, to, t0, dur }
  const easeIO = x => 0.5 - Math.cos(Math.PI * x) / 2;   // gentle sine ease, steady in the middle
  function playTo(k) {
    k = Math.max(0, Math.min(stops.length - 1, k));
    const from = scrollY / Math.max(1, tourEnd()), to = stops[k];
    if (Math.abs(to - from) < 1e-4) return;
    const SHOT = { nursery: 4500, tls: 9000, genes: 5000 };   // ms per forward shot; TLS is slow so the laser sweep reads clearly
    const fwd = to > from;
    anim = { from, to, t0: performance.now(), dur: fwd ? (SHOT[stages[k].id] || 4500) : 2600 };
  }
  const stopIndex = () => { const p = scrollY / Math.max(1, tourEnd()); let k = 0; stops.forEach((v, i) => { if (p >= v - 0.02) k = i; }); return k; };
  const inTour = () => scrollY < tourEnd() - 2;
  function step(dir, e) {
    const k = stopIndex(), p = scrollY / Math.max(1, tourEnd());
    if (dir > 0 && k === stops.length - 1 && p >= stops[k] - 0.01) return false;   // last stop: let the page scroll on to the field notes
    if (dir < 0 && !inTour()) return false;                                         // inside the field notes: normal scrolling
    if (e) e.preventDefault();
    if (anim) return true;
    playTo(dir > 0 ? (p < stops[k] - 0.01 ? k : k + 1) : (p > stops[k] + 0.01 ? k : k - 1));
    return true;
  }
  // "Research" = a guided tour: play each sheet at normal pace, pause to read, stop at the genes sheet.
  let tourQ = [], tourTimer = 0;
  const READ_MS = 4500;
  const stopTour = () => { tourQ = []; anim = null; clearTimeout(tourTimer); };   // any user input hands control back
  const cancelAll = stopTour;
  document.querySelectorAll('#top nav a:not([data-go=research]), #top .brand').forEach(a => a.addEventListener('click', cancelAll, true));
  function tourNext() { if (tourQ.length) playTo(tourQ.shift()); }
  document.querySelectorAll('[data-go=research]').forEach(a => a.onclick = e => {
    e.preventDefault(); stopTour();
    if (!inTour()) { scrollTo(0, 0); target = current = 0; tourQ = [1, 2, 3].filter(k => k < stops.length); return tourNext(); }
    const now = stopIndex(), p = scrollY / Math.max(1, tourEnd());
    const from = inTour() && p >= stops[now] - 0.01 ? now + 1 : (inTour() ? now : 1);
    for (let k = Math.max(1, from); k < stops.length; k++) tourQ.push(k);
    tourNext();
  });
  if (sw) sw.onclick = e => { e.preventDefault(); stopTour(); playTo(1); };
  ['wheel', 'touchstart', 'keydown', 'pointerdown'].forEach(ev => addEventListener(ev, stopTour, { passive: true, capture: true }));
  document.querySelectorAll('[data-go=about]').forEach(a => a.onclick = e => { e.preventDefault(); scrollTo({ top: 0, behavior: 'smooth' }); });
  function runAnim() {
    if (!anim) return false;
    const x = Math.min(1, (performance.now() - anim.t0) / anim.dur);
    const p = anim.from + (anim.to - anim.from) * easeIO(x);
    scrollTo(0, p * tourEnd()); target = current = p;
    if (x >= 1) { anim = null; if (tourQ.length) tourTimer = setTimeout(tourNext, READ_MS); }
    return true;
  }

  addEventListener('resize', () => {
    renderer.setSize(innerWidth, innerHeight);
    ctx.width = innerWidth; ctx.height = innerHeight;
    for (const st of stages) {
      if (st._camera && st._camera.isPerspectiveCamera) { st._camera.aspect = innerWidth / innerHeight; st._camera.updateProjectionMatrix(); }
      st.resize && st.resize(innerWidth, innerHeight, ctx);
    }
  });

  const zw = $('zoomwin');
  const clock = new THREE.Clock();
  let frozen = null;           // { i, t } when testing with ?stage=&t=
  if (params.has('stage')) {
    const i = Math.max(0, stages.findIndex(s => s.id === params.get('stage')));
    frozen = { i, t: parseFloat(params.get('t') || '0.5') };
  }

  // Render one frame for global progress p (or a frozen stage/t).
  async function frame(dt) {
    let i, t;
    if (frozen) ({ i, t } = frozen);
    else {
      i = 0; while (i < N - 1 && current >= CUM[i + 1]) i++;
      t = (current - CUM[i]) / (CUM[i + 1] - CUM[i]);
      if (i === N - 1 && current >= 0.999) t = 1;
    }
    const st = stages[i];
    await ensure(i);
    if (!nbQ) { nbQ = true; (window.requestIdleCallback || setTimeout)(() => { nbQ = false; ensure(i - 1); ensure(i + 1); }); }   // neighbours after the first frame
    showPanel(i);

    // hero (first sheet only): fades out as the tour starts
    const heroK = i === 0 ? 1 - seg(t, 0.28, 0.42) : 0;
    hero.style.opacity = String(heroK);
    hero.style.setProperty('--hy', `${(1 - heroK) * -30}px`);
    hero.style.visibility = heroK > 0.01 ? 'visible' : 'hidden';
    panel.style.visibility = i === 0 ? 'hidden' : 'visible';
    $('progress').style.transform = `scaleX(${frozen ? CUM[i] + t * W[i] / WT : current})`;

    if (st._failed || !st._scene) { renderer.clear(); return; }
    st.update && st.update(t, dt, ctx);

    // CAD zoom-window transition (not after the last sheet)
    const last = i === N - 1;
    const exitK = last ? 0 : ease.inOut(seg(t, EXIT_AT, 1));
    const enterK = i === 0 ? 1 : ease.out(seg(t, 0, ENTER_TO));
    const f = st.focus ? st.focus(t) : [0.5, 0.5];
    canvas.style.transformOrigin = `${f[0] * 100}% ${f[1] * 100}%`;
    canvas.style.transform = 'none';   // plain dip between scenes (the old zoom made the outgoing scene look doubled)
    canvas.style.opacity = String(Math.min(enterK, 1 - exitK * 0.95));
    if (false) {
      const s = 4 + exitK * 120;
      zw.style.display = 'block';
      zw.style.left = `calc(${f[0] * 100}% - ${s / 2}vmin)`; zw.style.top = `calc(${f[1] * 100}% - ${s / 2}vmin)`;
      zw.style.width = zw.style.height = `${s}vmin`;
      zw.style.opacity = String(1 - exitK);
    } else zw.style.display = 'none';

    renderer.render(st._scene, st._camera);
  }

  // Test hook for screenshots: await window.__show('tls', 0.5)
  window.__show = async (id, t) => { frozen = { i: stages.findIndex(s => s.id === id), t }; await ensure(frozen.i); await frame(0.016); return true; };

  if (params.has('still')) { await frame(0.016); document.body.classList.add('ready'); return; }

  let busy = false;
  renderer.setAnimationLoop(async () => {
    if (busy) return; busy = true;
    const dt = Math.min(0.05, clock.getDelta());
    if (!runAnim()) current += (target - current) * Math.min(1, dt * 6);
    if (Math.abs(target - current) < 1e-5) current = target;
    if (anim || scrollY < tourEnd() + innerHeight) await frame(dt);   // skip drawing while the page below covers the canvas
    busy = false;
  });
  document.body.classList.add('ready');
}
