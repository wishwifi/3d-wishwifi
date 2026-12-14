/*!
 * Fold3D core — pure geometry, fold posing, net generation, sharing codec.
 * No DOM, no Three.js: runs in the browser and in the test harness (QuickJS / Node).
 * Copyright (c) 2026 Wish WiFi. MIT-style use inside this site.
 */
(function (global) {
  'use strict';

  var PI = Math.PI, TAU = PI * 2, DEG = PI / 180;

  /* ------------------------------------------------------------------ *
   * tiny math helpers
   * ------------------------------------------------------------------ */
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function round(v, d) { var m = Math.pow(10, d == null ? 3 : d); return Math.round(v * m) / m; }
  function vadd(a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; }
  function vsub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
  function vmul(a, s) { return [a[0] * s, a[1] * s, a[2] * s]; }
  function vdot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function vcross(a, b) {
    return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  }
  function vlen(a) { return Math.sqrt(vdot(a, a)); }
  function vnorm(a) { var l = vlen(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }
  function p2to3(p) { return [p[0], p[1], p[2] || 0]; }

  /* Rodrigues rotation of vector p about unit axis u by ang */
  function vrot(p, u, ang) {
    var c = Math.cos(ang), s = Math.sin(ang);
    var cr = vcross(u, p), d = vdot(u, p) * (1 - c);
    return [p[0] * c + cr[0] * s + u[0] * d,
            p[1] * c + cr[1] * s + u[1] * d,
            p[2] * c + cr[2] * s + u[2] * d];
  }
  /* rotate point p (3D) about the line a-b by ang (right-hand rule around b-a) */
  function rotAboutLine(p, a, b, ang) {
    var u = vnorm(vsub(p2to3(b), p2to3(a)));
    return vadd(p2to3(a), vrot(vsub(p2to3(p), p2to3(a)), u, ang));
  }

  /* 2D helpers ------------------------------------------------------- */
  function polyArea2(poly) {
    var s = 0;
    for (var i = 0; i < poly.length; i++) {
      var a = poly[i], b = poly[(i + 1) % poly.length];
      s += a[0] * b[1] - b[0] * a[1];
    }
    return s / 2;
  }
  function polyCentroid2(poly) {
    var cx = 0, cy = 0;
    for (var i = 0; i < poly.length; i++) { cx += poly[i][0]; cy += poly[i][1]; }
    return [cx / poly.length, cy / poly.length];
  }
  function reflect2(p, A, e) {
    /* reflect point p across the line through A with unit direction e */
    var v = [p[0] - A[0], p[1] - A[1]];
    var n = [-e[1], e[0]];
    var d = v[0] * n[0] + v[1] * n[1];
    return [p[0] - 2 * d * n[0], p[1] - 2 * d * n[1]];
  }
  function dist2(a, b) { return Math.hypot(a[0] - b[0], a[1] - b[1]); }
  function unit2(a, b) {
    var dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1e-9;
    return [dx / l, dy / l];
  }

  /* ------------------------------------------------------------------ *
   * spec / presets
   * ------------------------------------------------------------------ */
  var PALETTE = ['#6366f1', '#06b6d4', '#f59e0b', '#ef4444', '#10b981', '#a855f7', '#ec4899', '#84cc16'];

  var PRESETS = [
    { id: 'cube',            name: 'Cube',              kind: 'prism',   n: 4, radius: 1.0,  height: Math.SQRT2, emoji: '🧊' },
    { id: 'triprism',        name: 'Triangular Prism',  kind: 'prism',   n: 3, radius: 1.0,  height: 1.45,       emoji: '🏕️' },
    { id: 'squarepyramid',   name: 'Square Pyramid',    kind: 'pyramid', n: 4, radius: 1.1,  height: 1.6,        emoji: '🔺' },
    { id: 'tetrahedron',     name: 'Tetrahedron',       kind: 'pyramid', n: 3, radius: 1.0,  height: Math.SQRT2, emoji: '🔻' },
    { id: 'octahedron',      name: 'Octahedron',        kind: 'octa',    n: 4, radius: 1.0,  height: 1.0,        emoji: '💎' },
    { id: 'pentaprism',      name: 'Pentagonal Prism',  kind: 'prism',   n: 5, radius: 1.0,  height: 1.25,       emoji: '🏠' },
    { id: 'hexprism',        name: 'Hexagonal Prism',   kind: 'prism',   n: 6, radius: 1.0,  height: 1.25,       emoji: '✏️' },
    { id: 'hexpyramid',      name: 'Hexagonal Pyramid', kind: 'pyramid', n: 6, radius: 1.0,  height: 1.5,        emoji: '⛺' }
  ];

  function presetById(id) {
    for (var i = 0; i < PRESETS.length; i++) if (PRESETS[i].id === id) return PRESETS[i];
    return null;
  }

  function defaultColors(count, start) {
    var out = [];
    for (var i = 0; i < count; i++) out.push(PALETTE[((start || 0) + i) % PALETTE.length]);
    return out;
  }

  function specFromPreset(id) {
    var p = presetById(id) || PRESETS[0];
    return normalize({
      id: p.id, name: p.name, kind: p.kind, n: p.n,
      radius: p.radius, height: p.height
    });
  }

  function normalize(spec) {
    spec = spec || {};
    var kind = spec.kind === 'pyramid' ? 'pyramid' : (spec.kind === 'octa' ? 'octa' : 'prism');
    var n = Math.round(clamp(Number(spec.n) || 4, 3, 12));
    if (kind === 'octa') n = 4;
    var radius = clamp(Number(spec.radius) || 1, 0.45, 3);
    var height = clamp(Number(spec.height) || 1.2, 0.3, 4.5);
    var faceCount = kind === 'prism' ? n + 2 : (kind === 'pyramid' ? n + 1 : 8);
    var colors = Array.isArray(spec.colors) ? spec.colors.slice(0, faceCount) : [];
    while (colors.length < faceCount) colors.push(PALETTE[colors.length % PALETTE.length]);
    colors = colors.map(function (c) { return normalizeHex(c); });
    var stickers = {};
    if (spec.stickers && typeof spec.stickers === 'object') {
      Object.keys(spec.stickers).forEach(function (k) {
        var i = parseInt(k, 10);
        if (i >= 0 && i < faceCount && typeof spec.stickers[k] === 'string' && spec.stickers[k].length <= 12) {
          stickers[i] = spec.stickers[k];
        }
      });
    }
    var name = spec.name || autoName(kind, n);
    return {
      id: spec.id || 'custom',
      name: name, kind: kind, n: n, radius: radius, height: height,
      colors: colors, stickers: stickers,
      photo: !!spec.photo
    };
  }

  function autoName(kind, n) {
    if (kind === 'octa') return 'Octahedron';
    var poly = ['', '', '', 'Triangular', 'Square', 'Pentagonal', 'Hexagonal', 'Heptagonal',
      'Octagonal', 'Nonagonal', 'Decagonal', 'Hendecagonal', 'Dodecagonal'][n] || (n + '-gon');
    return poly + (kind === 'prism' ? ' Prism' : ' Pyramid');
  }

  function normalizeHex(c) {
    if (typeof c !== 'string') return PALETTE[0];
    var v = c.trim().replace(/^#/, '');
    if (/^[0-9a-fA-F]{3}$/.test(v)) v = v[0] + v[0] + v[1] + v[1] + v[2] + v[2];
    if (!/^[0-9a-fA-F]{6}$/.test(v)) return PALETTE[0];
    return '#' + v.toLowerCase();
  }

  /* ------------------------------------------------------------------ *
   * photo → solid: pure pixel maths, no canvas and no DOM, so the harness
   * and the browser run exactly the same guess.
   *   input : { data: [r,g,b,a, ...], width, height }  (ImageData-like)
   *   output: { shapeId, kind, n, radius, height, colors, features, ... }
   * Everything stays on the device: nothing is uploaded and no AI service
   * is called — a handful of silhouette measurements and a colour histogram.
   * ------------------------------------------------------------------ */
  var PHOTO_PROTOTYPES = [
    /* a = width / height of the silhouette, fill = how much of its box the
       object fills, top/bot = width of the top and bottom quarter against the
       widest part, edge = how much internal detail the object has (a box shows
       its own fold lines, a can is smooth). Together they separate boxes,
       cans, tents and diamonds. */
    { id: 'cube',          a: 1.00, fill: 0.92, top: 1.00, bot: 1.00, edge: 0.30 },
    { id: 'triprism',      a: 1.30, fill: 0.80, top: 0.95, bot: 0.95, edge: 0.26 },
    { id: 'pentaprism',    a: 0.80, fill: 0.88, top: 1.00, bot: 1.00, edge: 0.20 },
    { id: 'hexprism',      a: 0.50, fill: 0.85, top: 0.85, bot: 0.90, edge: 0.16 },
    /* a round object seen side-on: a circle in the frame — a can, a mug, a ball */
    { id: 'hexprism',      a: 1.00, fill: 0.785, top: 0.62, bot: 0.62, edge: 0.12 },
    { id: 'squarepyramid', a: 1.00, fill: 0.62, top: 0.30, bot: 1.00, edge: 0.24 },
    { id: 'tetrahedron',   a: 0.95, fill: 0.50, top: 0.12, bot: 1.00, edge: 0.20 },
    { id: 'hexpyramid',    a: 0.80, fill: 0.55, top: 0.25, bot: 1.00, edge: 0.18 },
    { id: 'octahedron',    a: 1.00, fill: 0.50, top: 0.30, bot: 0.30, edge: 0.18 }
  ];

  function analyzePhoto(img) {
    if (!img || !img.data) return null;
    var w = img.width | 0, h = img.height | 0, data = img.data;
    if (w < 8 || h < 8 || data.length < w * h * 4) return null;

    /* 1. sample the photo onto a small grid (nearest neighbour, aspect kept) */
    var N = 48, gh = N, gw = N, cells = gw * gh;
    var R = new Array(cells), G = new Array(cells), B = new Array(cells), A = new Array(cells);
    var x, y, i;
    for (y = 0; y < gh; y++) {
      var sy = Math.min(h - 1, Math.floor((y + 0.5) * h / gh));
      for (x = 0; x < gw; x++) {
        var sx = Math.min(w - 1, Math.floor((x + 0.5) * w / gw));
        i = (sy * w + sx) * 4;
        var k = y * gw + x;
        R[k] = data[i]; G[k] = data[i + 1]; B[k] = data[i + 2]; A[k] = data.length > i + 3 ? data[i + 3] : 255;
      }
    }

    /* 2. the photo's edge is taken as the background (a wall, a table, a page) */
    var br = 0, bgc = 0, bb = 0, bn = 0;
    for (y = 0; y < gh; y++) {
      for (x = 0; x < gw; x++) {
        if (x > 2 && y > 2 && x < gw - 3 && y < gh - 3) continue;
        var kb = y * gw + x;
        if (A[kb] < 32) continue;
        br += R[kb]; bgc += G[kb]; bb += B[kb]; bn++;
      }
    }
    if (!bn) { br = 255; bgc = 255; bb = 255; bn = 1; }
    br /= bn; bgc /= bn; bb /= bn;

    /* 3. foreground mask */
    var mask = new Array(cells), fg = 0;
    for (i = 0; i < cells; i++) {
      var on = A[i] >= 32 && (Math.abs(R[i] - br) + Math.abs(G[i] - bgc) + Math.abs(B[i] - bb)) / 3 > 34;
      mask[i] = on ? 1 : 0;
      if (on) fg++;
    }
    var frac = fg / cells;
    var segmented = frac >= 0.05 && frac <= 0.97;
    var minX = gw, minY = gh, maxX = -1, maxY = -1;
    if (!segmented) {
      /* busy background: the whole frame is the object, so only its shape counts */
      for (i = 0; i < cells; i++) mask[i] = 1;
      fg = cells; frac = 1;
      minX = 0; minY = 0; maxX = gw - 1; maxY = gh - 1;
    } else {
      for (y = 0; y < gh; y++) {
        for (x = 0; x < gw; x++) {
          if (!mask[y * gw + x]) continue;
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    var bw = Math.max(1, maxX - minX + 1), bh = Math.max(1, maxY - minY + 1);

    /* 4. silhouette measurements */
    var aspect = (bw * w / gw) / (bh * h / gh);
    var fill = clamp(fg / (bw * bh), 0, 1);
    var rowW = [], row;
    for (y = minY; y <= maxY; y++) {
      var c = 0;
      for (x = minX; x <= maxX; x++) if (mask[y * gw + x]) c++;
      rowW.push(c);
    }
    function meanBand(from, to) {
      var s = 0, n = 0;
      for (var q = from; q < to; q++) { s += rowW[q]; n++; }
      return n ? s / n : 0;
    }
    var band = Math.max(1, Math.round(bh * 0.25));
    var peak = 1;
    for (i = 0; i < rowW.length; i++) peak = Math.max(peak, rowW[i]);
    var taperTop = clamp(meanBand(0, band) / peak, 0, 1.4);
    var taperBot = clamp(meanBand(rowW.length - band, rowW.length) / peak, 0, 1.4);

    var inter = 0, uni = 0;
    for (y = minY; y <= maxY; y++) {
      for (x = 0; x < bw; x++) {
        var a1 = mask[y * gw + minX + x];
        var a2 = mask[y * gw + minX + (bw - 1 - x)];
        if (a1 && a2) inter++;
        if (a1 || a2) uni++;
      }
    }
    var symmetry = uni ? inter / uni : 1;

    /* 5. how busy the object is inside its own outline (its fold lines, its print) */
    var gray = new Array(cells), gsum = 0, gn = 0;
    for (i = 0; i < cells; i++) gray[i] = 0.299 * R[i] + 0.587 * G[i] + 0.114 * B[i];
    for (y = minY; y <= maxY; y++) {
      for (x = minX; x <= maxX; x++) {
        var kk = y * gw + x;
        if (!mask[kk]) continue;
        var gx = x + 1 < gw ? Math.abs(gray[kk + 1] - gray[kk]) : 0;
        var gy = y + 1 < gh ? Math.abs(gray[kk + gw] - gray[kk]) : 0;
        gsum += gx + gy; gn++;
      }
    }
    var edges = clamp(gn ? gsum / (gn * 2 * 255) : 0, 0, 1);

    /* 6. match to the closest solid */
    var best = null, bestD = 1e9, scores = [];
    for (i = 0; i < PHOTO_PROTOTYPES.length; i++) {
      var pr = PHOTO_PROTOTYPES[i];
      var d = 1.6 * Math.abs(Math.log(aspect / pr.a) / Math.LN2) +
              1.2 * Math.abs(fill - pr.fill) +
              1.4 * Math.abs(taperTop - pr.top) +
              0.6 * Math.abs(taperBot - pr.bot) +
              0.8 * Math.abs(edges - pr.edge) +
              0.5 * (1 - symmetry);
      scores.push({ id: pr.id, d: round(d, 4) });
      if (d < bestD) { bestD = d; best = pr; }
    }
    scores.sort(function (p, q) { return p.d - q.d; });

    var preset = presetById(best.id) || PRESETS[0];
    var radius = 1;
    var height;
    if (preset.kind === 'prism') {
      /* keep the width the photo suggests and turn the height into a prism */
      var side = 2 * radius * Math.sin(PI / preset.n);
      height = clamp(side / clamp(aspect, 0.15, 6), 0.3, 4.5);
    } else if (preset.kind === 'pyramid') {
      height = clamp(0.8 + (1 - clamp(taperTop, 0, 1)) * 2.4, 0.6, 4.5);
    } else {
      height = preset.height;
    }

    /* 7. colours: biggest colour buckets of the object itself */
    var buckets = {}, order = [];
    for (i = 0; i < cells; i++) {
      if (!mask[i]) continue;
      var key = (R[i] >> 3) + ',' + (G[i] >> 3) + ',' + (B[i] >> 3);
      if (!buckets[key]) { buckets[key] = { n: 0, r: 0, g: 0, b: 0 }; order.push(key); }
      var bk = buckets[key];
      bk.n++; bk.r += R[i]; bk.g += G[i]; bk.b += B[i];
    }
    order.sort(function (p, q) { return buckets[q].n - buckets[p].n; });
    var colors = [];
    for (i = 0; i < order.length && colors.length < 6; i++) {
      var kb2 = buckets[order[i]];
      if (kb2.n < cells * 0.004) break;
      var hex = hexOf(kb2.r / kb2.n, kb2.g / kb2.n, kb2.b / kb2.n);
      var seen = false, j;
      for (j = 0; j < colors.length; j++) if (hexDist(colors[j], hex) < 46) seen = true;
      if (!seen) colors.push(hex);
    }
    /* too few colours in the object (a plain card, a white mug): keep the
       palette in its own family instead of jumping to unrelated hues */
    var factors = [1.22, 0.78, 1.42, 0.62, 1.6];
    var real = Math.max(1, colors.length), pad = 0;
    while (colors.length < 6) {
      colors.push(shadeHex(colors[pad % real], factors[Math.floor(pad / real) % factors.length]));
      pad++;
    }

    return {
      shapeId: preset.id,
      kind: preset.kind,
      n: preset.n,
      radius: radius,
      height: round(height, 3),
      colors: colors,
      segmented: segmented,
      confidence: segmented && bestD < 0.55 ? 'high' : (bestD < 1.0 ? 'medium' : 'low'),
      features: {
        aspect: round(aspect, 3), fill: round(fill, 3),
        taperTop: round(taperTop, 3), taperBottom: round(taperBot, 3),
        symmetry: round(symmetry, 3), edges: round(edges, 3), coverage: round(frac, 3)
      },
      match: round(bestD, 3),
      alternatives: scores.slice(0, 3)
    };
  }

  function hexOf(r, g, b) {
    function h2(v) {
      var s = Math.round(clamp(v, 0, 255)).toString(16);
      return s.length < 2 ? '0' + s : s;
    }
    return '#' + h2(r) + h2(g) + h2(b);
  }

  function shadeHex(hex, f) {
    var v = normalizeHex(hex).replace('#', '');
    return hexOf(parseInt(v.slice(0, 2), 16) * f, parseInt(v.slice(2, 4), 16) * f, parseInt(v.slice(4, 6), 16) * f);
  }

  function hexDist(a, b) {
    var A2 = normalizeHex(a).replace('#', ''), B2 = normalizeHex(b).replace('#', '');
    var dr = parseInt(A2.slice(0, 2), 16) - parseInt(B2.slice(0, 2), 16);
    var dg = parseInt(A2.slice(2, 4), 16) - parseInt(B2.slice(2, 4), 16);
    var db = parseInt(A2.slice(4, 6), 16) - parseInt(B2.slice(4, 6), 16);
    return Math.sqrt(dr * dr + dg * dg + db * db);
  }

  /* a spec built from an analysis result, ready for build() */
  function specFromPhoto(analysis, overrides) {
    var a = analysis || {};
    var preset = presetById(a.shapeId) || PRESETS[0];
    var named = !(overrides && (overrides.kind || overrides.n));
    var spec = normalize({
      id: 'photo',
      name: named ? preset.name : null,
      kind: overrides && overrides.kind ? overrides.kind : (a.kind || preset.kind),
      n: overrides && overrides.n ? overrides.n : (a.n || preset.n),
      radius: overrides && overrides.radius ? overrides.radius : (a.radius || 1),
      height: overrides && overrides.height ? overrides.height : (a.height || preset.height),
      colors: a.colors || null,
      photo: true
    });
    return spec;
  }

  /* ------------------------------------------------------------------ *
   * base polygon and edges
   * ------------------------------------------------------------------ */
  function basePoly(n, R, phase) {
    var pts = [], i, th;
    for (i = 0; i < n; i++) {
      th = -PI / 2 + (phase || 0) + TAU * i / n;
      pts.push([R * Math.cos(th), R * Math.sin(th)]);
    }
    return pts;
  }

  function edgeInfo(p, q) {
    var ex = q[0] - p[0], ey = q[1] - p[1], len = Math.hypot(ex, ey) || 1e-9;
    var ux = ex / len, uy = ey / len;
    return {
      e: [ux, uy],
      o: [uy, -ux],               /* outward normal for a CCW polygon */
      len: len,
      mid: [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]
    };
  }

  /* ------------------------------------------------------------------ *
   * model construction (the net, in the flat plane)
   * ------------------------------------------------------------------ */
  function build(spec) {
    spec = normalize(spec);
    var n = spec.n, R = spec.radius, H = spec.height;
    var base = basePoly(n, R, 0);
    var faces = [];
    var apothem = R * Math.cos(PI / n);

    function addFace(face) {
      face.index = faces.length;
      face.color = spec.colors[face.index] || PALETTE[face.index % PALETTE.length];
      face.sticker = spec.stickers[face.index] || null;
      faces.push(face);
    }

    if (spec.kind === 'octa') {
      /* regular octahedron = the classic net of 8 equilateral triangles.
         Tree layout: top ring T0..T3 around the upper pole, bottom ring B0..B3
         hanging off it (B0 off T0's equator edge, then around the lower pole).
         Each joint folds by 180deg - 109.47deg; the sign pattern below was
         solved numerically so the strip closes into a regular octahedron. */
      var edgeLen = dist2(base[0], base[1]);
      var l8 = Math.sqrt(3) / 2 * edgeLen;
      var beta8 = PI - Math.acos(-1 / 3);
      var ed8 = edgeInfo(base[0], base[1]);
      var Zp = 'Zp', Zm = 'Zm';
      var node = function (i) { return i < 4 ? base[i] : null; };
      var tri = [
        { v: [0, 1, Zp], parent: -1, edge: [0, 1], sign: 0 },
        { v: [1, 2, Zp], parent: 0, edge: [1, Zp], sign: 1 },
        { v: [2, 3, Zp], parent: 1, edge: [2, Zp], sign: 1 },
        { v: [3, 0, Zp], parent: 2, edge: [3, Zp], sign: 1 },
        { v: [0, 1, Zm], parent: 0, edge: [0, 1], sign: 1 },
        { v: [1, 2, Zm], parent: 4, edge: [1, Zm], sign: -1 },
        { v: [2, 3, Zm], parent: 5, edge: [2, Zm], sign: -1 },
        { v: [3, 0, Zm], parent: 6, edge: [3, Zm], sign: -1 }
      ];
      var eq = function (a, b) { return a === b || (a + '') === (b + ''); };
      var rootFlat = [base[0], base[1], [ed8.mid[0] + ed8.o[0] * l8, ed8.mid[1] + ed8.o[1] * l8]];
      var flatOf = [], chainOf = [];
      for (var t8 = 0; t8 < 8; t8++) {
        var face8 = tri[t8];
        if (face8.parent < 0) {
          flatOf[t8] = rootFlat.slice();
          chainOf[t8] = [];
          continue;
        }
        var par = tri[face8.parent], pFlat = flatOf[face8.parent];
        var ia = -1, ib = -1, ic = -1, k8;
        for (k8 = 0; k8 < 3; k8++) {
          if (eq(par.v[k8], face8.edge[0])) ia = k8;
          else if (eq(par.v[k8], face8.edge[1])) ib = k8;
          else ic = k8;
        }
        var fa = pFlat[ia], fb = pFlat[ib];
        var third8 = reflect2(pFlat[ic], fa, unit2(fa, fb));
        var own = [];
        for (k8 = 0; k8 < 3; k8++) {
          var found = -1, m8;
          for (m8 = 0; m8 < 3; m8++) if (eq(par.v[m8], face8.v[k8])) { found = m8; break; }
          own.push(found >= 0 ? pFlat[found] : third8);
        }
        flatOf[t8] = own;
        chainOf[t8] = chainOf[face8.parent].concat([{ a: fa, b: fb, ang: face8.sign * beta8 }]);
      }
      for (var f8 = 0; f8 < 8; f8++) {
        addFace({
          id: 'f' + f8, label: 'Face ' + (f8 + 1), role: f8 < 4 ? 'wall' : 'top',
          poly: flatOf[f8].slice(),
          chain: chainOf[f8]
        });
      }
    } else {
      /* base face */
      addFace({ id: 'base', label: 'Base', role: 'base', poly: base.slice(), chain: [] });

      var phi = PI - Math.atan2(H, apothem);   /* relative fold of a side face */
      var slant = Math.hypot(apothem, H);
      var i, p, q, ed;

      for (i = 0; i < n; i++) {
        p = base[i]; q = base[(i + 1) % n];
        ed = edgeInfo(p, q);
        if (spec.kind === 'prism') {
          var pTop = [p[0] + ed.o[0] * H, p[1] + ed.o[1] * H];
          var qTop = [q[0] + ed.o[0] * H, q[1] + ed.o[1] * H];
          addFace({
            id: 'w' + i, label: 'Side ' + (i + 1), role: 'wall',
            poly: [p, q, qTop, pTop],
            chain: [{ a: p, b: q, ang: -PI / 2 }]
          });
        } else {
          var apex = [ed.mid[0] + ed.o[0] * slant, ed.mid[1] + ed.o[1] * slant];
          addFace({
            id: 'w' + i, label: 'Face ' + (i + 1), role: 'wall',
            poly: [p, q, apex],
            chain: [{ a: p, b: q, ang: -phi }]
          });
        }
      }

      if (spec.kind === 'prism') {
        var e0 = edgeInfo(base[0], base[1]);
        var A = [base[0][0] + e0.o[0] * H, base[0][1] + e0.o[1] * H];
        var B = [base[1][0] + e0.o[0] * H, base[1][1] + e0.o[1] * H];
        /* the lid is the base polygon mirrored across edge 0 and pushed H outward,
           so its edge 0 sits exactly on the top edge of wall 0 */
        var topPoly = base.map(function (pt) {
          var m2 = reflect2(pt, base[0], e0.e);
          return [m2[0] + e0.o[0] * H, m2[1] + e0.o[1] * H];
        });
        addFace({
          id: 'top', label: 'Top', role: 'top',
          poly: topPoly,
          chain: [{ a: base[0], b: base[1], ang: -PI / 2 }, { a: A, b: B, ang: -PI / 2 }]
        });
      }
    }

    return {
      spec: spec,
      faces: faces,
      base: base,
      apothem: apothem,
      kind: spec.kind,
      n: n,
      radius: R,
      height: H
    };
  }

  /* ------------------------------------------------------------------ *
   * pose: world-space vertices of every face at fold t (0 = flat net, 1 = solid)
   * ------------------------------------------------------------------ */
  function posePoint(chain, t, p2) {
    var p = p2to3(p2);
    for (var k = chain.length - 1; k >= 0; k--) {
      var h = chain[k];
      p = rotAboutLine(p, h.a, h.b, h.ang * t);
    }
    return p;
  }

  function pose(model, t) {
    t = clamp(t, 0, 1);
    return model.faces.map(function (face) {
      var pts = face.poly.map(function (p) { return posePoint(face.chain, t, p); });
      return { face: face, points: pts };
    });
  }

  /* ------------------------------------------------------------------ *
   * metrics
   * ------------------------------------------------------------------ */
  function faceArea3(pts) {
    /* Newell normal magnitude / 2 */
    var nx = 0, ny = 0, nz = 0;
    for (var i = 0; i < pts.length; i++) {
      var a = pts[i], b = pts[(i + 1) % pts.length];
      nx += (a[1] - b[1]) * (a[2] + b[2]);
      ny += (a[2] - b[2]) * (a[0] + b[0]);
      nz += (a[0] - b[0]) * (a[1] + b[1]);
    }
    return Math.sqrt(nx * nx + ny * ny + nz * nz) / 2;
  }

  function counts(spec) {
    spec = normalize(spec);
    if (spec.kind === 'octa') return { V: 6, E: 12, F: 8 };
    if (spec.kind === 'prism') return { V: 2 * spec.n, E: 3 * spec.n, F: spec.n + 2 };
    return { V: spec.n + 1, E: 2 * spec.n, F: spec.n + 1 };
  }

  function analytic(spec) {
    var s = normalize(spec), n = s.n, R = s.radius, H = s.height;
    var side = 2 * R * Math.sin(PI / n);
    var baseArea = 0.5 * n * R * R * Math.sin(TAU / n);
    var basePerim = n * side;
    if (s.kind === 'prism') {
      return { area: 2 * baseArea + basePerim * H, volume: baseArea * H, side: side, baseArea: baseArea };
    }
    if (s.kind === 'pyramid') {
      var ap = R * Math.cos(PI / n);
      var slant = Math.hypot(ap, H);
      return { area: baseArea + 0.5 * basePerim * slant, volume: baseArea * H / 3, side: side, baseArea: baseArea };
    }
    /* regular octahedron: diameter 2R across the equator, edge a = R*sqrt(2) */
    var a = R * Math.SQRT2;
    return { area: 2 * Math.sqrt(3) * a * a, volume: Math.SQRT2 / 3 * a * a * a, side: a, baseArea: a * a };
  }

  function measure(spec) {
    var model = build(spec);
    var posed = pose(model, 1);
    var area = 0, verts = [], i, j;
    posed.forEach(function (f) {
      area += faceArea3(f.points);
      for (i = 0; i < f.points.length; i++) verts.push(f.points[i]);
    });
    /* centroid of all vertices is inside a convex solid */
    var c = [0, 0, 0];
    verts.forEach(function (v) { c = vadd(c, v); });
    c = vmul(c, 1 / (verts.length || 1));
    var volume = 0;
    posed.forEach(function (f) {
      var a2 = faceArea3(f.points);
      if (a2 < 1e-9) return;
      var d = Math.abs(vdot(vsub(f.points[0], c), faceNormal(f.points)));
      volume += a2 * d / 3;
    });
    var cnt = counts(spec);
    return {
      faces: cnt.F, edges: cnt.E, vertices: cnt.V,
      euler: cnt.V - cnt.E + cnt.F,
      area: area, volume: volume,
      areaExact: analytic(spec).area, volumeExact: analytic(spec).volume
    };
  }

  function faceNormal(pts) {
    var nx = 0, ny = 0, nz = 0;
    for (var i = 0; i < pts.length; i++) {
      var a = pts[i], b = pts[(i + 1) % pts.length];
      nx += (a[1] - b[1]) * (a[2] + b[2]);
      ny += (a[2] - b[2]) * (a[0] + b[0]);
      nz += (a[0] - b[0]) * (a[1] + b[1]);
    }
    var l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
    return [nx / l, ny / l, nz / l];
  }

  /* ------------------------------------------------------------------ *
   * sharing codec: base64url(JSON) with a hand-rolled UTF-8 + base64
   * (no btoa / TextEncoder so the harness can run it anywhere)
   * ------------------------------------------------------------------ */
  var B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

  function utf8Bytes(str) {
    var out = [], i, c;
    for (i = 0; i < str.length; i++) {
      c = str.charCodeAt(i);
      if (c < 0x80) out.push(c);
      else if (c < 0x800) { out.push(0xc0 | (c >> 6), 0x80 | (c & 63)); }
      else if (c >= 0xd800 && c <= 0xdbff && i + 1 < str.length) {
        var c2 = str.charCodeAt(i + 1);
        var cp = 0x10000 + ((c - 0xd800) << 10) + (c2 - 0xdc00);
        out.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 63), 0x80 | ((cp >> 6) & 63), 0x80 | (cp & 63));
        i++;
      } else { out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63)); }
    }
    return out;
  }

  function bytesToUtf8(bytes) {
    var out = '', i = 0, c, c2, c3, c4;
    while (i < bytes.length) {
      c = bytes[i++];
      if (c < 0x80) out += String.fromCharCode(c);
      else if (c >= 0xc0 && c < 0xe0) { out += String.fromCharCode(((c & 31) << 6) | (bytes[i++] & 63)); }
      else if (c >= 0xe0 && c < 0xf0) {
        c2 = bytes[i++]; c3 = bytes[i++];
        out += String.fromCharCode(((c & 15) << 12) | ((c2 & 63) << 6) | (c3 & 63));
      } else {
        c2 = bytes[i++]; c3 = bytes[i++]; c4 = bytes[i++];
        var cp = ((c & 7) << 18) | ((c2 & 63) << 12) | ((c3 & 63) << 6) | (c4 & 63);
        cp -= 0x10000;
        out += String.fromCharCode(0xd800 + (cp >> 10), 0xdc00 + (cp & 1023));
      }
    }
    return out;
  }

  function b64encode(bytes) {
    var out = '', i;
    for (i = 0; i + 2 < bytes.length; i += 3) {
      var n = (bytes[i] << 16) | (bytes[i + 1] << 8) | bytes[i + 2];
      out += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] + B64[(n >> 6) & 63] + B64[n & 63];
    }
    var rest = bytes.length - i;
    if (rest === 1) {
      var n1 = bytes[i] << 16;
      out += B64[(n1 >> 18) & 63] + B64[(n1 >> 12) & 63];
    } else if (rest === 2) {
      var n2 = (bytes[i] << 16) | (bytes[i + 1] << 8);
      out += B64[(n2 >> 18) & 63] + B64[(n2 >> 12) & 63] + B64[(n2 >> 6) & 63];
    }
    return out;
  }

  function b64decode(str) {
    var bytes = [], i, buf = 0, bits = 0;
    for (i = 0; i < str.length; i++) {
      var v = B64.indexOf(str[i]);
      if (v < 0) continue;
      buf = (buf << 6) | v; bits += 6;
      if (bits >= 8) { bits -= 8; bytes.push((buf >> bits) & 0xff); }
    }
    return bytes;
  }

  function encode(spec) {
    var s = normalize(spec);
    var payload = {
      v: 1,
      k: s.kind === 'pyramid' ? 'y' : (s.kind === 'octa' ? 'o' : 'p'),
      n: s.n,
      r: round(s.radius, 3),
      h: round(s.height, 3),
      c: s.colors.map(function (c) { return c.replace('#', ''); }),
      t: s.name
    };
    var st = {};
    Object.keys(s.stickers).forEach(function (i) { st[i] = s.stickers[i]; });
    if (Object.keys(st).length) payload.s = st;
    if (s.photo) payload.p = 1;
    return b64encode(utf8Bytes(JSON.stringify(payload)));
  }

  function decode(str) {
    if (!str || typeof str !== 'string') return null;
    str = str.trim().replace(/^.*\?s=/, '').replace(/[^A-Za-z0-9\-_]/g, '');
    if (!str || str.length > 2400) return null;
    try {
      var json = bytesToUtf8(b64decode(str));
      var p = JSON.parse(json);
      if (!p || p.v !== 1) return null;
      var kind = p.k === 'y' ? 'pyramid' : (p.k === 'o' ? 'octa' : 'prism');
      var spec = normalize({
        kind: kind, n: p.n, radius: p.r, height: p.h,
        colors: Array.isArray(p.c) ? p.c.map(function (x) { return '#' + String(x).replace('#', ''); }) : null,
        stickers: p.s || null,
        name: typeof p.t === 'string' ? p.t.slice(0, 40) : null,
        id: 'shared',
        photo: p.p === 1
      });
      return spec;
    } catch (e) { return null; }
  }

  function parseQuery(qs) {
    if (!qs) return null;
    var q = String(qs).replace(/^[^?]*\?/, '').replace(/^#/, '');
    var m = q.match(/(?:^|&)s=([^&]*)/);
    return m ? decode(m[1]) : null;
  }

  function shareUrl(spec, base) {
    var b = base || (typeof location !== 'undefined' ? location.origin + location.pathname : 'https://3d.wishwifi.com/');
    return b.split('?')[0] + '?s=' + encode(spec);
  }

  /* ------------------------------------------------------------------ *
   * printable net → SVG
   * ------------------------------------------------------------------ */
  function svgPath(poly, close) {
    return poly.map(function (p, i) {
      return (i ? 'L' : 'M') + round(p[0], 2) + ' ' + round(p[1], 2);
    }).join(' ') + (close === false ? '' : ' Z');
  }

  function edgeKey(a, b) {
    var k1 = round(a[0], 2) + ',' + round(a[1], 2);
    var k2 = round(b[0], 2) + ',' + round(b[1], 2);
    return k1 < k2 ? k1 + '|' + k2 : k2 + '|' + k1;
  }

  function freeEdges(model) {
    var seen = {}, order = [];
    model.faces.forEach(function (f, fi) {
      for (var i = 0; i < f.poly.length; i++) {
        var a = f.poly[i], b = f.poly[(i + 1) % f.poly.length];
        var key = edgeKey(a, b);
        if (!seen[key]) { seen[key] = { a: a, b: b, faces: [fi], len: dist2(a, b) }; order.push(key); }
        else seen[key].faces.push(fi);
      }
    });
    return order.map(function (k) { return seen[k]; }).filter(function (e) { return e.faces.length === 1; });
  }

  function tabPoly(a, b, width, outwardSign) {
    /* trapezoid glue tab on edge a-b, pointing away from the face centre side */
    var dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy) || 1;
    var ux = dx / len, uy = dy / len;
    var nx = uy * (outwardSign || 1), ny = -ux * (outwardSign || 1);
    var inset = Math.min(len * 0.18, width * 0.9);
    var w = width;
    return [
      a,
      b,
      [b[0] + nx * w - ux * inset, b[1] + ny * w - uy * inset],
      [a[0] + nx * w + ux * inset, a[1] + ny * w + uy * inset]
    ];
  }

  function pointInPoly(p, poly) {
    var inside = false, i, j;
    for (i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      var xi = poly[i][0], yi = poly[i][1], xj = poly[j][0], yj = poly[j][1];
      if (((yi > p[1]) !== (yj > p[1])) && (p[0] < (xj - xi) * (p[1] - yi) / ((yj - yi) || 1e-12) + xi)) inside = !inside;
    }
    return inside;
  }

  function glueTabs(model, tabW) {
    /* one glue tab per face, on its longest free edge; a tab is dropped when it
       would lie on top of another face of the sheet */
    var free = freeEdges(model);
    var tabs = [];
    model.faces.forEach(function (f, fi) {
      var best = null;
      free.forEach(function (e) {
        if (e.faces[0] !== fi) return;
        if (!best || e.len > best.len) best = e;
      });
      if (!best) return;
      var centre = polyCentroid2(f.poly);
      var mx = (best.a[0] + best.b[0]) / 2, my = (best.a[1] + best.b[1]) / 2;
      var ex = best.b[0] - best.a[0], ey = best.b[1] - best.a[1];
      var nx = ey, ny = -ex;
      var outward = ((mx - centre[0]) * nx + (my - centre[1]) * ny) > 0 ? 1 : -1;
      var tab = tabPoly(best.a, best.b, tabW, outward);
      var clash = false;
      var probe = [tab[2], tab[3], [(tab[2][0] + tab[3][0]) / 2, (tab[2][1] + tab[3][1]) / 2]];
      model.faces.forEach(function (g) {
        probe.forEach(function (pt) { if (pointInPoly(pt, g.poly)) clash = true; });
        for (var q = 0; q < g.poly.length; q++) {
          if (pointInPoly(g.poly[q], tab)) clash = true;
        }
      });
      if (!clash) tabs.push(tab);
    });
    return tabs;
  }

  function netSVG(spec, opts) {
    opts = opts || {};
    var model = build(spec);
    var s = model.spec;
    var m = measure(s);
    var minX = 1e9, minY = 1e9, maxX = -1e9, maxY = -1e9;
    model.faces.forEach(function (f) {
      f.poly.forEach(function (p) {
        minX = Math.min(minX, p[0]); maxX = Math.max(maxX, p[0]);
        minY = Math.min(minY, p[1]); maxY = Math.max(maxY, p[1]);
      });
    });
    var w = maxX - minX, h = maxY - minY;
    var span = Math.max(w, h, 1e-6);
    var S = (opts.width || 640) / span;          /* px per world unit */
    var pad = 26, tabW = 0.038 * span * S;
    var headH = 24, footH = 30;
    var vbW = Math.ceil(w * S + pad * 2 + tabW * 2);
    var vbH = Math.ceil(h * S + pad * 2 + tabW * 2 + headH + footH);
    var X = function (p) { return round(pad + tabW + (p[0] - minX) * S, 2); };
    var Y = function (p) { return round(headH + pad + tabW + (maxY - p[1]) * S, 2); };

    var tabs = glueTabs(model, 0.038 * span);
    var numSize = Math.max(11, Math.round(0.05 * span * S));

    var svg = [];
    svg.push('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + vbW + ' ' + vbH +
      '" width="' + vbW + '" height="' + vbH + '" role="img" aria-label="Printable net of a ' + esc(s.name) + '">');
    svg.push('<rect x="0" y="0" width="' + vbW + '" height="' + vbH + '" fill="#ffffff"/>');
    svg.push('<g stroke-linejoin="round">');

    /* glue tabs sit behind the faces */
    tabs.forEach(function (t) {
      var pts = t.map(function (p) { return [X(p), Y(p)]; });
      svg.push('<path d="' + svgPath(pts) + '" fill="#f1f5f9" stroke="#94a3b8" stroke-width="1.2" stroke-dasharray="5 4"/>');
    });

    /* faces */
    model.faces.forEach(function (f) {
      var pts = f.poly.map(function (p) { return [X(p), Y(p)]; });
      svg.push('<path d="' + svgPath(pts) + '" fill="' + (opts.mono ? '#ffffff' : hexA(f.color, 0.18)) +
        '" stroke="#0f172a" stroke-width="2.2"/>');
    });

    /* fold lines: every edge shared by two faces */
    var shared = {};
    model.faces.forEach(function (f) {
      for (var i = 0; i < f.poly.length; i++) {
        var a = f.poly[i], b = f.poly[(i + 1) % f.poly.length];
        var key = edgeKey(a, b);
        (shared[key] = shared[key] || []).push([a, b]);
      }
    });
    Object.keys(shared).forEach(function (k) {
      if (shared[k].length < 2) return;
      var a = shared[k][0][0], b = shared[k][0][1];
      svg.push('<line x1="' + X(a) + '" y1="' + Y(a) + '" x2="' + X(b) + '" y2="' + Y(b) +
        '" stroke="#e11d48" stroke-width="1.8" stroke-dasharray="8 6" stroke-linecap="round"/>');
    });
    svg.push('</g>');

    /* face numbers */
    model.faces.forEach(function (f, fi) {
      var c = polyCentroid2(f.poly);
      svg.push('<text x="' + X(c) + '" y="' + round(Y(c) + numSize * 0.36, 2) +
        '" font-family="system-ui,-apple-system,Segoe UI,sans-serif" font-size="' + numSize +
        '" fill="#334155" text-anchor="middle">' + (fi + 1) + '</text>');
    });

    /* header + footer */
    svg.push('<text x="' + (vbW / 2) + '" y="' + 16 +
      '" font-family="system-ui,-apple-system,Segoe UI,sans-serif" font-size="12" fill="#94a3b8" text-anchor="middle">' +
      esc('Fold3D · 3d.wishwifi.com — cut on the solid lines, fold on the red dashed lines, glue the tabs') + '</text>');
    var foot = s.name + '  ·  ' + m.faces + ' faces · ' + m.edges + ' edges · ' + m.vertices +
      ' vertices  ·  V − E + F = ' + m.euler;
    svg.push('<text x="' + (vbW / 2) + '" y="' + (vbH - 12) +
      '" font-family="system-ui,-apple-system,Segoe UI,sans-serif" font-size="13" fill="#64748b" text-anchor="middle">' +
      esc(foot) + '</text>');
    svg.push('</svg>');
    return svg.join('');
  }

  function hexA(hex, a) {
    var v = normalizeHex(hex).replace('#', '');
    var r = parseInt(v.slice(0, 2), 16), g = parseInt(v.slice(2, 4), 16), b = parseInt(v.slice(4, 6), 16);
    return 'rgba(' + r + ',' + g + ',' + b + ',' + a + ')';
  }

  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  /* ------------------------------------------------------------------ *
   * export
   * ------------------------------------------------------------------ */
  var api = {
    VERSION: '1.1.0',
    PALETTE: PALETTE,
    PRESETS: PRESETS,
    PHOTO_PROTOTYPES: PHOTO_PROTOTYPES,
    presetById: presetById,
    specFromPreset: specFromPreset,
    analyzePhoto: analyzePhoto,
    specFromPhoto: specFromPhoto,
    normalize: normalize,
    autoName: autoName,
    build: build,
    pose: pose,
    counts: counts,
    analytic: analytic,
    measure: measure,
    encode: encode,
    decode: decode,
    parseQuery: parseQuery,
    shareUrl: shareUrl,
    netSVG: netSVG,
    glueTabs: glueTabs,
    pointInPoly: pointInPoly,
    freeEdges: freeEdges,
    _internals: {
      basePoly: basePoly, edgeInfo: edgeInfo, rotAboutLine: rotAboutLine,
      b64encode: b64encode, b64decode: b64decode, utf8Bytes: utf8Bytes, bytesToUtf8: bytesToUtf8,
      faceArea3: faceArea3, reflect2: reflect2, pointInPoly: pointInPoly
    }
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.Fold3D = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
