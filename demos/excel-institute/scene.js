// Hero scene: a 3D keyboard that types course names, then bursts apart on scroll.
import * as THREE from './assets/three/three.module.js';
import { RoomEnvironment } from './assets/three/addons/environments/RoomEnvironment.js';

const ROWS = [
  [['`',1],['1',1],['2',1],['3',1],['4',1],['5',1],['6',1],['7',1],['8',1],['9',1],['0',1],['-',1],['=',1],['Backspace',2]],
  [['Tab',1.5],['Q',1],['W',1],['E',1],['R',1],['T',1],['Y',1],['U',1],['I',1],['O',1],['P',1],['[',1],[']',1],['\\',1.5]],
  [['Caps',1.75],['A',1],['S',1],['D',1],['F',1],['G',1],['H',1],['J',1],['K',1],['L',1],[';',1],["'",1],['Enter',2.25]],
  [['Shift',2.25],['Z',1],['X',1],['C',1],['V',1],['B',1],['N',1],['M',1],[',',1],['.',1],['/',1],['Shift',2.75]],
  [['Ctrl',1.25],['Win',1.25],['Alt',1.25],['Space',6.25],['Alt',1.25],['Fn',1.25],['Menu',1.25],['Ctrl',1.25]],
];
const BRAND = new Set(['E','X','C','L']);
const WORDS = ['ccc', 'dca', 'tally', 'autocad', 'dtp', 'hardware', 'excel'];

function roundedRect(w, d, r) {
  const s = new THREE.Shape();
  const x = -w / 2, y = -d / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + d - r); s.quadraticCurveTo(x + w, y + d, x + w - r, y + d);
  s.lineTo(x + r, y + d); s.quadraticCurveTo(x, y + d, x, y + d - r);
  s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
  return s;
}
const geoCache = new Map();
function capGeo(w) {
  if (geoCache.has(w)) return geoCache.get(w);
  const g = new THREE.ExtrudeGeometry(roundedRect(w - 0.2, 0.8, 0.12), {
    depth: 0.3, bevelEnabled: true, bevelThickness: 0.07, bevelSize: 0.05, bevelSegments: 3, curveSegments: 6,
  });
  g.rotateX(-Math.PI / 2); // extrude along +y
  g.computeVertexNormals();
  geoCache.set(w, g);
  return g;
}

function labelTexture(label, w, kind) {
  const H = 128, W = Math.round(128 * w);
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d');
  const ink = kind === 'gold' ? '#1a1206' : kind === 'brand' ? '#ffffff' : '#d7dbe3';
  x.fillStyle = ink;
  if (label === 'Space') {
    x.font = '500 30px "JetBrains Mono", monospace'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.globalAlpha = .55; x.fillText('EXCEL INSTITUTE · NAINI', W / 2, H / 2);
  } else if (label.length === 1) {
    x.font = '600 58px "JetBrains Mono", monospace'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillText(label, W / 2, H / 2 + 2);
  } else {
    x.font = '500 30px "JetBrains Mono", monospace'; x.textAlign = 'left'; x.textBaseline = 'alphabetic';
    x.globalAlpha = .85; x.fillText(label, 22, H - 26);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

export async function initHero(canvas, opts = {}) {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const small = matchMedia('(max-width: 767px)').matches;
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: !small, alpha: true, powerPreference: 'high-performance' });
  } catch (e) { return null; }
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, small ? 1.5 : 1.75));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(renderer), 0.04).texture;
  scene.fog = new THREE.Fog(0x0a0b0f, 22, 40);

  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100);
  camera.position.set(0, 11.5, 15);
  camera.lookAt(0, 0, 0);

  // lights
  scene.add(new THREE.AmbientLight(0x404660, 0.5));
  const key = new THREE.DirectionalLight(0xfff1dc, 2.2); key.position.set(-6, 12, 6); scene.add(key);
  const rim = new THREE.PointLight(0xe0313f, 60, 30, 1.6); rim.position.set(7, 3, -5); scene.add(rim);
  const fill = new THREE.PointLight(0x4f7dff, 25, 30, 1.8); fill.position.set(-8, 2, 6); scene.add(fill);

  if (document.fonts && document.fonts.load) {
    try { await Promise.race([document.fonts.load('600 58px "JetBrains Mono"'), new Promise(r => setTimeout(r, 1200))]); } catch (e) {}
  }

  // keyboard
  const board = new THREE.Group();
  const tilt = new THREE.Group();
  tilt.add(board); scene.add(tilt);
  const totalW = 15, rowsN = ROWS.length;
  const caseGeo = new THREE.ExtrudeGeometry(roundedRect(totalW + 0.7, rowsN + 0.7, 0.45), { depth: 0.35, bevelEnabled: true, bevelThickness: 0.12, bevelSize: 0.12, bevelSegments: 4, curveSegments: 10 });
  caseGeo.rotateX(-Math.PI / 2);
  const caseMat = new THREE.MeshStandardMaterial({ color: 0x23262f, metalness: 0.85, roughness: 0.32 });
  const caseMesh = new THREE.Mesh(caseGeo, caseMat); caseMesh.position.y = -0.48; board.add(caseMesh);

  // under-glow
  const gc = document.createElement('canvas'); gc.width = gc.height = 256;
  const gx = gc.getContext('2d'); const gr = gx.createRadialGradient(128, 128, 0, 128, 128, 128);
  gr.addColorStop(0, 'rgba(224,49,63,0.9)'); gr.addColorStop(.45, 'rgba(224,49,63,0.25)'); gr.addColorStop(1, 'rgba(224,49,63,0)');
  gx.fillStyle = gr; gx.fillRect(0, 0, 256, 256);
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(totalW * 1.7, rowsN * 2.6), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(gc), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: .55 }));
  glow.rotation.x = -Math.PI / 2; glow.position.y = -0.7; board.add(glow);

  const keys = []; const byId = new Map();
  ROWS.forEach((row, ri) => {
    let x = -totalW / 2;
    row.forEach(([label, w]) => {
      const kind = BRAND.has(label) ? 'brand' : label === 'Enter' ? 'gold' : 'base';
      const color = kind === 'brand' ? 0xb3202a : kind === 'gold' ? 0xf2b544 : 0x1b1e27;
      const mat = new THREE.MeshStandardMaterial({ color, metalness: kind === 'gold' ? .35 : .08, roughness: kind === 'base' ? .55 : .4, emissive: 0xf2b544, emissiveIntensity: 0 });
      const cap = new THREE.Mesh(capGeo(w), mat);
      const lab = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.32, 0.68), new THREE.MeshBasicMaterial({ map: labelTexture(label, w - 0.32, kind), transparent: true, depthWrite: false, toneMapped: false }));
      lab.rotation.x = -Math.PI / 2; lab.position.y = 0.38;
      const k = new THREE.Group(); k.add(cap); k.add(lab);
      const cx = x + w / 2, cz = ri - (rowsN - 1) / 2;
      k.position.set(cx, 0, cz);
      board.add(k);
      // random burst direction for the scroll explode
      const dir = new THREE.Vector3((cx / totalW) * 2 + (Math.random() - .5) * 1.4, 1.2 + Math.random() * 2.2, 0.6 + Math.random() * 1.6);
      const rot = new THREE.Vector3((Math.random() - .5) * 6, (Math.random() - .5) * 6, (Math.random() - .5) * 6);
      const o = { k, cap, lab, mat, base: k.position.clone(), dir, rot, press: 0, label };
      keys.push(o);
      const id = label === 'Space' ? ' ' : label.length === 1 ? label.toLowerCase() : label.toLowerCase();
      if (!byId.has(id)) byId.set(id, o);
      x += w;
    });
  });
  board.rotation.x = 0.05;

  // dust
  const N = small ? 160 : 360; const pos = new Float32Array(N * 3); const spd = new Float32Array(N);
  for (let i = 0; i < N; i++) { pos[i * 3] = (Math.random() - .5) * 34; pos[i * 3 + 1] = Math.random() * 12 - 3; pos[i * 3 + 2] = (Math.random() - .5) * 22; spd[i] = .1 + Math.random() * .3; }
  const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const dust = new THREE.Points(dg, new THREE.PointsMaterial({ color: 0xf2c879, size: 0.05, transparent: true, opacity: .55, depthWrite: false, blending: THREE.AdditiveBlending }));
  scene.add(dust);

  // layout: the keyboard sits right of the words on wide screens, under them on phones
  let W = 0, H = 0, layout = 'wide';
  function resize() {
    W = canvas.clientWidth; H = canvas.clientHeight;
    renderer.setSize(W, H, false);
    camera.aspect = W / H;
    if (W / H > 1.15) {
      layout = 'wide';
      const s = Math.min(1, (W / H) / 1.6);
      camera.fov = 33 / s; camera.setViewOffset(W, H, -W * 0.3, -H * 0.04, W, H);
    } else {
      layout = 'tall';
      camera.fov = W / H < .7 ? 54 : 42; camera.setViewOffset(W, H, 0, -H * (W / H < .7 ? 0.17 : 0.24), W, H);
    }
    camera.updateProjectionMatrix();
  }
  resize();
  addEventListener('resize', resize);

  // pointer parallax
  const ptr = { x: 0, y: 0, tx: 0, ty: 0 };
  addEventListener('pointermove', e => { ptr.tx = (e.clientX / innerWidth - .5) * 2; ptr.ty = (e.clientY / innerHeight - .5) * 2; }, { passive: true });

  // typing machine
  let typed = '', wi = 0, ci = 0, phase = 'type', wait = 1.2;
  function press(id) { const k = byId.get(id); if (k) k.press = 1; }
  function step(dt) {
    if (userText) { userText = ''; typed = ''; ci = 0; phase = 'type'; wait = .4; wi = (wi + 1) % WORDS.length; opts.onType && opts.onType(''); }
    wait -= dt; if (wait > 0) return;
    const w = WORDS[wi];
    if (phase === 'type') {
      if (ci < w.length) { press(w[ci]); typed += w[ci]; ci++; wait = .11 + Math.random() * .12; }
      else { press('enter'); phase = 'hold'; wait = 1.6; opts.onEnter && opts.onEnter(w); }
    } else if (phase === 'hold') { phase = 'erase'; wait = 0; }
    else if (phase === 'erase') {
      if (typed.length) { press('backspace'); typed = typed.slice(0, -1); wait = .05; }
      else { wi = (wi + 1) % WORDS.length; ci = 0; phase = 'type'; wait = .35; }
    }
    opts.onType && opts.onType(typed);
  }

  // the visitor can type on their own keyboard: the 3D keys follow
  let userUntil = 0, userText = '';
  addEventListener('keydown', e => {
    const tag = (e.target && e.target.tagName) || '';
    if (/INPUT|SELECT|TEXTAREA/.test(tag) || e.metaKey || e.ctrlKey || e.altKey) return;
    if (progress > .6) return;
    const k = e.key;
    let id = null;
    if (k.length === 1) id = k === ' ' ? ' ' : k.toLowerCase();
    else if (k === 'Enter') id = 'enter'; else if (k === 'Backspace') id = 'backspace';
    else if (k === 'Shift') id = 'shift'; else if (k === 'Tab') return; else if (k === 'CapsLock') id = 'caps';
    if (!id || !byId.has(id)) return;
    press(id);
    if (performance.now() > userUntil) userText = '';
    userUntil = performance.now() + 3500;
    if (id === 'backspace') userText = userText.slice(0, -1);
    else if (id === 'enter') userText = '';
    else if (id.length === 1) userText = (userText + id).slice(-18);
    opts.onType && opts.onType(userText);
    if (id === ' ') e.preventDefault();
  });

  let progress = 0, visible = true, last = performance.now(), t = 0;
  const api = {
    setProgress(p) { progress = Math.max(0, Math.min(1, p)); },
    setVisible(v) { visible = v; if (v) { last = performance.now(); } },
  };

  function frame(now) {
    requestAnimationFrame(frame);
    if (!visible) return;
    const dt = Math.min(.05, (now - last) / 1000); last = now; t += dt;
    if (!reduce && now > userUntil) step(dt);
    ptr.x += (ptr.tx - ptr.x) * .05; ptr.y += (ptr.ty - ptr.y) * .05;
    const p = progress, e = p * p * (3 - 2 * p);
    tilt.rotation.set(-0.12 + ptr.y * .06 - e * .5, -0.38 + ptr.x * .12 + e * .6, 0.02 - ptr.x * .02);
    tilt.position.set(0, (reduce ? 0 : Math.sin(t * .7) * .12) + e * 1.5, e * 2.5);
    for (const k of keys) {
      k.press = Math.max(0, k.press - dt * 4.5);
      const pr = Math.sin(Math.min(1, k.press) * Math.PI * .5);
      const ex = Math.pow(e, 1.4) * 7;
      k.k.position.set(k.base.x + k.dir.x * ex, k.base.y - pr * .2 + k.dir.y * ex, k.base.z + k.dir.z * ex);
      k.k.rotation.set(k.rot.x * e, k.rot.y * e, k.rot.z * e);
      k.mat.emissiveIntensity = pr * 1.4;
    }
    glow.material.opacity = .55 * (1 - e) + (keys.some(k => k.press > .5) ? .1 : 0);
    const pa = dg.attributes.position.array;
    for (let i = 0; i < N; i++) { pa[i * 3 + 1] += spd[i] * dt * .4; if (pa[i * 3 + 1] > 9) pa[i * 3 + 1] = -3; }
    dg.attributes.position.needsUpdate = true;
    dust.rotation.y = t * .02;
    rim.intensity = 55 + Math.sin(t * 1.3) * 10;
    renderer.render(scene, camera);
  }
  requestAnimationFrame(frame);
  return api;
}
