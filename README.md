# nagaspurthiacharam.github.io

Personal research portfolio of **Naga Spurthi Acharam** (MS Forestry, Auburn University).
Live at <https://nagaspurthiacharam.github.io/>.

The site is one scroll-driven 3D "AutoCAD drawing set": scrolling zooms from a city plan down to a single
transcription factor (city → nursery → drone survey → laser scan → soil → biochar → roots → LBD genes),
with a text panel for each sheet and a plain, printable CV page at the bottom ("Read as a page").

## How it is built

- Plain static HTML, CSS and JavaScript ES modules. **No build step, no npm, no bundler.**
- 3D rendering uses **three.js r160**, vendored in `js/vendor/` (`three.module.js` plus a few addons) and
  mapped with an import map in `index.html`, so nothing is loaded from a CDN for the 3D part.
- Each sheet is one module in `js/stages/<id>.js` exporting `build / update / focus / readout`.
  `js/core.js` runs the scroll engine and HUD; `js/main.js` lists the sheets in order.

## Folder map

```
index.html            page shell (canvas, HUD, panel, CV page container)
404.html              "sheet not found" page served by GitHub Pages for bad URLs
favicon.svg           site icon
.nojekyll             tells GitHub Pages to serve files as-is (no Jekyll processing)
css/style.css         all styling
js/main.js            sheet list (order, titles, scales, command-line text)
js/content.js         ALL the words: panel text per sheet + the plain-page CV
js/core.js            scroll engine, zoom-window transitions, title block, layers list
js/cad.js, paint.js, palette.js   drawing helpers, painted-fill helpers, colours
js/stages/*.js        one file per sheet (3D drawing)
js/vendor/            three.js r160 (do not edit)
assets/img/           photos and figures (metadata stripped, max 1400 px)
assets/video/         short muted loops + poster frames
assets/data/          point cloud, protein models, gene tables used by the sheets
assets/CV_Naga_Spurthi_Acharam.pdf   the downloadable CV
assets/MEDIA.md       what every media file shows and where it came from
```

## Editing

**Text.** Everything you read on the site lives in `js/content.js`: one entry per sheet id
(`city`, `nursery`, `drone`, `tls`, `soil`, `biochar`, `roots`, `genome`) with an `html` string, plus the CV page.
Edit the text there and reload; no other file needs to change. Sheet titles and the command-line strings are in `js/main.js`.

**CV.** Replace `assets/CV_Naga_Spurthi_Acharam.pdf` with the new PDF, keeping the exact same file name,
and the "CV" button keeps working. (If you rename it, also change the link in `index.html` and any links in `js/content.js`.)

**Photos.** Put new images in `assets/img/` (JPEG, long side ≤ 1400 px, ideally under 300 KB; strip GPS data first)
and reference them from `js/content.js` as `assets/img/<name>.jpg`. Add a line to `assets/MEDIA.md`.

## Preview locally

ES modules do not load from `file://`, so use a tiny local server from the repository folder:

```bash
python -m http.server 8000
# then open http://localhost:8000/
```

## Deploy (GitHub Pages)

This is a *user site*: GitHub Pages serves the `main` branch from the repository root
(Settings → Pages → Source: "Deploy from a branch", Branch: `main`, folder `/ (root)`).

1. Copy the contents of this folder over the repository working copy (replace the old files;
   delete old files that are no longer used, e.g. the previous `images/` and `files/` folders, if nothing links to them).
2. Commit and push:
   ```bash
   git add -A
   git commit -m "Update portfolio"
   git push origin main
   ```
3. GitHub rebuilds the site in a minute or two. Hard-refresh the browser (Ctrl/Cmd+Shift+R) to see the change.
