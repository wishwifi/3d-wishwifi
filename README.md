# Fold3D — 3d.wishwifi.com

An English, kid-friendly 3D geometry lab: pull a string and a flat 2D net folds into a
solid. Eight built-in solids, a custom shape studio, printable nets with glue tabs, and
share links that carry the whole shape.

Static site — no build step, no framework, no server. Netlify serves the files as they are.

## Files

| Path | What it is |
| --- | --- |
| `index.html` | The lab: Three.js viewport, pull-string control, shape picker, live data card, Shape Studio, printable-net and share sections, FAQ, ad units |
| `print.html` | Printable net page (`?s=<share code>` or `?shape=cube`), SVG download, print stylesheet |
| `privacy.html` | Privacy & cookies policy (AdSense-compliant, English) |
| `404.html` | Not-found page |
| `assets/core.js` | **All geometry**: shape presets, flat-net construction, hinge chains, rigid folding, metrics (V/E/F, area, volume), share codec (hand-rolled UTF-8 + base64url), printable SVG net generator |
| `assets/app.js` | UI: Three.js scene, per-face meshes with live hinge poses, orbit drag, tap-to-paint raycasting, cord control, studio form, sharing |
| `assets/style.css` | Light, rounded, mobile-first styling (360 px → desktop), print styles |
| `assets/three.min.js` | Three.js r152 (local bundle, no CDN dependency at runtime) |
| `test/run_tests.py` | Runs `test/test_core.js` in QuickJS — geometry, closure, Euler, area/volume, share codec, net SVG, tabs |
| `test/check_site.py` | Static site checks — ids used by the app exist, ads wiring, SEO basics, JS syntax, CSS width guards, SVG validity |
| `ads.txt`, `robots.txt`, `sitemap.xml`, `_headers` | Hosting metadata |

## The geometry, in one paragraph

Every face is a polygon in the flat plane plus a *hinge chain*. A hinge is a line
(midpoint-free: two points) and an angle; the face's 3D position is its flat points rotated
about each hinge, deepest first, then the parent's own hinges applied. Because every
transform is a rotation about a shared edge, faces never stretch: the animation is a real
rigid fold, and at `t = 1` the seams meet exactly (asserted in the tests).

Fold angles are geometry, not taste:

- prism wall: 90°
- pyramid face: `180° − atan2(height, apothem)` — past vertical, because the face leans in
- adjacent faces of the octahedron: `180° − 109.47°`

The octahedron is the interesting one: its net is a tree (top ring hinged around the upper
pole, bottom ring off it), and the sign pattern of the joints was solved numerically so the
eight triangles close into a regular octahedron (6 vertices, 12 equal edges, 3 equal
diameters — asserted in the tests).

## Tests

```sh
python test/run_tests.py    # 25 geometry / codec / net checks  (QuickJS, no Node needed)
python test/check_site.py   # 53 static site checks
python test/run_smoke.py    # 26 checks: boots the real app against a DOM + THREE stub
node test/jsdom_check.js    # 23 checks: loads index.html in jsdom (needs `npm i jsdom`)
```

The jsdom run has no WebGL, so it also exercises the graceful "no WebGL" fallback.

## Share links

`?s=<base64url(json)>` with `{v,k,n,r,h,c,t,s}`: kind (`p` prism, `y` pyramid, `o`
octahedron), base sides, base circumradius, height, per-face colours, name, sticker map.
Decoding validates and clamps everything, so a hand-edited link cannot produce a broken
shape.

## Deploy

Netlify site `wishwifi-3d` (team `youarevoters`), custom domain `3d.wishwifi.com`.
Zip the folder (excluding `.git`, `.github`, `test`) and `POST` it to
`/api/v1/sites/<site-id>/deploys`.

© 2026 Wish WiFi.
