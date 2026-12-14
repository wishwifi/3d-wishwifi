/* Fold3D app — Three.js viewer, pull-string control, studio, sharing.
   Geometry, nets and the share codec live in assets/core.js (window.Fold3D). */
(function () {
  'use strict';
  var F = window.Fold3D;
  var $ = function (id) { return document.getElementById(id); };
  var qs = function (s, r) { return (r || document).querySelector(s); };

  var state = {
    spec: F.specFromPreset('cube'),
    t: 0,
    playing: false,
    dir: 1,
    speed: 0.55,
    mode: 'color',
    paintColor: F.PALETTE[0],
    paintSticker: null,
    selectedFace: 0
  };

  /* ---------------------------------------------------------------- toast */
  var toastEl = $('toast'), toastTimer = null;
  function toast(msg) {
    if (!toastEl) return;
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove('show'); }, 1900);
  }

  /* ------------------------------------------------------------- three.js */
  var canvas = $('view');
  var stage = $('stage');
  var hasWebGL = true;
  var renderer, scene, camera, orbit, modelGroup, raycaster, pointerNDC;
  var faceViews = [];
  var modelData = null;
  var framing = { scale: 1, cFlat: [0, 0, 0], cSolid: [0, 0, 0] };

  function initThree() {
    if (!window.THREE) { hasWebGL = false; showFallback(); return; }
    try {
      renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
    } catch (e) { hasWebGL = false; showFallback(); return; }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;

    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(34, 1, 0.1, 100);
    camera.position.set(0, 4.7, 7.1);
    camera.lookAt(0, 0.75, 0);

    scene.add(new THREE.HemisphereLight(0xffffff, 0xdbe3ff, 1.15));
    var key = new THREE.DirectionalLight(0xffffff, 1.5); key.position.set(5, 9, 7); scene.add(key);
    var fill = new THREE.DirectionalLight(0xa5b4fc, 0.7); fill.position.set(-7, 4, -4); scene.add(fill);
    var rim = new THREE.DirectionalLight(0xf9a8d4, 0.5); rim.position.set(0, -6, -7); scene.add(rim);

    orbit = new THREE.Group(); scene.add(orbit);
    var tilt = new THREE.Group(); tilt.rotation.x = -0.12; orbit.add(tilt);
    var pivot = new THREE.Group(); pivot.rotation.x = -Math.PI / 2; tilt.add(pivot);
    modelGroup = new THREE.Group(); pivot.add(modelGroup);
    orbit.userData.tilt = tilt;

    raycaster = new THREE.Raycaster();
    pointerNDC = new THREE.Vector2();
    resize();
  }

  function showFallback() {
    var box = document.createElement('div');
    box.className = 'fallback';
    box.innerHTML = '<p><b>This browser could not start WebGL.</b></p>' +
      '<p>You can still explore every shape, print the nets and share links — try a recent Chrome, Safari, Edge or Firefox with hardware acceleration on.</p>';
    box.style.cssText = 'position:absolute;inset:0;display:grid;place-content:center;gap:6px;padding:24px;text-align:center;background:#fff;color:#475569';
    if (stage) stage.appendChild(box);
  }

  function resize() {
    if (!renderer || !stage) return;
    var w = stage.clientWidth || 640, h = stage.clientHeight || 480;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    render();
  }

  if ('ResizeObserver' in window) new ResizeObserver(resize).observe(stage || document.body);
  window.addEventListener('resize', resize);

  /* ------------------------------------------------------- face meshes */
  var stickerCache = {};

  function stickerTexture(emoji, color) {
    var k = emoji + '|' + color;
    if (stickerCache[k]) return stickerCache[k];
    var c = document.createElement('canvas');
    c.width = c.height = 128;
    var g = c.getContext('2d');
    g.fillStyle = color; g.fillRect(0, 0, 128, 128);
    g.font = '80px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",system-ui,sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(emoji, 64, 70);
    var tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    stickerCache[k] = tex;
    return tex;
  }

  function disposeFaceViews() {
    if (!modelGroup) return;
    faceViews.forEach(function (fv) {
      modelGroup.remove(fv.mesh);
      modelGroup.remove(fv.lines);
      fv.mesh.geometry.dispose();
      fv.mesh.material.dispose();
      fv.lines.geometry.dispose();
      fv.lines.material.dispose();
    });
    faceViews = [];
  }

  function buildFaceViews() {
    modelData = F.build(state.spec);
    if (!modelGroup) {
      /* WebGL unavailable: keep the numbers, chips and share link working */
      updateInfo();
      syncShapeChips();
      updateShare();
      return;
    }
    disposeFaceViews();
    var faces = modelData.faces;

    faces.forEach(function (face) {
      var n = face.poly.length;
      var geom = new THREE.BufferGeometry();
      geom.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
      var uv = new Float32Array(n * 2);
      var minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
      face.poly.forEach(function (p) {
        minX = Math.min(minX, p[0]); maxX = Math.max(maxX, p[0]);
        minY = Math.min(minY, p[1]); maxY = Math.max(maxY, p[1]);
      });
      var dx = (maxX - minX) || 1, dy = (maxY - minY) || 1;
      face.poly.forEach(function (p, i) {
        uv[i * 2] = (p[0] - minX) / dx;
        uv[i * 2 + 1] = (p[1] - minY) / dy;
      });
      geom.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      var idx = [];
      for (var i = 1; i < n - 1; i++) idx.push(0, i, i + 1);
      geom.setIndex(idx);

      var mat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(face.color),
        roughness: 0.5, metalness: 0.04, side: THREE.DoubleSide, flatShading: true
      });
      var mesh = new THREE.Mesh(geom, mat);
      mesh.userData.faceIndex = face.index;

      var lgeom = new THREE.BufferGeometry();
      lgeom.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 6), 3));
      var lmat = new THREE.LineBasicMaterial({ color: 0x1f2b52, transparent: true, opacity: 0.45 });
      var lines = new THREE.LineSegments(lgeom, lmat);
      lines.renderOrder = 2;

      modelGroup.add(mesh);
      modelGroup.add(lines);
      faceViews.push({ face: face, mesh: mesh, lines: lines });
    });

    applyMaterials();
    computeFraming();
    updateGeometry();
    updateInfo();
    syncShapeChips();
    updateShare();
  }

  function computeFraming() {
    var flat = F.pose(modelData, 0), solid = F.pose(modelData, 1);
    function box(posed) {
      var mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
      posed.forEach(function (f) {
        f.points.forEach(function (p) {
          for (var i = 0; i < 3; i++) { mn[i] = Math.min(mn[i], p[i]); mx[i] = Math.max(mx[i], p[i]); }
        });
      });
      return { mn: mn, mx: mx, c: [(mn[0] + mx[0]) / 2, (mn[1] + mx[1]) / 2, (mn[2] + mx[2]) / 2] };
    }
    var bf = box(flat), bs = box(solid);
    var dims = [0, 1, 2].map(function (i) {
      return Math.max(bf.mx[i] - bf.mn[i], bs.mx[i] - bs.mn[i]);
    });
    var maxDim = Math.max(dims[0], dims[1], dims[2], 1e-3);
    framing.scale = 3.4 / maxDim;
    framing.cFlat = bf.c;
    framing.cSolid = bs.c;
  }

  function updateGeometry() {
    if (!modelData) return;
    if (!modelGroup) { var row0 = $('foldAngle'); if (row0 && modelData) { var mx = 0; modelData.faces.forEach(function (f) { if (f.chain.length) mx = Math.max(mx, Math.abs(f.chain[f.chain.length - 1].ang)); }); row0.textContent = (mx * state.t * 180 / Math.PI).toFixed(0) + '\u00B0'; } return; }
    var posed = F.pose(modelData, state.t);
    posed.forEach(function (fp, i) {
      var fv = faceViews[i];
      if (!fv) return;
      var n = fp.points.length;
      var pos = fv.mesh.geometry.attributes.position;
      for (var j = 0; j < n; j++) {
        pos.setXYZ(j, fp.points[j][0], fp.points[j][1], fp.points[j][2]);
      }
      pos.needsUpdate = true;
      fv.mesh.geometry.computeVertexNormals();
      fv.mesh.geometry.computeBoundingSphere();

      var lpos = fv.lines.geometry.attributes.position;
      for (var k = 0; k < n; k++) {
        var a = fp.points[k], b = fp.points[(k + 1) % n];
        lpos.setXYZ(k * 2, a[0], a[1], a[2]);
        lpos.setXYZ(k * 2 + 1, b[0], b[1], b[2]);
      }
      lpos.needsUpdate = true;
      fv.lines.geometry.computeBoundingSphere();
    });
    /* keep the model nicely framed: blend the flat centre and the solid centre */
    var t = state.t, s = framing.scale;
    var c = [0, 1, 2].map(function (i) { return framing.cFlat[i] + (framing.cSolid[i] - framing.cFlat[i]) * t; });
    modelGroup.scale.setScalar(s);
    modelGroup.position.set(-c[0] * s, -c[1] * s, -c[2] * s);
    render();
  }

  function applyMaterials() {
    faceViews.forEach(function (fv) {
      var m = fv.mesh.material, face = fv.face;
      if (state.mode === 'xray') {
        m.color = new THREE.Color(face.color);
        m.transparent = true; m.opacity = 0.34; m.depthWrite = false;
        m.map = null; m.needsUpdate = true;
        fv.lines.material.opacity = 0.85;
      } else if (state.mode === 'solid') {
        m.color = new THREE.Color(0x7c8cf8);
        m.transparent = false; m.opacity = 1; m.depthWrite = true;
        m.map = null; m.needsUpdate = true;
        fv.lines.material.opacity = 0.5;
      } else {
        m.color = new THREE.Color(face.color);
        m.transparent = false; m.opacity = 1; m.depthWrite = true;
        var st = state.spec.stickers[face.index];
        if (st) { m.map = stickerTexture(st, face.color); m.color = new THREE.Color(0xffffff); }
        else m.map = null;
        m.needsUpdate = true;
        fv.lines.material.opacity = 0.4;
      }
    });
    render();
  }

  /* --------------------------------------------------------------- render */
  var needsRender = true;
  function render() {
    if (!renderer || !scene || !camera) return;
    renderer.render(scene, camera);
    needsRender = false;
  }

  var lastTs = 0;
  function loop(ts) {
    var dt = lastTs ? Math.min((ts - lastTs) / 1000, 0.05) : 0;
    lastTs = ts;
    if (state.playing) {
      state.t += state.dir * dt * state.speed;
      if (state.autoDemo && state.t >= 1) {
        state.t = 1; state.autoDemo = false; stopPlay();
      } else if (state.t >= 1) { state.t = 1; state.dir = -1; }
      if (state.t <= 0) { state.t = 0; state.dir = 1; }
      setFold(state.t, true);
    }
    requestAnimationFrame(loop);
  }

  /* ------------------------------------------------------------- fold UI */
  var cord = $('cord'), knot = $('cordKnot'), fill = $('cordFill'), readout = $('foldPct');

  function setFold(t, fromLoop) {
    t = Math.max(0, Math.min(1, t));
    state.t = t;
    if (readout) readout.textContent = Math.round(t * 100);
    if (cord) {
      cord.setAttribute('aria-valuenow', Math.round(t * 100));
      var horizontal = cord.clientWidth > cord.clientHeight;
      if (knot) knot.style[horizontal ? 'left' : 'top'] = (t * 100) + '%';
      if (knot) knot.style[horizontal ? 'top' : 'left'] = '50%';
      if (fill) {
        if (horizontal) { fill.style.width = (t * 100) + '%'; fill.style.height = '4px'; }
        else { fill.style.height = (t * 100) + '%'; fill.style.width = '4px'; }
      }
    }
    var row = $('foldAngle');
    if (row && modelData) {
      var maxAng = 0;
      modelData.faces.forEach(function (f) {
        if (f.chain.length) maxAng = Math.max(maxAng, Math.abs(f.chain[f.chain.length - 1].ang));
      });
      row.textContent = (maxAng * t * 180 / Math.PI).toFixed(0) + '\u00B0';
    }
    updateGeometry();
  }

  function bindCord() {
    if (!cord) return;
    var dragging = false;
    function posToT(ev) {
      var r = cord.getBoundingClientRect();
      var horizontal = r.width > r.height;
      var v = horizontal ? (ev.clientX - r.left) / r.width : (ev.clientY - r.top) / r.height;
      return Math.max(0, Math.min(1, v));
    }
    cord.addEventListener('pointerdown', function (ev) {
      dragging = true;
      cord.setPointerCapture(ev.pointerId);
      stopPlay();
      setFold(posToT(ev));
      ev.preventDefault();
    });
    cord.addEventListener('pointermove', function (ev) {
      if (!dragging) return;
      setFold(posToT(ev));
      ev.preventDefault();
    });
    cord.addEventListener('pointerup', function (ev) {
      dragging = false;
      try { cord.releasePointerCapture(ev.pointerId); } catch (e) { }
    });
    cord.addEventListener('pointercancel', function () { dragging = false; });
    cord.addEventListener('keydown', function (ev) {
      var step = ev.shiftKey ? 0.1 : 0.04;
      if (ev.key === 'ArrowRight' || ev.key === 'ArrowUp') { stopPlay(); setFold(state.t + step); ev.preventDefault(); }
      else if (ev.key === 'ArrowLeft' || ev.key === 'ArrowDown') { stopPlay(); setFold(state.t - step); ev.preventDefault(); }
      else if (ev.key === 'Home') { stopPlay(); setFold(0); ev.preventDefault(); }
      else if (ev.key === 'End') { stopPlay(); setFold(1); ev.preventDefault(); }
    });
  }

  /* ----------------------------------------------------------- 3D orbit */
  function bindOrbit() {
    if (!canvas || !orbit) return;
    var dragging = false, moved = 0, last = { x: 0, y: 0 };
    canvas.addEventListener('pointerdown', function (ev) {
      dragging = true; moved = 0;
      last.x = ev.clientX; last.y = ev.clientY;
      canvas.setPointerCapture(ev.pointerId);
    });
    canvas.addEventListener('pointermove', function (ev) {
      if (!dragging) return;
      var dx = ev.clientX - last.x, dy = ev.clientY - last.y;
      last.x = ev.clientX; last.y = ev.clientY;
      moved += Math.abs(dx) + Math.abs(dy);
      orbit.rotation.y += dx * 0.008;
      var tilt = orbit.userData.tilt;
      tilt.rotation.x = Math.max(-1.15, Math.min(0.35, tilt.rotation.x - dy * 0.006));
      render();
    });
    canvas.addEventListener('pointerup', function (ev) {
      dragging = false;
      try { canvas.releasePointerCapture(ev.pointerId); } catch (e) { }
      if (moved < 8 && hasWebGL) pickFace(ev);
    });
    canvas.addEventListener('wheel', function (ev) {
      /* ctrl/⌘ + wheel (trackpad pinch) zooms; a plain wheel keeps scrolling the page */
      if (!(ev.ctrlKey || ev.metaKey)) return;
      var z = camera.position.z + ev.deltaY * 0.02;
      camera.position.z = Math.max(4.4, Math.min(11, z));
      camera.position.y = Math.max(2.4, Math.min(8, camera.position.z * 0.66));
      camera.lookAt(0, 0.75, 0);
      render();
      ev.preventDefault();
    }, { passive: false });
  }

  function pickFace(ev) {
    if (!raycaster) return;
    var r = canvas.getBoundingClientRect();
    pointerNDC.x = ((ev.clientX - r.left) / r.width) * 2 - 1;
    pointerNDC.y = -((ev.clientY - r.top) / r.height) * 2 + 1;
    raycaster.setFromCamera(pointerNDC, camera);
    var meshes = faceViews.map(function (fv) { return fv.mesh; });
    var hits = raycaster.intersectObjects(meshes, false);
    if (!hits.length) return;
    var idx = hits[0].object.userData.faceIndex;
    paintFace(idx);
  }

  function paintFace(idx) {
    state.selectedFace = idx;
    if (!state.spec.colors[idx]) return;
    if (state.paintSticker !== null) {
      if (state.paintSticker === '') delete state.spec.stickers[idx];
      else state.spec.stickers[idx] = state.paintSticker;
    } else {
      state.spec.colors[idx] = state.paintColor;
    }
    var fv = faceViews[idx];
    if (fv) fv.face.color = state.spec.colors[idx];
    applyMaterials();
    updateShare();
    updateStudioSummary();
    toast('Painted face ' + (idx + 1));
  }

  /* ------------------------------------------------------------- info card */
  function fmt(v, d) {
    if (!isFinite(v)) return '—';
    var s = v.toFixed(d == null ? 2 : d);
    return s.replace(/\.0+$/, '').replace(/(\.\d*?)0+$/, '$1');
  }

  function updateInfo() {
    if (!modelData) return;
    var m = F.measure(state.spec);
    var set = function (id, val) { var el = $(id); if (el) el.textContent = val; };
    set('iName', state.spec.name);
    set('iFaces', m.faces);
    set('iEdges', m.edges);
    set('iVertices', m.vertices);
    set('iEuler', m.vertices + ' − ' + m.edges + ' + ' + m.faces + ' = ' + m.euler);
    set('iArea', fmt(m.area, 2));
    set('iAreaStat', fmt(m.area, 1));
    set('iVolume', fmt(m.volume, 2));
    set('iPerim', fmt(getBasePerimeter(), 2));
    var units = 'u';
    set('iAreaUnit', 'square ' + units);
    set('iVolUnit', 'cubic ' + units);
    var b = $('iBadge');
    if (b) b.textContent = state.spec.kind === 'prism' ? 'Prism' : (state.spec.kind === 'pyramid' ? 'Pyramid' : 'Octahedron');
  }

  function getBasePerimeter() {
    var s = state.spec;
    if (s.kind === 'octa') return 12 * s.radius * Math.SQRT2;
    return 2 * s.n * s.radius * Math.sin(Math.PI / s.n);
  }

  /* --------------------------------------------------------------- chips */
  function buildChips() {
    var host = $('shapeChips');
    if (!host) return;
    host.innerHTML = '';
    F.PRESETS.forEach(function (p) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip';
      b.setAttribute('aria-pressed', 'false');
      b.dataset.id = p.id;
      b.innerHTML = '<span class="e">' + p.emoji + '</span>' + p.name;
      b.addEventListener('click', function () {
        state.spec = F.specFromPreset(p.id);
        state.t = 0;
        stopPlay();
        buildFaceViews();
        setFold(0, true);
        updateStudioSummary();
      });
      host.appendChild(b);
    });
  }

  function syncShapeChips() {
    var host = $('shapeChips');
    if (!host) return;
    Array.prototype.forEach.call(host.children, function (b) {
      b.setAttribute('aria-pressed', String(b.dataset.id === state.spec.id));
    });
    var spine = $('specName');
    if (spine) spine.textContent = state.spec.name;
  }

  /* -------------------------------------------------------------- studio */
  var studio = { kind: 'prism' };

  function bindStudio() {
    var sides = $('stSides'), height = $('stHeight'), radius = $('stRadius');
    if (!sides) return;
    var out = function (el, v) { var o = el.parentNode.querySelector('output'); if (o) o.textContent = v; };

    function syncStudioLabels() {
      out(sides, sides.value);
      out(height, height.value);
      out(radius, radius.value);
    }
    [sides, height, radius].forEach(function (el) {
      el.addEventListener('input', function () { syncStudioLabels(); updateStudioSummary(); });
    });
    syncStudioLabels();

    var kindBtns = document.querySelectorAll('[data-kind]');
    Array.prototype.forEach.call(kindBtns, function (b) {
      b.addEventListener('click', function () {
        studio.kind = b.dataset.kind;
        Array.prototype.forEach.call(kindBtns, function (x) { x.setAttribute('aria-pressed', String(x === b)); });
        updateStudioSummary();
      });
    });

    var paletteHost = $('palette');
    if (paletteHost) {
      F.PALETTE.forEach(function (c, i) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'swatch';
        b.style.background = c;
        b.setAttribute('aria-label', 'Colour ' + (i + 1));
        b.setAttribute('aria-pressed', i === 0 ? 'true' : 'false');
        b.addEventListener('click', function () {
          state.paintColor = c;
          state.paintSticker = null;
          Array.prototype.forEach.call(paletteHost.children, function (x) { x.setAttribute('aria-pressed', String(x === b)); });
          var eh = $('stickers');
          if (eh) Array.prototype.forEach.call(eh.children, function (x) { x.setAttribute('aria-pressed', 'false'); });
          toast('Tap any face to paint it');
        });
        paletteHost.appendChild(b);
      });
    }

    var stickersHost = $('stickers');
    if (stickersHost) {
      ['⭐', '🌈', '🦄', '🚀', '🍩', '🐱', '🌸', '⚽', '🧸', ''].forEach(function (e) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'emoji-btn';
        b.textContent = e || '⌀';
        b.setAttribute('aria-label', e ? 'Sticker ' + e : 'Clear sticker');
        b.setAttribute('aria-pressed', 'false');
        b.addEventListener('click', function () {
          state.paintSticker = e;
          Array.prototype.forEach.call(stickersHost.children, function (x) { x.setAttribute('aria-pressed', String(x === b)); });
          toast(e ? 'Tap a face to add ' + e : 'Tap a face to clear it');
        });
        stickersHost.appendChild(b);
      });
    }

    var form = $('studioForm');
    if (form) {
      form.addEventListener('submit', function (ev) {
        ev.preventDefault();
        applyStudio(true);
      });
    }
    var rnd = $('randomize');
    if (rnd) {
      rnd.addEventListener('click', function () {
        sides.value = 3 + Math.floor(Math.random() * 10);
        radius.value = (0.7 + Math.random() * 1.6).toFixed(2);
        height.value = (0.6 + Math.random() * 2.6).toFixed(2);
        studio.kind = Math.random() < 0.5 ? 'prism' : 'pyramid';
        Array.prototype.forEach.call(kindBtns, function (x) { x.setAttribute('aria-pressed', String(x.dataset.kind === studio.kind)); });
        syncStudioLabels();
        applyStudio(true);
      });
    }
    updateStudioSummary();
  }

  function studioSpec() {
    var sides = $('stSides'), height = $('stHeight'), radius = $('stRadius');
    var n = sides ? parseInt(sides.value, 10) : 6;
    var h = height ? parseFloat(height.value) : 1.5;
    var r = radius ? parseFloat(radius.value) : 1.2;
    var spec = F.normalize({ kind: studio.kind, n: n, radius: r, height: h, id: 'custom' });
    return spec;
  }

  function applyStudio(scroll) {
    var spec = studioSpec();
    state.spec = spec;
    state.t = 0;
    stopPlay();
    buildFaceViews();
    setFold(0, true);
    updateStudioSummary();
    if (scroll) {
      var lab = $('lab');
      if (lab && lab.scrollIntoView) lab.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  function updateStudioSummary() {
    var host = $('studioSummary');
    if (!host) return;
    var spec = studioSpec();
    var c = F.counts(spec);
    host.innerHTML =
      '<div class="name">' + spec.name + '</div>' +
      '<div class="stat-grid">' +
      '<div class="stat"><b>' + c.F + '</b><span>Faces</span></div>' +
      '<div class="stat"><b>' + c.E + '</b><span>Edges</span></div>' +
      '<div class="stat"><b>' + c.V + '</b><span>Vertices</span></div>' +
      '<div class="stat"><b>' + (c.V - c.E + c.F) + '</b><span>V−E+F</span></div>' +
      '</div>' +
      '<p class="hint">' + (spec.kind === 'prism'
        ? 'A prism folds straight up: every side wall turns 90°.'
        : 'A pyramid leans in: the taller it is, the less each face turns past vertical.') + '</p>' +
      '<button type="button" class="btn btn-primary btn-sm" id="studioBuild">Build this solid →</button>';
    var go = $('studioBuild');
    if (go) go.addEventListener('click', function () { applyStudio(true); });
  }

  /* --------------------------------------------------------------- share */
  function updateShare() {
    var input = $('shareUrl');
    var base = location.protocol === 'file:' ? 'https://3d.wishwifi.com/' : location.origin + location.pathname;
    var url = F.shareUrl(state.spec, base);
    if (input) input.value = url;
    try { history.replaceState(null, '', '?s=' + F.encode(state.spec)); } catch (e) { }
    var x = $('xShare'), wa = $('waShare'), pl = $('printLink');
    var text = 'I made a ' + state.spec.name + ' that folds up from a flat net — pull the string!';
    if (x) x.href = 'https://twitter.com/intent/tweet?text=' + encodeURIComponent(text) + '&url=' + encodeURIComponent(url);
    if (wa) wa.href = 'https://wa.me/?text=' + encodeURIComponent(text + ' ' + url);
    if (pl) pl.href = 'print.html?s=' + F.encode(state.spec);
    var pl2 = $('printLink2');
    if (pl2) pl2.href = 'print.html?s=' + F.encode(state.spec);
    var native = $('nativeShare');
    if (native) native.style.display = (navigator.share ? '' : 'none');
  }

  function bindShare() {
    var copy = $('copyBtn');
    if (copy) copy.addEventListener('click', function () {
      var input = $('shareUrl');
      var val = input ? input.value : location.href;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(val).then(function () { toast('Link copied — send it to a friend'); },
          function () { fallbackCopy(val); });
      } else fallbackCopy(val);
    });
    var native = $('nativeShare');
    if (native) native.addEventListener('click', function () {
      if (!navigator.share) return;
      navigator.share({ title: 'Fold3D — ' + state.spec.name, text: 'Pull the string and watch the net fold into a solid.', url: location.href })
        .catch(function () { });
    });
    var png = $('pngBtn');
    if (png) png.addEventListener('click', savePNG);
    /* KakaoTalk has no public share URL without an app key: use the phone's own
       share sheet (it lists KakaoTalk) and fall back to copying the link. */
    var kk = $('kkShare');
    if (kk) kk.addEventListener('click', function () {
      var url = $('shareUrl') ? $('shareUrl').value : location.href;
      if (navigator.share) {
        navigator.share({ title: 'Fold3D — ' + state.spec.name, text: 'Pull the string and watch the net fold into a solid.', url: url })
          .catch(function () { });
      } else if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(url).then(function () { toast('Link copied — paste it into KakaoTalk'); });
      } else {
        fallbackCopy(url);
        toast('Link copied — paste it into KakaoTalk');
      }
    });
  }

  function fallbackCopy(val) {
    var input = $('shareUrl');
    if (input) { input.select(); input.setSelectionRange(0, 99999); }
    try { document.execCommand('copy'); toast('Link copied'); }
    catch (e) { toast('Copy this link from the box above'); }
  }

  function savePNG() {
    if (!renderer) { toast('Snapshot needs WebGL'); return; }
    render();
    var src = renderer.domElement;
    var out = document.createElement('canvas');
    out.width = src.width; out.height = src.height;
    var g = out.getContext('2d');
    var grad = g.createLinearGradient(0, 0, out.width, out.height);
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(0.55, '#f0efff');
    grad.addColorStop(1, '#e6f6ff');
    g.fillStyle = grad;
    g.fillRect(0, 0, out.width, out.height);
    g.drawImage(src, 0, 0);
    g.fillStyle = 'rgba(15,23,42,.72)';
    g.font = '600 ' + Math.round(out.width * 0.022) + 'px system-ui, sans-serif';
    g.fillText('Fold3D · ' + state.spec.name + ' · 3d.wishwifi.com', out.width * 0.035, out.height * 0.955);
    var a = document.createElement('a');
    a.download = 'fold3d-' + state.spec.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') + '.png';
    a.href = out.toDataURL('image/png');
    a.click();
    toast('Saved a snapshot of your solid');
  }

  /* ------------------------------------------------------------- play etc */
  function stopPlay() {
    state.playing = false;
    var btn = $('playBtn');
    if (btn) btn.innerHTML = '<span aria-hidden="true">▶</span> Play';
    if (btn) btn.setAttribute('aria-pressed', 'false');
  }

  function bindPlay() {
    var btn = $('playBtn');
    if (btn) btn.addEventListener('click', function () {
      state.playing = !state.playing;
      btn.innerHTML = state.playing ? '<span aria-hidden="true">❚❚</span> Pause' : '<span aria-hidden="true">▶</span> Play';
      btn.setAttribute('aria-pressed', String(state.playing));
      if (state.playing && state.t >= 1) state.dir = -1;
      if (state.playing && state.t <= 0) state.dir = 1;
    });
    var reset = $('resetBtn');
    if (reset) reset.addEventListener('click', function () { stopPlay(); setFold(0); });
    var flatten = $('flatBtn');
    if (flatten) flatten.addEventListener('click', function () { stopPlay(); setFold(0); });
    var close = $('closeBtn');
    if (close) close.addEventListener('click', function () { stopPlay(); setFold(1); });
    var speed = $('speed');
    if (speed) speed.addEventListener('input', function () { state.speed = parseFloat(speed.value); });

    var tabs = document.querySelectorAll('[data-mode]');
    Array.prototype.forEach.call(tabs, function (b) {
      b.addEventListener('click', function () {
        state.mode = b.dataset.mode;
        Array.prototype.forEach.call(tabs, function (x) { x.setAttribute('aria-pressed', String(x === b)); });
        applyMaterials();
      });
    });
    var resetView = $('resetView');
    if (resetView) resetView.addEventListener('click', function () {
      if (!orbit) return;
      orbit.rotation.y = 0;
      orbit.userData.tilt.rotation.x = -0.12;
      camera.position.set(0, 4.7, 7.1);
      camera.lookAt(0, 0.75, 0);
      render();
    });
    var snap = $('snapBtn');
    if (snap) snap.addEventListener('click', savePNG);
  }

  /* ----------------------------------------------------------------- boot */
  function boot() {
    initThree();
    bindCord();
    bindOrbit();
    bindPlay();
    bindShare();
    bindStudio();
    buildChips();

    var fromUrl = F.parseQuery(location.search);
    if (fromUrl) state.spec = fromUrl;
    buildFaceViews();
    setFold(0, true);
    updateStudioSummary();
    requestAnimationFrame(loop);

    /* entrance demo: fold the cube up once so the idea is obvious, then rest closed */
    setTimeout(function () {
      if (state.t === 0 && !state.playing) {
        state.playing = true;
        state.autoDemo = true;
        state.dir = 1;
        var btn = $('playBtn');
        if (btn) { btn.innerHTML = '<span aria-hidden="true">❚❚</span> Pause'; btn.setAttribute('aria-pressed', 'true'); }
      }
    }, 650);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
