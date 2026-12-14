// Genes: one simple summary scene. The camera pulls back from the TLS sapling to the two oaks of the genomics work,
// standing in the same painted pine wood. Leader arrows run from tissues (catkin, acorn, twig, bud, leaf, pollen,
// cork, wood, root) to small round boxes that list the LBD genes whose expression PEAKS in that tissue.
// Data: Spurthi's public RNA-seq summaries (qr_tissue_means.csv, qs_tissue_counts.csv, qs_root_means.csv), computed once
// and written here so the page stays light. "Peaks in" = the tissue where that gene's own level is highest
// (a within-gene comparison, as in her manuscript), up to five genes listed, most tissue-specific first.
import * as THREE from 'three';
import { PAL } from '../palette.js';
import { skyDome, paintMat, blob, setPaint, INK } from '../paint.js';
import { makeScene, makeCamera, reveal, seg, ease, lerp, rng } from '../cad.js';
import { buildRedOak, buildCorkOak } from './_oak_trees.js';
import { frameAt } from './_drone_model.js';

const RED = new THREE.Vector3(-6.5, 0, 0), CORK = new THREE.Vector3(9, 0, -1);

// [tree, tissue label, anchor (offset from trunk base, metres), genes, +more]
const BOXES = [
  ['r', 'Catkin',        [-2.5, 15.5, 0], ['QrLBD26', 'QrLBD39', 'QrLBD20', 'QrLBD21', 'QrLBD6'], 3],
  ['r', 'Acorn',         [3.0, 12.0, 0],  ['QrLBD31', 'QrLBD9', 'QrLBD40', 'QrLBD7', 'QrLBD38'], 3],
  ['r', 'Young twig',    [-4.0, 10.5, 0], ['QrLBD33', 'QrLBD42', 'QrLBD29', 'QrLBD24', 'QrLBD11'], 1],
  ['r', 'Bud',           [0.5, 18.5, 0],  ['QrLBD1', 'QrLBD5'], 0],
  ['r', 'Root (EST reads)', [0, 0.2, 0],  ['QrLBD7', 'QrLBD11', 'QrLBD15', 'QrLBD24', 'QrLBD42'], 0],
  ['c', 'Leaf',          [-3.5, 9.5, 0],  ['QsLBD30', 'QsLBD21', 'QsLBD16', 'QsLBD11', 'QsLBD7'], 0],
  ['c', 'Pollen',        [5.5, 9.0, 0],   ['QsLBD31', 'QsLBD33', 'QsLBD35', 'QsLBD36', 'QsLBD37'], 1],
  ['c', 'Cork',          [0.6, 3.0, 0.6], ['QsLBD26', 'QsLBD18', 'QsLBD8', 'QsLBD25', 'QsLBD27'], 2],
  ['c', 'Wood',          [0.2, 1.6, 0.6], ['QsLBD28', 'QsLBD2', 'QsLBD17', 'QsLBD14', 'QsLBD19'], 7],
  ['c', 'Root tip',      [0.4, 0.1, 0],   ['QsLBD16', 'QsLBD36', 'QsLBD9', 'QsLBD17', 'QsLBD8'], 4],
];
// screen side the box sits on, as a fraction of the viewport (desktop), per box index
const DESK = [[0.01, 0.10], [0.01, 0.27], [0.01, 0.44], [0.01, 0.61], [0.01, 0.78],
              [0.505, 0.10], [0.505, 0.27], [0.505, 0.44], [0.505, 0.61], [0.505, 0.78]];

let GD = null, CL = null;          // per-gene data (lbd_genes.json) and chromosome / scaffold lengths
const CAND = ['QrLBD36', 'QsLBD25'];
const REL = [['Cork oak vs red oak', 96], ['Poplar', 73], ['Rice', 64], ['Arabidopsis', 61]];
const LOCN = ['Cytoplasm', 'Nucleus', 'Extracellular', 'Cell membrane', 'Mitochondrion', 'Plastid', 'ER', 'Vacuole', 'Golgi', 'Peroxisome'];
const LOCC = ['#e0b45a', '#2f6f4f', '#9bb7d4', '#c98bb9', '#d9764a', '#8fbf6a', '#b0a08a', '#7fa3a8', '#c9c06a', '#a58ad0'];

function pie(vals, size = 120) {
  // vals: DeepLoc scores (independent per compartment); shown as their share of the total
  const tot = vals.reduce((x, y) => x + y, 0); let a0 = -Math.PI / 2, d = '';
  vals.forEach((v, i) => {
    const a1 = a0 + v / tot * Math.PI * 2, r = size / 2, c = r;
    const x0 = c + r * Math.cos(a0), y0 = c + r * Math.sin(a0), x1 = c + r * Math.cos(a1), y1 = c + r * Math.sin(a1);
    d += `<path d="M${c},${c} L${x0},${y0} A${r},${r} 0 ${a1 - a0 > Math.PI ? 1 : 0} 1 ${x1},${y1} Z" fill="${LOCC[i]}"><title>${LOCN[i]} ${v.toFixed(2)}</title></path>`;
    a0 = a1;
  });
  const top = vals.map((v, i) => [v, i]).sort((x, y) => y[0] - x[0]).slice(0, 3);
  return `<div class="pie"><svg viewBox="0 0 ${size} ${size}" width="${size}" height="${size}">${d}</svg><div>${top.map(([v, i]) => `<p><i style="background:${LOCC[i]}"></i>${LOCN[i]} <b>${Math.round(v / tot * 100)}%</b></p>`).join('')}</div></div>`;
}

const boxSz = [];
function mapSVG(sp) {
  // vertical chromosomes in a grid, like her Figure 3; names sit beside the ticks and are clickable
  const qr = sp === 'qr', genes = Object.entries(GD).filter(([n]) => n.startsWith(qr ? 'Qr' : 'Qs'));
  const L = CL[sp], keys = qr ? Object.keys(L) : Object.keys(L).sort((x, y) => L[y] - L[x]);
  const narrow = innerWidth < 600;   // phones: fewer columns and a narrower map, so names stay large enough to tap
  const cols = narrow ? (qr ? 3 : 4) : (qr ? 6 : 8), W = narrow ? 360 : 660, cw = W / cols, H = qr ? 150 : 62, rowH = H + (qr ? 48 : 40), max = Math.max(...Object.values(L));
  const fs = qr ? 8.5 : 7, gap = fs + 1.5;
  let g = '';
  keys.forEach((k, i) => {
    const cx = (i % cols) * cw + cw * (qr ? 0.5 : 0.3), y0 = 18 + Math.floor(i / cols) * rowH, h = Math.max(6, L[k] / max * H);
    g += `<text x="${cx}" y="${y0 - 6}" class="ct">${qr ? k : k.replace('NW_0270', '')}</text><rect x="${cx - 4}" y="${y0}" width="8" height="${h}" rx="4" class="chr"/>`;
    const gs = genes.filter(([, v]) => v.chr === k).sort((x, y) => x[1].s - y[1].s);
    const sides = [[], []];
    gs.forEach((e, j) => sides[qr ? j % 2 : 1].push(e));
    sides.forEach((list, sd) => {
      let last = -1e9;
      list.forEach(([n, v]) => {
        const ty = y0 + v.s / 1e6 / L[k] * h, ly = Math.max(ty, last + gap); last = ly;
        const cl = CAND.includes(n) ? 'cand' : v.cls.includes('II') ? 'c2' : 'c1';
        const x1 = sd ? cx + 4 : cx - 4, x2 = sd ? cx + 12 : cx - 12;
        g += `<g class="gt" data-g="${n}"><line x1="${cx - 4}" x2="${cx + 4}" y1="${ty}" y2="${ty}" class="${cl}"/><polyline points="${x1},${ty} ${x2},${ly}" class="ld ${cl}"/>` +
             `<rect x="${sd ? x2 : x2 - 42}" y="${ly - gap / 2}" width="42" height="${gap}" fill="transparent" stroke="none"/><text x="${sd ? x2 + 1.5 : x2 - 1.5}" y="${ly + fs * 0.35}" text-anchor="${sd ? 'start' : 'end'}" class="gn ${cl}" style="font-size:${fs}px">${n}</text></g>`;
      });
    });
  });
  const rows = Math.ceil(keys.length / cols);
  return `<svg viewBox="0 0 ${W} ${rows * rowH + 10}" class="chrsvg">${g}</svg>`;
}

function geneHTML(n) {
  const v = GD[n]; if (!v) return '';
  const pos = `${v.chr}: ${(v.s / 1e6).toFixed(2)} to ${(v.e / 1e6).toFixed(2)} Mb`;
  return `<div class="gd"><div class="gh"><b>${n}</b><span>${v.cls}</span>${CAND.includes(n) ? '<span class="cd">rooting candidate</span>' : ''}</div>
    <div class="gg"><div><p><em>Gene / transcript ID</em>${v.id}</p><p><em>Best match</em>${v.desc || 'no evidence'}</p><p><em>Location</em>${pos} · ${v.ex} exon${v.ex === 1 ? '' : 's'}</p>
      <p><em>Protein</em>${v.aa} amino acids · ${v.mw} kDa · pI ${v.pi}</p>
      <p><em>Top promoter elements</em>${(v.cis || []).map(c => `${c[0]} (${c[1].toLowerCase()}, ${c[2]})`).join(' · ') || '<span class="ne">no evidence</span>'}</p>
      <p><em>Gene ontology</em>${(v.go || []).join(' · ') || '<span class="ne">no evidence</span>'}</p>
      <p><em>Expression (public RNA-seq)</em>${(v.expr || []).join(' · ') || '<span class="ne">no evidence (below the detection filter)</span>'}</p></div>
      <div><p><em>Where in the cell (DeepLoc 2.1)</em></p>${pie(v.loc, 96)}</div></div>
    <p><em>Amino acid sequence</em> <button class="cp" data-seq="${n}">Copy</button></p><pre class="seq">${v.seq.replace(/(.{60})/g, '$1\n')}</pre></div>`;
}

function cardHTML() {
  const F = (src, cap) => `<figure><img src="assets/img/${src}" alt="${cap}" loading="lazy"><figcaption>${cap}</figcaption></figure>`;
  const avg = LOCN.map((_, i) => Object.values(GD).reduce((s, v) => s + v.loc[i], 0) / 79);
  return `<button class="gx" aria-label="Close">×</button>
  <div class="ck">A closer look</div><h3>LBD genes in two oaks</h3>
  <div class="facts"><span><b>42</b> in red oak</span><span><b>37</b> in cork oak</span><span>all predicted in the nucleus</span></div>
  <h4>Chromosomal location <span class="hint">click a gene</span></h4>
  <div class="tabs"><button data-sp="qr" class="on">Red oak · 12 chromosomes</button><button data-sp="qs">Cork oak · 32 scaffolds</button></div>
  <div class="mapbox">${mapSVG('qr')}</div>
  <p class="lg"><span class="k c1"></span>Class I <span class="k c2"></span>Class II <span class="k cand"></span>rooting candidate</p>
  <div class="gdbox"></div>
  <div class="sim"><h4>Similarity to other plants</h4>${REL.map(([n, p]) => `<div class="rel"><span>${n}</span><div class="bar"><i style="width:${p}%"></i></div><b>${p}%</b></div>`).join('')}<p class="sm">Median similarity of cork oak LBD proteins to their closest match.</p></div>`;
}
function wireCard() {
  const box = card.querySelector('.mapbox'), gd = card.querySelector('.gdbox');
  const close = () => { gd.classList.remove('open'); box.querySelectorAll('.gt.sel').forEach(x => x.classList.remove('sel')); };
  const bind = () => box.querySelectorAll('.gt').forEach(el => el.onclick = ev => {
    ev.stopPropagation();
    box.querySelectorAll('.gt.sel').forEach(x => x.classList.remove('sel')); el.classList.add('sel');
    gd.innerHTML = '<button class="px" aria-label="Close">×</button>' + geneHTML(el.dataset.g); bindCopy();
    gd.querySelector('.px').onclick = close;
    // place the box beside the clicked gene, kept inside the card
    const c = card.getBoundingClientRect(), r = el.getBoundingClientRect();
    const w = Math.min(430, c.width - 24);
    let x = r.right - c.left + 10; if (x + w > c.width - 12) x = r.left - c.left - w - 10; x = Math.max(12, x);
    const y = r.top - c.top + card.scrollTop - 20;
    gd.style.left = x + 'px'; gd.style.top = Math.max(card.scrollTop + 12, y) + 'px'; gd.style.width = w + 'px';
    gd.classList.add('open'); });
  card.addEventListener('click', e => { if (!gd.contains(e.target)) close(); });
  const bindCopy = () => gd.querySelectorAll('.cp').forEach(b => b.onclick = () => { try { navigator.clipboard.writeText(GD[b.dataset.seq].seq); b.textContent = 'Copied'; } catch (e) {} });
  card.querySelectorAll('.tabs button').forEach(b => b.onclick = () => {
    card.querySelectorAll('.tabs button').forEach(x => x.classList.toggle('on', x === b));
    box.innerHTML = mapSVG(b.dataset.sp); bind(); close(); });
  bind(); bindCopy();
}

let card, more, scene, cam, trees = [], bb = [], ov, svg, boxes = [], lastActive = 0, watch = false;

function buildOverlay() {
  ov = document.createElement('div');
  ov.id = 'genes-ov';
  ov.innerHTML = `<svg></svg>${BOXES.map(([tr, title, , genes, more, note]) => `
    <div class="gbox ${tr === 'r' ? 'red' : 'cork'}">
      <b>${title}</b><span>${note ? genes[0] : genes.slice(0, 3).map((g, i) => `<span class="nw">${i ? '· ' : ''}${g}</span>`).join(' ') + ((more + Math.max(0, genes.length - 3)) ? ` <i>+${more + Math.max(0, genes.length - 3)}</i>` : '')}</span>
    </div>`).join('')}
    <div class="gname" id="gn-r">Northern red oak</div><div class="gname" id="gn-c">Cork oak</div><div class="lob">
      <div class="lrow"><i class="ln"></i>
        <button style="left:4%;width:13%;background:#16cfd9" data-d="Zinc finger (C-block): a Cys-rich motif, CX2CX6CX3C, that binds DNA." data-l="Zinc finger" class="up"></button>
        <button style="left:20%;width:17%;background:#12c45a" data-d="GAS block: Gly-Ala-Ser stretch with a fixed proline; gives the domain flexibility." data-l="GAS" class="dn"></button>
        <button style="left:40%;width:5%;background:#84d014" data-d="DPVYG motif: a short conserved stretch that leads into helix α4." data-l="DPVYG" class="up"></button>
        <i class="a4"></i>
        <button style="left:49%;width:24%;background:#ee2a2a" data-d="Leucine-zipper-like coil (LX6LX3LX6L): lets two LBD proteins pair up. Found only in Class I." data-l="Leucine zipper" class="dn"></button>
        <button style="left:82%;width:16%;background:#cfcfcf;color:#2a221c" data-d="Variable C terminus: differs between genes, in line with their different roles." data-l="Variable end" class="dn"></button>
      </div><p class="ld0">Click a part to learn what it does.</p></div><div class="gkey"><b>Northern red oak</b> and <b>cork oak</b>: genes listed by the tissue where each one is most active</div>`;
  document.body.appendChild(ov);
  ov.querySelectorAll('.lrow button').forEach(b => b.onclick = () => {
    ov.querySelectorAll('.lrow button').forEach(x => x.classList.toggle('on', x === b));
    ov.querySelector('.ld0').textContent = b.dataset.d; });
  more = document.createElement('button'); more.className = 'gmore'; more.innerHTML = '<span>+</span> More about these genes';
  card = document.createElement('div'); card.className = 'gcard'; card.innerHTML = cardHTML(); wireCard();
  ov.append(more, card);
  const open = v => { card.classList.toggle('open', v); document.body.classList.toggle('gopen', v); };
  more.onclick = () => open(true);
  card.querySelector('.gx').onclick = () => open(false);
  addEventListener('keydown', e => { if (e.key === 'Escape') open(false); });
  svg = ov.querySelector(':scope > svg');
  boxes = [...ov.querySelectorAll('.gbox')];
  svg.innerHTML = BOXES.map(() => '<path/><circle r="3.5"/>').join('');
  const st = document.createElement('style');
  st.textContent = `
  #genes-ov{position:fixed;inset:0;z-index:3;pointer-events:none;opacity:0;transition:opacity .3s}
  #genes-ov > svg{position:absolute;inset:0;width:100%;height:100%}
  #genes-ov > svg path{fill:none;stroke:#3b2f26;stroke-width:1.3}
  #genes-ov > svg circle{fill:#3b2f26}
  #genes-ov .gbox{position:absolute;max-width:190px;background:rgba(255,250,240,.93);border:1.5px solid #3b2f26;border-radius:14px;padding:7px 12px;
    font:500 13px/1.35 Inter,system-ui,sans-serif;color:#2a221c;box-shadow:0 2px 10px rgba(0,0,0,.12);opacity:0;transform:translateY(6px);transition:opacity .35s,transform .35s}
  #genes-ov .gbox.on{opacity:1;transform:none}
  #genes-ov .gbox b{display:block;font:600 12px Inter,system-ui,sans-serif;letter-spacing:.02em}
  #genes-ov .gbox.red b{color:#b5452a}
  #genes-ov .gbox.cork b{color:#7a5a1e}
  #genes-ov .gbox i{font-style:normal;color:#7b6f63}
  #genes-ov .gname{position:absolute;transform:translateX(-50%);font:600 13px Inter,system-ui,sans-serif;color:#2a221c;background:rgba(255,250,240,.9);padding:3px 10px;border-radius:999px;white-space:nowrap}
  #genes-ov .gmore{position:absolute;pointer-events:auto;cursor:pointer;border:0;border-radius:999px;background:#2f6f4f;color:#fff;font:600 14px Inter,system-ui,sans-serif;padding:9px 16px 9px 9px;display:flex;align-items:center;gap:8px;box-shadow:0 4px 14px rgba(0,0,0,.25);transform:translate(-50%,-50%)}
  #genes-ov .gmore span{width:26px;height:26px;border-radius:50%;background:#fff;color:#2f6f4f;display:grid;place-items:center;font-size:20px;line-height:1;animation:gp 1.6s ease-in-out infinite}
  @keyframes gp{50%{box-shadow:0 0 0 8px rgba(255,255,255,.25)}}
  #genes-ov .gcard{position:absolute;left:3%;top:76px;bottom:20px;width:min(760px,64vw);overflow:auto;pointer-events:auto;background:#fffaf0;color:#2a221c;border-radius:18px;padding:22px 26px;box-shadow:0 10px 40px rgba(0,0,0,.3);font:400 14px/1.55 Inter,system-ui,sans-serif;display:none}
  #genes-ov .gcard.open{display:block}
  #genes-ov .gcard .gx{position:absolute;right:14px;top:10px;border:0;background:none;font-size:28px;cursor:pointer;color:#2a221c}
  #genes-ov .gcard .ck{font:600 12px Inter,system-ui,sans-serif;color:#2f6f4f;letter-spacing:.06em;text-transform:uppercase}
  #genes-ov .gcard h3{font:400 30px/1.1 "Instrument Serif",Georgia,serif;margin:4px 0 8px}
  #genes-ov .gcard h4{font:600 14px Inter,system-ui,sans-serif;margin:16px 0 4px;color:#2f6f4f}
  #genes-ov .gcard p{margin:0 0 8px}
  #genes-ov .gcard .sm{font-size:12.5px;color:#6b5f55}
  #genes-ov .chrsvg{width:100%;height:auto;margin:4px 0}
  #genes-ov .chrsvg .t{font:500 10px Inter,system-ui,sans-serif;fill:#6b5f55}
  #genes-ov .chrsvg .chr{fill:#e8dcc6;stroke:#b9a88c;stroke-width:.6}
  #genes-ov .chrsvg line{stroke-width:2.2}
  #genes-ov .c1{stroke:#2a221c;background:#2a221c}#genes-ov .c2{stroke:#c2452a;background:#c2452a}#genes-ov .cand{stroke:#e0a400;background:#e0a400;stroke-width:3.4!important}
  #genes-ov .lg{font-size:12px;color:#6b5f55}#genes-ov .lg .k{display:inline-block;width:10px;height:10px;border-radius:2px;margin:0 4px 0 10px;vertical-align:-1px}
  #genes-ov .gcard figure{margin:6px 0 12px}#genes-ov .gcard figure img{width:100%;display:block}
  #genes-ov .gcard figcaption{font-size:12.5px;color:#5a4f46;margin-top:4px}
  #genes-ov .facts{display:flex;flex-wrap:wrap;gap:8px;margin:6px 0 4px}#genes-ov .facts span{background:#eef3ea;border-radius:999px;padding:4px 12px;font-size:13px}#genes-ov .facts b{color:#2f6f4f}
  #genes-ov .duo{display:grid;grid-template-columns:44% 1fr;gap:16px;align-items:center}
  #genes-ov .rel{display:grid;grid-template-columns:120px 1fr 40px;align-items:center;gap:8px;font-size:13px;margin:5px 0}
  #genes-ov .rel .bar{height:9px;background:#eee3cf;border-radius:5px;overflow:hidden}#genes-ov .rel .bar i{display:block;height:100%;background:#2f6f4f}
  #genes-ov .rel b{font-weight:600}#genes-ov .rel em{font-style:normal;color:#6b5f55;font-size:12px}
  @media (max-width:760px){#genes-ov .gcard{left:8px;right:8px;width:auto;top:60px;bottom:12px;padding:16px}#genes-ov .rel{grid-template-columns:96px 1fr 38px 58px;font-size:12px}}
  #genes-ov .hint{font:500 11px Inter,system-ui,sans-serif;color:#8a7d70;margin-left:8px}
  #genes-ov .tabs{display:flex;gap:6px;margin:4px 0 6px}#genes-ov .tabs button{border:1px solid #cdbfa6;background:#fff;border-radius:999px;padding:5px 12px;font:500 12.5px Inter,system-ui,sans-serif;cursor:pointer;color:#2a221c}#genes-ov .tabs button.on{background:#2f6f4f;color:#fff;border-color:#2f6f4f}
  #genes-ov .mapbox{max-height:420px;overflow:auto;border:1px solid #eadfcb;border-radius:10px;padding:6px;background:#fffdf8}
  #genes-ov .gt{cursor:pointer}#genes-ov .chrsvg .ct{font:600 9px Inter,system-ui,sans-serif;fill:#2a221c;text-anchor:middle}
  #genes-ov .chrsvg .chr{fill:#fff;stroke:#2a221c;stroke-width:1}
  #genes-ov .chrsvg .gt line{stroke-width:1.2}#genes-ov .chrsvg .ld{fill:none;stroke-width:.7}
  #genes-ov .chrsvg .gn{font-family:Inter,system-ui,sans-serif;fill:#2a221c;stroke:none!important}#genes-ov .chrsvg .gn.c2{fill:#c2452a}#genes-ov .chrsvg .gn.cand{fill:#b07d00;font-weight:700}
  #genes-ov .gt:hover .gn{text-decoration:underline}#genes-ov .gt.sel .gn{fill:#1f6fd1;font-weight:700}#genes-ov .gt.sel line{stroke:#1f6fd1;stroke-width:2.4}
  #genes-ov .gdbox{position:absolute;z-index:5;display:none;max-height:380px;overflow:auto;background:#fff;border:1px solid #d8cbb3;border-radius:14px;box-shadow:0 10px 30px rgba(0,0,0,.22)}
  #genes-ov .gdbox.open{display:block}
  #genes-ov .gdbox .px{position:sticky;float:right;top:4px;margin:4px 8px 0 0;border:0;background:none;font-size:22px;cursor:pointer;color:#2a221c;z-index:1}
  #genes-ov .gdbox .gd{border:0;margin:0}
  #genes-ov .gdbox .gg{grid-template-columns:1fr}
  #genes-ov .gd{margin-top:10px;border:1px solid #eadfcb;border-radius:12px;padding:12px 14px;background:#fff}
  #genes-ov .gh{display:flex;gap:8px;align-items:center;margin-bottom:6px}#genes-ov .gh b{font:600 18px Inter,system-ui,sans-serif}#genes-ov .gh span{background:#eef3ea;color:#2f6f4f;border-radius:999px;padding:2px 10px;font-size:12px}#genes-ov .gh .cd{background:#fff3cc;color:#8a6500}
  #genes-ov .gg{display:grid;grid-template-columns:1fr 210px;gap:12px}#genes-ov .gd p{margin:0 0 6px;font-size:13px}#genes-ov .gd em{display:block;font-style:normal;font-size:11px;color:#8a7d70;text-transform:uppercase;letter-spacing:.04em}
  #genes-ov .pie{display:flex;gap:10px;align-items:center}#genes-ov .pie p{margin:0 0 3px;font-size:12px}#genes-ov .pie i{display:inline-block;width:9px;height:9px;border-radius:2px;margin-right:5px}
  #genes-ov .seq{font:12px/1.45 "IBM Plex Mono",monospace;background:#f6f1e7;border-radius:8px;padding:8px 10px;max-height:120px;overflow:auto;margin:4px 0 0;white-space:pre}
  #genes-ov .cp{border:1px solid #cdbfa6;background:#fff;border-radius:6px;font-size:11px;padding:1px 8px;cursor:pointer;margin-left:6px}
  #genes-ov .sim{margin-top:12px;border-top:1px solid #eadfcb;padding-top:8px}#genes-ov .sim h4{margin:0 0 6px;font:600 14px Inter,system-ui,sans-serif;color:#2f6f4f}
  #genes-ov .two{display:grid;grid-template-columns:1fr 1fr;gap:10px}
  @media (max-width:760px){#genes-ov .gg{grid-template-columns:1fr}#genes-ov .two{grid-template-columns:1fr}}
  #genes-ov .ne{color:#9a8f84;font-style:italic}
  #genes-ov .lob{position:absolute;left:23.5%;bottom:62px;width:26%;pointer-events:auto;padding:0}
  #genes-ov .lob .lt{font:600 13px Inter,system-ui,sans-serif;color:#2a221c}#genes-ov .lob .lt span{font-weight:400;color:#6b5f55;font-size:11.5px;margin-left:6px}
  #genes-ov .lrow{position:relative;height:46px;margin:0}
  #genes-ov .lrow .ln{position:absolute;left:0;right:0;top:22px;height:2px;background:#e9dcc6}
  #genes-ov .lrow .a4{position:absolute;left:45%;width:4%;top:21px;height:4px;background:#f2c200}
  #genes-ov .lrow button{position:absolute;top:16px;height:14px;border:0;border-radius:6px;cursor:pointer;padding:0;box-shadow:0 1px 3px rgba(0,0,0,.15)}
  #genes-ov .lrow button::after{content:attr(data-l);position:absolute;left:50%;transform:translateX(-50%);font:600 9.5px Inter,system-ui,sans-serif;color:#fff8ec;white-space:nowrap;text-shadow:0 1px 3px rgba(0,0,0,.6)}
  #genes-ov .lrow button.up::after{bottom:16px}#genes-ov .lrow button.dn::after{top:16px}
  #genes-ov .lrow button.on{outline:2px solid #2a221c;outline-offset:1px}
  #genes-ov .lob .ld0{margin:2px 0 0;font:500 11.5px/1.4 Inter,system-ui,sans-serif;color:#fff8ec;min-height:16px;text-shadow:0 1px 4px rgba(0,0,0,.7)}
  @media (max-width:760px){#genes-ov .lob{display:none}}
  #genes-ov .nw{white-space:nowrap}
  #genes-ov .gkey{position:absolute;left:3%;bottom:18px;font:500 13px Inter,system-ui,sans-serif;color:#2a221c;background:rgba(255,250,240,.85);padding:6px 12px;border-radius:999px}
  @media (max-width:760px){#genes-ov .gbox{max-width:170px;padding:5px 8px;font-size:10.5px;border-radius:10px}#genes-ov .gbox b{font-size:10.5px}#genes-ov .gkey{display:none}}`;
  document.head.appendChild(st);
  // hide when another sheet is being rendered
  const tick = () => { if (performance.now() - lastActive > 800) { ov.style.opacity = '0'; ov.style.visibility = 'hidden'; card.classList.remove('open'); document.body.classList.remove('gopen'); } if (watch) requestAnimationFrame(tick); };
  watch = !location.search.includes('still'); if (watch) requestAnimationFrame(tick);
}

function boxPlace(i, w, h, mobile) {
  if (!mobile) return [DESK[i][0] * w, DESK[i][1] * h];
  // phones: two columns above the text panel (panel covers the bottom ~42%)
  const r = BOXES[i][0] === 'r', k = BOXES.slice(0, i).filter(b => b[0] === BOXES[i][0]).length;
  return [r ? 6 : w * 0.52, 70 + k * (h * 0.105)];
}

export default {
  async build(ctx) {
    scene = makeScene();
    scene.add(skyDome(PAL.bg, { top: INK.skyTop, low: INK.haze }));
    const ground = new THREE.Mesh(new THREE.CircleGeometry(120, 64), paintMat(0x8a6440, { scale: 0.4, opacity: 0.95, edge: 0 }));
    ground.rotation.x = -Math.PI / 2; ground.material.depthWrite = true; ground.renderOrder = -1; scene.add(ground);
    const meadow = new THREE.Mesh(new THREE.CircleGeometry(16, 48), paintMat(0x9fbf6a, { scale: 0.5, opacity: 0.6, edge: 0.4 }));
    meadow.rotation.x = -Math.PI / 2; meadow.position.set(1, 0.01, 0); scene.add(meadow);
    // a soft wall of pines far behind, like the TLS wood
    const R = rng(77);
    for (let i = 0; i < (ctx.mobile ? 14 : 26); i++) {
      const x = -45 + i * (90 / 26) + R() * 2, z = -32 - R() * 14, hgt = 14 + R() * 8;
      const tr = new THREE.Mesh(new THREE.PlaneGeometry(0.5, hgt), paintMat(0x6b4a30, { opacity: 0.8, edge: 0.2 }));
      tr.position.set(x, hgt / 2, z); scene.add(tr);
      const c = blob(3 + R() * 2, INK.pine, { seed: i, opacity: 0.75 }); c.position.set(x, hgt * 0.85, z); bb.push(c); scene.add(c);
    }
    trees = [buildRedOak({ pos: RED, mobile: ctx.mobile, billboards: bb }), buildCorkOak({ pos: CORK, mobile: ctx.mobile, billboards: bb })];
    trees.forEach(T => scene.add(T.g));
    cam = makeCamera(40);
    [GD, CL] = await Promise.all([fetch(ctx.asset('data/lbd_genes.json')).then(r => r.json()), fetch(ctx.asset('data/lbd_chrom_lengths.json')).then(r => r.json())]);
    buildOverlay();
    return { scene, camera: cam };
  },

  update(t, dt, ctx) {
    lastActive = performance.now(); ov.style.visibility = 'visible';
    ov.style.opacity = card && card.classList.contains('open') ? '1' : String(seg(t, 0.06, 0.16) * (1 - seg(t, 0.9, 1)));
    const k = ease.inOut(seg(t, 0, 0.4));
    // pull back from a sapling-height view to the two oaks
    cam.position.set(lerp(-3, 2.5, k), lerp(2.2, 9, k), lerp(10, ctx.mobile ? 60 : 82, k));
    cam.lookAt(lerp(-5, 2.5, k), lerp(4, 9.5, k), 0);
    cam.fov = ctx.mobile ? 52 : 40;
    if (ctx.mobile) frameAt(cam, ctx, 0.5, 0.2); else frameAt(cam, ctx, 0.31, 0.42);
    for (const T of trees) T.lines.forEach(l => reveal(l, ease.out(seg(t, 0.0, 0.18))));
    setPaint(scene, 0.85);
    for (const m of bb) m.quaternion.copy(cam.quaternion);
    cam.updateMatrixWorld(true);

    const v = new THREE.Vector3();
    // "more" button sits on the red oak's leaves
    { const T = trees[0]; v.set(RED.x + T.crownCentre.x, T.crownCentre.y, RED.z + T.crownCentre.z + 3).project(cam);
      const bw = more.offsetWidth || 200; more.style.left = Math.min(ctx.width - bw / 2 - 8, Math.max(bw / 2 + 8, (v.x + 1) / 2 * ctx.width)) + 'px'; more.style.top = ((1 - v.y) / 2 * ctx.height) + 'px';
      more.style.opacity = String(seg(t, 0.3, 0.4)); more.style.pointerEvents = t > 0.3 ? 'auto' : 'none'; }
    // boxes and leaders
    const w = ctx.width, h = ctx.height;
    [['gn-r', RED], ['gn-c', CORK]].forEach(([id, P]) => {
      v.set(P.x, -0.6, P.z + 2).project(cam); const el = document.getElementById(id);
      el.style.left = ((v.x + 1) / 2 * w) + 'px'; el.style.top = ((1 - v.y) / 2 * h + 6) + 'px';
    });
    let d = '';
    BOXES.forEach(([tr, , off], i) => {
      const on = t > 0.16 + i * 0.035;
      boxes[i].classList.toggle('on', on);
      const base = tr === 'r' ? RED : CORK;
      v.set(base.x + off[0], off[1], base.z + off[2]).project(cam);
      const ax = (v.x + 1) / 2 * w, ay = (1 - v.y) / 2 * h;
      const [bx, by] = boxPlace(i, w, h, ctx.mobile);
      boxes[i].style.left = bx + 'px'; boxes[i].style.top = by + 'px';
      if (!boxSz[i] || boxSz.w !== w) { boxSz[i] = [boxes[i].offsetWidth, boxes[i].offsetHeight]; if (i === BOXES.length - 1) boxSz.w = w; }   // measure once per width
      const ex = ax < bx ? bx : bx + boxSz[i][0], ey = by + boxSz[i][1] / 2;
      const path = svg.children[i * 2], dot = svg.children[i * 2 + 1];
      path.setAttribute('d', on ? `M${ex},${ey} L${ax},${ay}` : '');
      dot.setAttribute('cx', on ? ax : -9); dot.setAttribute('cy', on ? ay : -9);
    });
  },

  focus() { return [0.4, 0.5]; },
};
