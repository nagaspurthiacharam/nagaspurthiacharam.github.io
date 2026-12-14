// All text on the site. Facts come from Spurthi's CV (Dec 2026), her thesis draft and her LBD manuscript.
// Edit here to change wording; the 3D sheets hold no CV facts of their own.

const sci = s => `<i class="sci">${s}</i>`;
const stats = arr => `<div class="stats">${arr.map(([b, s]) => `<div class="stat"><b>${b}</b><span>${s}</span></div>`).join('')}</div>`;
const fig = (src, cap, video = false) => video
  ? `<figure><video src="assets/video/${src}" poster="assets/video/${src.replace('.mp4', '_poster.jpg')}" autoplay muted loop playsinline preload="none"></video><figcaption>${cap}</figcaption></figure>`
  : `<figure><img src="assets/img/${src}" alt="${cap}" loading="lazy"><figcaption>${cap}</figcaption></figure>`;
const panel = (kicker, h, body) => ({ html: `<div class="kicker">${kicker}</div><h2>${h}</h2>${body}` });

export const content = {
  // city: no panel, the hero in index.html is shown instead

  nursery: panel('Biochar trial', `Japanese maples <em>in biochar.</em>`, `
    <p>I designed and ran a trial on 120 Japanese maples of two cultivars, 'Seiryu' and 'Tsukasa Silhouette'. I measured changes in structural complexity with TLS, along with physical growth, stress physiology and soil properties.</p>
    <p>I then designed a follow-up salinity stress experiment.</p>
    <p><b>Sigma Xi Grant in Aid of Research awardee, 2026.</b></p>
    <details class="meta"><summary>+ Biochar meta-analysis</summary>
      <p>To see the bigger picture, I am running a PRISMA-guided systematic review and meta-analysis of how biochar affects the growth of trees and shrubs.</p>
      ${stats([['271', 'studies'], ['4,730', 'comparisons']])}
      <p>I test whether biochar changes height, stem diameter and biomass. I then compare its effects across biochar types, stress conditions, co-amendments and species.</p>
      <p>I extract and digitise the data and fit multilevel meta-analysis models in R (metafor, orchaRd).</p></details>
    ${fig('nursery_rows.jpg', 'The trial saplings')}`),

  tls: panel('TLS scans', `TLS scans <em>of saplings.</em>`, `
    <p>I scan the saplings repeatedly, four times a year, with a terrestrial laser scanner. From each scan I measure box dimension, which shows how fully the crown fills its space.</p>
    <p>I also build quantitative structure models (QSMs) to get path fraction, which reflects crown shape and links to how water moves through the tree. Because the method is non-destructive, I can follow how each treatment changes the same tree over time.</p>
    <p>Keep scrolling to see the real QSM of this sapling and the box counting behind its box dimension.</p>
    ${fig('tls_scan_station.jpg', 'Saplings scanned using TLS, along with reference spheres')}`),

  genes: panel('LBD genes', `LBD genes <em>in two oaks.</em>`, `
    <p>Many oaks are hard to grow from cuttings, because a cutting struggles to make new roots. In other plants, some LBD genes act as switches that help start new roots, and oak LBD genes may do the same.</p>
    <p>I searched the whole genomes of northern red oak and cork oak and found 42 and 37 LBD genes. Using public RNA-seq data, I then checked where each gene is most active, from catkins and acorns to cork, wood and roots.</p>
    <p>QrLBD36 and QsLBD25 look most like known root-starting genes, so they are my first candidates to test.</p>
    ${fig('protein_qrlbd9.jpg', 'QrLBD9 (class Ib), predicted 3D structure (AlphaFold2)')}`),
};

// ---------- the page after the tour: field notes ----------
const photos = [
  ['poster_symposium.jpg', 'Poster, Auburn Research Symposium 2026'],
  ['grafting_greenhouse_group.jpg', 'Hands-on grafting'],
  ['tls_forest.jpg', 'TLS scanning'],
  ['maple_pot_trial.jpg', 'Measuring chlorophyll fluorescence'],
  ['drone_pilot_flying.jpg', 'Flying a small drone'],
  ['urban_forestry_outreach.jpg', 'Urban forestry public talk (ACES): choosing which trees to plant'],
  ['isa_publicity.jpg', 'Publicity Officer, Indian Student Association'],
];

const PUBS = [
  { img: 'pub_newforests.jpg', url: 'https://doi.org/10.1007/s11056-026-10247-5', tag: 'Peer-reviewed review · open access',
    cite: `Acharam, N.S., Arseniou, G., Chen, H. 2027. Climate adaptation in northern red oak (${sci('Quercus rubra')} L.) from provenance trials to genomics. ${sci('New Forests')} 58(1): 14.` },
  { img: 'pub_grafting.jpg', url: 'https://www.aces.edu/go/FOR2210', tag: 'Extension publication',
    cite: `Acharam, N.S., Crowley, R., Arseniou, G., Chen, H. 2026. How to graft Japanese maple trees: a step-by-step guide. Alabama Cooperative Extension System, FOR-2210.` },
];

export function renderDoc(el) {
  el.innerHTML = `<div class="wrap">
    <section id="pubs">
      <div class="dk">Publications</div>
      <h1>Published <em>work.</em></h1>
      <div class="pubgrid">${PUBS.map(p => `<a class="pubcard" href="${p.url}" target="_blank" rel="noopener">
        <img src="assets/img/${p.img}" alt="First page" loading="lazy"><div><span>${p.tag}</span><p>${p.cite}</p><b>Read it →</b></div></a>`).join('')}</div>
    </section>
    <section id="notes">
      <div class="dk">Field notes</div>
      <h1>Out in <em>the field.</em></h1>
      <div class="photos big">
        ${photos.map(([f, c]) => `<figure><img src="assets/img/${f}" alt="${c}" loading="lazy"><figcaption>${c}</figcaption></figure>`).join('')}
      </div>
    </section>
    <section id="contact">
      <div class="dk">Contact</div>
      <p class="contact"><a href="mailto:naa0031@auburn.edu">naa0031@auburn.edu</a><a href="https://www.linkedin.com/in/naga-spurthi-acharam/" target="_blank" rel="noopener">LinkedIn</a><a href="https://orcid.org/0009-0002-4023-3098" target="_blank" rel="noopener">ORCID</a><a href="https://github.com/nagaspurthiacharam" target="_blank" rel="noopener">GitHub</a></p>
    </section>
  </div>`;
}
