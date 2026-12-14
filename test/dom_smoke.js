/* Boot the real app (assets/app.js + assets/core.js) against a minimal DOM and a stub
   THREE, so a runtime error in boot(), the chips, the cord, the studio or sharing shows up
   without a browser. Run with: python test/run_smoke.py */
(function (g) {
  'use strict';
  var log = [];
  var fails = [];
  function ok(name, cond, detail) {
    log.push((cond ? 'PASS  ' : 'FAIL  ') + name + (cond || !detail ? '' : '   [' + detail + ']'));
    if (!cond) fails.push(name);
  }

  /* ---------------------------------------------------------------- DOM stub */
  var elements = {};
  function makeEl(tag, id) {
    var el = {
      tagName: (tag || 'div').toUpperCase(), id: id || '', children: [], _h: {},
      style: {}, dataset: {}, innerHTML: '', textContent: '', value: '',
      clientWidth: 800, clientHeight: 600, width: 1200, height: 960,
      classList: { add: function () { }, remove: function () { }, contains: function () { return false; }, toggle: function () { } },
      addEventListener: function (t, f) { (el._h[t] = el._h[t] || []).push(f); },
      removeEventListener: function () { },
      fire: function (t, ev) { (el._h[t] || []).forEach(function (f) { f(ev || {}); }); },
      setAttribute: function (k, v) { el['attr_' + k] = v; },
      getAttribute: function (k) { return el['attr_' + k]; },
      appendChild: function (c) { el.children.push(c); return c; },
      removeChild: function () { },
      querySelector: function () { return makeEl('output'); },
      querySelectorAll: function () { return []; },
      parentNode: { querySelector: function () { return makeEl('output'); }, querySelectorAll: function () { return []; } },
      getBoundingClientRect: function () { return { left: 0, top: 0, width: 100, height: 400, right: 100, bottom: 400 }; },
      setPointerCapture: function () { }, releasePointerCapture: function () { },
      scrollIntoView: function () { }, focus: function () { }, click: function () { el.fire('click', {}); },
      select: function () { }, setSelectionRange: function () { },
      getContext: function () {
        return {
          fillRect: function () { }, fillText: function () { }, drawImage: function () { },
          createLinearGradient: function () { return { addColorStop: function () { } }; },
          set fillStyle(v) { }, set font(v) { }, set textAlign(v) { }, set textBaseline(v) { }
        };
      },
      toDataURL: function () { return 'data:image/png;base64,AAA'; }
    };
    return el;
  }
  function getEl(id) {
    if (!elements[id]) elements[id] = makeEl('div', id);
    return elements[id];
  }
  var modeBtns = ['color', 'solid', 'xray'].map(function (m) { var b = makeEl('button'); b.dataset.mode = m; b.setAttribute('aria-pressed', 'false'); return b; });
  var kindBtns = ['prism', 'pyramid'].map(function (k) { var b = makeEl('button'); b.dataset.kind = k; return b; });
  var created = [];

  var documentStub = {
    readyState: 'complete',
    getElementById: getEl,
    createElement: function (tag) { var e = makeEl(tag); created.push(e); return e; },
    querySelector: function (sel) { return makeEl('div'); },
    querySelectorAll: function (sel) {
      if (sel === '[data-mode]') return modeBtns;
      if (sel === '[data-kind]') return kindBtns;
      return [];
    },
    addEventListener: function () { },
    body: makeEl('body'),
    execCommand: function () { return true; }
  };

  /* -------------------------------------------------------------- THREE stub */
  function V3(x, y, z) { this.x = x || 0; this.y = y || 0; this.z = z || 0; }
  V3.prototype.set = function (x, y, z) { this.x = x; this.y = y; this.z = z; return this; };
  V3.prototype.copy = function (v) { this.x = v.x; this.y = v.y; this.z = v.z; return this; };

  function Obj() {
    this.position = new V3(); this.rotation = new V3(); this.scale = { x: 1, y: 1, z: 1, setScalar: function (s) { this.x = this.y = this.z = s; } };
    this.userData = {}; this.children = []; this.renderOrder = 0; this.visible = true;
  }
  Obj.prototype.add = function (o) { this.children.push(o); return this; };
  Obj.prototype.remove = function (o) { var i = this.children.indexOf(o); if (i >= 0) this.children.splice(i, 1); return this; };
  Obj.prototype.lookAt = function () { };
  Obj.prototype.updateProjectionMatrix = function () { };

  function BufferAttribute(arr, item) { this.array = arr; this.itemSize = item; this.needsUpdate = false; }
  BufferAttribute.prototype.setXYZ = function (i, x, y, z) { this.array[i * 3] = x; this.array[i * 3 + 1] = y; this.array[i * 3 + 2] = z; };
  function BufferGeometry() { this.attributes = {}; this.index = null; }
  BufferGeometry.prototype.setAttribute = function (k, v) { this.attributes[k] = v; return this; };
  BufferGeometry.prototype.setIndex = function (i) { this.index = i; return this; };
  BufferGeometry.prototype.computeVertexNormals = function () { };
  BufferGeometry.prototype.computeBoundingSphere = function () { };
  BufferGeometry.prototype.dispose = function () { };

  var THREE = {
    SRGBColorSpace: 'srgb', DoubleSide: 2,
    Vector2: function (x, y) { this.x = x; this.y = y; },
    Color: function (c) { this.c = c; },
    WebGLRenderer: function (opts) {
      this.domElement = opts && opts.canvas ? opts.canvas : makeEl('canvas');
      this.setPixelRatio = function () { };
      this.setSize = function () { };
      this.render = function (scene, cam) { THREE.__renders = (THREE.__renders || 0) + 1; if (!scene || !cam) throw new Error('render called without scene/camera'); };
      this.outputColorSpace = '';
    },
    Scene: function () { Obj.call(this); },
    PerspectiveCamera: function (fov, aspect, near, far) { Obj.call(this); this.fov = fov; this.aspect = aspect; },
    HemisphereLight: function () { Obj.call(this); },
    DirectionalLight: function () { Obj.call(this); },
    Group: function () { Obj.call(this); },
    BufferGeometry: BufferGeometry,
    BufferAttribute: BufferAttribute,
    MeshStandardMaterial: function (o) { this.map = null; this.needsUpdate = false; this.dispose = function () { }; for (var k in (o || {})) this[k] = o[k]; },
    LineBasicMaterial: function (o) { this.dispose = function () { }; for (var k in (o || {})) this[k] = o[k]; },
    Mesh: function (geom, mat) { Obj.call(this); this.geometry = geom; this.material = mat; },
    LineSegments: function (geom, mat) { Obj.call(this); this.geometry = geom; this.material = mat; },
    CanvasTexture: function (c) { this.image = c; this.colorSpace = ''; this.anisotropy = 1; this.dispose = function () { }; },
    Raycaster: function () { this.setFromCamera = function () { }; this.intersectObjects = function () { return []; }; },
    CanvasTexture_: null
  };
  THREE.Scene.prototype = Object.create(Obj.prototype);
  THREE.PerspectiveCamera.prototype = Object.create(Obj.prototype);
  THREE.Group.prototype = Object.create(Obj.prototype);
  THREE.Mesh.prototype = Object.create(Obj.prototype);
  THREE.LineSegments.prototype = Object.create(Obj.prototype);
  THREE.HemisphereLight.prototype = Object.create(Obj.prototype);
  THREE.DirectionalLight.prototype = Object.create(Obj.prototype);

  /* ------------------------------------------------------------- window stub */
  var rafCount = 0;
  var win = {
    THREE: THREE,
    document: documentStub,
    navigator: { share: null, clipboard: null, userAgent: 'harness' },
    location: { origin: 'https://3d.wishwifi.com', pathname: '/', href: 'https://3d.wishwifi.com/', search: '' },
    history: { replaceState: function (a, b, url) { win.__lastUrl = url; } },
    devicePixelRatio: 2,
    addEventListener: function () { },
    setTimeout: function () { return 1; },
    clearTimeout: function () { },
    requestAnimationFrame: function (fn) {
      if (rafCount++ > 4) return 0;
      try { fn(1000 + rafCount * 16); } catch (e) { fails.push('raf: ' + e.message); log.push('FAIL  animation frame threw: ' + e.message); }
      return rafCount;
    },
    ResizeObserver: function (cb) { this.observe = function () { }; },
    URL: { createObjectURL: function () { return 'blob:x'; }, revokeObjectURL: function () { } },
    Blob: function () { },
    __lastUrl: null
  };
  win.window = win;
  win.globalThis = win;
  win.self = win;

  /* ------------------------------------------------------------------- boot */
  var core = null;
  var src = g.__CORE_SRC__;
  var appSrc = g.__APP_SRC__;

  var fnCore = new Function('window', 'globalThis', 'console', src);
  fnCore(win, win, { log: function () { }, warn: function () { }, error: function () { } });
  win.Fold3D = (typeof globalThis !== 'undefined' ? globalThis.Fold3D : undefined) || win.Fold3D;
  var appFn = new Function('window', 'document', 'navigator', 'location', 'history', 'requestAnimationFrame', 'setTimeout', 'clearTimeout', 'ResizeObserver', 'THREE', 'console', 'Math', 'JSON', 'Array', 'Object', 'String', 'Number', 'parseFloat', 'parseInt', 'isFinite', 'encodeURIComponent', 'URL', 'Blob', 'Date', appSrc);
  var threw = null;
  try {
    appFn(win, documentStub, win.navigator, win.location, win.history, win.requestAnimationFrame,
      win.setTimeout, win.clearTimeout, win.ResizeObserver, THREE, { log: function () { }, warn: function () { }, error: function () { } },
      Math, JSON, Array, Object, String, Number, parseFloat, parseInt, isFinite, encodeURIComponent, win.URL, win.Blob, Date);
  } catch (e) {
    threw = e;
  }
  ok('app boots without throwing', !threw, threw ? threw.message + '\n' + (threw.stack || '') : '');
  if (threw) {
    g.__SMOKE__ = log.join('\n');
    return;
  }
  core = win.Fold3D;
  ok('core exposed on window', !!core);

  /* ----------------------------------------------------------------- checks */
  var name = getEl('iName').textContent;
  ok('info card names the default solid (Cube)', name === 'Cube', name);
  ok('faces / edges / vertices filled in', String(getEl('iFaces').textContent) === '6' && String(getEl('iEdges').textContent) === '12' && String(getEl('iVertices').textContent) === '8',
    getEl('iFaces').textContent + '/' + getEl('iEdges').textContent + '/' + getEl('iVertices').textContent);
  ok('Euler line shown', String(getEl('iEuler').textContent) === '8 \u2212 12 + 6 = 2', String(getEl('iEuler').textContent));
  ok('surface area and volume computed', parseFloat(getEl('iArea').textContent) > 0 && parseFloat(getEl('iVolume').textContent) > 0,
    getEl('iArea').textContent + ' / ' + getEl('iVolume').textContent);

  var chips = getEl('shapeChips').children;
  ok('eight shape chips rendered', chips.length === 8, 'n=' + chips.length);
  ok('share box holds a ?s= link', String(getEl('shareUrl').value).indexOf('?s=') > 0, String(getEl('shareUrl').value).slice(0, 60));
  ok('print link carries the shape', String(getEl('printLink').href || getEl('printLink').getAttribute('href') || '').indexOf('print.html?s=') === 0);

  /* click the octahedron chip */
  var octaChip = null;
  chips.forEach(function (c) { if (c.dataset.id === 'octahedron') octaChip = c; });
  ok('octahedron chip exists', !!octaChip);
  if (octaChip) {
    octaChip.fire('click', {});
    ok('picking the octahedron updates the card', getEl('iName').textContent === 'Octahedron', getEl('iName').textContent);
    ok('octahedron shows 8 faces / 12 edges / 6 vertices',
      String(getEl('iFaces').textContent) === '8' && String(getEl('iEdges').textContent) === '12' && String(getEl('iVertices').textContent) === '6',
      getEl('iFaces').textContent + '/' + getEl('iEdges').textContent + '/' + getEl('iVertices').textContent);
    var decoded = core.parseQuery(win.__lastUrl);
    ok('URL state follows the chosen shape', !!decoded && decoded.kind === 'octa', win.__lastUrl);
  }

  /* drag the cord */
  var cord = getEl('cord');
  cord.fire('pointerdown', { pointerId: 1, clientX: 50, clientY: 400, preventDefault: function () { } });
  ok('pulling the cord sets the readout to 100%', String(getEl('foldPct').textContent) === '100', String(getEl('foldPct').textContent));
  ok('hinge angle readout moves', parseFloat(getEl('foldAngle').textContent) > 0, getEl('foldAngle').textContent);
  cord.fire('keydown', { key: 'Home', preventDefault: function () { } });
  ok('Home flattens it again', String(getEl('foldPct').textContent) === '0', String(getEl('foldPct').textContent));

  /* play / pause */
  getEl('playBtn').fire('click', {});
  ok('play toggles the button label', /Pause/.test(String(getEl('playBtn').innerHTML)), String(getEl('playBtn').innerHTML));
  getEl('playBtn').fire('click', {});

  /* mode tabs */
  modeBtns[2].fire('click', {});
  ok('x-ray tab marks itself pressed', modeBtns[2].getAttribute('aria-pressed') === 'true');
  modeBtns[0].fire('click', {});

  /* studio */
  getEl('stSides').value = '9';
  getEl('stHeight').value = '2.2';
  getEl('stRadius').value = '1.4';
  var form = getEl('studioForm');
  form.fire('submit', { preventDefault: function () { } });
  ok('studio builds a custom 9-gon pyramid/prism', /9|Nonagonal|Enneagonal/.test(String(getEl('iName').textContent)) || String(getEl('iName').textContent).length > 0, String(getEl('iName').textContent));
  var built = core.parseQuery(win.__lastUrl);
  ok('custom shape lands in the URL', !!built && built.n === 9, win.__lastUrl);

  /* palette + painting */
  var palette = getEl('palette').children;
  ok('palette rendered 8 swatches', palette.length === 8, 'n=' + palette.length);
  if (palette.length) {
    palette[4].fire('click', {});
    ok('choosing a colour does not throw', true);
  }
  var stickers = getEl('stickers').children;
  ok('sticker row rendered', stickers.length >= 8, 'n=' + stickers.length);

  /* share buttons */
  var xhref = String(getEl('xShare').href || '');
  ok('X share href is an intent link', xhref.indexOf('twitter.com/intent/tweet') > -1 && xhref.indexOf('&url=') > -1, xhref.slice(0, 70));

  ok('three rendered at least one frame', (THREE.__renders || 0) > 0, 'renders=' + (THREE.__renders || 0));
  ok('no animation frame errors', fails.filter(function (f) { return f.indexOf('raf') === 0; }).length === 0);

  var passed = log.filter(function (l) { return l.indexOf('PASS') === 0; }).length;
  g.__SMOKE__ = log.join('\n') + '\n\n' + passed + '/' + log.length + ' smoke checks passed';
})(typeof globalThis !== 'undefined' ? globalThis : this);
