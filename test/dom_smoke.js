/* Boot the real app (assets/app.js + assets/core.js) against a minimal DOM and a stub
   THREE, so a runtime error in boot(), the chips, the pull slider, the photo pipeline,
   the studio or sharing shows up without a browser. Run with: python test/run_smoke.py */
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
  var docHandlers = {};
  var photoPixels = null;

  /* a 64x64 picture: light background, a centred warm square (the "object") */
  function photoFor(w, h) {
    if (photoPixels && photoPixels.w === w && photoPixels.h === h) return photoPixels;
    var d = new Array(w * h * 4);
    for (var y = 0; y < h; y++) {
      for (var x = 0; x < w; x++) {
        var i = (y * w + x) * 4;
        var inside = x > w * 0.15 && x < w * 0.85 && y > h * 0.15 && y < h * 0.85;
        d[i] = inside ? 200 : 246;
        d[i + 1] = inside ? 60 : 246;
        d[i + 2] = inside ? 40 : 246;
        d[i + 3] = 255;
      }
    }
    photoPixels = { w: w, h: h, data: d };
    return photoPixels;
  }

  function ctx2d(el) {
    return {
      fillRect: function () { }, fillText: function () { }, drawImage: function () { },
      clearRect: function () { }, beginPath: function () { }, closePath: function () { },
      createLinearGradient: function () { return { addColorStop: function () { } }; },
      getImageData: function (x, y, w, h) {
        var p = photoFor(w, h);
        return { data: p.data, width: p.w, height: p.h };
      },
      putImageData: function () { },
      set fillStyle(v) { }, get fillStyle() { return '#fff'; },
      set font(v) { }, set textAlign(v) { }, set textBaseline(v) { },
      set globalAlpha(v) { }, set lineWidth(v) { }, set strokeStyle(v) { }
    };
  }

  function makeEl(tag, id) {
    var el = {
      tagName: (tag || 'div').toUpperCase(), id: id || '', children: [], _h: {},
      style: {}, dataset: {}, innerHTML: '', textContent: '', value: '', files: null, hidden: false,
      clientWidth: 800, clientHeight: 600, width: 1200, height: 960,
      classList: {
        _c: {},
        add: function (c) { this._c[c] = 1; },
        remove: function (c) { delete this._c[c]; },
        contains: function (c) { return !!this._c[c]; },
        toggle: function (c) { this._c[c] = !this._c[c]; }
      },
      addEventListener: function (t, f) { (el._h[t] = el._h[t] || []).push(f); },
      removeEventListener: function () { },
      fire: function (t, ev) { (el._h[t] || []).forEach(function (f) { f(ev || {}); }); },
      setAttribute: function (k, v) { el['attr_' + k] = v; },
      getAttribute: function (k) { return el['attr_' + k]; },
      appendChild: function (c) { el.children.push(c); return c; },
      removeChild: function () { },
      querySelector: function () { return makeEl('output'); },
      querySelectorAll: function () { return []; },
      closest: function () { return null; },
      parentNode: { querySelector: function () { return makeEl('output'); }, querySelectorAll: function () { return []; } },
      getBoundingClientRect: function () { return { left: 0, top: 0, width: 100, height: 400, right: 100, bottom: 400 }; },
      setPointerCapture: function () { }, releasePointerCapture: function () { },
      scrollIntoView: function () { }, focus: function () { },
      click: function () { el.fire('click', {}); },
      select: function () { }, setSelectionRange: function () { },
      getContext: function () { return ctx2d(el); },
      toDataURL: function () { return 'data:image/png;base64,AAA'; }
    };
    if ((tag || '').toLowerCase() === 'img') {
      el.naturalWidth = 64; el.naturalHeight = 64; el.width = 64; el.height = 64;
      Object.defineProperty(el, 'src', {
        set: function (v) { el._src = v; var f = el.onload; if (f) f(); },
        get: function () { return el._src; }
      });
    }
    return el;
  }
  function getEl(id) {
    if (!elements[id]) elements[id] = makeEl('div', id);
    return elements[id];
  }
  var modeBtn = makeEl('button', 'modeBtn');
  var kindBtns = ['prism', 'pyramid'].map(function (k) { var b = makeEl('button'); b.dataset.kind = k; return b; });

  var documentStub = {
    readyState: 'complete',
    getElementById: getEl,
    createElement: function (tag) { return makeEl(tag); },
    querySelector: function () { return makeEl('div'); },
    querySelectorAll: function (sel) {
      if (sel === '[data-kind]') return kindBtns;
      return [];
    },
    addEventListener: function (t, f) { (docHandlers[t] = docHandlers[t] || []).push(f); },
    fire: function (t, ev) { (docHandlers[t] || []).forEach(function (f) { f(ev || {}); }); },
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
    CanvasTexture: function (c) {
      this.image = c; this.colorSpace = ''; this.anisotropy = 1;
      this.dispose = function () { THREE.__disposed = (THREE.__disposed || 0) + 1; };
      THREE.__textures = (THREE.__textures || 0) + 1;
    },
    Raycaster: function () { this.setFromCamera = function () { }; this.intersectObjects = function () { return []; }; }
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
    location: { origin: 'https://3d.wishwifi.com', pathname: '/', href: 'https://3d.wishwifi.com/', search: '', protocol: 'https:' },
    history: { replaceState: function (a, b, url) { win.__lastUrl = url; } },
    devicePixelRatio: 2,
    addEventListener: function () { },
    setTimeout: function (fn) { if (typeof fn === 'function') { try { fn(); } catch (e) { fails.push('timeout: ' + e.message); } } return 1; },
    clearTimeout: function () { },
    requestAnimationFrame: function (fn) {
      if (rafCount++ > 4) return 0;
      try { fn(1000 + rafCount * 16); } catch (e) { fails.push('raf: ' + e.message); log.push('FAIL  animation frame threw: ' + e.message); }
      return rafCount;
    },
    ResizeObserver: function (cb) { this.observe = function () { }; },
    URL: { createObjectURL: function () { return 'blob:harness'; }, revokeObjectURL: function () { } },
    Blob: function () { },
    __lastUrl: null
  };
  win.window = win;
  win.globalThis = win;
  win.self = win;

  /* ------------------------------------------------------------------- boot */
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
  var core = win.Fold3D;
  ok('core exposed on window', !!core);
  ok('the entropy demo started without errors', fails.length === 0, fails.join(' | '));

  /* ------------------------------------------------------------- first screen */
  var chips = getEl('shapeChips').children;
  ok('eight shape chips sit on the canvas', chips.length === 8, 'n=' + chips.length);
  ok('the first screen shows name / faces / edges / vertices', String(getEl('iName').textContent) === 'Cube' &&
    String(getEl('iFaces').textContent) === '6' && String(getEl('iEdges').textContent) === '12' &&
    String(getEl('iVertices').textContent) === '8',
    getEl('iName').textContent + ' ' + getEl('iFaces').textContent + '/' + getEl('iEdges').textContent + '/' + getEl('iVertices').textContent);
  ok('Euler line shown', String(getEl('iEuler').textContent) === '8 \u2212 12 + 6 = 2', String(getEl('iEuler').textContent));
  ok('help sheet holds surface area and volume', parseFloat(getEl('iArea').textContent) > 0 && parseFloat(getEl('iVolume').textContent) > 0,
    getEl('iArea').textContent + ' / ' + getEl('iVolume').textContent);
  ok('three rendered at least one frame', (THREE.__renders || 0) > 0, 'renders=' + (THREE.__renders || 0));

  /* --------------------------------------------------------------- pull slider */
  var cord = getEl('cord');
  cord.fire('pointerdown', { pointerId: 1, clientX: 50, clientY: 200, preventDefault: function () { } });
  ok('dragging half way folds it to 50%', String(getEl('foldPct').textContent) === '50', String(getEl('foldPct').textContent));
  ok('hinge readout moves', parseFloat(getEl('foldAngle').textContent) > 0, getEl('foldAngle').textContent);
  cord.fire('keydown', { key: 'End', preventDefault: function () { } });
  ok('End closes the solid (100%)', String(getEl('foldPct').textContent) === '100', String(getEl('foldPct').textContent));
  cord.fire('keydown', { key: 'Home', preventDefault: function () { } });
  ok('Home flattens it again (0%)', String(getEl('foldPct').textContent) === '0', String(getEl('foldPct').textContent));

  /* -------------------------------------------------------------- shape chips */
  var octaChip = null;
  chips.forEach(function (c) { if (c.dataset.id === 'octahedron') octaChip = c; });
  ok('octahedron chip exists', !!octaChip);
  if (octaChip) {
    octaChip.fire('click', {});
    ok('picking the octahedron updates the stat line', getEl('iName').textContent === 'Octahedron', getEl('iName').textContent);
    var decoded = core.parseQuery(win.__lastUrl);
    ok('URL state follows the chosen shape', !!decoded && decoded.kind === 'octa', win.__lastUrl);
  }
  chips.forEach(function (c) { if (c.dataset.id === 'cube') c.fire('click', {}); });

  /* ------------------------------------------------------------------- sheets */
  getEl('shapeBtn').fire('click', {});
  ok('Make Shape opens its sheet', getEl('shapeSheet').hidden === false);
  getEl('helpBtn').fire('click', {});
  ok('Help opens and the shape sheet closes', getEl('helpSheet').hidden === false && getEl('shapeSheet').hidden === true);
  var backdrop = makeEl('div');
  backdrop.classList.add('modal-backdrop');
  documentStub.fire('click', { target: backdrop });
  ok('tapping the backdrop closes every sheet', getEl('helpSheet').hidden === true);
  documentStub.fire('keydown', { key: 'Escape' });
  ok('Escape closes sheets without errors', getEl('helpSheet').hidden === true);

  /* ------------------------------------------------------------------- studio */
  getEl('stSides').value = '9';
  getEl('stHeight').value = '2.2';
  getEl('stRadius').value = '1.4';
  getEl('studioForm').fire('submit', { preventDefault: function () { } });
  ok('Make Shape builds a 9-sided solid', /Nonagonal/.test(String(getEl('iName').textContent)), String(getEl('iName').textContent));
  var built = core.parseQuery(win.__lastUrl);
  ok('the custom shape lands in the URL', !!built && built.n === 9, win.__lastUrl);
  ok('the studio summary counts faces', /faces/.test(String(getEl('studioSummary').innerHTML)), getEl('studioSummary').innerHTML.slice(0, 60));
  var palette = getEl('palette').children;
  ok('palette rendered 8 swatches', palette.length === 8, 'n=' + palette.length);
  if (palette.length) palette[4].fire('click', {});
  var stickers = getEl('stickers').children;
  ok('sticker row rendered', stickers.length >= 8, 'n=' + stickers.length);

  /* -------------------------------------------------------------------- photo */
  var texturesBefore = THREE.__textures || 0;
  var input = getEl('photoInput');
  input.files = [{ type: 'image/png', name: 'object.png', size: 1234 }];
  input.fire('change', { target: input });
  ok('a photo is analysed and applied', String(getEl('iName').textContent).length > 0, String(getEl('iName').textContent));
  ok('the photo is read as a cube (square object)', String(getEl('iName').textContent) === 'Cube', String(getEl('iName').textContent));
  ok('the photo badge appears', getEl('photoBadge').hidden === false);
  ok('the badge names the guess', /cube/i.test(String(getEl('photoName').textContent)), String(getEl('photoName').textContent));
  ok('faces get photo textures', (THREE.__textures || 0) > texturesBefore, texturesBefore + ' -> ' + (THREE.__textures || 0));
  var photoUrl = win.__lastUrl;
  var photoSpec = core.parseQuery(photoUrl);
  ok('a photo shape is written into the share link', !!photoSpec && photoSpec.photo === true, photoUrl);
  ok('the share link carries colours but no image bytes', !!photoSpec && photoSpec.colors.length > 0 && photoUrl.length < 400, photoUrl && photoUrl.length + ' chars');

  /* switching shape keeps the photo */
  chips.forEach(function (c) { if (c.dataset.id === 'hexprism') c.fire('click', {}); });
  ok('a new shape keeps the photo texture', getEl('photoBadge').hidden === false && /Hexagonal/.test(String(getEl('iName').textContent)),
    getEl('iName').textContent + ' badge=' + getEl('photoBadge').hidden);
  var afterChip = core.parseQuery(win.__lastUrl);
  ok('the kept photo stays flagged in the URL', !!afterChip && afterChip.photo === true && afterChip.n === 6, win.__lastUrl);

  /* removing the photo returns to plain colours */
  getEl('photoClear').fire('click', {});
  ok('removing the photo hides the badge', getEl('photoBadge').hidden === true);
  var plainSpec = core.parseQuery(win.__lastUrl);
  ok('removing the photo clears the link flag', !!plainSpec && plainSpec.photo === false, win.__lastUrl);

  /* an unreadable file must not throw */
  var threw2 = null;
  try {
    input.files = [];
    input.fire('change', { target: { files: [] } });
  } catch (e) { threw2 = e; }
  ok('an empty file choice is ignored quietly', !threw2, threw2 && threw2.message);

  /* ------------------------------------------------------------- display modes */
  getEl('modeBtn').fire('click', {});
  ok('display button cycles to solid', getEl('modeBtn').dataset.mode === 'solid', getEl('modeBtn').dataset.mode);
  getEl('modeBtn').fire('click', {});
  ok('display button cycles to x-ray', getEl('modeBtn').dataset.mode === 'xray', getEl('modeBtn').dataset.mode);
  getEl('modeBtn').fire('click', {});
  ok('display button cycles back to colour', getEl('modeBtn').dataset.mode === 'color', getEl('modeBtn').dataset.mode);

  /* ---------------------------------------------------------------- play/share */
  getEl('playBtn').fire('click', {});
  ok('play toggles the button state', getEl('playBtn').getAttribute('aria-pressed') === 'true', getEl('playBtn').getAttribute('aria-pressed'));
  getEl('playBtn').fire('click', {});
  ok('pause toggles it back', getEl('playBtn').getAttribute('aria-pressed') === 'false');

  ok('share box holds a ?s= link', String(getEl('shareUrl').value).indexOf('?s=') > 0, String(getEl('shareUrl').value).slice(0, 60));
  ok('print link carries the shape', String(getEl('printLink').href || getEl('printLink').getAttribute('href') || '').indexOf('print.html?s=') === 0,
    String(getEl('printLink').href || getEl('printLink').getAttribute('href')));
  var xhref = String(getEl('xShare').href || '');
  ok('X share href is an intent link', xhref.indexOf('twitter.com/intent/tweet') > -1 && xhref.indexOf('&url=') > -1, xhref.slice(0, 70));

  ok('no animation frame errors', fails.filter(function (f) { return f.indexOf('raf') === 0; }).length === 0, fails.join(' | '));

  var passed = log.filter(function (l) { return l.indexOf('PASS') === 0; }).length;
  g.__SMOKE__ = log.join('\n') + '\n\n' + passed + '/' + log.length + ' smoke checks passed';
})(typeof globalThis !== 'undefined' ? globalThis : this);
