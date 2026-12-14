# Fold3D — 3d.wishwifi.com

An English, kid-friendly 3D geometry lab: pull a slider and a flat 2D net folds into a
solid — or snap a photo and the site folds *that* up. Eight built-in solids, a custom shape
builder, printable nets with glue tabs, and share links that carry the whole shape.

Static site — no build step, no framework, no server, no paid API. Netlify serves the files
as they are. Photos are read and analysed in the browser; nothing is uploaded.

## Files

| Path | What it is |
| --- | --- |
| `index.html` | One game screen: 3D canvas, shape chips, pull slider, Snap Photo / Make Shape / Print Net / Share. Long explanations are folded into `<details>`; the three sheets (photo, shape, share, help) are modals |
| `print.html` | Printable net page (`?s=<share code>` or `?shape=cube`), SVG download, print stylesheet |
| `privacy.html` | Privacy & cookies policy (AdSense-compliant, English) |
| `404.html` | Not-found page |
| `assets/core.js` | **All geometry and photo maths**: shape presets, flat-net construction, hinge chains, rigid folding, metrics (V/E/F, area, volume), `analyzePhoto()` (silhouette features → closest solid + colour palette), share codec (hand-rolled UTF-8 + base64url), printable SVG net generator |
| `assets/app.js` | UI: Three.js scene, per-face meshes with live hinge poses, orbit drag, tap-to-paint, pull slider, photo pipeline (file / camera / webcam → canvas → `analyzePhoto` → one `CanvasTexture` per face), sheet modals, sharing |
| `assets/style.css` | Light, rounded, mobile-first styling (360 px → desktop), print styles |
| `assets/three.min.js` | Three.js r152 (local bundle, no CDN dependency at runtime) |
| `test/run_tests.py` | Runs `test/test_core.js` in QuickJS — geometry, closure, Euler, area/volume, share codec, net SVG, tabs, photo analysis |
| `test/check_site.py` | Static site checks — ids used by the app exist, first-screen layout, short labels, camera input, no network call in the photo path, ads wiring, SEO basics, JS syntax, CSS width guards, SVG validity |
| `ads.txt`, `robots.txt`, `sitemap.xml`, `_headers` | Hosting metadata |

## The geometry, in one paragraph

Every face is a polygon in the flat plane plus a *hinge chain*. A hinge is a line (two
points) and an angle; the face's 3D position is its flat points rotated about each hinge,
deepest first, then the parent's own hinges applied. Because every transform is a rotation
about a shared edge, faces never stretch: the animation is a real rigid fold, and at `t = 1`
the seams meet exactly (asserted in the tests).

Fold angles are geometry, not taste:

- prism wall: 90°
- pyramid face: `180° − atan2(height, apothem)` — past vertical, because the face leans in
- adjacent faces of the octahedron: `180° − 109.47°`

The octahedron is the interesting one: its net is a tree (top ring hinged around the upper
pole, bottom ring off it), and the sign pattern of the joints was solved numerically so the
eight triangles close into a regular octahedron (6 vertices, 12 equal edges, 3 equal
diameters — asserted in the tests).

## Photo → 3D (free, in the browser)

1. `Snap Photo` opens `<input type="file" accept="image/*" capture="environment">`, so a
   phone goes straight to the camera. The sheet behind `⌄` offers a live webcam
   (`getUserMedia`) and a plain file picker for desktops.
2. The picture is drawn onto a hidden `<canvas>` (max 640 px) and its pixels are read with
   `getImageData`. `Fold3D.analyzePhoto()` then works on plain numbers — no canvas, no DOM,
   so the test harness runs the same code:
   - the photo's edge ring is taken as the background, giving a foreground mask;
   - silhouette features: width ÷ height, how much of its box the object fills, the width of
     the top and bottom quarters against the widest row, and left-right symmetry;
   - those are matched against eight prototype solids (cube, triangular / pentagonal /
     hexagonal prism, square / triangular / hexagonal pyramid, octahedron);
   - the biggest colour buckets of the object become the six-colour palette (too-few-colour
     objects get light/dark shades of their own colour rather than unrelated hues).
3. Every face of the resulting net gets its own `THREE.CanvasTexture`: the slice of the photo
   that sits on that face while the net is flat. Pull the slider and the photo itself folds
   up, seam by seam.
4. Share links carry the shape and the palette (`?s=`, with `p:1` marking a photo-derived
   shape) — never the pixels. A photo fold is sent as a PNG snapshot instead.

## Tests

```sh
python test/run_tests.py    # 51 geometry / photo / codec / net checks  (QuickJS, no Node needed)
python test/check_site.py   # 71 static site checks
python test/run_smoke.py    # 45 checks: boots the real app against a DOM + THREE stub
node test/jsdom_check.js    # loads index.html in jsdom (needs `npm i jsdom`)
```

The jsdom run has no WebGL, so it also exercises the graceful "no WebGL" fallback; it has no
canvas pixels either, so the photo *pixels* are covered by `run_tests.py` (pure analysis) and
`run_smoke.py` (full pipeline against a stub canvas).

## Share links

`?s=<base64url(json)>` with `{v,k,n,r,h,c,t,s,p}`: kind (`p` prism, `y` pyramid, `o`
octahedron), base sides, base circumradius, height, per-face colours, name, sticker map and
`p:1` for a photo-derived palette. Decoding validates and clamps everything, so a hand-edited
link cannot produce a broken shape.

## Deploy

Netlify site `wishwifi-3d` (team `youarevoters`), custom domain `3d.wishwifi.com`.
Zip the folder (excluding `.git`, `.github`, `test`) and `POST` it to
`/api/v1/sites/<site-id>/deploys`, or run `sh work/deploy-3d.sh`.

© 2026 Wish WiFi.
