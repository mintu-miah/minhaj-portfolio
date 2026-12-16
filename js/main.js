/* ==========================================================
   Minhaj Morshed Chowdhury — Portfolio
   A drivable circuit-board world + an accessible classic view.

   Content lives in index.html (<section id="..."> inside #classic).
   The 3D panels render from those same sections.
   ========================================================== */
(function () {
  'use strict';

  var doc = document.documentElement;
  var $ = function (id) { return document.getElementById(id); };
  var TAU = Math.PI * 2;
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function wrapAngle(a) { while (a > Math.PI) a -= TAU; while (a < -Math.PI) a += TAU; return a; }
  function hex(c) { return '#' + c.toString(16).padStart(6, '0'); }

  /* ---------- world layout ---------- */
  var NODE_DEFS = [
    { id: 'about',      name: 'HOME', label: 'About', ref: 'U1',       color: 0x4fe3ff, height: 2.6, top: 0.15, pos: [0, 0],     icon: 'fa-microchip' },
    { id: 'research',   name: 'RESEARCH', label: 'Research', ref: 'U2',   color: 0xffb454, height: 3.4, top: 0.15, pos: [-26, -20], icon: 'fa-flask' },
    { id: 'projects',   name: 'PROJECTS', label: 'Projects', ref: 'U3',   color: 0x4fe3ff, height: 3.0, top: 0.15, pos: [26, -20],  icon: 'fa-code' },
    { id: 'experience', name: 'EXPERIENCE', label: 'Experience', ref: 'U4', color: 0xff5468, height: 3.2, top: 0.15, pos: [30, 16],   icon: 'fa-briefcase' },
    { id: 'skills',     name: 'SKILLS', label: 'Skills', ref: 'U5',     color: 0xffb454, height: 2.8, top: 0.15, pos: [-30, 16],  icon: 'fa-toolbox' },
    { id: 'contact',    name: 'CONTACT', label: 'Contact', ref: 'U6',    color: 0x4fe3ff, height: 2.4, top: 0.15, pos: [0, 38],    icon: 'fa-tower-broadcast' }
  ];
  /* Copper traces connecting the chips: flat roads the autopilot follows. */
  var TRACES = [
    ['about', 'research'], ['about', 'projects'], ['about', 'experience'], ['about', 'skills'], ['about', 'contact'],
    ['research', 'projects'], ['projects', 'experience'], ['research', 'skills']
  ];
  var PAD_R = 6.0;              // node platform radius
  var RING_R = 4.4;             // autopilot path radius around a chip
  var ARRIVE_D = 8.3;           // parking distance from a node centre
  var BOARD = { hx: 70, hz: 74, cz: -12 };
  var BOUNCE = { x: -10, z: 32, r: 2.6 };
  /* stunt kickers on open ground: run-up from (x0,z0), lip at (x1,z1) */
  var JUMPS = [
    { x0: 4, z0: -30, x1: 4, z1: -36, h: 3.2, w: 5 },
    { x0: -50, z0: -26, x1: -45.5, z1: -30.5, h: 2.6, w: 5 }
  ];
  var SPINNER = { x: 15, z: -1 };
  var SPAWN = { x: 5, z: 8.66, heading: Math.PI / 6 };
  var NAME_DECAL = { x: 10, z: 17.3 };
  var PILE = { x: 14, z: 24.2 };
  var INTERACT_RANGE = 9.5;

  var defById = {};
  NODE_DEFS.forEach(function (d, i) { d.index = i; defById[d.id] = d; });

  var isCoarse = window.matchMedia && matchMedia('(pointer: coarse)').matches;
  var reduceMotion = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ============================================================
     VIEW MODES: intro | 3d | classic
     ============================================================ */
  var mode = doc.classList.contains('mode-classic') ? 'classic' : 'intro';
  var engine = null;
  var engineFailed = false;
  var FAIL_MSG = 'The 3D board could not start here (it needs WebGL and its libraries from the network), so you are seeing the classic view.';

  function setMode(next) {
    doc.classList.remove('mode-intro', 'mode-3d', 'mode-classic');
    doc.classList.add('mode-' + next);
    mode = next;
    if (engine) { if (next === 'classic') engine.stop(); else engine.start(); }
  }
  function showNotice(text) { $('classic-notice-text').textContent = text; $('classic-notice').hidden = false; }

  function goClassic(sectionId) {
    if (engine) engine.closePanel(true);
    setMode('classic');
    setQuery('classic');
    var target = sectionId && document.getElementById(sectionId);
    window.scrollTo(0, target ? target.getBoundingClientRect().top + window.pageYOffset - 64 : 0);
    var h = target ? target.querySelector('h2') : $('hero-name');
    if (h) { h.setAttribute('tabindex', '-1'); h.focus({ preventScroll: true }); }
  }

  function go3D() {
    if (!engine && !engineFailed) buildEngine();
    if (!engine) { setMode('classic'); showNotice(FAIL_MSG); return; }
    setQuery(null);
    engine.unlockAudio();
    if (mode === 'intro') {
      var intro = $('intro');
      intro.classList.add('leaving');
      setTimeout(function () { intro.classList.remove('leaving'); setMode('3d'); engine.enterDrive(); }, reduceMotion ? 0 : 420);
    } else { setMode('3d'); engine.enterDrive(); }
  }

  function setQuery(view) {
    if (!window.history || !history.replaceState) return;
    var keep = /[?&]debug\b/.test(location.search) ? 'debug' : '';
    var q = [view ? 'view=' + view : '', keep].filter(Boolean).join('&');
    try { history.replaceState(null, '', location.pathname + (q ? '?' + q : '') + location.hash); } catch (e) { /* file:// */ }
  }

  document.addEventListener('click', function (e) {
    var el = e.target.closest('[data-action]');
    if (!el) return;
    var a = el.getAttribute('data-action');
    if (a === 'drive') go3D();
    else if (a === 'classic') goClassic(engine && engine.currentPanel());
    else if (a === 'dismiss-notice') $('classic-notice').hidden = true;
    else if (engine) engine.action(a, el);
  });

  $('year').textContent = new Date().getFullYear();

  /* classic view: highlight the section in view */
  (function () {
    if (!('IntersectionObserver' in window)) return;
    var links = {};
    Array.prototype.forEach.call(document.querySelectorAll('.site-nav a'), function (a) { links[a.getAttribute('href').slice(1)] = a; });
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting && links[en.target.id]) {
          Object.keys(links).forEach(function (k) { links[k].classList.toggle('active', k === en.target.id); });
        }
      });
    }, { rootMargin: '-45% 0px -50% 0px' });
    NODE_DEFS.forEach(function (d) { var s = $(d.id); if (s) io.observe(s); });
  })();

  function webglAvailable() {
    try {
      var c = document.createElement('canvas');
      return !!(window.WebGLRenderingContext && (c.getContext('webgl') || c.getContext('experimental-webgl')));
    } catch (e) { return false; }
  }
  function buildEngine() {
    if (typeof THREE === 'undefined' || typeof CANNON === 'undefined' || !CANNON.RaycastVehicle || !webglAvailable()) { engineFailed = true; return; }
    try { engine = createEngine(); }
    catch (err) { engineFailed = true; engine = null; if (window.console) console.error('[portfolio] 3D init failed:', err); }
  }

  function runBoot() {
    var bar = $('bar'), txt = $('boot-text'), p = 0;
    (function step() {
      p = Math.min(100, p + (reduceMotion ? 100 : 9));
      bar.style.width = p + '%';
      if (p >= 100) { if (txt) txt.textContent = 'Board ready'; return; }
      setTimeout(step, 60);
    })();
  }

  if (mode === 'intro') {
    buildEngine();
    if (!engine) { setMode('classic'); showNotice(FAIL_MSG); }
    else {
      runBoot();
      engine.start();
      setTimeout(function () { $('drive-btn').focus({ preventScroll: true }); }, 50);
    }
  }
  if (engineFailed || typeof THREE === 'undefined' || typeof CANNON === 'undefined' || !webglAvailable()) {
    Array.prototype.forEach.call(document.querySelectorAll('#classic [data-action="drive"]'), function (b) { b.hidden = true; });
  }

  /* ============================================================
     3D ENGINE
     ============================================================ */
  function createEngine() {
    var seed = 20260;
    function rand() { seed |= 0; seed = seed + 0x6D2B79F5 | 0; var t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }

    /* ---------- renderer / scene ---------- */
    var canvas = $('scene');
    var renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isCoarse ? 1.5 : 2));
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    var scene = new THREE.Scene();
    scene.fog = new THREE.Fog(0x060911, 45, 150);
    var camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.1, 600);
    camera.position.set(0, 30, 55);

    scene.add(new THREE.Mesh(new THREE.SphereGeometry(300, 24, 16), new THREE.ShaderMaterial({
      uniforms: { topColor: { value: new THREE.Color(0x070d18) }, bottomColor: { value: new THREE.Color(0x163238) } },
      vertexShader: 'varying vec3 vW; void main(){ vW = (modelMatrix*vec4(position,1.0)).xyz; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader: 'uniform vec3 topColor; uniform vec3 bottomColor; varying vec3 vW; void main(){ float h = normalize(vW+vec3(0.0,30.0,0.0)).y; gl_FragColor = vec4(mix(bottomColor, topColor, pow(max(h,0.0),0.6)),1.0); }',
      side: THREE.BackSide, depthWrite: false
    })));

    scene.add(new THREE.HemisphereLight(0x5f8fa8, 0x0a1f19, 0.55));
    scene.add(new THREE.AmbientLight(0x2a4a42, 0.55));
    var moon = new THREE.DirectionalLight(0xb6d4ff, 0.9);
    moon.castShadow = true;
    var sm = isCoarse ? 1024 : 2048;
    moon.shadow.mapSize.set(sm, sm);
    moon.shadow.camera.left = -40; moon.shadow.camera.right = 40;
    moon.shadow.camera.top = 40; moon.shadow.camera.bottom = -40;
    moon.shadow.camera.near = 1; moon.shadow.camera.far = 140;
    moon.shadow.bias = -0.0015;
    scene.add(moon); scene.add(moon.target);

    /* stars */
    (function () {
      var n = 600, p = new Float32Array(n * 3);
      for (var i = 0; i < n; i++) {
        var r = 200 + rand() * 80, th = rand() * TAU, ph = 0.08 + rand() * 0.45 * Math.PI;
        p[i * 3] = r * Math.cos(th) * Math.cos(ph); p[i * 3 + 1] = r * Math.sin(ph); p[i * 3 + 2] = r * Math.sin(th) * Math.cos(ph);
      }
      var g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3));
      scene.add(new THREE.Points(g, new THREE.PointsMaterial({ color: 0xb8cbc4, size: 1.1, fog: false })));
    })();

    /* ---------- physics world ---------- */
    var world = new CANNON.World();
    world.gravity.set(0, -20, 0);
    world.broadphase = new CANNON.SAPBroadphase(world);
    world.solver.iterations = 10;
    world.allowSleep = true;
    world.defaultContactMaterial.friction = 0.2;

    var M = {
      ground: new CANNON.Material('ground'), chassis: new CANNON.Material('chassis'),
      bot: new CANNON.Material('bot'), block: new CANNON.Material('block')
    };
    world.addContactMaterial(new CANNON.ContactMaterial(M.chassis, M.ground, { friction: 0.02, restitution: 0.1 }));
    world.addContactMaterial(new CANNON.ContactMaterial(M.bot, M.ground, { friction: 0, restitution: 0.2 }));
    world.addContactMaterial(new CANNON.ContactMaterial(M.block, M.ground, { friction: 0.45, restitution: 0.1 }));
    world.addContactMaterial(new CANNON.ContactMaterial(M.chassis, M.block, { friction: 0.1, restitution: 0.3 }));
    world.addContactMaterial(new CANNON.ContactMaterial(M.chassis, M.bot, { friction: 0, restitution: 0.6 }));

    var CYL_Q = new CANNON.Quaternion(); CYL_Q.setFromAxisAngle(new CANNON.Vec3(1, 0, 0), -Math.PI / 2);
    function staticCylinder(r, h, x, y, z, segs) {
      var b = new CANNON.Body({ mass: 0, material: M.ground });
      b.addShape(new CANNON.Cylinder(r, r, h, segs || 16), new CANNON.Vec3(0, 0, 0), CYL_Q);
      b.position.set(x, y, z); world.addBody(b); return b;
    }
    function staticBox(hx, hy, hz, pos, quat) {
      var b = new CANNON.Body({ mass: 0, material: M.ground });
      b.addShape(new CANNON.Box(new CANNON.Vec3(hx, hy, hz)));
      b.position.set(pos.x, pos.y, pos.z);
      if (quat) b.quaternion.set(quat.x, quat.y, quat.z, quat.w);
      world.addBody(b); return b;
    }

    /* ---------- the board (a finite PCB you can drive off) ---------- */
    (function () {
      var c = document.createElement('canvas'); c.width = c.height = 512;
      var g = c.getContext('2d');
      g.fillStyle = '#0b231c'; g.fillRect(0, 0, 512, 512);
      g.strokeStyle = 'rgba(90,190,160,0.15)'; g.lineWidth = 1;
      for (var i = 0; i <= 512; i += 32) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 512); g.stroke(); g.beginPath(); g.moveTo(0, i); g.lineTo(512, i); g.stroke(); }
      g.strokeStyle = 'rgba(255,180,84,0.13)'; g.lineWidth = 3;
      for (var k = 0; k < 14; k++) {          /* faint background traces */
        var x = Math.floor(rand() * 16) * 32, y = Math.floor(rand() * 16) * 32;
        g.beginPath(); g.moveTo(x, y); x += (rand() > 0.5 ? 1 : -1) * 96; g.lineTo(x, y); y += 64; g.lineTo(x + 64, y); g.stroke();
      }
      for (var j = 0; j < 160; j++) {
        g.fillStyle = rand() > 0.5 ? 'rgba(255,180,84,0.35)' : 'rgba(79,227,255,0.25)';
        g.beginPath(); g.arc(rand() * 512, rand() * 512, rand() * 1.6 + 0.6, 0, TAU); g.fill();
      }
      var tex = new THREE.CanvasTexture(c);
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(BOARD.hx / 6.5, BOARD.hz / 6.5);
      tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
      var side = new THREE.MeshStandardMaterial({ color: 0x0a1a16, roughness: 0.8 });
      var top = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85, metalness: 0.1 });
      var board = new THREE.Mesh(new THREE.BoxGeometry(BOARD.hx * 2, 2, BOARD.hz * 2), [side, side, top, side, side, side]);
      board.position.set(0, -1, BOARD.cz); board.receiveShadow = true;
      scene.add(board);
      /* copper edge plating */
      var edgeMat = new THREE.MeshBasicMaterial({ color: 0xffb454 });
      [[0, BOARD.cz - BOARD.hz, BOARD.hx * 2 + 0.4, 0.4], [0, BOARD.cz + BOARD.hz, BOARD.hx * 2 + 0.4, 0.4],
       [-BOARD.hx, BOARD.cz, 0.4, BOARD.hz * 2], [BOARD.hx, BOARD.cz, 0.4, BOARD.hz * 2]].forEach(function (e) {
        var m = new THREE.Mesh(new THREE.BoxGeometry(e[2], 0.08, e[3]), edgeMat);
        m.position.set(e[0], 0.04, e[1]); scene.add(m);
      });
      /* mounting holes in the corners */
      var holeMat = new THREE.MeshBasicMaterial({ color: 0xffb454, side: THREE.DoubleSide });
      [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(function (s) {
        var ring = new THREE.Mesh(new THREE.RingGeometry(1.4, 2.2, 32), holeMat);
        ring.rotation.x = -Math.PI / 2; ring.position.set(s[0] * (BOARD.hx - 5), 0.02, BOARD.cz + s[1] * (BOARD.hz - 5)); scene.add(ring);
      });
      var gb = new CANNON.Body({ mass: 0, material: M.ground });
      gb.addShape(new CANNON.Box(new CANNON.Vec3(BOARD.hx, 1, BOARD.hz)));
      gb.position.set(0, -1, BOARD.cz);
      world.addBody(gb);
    })();

    /* ---------- painted silkscreen decals ---------- */
    function decal(lines, x, z, w, h, heading, color) {
      var c = document.createElement('canvas'); c.width = 1024; c.height = Math.round(1024 * h / w);
      var g = c.getContext('2d');
      var draw = function () {
        g.clearRect(0, 0, c.width, c.height);
        g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = color || 'rgba(238,243,240,0.85)';
        var y = 0, total = lines.reduce(function (s, l) { return s + l.size * 1.25; }, 0);
        y = (c.height - total) / 2;
        lines.forEach(function (l) {
          g.font = l.weight + ' ' + l.size + 'px ' + l.font;
          g.fillStyle = l.color || color || 'rgba(238,243,240,0.85)';
          g.fillText(l.text, c.width / 2, y + l.size * 0.62); y += l.size * 1.25;
        });
      };
      draw();
      var tex = new THREE.CanvasTexture(c); tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
      var m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: tex, transparent: true, roughness: 0.9, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
      m.rotation.x = -Math.PI / 2; m.receiveShadow = true;
      var grp = new THREE.Group(); grp.add(m); grp.position.set(x, 0.02, z); grp.rotation.y = heading - Math.PI;
      scene.add(grp);
      redrawers.push(function () { draw(); tex.needsUpdate = true; });
    }
    var redrawers = [];
    var DISP = '"IBM Plex Sans", sans-serif', MONO = '"IBM Plex Mono", monospace';
    decal([
      { text: 'MINHAJ MORSHED CHOWDHURY', size: 72, weight: 600, font: DISP },
      { text: 'SOFTWARE ENGINEER  ·  AI / ML RESEARCHER', size: 32, weight: 500, font: MONO, color: 'rgba(79,227,255,0.85)' },
      { text: 'U1  ·  REV 2026  ·  DHAKA, BD', size: 26, weight: 500, font: MONO, color: 'rgba(255,180,84,0.7)' }
    ], NAME_DECAL.x, NAME_DECAL.z, 17, 4.4, SPAWN.heading);
    JUMPS.forEach(function (j) {
      var ux = j.x0 - j.x1, uz = j.z0 - j.z1, ul = Math.hypot(ux, uz);
      decal([{ text: '▲ JUMP', size: 150, weight: 600, font: DISP, color: 'rgba(255,84,104,0.75)' }],
        j.x0 + ux / ul * 5, j.z0 + uz / ul * 5, 6, 2.2, Math.atan2(-ux, -uz));
    });
    decal([{ text: 'BOUNCE', size: 150, weight: 600, font: DISP, color: 'rgba(199,146,255,0.75)' }], BOUNCE.x, BOUNCE.z - 5, 6, 2.2, Math.PI);

    /* ---------- label sprites ---------- */
    var labels = [];
    function drawLabel(l) {
      var ctx = l.ctx; ctx.clearRect(0, 0, 512, 128);
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.font = '600 54px "IBM Plex Sans", sans-serif';
      ctx.shadowColor = 'rgba(0,0,0,0.6)'; ctx.shadowBlur = 8; ctx.fillStyle = '#ecebe7'; ctx.fillText(l.text, 256, 56); ctx.shadowBlur = 0;
      ctx.font = '500 24px "IBM Plex Mono", monospace'; ctx.fillStyle = l.color;
      ctx.fillText(l.ref + (isCoarse ? ' · tap to go' : ' · click to go'), 256, 102);
    }
    function makeLabel(text, colorHex, ref) {
      var c = document.createElement('canvas'); c.width = 512; c.height = 128;
      var l = { ctx: c.getContext('2d'), text: text, color: hex(colorHex), ref: ref || '' };
      drawLabel(l);
      l.tex = new THREE.CanvasTexture(c);
      var spr = new THREE.Sprite(new THREE.SpriteMaterial({ map: l.tex, transparent: true, depthWrite: false }));
      spr.scale.set(9, 2.25, 1);
      labels.push(l);
      return spr;
    }
    if (document.fonts && document.fonts.load) {
      Promise.all([document.fonts.load('600 54px "IBM Plex Sans"'), document.fonts.load('500 24px "IBM Plex Mono"')])
        .then(function () { return document.fonts.ready; })
        .then(function () { labels.forEach(function (l) { drawLabel(l); l.tex.needsUpdate = true; }); redrawers.forEach(function (f) { f(); }); })
        .catch(function () {});
    }

    /* ---------- nodes ---------- */
    var nodes = {};
    var plinthMat = new THREE.MeshStandardMaterial({ color: 0x0f2621, roughness: 0.7 });
    var pinMat = new THREE.MeshStandardMaterial({ color: 0xb8c4c0, metalness: 0.8, roughness: 0.3 });
    NODE_DEFS.forEach(function (def) {
      var x = def.pos[0], z = def.pos[1], top = def.top;
      var group = new THREE.Group(); group.position.set(x, 0, z);

      var plinth = new THREE.Mesh(new THREE.CylinderGeometry(PAD_R, PAD_R * 1.03, top, 40), plinthMat);
      plinth.position.y = top / 2; plinth.receiveShadow = true; plinth.castShadow = true;
      group.add(plinth);
      var ring = new THREE.Mesh(new THREE.RingGeometry(PAD_R - 0.55, PAD_R - 0.2, 48), new THREE.MeshBasicMaterial({ color: def.color, transparent: true, opacity: 0.6, side: THREE.DoubleSide }));
      ring.rotation.x = -Math.PI / 2; ring.position.y = top + 0.012;
      group.add(ring);

      var chip = new THREE.Mesh(new THREE.BoxGeometry(2.6, def.height, 2.6), new THREE.MeshStandardMaterial({ color: 0x0c1a17, roughness: 0.4, metalness: 0.4 }));
      chip.position.y = top + def.height / 2; chip.castShadow = true; chip.receiveShadow = true;
      group.add(chip);
      for (var s = 0; s < 4; s++) for (var k = -1; k <= 1; k++) {
        var pin = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.5, 0.18), pinMat), ang = s * Math.PI / 2;
        pin.position.set(Math.sin(ang) * 1.38 + Math.cos(ang) * k * 0.7, top + 0.25, Math.cos(ang) * 1.38 - Math.sin(ang) * k * 0.7);
        pin.rotation.y = ang; group.add(pin);
      }
      var cap = new THREE.Mesh(new THREE.BoxGeometry(2.9, 0.12, 2.9), new THREE.MeshBasicMaterial({ color: def.color }));
      cap.position.y = top + def.height + 0.06; group.add(cap);
      var light = new THREE.PointLight(def.color, 1.4, 18); light.position.y = top + def.height + 1.4; group.add(light);
      var label = makeLabel(def.name, def.color, def.ref);
      label.position.y = top + def.height + 3.3; label.userData.nodeId = def.id; chip.userData.nodeId = def.id;
      group.add(label);
      scene.add(group);

      staticCylinder(PAD_R, top, x, top / 2, z, 28);
      staticBox(1.3, def.height / 2, 1.3, { x: x, y: top + def.height / 2, z: z });
      nodes[def.id] = { def: def, ring: ring, label: label, chip: chip, cap: cap, top: top, light: light, glow: 0 };
    });

    /* ---------- copper traces: flat roads between the chips ---------- */
    var segments = [];   // trace corridors kept free of clutter: [x1,z1,x2,z2,halfWidth]
    var pillars = [];    // circles to avoid: [x,z,r]
    var pulsePaths = [];
    var traceMat = new THREE.MeshStandardMaterial({ color: 0x9a6428, emissive: 0x4a2a08, emissiveIntensity: 0.7, roughness: 0.35, metalness: 0.75 });
    var traceEdgeMat = new THREE.MeshBasicMaterial({ color: 0xffb454, transparent: true, opacity: 0.55 });
    var viaMat = new THREE.MeshBasicMaterial({ color: 0xffd08a, side: THREE.DoubleSide });
    function buildTrace(ax, az, bx, bz, width) {
      var len = Math.hypot(bx - ax, bz - az), yaw = Math.atan2(bx - ax, bz - az);
      var g = new THREE.Group(); g.position.set((ax + bx) / 2, 0, (az + bz) / 2); g.rotation.y = yaw; scene.add(g);
      var base = new THREE.Mesh(new THREE.BoxGeometry(width, 0.04, len), traceMat);
      base.position.y = 0.02; base.receiveShadow = true; g.add(base);
      [-1, 1].forEach(function (sd) {
        var e = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.05, len), traceEdgeMat);
        e.position.set(sd * (width / 2 + 0.12), 0.025, 0); g.add(e);
      });
      for (var d = 4; d < len - 3; d += 7) {
        var via = new THREE.Mesh(new THREE.RingGeometry(0.22, 0.42, 16), viaMat);
        via.rotation.x = -Math.PI / 2; via.position.set(0, 0.045, d - len / 2); g.add(via);
      }
      segments.push([ax, az, bx, bz, width / 2 + 1.5]);
      return { ax: ax, az: az, ay: 0.05, bx: bx, bz: bz, by: 0.05 };
    }
    /* jump kickers: a solid wedge with a stepped physics support under the slab */
    var slabMat = new THREE.MeshStandardMaterial({ color: 0x123028, roughness: 0.75, metalness: 0.1 });
    var wedgeMat = new THREE.MeshStandardMaterial({ color: 0x0d221d, roughness: 0.85 });
    function buildJump(j) {
      var ax = j.x0, az = j.z0, ay = 0.3, bx = j.x1, bz = j.z1, by = j.h, width = j.w, thick = 0.4, color = 0xff5468;
      var a = new THREE.Vector3(ax, ay - thick / 2, az), b = new THREE.Vector3(bx, by - thick / 2, bz);
      var dir = new THREE.Vector3().subVectors(b, a), len = dir.length();
      var mid = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5);
      /* yaw then pitch (no roll), so diagonal kickers stay level side to side */
      var q = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.atan2(by - ay, Math.hypot(bx - ax, bz - az)), Math.atan2(bx - ax, bz - az), 0, 'YXZ'));
      var up = new THREE.Vector3(0, 1, 0).applyQuaternion(q);
      var core = new THREE.Mesh(new THREE.BoxGeometry(width, thick, len), slabMat);
      core.position.copy(mid); core.quaternion.copy(q); core.receiveShadow = true; core.castShadow = true; scene.add(core);
      var stripe = new THREE.Mesh(new THREE.BoxGeometry(width * 0.16, 0.02, len), new THREE.MeshBasicMaterial({ color: color }));
      stripe.position.copy(mid).addScaledVector(up, thick / 2 + 0.011); stripe.quaternion.copy(q); scene.add(stripe);
      staticBox(width / 2, thick / 2, len / 2, mid, q);
      var yaw = Math.atan2(bx - ax, bz - az), hlen = Math.hypot(bx - ax, bz - az);
      var geo = new THREE.BoxGeometry(width * 0.98, 1, hlen), pos = geo.attributes.position;
      for (var i = 0; i < pos.count; i++) {
        var t = pos.getZ(i) / hlen + 0.5, under = (ay - thick) + t * (by - ay);
        pos.setY(i, pos.getY(i) > 0 ? Math.max(0.01, under) : 0);
      }
      geo.computeVertexNormals();
      var wedge = new THREE.Mesh(geo, wedgeMat);
      wedge.position.set((ax + bx) / 2, 0, (az + bz) / 2); wedge.rotation.y = yaw;
      wedge.castShadow = true; wedge.receiveShadow = true; scene.add(wedge);
      var n = Math.max(2, Math.ceil(hlen / 3));
      for (var s2 = 0; s2 < n; s2++) {
        var t0 = s2 / n, t1 = (s2 + 1) / n, uA = ay - thick, uB = by - thick;
        var hgt = Math.min(uA + t0 * (uB - uA), uA + t1 * (uB - uA)) - 0.05;
        if (hgt < 0.15) continue;
        var tm = (t0 + t1) / 2;
        staticBox(width / 2 - 0.05, hgt / 2, hlen / n / 2, { x: ax + (bx - ax) * tm, y: hgt / 2, z: az + (bz - az) * tm },
          new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw));
      }
    }
    JUMPS.forEach(buildJump);

    TRACES.forEach(function (t) {
      var a = nodes[t[0]], b = nodes[t[1]];
      var dx = b.def.pos[0] - a.def.pos[0], dz = b.def.pos[1] - a.def.pos[1], l = Math.hypot(dx, dz);
      dx /= l; dz /= l;
      var inset = PAD_R - 0.2;
      pulsePaths.push(buildTrace(a.def.pos[0] + dx * inset, a.def.pos[1] + dz * inset,
                                 b.def.pos[0] - dx * inset, b.def.pos[1] - dz * inset, 2.4));
    });

    /* ---------- placement helper ---------- */
    function distToSeg(px, pz, s) {
      var dx = s[2] - s[0], dz = s[3] - s[1], l2 = dx * dx + dz * dz;
      var t = clamp(((px - s[0]) * dx + (pz - s[1]) * dz) / l2, 0, 1);
      return Math.hypot(px - (s[0] + t * dx), pz - (s[1] + t * dz));
    }
    function isClear(x, z, margin) {
      if (Math.abs(x) > BOARD.hx - 6 || Math.abs(z - BOARD.cz) > BOARD.hz - 6) return false;
      if (Math.hypot(x, z) < PAD_R + 6) return false;
      for (var i = 0; i < segments.length; i++) if (distToSeg(x, z, segments[i]) < segments[i][4] + margin) return false;
      for (var id in nodes) if (Math.hypot(x - nodes[id].def.pos[0], z - nodes[id].def.pos[1]) < PAD_R + margin) return false;
      for (var p = 0; p < pillars.length; p++) if (Math.hypot(x - pillars[p][0], z - pillars[p][1]) < pillars[p][2] + margin) return false;
      if (Math.hypot(x - BOUNCE.x, z - BOUNCE.z) < BOUNCE.r + margin) return false;
      if (Math.hypot(x - SPINNER.x, z - SPINNER.z) < 4 + margin) return false;
      if (Math.hypot(x - SPAWN.x, z - SPAWN.z) < 4 + margin) return false;
      if (Math.hypot(x - NAME_DECAL.x, z - NAME_DECAL.z) < 8 + margin) return false;
      if (Math.hypot(x - PILE.x, z - PILE.z) < 6 + margin) return false;
      for (var jj = 0; jj < JUMPS.length; jj++) {
        var J = JUMPS[jj], jx = J.x1 - J.x0, jz = J.z1 - J.z0, jl = Math.hypot(jx, jz);
        /* corridor: 12 before the run-up to 40 past the lip */
        if (distToSeg(x, z, [J.x0 - jx / jl * 12, J.z0 - jz / jl * 12, J.x1 + jx / jl * 40, J.z1 + jz / jl * 40]) < J.w / 2 + 3 + margin) return false;
      }
      return true;
    }

    /* ---------- scattered components (some solid) ---------- */
    (function () {
      var compA = new THREE.MeshStandardMaterial({ color: 0x1a3a32, roughness: 0.6 });
      var compB = new THREE.MeshStandardMaterial({ color: 0x24282a, roughness: 0.6 });
      var ledMats = [new THREE.MeshBasicMaterial({ color: 0xffb454 }), new THREE.MeshBasicMaterial({ color: 0x4fe3ff })];
      var placed = 0, tries = 0;
      while (placed < 40 && tries < 600) {
        tries++;
        var x = (rand() - 0.5) * (BOARD.hx * 2 - 12), z = BOARD.cz + (rand() - 0.5) * (BOARD.hz * 2 - 12);
        if (!isClear(x, z, 1.5)) continue;
        placed++;
        var isCap = rand() > 0.5;
        var w = isCap ? 0.7 : 1.3, h = isCap ? 1.0 : 0.45, d = isCap ? 0.7 : 0.6;
        var m = new THREE.Mesh(isCap ? new THREE.CylinderGeometry(0.35, 0.35, h, 16) : new THREE.BoxGeometry(w, h, d), rand() > 0.5 ? compA : compB);
        m.position.set(x, h / 2, z); m.rotation.y = rand() * TAU;
        m.castShadow = true; m.receiveShadow = true; scene.add(m);
        if (rand() > 0.55) { var led = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 8), ledMats[rand() > 0.5 ? 1 : 0]); led.position.set(x, h + 0.1, z); scene.add(led); }
        if (placed <= 14) {
          if (isCap) staticCylinder(0.35, h, x, h / 2, z, 10); else staticBox(w / 2, h / 2, d / 2, m.position, m.quaternion);
          pillars.push([x, z, isCap ? 0.5 : 0.8]);
        }
      }
    })();

    /* ---------- skill blocks you can smash ---------- */
    var blocks = [];
    (function () {
      var skills = ['Python', 'Java', 'C++', 'C', 'JavaScript', 'PHP', 'SQL', 'C#', 'TensorFlow', 'React', 'Next.js',
                    '.NET', 'OpenCV', 'MySQL', 'MongoDB', 'PostgreSQL', 'SQL Server', 'Arduino', 'Raspberry Pi', 'Git', 'Docker', 'Excel'];
      var S = 1.15, rows = [7, 6, 5, 4];
      var yaw = SPAWN.heading;
      var rightX = Math.cos(yaw), rightZ = -Math.sin(yaw);
      var k = 0;
      var shape = new CANNON.Box(new CANNON.Vec3(S / 2, S / 2, S / 2));
      var geo = new THREE.BoxGeometry(S, S, S);
      rows.forEach(function (count, row) {
        for (var i = 0; i < count; i++) {
          var name = skills[k++ % skills.length];
          var c = document.createElement('canvas'); c.width = c.height = 128;
          var g = c.getContext('2d');
          g.fillStyle = '#0d1f1a'; g.fillRect(0, 0, 128, 128);
          g.strokeStyle = row % 2 ? '#4fe3ff' : '#ffb454'; g.lineWidth = 6; g.strokeRect(5, 5, 118, 118);
          g.fillStyle = '#eef3f0'; g.textAlign = 'center'; g.textBaseline = 'middle';
          var fs = name.length > 8 ? 20 : name.length > 5 ? 26 : 34;
          g.font = '600 ' + fs + 'px "IBM Plex Mono", monospace'; g.fillText(name, 64, 66);
          var tex = new THREE.CanvasTexture(c); tex.anisotropy = 4;
          var mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6 }));
          mesh.castShadow = true; mesh.receiveShadow = true; scene.add(mesh);
          var off = (i - (count - 1) / 2) * (S + 0.02);
          var body = new CANNON.Body({ mass: 3, material: M.block });
          body.addShape(shape);
          body.position.set(PILE.x + rightX * off, S / 2 + row * S + 0.001, PILE.z + rightZ * off);
          body.quaternion.setFromAxisAngle(new CANNON.Vec3(0, 1, 0), yaw);
          body.sleepSpeedLimit = 0.3; body.sleepTimeLimit = 0.6;
          world.addBody(body);
          body.sleep();
          blocks.push({ mesh: mesh, body: body, home: body.position.clone(), homeQ: new CANNON.Quaternion().copy(body.quaternion) });
        }
      });
    })();

    /* ---------- easter eggs: bounce pad + spinner ---------- */
    var bounce = (function () {
      var pad = new THREE.Mesh(new THREE.CylinderGeometry(BOUNCE.r, BOUNCE.r, 0.25, 36),
        new THREE.MeshStandardMaterial({ color: 0x2a1a3a, emissive: 0xc792ff, emissiveIntensity: 0.35, roughness: 0.4 }));
      pad.position.set(BOUNCE.x, 0.125, BOUNCE.z); pad.receiveShadow = true; scene.add(pad);
      var ring = new THREE.Mesh(new THREE.RingGeometry(BOUNCE.r + 0.1, BOUNCE.r + 0.45, 48), new THREE.MeshBasicMaterial({ color: 0xc792ff, transparent: true, opacity: 0.7, side: THREE.DoubleSide }));
      ring.rotation.x = -Math.PI / 2; ring.position.set(BOUNCE.x, 0.26, BOUNCE.z); scene.add(ring);
      return { pad: pad, ring: ring, cooldown: 0, flash: 0 };
    })();
    var spinner = (function () {
      var arm = new THREE.Mesh(new THREE.BoxGeometry(7.5, 0.5, 1.1), new THREE.MeshStandardMaterial({ color: 0x123028, emissive: 0xffb454, emissiveIntensity: 0.35 }));
      arm.position.set(SPINNER.x, 0.9, SPINNER.z); arm.castShadow = true; scene.add(arm);
      var post = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.9, 12), new THREE.MeshStandardMaterial({ color: 0x0c1a17 }));
      post.position.set(SPINNER.x, 0.45, SPINNER.z); scene.add(post);
      var b = new CANNON.Body({ mass: 0, type: CANNON.Body.KINEMATIC, material: M.ground });
      b.addShape(new CANNON.Box(new CANNON.Vec3(3.75, 0.25, 0.55)));
      b.position.set(SPINNER.x, 0.9, SPINNER.z); b.angularVelocity.set(0, 1.6, 0);
      world.addBody(b);
      pillars.push([SPINNER.x, SPINNER.z, 4.2]);
      return { mesh: arm, body: b };
    })();

    /* ---------- data pulses running along the traces ---------- */
    var pulses = [];
    (function () {
      var tex = (function () {
        var c = document.createElement('canvas'); c.width = c.height = 64;
        var g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
        gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,0.8)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c);
      })();
      pulsePaths.forEach(function (p, i) {
        for (var k = 0; k < 2; k++) {
          var spr = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: i % 2 ? 0x4fe3ff : 0xffb454, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
          spr.scale.set(1.1, 1.1, 1); scene.add(spr);
          pulses.push({ spr: spr, p: p, t: rand(), speed: 0.08 + rand() * 0.06, dir: k ? -1 : 1 });
        }
      });
      pulses.tex = tex;
    })();

    /* ---------- sparks ---------- */
    var sparks = (function () {
      var N = 260, pos = new Float32Array(N * 3), vel = new Float32Array(N * 3), life = new Float32Array(N), head = 0;
      for (var i = 0; i < N; i++) pos[i * 3 + 1] = -999;
      var geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      var pts = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xffc27a, size: 0.22, map: pulses.tex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
      pts.frustumCulled = false; scene.add(pts);
      return {
        emit: function (x, y, z, n, spread, up) {
          for (var k = 0; k < n; k++) {
            var i = head; head = (head + 1) % N;
            pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z;
            vel[i * 3] = (Math.random() - 0.5) * spread; vel[i * 3 + 1] = Math.random() * up; vel[i * 3 + 2] = (Math.random() - 0.5) * spread;
            life[i] = 0.35 + Math.random() * 0.4;
          }
        },
        update: function (dt) {
          for (var i = 0; i < N; i++) {
            if (life[i] <= 0) continue;
            life[i] -= dt;
            if (life[i] <= 0) { pos[i * 3 + 1] = -999; continue; }
            vel[i * 3 + 1] -= 14 * dt;
            pos[i * 3] += vel[i * 3] * dt; pos[i * 3 + 1] += vel[i * 3 + 1] * dt; pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
            if (pos[i * 3 + 1] < 0.03) { pos[i * 3 + 1] = 0.03; vel[i * 3 + 1] *= -0.3; }
          }
          geo.attributes.position.needsUpdate = true;
        }
      };
    })();

    /* ============================================================
       THE CAR — raycast vehicle with suspension
       ============================================================ */
    var chassis = new CANNON.Body({ mass: 150, material: M.chassis });
    chassis.addShape(new CANNON.Box(new CANNON.Vec3(0.92, 0.28, 1.75)), new CANNON.Vec3(0, 0.2, 0));
    chassis.addShape(new CANNON.Box(new CANNON.Vec3(0.7, 0.25, 0.85)), new CANNON.Vec3(0, 0.7, -0.15));
    chassis.angularDamping = 0.45;
    chassis.linearDamping = 0.05;
    chassis.allowSleep = false;
    chassis.position.set(SPAWN.x, 1.4, SPAWN.z);
    chassis.quaternion.setFromAxisAngle(new CANNON.Vec3(0, 1, 0), SPAWN.heading);

    var vehicle = new CANNON.RaycastVehicle({ chassisBody: chassis, indexRightAxis: 0, indexUpAxis: 1, indexForwardAxis: 2 });
    var WHEEL_R = 0.42;
    var wheelOpts = {
      radius: WHEEL_R, directionLocal: new CANNON.Vec3(0, -1, 0), suspensionStiffness: 42, suspensionRestLength: 0.38,
      frictionSlip: 4.2, dampingRelaxation: 2.6, dampingCompression: 4.6, maxSuspensionForce: 100000, rollInfluence: 0.02,
      axleLocal: new CANNON.Vec3(-1, 0, 0), chassisConnectionPointLocal: new CANNON.Vec3(), maxSuspensionTravel: 0.32,
      customSlidingRotationalSpeed: -30, useCustomSlidingRotationalSpeed: true
    };
    [[0.86, 1.18], [-0.86, 1.18], [0.86, -1.15], [-0.86, -1.15]].forEach(function (p) {
      wheelOpts.chassisConnectionPointLocal = new CANNON.Vec3(p[0], 0, p[1]);
      vehicle.addWheel(wheelOpts);
    });
    vehicle.addToWorld(world);

    /* car visuals */
    var car = new THREE.Group();
    (function () {
      var paint = new THREE.MeshStandardMaterial({ color: 0xe6ebee, roughness: 0.3, metalness: 0.55, emissive: 0x000000 });
      car.userData.paint = paint;
      var dark = new THREE.MeshStandardMaterial({ color: 0x0d1b1f, roughness: 0.5, metalness: 0.3 });
      var glass = new THREE.MeshStandardMaterial({ color: 0x14343a, roughness: 0.1, metalness: 0.6, emissive: 0x06262c, emissiveIntensity: 0.6 });
      var copper = new THREE.MeshBasicMaterial({ color: 0xffb454 });
      function add(geo, mat, x, y, z, rx) { var m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); if (rx) m.rotation.x = rx; m.castShadow = true; car.add(m); return m; }
      add(new THREE.BoxGeometry(1.84, 0.42, 3.5), paint, 0, 0.2, 0);
      add(new THREE.BoxGeometry(1.7, 0.2, 1.0), paint, 0, 0.47, 1.2, -0.12);   // hood
      add(new THREE.BoxGeometry(1.4, 0.48, 1.7), glass, 0, 0.66, -0.15);       // cabin
      add(new THREE.BoxGeometry(1.42, 0.06, 1.5), paint, 0, 0.92, -0.2);       // roof
      add(new THREE.BoxGeometry(1.9, 0.18, 0.3), dark, 0, 0.08, 1.78);          // bumper
      add(new THREE.BoxGeometry(1.9, 0.2, 0.3), dark, 0, 0.1, -1.78);
      add(new THREE.BoxGeometry(1.7, 0.06, 0.4), dark, 0, 0.82, -1.55);         // spoiler
      add(new THREE.BoxGeometry(0.08, 0.3, 0.08), dark, 0.6, 0.6, -1.55); add(new THREE.BoxGeometry(0.08, 0.3, 0.08), dark, -0.6, 0.6, -1.55);
      add(new THREE.BoxGeometry(0.3, 0.012, 3.52), copper, 0, 0.415, 0);
      add(new THREE.BoxGeometry(0.3, 0.012, 1.52), copper, 0, 0.955, -0.2);
      var hlMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
      add(new THREE.BoxGeometry(0.42, 0.1, 0.05), hlMat, 0.62, 0.3, 1.76); add(new THREE.BoxGeometry(0.42, 0.1, 0.05), hlMat, -0.62, 0.3, 1.76);
      car.userData.tailMat = new THREE.MeshBasicMaterial({ color: 0x80202c });
      add(new THREE.BoxGeometry(0.5, 0.1, 0.05), car.userData.tailMat, 0.6, 0.3, -1.76); add(new THREE.BoxGeometry(0.5, 0.1, 0.05), car.userData.tailMat, -0.6, 0.3, -1.76);
      var sensor = add(new THREE.ConeGeometry(0.16, 0.34, 12), new THREE.MeshStandardMaterial({ color: 0xffb454, emissive: 0xffb454, emissiveIntensity: 0.7 }), 0, 1.12, -0.25);
      car.userData.sensor = sensor;
      /* underglow */
      var ug = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 4.4), new THREE.MeshBasicMaterial({ map: pulses.tex, color: 0x4fe3ff, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }));
      ug.rotation.x = -Math.PI / 2; ug.position.y = -0.5; car.add(ug); car.userData.underglow = ug;
      var head = new THREE.SpotLight(0xffffff, 1.2, 30, Math.PI / 6, 0.5, 1.2);
      head.position.set(0, 0.5, 1.8);
      var tgt = new THREE.Object3D(); tgt.position.set(0, -0.5, 9); car.add(tgt); head.target = tgt; car.add(head);
    })();
    scene.add(car);

    var wheelMeshes = [];
    (function () {
      var tire = new THREE.CylinderGeometry(WHEEL_R, WHEEL_R, 0.34, 20); tire.rotateZ(Math.PI / 2);
      var rim = new THREE.CylinderGeometry(WHEEL_R * 0.55, WHEEL_R * 0.55, 0.36, 12); rim.rotateZ(Math.PI / 2);
      var tm = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.85 }), rm = new THREE.MeshStandardMaterial({ color: 0xffb454, metalness: 0.7, roughness: 0.3 });
      for (var i = 0; i < 4; i++) {
        var w = new THREE.Group(); var t = new THREE.Mesh(tire, tm); t.castShadow = true; w.add(t); w.add(new THREE.Mesh(rim, rm));
        scene.add(w); wheelMeshes.push(w);
      }
    })();

    /* ============================================================
       AI ROVER BOTS — wander, avoid obstacles, dodge the player,
       get curious when you stop, panic when hit.
       ============================================================ */
    var bots = [];
    (function () {
      var bodyMat = new THREE.MeshStandardMaterial({ color: 0x1b2a2e, roughness: 0.35, metalness: 0.6 });
      var colors = [0x4fe3ff, 0xffb454, 0xc792ff, 0x7dffb0, 0x4fe3ff];
      for (var i = 0; i < 5; i++) {
        var g = new THREE.Group();
        var shell = new THREE.Mesh(new THREE.SphereGeometry(0.62, 20, 14), bodyMat); shell.castShadow = true; g.add(shell);
        var bandMat = new THREE.MeshBasicMaterial({ color: colors[i] });
        var band = new THREE.Mesh(new THREE.TorusGeometry(0.63, 0.05, 6, 28), bandMat); band.rotation.x = Math.PI / 2; g.add(band);
        var eye = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 10), new THREE.MeshBasicMaterial({ color: colors[i] }));
        eye.position.set(0, 0.18, 0.5); g.add(eye);
        var ant = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.5, 6), bodyMat); ant.position.set(0.25, 0.75, -0.1); g.add(ant);
        var tip = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), bandMat); tip.position.set(0.25, 1.0, -0.1); g.add(tip);
        scene.add(g);
        var body = new CANNON.Body({ mass: 25, material: M.bot, fixedRotation: true, linearDamping: 0.1 });
        body.addShape(new CANNON.Sphere(0.62)); body.allowSleep = false; body.isBot = true;
        var sp = randomClearPoint();
        body.position.set(sp.x, 1, sp.z);
        world.addBody(body);
        var bot = { g: g, body: body, eye: eye, bandMat: bandMat, color: colors[i], yaw: rand() * TAU, wp: randomClearPoint(), panic: 0, flash: 0, stuck: 0, mood: 'wander', speed: 3.5 + rand() * 1.5, phase: rand() * TAU };
        (function (b) {
          body.addEventListener('collide', function (e) {
            if (e.body !== chassis) return;
            var rel = Math.hypot(chassis.velocity.x - b.body.velocity.x, chassis.velocity.z - b.body.velocity.z);
            if (rel > 3) {
              b.panic = 2.2; b.flash = 0.7;
              crashFx.hit(b.body.position.x, b.body.position.y + 0.4, b.body.position.z, rel + 2, 'bot', b.body);
              sfx.chirp();
            }
          });
        })(bot);
        bots.push(bot);
      }
    })();
    function randomClearPoint() {
      for (var i = 0; i < 80; i++) {
        var x = (rand() - 0.5) * (BOARD.hx * 2 - 16), z = BOARD.cz + (rand() - 0.5) * (BOARD.hz * 2 - 16);
        if (isClear(x, z, 2)) return { x: x, z: z };
      }
      return { x: -20, z: -40 };
    }

    function updateBots(dt, carSpeed) {
      var cx = chassis.position.x, cz = chassis.position.z;
      for (var i = 0; i < bots.length; i++) {
        var b = bots[i], p = b.body.position;
        if (p.y < -10) { var sp = randomClearPoint(); p.set(sp.x, 2, sp.z); b.body.velocity.set(0, 0, 0); }
        b.panic = Math.max(0, b.panic - dt); b.flash = Math.max(0, b.flash - dt);

        var toCarX = cx - p.x, toCarZ = cz - p.z, dCar = Math.hypot(toCarX, toCarZ);
        var dvx = 0, dvz = 0, speed = b.speed, lookX = 0, lookZ = 0;

        if (b.panic > 0 || (dCar < 9 && carSpeed > 6)) {           /* flee */
          b.mood = 'flee';
          dvx = -toCarX / (dCar || 1); dvz = -toCarZ / (dCar || 1); speed = 8;
        } else if (dCar < 13 && carSpeed < 1.2 && mode === '3d') {  /* curious: approach and watch */
          b.mood = 'curious';
          var want = dCar - 5.5;
          dvx = toCarX / (dCar || 1) * clamp(want, -1, 1); dvz = toCarZ / (dCar || 1) * clamp(want, -1, 1); speed = 2.5;
          lookX = toCarX; lookZ = toCarZ;
        } else {                                                     /* wander between waypoints */
          b.mood = 'wander';
          var wx = b.wp.x - p.x, wz = b.wp.z - p.z, dw = Math.hypot(wx, wz);
          if (dw < 2 || b.stuck > 2.5) { b.wp = randomClearPoint(); b.stuck = 0; }
          dvx = wx / (dw || 1); dvz = wz / (dw || 1);
        }

        /* obstacle avoidance */
        var ax = 0, az = 0, LOOK = 3;
        var circ = function (ox, oz, r) {
          var qx = p.x - ox, qz = p.z - oz, dd = Math.hypot(qx, qz), d = dd - r - 0.7;
          if (d < LOOK) { var f = (LOOK - d) / LOOK * 2.2; ax += qx / (dd || 1) * f; az += qz / (dd || 1) * f; }
        };
        for (var id in nodes) circ(nodes[id].def.pos[0], nodes[id].def.pos[1], 2.4);
        for (var pi = 0; pi < pillars.length; pi++) circ(pillars[pi][0], pillars[pi][1], pillars[pi][2]);
        circ(BOUNCE.x, BOUNCE.z, BOUNCE.r);
        for (var o = 0; o < bots.length; o++) if (o !== i) circ(bots[o].body.position.x, bots[o].body.position.z, 0.8);
        /* stay on the board */
        if (Math.abs(p.x) > BOARD.hx - 6) ax -= Math.sign(p.x) * 3;
        if (Math.abs(p.z - BOARD.cz) > BOARD.hz - 6) az -= Math.sign(p.z - BOARD.cz) * 3;

        var vx = dvx + ax, vz = dvz + az, vl = Math.hypot(vx, vz);
        if (vl > 1) { vx /= vl; vz /= vl; }
        var tvx = vx * speed, tvz = vz * speed, k = Math.min(1, dt * 4);
        b.body.velocity.x += (tvx - b.body.velocity.x) * k;
        b.body.velocity.z += (tvz - b.body.velocity.z) * k;

        var sp2 = Math.hypot(b.body.velocity.x, b.body.velocity.z);
        b.stuck = (b.mood === 'wander' && sp2 < 0.5) ? b.stuck + dt : 0;

        var faceX = lookX || b.body.velocity.x, faceZ = lookZ || b.body.velocity.z;
        if (Math.hypot(faceX, faceZ) > 0.2) {
          var targetYaw = Math.atan2(faceX, faceZ);
          b.yaw += wrapAngle(targetYaw - b.yaw) * Math.min(1, dt * 6);
        }
        b.phase += dt * (b.mood === 'flee' ? 14 : 4);
        b.g.position.set(p.x, p.y + 0.12 + Math.sin(b.phase) * 0.06, p.z);
        b.g.rotation.y = b.yaw;
        b.g.rotation.z = b.mood === 'flee' ? Math.sin(b.phase) * 0.15 : 0;
        b.eye.material.color.setHex(b.flash > 0 ? 0xff5468 : b.color);
        b.eye.scale.setScalar(b.mood === 'curious' ? 1.35 : 1);
      }
    }

    /* ============================================================
       AUDIO — synthesized engine + small effects (no files)
       ============================================================ */
    var sfx = (function () {
      /* car sound preset: 'combustion' (throaty engine) or 'electric' (EV hum) */
      var ENGINE_SOUND = 'combustion';
      var ctx = null, master, engGain, filter, setEngine;
      var on = true;
      try { on = localStorage.getItem('portfolio-sound') !== 'off'; } catch (e) {}
      function osc(type, freq, dest, vol) {
        var o = ctx.createOscillator(), g = ctx.createGain();
        o.type = type; o.frequency.value = freq; g.gain.value = vol;
        o.connect(g); g.connect(dest); o.start();
        return { o: o, g: g };
      }
      /* electric hum: a triangle motor tone, an octave sine for body, and a thin
         high whine that comes in with throttle; a slow LFO adds a little waver */
      function buildElectric() {
        filter.Q.value = 1.5;
        var m1 = osc('triangle', 90, engGain, 1), m2 = osc('sine', 181, engGain, 0.5), wh = osc('sine', 360, engGain, 0);
        var lfo = osc('sine', 5.5, m1.o.frequency, 2.5); lfo.g.connect(m2.o.frequency);
        return function (t, s, th, active) {
          var f = 90 + s * 22 + th * 25;                 /* ~90 Hz idle, ~700 Hz flat out */
          m1.o.frequency.setTargetAtTime(f, t, 0.1);
          m2.o.frequency.setTargetAtTime(f * 2.01, t, 0.1);
          wh.o.frequency.setTargetAtTime(f * 4, t, 0.1);
          wh.g.gain.setTargetAtTime(0.04 + th * 0.12 + Math.min(0.1, s * 0.004), t, 0.15);
          filter.frequency.setTargetAtTime(700 + s * 90 + th * 600, t, 0.1);
          engGain.gain.setTargetAtTime(active ? 0.02 + Math.min(0.06, s * 0.0025 + th * 0.03) : 0, t, 0.12);
        };
      }
      /* combustion: detuned sawtooths plus a square sub-octave, chopped by a
         tremolo at half the firing rate (the cylinder "chug"), pushed through soft
         distortion for growl and a resonant lowpass for the throaty exhaust tone */
      function buildCombustion() {
        filter.Q.value = 4;
        var shaper = ctx.createWaveShaper(), curve = new Float32Array(1024);
        for (var i = 0; i < curve.length; i++) { var x = i / 512 - 1; curve[i] = Math.tanh(x * 3); }
        shaper.curve = curve; shaper.oversample = '2x'; shaper.connect(engGain);
        var drive = ctx.createGain(); drive.gain.value = 0.8; drive.connect(shaper);
        var chop = ctx.createGain(); chop.gain.value = 0.65; chop.connect(drive);
        var c1 = osc('sawtooth', 34, chop, 0.6), c2 = osc('sawtooth', 34.4, chop, 0.5), sub = osc('square', 17, chop, 0.45);
        var pulse = osc('sine', 17, chop.gain, 0.35);
        return function (t, s, th, active) {
          var f = 34 + s * 3.4 + th * 14;                /* ~34 Hz idle rumble, ~140 Hz flat out */
          c1.o.frequency.setTargetAtTime(f, t, 0.07);
          c2.o.frequency.setTargetAtTime(f * 1.012, t, 0.07);
          sub.o.frequency.setTargetAtTime(f * 0.5, t, 0.07);
          pulse.o.frequency.setTargetAtTime(f * 0.5, t, 0.07);
          drive.gain.setTargetAtTime(0.8 + th * 2.2, t, 0.08);    /* more growl on the gas */
          filter.frequency.setTargetAtTime(220 + s * 28 + th * 650, t, 0.09);
          engGain.gain.setTargetAtTime(active ? 0.03 + Math.min(0.08, s * 0.003 + th * 0.04) : 0, t, 0.12);
        };
      }
      function init() {
        if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
        var AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
        ctx = new AC();
        master = ctx.createGain(); master.gain.value = on ? 0.6 : 0; master.connect(ctx.destination);
        filter = ctx.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = 400; filter.connect(master);
        engGain = ctx.createGain(); engGain.gain.value = 0; engGain.connect(filter);
        setEngine = ENGINE_SOUND === 'electric' ? buildElectric() : buildCombustion();
      }
      function tone(f0, f1, dur, type, vol) {
        if (!ctx || !on) return;
        var o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime;
        o.type = type || 'sine'; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
        g.gain.setValueAtTime(vol || 0.15, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
        o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.02);
      }
      return {
        init: init,
        isOn: function () { return on; },
        toggle: function () {
          on = !on; try { localStorage.setItem('portfolio-sound', on ? 'on' : 'off'); } catch (e) {}
          if (on) init();
          if (master) master.gain.setTargetAtTime(on ? 0.6 : 0, ctx.currentTime, 0.05);
          return on;
        },
        engine: function (speed, throttle, active) {
          if (!ctx) return;
          setEngine(ctx.currentTime, Math.abs(speed), Math.abs(throttle), active);
        },
        bounce: function () { tone(180, 720, 0.35, 'sine', 0.2); },
        chirp: function () { tone(1200, 500, 0.12, 'square', 0.06); setTimeout(function () { tone(900, 1500, 0.1, 'square', 0.05); }, 90); },
        open: function () { tone(520, 880, 0.12, 'triangle', 0.08); },
        warp: function () { tone(200, 1400, 0.3, 'sawtooth', 0.06); },
        thud: function (v) { tone(120, 50, 0.18, 'sine', Math.min(0.25, 0.05 + v * 0.02)); },
        suspend: function () { if (ctx && ctx.state === 'running') ctx.suspend(); },
        resume: function () { if (ctx && ctx.state === 'suspended') ctx.resume(); }
      };
    })();
    /* ---------- crashes: one effect for anything the car hits ---------- */
    var crashFx = (function () {
      var c = document.createElement('canvas'); c.width = c.height = 128;
      var g = c.getContext('2d');
      g.strokeStyle = '#ffffff'; g.lineWidth = 10; g.beginPath(); g.arc(64, 64, 52, 0, TAU); g.stroke();
      var tex = new THREE.CanvasTexture(c), pool = [];
      for (var i = 0; i < 6; i++) {
        var sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: 0xffc27a, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
        sp.visible = false; scene.add(sp); pool.push({ s: sp, t: 1, max: 1 });
      }
      var next = 0, cool = 0, clock = 0, recent = [];
      return {
        count: 0,
        /* src: the body that was hit, so one crash is reported once */
        hit: function (x, y, z, v, kind, src) {
          if (cool > 0) return;
          for (var j = 0; j < recent.length; j++) {
            if (recent[j].src === src && clock - recent[j].t < 0.7 && v < recent[j].v * 1.6) return;
          }
          recent.push({ src: src, t: clock, v: v }); if (recent.length > 8) recent.shift();
          cool = 0.08;
          this.count++;
          var k = Math.min(1, v / 14);
          sparks.emit(x, y, z, 10 + Math.round(k * 34), 4 + k * 8, 3 + k * 6);
          var r = pool[next]; next = (next + 1) % pool.length;
          r.s.position.set(x, y, z); r.t = 0; r.max = 1.4 + k * 3.2; r.s.visible = true;
          r.s.material.color.setHex(kind === 'bot' ? 0xff5468 : 0xffc27a);
          camShake = Math.min(1, camShake + 0.12 + k * 0.5);
          carFlash = Math.max(carFlash, 0.25 + k * 0.35);
          sfx.thud(v);                                  /* the original impact sound */
        },
        update: function (dt) {
          cool = Math.max(0, cool - dt); clock += dt;
          for (var i = 0; i < pool.length; i++) {
            var r = pool[i]; if (!r.s.visible) continue;
            r.t += dt / 0.38;
            if (r.t >= 1) { r.s.visible = false; continue; }
            var e = 1 - Math.pow(1 - r.t, 3);
            r.s.scale.setScalar(0.3 + e * r.max); r.s.material.opacity = 0.9 * (1 - r.t);
          }
        }
      };
    })();
    var carFlash = 0;
    chassis.addEventListener('collide', function (e) {
      var o = e.body; if (!o) return;
      if (o.isBot) return;                                     /* bots report their own hits */
      var v = e.contact && e.contact.getImpactVelocityAlongNormal ? Math.abs(e.contact.getImpactVelocityAlongNormal()) : 0;
      if (o.mass === 0 && Math.abs(e.contact.ni.y) > 0.8) {
        /* ground and ramp decks: only real slams count, the landing code handles those */
        return;
      }
      var dyn = o.mass > 0;
      if (v < (dyn ? 2.2 : 3)) return;
      /* contact point in world space */
      var ct = e.contact, bi = ct.bi, ri = ct.ri;
      crashFx.hit(bi.position.x + ri.x, bi.position.y + ri.y + 0.2, bi.position.z + ri.z, v, dyn ? 'block' : 'wall', o);
    });

    /* ============================================================
       INPUT — keyboard, touch joystick, camera orbit
       ============================================================ */
    var keys = { f: false, b: false, l: false, r: false, boost: false, brake: false };
    var KEYMAP = { KeyW: 'f', ArrowUp: 'f', KeyS: 'b', ArrowDown: 'b', KeyA: 'l', ArrowLeft: 'l', KeyD: 'r', ArrowRight: 'r', ShiftLeft: 'boost', ShiftRight: 'boost', Space: 'brake' };
    var joy = { x: 0, y: 0, active: false };
    var hasDriven = false;
    function clearKeys() { for (var k in keys) keys[k] = false; joy.x = joy.y = 0; }
    window.addEventListener('blur', clearKeys);
    document.addEventListener('visibilitychange', function () { if (document.hidden) { clearKeys(); sfx.suspend(); } else if (mode !== 'classic') sfx.resume(); });

    function markDriven() {
      if (hasDriven) return; hasDriven = true;
      setTimeout(function () { $('controls-hint').classList.add('faded'); }, 5000);
    }

    window.addEventListener('keydown', function (e) {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (mode === 'intro') {
        if (e.code === 'Enter' && document.activeElement && document.activeElement.tagName !== 'BUTTON') { e.preventDefault(); go3D(); }
        else if (e.code === 'KeyC') goClassic();
        return;
      }
      if (mode !== '3d') return;
      if (e.code === 'Escape') { if (qnOpen) toggleQuickNav(false); else if (panelOpen) closePanel(); else if (ap) apCancel(); return; }
      if (panelOpen) {
        /* during the tour, W A S D take over: end the tour and drive */
        if (tour && /^Key[WASD]$/.test(e.code)) { closePanel(true); apCancel(); canvas.focus({ preventScroll: true }); }
        else {
          if (e.code === 'KeyE' && !e.repeat) closePanel();
          return;   // leave arrows/space to scroll the panel
        }
      }
      var k = KEYMAP[e.code];
      if (k) {
        keys[k] = true; e.preventDefault();
        if (k === 'f' || k === 'b' || k === 'l' || k === 'r') { markDriven(); stopTour(); if (ap) apCancel(); }
        return;
      }
      if (e.repeat) return;
      if (e.code === 'KeyE' || e.code === 'Enter') { if (e.target.tagName === 'BUTTON') return; doInteract(); }
      else if (e.code === 'KeyR') resetCar();
      else if (e.code === 'KeyM') toggleSound();
      else if (e.code === 'KeyT') startTour();
      else if (/^Digit[1-6]$/.test(e.code)) {
        var id = NODE_DEFS[+e.code.slice(5) - 1].id;
        if (e.shiftKey) teleportTo(id, true); else apStart(id, true);
      }
    });
    window.addEventListener('keyup', function (e) { var k = KEYMAP[e.code]; if (k) keys[k] = false; });

    /* touch joystick (left half of the screen) */
    (function () {
      var zone = $('joy-zone'), base = $('joy-base'), knob = $('joy-knob'), id = null, ox = 0, oy = 0, R = 56;
      if (!zone) return;
      zone.addEventListener('pointerdown', function (e) {
        if (mode !== '3d' || panelOpen) return;
        id = e.pointerId; ox = e.clientX; oy = e.clientY; joy.active = true;
        try { zone.setPointerCapture(id); } catch (x) {}
        base.style.left = ox + 'px'; base.style.top = oy + 'px'; base.classList.add('on');
        knob.style.transform = 'translate(-50%,-50%)';
        markDriven(); stopTour(); if (ap) apCancel(); e.preventDefault();
      });
      zone.addEventListener('pointermove', function (e) {
        if (e.pointerId !== id) return;
        var dx = e.clientX - ox, dy = e.clientY - oy, l = Math.hypot(dx, dy);
        if (l > R) { dx *= R / l; dy *= R / l; }
        joy.x = dx / R; joy.y = dy / R;
        knob.style.transform = 'translate(calc(-50% + ' + dx + 'px), calc(-50% + ' + dy + 'px))';
      });
      var end = function (e) { if (e.pointerId !== id) return; id = null; joy.active = false; joy.x = joy.y = 0; base.classList.remove('on'); };
      zone.addEventListener('pointerup', end); zone.addEventListener('pointercancel', end); zone.addEventListener('lostpointercapture', end);
    })();

    /* camera orbit (drag) + zoom (wheel / pinch-less) */
    var cam = { yaw: SPAWN.heading, dist: 10.5, orbitYaw: 0, orbitPitch: 0, idle: 0 };
    var drag = null, camShake = 0;
    canvas.addEventListener('pointerdown', function (e) {
      if (mode !== '3d') return;
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: 0 };
    });
    window.addEventListener('pointermove', function (e) {
      if (!drag || e.pointerId !== drag.id) return;
      var dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      drag.x = e.clientX; drag.y = e.clientY; drag.moved += Math.abs(dx) + Math.abs(dy);
      if (drag.moved > 6) {
        cam.orbitYaw -= dx * 0.006; cam.orbitPitch = clamp(cam.orbitPitch + dy * 0.004, -0.3, 0.75); cam.idle = 0;
        canvas.classList.add('dragging');
      }
    });
    window.addEventListener('pointerup', function (e) {
      if (!drag || e.pointerId !== drag.id) return;
      var wasClick = drag.moved <= 6; drag = null; canvas.classList.remove('dragging');
      if (wasClick && mode === '3d') {
        if (qnOpen) { toggleQuickNav(false); return; }
        var id = pick(e); if (id) apStart(id, true);
      }
    });
    canvas.addEventListener('wheel', function (e) {
      if (mode !== '3d') return;
      e.preventDefault();
      cam.dist = clamp(cam.dist * (e.deltaY > 0 ? 1.08 : 0.93), 6, 24);
    }, { passive: false });

    var raycaster = new THREE.Raycaster(), pointer = new THREE.Vector2(), pickables = [];
    for (var nid in nodes) pickables.push(nodes[nid].label, nodes[nid].chip);
    function pick(e) {
      var r = canvas.getBoundingClientRect();
      pointer.x = ((e.clientX - r.left) / r.width) * 2 - 1; pointer.y = -((e.clientY - r.top) / r.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      var hits = raycaster.intersectObjects(pickables);
      return hits.length ? hits[0].object.userData.nodeId : null;
    }
    if (!isCoarse) canvas.addEventListener('pointermove', function (e) {
      if (mode !== '3d' || drag) return;
      canvas.classList.toggle('hovering', !!pick(e));
    });

    /* ============================================================
       PANEL + QUICK NAV + TOUR
       ============================================================ */
    var panel = $('panel'), panelInner = $('panel-inner');
    var panelOpen = false, panelId = null, lastFocus = null;

    function setNextLabel(id) {
      var next = NODE_DEFS[(defById[id].index + 1) % NODE_DEFS.length];
      $('panel-next-stop').innerHTML = 'Drive to ' + next.label + ' <i class="fa-solid fa-arrow-right" aria-hidden="true"></i>';
    }
    function openPanel(id, fromTour) {
      if (!fromTour) stopTour();
      var def = defById[id], src = document.querySelector('section#' + id);
      if (!def || !src) return;
      var clone = src.cloneNode(true);
      Array.prototype.forEach.call(clone.querySelectorAll('[id]'), function (n) { n.removeAttribute('id'); });
      var h = clone.querySelector('h2'); if (h) h.id = 'panel-title';
      panelInner.innerHTML = ''; while (clone.firstChild) panelInner.appendChild(clone.firstChild);
      panelInner.scrollTop = 0;
      $('panel-count').textContent = (def.index + 1) + ' / ' + NODE_DEFS.length;
      setNextLabel(id);
      if (!panelOpen) lastFocus = document.activeElement;
      panel.classList.add('open'); panel.setAttribute('aria-hidden', 'false');
      doc.classList.add('panel-open');
      panelOpen = true; panelId = id;
      clearKeys(); toggleQuickNav(false);
      nodes[id].glow = 1;
      sfx.open();
      $('panel-close').focus({ preventScroll: true });
    }
    function closePanel(silent) {
      stopTour();
      if (!panelOpen) return;
      panel.classList.remove('open'); panel.setAttribute('aria-hidden', 'true');
      doc.classList.remove('panel-open');
      panelOpen = false; panelId = null;
      if (!silent) { if (lastFocus && lastFocus.focus && lastFocus !== document.body) lastFocus.focus({ preventScroll: true }); else canvas.focus({ preventScroll: true }); }
    }
    function stepPanel(dir) {
      var i = panelId ? defById[panelId].index : 0;
      var id = NODE_DEFS[(i + dir + NODE_DEFS.length) % NODE_DEFS.length].id;
      openPanel(id);            /* content changes instantly… */
      apStart(id, false);       /* …and the car drives there behind the panel */
    }
    $('panel-close').addEventListener('click', function () { closePanel(); });
    $('panel-prev').addEventListener('click', function () { stepPanel(-1); });
    $('panel-next').addEventListener('click', function () { stepPanel(1); });
    /* "Drive to next": show the next section now and drive there behind the panel */
    $('panel-next-stop').addEventListener('click', function () {
      if (tour) { if (tour.i >= NODE_DEFS.length - 1) { stopTour(); closePanel(); } else tourGo(tour.i + 1); return; }
      stepPanel(1);
    });

    function doInteract() {
      if (panelOpen) { closePanel(); return; }
      var near = nearestNode(); if (near) openPanel(near);
    }
    /* ---------- guided tour: runs by itself through all six chips ----------
       Shows each section straight away, drives there behind the panel,
       waits TOUR_DWELL seconds (paused while the pointer is over the panel),
       then moves on. Steering, closing the panel or picking a section stops it. */
    var TOUR_DWELL = 8, tour = null;
    function startTour() { tour = { i: 0, wait: TOUR_DWELL, hold: false }; tourGo(0); }
    function tourGo(i) {
      tour.i = i; tour.wait = TOUR_DWELL;
      var id = NODE_DEFS[i].id;
      openPanel(id, true); apStart(id, false);
      tourLabel();
    }
    function stopTour() {
      if (!tour) return;
      tour = null; panel.style.removeProperty('--tour-p'); doc.classList.remove('touring');
      if (panelOpen) setNextLabel(panelId);
    }
    function tourLabel() {
      doc.classList.add('touring');
      var last = tour.i >= NODE_DEFS.length - 1;
      $('panel-next-stop').innerHTML = last ? 'End tour' : 'Skip to ' + NODE_DEFS[tour.i + 1].label + ' <i class="fa-solid fa-arrow-right" aria-hidden="true"></i>';
    }
    function tourTick(dt) {
      if (!tour) return;
      if (ap || !panelOpen) return;                 /* still driving there */
      if (!tour.hold) tour.wait -= dt;
      panel.style.setProperty('--tour-p', String(clamp(1 - tour.wait / TOUR_DWELL, 0, 1)));
      if (tour.wait <= 0) {
        if (tour.i >= NODE_DEFS.length - 1) stopTour();
        else tourGo(tour.i + 1);
      }
    }
    panel.addEventListener('mouseenter', function () { if (tour) tour.hold = true; });
    panel.addEventListener('mouseleave', function () { if (tour) tour.hold = false; });

    var qnMenu = $('quicknav-menu'), qnBtn = $('quicknav-btn'), qnOpen = false;
    NODE_DEFS.forEach(function (def, i) {
      var b = document.createElement('button');
      b.type = 'button'; b.setAttribute('role', 'menuitem');
      b.innerHTML = '<span class="qn-ref">' + def.ref + '</span>' + def.label + '<kbd>' + (i + 1) + '</kbd>';
      b.addEventListener('click', function () { toggleQuickNav(false); apStart(def.id, true); });
      qnMenu.appendChild(b);
    });
    function toggleQuickNav(open) {
      qnOpen = typeof open === 'boolean' ? open : !qnOpen;
      qnMenu.classList.toggle('open', qnOpen);
      qnBtn.setAttribute('aria-expanded', String(qnOpen));
      if (qnOpen) { var f = qnMenu.querySelector('button'); if (f) f.focus({ preventScroll: true }); }
    }
    qnBtn.addEventListener('click', function (e) { e.stopPropagation(); toggleQuickNav(); });
    document.addEventListener('pointerdown', function (e) { if (qnOpen && !e.target.closest('.qn-wrap')) toggleQuickNav(false); });

    function toggleSound() {
      var on = sfx.toggle();
      var b = $('sound-btn');
      if (b) { b.setAttribute('aria-pressed', String(on)); b.querySelector('i').className = 'fa-solid ' + (on ? 'fa-volume-high' : 'fa-volume-xmark'); b.title = on ? 'Mute (M)' : 'Unmute (M)'; }
    }
    (function () { var b = $('sound-btn'); if (b && !sfx.isOn()) { b.setAttribute('aria-pressed', 'false'); b.querySelector('i').className = 'fa-solid fa-volume-xmark'; } })();

    /* ============================================================
       CAR STATE helpers
       ============================================================ */
    var _fwd = new CANNON.Vec3(), _up = new CANNON.Vec3();
    var Z = new CANNON.Vec3(0, 0, 1), Y = new CANNON.Vec3(0, 1, 0);
    function carHeading() { chassis.quaternion.vmult(Z, _fwd); return Math.atan2(_fwd.x, _fwd.z); }
    function carSpeed() { chassis.quaternion.vmult(Z, _fwd); return chassis.velocity.dot(_fwd); }

    function placeCar(x, y, z, heading) {
      chassis.position.set(x, y, z);
      chassis.quaternion.setFromAxisAngle(Y, heading);
      chassis.velocity.set(0, 0, 0); chassis.angularVelocity.set(0, 0, 0);
      for (var i = 0; i < 4; i++) { vehicle.applyEngineForce(0, i); vehicle.setBrake(0, i); }
      cam.yaw = heading; cam.orbitYaw = 0; cam.orbitPitch = 0;
      syncCar(0); updateCamera(0, true);
    }
    function resetCar() { stopTour(); apCancel(); closePanel(true); placeCar(SPAWN.x, 1.4, SPAWN.z, SPAWN.heading); }

    function arrivalPoint(id, fromId) {
      /* parked on the chip's ring, facing along it (ccw), on the side facing fromId */
      var n = nodes[id], p = n.def.pos, f = nodes[fromId || 'about'].def.pos;
      var phi = Math.atan2(f[1] - p[1], f[0] - p[0]) + 1.3;
      return { x: p[0] + Math.cos(phi) * RING_R, z: p[1] + Math.sin(phi) * RING_R, y: n.top, heading: -phi };
    }
    function teleportTo(id, open) {
      apCancel();
      var a = id === 'about' ? { x: SPAWN.x, z: SPAWN.z, y: 0, heading: SPAWN.heading + Math.PI } : arrivalPoint(id, 'about');
      warpFx();
      placeCar(a.x, a.y + 1.3, a.z, a.heading);
      if (open) openPanel(id);
    }
    function warpFx() { sparks.emit(chassis.position.x, chassis.position.y, chassis.position.z, 30, 8, 8); sfx.warp(); }

    function nearestNode() {
      var best = null, bestD = INTERACT_RANGE;
      for (var id in nodes) {
        var p = nodes[id].def.pos, d = Math.hypot(chassis.position.x - p[0], chassis.position.z - p[1]);
        if (d < bestD) { bestD = d; best = id; }
      }
      return best;
    }
    function nodeUnderCar() {
      for (var id in nodes) {
        var n = nodes[id], p = n.def.pos;
        if (Math.hypot(chassis.position.x - p[0], chassis.position.z - p[1]) < ARRIVE_D + 1.5 && chassis.position.y > n.top - 0.2) return id;
      }
      return null;
    }

    /* ============================================================
       AUTOPILOT — drives straight when clear, otherwise routes along the traces
       ============================================================ */
    var adj = {}; NODE_DEFS.forEach(function (d) { adj[d.id] = []; });
    TRACES.forEach(function (t) { adj[t[0]].push(t[1]); adj[t[1]].push(t[0]); });
    function bfs(a, b) {
      var prev = {}, q = [a], seen = {}; seen[a] = true;
      while (q.length) { var c = q.shift(); if (c === b) break; adj[c].forEach(function (n) { if (!seen[n]) { seen[n] = true; prev[n] = c; q.push(n); } }); }
      var path = [b]; while (path[0] !== a) { path.unshift(prev[path[0]]); if (!path[0]) return [a, b]; }
      return path;
    }
    /* Is the straight line (x1,z1)→(x2,z2) free of chips, clutter, the skill pile and the bounce pad? */
    function lineClear(x1, z1, x2, z2, skipId) {
      var seg = [x1, z1, x2, z2];
      for (var id in nodes) if (id !== skipId && distToSeg(nodes[id].def.pos[0], nodes[id].def.pos[1], seg) < 3.3) return false;
      for (var i = 0; i < pillars.length; i++) if (distToSeg(pillars[i][0], pillars[i][1], seg) < pillars[i][2] + 1.3) return false;
      if (distToSeg(PILE.x, PILE.z, seg) < 6) return false;
      for (var jj = 0; jj < JUMPS.length; jj++) {
        var J = JUMPS[jj];
        if (distToSeg((J.x0 + J.x1) / 2, (J.z0 + J.z1) / 2, seg) < J.w / 2 + 3.5) return false;
      }
      if (distToSeg(BOUNCE.x, BOUNCE.z, seg) < BOUNCE.r + 1.4) return false;
      return true;
    }
    function approachPoint(id, fromX, fromZ, r) {
      var c = nodes[id].def.pos, a = Math.atan2(fromZ - c[1], fromX - c[0]);
      return { x: c[0] + Math.cos(a) * r, z: c[1] + Math.sin(a) * r, a: a };
    }

    /* Plan a path round a chip on its ring (radius RING_R): join at an angle,
       follow the ring, leave towards exitAng — or park on the ring (exitAng null). */
    function ringPlan(A, theta, exitAng, enter, facing, wps) {
      var c = A.def.pos, off = enter ? 0.6 : 0.45, dir, delta;
      if (exitAng === null) { dir = facing || 1; delta = dir * 0.75; }
      else {
        var raw = wrapAngle(exitAng - theta);
        if (!enter) {
          dir = facing; delta = raw;
          if (dir > 0 && delta < off + 0.35) delta += TAU;
          if (dir < 0 && delta > -(off + 0.35)) delta -= TAU;
        } else if (Math.abs(raw) < 0.9) { dir = 1; delta = raw + TAU; }
        else { dir = raw > 0 ? 1 : -1; delta = raw; }
        delta -= dir * 0.35;          /* start cutting out towards the exit early */
      }
      var span = Math.max(0, Math.abs(delta) - off), steps = Math.max(1, Math.ceil(span / 0.45));
      for (var s = 0; s <= steps; s++) {
        var ang = theta + dir * (off + span * s / steps);
        wps.push({ x: c[0] + Math.cos(ang) * RING_R, z: c[1] + Math.sin(ang) * RING_R, y: A.top, ring: true, final: exitAng === null && s === steps });
      }
    }

    var ap = null;
    function apStart(target, openOnArrive) {
      var wps = [], start = nodeUnderCar(), path, theta, enter = true, facing = 1, p = chassis.position;
      if (start === target) {
        var tp = nodes[target].def.pos;
        if (Math.hypot(p.x - tp[0], p.z - tp[1]) < INTERACT_RANGE) { apCancel(); if (openOnArrive) openPanel(target); return; }
      }
      /* 1) straight there if nothing is in the way */
      var tgtApp = approachPoint(target, p.x, p.z, PAD_R + 1.2);
      if (lineClear(p.x, p.z, tgtApp.x, tgtApp.z, target)) {
        if (Math.hypot(p.x - tgtApp.x, p.z - tgtApp.z) > 3) wps.push({ x: tgtApp.x, z: tgtApp.z, y: 0, slow: true });
        ringPlan(nodes[target], tgtApp.a, null, true, 1, wps);
        return beginAp(target, wps, openOnArrive);
      }
      /* 2) otherwise follow the copper traces */
      if (start) {
        path = bfs(start, target);
        var sp = nodes[start].def.pos, r = Math.hypot(p.x - sp[0], p.z - sp[1]);
        theta = Math.atan2(p.z - sp[1], p.x - sp[0]);
        var dot = Math.cos(carHeading() + theta);        /* alignment with the ccw tangent */
        if (r < RING_R + 1.4 && Math.abs(dot) > 0.5) { enter = false; facing = dot > 0 ? 1 : -1; }
      } else {
        /* join the network at the nearest chip we can reach in a straight line */
        var best = 'about', bestD = 1e9;
        for (var nid2 in nodes) {
          var ap2 = approachPoint(nid2, p.x, p.z, PAD_R + 1.2), dd = Math.hypot(p.x - ap2.x, p.z - ap2.z);
          if (dd < bestD && lineClear(p.x, p.z, ap2.x, ap2.z, nid2)) { bestD = dd; best = nid2; }
        }
        path = bfs(best, target);
        var ja = approachPoint(best, p.x, p.z, PAD_R + 1.2);
        if (bestD > 3 && bestD < 1e9) wps.push({ x: ja.x, z: ja.z, y: 0, slow: true });
        theta = ja.a;
      }
      for (var k = 0; k < path.length - 1; k++) {
        var A = nodes[path[k]], B = nodes[path[k + 1]];
        var exitAng = Math.atan2(B.def.pos[1] - A.def.pos[1], B.def.pos[0] - A.def.pos[0]);
        ringPlan(A, theta, exitAng, enter, facing, wps);
        wps.push({ x: A.def.pos[0] + Math.cos(exitAng) * (PAD_R + 2.5), z: A.def.pos[1] + Math.sin(exitAng) * (PAD_R + 2.5), y: A.top });
        /* stay on the trace until the far chip */
        wps.push({ x: B.def.pos[0] - Math.cos(exitAng) * (PAD_R + 1.2), z: B.def.pos[1] - Math.sin(exitAng) * (PAD_R + 1.2), y: B.top, slow: true });
        theta = exitAng + Math.PI; enter = true;
      }
      ringPlan(nodes[path[path.length - 1]], theta, null, enter, facing, wps);
      beginAp(target, wps, openOnArrive);
    }
    function beginAp(target, wps, openOnArrive) {
      ap = { target: target, wps: wps, i: 0, open: openOnArrive, stuck: 0, t: 0 };
      doc.classList.add('autopilot');
    }
    function apCancel() { if (!ap) return; ap = null; doc.classList.remove('autopilot'); }
    function apWarp(wp) {
      var next = ap.wps[ap.i + 1] || wp;
      var h = Math.atan2(next.x - wp.x, next.z - wp.z);
      if (next === wp) { var n = nodes[ap.target].def.pos; h = Math.atan2(n[0] - wp.x, n[1] - wp.z); }
      warpFx(); placeCar(wp.x, wp.y + 1.3, wp.z, h);
    }
    function apControl(dt) {
      var wp = ap.wps[ap.i], p = chassis.position;
      var dx = wp.x - p.x, dz = wp.z - p.z, dist = Math.hypot(dx, dz);
      var h = carHeading(), diff = wrapAngle(Math.atan2(dx, dz) - h), v = carSpeed();
      ap.t += dt;
      var reach = wp.final ? 1.3 : 2.4;
      if (dist < reach) {
        if (wp.final) {
          var tgt = ap.target, open = ap.open; apCancel();
          if (open) openPanel(tgt);
          return { throttle: 0, steer: 0, brake: 1 };
        }
        ap.i++; ap.stuck = 0; return apControl(0);
      }
      /* stuck or lost → hop forward along the route */
      if (Math.abs(v) < 0.8 && ap.t > 0.8) ap.stuck += dt; else ap.stuck = Math.max(0, ap.stuck - dt);
      var prevWp = ap.wps[ap.i - 1], wasUp = prevWp && prevWp.y > 1 && wp.y > 1;
      if (ap.stuck > 1.6 || (wasUp && chassis.position.y < wp.y - 1.2)) { apWarp(wp); ap.i++; ap.stuck = 0; if (ap.i >= ap.wps.length) { var t2 = ap.target, o2 = ap.open; apCancel(); if (o2) openPanel(t2); } return { throttle: 0, steer: 0, brake: 0 }; }
      if (ap.t > 45) { var fin = ap.wps[ap.wps.length - 1]; ap.i = ap.wps.length - 1; apWarp(fin); return { throttle: 0, steer: 0, brake: 1 }; }

      var nextWp = ap.wps[ap.i + 1];
      /* cruise flat out on straights, and brake ahead of whatever comes next */
      var target = wp.final ? Math.min(15, 2 + dist * 1.6) : 26;
      if (nextWp && !wp.final) {
        var tx = nextWp.x - wp.x, tz = nextWp.z - wp.z;
        var turn = Math.abs(wrapAngle(Math.atan2(tx, tz) - Math.atan2(dx, dz)));
        var corner = nextWp.ring ? 7 : turn > 1.2 ? 6 : turn > 0.6 ? 10 : turn > 0.3 ? 15 : 26;
        target = Math.min(target, corner + dist * 1.1);
      }
      if (wp.ring) target = Math.min(target, 7);
      if (wp.slow) target = Math.min(target, 8 + dist * 1.1);
      if (Math.abs(diff) > 0.35) target = Math.min(target, 12);
      if (Math.abs(diff) > 0.7) target = Math.min(target, 7);
      if (Math.abs(diff) > 1.2) target = Math.min(target, 4);
      /* target behind us: back up while turning (a three-point turn) */
      if (ap.rev) { if (Math.abs(diff) < 1.0 || ap.revT > 2.5) ap.rev = false; }
      else if (Math.abs(diff) > 2.0 && dist > 3 && Math.abs(v) < 4) { ap.rev = true; ap.revT = 0; }
      if (ap.rev) {
        ap.revT += dt; ap.stuck = 0;
        return { throttle: v > 0.5 ? 0 : -0.7, steer: diff > 0 ? -1 : 1, brake: v > 0.5 ? 1 : 0 };
      }
      var throttle = clamp((target - v) * 0.35, -1, 1);
      var over = v - target;
      return { throttle: throttle, steer: clamp(diff * 3, -1, 1), brake: over > 1 ? Math.min(1, over * 0.25) : 0, boost: target > 19 && Math.abs(diff) < 0.2 };
    }

    /* ============================================================
       DRIVING
       ============================================================ */
    var ENGINE = 1500, BOOST = 2300, MAX_V = 20, MAX_V_BOOST = 28, MAX_STEER = 0.7, BRAKE = 18;
    var steerNow = 0, flipT = 0, lastThrottle = 0, airT = 0, lastV = 0, groundedPrev = true;

    function drive(dt) {
      var throttle = 0, steer = 0, brake = 0, hand = false, boost = false;
      var interactive = mode === '3d' && !panelOpen;
      if (ap) {
        var c = apControl(dt); throttle = c.throttle; steer = c.steer; brake = c.brake; boost = !!c.boost;
      } else if (interactive) {
        throttle = (keys.f ? 1 : 0) - (keys.b ? 1 : 0) - joy.y;
        steer = (keys.l ? 1 : 0) - (keys.r ? 1 : 0) - joy.x;
        throttle = clamp(throttle, -1, 1); steer = clamp(steer, -1, 1);
        hand = keys.brake; boost = keys.boost;
      } else {
        brake = 1;
      }
      var v = carSpeed();
      var maxV = boost ? MAX_V_BOOST : MAX_V;
      var force = 0;
      if (throttle > 0.05) {
        if (v < -1) brake = Math.max(brake, throttle);
        else if (v < maxV) force = throttle * (boost ? BOOST : ENGINE);
      } else if (throttle < -0.05) {
        if (v > 1) brake = Math.max(brake, -throttle);
        else if (v > -8) force = throttle * ENGINE * 0.7;
      } else if (!ap) brake = Math.max(brake, 0.06);
      lastThrottle = Math.abs(throttle);

      var speedFactor = 1 - 0.55 * Math.min(1, Math.abs(v) / MAX_V_BOOST);
      var steerTarget = steer * MAX_STEER * speedFactor;
      steerNow += (steerTarget - steerNow) * Math.min(1, dt * 9);

      vehicle.setSteeringValue(steerNow, 0); vehicle.setSteeringValue(steerNow, 1);
      vehicle.applyEngineForce(-force, 2); vehicle.applyEngineForce(-force, 3);
      for (var i = 0; i < 4; i++) vehicle.setBrake(brake * BRAKE, i);
      if (hand) { vehicle.setBrake(BRAKE * 1.6, 2); vehicle.setBrake(BRAKE * 1.6, 3); }
      vehicle.wheelInfos[2].frictionSlip = vehicle.wheelInfos[3].frictionSlip = hand ? 1.6 : 4.2;

      /* boost / brake visuals */
      car.userData.tailMat.color.setHex(brake > 0.2 || hand ? 0xff5468 : 0x80202c);
      return { throttle: throttle, hand: hand, boost: boost && throttle > 0 };
    }

    function afterStep(dt, ctl) {
      var v = carSpeed();
      /* bounce pad */
      bounce.cooldown -= dt;
      var dPad = Math.hypot(chassis.position.x - BOUNCE.x, chassis.position.z - BOUNCE.z);
      if (dPad < BOUNCE.r && chassis.position.y < 1.6 && bounce.cooldown <= 0) {
        chassis.velocity.y = 15; bounce.cooldown = 0.9; bounce.flash = 1; sfx.bounce();
        sparks.emit(BOUNCE.x, 0.4, BOUNCE.z, 30, 7, 7);
      }
      bounce.flash = Math.max(0, bounce.flash - dt * 2);
      bounce.pad.material.emissiveIntensity = 0.35 + (dPad < 5 ? 0.25 : 0) + bounce.flash;

      /* wheel sparks when drifting / boosting */
      var grounded = 0;
      for (var i = 0; i < 4; i++) {
        var w = vehicle.wheelInfos[i];
        var touching = w.raycastResult.hasHit; if (touching) grounded++;
        if (touching && i >= 2 && ((ctl.hand && Math.abs(v) > 4) || (w.sliding && Math.abs(v) > 7))) {
          var hp = w.raycastResult.hitPointWorld; sparks.emit(hp.x, hp.y + 0.05, hp.z, 2, 2.5, 2.5);
        }
      }
      if (ctl.boost && grounded) {
        chassis.quaternion.vmult(Z, _fwd);
        sparks.emit(chassis.position.x - _fwd.x * 1.9, chassis.position.y + 0.1, chassis.position.z - _fwd.z * 1.9, 2, 1.5, 1.5);
      }
      /* landing */
      if (grounded && !groundedPrev && airT > 0.35) {
        camShake = Math.min(1, camShake + airT * 0.6); sfx.thud(8);
        sparks.emit(chassis.position.x, chassis.position.y - 0.5, chassis.position.z, 22, 6, 4);
      }
      airT = grounded ? 0 : airT + dt; groundedPrev = !!grounded;

      /* self-righting */
      chassis.quaternion.vmult(Y, _up);
      if (_up.y < 0.35 && Math.abs(v) < 3) flipT += dt; else flipT = 0;
      if (flipT > 1.2) { flipT = 0; placeCar(chassis.position.x, chassis.position.y + 1.5, chassis.position.z, carHeading()); }
      if (chassis.position.y < -14) resetCar();
      lastV = v;
    }

    function syncCar(dt) {
      car.position.set(chassis.position.x, chassis.position.y, chassis.position.z);
      car.quaternion.set(chassis.quaternion.x, chassis.quaternion.y, chassis.quaternion.z, chassis.quaternion.w);
      for (var i = 0; i < 4; i++) {
        vehicle.updateWheelTransform(i);
        var t = vehicle.wheelInfos[i].worldTransform;
        wheelMeshes[i].position.set(t.position.x, t.position.y, t.position.z);
        wheelMeshes[i].quaternion.set(t.quaternion.x, t.quaternion.y, t.quaternion.z, t.quaternion.w);
      }
      car.userData.sensor.rotation.y += dt * 2;
      var ug = car.userData.underglow;
      ug.material.opacity = 0.4 + 0.15 * Math.sin(clockT * 3);
    }

    /* ---------- camera ---------- */
    var camPos = new THREE.Vector3().copy(camera.position), camLook = new THREE.Vector3(), camTarget = new THREE.Vector3();
    function updateCamera(dt, snap) {
      var h = carHeading(), v = carSpeed();
      if (!snap) cam.yaw += wrapAngle(h - cam.yaw) * (1 - Math.exp(-dt * (Math.abs(v) > 1 ? 2.6 : 0.8)));
      else cam.yaw = h;
      cam.idle += dt;
      if (!drag && cam.idle > 1.8) { var k = 1 - Math.exp(-dt * 1.6); cam.orbitYaw -= cam.orbitYaw * k; cam.orbitPitch -= cam.orbitPitch * k; }
      var yaw = cam.yaw + cam.orbitYaw, pitch = clamp(0.4 + cam.orbitPitch, 0.1, 1.2);
      var d = cam.dist + Math.max(0, v) * 0.12;
      camTarget.set(car.position.x - Math.sin(yaw) * Math.cos(pitch) * d, car.position.y + Math.sin(pitch) * d + 0.8, car.position.z - Math.cos(yaw) * Math.cos(pitch) * d);
      if (camTarget.y < 1) camTarget.y = 1;
      /* showcase framing: with a panel open, pull back and frame the chip left of the panel */
      var focusId = panelOpen && !ap ? panelId : null, lookAt = null;
      if (focusId) {
        var fn = nodes[focusId], fp = fn.def.pos, chipY = fn.top + fn.def.height * 0.6;
        var ox = car.position.x - fp[0], oz = car.position.z - fp[1], ol = Math.hypot(ox, oz) || 1;
        var baseAng = Math.atan2(oz, ox) + 0.5;
        camTarget.set(fp[0] + Math.cos(baseAng) * 17, fn.top + 8.5, fp[1] + Math.sin(baseAng) * 17);
        var vx = fp[0] - camTarget.x, vz = fp[1] - camTarget.z, vl = Math.hypot(vx, vz);
        var shift = window.innerWidth > 720 ? 5.2 : 0;   /* push the chip left of centre */
        lookAt = new THREE.Vector3(fp[0] - vz / vl * shift, chipY, fp[1] + vx / vl * shift);
        void ol;
      }
      if (snap) camPos.copy(camTarget); else camPos.lerp(camTarget, 1 - Math.exp(-dt * (focusId ? 2.5 : 7)));
      camera.position.copy(camPos);
      if (camShake > 0 && !reduceMotion) {
        camera.position.x += (Math.random() - 0.5) * camShake * 0.35; camera.position.y += (Math.random() - 0.5) * camShake * 0.35;
        camShake = Math.max(0, camShake - dt * 2.5);
      }
      var lookTarget = lookAt || new THREE.Vector3(car.position.x + Math.sin(h) * 2, car.position.y + 1, car.position.z + Math.cos(h) * 2);
      if (snap) camLook.copy(lookTarget); else camLook.lerp(lookTarget, 1 - Math.exp(-dt * (focusId ? 3 : 12)));
      camera.lookAt(camLook);
      var fov = 50 + Math.max(0, v - 12) * 0.5;
      if (Math.abs(camera.fov - fov) > 0.05) { camera.fov += (fov - camera.fov) * Math.min(1, dt * 3); camera.updateProjectionMatrix(); }
      moon.position.set(car.position.x - 30, car.position.y + 50, car.position.z - 18);
      moon.target.position.copy(car.position);
    }
    function orbitCamera(t) {
      var a = t * 0.07 + 0.9;
      camera.position.set(Math.sin(a) * 62, 34, Math.cos(a) * 62 + 4);
      camera.lookAt(0, 0, 4);
      moon.position.set(-34, 60, -18); moon.target.position.set(0, 0, 0);
    }

    /* ---------- HUD ---------- */
    var statusKey = '', promptKey = '';
    var statusEl = $('hud-status'), statusText = $('hud-status-text');
    var promptEl = $('interact-prompt'), promptText = $('interact-text');
    function setStatus(text, near) {
      if (statusKey === text) return;
      statusKey = text; statusText.textContent = text; statusEl.classList.toggle('near', !!near);
    }
    function updateHud() {
      var near = nearestNode();
      if (tour) setStatus('Tour ' + (tour.i + 1) + ' of ' + NODE_DEFS.length + ' · ' + NODE_DEFS[tour.i].label + (tour.hold ? ' · paused' : '') + ' · W A S D to drive', true);
      else if (ap) setStatus('Autopilot to ' + defById[ap.target].label + (panelOpen ? '' : ' · steer to take over'), true);
      else if (panelOpen) setStatus('Reading ' + defById[panelId].label, true);
      else setStatus(near ? defById[near].label + ' is in range' : 'Free driving', !!near);
      var key = (near && !panelOpen && !ap) ? near : '';
      if (key !== promptKey) {
        promptKey = key;
        if (key) promptText.textContent = 'Open ' + defById[key].label;
        promptEl.classList.toggle('show', !!key);
        promptEl.tabIndex = key ? 0 : -1;
      }
    }
    $('interact-prompt').addEventListener('click', doInteract);

    /* ---------- minimap ---------- */
    var mm = $('minimap'), mmCtx = mm.getContext('2d'), MM = 140, MAP_RANGE = 56;
    (function () { var r = Math.min(window.devicePixelRatio || 1, 2); mm.width = MM * r; mm.height = MM * r; mmCtx.scale(r, r); })();
    function drawMinimap() {
      var c = MM / 2, s = (MM / 2 - 8) / MAP_RANGE, g = mmCtx, cx = c, cy = c;
      g.clearRect(0, 0, MM, MM);
      g.save(); g.beginPath(); g.arc(c, c, c - 2, 0, TAU); g.fillStyle = 'rgba(10,31,25,0.92)'; g.fill(); g.clip();
      g.strokeStyle = 'rgba(255,180,84,0.6)'; g.lineWidth = 1;
      g.strokeRect(cx - BOARD.hx * s, cy + (BOARD.cz - BOARD.hz) * s, BOARD.hx * 2 * s, BOARD.hz * 2 * s);
      g.strokeStyle = 'rgba(255,180,84,0.5)'; g.lineWidth = 3; g.lineCap = 'round';
      TRACES.forEach(function (t) { var a = nodes[t[0]].def.pos, b = nodes[t[1]].def.pos; g.beginPath(); g.moveTo(cx + a[0] * s, cy + a[1] * s); g.lineTo(cx + b[0] * s, cy + b[1] * s); g.stroke(); });
      if (ap) {
        g.setLineDash([3, 3]); g.strokeStyle = '#ffffff'; g.lineWidth = 1.5; g.beginPath();
        g.moveTo(cx + chassis.position.x * s, cy + chassis.position.z * s);
        for (var i = ap.i; i < ap.wps.length; i++) g.lineTo(cx + ap.wps[i].x * s, cy + ap.wps[i].z * s);
        g.stroke(); g.setLineDash([]);
      }
      g.strokeStyle = '#ff5468'; g.lineWidth = 4;
      JUMPS.forEach(function (j) { g.beginPath(); g.moveTo(cx + j.x0 * s, cy + j.z0 * s); g.lineTo(cx + j.x1 * s, cy + j.z1 * s); g.stroke(); });
      g.fillStyle = '#c792ff'; g.beginPath(); g.arc(cx + BOUNCE.x * s, cy + BOUNCE.z * s, 3, 0, TAU); g.fill();
      bots.forEach(function (b) { g.fillStyle = hex(b.color); g.globalAlpha = 0.8; g.beginPath(); g.arc(cx + b.body.position.x * s, cy + b.body.position.z * s, 1.8, 0, TAU); g.fill(); });
      g.globalAlpha = 1;
      var near = nearestNode();
      for (var id in nodes) {
        var p = nodes[id].def.pos; g.fillStyle = hex(nodes[id].def.color);
        g.beginPath(); g.arc(cx + p[0] * s, cy + p[1] * s, id === near ? 6 : 4.5, 0, TAU); g.fill();
      }
      g.translate(clamp(cx + chassis.position.x * s, 8, MM - 8), clamp(cy + chassis.position.z * s, 8, MM - 8));
      g.rotate(Math.PI - carHeading());
      g.fillStyle = '#ffffff'; g.beginPath(); g.moveTo(0, -6); g.lineTo(4.5, 5); g.lineTo(-4.5, 5); g.closePath(); g.fill();
      g.restore();
      g.strokeStyle = 'rgba(255,255,255,0.15)'; g.lineWidth = 1; g.beginPath(); g.arc(c, c, c - 2, 0, TAU); g.stroke();
    }

    /* ---------- resize + loop ---------- */
    function onResize() {
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(window.innerWidth, window.innerHeight, false);
    }
    window.addEventListener('resize', onResize);

    var clock = new THREE.Clock(false), running = false, rafId = 0, clockT = 0;
    function frame() {
      rafId = requestAnimationFrame(frame);
      update(Math.min(clock.getDelta(), 1 / 20));
      renderer.render(scene, camera);
    }
    function update(dt) {
      clockT += dt;
      var ctl = drive(dt);
      world.step(1 / 60, dt, 4);
      spinner.mesh.quaternion.set(spinner.body.quaternion.x, spinner.body.quaternion.y, spinner.body.quaternion.z, spinner.body.quaternion.w);
      afterStep(dt, ctl);
      syncCar(dt);
      var v = carSpeed();
      updateBots(dt, Math.abs(v));
      for (var b = 0; b < blocks.length; b++) {
        var bl = blocks[b], bp = bl.body.position;
        if (bp.y < -10) { bl.body.position.copy(bl.home); bl.body.quaternion.copy(bl.homeQ); bl.body.velocity.set(0, 0, 0); bl.body.angularVelocity.set(0, 0, 0); }
        bl.mesh.position.set(bp.x, bp.y, bp.z);
        bl.mesh.quaternion.set(bl.body.quaternion.x, bl.body.quaternion.y, bl.body.quaternion.z, bl.body.quaternion.w);
      }
      for (var pI = 0; pI < pulses.length; pI++) {
        var pu = pulses[pI], P = pu.p; pu.t = (pu.t + dt * pu.speed) % 1; var tt = pu.dir > 0 ? pu.t : 1 - pu.t;
        pu.spr.position.set(P.ax + (P.bx - P.ax) * tt, P.ay + (P.by - P.ay) * tt + 0.25, P.az + (P.bz - P.az) * tt);
      }
      sparks.update(dt); crashFx.update(dt);
      /* paint flashes warm for a moment after a hit */
      if (carFlash > 0) { carFlash = Math.max(0, carFlash - dt * 2.4); car.userData.paint.emissive.setRGB(carFlash * 0.9, carFlash * 0.32, carFlash * 0.22); }
      tourTick(dt);
      if (mode === '3d') { updateCamera(dt, false); updateHud(); drawMinimap(); sfx.engine(v, lastThrottle, true); }
      else { orbitCamera(clockT); sfx.engine(0, 0, false); }
      var i = 0;
      for (var id in nodes) {
        var n = nodes[id], sc = 1 + 0.08 * Math.sin(clockT * 2 + i++ * 0.8);
        n.ring.scale.set(sc, sc, 1);
        n.glow = Math.max(0, n.glow - dt * 1.5);
        n.light.intensity = 1.4 + n.glow * 2.5;
      }
      bounce.ring.material.opacity = 0.5 + 0.3 * Math.sin(clockT * 6);
    }

    if (/[?&]debug\b/.test(location.search)) {
      window.__board = {
        chassis: chassis, vehicle: vehicle, bots: bots, blocks: blocks, nodes: nodes, keys: keys, joy: joy,
        tick: function (n) { for (var i = 0; i < n; i++) update(1 / 60); },
        ap: function () { return ap; }, apStart: apStart, teleportTo: teleportTo, placeCar: placeCar, speed: carSpeed, heading: carHeading,
        render: function () { renderer.render(scene, camera); }, camera: camera, renderer: renderer, crashFx: crashFx,
      };
    }

    placeCar(SPAWN.x, 1.4, SPAWN.z, SPAWN.heading);

    return {
      start: function () { if (running) return; running = true; clock.start(); rafId = requestAnimationFrame(frame); sfx.resume(); },
      stop: function () { running = false; cancelAnimationFrame(rafId); clock.stop(); clearKeys(); apCancel(); sfx.suspend(); },
      enterDrive: function () { onResize(); updateCamera(0, true); canvas.focus({ preventScroll: true }); },
      unlockAudio: function () { if (sfx.isOn()) sfx.init(); },
      closePanel: closePanel,
      currentPanel: function () { return panelId; },
      action: function (a) {
        if (a === 'tour') startTour();
        else if (a === 'sound') { sfx.init(); toggleSound(); }
        else if (a === 'reset') resetCar();
      }
    };
  }
})();
