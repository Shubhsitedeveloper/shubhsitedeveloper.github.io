// Shree Laxmi Security & Facility Services: "One Night on Duty" scene.
// A housing society at night. A car comes to the gate, the guard checks it in, walks his rounds
// past QR checkpoints, the windows go dark one by one, the torch sweeps the compound,
// and at sunrise the day guard takes over. Everything is procedural (no model files).
// Public: setProgress(p) with p in 0..1, setActive(bool), setPointer(x, y), state().
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = (t) => t * t * (3 - 2 * t);
const seg = (p, a, b) => smooth(clamp((p - a) / (b - a)));
const lerp = (a, b, t) => a + (b - a) * t;
const V = (x, y, z) => new THREE.Vector3(x, y, z);

// seeded random so every visit looks the same
let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

// Clock: p 0 = 8:00 PM, p 1 = 8:00 AM next day (hours as 20..32)
export const hourAt = (p) => 20 + 12 * p;

export function createScene(canvas, opts = {}) {
  const small = opts.small ?? (Math.min(innerWidth, innerHeight) < 700);
  const snap = !!opts.snap;

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !small, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, small ? 1.35 : 1.6));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = !small;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  const fogNight = new THREE.Color(0x0b1220), fogDawn = new THREE.Color(0xb98a78);
  scene.fog = new THREE.FogExp2(0x0b1220, 0.0085);
  const camera = new THREE.PerspectiveCamera(small ? 52 : 36, 1, 0.3, 900);

  // ---------------------------------------------------------------- sky
  const skyU = {
    uTop: { value: new THREE.Color() }, uHor: { value: new THREE.Color() },
    uSunDir: { value: V(0.75, 0.05, -0.65).normalize() }, uSun: { value: 0 },
  };
  const sky = new THREE.Mesh(new THREE.SphereGeometry(500, 32, 16), new THREE.ShaderMaterial({
    uniforms: skyU, side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: `uniform vec3 uTop; uniform vec3 uHor; uniform vec3 uSunDir; uniform float uSun; varying vec3 vDir;
      void main(){ float h = clamp(vDir.y, -0.1, 1.); vec3 c = mix(uHor, uTop, pow(max(h,0.), 0.55));
        float d = max(dot(normalize(vDir), uSunDir), 0.);
        c += vec3(1.0,0.55,0.25) * pow(d, 6.) * 0.55 * uSun + vec3(1.,0.8,0.55) * pow(d, 120.) * 2.5 * uSun;
        gl_FragColor = vec4(c,1.); }`,
  }));
  scene.add(sky);
  const skyNightTop = new THREE.Color(0x03050b), skyNightHor = new THREE.Color(0x14203a);
  const skyDawnTop = new THREE.Color(0x3d5c8f), skyDawnHor = new THREE.Color(0xffb27a);

  // stars
  const starGeo = new THREE.BufferGeometry();
  { const a = []; for (let i = 0; i < 900; i++) { const th = rnd() * Math.PI * 2, ph = Math.acos(rnd() * 0.85 + 0.12); a.push(Math.cos(th) * Math.sin(ph) * 450, Math.cos(ph) * 450, Math.sin(th) * Math.sin(ph) * 450); } starGeo.setAttribute('position', new THREE.Float32BufferAttribute(a, 3)); }
  const starMat = new THREE.PointsMaterial({ color: 0xcfd8ff, size: small ? 1.6 : 1.3, sizeAttenuation: false, transparent: true, fog: false, depthWrite: false });
  scene.add(new THREE.Points(starGeo, starMat));

  // moon
  function glowTex(inner = 'rgba(255,255,255,1)', outer = 'rgba(255,255,255,0)') {
    const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
    const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, inner); gr.addColorStop(0.25, inner.replace(/[\d.]+\)$/, '0.55)')); gr.addColorStop(1, outer);
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  }
  const glow = glowTex();
  const moon = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: 0xdfe6ff, fog: false, depthWrite: false, transparent: true }));
  moon.position.set(-170, 210, -300); moon.scale.setScalar(70); scene.add(moon);
  const moonDisc = new THREE.Mesh(new THREE.CircleGeometry(9, 32), new THREE.MeshBasicMaterial({ color: 0xf2f4ff, fog: false, transparent: true }));
  moonDisc.position.copy(moon.position); moonDisc.lookAt(0, 0, 0); scene.add(moonDisc);

  // ---------------------------------------------------------------- lights
  const hemi = new THREE.HemisphereLight(0x2b3a5e, 0x0b0b0d, 0.5); scene.add(hemi);
  const moonL = new THREE.DirectionalLight(0x9db2ff, 0.7);
  moonL.position.set(-40, 70, 30);
  if (!small) { moonL.castShadow = true; moonL.shadow.mapSize.set(1024, 1024); Object.assign(moonL.shadow.camera, { left: -45, right: 45, top: 45, bottom: -45, near: 1, far: 200 }); moonL.shadow.bias = -0.0015; }
  scene.add(moonL);
  const sunL = new THREE.DirectionalLight(0xffa86a, 0); sunL.position.set(80, 18, -20); scene.add(sunL);

  // ---------------------------------------------------------------- materials
  const M = {
    asphalt: new THREE.MeshStandardMaterial({ color: 0x1b1d21, roughness: 0.92 }),
    ground: new THREE.MeshStandardMaterial({ color: 0x2a2b2a, roughness: 1 }),
    paver: new THREE.MeshStandardMaterial({ color: 0x4a4744, roughness: 0.95 }),
    wall: new THREE.MeshStandardMaterial({ color: 0xb9b2a6, roughness: 0.95 }),
    wallCap: new THREE.MeshStandardMaterial({ color: 0x8f2f2a, roughness: 0.8 }),
    bldg: new THREE.MeshStandardMaterial({ color: 0xd8d0c2, roughness: 0.9 }),
    bldgTrim: new THREE.MeshStandardMaterial({ color: 0x9a5b3c, roughness: 0.85 }),
    slab: new THREE.MeshStandardMaterial({ color: 0xe6e0d6, roughness: 0.85 }),
    rail: new THREE.MeshStandardMaterial({ color: 0x2b2f36, roughness: 0.5, metalness: 0.6 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x15171b, roughness: 0.7 }),
    pole: new THREE.MeshStandardMaterial({ color: 0x3a3e44, roughness: 0.6, metalness: 0.5 }),
    leaf: new THREE.MeshStandardMaterial({ color: 0x1f3a22, roughness: 1, flatShading: true }),
    trunk: new THREE.MeshStandardMaterial({ color: 0x3b2a1e, roughness: 1 }),
    uniform: new THREE.MeshStandardMaterial({ color: 0x1d2a4a, roughness: 0.75 }),
    trouser: new THREE.MeshStandardMaterial({ color: 0x151b2c, roughness: 0.8 }),
    skin: new THREE.MeshStandardMaterial({ color: 0x8a5a3c, roughness: 0.7 }),
    boot: new THREE.MeshStandardMaterial({ color: 0x0c0c0d, roughness: 0.4 }),
    cap: new THREE.MeshStandardMaterial({ color: 0x141c33, roughness: 0.6 }),
    belt: new THREE.MeshStandardMaterial({ color: 0x2a1d12, roughness: 0.5 }),
  };
  const glowMat = (c, k = 1) => new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), toneMapped: false });

  // ---------------------------------------------------------------- ground, road, compound
  const groundG = new THREE.Mesh(new THREE.PlaneGeometry(600, 600), M.ground); groundG.rotation.x = -Math.PI / 2; groundG.receiveShadow = true; scene.add(groundG);
  const road = new THREE.Mesh(new THREE.PlaneGeometry(400, 9), M.asphalt); road.rotation.x = -Math.PI / 2; road.position.set(0, 0.02, 19.5); road.receiveShadow = true; scene.add(road);
  { // lane dashes
    const g = new THREE.PlaneGeometry(2.4, 0.16); const m = new THREE.MeshStandardMaterial({ color: 0xbfb9a8, roughness: 0.8 });
    const im = new THREE.InstancedMesh(g, m, 60); const o = new THREE.Object3D();
    for (let i = 0; i < 60; i++) { o.position.set(-150 + i * 5, 0.03, 19.5); o.rotation.set(-Math.PI / 2, 0, 0); o.updateMatrix(); im.setMatrixAt(i, o.matrix); }
    scene.add(im);
  }
  const plot = new THREE.Mesh(new THREE.PlaneGeometry(42, 31), M.paver); plot.rotation.x = -Math.PI / 2; plot.position.set(0, 0.03, -1.5); plot.receiveShadow = true; scene.add(plot);
  { // driveway
    const d = new THREE.Mesh(new THREE.PlaneGeometry(7.5, 13), M.asphalt); d.rotation.x = -Math.PI / 2; d.position.set(7.4, 0.04, 9); d.receiveShadow = true; scene.add(d);
  }
  // compound wall: x -21..21, z -17..14, gate gap x 3.8..11.2 at front
  const WALL_H = 2.1;
  function wallSeg(x1, z1, x2, z2) {
    const len = Math.hypot(x2 - x1, z2 - z1);
    const w = new THREE.Mesh(new THREE.BoxGeometry(len, WALL_H, 0.32), M.wall);
    w.position.set((x1 + x2) / 2, WALL_H / 2, (z1 + z2) / 2); w.rotation.y = -Math.atan2(z2 - z1, x2 - x1);
    w.castShadow = true; w.receiveShadow = true; scene.add(w);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(len + 0.1, 0.14, 0.46), M.wallCap);
    cap.position.set(w.position.x, WALL_H + 0.07, w.position.z); cap.rotation.y = w.rotation.y; scene.add(cap);
  }
  wallSeg(-21, 14, 3.4, 14); wallSeg(11.6, 14, 21, 14); wallSeg(21, 14, 21, -17); wallSeg(21, -17, -21, -17); wallSeg(-21, -17, -21, 14);
  // gate pillars with lamps
  const pillarLamps = [];
  for (const x of [3.2, 11.8]) {
    const p = new THREE.Mesh(new THREE.BoxGeometry(0.9, 2.8, 0.9), M.wall); p.position.set(x, 1.4, 14); p.castShadow = true; scene.add(p);
    const c = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.18, 1.1), M.wallCap); c.position.set(x, 2.9, 14); scene.add(c);
    const l = new THREE.Mesh(new THREE.SphereGeometry(0.26, 16, 12), glowMat(0xffd59a, 3)); l.position.set(x, 3.25, 14); scene.add(l); pillarLamps.push(l);
  }
  // ---------------------------------------------------------------- canvas textures
  function textTex(lines, w = 512, h = 128, bg = '#0d1a33', fg = '#ffd58a', font = '700 64px Archivo, Arial, sans-serif') {
    const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d');
    g.fillStyle = bg; g.fillRect(0, 0, w, h); g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = font;
    const n = lines.length; lines.forEach((t, i) => g.fillText(t, w / 2, h * (i + 0.5) / n + 2));
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
  }
  function stripeTex() {
    const c = document.createElement('canvas'); c.width = 256; c.height = 16; const g = c.getContext('2d');
    for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? '#f2efe8' : '#c8221c'; g.fillRect(i * 32, 0, 32, 16); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  }

  // ---------------------------------------------------------------- guard cabin
  const cabin = new THREE.Group(); cabin.position.set(14.6, 0, 11.2); scene.add(cabin);
  {
    const body = new THREE.Mesh(new THREE.BoxGeometry(2.6, 2.6, 2.4), new THREE.MeshStandardMaterial({ color: 0xe9e3d6, roughness: 0.8 }));
    body.position.y = 1.3; body.castShadow = true; body.receiveShadow = true; cabin.add(body);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.22, 3.0), M.wallCap); roof.position.y = 2.72; roof.castShadow = true; cabin.add(roof);
    const win = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 0.9), glowMat(0xffd9a0, 1.35)); win.position.set(-1.305, 1.65, 0); win.rotation.y = -Math.PI / 2; cabin.add(win);
    const win2 = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.9), glowMat(0xffd9a0, 1.35)); win2.position.set(0, 1.65, 1.205); cabin.add(win2);
    const door = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 2.0), M.dark); door.position.set(-0.3, 1.0, -1.205); door.rotation.y = Math.PI; cabin.add(door);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 0.5), new THREE.MeshBasicMaterial({ map: textTex(['SECURITY'], 512, 112, '#0d1a33', '#ffd58a', '800 76px Archivo, Arial, sans-serif'), toneMapped: false }));
    sign.position.set(0, 2.36, 1.215); cabin.add(sign);
    const sign2 = sign.clone(); sign2.position.set(-1.315, 2.36, 0); sign2.rotation.y = -Math.PI / 2; cabin.add(sign2);
    const lamp = new THREE.PointLight(0xffc98a, 14, 9, 2); lamp.position.set(-1.8, 2.4, 0); cabin.add(lamp);
    // register desk visible through window
    const desk = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.1, 0.6), M.trunk); desk.position.set(-0.6, 1.05, 0); cabin.add(desk);
  }

  // ---------------------------------------------------------------- boom barrier
  const barrier = new THREE.Group(); barrier.position.set(11.9, 0, 15.1); scene.add(barrier);
  const barrierArm = new THREE.Group(); barrierArm.position.y = 1.05; barrier.add(barrierArm);
  {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.55, 1.15, 0.45), new THREE.MeshStandardMaterial({ color: 0xd8b22a, roughness: 0.5 })); post.position.y = 0.575; post.castShadow = true; barrier.add(post);
    const st = stripeTex(); st.wrapS = THREE.RepeatWrapping; st.repeat.set(2, 1);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(7.6, 0.12, 0.12), new THREE.MeshStandardMaterial({ map: st, roughness: 0.5 })); arm.position.x = -3.8; arm.castShadow = true; barrierArm.add(arm);
    const tipLamp = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 8), glowMat(0xff3b2f, 4)); tipLamp.position.set(-7.55, 0.1, 0); barrierArm.add(tipLamp);
  }

  // ---------------------------------------------------------------- the building (stilt parking + 8 floors)
  const B = { x: 0, z: -3.5, w: 19, d: 11, stilt: 3.2, fh: 3.0, floors: 8 };
  const bTop = B.stilt + B.fh * B.floors;
  const bldg = new THREE.Group(); scene.add(bldg);
  {
    const body = new THREE.Mesh(new THREE.BoxGeometry(B.w, B.fh * B.floors, B.d), M.bldg);
    body.position.set(B.x, B.stilt + (B.fh * B.floors) / 2, B.z); body.castShadow = true; body.receiveShadow = true; bldg.add(body);
    // stilt columns
    const colG = new THREE.BoxGeometry(0.6, B.stilt, 0.6);
    const cols = new THREE.InstancedMesh(colG, M.slab, 20); const o = new THREE.Object3D(); let k = 0;
    for (let i = 0; i < 5; i++) for (let j = 0; j < 4; j++) { o.position.set(B.x - B.w / 2 + 0.4 + i * (B.w - 0.8) / 4, B.stilt / 2, B.z - B.d / 2 + 0.4 + j * (B.d - 0.8) / 3); o.updateMatrix(); cols.setMatrixAt(k++, o.matrix); }
    cols.castShadow = true; bldg.add(cols);
    const ceil = new THREE.Mesh(new THREE.BoxGeometry(B.w, 0.3, B.d), M.slab); ceil.position.set(B.x, B.stilt - 0.15, B.z); bldg.add(ceil);
    // stilt tube lights
    for (let i = 0; i < 4; i++) {
      const t = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.06, 0.12), glowMat(0xdff3ff, 3)); t.position.set(B.x - 6 + i * 4, B.stilt - 0.34, B.z + 2); bldg.add(t);
    }
    const stiltL = new THREE.PointLight(0xd8ecff, 40, 16, 2); stiltL.position.set(B.x, B.stilt - 0.6, B.z + 1.5); bldg.add(stiltL);
    // lift + stair core in stilt
    const core = new THREE.Mesh(new THREE.BoxGeometry(4, B.stilt, 3), M.bldg); core.position.set(B.x - 1, B.stilt / 2, B.z - 2.5); bldg.add(core);
    const lobby = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 2.3), glowMat(0xffe2b0, 1.2)); lobby.position.set(B.x - 1, 1.15, B.z - 0.99); bldg.add(lobby);
    // floor slabs / balconies on the front and back
    for (let f = 1; f <= B.floors; f++) {
      const y = B.stilt + f * B.fh - 0.12;
      for (const s of [1, -1]) {
        const sl = new THREE.Mesh(new THREE.BoxGeometry(B.w + 0.4, 0.22, 1.3), M.slab); sl.position.set(B.x, y - B.fh + 0.12, B.z + s * (B.d / 2 + 0.6)); sl.castShadow = true; sl.receiveShadow = true; bldg.add(sl);
        const rl = new THREE.Mesh(new THREE.BoxGeometry(B.w + 0.4, 0.9, 0.06), new THREE.MeshStandardMaterial({ color: 0x8aa0b8, roughness: 0.2, metalness: 0.1, transparent: true, opacity: 0.35 }));
        rl.position.set(B.x, y - B.fh + 0.12 + 0.55, B.z + s * (B.d / 2 + 1.22)); bldg.add(rl);
        const top = new THREE.Mesh(new THREE.BoxGeometry(B.w + 0.4, 0.06, 0.08), M.rail); top.position.set(B.x, rl.position.y + 0.47, rl.position.z); bldg.add(top);
      }
    }
    // vertical trim fins
    for (const x of [-B.w / 2 + 0.1, -2.6, 2.6, B.w / 2 - 0.1]) {
      for (const s of [1, -1]) {
        const fin = new THREE.Mesh(new THREE.BoxGeometry(0.5, B.fh * B.floors + 1.2, 1.4), M.bldgTrim); fin.position.set(B.x + x, B.stilt + (B.fh * B.floors) / 2 + 0.3, B.z + s * (B.d / 2 + 0.62)); fin.castShadow = true; bldg.add(fin);
      }
    }
    // terrace: parapet, water tank, lift room
    const par = new THREE.Mesh(new THREE.BoxGeometry(B.w + 0.4, 1.0, B.d + 0.4), M.slab); par.position.set(B.x, bTop + 0.5, B.z); bldg.add(par);
    const lr = new THREE.Mesh(new THREE.BoxGeometry(4.2, 3.2, 3.4), M.bldg); lr.position.set(B.x - 1, bTop + 1.6, B.z - 2.2); lr.castShadow = true; bldg.add(lr);
    const tank = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 1.6, 20), new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.6 })); tank.position.set(B.x + 5, bTop + 1.8, B.z - 1); bldg.add(tank);
    const tank2 = tank.clone(); tank2.position.x = B.x + 7.6; bldg.add(tank2);
    // aviation-style red lamp on lift room
    const red = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 8), glowMat(0xff2a1f, 5)); red.position.set(B.x - 1, bTop + 3.4, B.z - 2.2); bldg.add(red); bldg.userData.red = red;
    // building name board (generic demo society)
    const nb = new THREE.Mesh(new THREE.PlaneGeometry(6, 0.9), new THREE.MeshBasicMaterial({ map: textTex(['SAI KRUPA CHS'], 768, 112, '#1b1d22', '#f1e7d0', '700 70px Archivo, Arial, sans-serif'), toneMapped: false }));
    nb.position.set(B.x + 4, B.stilt + 0.65, B.z + B.d / 2 + 0.01); bldg.add(nb);
  }

  // rooftop searchlight: a slow sweep across the night sky
  const search = new THREE.Group(); search.position.set(B.x + 6.5, bTop + 1.0, B.z + 3.2); scene.add(search);
  {
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.45, 0.9, 12), M.pole); base.position.y = 0.45; search.add(base);
  }
  const searchHead = new THREE.Group(); searchHead.position.y = 1.1; search.add(searchHead);
  {
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.36, 0.7, 16), M.pole); drum.rotation.x = Math.PI / 2; searchHead.add(drum);
    const lensS = new THREE.Mesh(new THREE.CircleGeometry(0.38, 20), glowMat(0xfff4dc, 6)); lensS.position.z = -0.36; lensS.rotation.y = Math.PI; searchHead.add(lensS); searchHead.userData.lens = lensS;
    const sg = new THREE.CylinderGeometry(0.4, 7.5, 90, 32, 1, true); sg.translate(0, -45, 0); sg.rotateX(-Math.PI / 2);
    const sm = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
      uniforms: { uA: { value: 0.0 } },
      vertexShader: `varying vec2 vUv; varying vec3 vN; varying vec3 vV; void main(){ vUv = uv; vN = normalize(normalMatrix*normal); vec4 mv = modelViewMatrix*vec4(position,1.); vV = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }`,
      fragmentShader: `uniform float uA; varying vec2 vUv; varying vec3 vN; varying vec3 vV; void main(){ float along = pow(vUv.y, 2.2); float edge = pow(abs(dot(vN, vV)), 2.0); gl_FragColor = vec4(vec3(0.85,0.9,1.0), along * edge * uA); }`,
    });
    const sb = new THREE.Mesh(sg, sm); sb.position.z = -0.4; searchHead.add(sb); searchHead.userData.beam = sb;
  }

  // windows (instanced, each with its own lights-off time)
  const winGeo = new THREE.PlaneGeometry(1.5, 1.55);
  const winMat = new THREE.MeshBasicMaterial({ toneMapped: false });
  const wins = [];
  {
    const o = new THREE.Object3D();
    const faces = [
      { n: 8, w: B.w, z: B.z + B.d / 2 + 0.01, ry: 0, axis: 'x' },
      { n: 8, w: B.w, z: B.z - B.d / 2 - 0.01, ry: Math.PI, axis: 'x' },
      { n: 4, w: B.d, x: B.x + B.w / 2 + 0.01, ry: Math.PI / 2, axis: 'z' },
      { n: 4, w: B.d, x: B.x - B.w / 2 - 0.01, ry: -Math.PI / 2, axis: 'z' },
    ];
    for (const f of faces) for (let fl = 0; fl < B.floors; fl++) for (let i = 0; i < f.n; i++) {
      const t = (i + 0.5) / f.n - 0.5;
      const y = B.stilt + fl * B.fh + 1.55;
      if (f.axis === 'x') { if (Math.abs(t * f.w) < 0.6) continue; o.position.set(B.x + t * (f.w - 1.2), y, f.z); }
      else o.position.set(f.x, y, B.z + t * (f.w - 1.6));
      o.rotation.set(0, f.ry, 0); o.updateMatrix();
      const r = rnd();
      const empty = r < 0.12;
      const owl = r > 0.93;
      wins.push({ m: o.matrix.clone(), off: empty ? 0 : owl ? 29.2 + rnd() * 0.6 : 22.2 + rnd() * 4.3, wake: rnd() < 0.28 ? 30 + rnd() * 1.6 : 99, tint: 0.75 + rnd() * 0.5, warm: rnd() < 0.75 });
    }
  }
  const winMesh = new THREE.InstancedMesh(winGeo, winMat, wins.length);
  wins.forEach((w, i) => winMesh.setMatrixAt(i, w.m));
  winMesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(wins.length * 3), 3);
  bldg.add(winMesh);
  // stair windows: always on, a column of cool light
  for (let fl = 0; fl < B.floors; fl++) {
    const s = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 1.9), glowMat(0xcfe6ff, 0.9)); s.position.set(B.x, B.stilt + fl * B.fh + 1.6, B.z + B.d / 2 + 0.02); bldg.add(s);
  }
  const cWarm = new THREE.Color(1.05, 0.72, 0.38), cCool = new THREE.Color(0.75, 0.82, 0.95), cOff = new THREE.Color(0.045, 0.055, 0.075), cDawnOff = new THREE.Color(0.35, 0.33, 0.32);
  const tmpC = new THREE.Color();
  let lastWinHour = -1;
  function updateWindows(h, dawn) {
    if (Math.abs(h - lastWinHour) < 0.01 && !snap) return; lastWinHour = h;
    let lit = 0;
    wins.forEach((w, i) => {
      const on = h < w.off || (h > w.wake && h < 32);
      if (on) { tmpC.copy(w.warm ? cWarm : cCool).multiplyScalar(w.tint * (1 - 0.35 * dawn)); lit++; }
      else tmpC.copy(cOff).lerp(cDawnOff, dawn);
      winMesh.setColorAt(i, tmpC);
    });
    winMesh.instanceColor.needsUpdate = true;
    return lit;
  }

  // ---------------------------------------------------------------- neighbouring buildings (skyline)
  function skylineTex(cols, rows) {
    const c = document.createElement('canvas'); c.width = cols * 8; c.height = rows * 10; const g = c.getContext('2d');
    g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height);
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) if (rnd() < 0.32) { g.fillStyle = rnd() < 0.8 ? '#ffcf8a' : '#d6e6ff'; g.fillRect(x * 8 + 2, y * 10 + 3, 4, 5); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.NearestFilter; return t;
  }
  const skyline = [];
  {
    const spots = [[-55, -60, 16, 38], [-28, -70, 14, 52], [8, -75, 20, 44], [40, -62, 15, 34], [65, -48, 14, 46], [-70, -30, 14, 30], [80, -10, 12, 28], [-80, 5, 12, 22], [30, -100, 22, 60], [-40, -105, 18, 48], [70, 40, 16, 26], [-60, 45, 18, 30]];
    for (const [x, z, w, h] of spots) {
      const tex = skylineTex(Math.round(w / 1.6), Math.round(h / 3));
      const mat = new THREE.MeshStandardMaterial({ color: 0x1a1d24, roughness: 0.95, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 1.3 });
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, w * 0.7), mat); m.position.set(x, h / 2, z); scene.add(m); skyline.push(mat);
    }
  }

  // ---------------------------------------------------------------- street lights
  const streetLights = [];
  for (const [x, z, face] of [[-26, 15.6, 1], [-2, 15.6, 1], [22, 15.6, 1], [-17, -12, -1], [17, -12, -1]]) {
    const g = new THREE.Group(); g.position.set(x, 0, z); scene.add(g);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.13, 7, 8), M.pole); pole.position.y = 3.5; g.add(pole);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 1.6), M.pole); arm.position.set(0, 6.95, face * 0.75); g.add(arm);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.14, 0.7), glowMat(0xffb35a, 5)); head.position.set(0, 6.85, face * 1.45); g.add(head);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: 0xffa040, transparent: true, opacity: 0.35, depthWrite: false, blending: THREE.AdditiveBlending }));
    halo.position.copy(head.position); halo.scale.setScalar(4.5); g.add(halo);
    const L = new THREE.PointLight(0xffa451, 150, 24, 1.8); L.position.set(0, 6.5, face * 1.45); g.add(L);
    streetLights.push({ L, head, halo });
  }

  // ---------------------------------------------------------------- trees
  {
    const spots = [[-18.5, 11.5], [-14, 12], [-18.5, -14.5], [18.5, -14.5], [-18.5, -1], [18.6, 1.5], [-9, 12.2], [-25, 24], [12, 26], [36, 24], [-40, 25]];
    for (const [x, z] of spots) {
      const s = 0.8 + rnd() * 0.6; const t = new THREE.Group(); t.position.set(x, 0, z); t.scale.setScalar(s); scene.add(t);
      const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.24, 3, 6), M.trunk); tr.position.y = 1.5; t.add(tr);
      for (let i = 0; i < 4; i++) { const b = new THREE.Mesh(new THREE.IcosahedronGeometry(1.3 + rnd() * 0.6, 0), M.leaf); b.position.set((rnd() - 0.5) * 1.6, 3.4 + rnd() * 1.4, (rnd() - 0.5) * 1.6); b.castShadow = true; t.add(b); }
    }
  }

  // ---------------------------------------------------------------- cars
  function makeCar(color) {
    const g = new THREE.Group();
    const paint = new THREE.MeshStandardMaterial({ color, roughness: 0.35, metalness: 0.55 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.62, 4.3), paint); body.position.y = 0.62; body.castShadow = true; g.add(body);
    const cab = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.55, 2.2), new THREE.MeshStandardMaterial({ color: 0x0e1420, roughness: 0.1, metalness: 0.8 })); cab.position.set(0, 1.2, 0.1); g.add(cab);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.06, 1.9), paint); roof.position.set(0, 1.5, 0.05); g.add(roof);
    const wg = new THREE.CylinderGeometry(0.34, 0.34, 0.24, 14); wg.rotateZ(Math.PI / 2);
    for (const [x, z] of [[0.86, 1.35], [-0.86, 1.35], [0.86, -1.35], [-0.86, -1.35]]) { const w = new THREE.Mesh(wg, M.boot); w.position.set(x, 0.34, z); g.add(w); }
    const tail = glowMat(0xff2a1a, 2.2);
    for (const x of [0.62, -0.62]) { const t = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.12, 0.04), tail); t.position.set(x, 0.78, 2.16); g.add(t); }
    return g;
  }
  // parked under the stilts
  for (const [x, c] of [[-6.5, 0x7a7f86], [-2.5, 0xe7e3da], [-9.8, 0x6b1f22]]) { const pc = makeCar(c); pc.position.set(x, 0, B.z + 1.2); pc.rotation.y = Math.PI; scene.add(pc); }
  // the visitor car
  const car = makeCar(0xf0eee8); scene.add(car);
  const headMat = glowMat(0xfff3d6, 4);
  const heads = [];
  for (const x of [0.6, -0.6]) { const h = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.14, 0.04), headMat); h.position.set(x, 0.76, -2.16); car.add(h); heads.push(h); }
  const beamGeo = new THREE.ConeGeometry(2.4, 14, 24, 1, true); beamGeo.translate(0, -7, 0); beamGeo.rotateX(-Math.PI / 2 + 0.06);
  const beamMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uCol: { value: new THREE.Color(0xfff0d0) }, uA: { value: 0.22 } },
    vertexShader: `varying vec2 vUv; varying vec3 vN; varying vec3 vV; void main(){ vUv = uv; vN = normalize(normalMatrix*normal); vec4 mv = modelViewMatrix*vec4(position,1.); vV = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }`,
    fragmentShader: `uniform vec3 uCol; uniform float uA; varying vec2 vUv; varying vec3 vN; varying vec3 vV; void main(){ float along = pow(vUv.y, 1.6); float edge = pow(abs(dot(vN, vV)), 1.4); gl_FragColor = vec4(uCol, along * edge * uA); }`,
  });
  const carBeam = new THREE.Mesh(beamGeo, beamMat); carBeam.position.set(0, 0.76, -2.2); car.add(carBeam);
  const carSpot = new THREE.SpotLight(0xfff0d6, 0, 30, 0.45, 0.6, 1.5); carSpot.position.set(0, 0.8, -2.2); car.add(carSpot); car.add(carSpot.target); carSpot.target.position.set(0, 0, -12);
  const carIn = new THREE.CatmullRomCurve3([V(60, 0, 21.5), V(22, 0, 21.5), V(12, 0, 21.2), V(8.4, 0, 19.2), V(7.5, 0, 17.2)]);
  const carIn2 = new THREE.CatmullRomCurve3([V(7.5, 0, 17.2), V(7.5, 0, 12), V(6.6, 0, 6.5), V(1.5, 0, B.z + 2.2)]);
  const carTan = new THREE.Vector3();
  function placeCar(curve, t) {
    curve.getPointAt(t, car.position); curve.getTangentAt(Math.min(t, 0.999), carTan);
    car.rotation.y = Math.atan2(-carTan.x, -carTan.z);
  }

  // ---------------------------------------------------------------- guards
  function makeGuard(hasTorch) {
    const g = new THREE.Group();
    const rig = {};
    const hips = new THREE.Group(); hips.position.y = 0.95; g.add(hips);
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.22, 0.5, 4, 10), M.uniform); torso.scale.set(1.15, 1, 0.8); torso.position.y = 0.42; torso.castShadow = true; hips.add(torso);
    const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.255, 0.255, 0.07, 14), M.belt); belt.scale.z = 0.8; belt.position.y = 0.12; hips.add(belt);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.13, 14, 10), M.skin); head.position.y = 0.92; hips.add(head);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.13, 0.07, 14), M.cap); cap.position.set(0, 1.03, 0); hips.add(cap);
    const peak = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.015, 0.08), M.cap); peak.position.set(0, 1.0, -0.13); hips.add(peak);
    const badge = new THREE.Mesh(new THREE.CircleGeometry(0.035, 10), glowMat(0xffd27a, 1.6)); badge.position.set(-0.1, 0.62, -0.185); badge.rotation.y = Math.PI; hips.add(badge);
    // shoulder reflective strip
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.035, 0.38), glowMat(0xc8d6e8, 0.9)); strip.position.y = 0.48; hips.add(strip);
    const limb = (len, r, mat) => { const p = new THREE.Group(); const m = new THREE.Mesh(new THREE.CapsuleGeometry(r, len, 3, 8), mat); m.position.y = -len / 2 - r * 0.3; m.castShadow = true; p.add(m); return p; };
    rig.legL = limb(0.72, 0.085, M.trouser); rig.legL.position.set(0.11, 0.02, 0); hips.add(rig.legL);
    rig.legR = limb(0.72, 0.085, M.trouser); rig.legR.position.set(-0.11, 0.02, 0); hips.add(rig.legR);
    for (const l of [rig.legL, rig.legR]) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.1, 0.26), M.boot); b.position.set(0, -0.9, -0.05); l.add(b); }
    rig.armL = limb(0.55, 0.06, M.uniform); rig.armL.position.set(0.3, 0.72, 0); hips.add(rig.armL);
    rig.armR = limb(0.55, 0.06, M.uniform); rig.armR.position.set(-0.3, 0.72, 0); hips.add(rig.armR);
    // lathi (baton) on the left hand
    const lathi = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 1.0, 6), M.trunk); lathi.position.set(0, -0.72, 0.05); lathi.rotation.x = 0.1; rig.armL.add(lathi);
    // amber ring on the ground so he can be found from above
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.68, 40), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffb547).multiplyScalar(2), transparent: true, opacity: 0.8, toneMapped: false, depthWrite: false }));
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.06; g.add(ring); rig.ring = ring;
    if (hasTorch) {
      const torch = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.035, 0.22, 8), M.pole); torch.rotation.x = Math.PI / 2; torch.position.set(0, -0.62, -0.1); rig.armR.add(torch);
      const lens = new THREE.Mesh(new THREE.CircleGeometry(0.03, 10), glowMat(0xfff6dd, 6)); lens.position.set(0, -0.62, -0.215); lens.rotation.y = Math.PI; rig.armR.add(lens); rig.lens = lens;
      const tg = new THREE.ConeGeometry(1.5, 9, 24, 1, true); tg.translate(0, -4.5, 0); tg.rotateX(-Math.PI / 2);
      const tb = new THREE.Mesh(tg, beamMat.clone()); tb.material.uniforms = { uCol: { value: new THREE.Color(0xfff2cf) }, uA: { value: 0 } };
      const beamPivot = new THREE.Group(); beamPivot.position.set(-0.32, 0.95, -0.25); g.add(beamPivot); beamPivot.add(tb); rig.beam = tb; rig.beamPivot = beamPivot;
      const sp = new THREE.SpotLight(0xfff0cc, 0, 22, 0.34, 0.55, 1.4); beamPivot.add(sp); beamPivot.add(sp.target); sp.target.position.set(0, 0, -6); rig.spot = sp;
    }
    g.userData.rig = rig;
    return g;
  }
  const guard = makeGuard(true); scene.add(guard);
  const relief = makeGuard(false); scene.add(relief); relief.visible = false;
  relief.userData.rig.ring.material = relief.userData.rig.ring.material.clone();
  relief.userData.rig.ring.material.color = new THREE.Color(0x6fd3ff).multiplyScalar(1.8);

  function pose(gd, walk, phase, armUp = 0) {
    const r = gd.userData.rig; const s = Math.sin(phase) * 0.55 * walk;
    r.legL.rotation.x = s; r.legR.rotation.x = -s;
    r.armL.rotation.x = -s * 0.7; r.armR.rotation.x = lerp(s * 0.7, -1.25, armUp);
    gd.children[0].position.y = 0.95 + Math.abs(Math.cos(phase)) * 0.035 * walk;
  }

  // patrol route (closed loop starting at the cabin door)
  const route = new THREE.CatmullRomCurve3([
    V(13.0, 0, 11.2), V(2, 0, 10.6), V(-15, 0, 10.4), V(-17.2, 0, 2), V(-16.5, 0, -12.6), V(0, 0, -13.4), V(16.4, 0, -12.6), V(17.4, 0, -1), V(16.6, 0, 8.6),
  ], true, 'centripetal');
  const ROUTE_LEN = route.getLength();
  // route line on the ground (dashes, drawn as the guard walks)
  const routeDots = [];
  {
    const n = 140, g = new THREE.CircleGeometry(0.09, 8); g.rotateX(-Math.PI / 2);
    const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffb547).multiplyScalar(1.6), toneMapped: false, transparent: true, opacity: 0 });
    const im = new THREE.InstancedMesh(g, m, n); const o = new THREE.Object3D();
    for (let i = 0; i < n; i++) { route.getPointAt(i / n, o.position); o.position.y = 0.07; o.updateMatrix(); im.setMatrixAt(i, o.matrix); }
    scene.add(im); routeDots.push(im, m);
  }
  // QR checkpoints
  const CP_U = [0.13, 0.31, 0.47, 0.63, 0.8, 0.94];
  const checkpoints = CP_U.map((u) => {
    const p = route.getPointAt(u); const tg = route.getTangentAt(u); const side = V(-tg.z, 0, tg.x).multiplyScalar(1.1);
    const g = new THREE.Group(); g.position.copy(p).add(side); scene.add(g);
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.3, 0.18), M.pole); post.position.y = 0.65; g.add(post);
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.34, 0.05), new THREE.MeshBasicMaterial({ color: 0xf2f2f2 })); plate.position.y = 1.35; plate.lookAt(p.x, 1.35 - 0 + g.position.y, p.z); g.add(plate);
    const pin = new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 10), glowMat(0xffffff, 1)); pin.position.y = 1.72; g.add(pin);
    const halo = new THREE.Mesh(new THREE.RingGeometry(0.4, 0.5, 32), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, toneMapped: false, depthWrite: false, side: THREE.DoubleSide }));
    halo.rotation.x = -Math.PI / 2; halo.position.y = 0.08; g.add(halo);
    return { g, pin, halo, u, hitAt: -1 };
  });
  const cpGreen = new THREE.Color(0.25, 2.2, 0.9), cpIdle = new THREE.Color(1.4, 0.95, 0.35), cpDim = new THREE.Color(0.3, 0.3, 0.32);

  // CCTV cameras on wall corners with sweeping view cones
  const cams = [];
  for (const [x, z, base] of [[20.6, 13.6, Math.PI * 0.75], [-20.6, 13.6, Math.PI * 1.25], [-20.6, -16.6, -Math.PI * 0.25], [20.6, -16.6, Math.PI * 0.25]]) {
    const g = new THREE.Group(); g.position.set(x, WALL_H + 0.9, z); scene.add(g);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.9, 6), M.pole); pole.position.y = -0.45; g.add(pole);
    const head = new THREE.Group(); g.add(head);
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.2, 0.5), new THREE.MeshStandardMaterial({ color: 0xe8e8e8, roughness: 0.4 })); box.position.z = -0.2; head.add(box);
    const led = new THREE.Mesh(new THREE.SphereGeometry(0.03, 6, 6), glowMat(0xff3030, 5)); led.position.set(0.07, 0.07, -0.46); head.add(led);
    const cg = new THREE.ConeGeometry(2.2, 8, 4, 1, true); cg.rotateY(Math.PI / 4); cg.translate(0, -4, 0); cg.rotateX(-Math.PI / 2 - 0.0);
    const cone = new THREE.Mesh(cg, new THREE.MeshBasicMaterial({ color: new THREE.Color(0x58c8ff), transparent: true, opacity: 0.05, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
    cone.rotation.x = -0.32; cone.position.z = -0.45; head.add(cone);
    cams.push({ head, base, led, cone, ph: rnd() * 6 });
  }

  // ---------------------------------------------------------------- post
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), small ? 0.55 : 0.65, 0.5, 0.92);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  // ---------------------------------------------------------------- state
  const G0 = V(13.0, 0, 11.2);           // cabin door
  const GCAR = V(9.5, 0, 16.6);          // driver's window
  const GCAB = V(14.0, 0, 9.6);          // handover spot, both guards
  const REL0 = V(30, 0, 18.2);           // relief arrives from the road
  function computeState(p) {
    const h = hourAt(p);
    const dawn = seg(p, 0.8, 1.0);
    const night = 1 - dawn;
    // car
    const carA = seg(p, 0.03, 0.14), carB = seg(p, 0.2, 0.3);
    // barrier lifts 0.17..0.2 and drops 0.29..0.32
    const lift = seg(p, 0.17, 0.2) * (1 - seg(p, 0.29, 0.33));
    // guard position
    let gp = new THREE.Vector3(), face = 0, walk = 0, armUp = 0, loop = -1, round = 0, dist = 0;
    if (p < 0.24) {
      const go = seg(p, 0.09, 0.14), back = seg(p, 0.205, 0.24);
      gp.copy(G0).lerp(GCAR, go).lerp(G0, back);
      const moving = (p > 0.09 && p < 0.14) || (p > 0.205 && p < 0.24);
      walk = moving ? 1 : 0;
      dist = (go + back) * G0.distanceTo(GCAR);
      face = p < 0.205 ? Math.atan2(-(GCAR.x - G0.x), -(GCAR.z - G0.z)) : Math.atan2(-(G0.x - GCAR.x), -(G0.z - GCAR.z));
      if (p < 0.09) face = Math.PI / 2 + 0.3; // facing the gate from the door
      armUp = seg(p, 0.14, 0.155) * (1 - seg(p, 0.19, 0.205)) * 0.6;
    } else if (p < 0.88) {
      // round 1: 0.24..0.52 full loop; round 2 (night, slower, torch): 0.56..0.88 full loop
      let u;
      if (p < 0.52) { u = seg(p, 0.24, 0.52) ; round = 1; loop = u; }
      else if (p < 0.56) { u = 0; round = 1; loop = 1; }
      else { u = clamp((p - 0.56) / 0.32); round = 2; loop = u; }
      u = u % 1;
      route.getPointAt(u, gp);
      const tg = route.getTangentAt(u); face = Math.atan2(-tg.x, -tg.z);
      walk = (p < 0.52 || p > 0.56) && u > 0.002 && u < 0.998 ? 1 : 0;
      dist = (round === 2 ? ROUTE_LEN : 0) + u * ROUTE_LEN;
    } else {
      const t = seg(p, 0.88, 0.93);
      gp.copy(G0).lerp(GCAB, t);
      walk = p > 0.88 && p < 0.93 ? 1 : 0; dist = 2 * ROUTE_LEN + t * 2;
      face = t < 1 ? Math.atan2(-(GCAB.x - G0.x), -(GCAB.z - G0.z)) : Math.PI / 2 + 0.6;
      if (p > 0.93) face = -Math.PI / 2 - 0.9 + 0; // turn towards relief
    }
    // relief guard
    const rv = p > 0.8;
    const rt = seg(p, 0.82, 0.93);
    const rp = new THREE.Vector3();
    const reliefPath = [REL0, V(12, 0, 18.4), V(9.4, 0, 14.6), V(GCAB.x - 1.4, 0, GCAB.z - 0.2)];
    { const c = new THREE.CatmullRomCurve3(reliefPath); c.getPointAt(rt, rp); var rTan = c.getTangentAt(Math.min(rt, 0.999)); }
    const rFace = rt < 1 ? Math.atan2(-rTan.x, -rTan.z) : Math.PI / 2 + 0.9;
    const salute = seg(p, 0.94, 0.965) * (1 - seg(p, 0.985, 1.0));
    // torch: on from about 10 PM till first light
    const torch = seg(p, 0.12, 0.2) * (1 - seg(p, 0.84, 0.9));
    return { h, dawn, night, carA, carB, lift, gp, face, walk, armUp, loop, round, dist, rv, rp, rFace, rWalk: rt > 0 && rt < 1 ? 1 : 0, rDist: rt * 22, salute, torch };
  }

  // ---------------------------------------------------------------- camera path
  const tmpA = new THREE.Vector3(), tmpB = new THREE.Vector3(), tmpV = new THREE.Vector3();
  const followPos = new THREE.Vector3(), followTgt = new THREE.Vector3();
  const KEYS = [
    { p: 0.0, pos: [44, 14, 52], tgt: [-7, 13, -3] },
    { p: 0.07, pos: [24, 5, 34], tgt: [8, 2, 14] },
    { p: 0.15, pos: [20, 3.6, 27.5], tgt: [9.5, 1.5, 15.5] },
    { p: 0.24, pos: [21, 6.5, 24], tgt: [6, 1.5, 8] },
    { p: 0.34, pos: [14, 64, 62], tgt: [0, 4, -2] },
    { p: 0.47, pos: [-60, 44, -46], tgt: [0, 6, -2] },
    { p: 0.56, pos: [-30, 14, 30], tgt: [-6, 4, 6] },
    { p: 0.62, follow: true },
    { p: 0.8, follow: true },
    { p: 0.9, pos: [22, 4.2, 24], tgt: [13, 1.6, 10.5] },
    { p: 1.0, pos: [40, 9, 50], tgt: [-2, 14, -3] },
  ];
  let small2 = small;
  function keyPos(k, out, outT) {
    if (k.follow) { out.copy(followPos); outT.copy(followTgt); return; }
    out.set(...k.pos); outT.set(...k.tgt);
    if (small2) { // portrait: step back along the view line
      tmpV.copy(out).sub(outT).multiplyScalar(1.28); out.copy(outT).add(tmpV);
    }
  }
  const camPos = new THREE.Vector3(), camTgt = new THREE.Vector3();
  function cameraAt(p) {
    let i = 0; while (i < KEYS.length - 2 && p > KEYS[i + 1].p) i++;
    const a = KEYS[i], b = KEYS[i + 1];
    const t = smooth(clamp((p - a.p) / (b.p - a.p)));
    keyPos(a, tmpA, camTgt); const ta = camTgt.clone();
    keyPos(b, tmpB, camTgt); const tb = camTgt.clone();
    camPos.copy(tmpA).lerp(tmpB, t); camTgt.copy(ta).lerp(tb, t);
  }

  // ---------------------------------------------------------------- loop
  let progress = 0, shown = 0, active = true, running = true;
  const pointer = new THREE.Vector2(), pSm = new THREE.Vector2();
  const clock = new THREE.Clock();
  let time = 0, frames = 0, fpsT = 0, lowered = false, intro = 0;
  const introOff = new THREE.Vector3(26, 34, 30);
  let last = null;
  const guardFwd = new THREE.Vector3(), toCenter = new THREE.Vector3();

  function resize() {
    const w = canvas.clientWidth || innerWidth, h = canvas.clientHeight || innerHeight;
    small2 = w / h < 0.9;
    renderer.setSize(w, h, false); composer.setSize(w, h);
    bloom.resolution.set(w / 2, h / 2);
    camera.aspect = w / h; camera.fov = small2 ? 55 : 36;
    // desktop: push the subject right so the copy on the left stays readable
    if (!small2) camera.setViewOffset(w, h, -w * 0.19, 0, w, h); else camera.clearViewOffset();
    camera.updateProjectionMatrix();
  }
  addEventListener('resize', resize); resize();

  function frame() {
    if (!running) return;
    requestAnimationFrame(frame);
    if (!active) { clock.getDelta(); return; }
    const dt = Math.min(clock.getDelta(), 1 / 30);
    time += dt;
    shown = snap ? progress : shown + (progress - shown) * Math.min(1, dt * 5);
    const s = computeState(shown); last = s;

    // sky + light
    skyU.uTop.value.copy(skyNightTop).lerp(skyDawnTop, s.dawn);
    skyU.uHor.value.copy(skyNightHor).lerp(skyDawnHor, s.dawn);
    skyU.uSun.value = s.dawn;
    scene.fog.color.copy(fogNight).lerp(fogDawn, s.dawn);
    scene.fog.density = lerp(0.0085, 0.0055, s.dawn);
    starMat.opacity = 0.9 * (1 - s.dawn);
    moon.material.opacity = moonDisc.material.opacity = 1 - s.dawn * 0.85;
    hemi.intensity = lerp(0.55, 1.5, s.dawn);
    hemi.color.setHex(0x2b3a5e).lerp(new THREE.Color(0xb7c4e0), s.dawn);
    hemi.groundColor.setHex(0x0b0b0d).lerp(new THREE.Color(0x4a3426), s.dawn);
    moonL.intensity = lerp(0.75, 0.15, s.dawn);
    sunL.intensity = 2.6 * s.dawn;
    renderer.toneMappingExposure = lerp(1.05, 0.95, s.dawn);
    for (const st of streetLights) { st.L.intensity = 150 * s.night; st.head.material.color.setRGB(5 * s.night + 0.2, 2.9 * s.night + 0.2, 1.2 * s.night + 0.2); st.halo.material.opacity = 0.35 * s.night; }
    for (const pl of pillarLamps) pl.material.color.setRGB(3 * s.night + 0.3, 2.4 * s.night + 0.3, 1.6 * s.night + 0.3);
    for (const m of skyline) m.emissiveIntensity = 1.3 * (1 - seg(s.h, 23, 27) * 0.55) * (1 - s.dawn * 0.8);
    const litWins = updateWindows(s.h, s.dawn);
    if (litWins !== undefined) bldg.userData.lit = litWins;
    bldg.userData.red.material.color.setRGB(5 * (0.5 + 0.5 * Math.sin(time * 3.2)) * (1 - s.dawn * 0.6), 0.3, 0.2);

    // searchlight sweep (night only)
    searchHead.rotation.set(0.62, Math.sin(time * 0.22) * 1.3 + 0.6, 0, 'YXZ');
    searchHead.userData.beam.material.uniforms.uA.value = 0.32 * s.night * (1 - seg(shown, 0.3, 0.5) * 0.4);
    searchHead.userData.lens.material.color.setRGB(6 * s.night + 0.3, 5.8 * s.night + 0.3, 5.2 * s.night + 0.3);

    // visitor car
    car.visible = shown > 0.025 && shown < 0.4;
    if (shown < 0.2) placeCar(carIn, s.carA); else placeCar(carIn2, s.carB);
    const lightsOn = car.visible ? 1 : 0;
    headMat.color.setRGB(4 * lightsOn, 3.8 * lightsOn, 3.3 * lightsOn);
    carBeam.material.uniforms.uA.value = 0.2 * lightsOn * (s.carB > 0.98 ? 0 : 1);
    carSpot.intensity = 120 * lightsOn * (s.carB > 0.98 ? 0 : 1);

    // barrier
    barrierArm.rotation.z = -s.lift * 1.42;

    // guard
    guard.position.copy(s.gp);
    let df = s.face - guard.rotation.y; df = Math.atan2(Math.sin(df), Math.cos(df));
    guard.rotation.y += df * (snap ? 1 : Math.min(1, dt * 8));
    const r = guard.userData.rig;
    pose(guard, s.walk, s.dist * 2.4, Math.max(s.armUp, s.torch * 0.55));
    r.ring.material.opacity = 0.55 + 0.3 * Math.sin(time * 4);
    r.ring.scale.setScalar(1 + 0.12 * Math.sin(time * 4));
    // torch sweeps left/right in the night round
    const sweep = s.round === 2 ? Math.sin(time * 1.3 + s.dist * 0.15) * 0.55 : Math.sin(time * 0.9) * 0.15;
    r.beamPivot.rotation.set(-0.38, sweep, 0);
    r.beam.material.uniforms.uA.value = 0.26 * s.torch;
    r.spot.intensity = 110 * s.torch;
    r.lens.material.color.setRGB(0.4 + 6 * s.torch, 0.4 + 5.6 * s.torch, 0.4 + 5 * s.torch);

    // relief guard
    relief.visible = s.rv;
    if (s.rv) {
      relief.position.copy(s.rp); relief.rotation.y = s.rFace;
      pose(relief, s.rWalk, s.rDist * 2.4, s.salute);
      relief.userData.rig.ring.material.opacity = 0.5 + 0.3 * Math.sin(time * 4 + 1);
      if (s.salute > 0) { guard.userData.rig.armR.rotation.x = lerp(guard.userData.rig.armR.rotation.x, -2.6, s.salute); }
    }
    if (s.salute > 0) relief.userData.rig.armR.rotation.x = lerp(0, -2.6, s.salute);

    // route dots + checkpoints
    const dotsOn = seg(shown, 0.24, 0.3) * (1 - seg(shown, 0.86, 0.92));
    routeDots[1].opacity = 0.55 * dotsOn;
    let scanned = 0;
    for (const cp of checkpoints) {
      const hit = s.loop >= cp.u && s.round > 0;
      if (hit) scanned++;
      const c = hit ? cpGreen : (s.round > 0 ? cpIdle : cpDim);
      cp.pin.material.color.copy(c);
      const near = s.round > 0 ? clamp(1 - Math.abs(s.loop - cp.u) * 18) : 0;
      cp.halo.material.opacity = near * 0.9;
      cp.halo.material.color.setRGB(0.3, 2.4, 1);
      cp.halo.scale.setScalar(1 + near * 0.6 + 0.2 * Math.sin(time * 6));
      cp.pin.position.y = 1.72 + Math.sin(time * 2 + cp.u * 20) * 0.05;
    }
    bldg.userData.scanned = scanned;

    // CCTV sweep
    for (const c of cams) {
      c.head.rotation.y = c.base + Math.sin(time * 0.35 + c.ph) * 0.45;
      c.led.material.color.setRGB(Math.sin(time * 5 + c.ph) > 0 ? 5 : 0.6, 0.2, 0.2);
      c.cone.material.opacity = 0.022 * (0.5 + 0.5 * s.night);
    }

    // follow camera (over the guard's shoulder, night round)
    guardFwd.set(-Math.sin(guard.rotation.y), 0, -Math.cos(guard.rotation.y));
    toCenter.set(-guard.position.x, 0, B.z - guard.position.z).normalize();
    followPos.copy(guard.position).addScaledVector(guardFwd, -6.5).addScaledVector(toCenter, 2.5).add(tmpV.set(0, 11, 0));
    followTgt.copy(guard.position).addScaledVector(guardFwd, 3.5).add(tmpV.set(0, 0.5, 0));

    cameraAt(shown);
    pSm.lerp(pointer, Math.min(1, dt * 3));
    const drift = snap ? 0 : Math.sin(time * 0.22) * 0.5;
    camera.position.copy(camPos).add(tmpV.set(pSm.x * 1.2 + drift, -pSm.y * 0.6, 0));
    // opening shot: a slow crane down into the first frame
    intro = snap ? 1 : Math.min(1, intro + dt / 3.6);
    const iE = 1 - Math.pow(1 - intro, 3);
    camera.position.addScaledVector(introOff, 1 - iE);
    camera.lookAt(camTgt);

    composer.render();

    frames++; fpsT += dt;
    if (!lowered && fpsT > 2.5) {
      if (frames / fpsT < 36) { renderer.setPixelRatio(1); renderer.shadowMap.enabled = false; resize(); lowered = true; }
      frames = 0; fpsT = 0;
    }
  }
  requestAnimationFrame(frame);

  return {
    setProgress(p) { progress = clamp(p); },
    setActive(a) { active = a; },
    setPointer(x, y) { pointer.set(x, y); },
    state() { return { hour: last ? last.h : 20, lit: bldg.userData.lit || 0, total: wins.length, scanned: bldg.userData.scanned || 0, round: last ? last.round : 0, gateOpen: last ? last.lift > 0.5 : false }; },
    destroy() { running = false; renderer.dispose(); },
  };
}
