/* Fold3D core test suite — run with: python test/run_tests.py  (QuickJS) */
(function (g) {
  'use strict';
  var F = g.Fold3D;
  var results = [];
  function ok(name, cond, detail) { results.push({ name: name, pass: !!cond, detail: detail || '' }); }
  function close(a, b, eps) { return Math.abs(a - b) <= (eps || 1e-6); }
  function closeV(a, b, eps) { return close(a[0], b[0], eps) && close(a[1], b[1], eps) && close(a[2], b[2], eps); }
  function sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
  function len(a) { return Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]); }

  /* 1. flat net stays flat at t = 0 */
  var flatOk = true, flatDetail = '';
  F.PRESETS.forEach(function (p) {
    var m = F.build(F.specFromPreset(p.id));
    F.pose(m, 0).forEach(function (f) {
      f.points.forEach(function (pt) {
        if (!close(pt[2], 0, 1e-9)) { flatOk = false; flatDetail = p.id + ' z=' + pt[2]; }
      });
    });
  });
  ok('t=0 lays every face flat in the plane (z=0)', flatOk, flatDetail);

  /* 2. prism closes: top face vertices coincide with base vertices lifted by H */
  ['cube', 'triprism', 'pentaprism', 'hexprism'].forEach(function (id) {
    var spec = F.specFromPreset(id);
    var m = F.build(spec);
    var posed = F.pose(m, 1);
    var base = posed[0].points;
    var top = posed[posed.length - 1].points;
    var worst = 0;
    base.forEach(function (b) {
      var best = 1e9;
      top.forEach(function (t) { best = Math.min(best, len(sub(t, [b[0], b[1], spec.height]))); });
      worst = Math.max(worst, best);
    });
    ok('prism closure: ' + id + ' top meets base rim at height H', worst < 1e-6, 'worst=' + worst.toExponential(2));
    /* side walls reach the top: every wall's top edge is at z = H */
    var wallZ = posed.slice(1, -1).map(function (f) {
      return Math.max(f.points[2][2], f.points[3][2]);
    });
    ok('prism walls reach full height: ' + id, wallZ.every(function (z) { return close(z, spec.height, 1e-6); }),
      'z=' + wallZ.map(function (z) { return z.toFixed(3); }).join(','));
  });

  /* 3. pyramid: every triangular apex lands on the axis at height H */
  ['squarepyramid', 'tetrahedron', 'hexpyramid'].forEach(function (id) {
    var spec = F.specFromPreset(id);
    var m = F.build(spec);
    var posed = F.pose(m, 1);
    var worst = 0;
    posed.slice(1).forEach(function (f) {
      var apex = f.points[2];
      worst = Math.max(worst, len(sub(apex, [0, 0, spec.height])));
    });
    ok('pyramid closure: ' + id + ' apexes meet at (0,0,H)', worst < 1e-6, 'worst=' + worst.toExponential(2));
  });

  /* 4. octahedron: the 8-triangle strip closes into a regular octahedron */
  (function () {
    var spec = F.specFromPreset('octahedron');
    var m = F.build(spec);
    var posed = F.pose(m, 1);
    var verts = [];
    posed.forEach(function (f) {
      f.points.forEach(function (v) {
        for (var i = 0; i < verts.length; i++) {
          if (len(sub(v, verts[i])) < 1e-6) return;
        }
        verts.push(v);
      });
    });
    var c = [0, 0, 0];
    verts.forEach(function (v) { c = [c[0] + v[0] / verts.length, c[1] + v[1] / verts.length, c[2] + v[2] / verts.length]; });
    var radii = verts.map(function (v) { return len(sub(v, c)); });
    var rMin = Math.min.apply(null, radii), rMax = Math.max.apply(null, radii);
    ok('octahedron closes with exactly 6 vertices', verts.length === 6, 'n=' + verts.length);
    ok('octahedron is regular: all 6 vertices on one sphere (r=' + spec.radius + ')',
      (rMax - spec.radius) < 1e-6 && (rMin - spec.radius) > -1e-6, 'r=' + rMin.toFixed(6) + '..' + rMax.toFixed(6));
    var lens = [];
    for (var i = 0; i < verts.length; i++) {
      for (var j = i + 1; j < verts.length; j++) lens.push(len(sub(verts[i], verts[j])));
    }
    var edgesL = lens.filter(function (d) { return d < 1.6; });
    var diams = lens.filter(function (d) { return d >= 1.6; });
    var exact = spec.radius * Math.SQRT2;
    ok('octahedron has 12 equal edges and 3 equal diameters',
      edgesL.length === 12 && diams.length === 3 &&
      edgesL.every(function (d) { return Math.abs(d - exact) < 1e-6; }) &&
      diams.every(function (d) { return Math.abs(d - 2 * spec.radius) < 1e-6; }),
      'edges=' + edgesL.length + ' diams=' + diams.length);
  })();

  /* 5. Euler characteristic for every preset + custom shapes 3..12, both kinds */
  (function () {
    var bad = [];
    var specs = F.PRESETS.map(function (p) { return F.specFromPreset(p.id); });
    for (var n = 3; n <= 12; n++) {
      specs.push(F.normalize({ kind: 'prism', n: n, radius: 1, height: 1.4 }));
      specs.push(F.normalize({ kind: 'pyramid', n: n, radius: 1, height: 1.4 }));
    }
    specs.forEach(function (s) {
      var c = F.counts(s);
      if (s.kind === 'octa') { if (c.V !== 6 || c.E !== 12 || c.F !== 8) bad.push('octa'); return; }
      var V = s.kind === 'prism' ? 2 * s.n : s.n + 1;
      var E = s.kind === 'prism' ? 3 * s.n : 2 * s.n;
      var Fc = s.kind === 'prism' ? s.n + 2 : s.n + 1;
      if (c.V !== V || c.E !== E || c.F !== Fc) bad.push(s.name);
      if (c.V - c.E + c.F !== 2) bad.push('euler ' + s.name);
      var m = F.build(s);
      if (m.faces.length !== Fc) bad.push('facecount ' + s.name + ' ' + m.faces.length + '/' + Fc);
    });
    ok('Euler V-E+F=2 and face counts for 8 presets + 20 custom shapes', bad.length === 0, bad.join('; '));
  })();

  /* 6. measured area / volume against the closed-form formulas */
  (function () {
    var bad = [], rows = [];
    F.PRESETS.concat([{ id: 'c7', name: 'x', kind: 'prism', n: 7, radius: 0.9, height: 1.7 },
                      { id: 'c9', name: 'y', kind: 'pyramid', n: 9, radius: 1.1, height: 2.1 }]).forEach(function (p) {
      var s = p.id && p.id.indexOf('c') === 0 ? F.normalize(p) : F.specFromPreset(p.id);
      var m = F.measure(s);
      var da = Math.abs(m.area - m.areaExact) / m.areaExact;
      var dv = Math.abs(m.volume - m.volumeExact) / m.volumeExact;
      rows.push(s.name + ' A=' + m.area.toFixed(3) + '/' + m.areaExact.toFixed(3) +
        ' V=' + m.volume.toFixed(3) + '/' + m.volumeExact.toFixed(3));
      if (da > 1e-6 || dv > 1e-6) bad.push(s.name + ' dA=' + da.toExponential(2) + ' dV=' + dv.toExponential(2));
    });
    ok('numeric surface area & volume match formulas (<1e-6 rel)', bad.length === 0, bad.join('; ') || rows[0]);
  })();

  /* 7. share link round-trip */
  (function () {
    var bad = [];
    F.PRESETS.forEach(function (p) {
      var s = F.specFromPreset(p.id);
      var back = F.decode(F.encode(s));
      if (!back) { bad.push(p.id + ' null'); return; }
      if (back.kind !== s.kind || back.n !== s.n ||
        Math.abs(back.radius - s.radius) > 1e-3 || Math.abs(back.height - s.height) > 1e-3) bad.push(p.id + ' shape');
      if (back.colors.join() !== s.colors.join()) bad.push(p.id + ' colors');
    });
    /* custom with stickers incl. multi-codepoint emoji */
    var custom = F.normalize({
      kind: 'pyramid', n: 8, radius: 1.234, height: 2.345,
      colors: ['#ff0000', '#00ff00', '#0000ff', '#abcdef', '#123456', '#654321', '#a1b2c3', '#ffee00', '#0f0f0f'],
      stickers: { 0: '🦄', 2: '🚀', 4: '👨‍👩‍👧‍👦' }
    });
    var c2 = F.decode(F.encode(custom));
    if (!c2) bad.push('custom null');
    else {
      if (c2.n !== 8 || c2.kind !== 'pyramid') bad.push('custom shape');
      if (Math.abs(c2.radius - 1.234) > 1e-3 || Math.abs(c2.height - 2.345) > 1e-3) bad.push('custom size');
      if (c2.stickers[4] !== '👨‍👩‍👧‍👦') bad.push('custom emoji ' + c2.stickers[4]);
      if (c2.colors[7] !== '#ffee00') bad.push('custom color ' + c2.colors[7]);
    }
    /* URL parsing */
    var url = F.shareUrl(custom, 'https://3d.wishwifi.com/');
    if (url.indexOf('https://3d.wishwifi.com/?s=') !== 0) bad.push('shareUrl prefix');
    var parsed = F.parseQuery(url);
    if (!parsed || parsed.n !== 8) bad.push('parseQuery url');
    var parsed2 = F.parseQuery('?utm=x&s=' + F.encode(custom));
    if (!parsed2 || parsed2.kind !== 'pyramid') bad.push('parseQuery utm');
    ok('share codec round-trips (8 presets + custom with emoji, utm, size)', bad.length === 0, bad.join('; '));

    var junk = ['', '!!!', 'aGVsbG8', '?s=notbase64***', F.encode(F.specFromPreset('cube')).slice(0, 12)];
    var junkOk = junk.every(function (j) { return F.decode(j) === null; });
    ok('decode rejects malformed / truncated payloads', junkOk);
  })();

  /* 8. printable net SVG */
  (function () {
    var bad = [];
    var overall = F.netSVG(F.specFromPreset('cube'));
    if (overall.indexOf('<svg') !== 0) bad.push('no svg root');
    if (overall.indexOf('</svg>') < 0) bad.push('no closing tag');
    if (/NaN|undefined/.test(overall)) bad.push('NaN/undefined in markup');
    var polys = (overall.match(/<path /g) || []).length;
    if (polys < 6) bad.push('too few face paths: ' + polys);
    var foldLines = (overall.match(/<line [^>]*stroke="#e11d48"/g) || []).length;
    if (foldLines < 4) bad.push('no fold lines: ' + foldLines);
    F.PRESETS.forEach(function (p) {
      var svg = F.netSVG(F.specFromPreset(p.id));
      if (/NaN|undefined/.test(svg)) bad.push(p.id + ' NaN');
      var faces = F.build(F.specFromPreset(p.id)).faces.length;
      if ((svg.match(/<path /g) || []).length < faces) bad.push(p.id + ' missing faces');
    });
    var custom = F.netSVG(F.normalize({ kind: 'prism', n: 12, radius: 1, height: 1.5 }));
    if (/NaN|undefined/.test(custom)) bad.push('12-gon NaN');
    ok('printable net SVG: valid markup, every face, fold lines, no NaN', bad.length === 0, bad.join('; '));
  })();

  /* 9. free-edge detection: a closed solid's net has glue tabs available */
  (function () {
    var m = F.build(F.specFromPreset('cube'));
    var fe = F.freeEdges(m);
    ok('cube net exposes free edges for glue tabs', fe.length >= 3, 'free edges=' + fe.length);
  })();

  /* 10. folding is monotone: the apex swings steadily toward the axis */
  (function () {
    var m = F.build(F.specFromPreset('hexpyramid'));
    var prev = 1e9, mono = true, detail = '';
    for (var i = 0; i <= 20; i++) {
      var t = i / 20;
      var apex = F.pose(m, t)[1].points[2];
      var d = Math.hypot(apex[0], apex[1]);
      if (d > prev + 1e-9) { mono = false; detail = 't=' + t + ' d=' + d.toFixed(4) + ' prev=' + prev.toFixed(4); }
      prev = d;
    }
    ok('pyramid fold moves the apex inward monotonically', mono, detail);
    var end = F.pose(m, 1)[1].points[2];
    ok('pyramid fold finishes on the axis at height H', len(sub(end, [0, 0, m.spec.height])) < 1e-6, JSON.stringify(end));
  })();

  /* 11. the flat net is a real net: no two faces lie on top of each other */
  (function () {
    var pin = F._internals.pointInPoly;
    function samples(poly) {
      var pts = [], n = poly.length, i, k;
      var c = [0, 0];
      poly.forEach(function (p) { c[0] += p[0] / n; c[1] += p[1] / n; });
      pts.push(c);
      for (i = 0; i < n; i++) {
        var a = poly[i], b = poly[(i + 1) % n];
        for (k = 1; k < 8; k++) {
          pts.push([a[0] + (b[0] - a[0]) * k / 8, a[1] + (b[1] - a[1]) * k / 8]);
        }
        pts.push([a[0] * 0.98 + c[0] * 0.02, a[1] * 0.98 + c[1] * 0.02]);
      }
      return pts;
    }
    var bad = [];
    F.PRESETS.concat([F.normalize({ kind: 'prism', n: 12, radius: 2.2, height: 3.4 }),
                      F.normalize({ kind: 'pyramid', n: 9, radius: 1.4, height: 0.7 })]).forEach(function (spec) {
      var m = F.build(spec);
      for (var i = 0; i < m.faces.length; i++) {
        for (var j = i + 1; j < m.faces.length; j++) {
          var shared = 0;
          m.faces[i].poly.forEach(function (p) {
            m.faces[j].poly.forEach(function (q) {
              if (Math.hypot(p[0] - q[0], p[1] - q[1]) < 1e-6) shared++;
            });
          });
          if (shared >= 2) continue;            /* neighbours share an edge */
          var hit = 0;
          samples(m.faces[i].poly).forEach(function (p) { if (pin(p, m.faces[j].poly)) hit++; });
          samples(m.faces[j].poly).forEach(function (p) { if (pin(p, m.faces[i].poly)) hit++; });
          if (hit > 1) bad.push(spec.name + ' ' + i + '/' + j + ' hits=' + hit);
        }
      }
    });
    ok('flat nets never overlap themselves (10 shapes)', bad.length === 0, bad.join('; '));
  })();

  /* 12. glue tabs stay outside every face */
  (function () {
    var pin = F._internals.pointInPoly;
    var bad = [];
    F.PRESETS.forEach(function (p) {
      var spec = F.specFromPreset(p.id);
      var m = F.build(spec);
      var tabs = F.glueTabs(m, 0.1);
      if (tabs.length < 1) bad.push(p.id + ' no tabs');
      tabs.forEach(function (t) {
        var probe = [t[2], t[3], [(t[2][0] + t[3][0]) / 2, (t[2][1] + t[3][1]) / 2]];
        m.faces.forEach(function (g) {
          probe.forEach(function (pt) { if (pin(pt, g.poly)) bad.push(p.id + ' tab inside a face'); });
        });
      });
    });
    ok('glue tabs are placed outside the net on every preset', bad.length === 0, bad.join('; '));
  })();

  var passed = results.filter(function (r) { return r.pass; }).length;
  var out = results.map(function (r) {
    return (r.pass ? 'PASS  ' : 'FAIL  ') + r.name + (r.pass ? '' : '   [' + r.detail + ']');
  }).join('\n');
  g.__REPORT__ = out + '\n\n' + passed + '/' + results.length + ' checks passed';
  if (typeof console !== 'undefined' && console.log) console.log(g.__REPORT__);
})(typeof globalThis !== 'undefined' ? globalThis : this);
