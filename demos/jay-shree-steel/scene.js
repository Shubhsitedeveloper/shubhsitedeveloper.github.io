// Jay Shree Steel Overseas: "Through Fire" scene.
// A bundle of ribbed TMT bars is cut, quenched, self-tempered, wired and loaded into a container.
// Everything is procedural (no model files). One public method drives it: setProgress(p), p in 0..1.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = (t) => t * t * (3 - 2 * t);
const seg = (p, a, b) => smooth(clamp((p - a) / (b - a)));
const lerp = (a, b, t) => a + (b - a) * t;

export function createScene(canvas, opts = {}) {
  const small = opts.small ?? (Math.min(innerWidth, innerHeight) < 700);
  const brand = opts.brand || 'JAY SHREE STEEL OVERSEAS';

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !small, powerPreference: 'high-performance', alpha: false });
  renderer.setPixelRatio(Math.min(devicePixelRatio, small ? 1.4 : 1.75));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  const BG = new THREE.Color(0x0a0b0c);
  scene.background = BG;
  scene.fog = new THREE.FogExp2(0x0a0b0c, 0.032);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(renderer), 0.04).texture;
  scene.environment = envTex;

  const camera = new THREE.PerspectiveCamera(small ? 50 : 38, 1, 0.1, 200);

  // ---------- Bundle layout ----------
  const L = 8;               // bar length
  const R = 0.16;            // bar radius
  const S = 2 * R + 0.018;   // centre spacing
  const RINGS = small ? 2 : 3;
  const cells = [];
  for (let q = -RINGS; q <= RINGS; q++) for (let r = -RINGS; r <= RINGS; r++) {
    if (Math.abs(q + r) > RINGS) continue;
    const y = S * (q + r * 0.5), z = S * (r * Math.sqrt(3) / 2);
    // rotate 30deg so a flat side rests on the timber
    const a = Math.PI / 6, c = Math.cos(a), s = Math.sin(a);
    cells.push([y * c - z * s, y * s + z * c]);
  }
  const N = cells.length;
  const flat = RINGS * S * Math.cos(Math.PI / 6) + R;   // centre to flat side
  const corner = RINGS * S + R;                          // centre to corner
  const BY = flat + 0.26;                                // bundle centre height (on 0.26 timber)

  // ---------- TMT bar geometry (ribbed) ----------
  function tmtGeometry(lenSeg, radSeg) {
    const pos = [], uv = [], idx = [];
    const spacing = 0.62 * 2 * R;
    for (let i = 0; i <= lenSeg; i++) {
      const x = -L / 2 + (L * i) / lenSeg;
      for (let j = 0; j <= radSeg; j++) {
        const th = (j / radSeg) * Math.PI * 2;
        const side = th < Math.PI ? 1 : -1;
        const tl = th < Math.PI ? th : th - Math.PI; // 0..PI on each half
        const u = x / spacing + side * 0.22 * (tl / Math.PI);
        let rib = Math.pow(Math.max(0, Math.cos(u * Math.PI * 2)), 10);
        rib *= Math.pow(Math.sin(tl), 0.6);           // crescent shaped
        const d0 = Math.min(Math.abs(th), Math.abs(th - Math.PI * 2), Math.abs(th - Math.PI));
        const lon = Math.exp(-Math.pow(d0 / 0.085, 2));
        const end = clamp((L / 2 - Math.abs(x)) / 0.02);
        const rr = R * (1 + (0.075 * rib + 0.05 * lon) * end);
        pos.push(x, Math.cos(th) * rr, Math.sin(th) * rr);
        uv.push(i / lenSeg, j / radSeg);
      }
    }
    const row = radSeg + 1;
    for (let i = 0; i < lenSeg; i++) for (let j = 0; j < radSeg; j++) {
      const a = i * row + j, b = a + row;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }

  const barGeo = tmtGeometry(small ? 260 : 420, small ? 16 : 22);
  const rand = new Float32Array(N);
  for (let i = 0; i < N; i++) rand[i] = Math.random();
  barGeo.setAttribute('aRand', new THREE.InstancedBufferAttribute(rand, 1));

  const U = {
    uHeat: { value: 0.0 },   // surface heat 0..1
    uCore: { value: 0.0 },   // core heat 0..1
    uScale: { value: 0.0 },  // mill-scale / quenched darkness 0..1
    uTime: { value: 0 },
  };

  const GLSL_BB = /* glsl */`
    vec3 bb(float t){
      t = clamp(t,0.,1.);
      vec3 c = mix(vec3(0.0), vec3(0.42,0.03,0.0), smoothstep(0.0,0.3,t));
      c = mix(c, vec3(1.0,0.26,0.02), smoothstep(0.28,0.68,t));
      c = mix(c, vec3(1.0,0.56,0.2), smoothstep(0.66,1.0,t));
      return c;
    }
    float hash1(float n){ return fract(sin(n)*43758.5453); }
  `;

  const barMat = new THREE.MeshStandardMaterial({ color: 0x6a6f75, metalness: 0.88, roughness: 0.46, envMapIntensity: 0.55 });
  barMat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aRand; varying float vR; varying float vX;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvR = aRand; vX = position.x;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform float uHeat; uniform float uScale; uniform float uTime; varying float vR; varying float vX;\n${GLSL_BB}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float hz = uHeat * (0.38 + 0.62*smoothstep(-4.0,4.0,vX)) * (0.88 + 0.16*vR);
        hz *= 0.96 + 0.04*sin(uTime*7.0 + vR*40.0 + vX*3.0);
        hz *= 0.8 + 0.2*sin(vX*1.7 + vR*31.0)*sin(vX*4.3 - vR*17.0);
        vec3 scale = vec3(0.16,0.17,0.19);
        diffuseColor.rgb = mix(diffuseColor.rgb, scale, uScale*(0.75+0.25*vR));
        diffuseColor.rgb *= 1.0 - 0.85*clamp(hz*1.4,0.,1.);
      `)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = clamp(roughnessFactor + uScale*0.22 + hz*0.4, 0.0, 1.0);
      `)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += bb(hz) * hz * hz * 1.5;
      `);
  };
  const bars = new THREE.InstancedMesh(barGeo, barMat, N);
  bars.castShadow = true; bars.receiveShadow = true;

  // End caps: show the TMT cross-section (hard rim, hot core during quench)
  const capGeo = new THREE.CircleGeometry(R * 1.02, 40);
  capGeo.rotateY(Math.PI / 2); capGeo.translate(L / 2, 0, 0);
  const capGeoB = new THREE.CircleGeometry(R * 1.02, 24);
  capGeoB.rotateY(-Math.PI / 2); capGeoB.translate(-L / 2, 0, 0);
  for (const g of [capGeo, capGeoB]) g.setAttribute('aRand', new THREE.InstancedBufferAttribute(rand, 1));
  const capMat = new THREE.MeshStandardMaterial({ color: 0x9a9ea3, metalness: 0.85, roughness: 0.3, envMapIntensity: 1.0 });
  capMat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aRand; varying float vR; varying vec2 vUv2;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvR = aRand; vUv2 = uv;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform float uHeat; uniform float uCore; uniform float uScale; varying float vR; varying vec2 vUv2;\n${GLSL_BB}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float rr = length(vUv2-0.5)*2.0;
        float rim = smoothstep(0.66,0.74,rr);
        float hs = uHeat*(0.9+0.2*vR);
        float hc = max(uCore*(0.92+0.12*vR), hs);
        float h = mix(hc, hs, rim);
        // etched look once cool: darker tempered-martensite ring, lighter core
        float cool = 1.0 - clamp(max(uCore,uHeat)*2.0,0.,1.);
        vec3 etched = mix(vec3(0.62,0.63,0.64), vec3(0.24,0.25,0.27), rim);
        diffuseColor.rgb = mix(diffuseColor.rgb, etched, cool*0.85);
        diffuseColor.rgb *= 1.0 - 0.85*clamp(h*1.4,0.,1.);
      `)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += bb(h*0.9) * h * h * 1.05;
      `);
  };
  const caps = new THREE.InstancedMesh(capGeo, capMat, N);
  const capsB = new THREE.InstancedMesh(capGeoB, capMat, N);

  const bundle = new THREE.Group();
  const m = new THREE.Matrix4();
  for (let i = 0; i < N; i++) {
    const off = (rand[i] - 0.5) * 0.14; // staggered cut ends
    m.makeTranslation(off, cells[i][0], cells[i][1]);
    const rot = new THREE.Matrix4().makeRotationX(rand[i] * 6.28);
    m.multiply(rot);
    bars.setMatrixAt(i, m); caps.setMatrixAt(i, m); capsB.setMatrixAt(i, m);
  }
  bundle.add(bars, caps, capsB);
  bundle.position.set(0, BY, 0);
  scene.add(bundle);

  // ---------- Binding wires (hexagonal path, drawn on) ----------
  function hexWirePath() {
    const pts = [];
    const rr = R + 0.02;
    for (let k = 0; k < 6; k++) {
      const ca = Math.PI / 6 + (k * Math.PI) / 3; // corner direction (matches 30deg rotation)
      const cy = Math.cos(ca) * RINGS * S, cz = Math.sin(ca) * RINGS * S;
      for (let t = 0; t <= 6; t++) {
        const a = ca - Math.PI / 6 + (t / 6) * (Math.PI / 3);
        pts.push(new THREE.Vector3(0, cy + Math.cos(a) * rr, cz + Math.sin(a) * rr));
      }
    }
    return new THREE.CatmullRomCurve3(pts, true, 'centripetal');
  }
  const wireCurve = hexWirePath();
  const wireMat = new THREE.MeshStandardMaterial({ color: 0x3a3d41, metalness: 0.8, roughness: 0.45 });
  const wires = [];
  for (const x of [-2.7, 0, 2.7]) {
    const g = new THREE.TubeGeometry(wireCurve, 240, 0.017, 6, true);
    const w = new THREE.Mesh(g, wireMat);
    w.position.x = x; w.castShadow = true;
    g.setDrawRange(0, 0);
    bundle.add(w); wires.push(w);
  }

  // ---------- Bundle tag ----------
  function tagTexture() {
    const c = document.createElement('canvas'); c.width = 512; c.height = 288;
    const x = c.getContext('2d');
    const gr = x.createLinearGradient(0, 0, 512, 288);
    gr.addColorStop(0, '#c9ccd0'); gr.addColorStop(1, '#8d9196');
    x.fillStyle = gr; x.fillRect(0, 0, 512, 288);
    for (let i = 0; i < 1400; i++) { x.fillStyle = `rgba(0,0,0,${Math.random() * 0.06})`; x.fillRect(Math.random() * 512, Math.random() * 288, 2, 1); }
    x.strokeStyle = 'rgba(20,20,22,.55)'; x.lineWidth = 6; x.strokeRect(10, 10, 492, 268);
    x.fillStyle = '#16181b';
    x.beginPath(); x.arc(40, 40, 10, 0, 7); x.fill();
    x.font = '700 30px "Big Shoulders Display", Impact, sans-serif';
    x.fillText(brand, 64, 52);
    x.font = '800 92px "Big Shoulders Display", Impact, sans-serif';
    x.fillText('Fe 550D', 34, 160);
    x.font = '500 30px "JetBrains Mono", monospace';
    x.fillText('Ø 16 mm   L 12 m', 38, 214);
    x.fillText('BUNDLE  2.0 t', 38, 254);
    x.fillStyle = '#e8521c'; x.fillRect(440, 120, 44, 140);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    return t;
  }
  const tagMat = new THREE.MeshStandardMaterial({ map: null, metalness: 0.55, roughness: 0.45, transparent: true, opacity: 0, side: THREE.DoubleSide });
  const tag = new THREE.Mesh(new THREE.PlaneGeometry(0.92, 0.52), tagMat);
  tag.position.set(0.55, -0.12, corner + 0.04);
  tag.rotation.set(0.0, 0.12, 0.03);
  bundle.add(tag);
  const tagString = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.34, 4), wireMat);
  tagString.position.set(0.25, 0.22, corner + 0.03); tagString.rotation.z = 0.5;
  tagString.visible = false;
  bundle.add(tagString);
  const fontsReady = (document.fonts && document.fonts.ready) ? document.fonts.ready : Promise.resolve();
  fontsReady.then(() => { tagMat.map = tagTexture(); tagMat.needsUpdate = true; });

  // ---------- Slings (crane lift) ----------
  const slingMat = new THREE.MeshStandardMaterial({ color: 0xd9a21b, roughness: 0.7, metalness: 0.1, transparent: true, opacity: 0 });
  const slings = [];
  for (const x of [-2.7, 2.7]) {
    const s = new THREE.Mesh(new THREE.BoxGeometry(0.09, 30, 0.02), slingMat);
    s.position.set(x, flat + 15, 0); s.visible = false;
    bundle.add(s); slings.push(s);
  }

  // ---------- Timber dunnage ----------
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x3b2a1e, roughness: 0.9, metalness: 0 });
  for (const x of [-2.6, 2.6]) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.26, corner * 2.6), woodMat);
    b.position.set(x, 0.13, 0); b.castShadow = b.receiveShadow = true; scene.add(b);
  }

  // ---------- Hot saw ----------
  function sawShape(r, teeth) {
    const s = new THREE.Shape();
    for (let i = 0; i <= teeth; i++) {
      const a0 = (i / teeth) * Math.PI * 2, a1 = ((i + 0.6) / teeth) * Math.PI * 2;
      const p0 = [Math.cos(a0) * r, Math.sin(a0) * r], p1 = [Math.cos(a1) * r * 0.93, Math.sin(a1) * r * 0.93];
      if (i === 0) s.moveTo(...p0); else s.lineTo(...p0);
      if (i < teeth) s.lineTo(...p1);
    }
    const hole = new THREE.Path(); hole.absarc(0, 0, r * 0.12, 0, Math.PI * 2, true); s.holes.push(hole);
    return s;
  }
  const saw = new THREE.Group();
  const sawGeo = new THREE.ExtrudeGeometry(sawShape(1.05, 64), { depth: 0.035, bevelEnabled: false, curveSegments: 4 });
  sawGeo.translate(0, 0, -0.0175);
  const sawMat = new THREE.MeshStandardMaterial({ color: 0x8e949b, metalness: 1, roughness: 0.32, envMapIntensity: 0.8 });
  const sawDisc = new THREE.Mesh(sawGeo, sawMat);
  sawDisc.rotation.y = Math.PI / 2; // disc in y-z plane, cutting across the bars
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.16, 24), new THREE.MeshStandardMaterial({ color: 0x24272b, metalness: 0.7, roughness: 0.4 }));
  hub.rotation.z = Math.PI / 2;
  const arm = new THREE.Mesh(new THREE.BoxGeometry(0.12, 6, 0.3), new THREE.MeshStandardMaterial({ color: 0x1a1c1f, metalness: 0.5, roughness: 0.6 }));
  arm.position.set(-0.14, 3, 0);
  saw.add(sawDisc, hub, arm);
  const SAW_X = 3.05;
  scene.add(saw);

  // ---------- Sparks (line streaks) ----------
  const SP = small ? 420 : 900;
  const spPos = new Float32Array(SP * 6), spCol = new Float32Array(SP * 6);
  const sp = Array.from({ length: SP }, () => ({ p: new THREE.Vector3(), v: new THREE.Vector3(), life: 0, max: 0 }));
  const spGeo = new THREE.BufferGeometry();
  spGeo.setAttribute('position', new THREE.BufferAttribute(spPos, 3).setUsage(THREE.DynamicDrawUsage));
  spGeo.setAttribute('color', new THREE.BufferAttribute(spCol, 3).setUsage(THREE.DynamicDrawUsage));
  const sparks = new THREE.LineSegments(spGeo, new THREE.LineBasicMaterial({ vertexColors: true, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, toneMapped: false }));
  sparks.frustumCulled = false;
  scene.add(sparks);
  let spCursor = 0;

  // ---------- Steam (quench) ----------
  const ST = small ? 160 : 340;
  const stPos = new Float32Array(ST * 3), stA = new Float32Array(ST), stS = new Float32Array(ST);
  const st = Array.from({ length: ST }, () => ({ p: new THREE.Vector3(), v: new THREE.Vector3(), life: 0, max: 0 }));
  const stGeo = new THREE.BufferGeometry();
  stGeo.setAttribute('position', new THREE.BufferAttribute(stPos, 3).setUsage(THREE.DynamicDrawUsage));
  stGeo.setAttribute('aA', new THREE.BufferAttribute(stA, 1).setUsage(THREE.DynamicDrawUsage));
  stGeo.setAttribute('aS', new THREE.BufferAttribute(stS, 1).setUsage(THREE.DynamicDrawUsage));
  const stMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uPx: { value: renderer.getPixelRatio() * innerHeight * 0.5 } },
    vertexShader: `attribute float aA; attribute float aS; varying float vA; uniform float uPx;
      void main(){ vA=aA; vec4 mv = modelViewMatrix*vec4(position,1.0); gl_Position = projectionMatrix*mv; gl_PointSize = aS*uPx/ -mv.z; }`,
    fragmentShader: `varying float vA; void main(){ float d = length(gl_PointCoord-0.5)*2.0; float a = smoothstep(1.0,0.0,d); a*=a; gl_FragColor = vec4(vec3(0.62,0.72,0.82)*a*vA, 1.0); }`,
  });
  const steam = new THREE.Points(stGeo, stMat);
  steam.frustumCulled = false;
  scene.add(steam);
  let stCursor = 0;

  // ---------- Floor ----------
  function concreteTex() {
    const c = document.createElement('canvas'); c.width = c.height = 512;
    const x = c.getContext('2d');
    x.fillStyle = '#7a7a7a'; x.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 9000; i++) {
      const v = 90 + Math.random() * 80 | 0;
      x.fillStyle = `rgba(${v},${v},${v},${Math.random() * 0.35})`;
      const r = Math.random() * 3;
      x.fillRect(Math.random() * 512, Math.random() * 512, r, r);
    }
    for (let i = 0; i < 30; i++) {
      x.strokeStyle = `rgba(40,40,40,${0.1 + Math.random() * 0.2})`; x.lineWidth = Math.random() * 2;
      x.beginPath(); let px = Math.random() * 512, py = Math.random() * 512; x.moveTo(px, py);
      for (let k = 0; k < 6; k++) { px += (Math.random() - 0.5) * 60; py += (Math.random() - 0.5) * 60; x.lineTo(px, py); }
      x.stroke();
    }
    x.fillStyle = 'rgba(30,30,30,.5)'; x.fillRect(0, 254, 512, 3); x.fillRect(254, 0, 3, 512);
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(10, 10); t.anisotropy = 4;
    return t;
  }
  const ct = concreteTex();
  const floorMat = new THREE.MeshStandardMaterial({ color: 0x2a2b2d, map: ct, roughness: 0.92, metalness: 0.0, envMapIntensity: 0.25 });
  ct.colorSpace = THREE.SRGBColorSpace;
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(90, 90), floorMat);
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true;
  scene.add(floor);

  // ---------- Shipping container ----------
  const CL = 9.6, CW = 3.7, CH = 3.9, CX = -10.1; // centre x
  const contMat = new THREE.MeshStandardMaterial({ color: 0x2b4763, metalness: 0.55, roughness: 0.55, flatShading: true, envMapIntensity: 0.12 });
  function corrugated(w, h, period, amp, axis) {
    const segs = Math.round((axis === 'x' ? w : h) / period * 4);
    const g = new THREE.PlaneGeometry(w, h, axis === 'x' ? segs : 1, axis === 'x' ? 1 : segs);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const t = (axis === 'x' ? p.getX(i) : p.getY(i)) / period;
      const f = t - Math.floor(t);
      const tri = f < 0.25 ? 0 : f < 0.5 ? (f - 0.25) * 4 : f < 0.75 ? 1 : 1 - (f - 0.75) * 4;
      p.setZ(i, tri * amp);
    }
    g.computeVertexNormals();
    return g;
  }
  const container = new THREE.Group();
  const sideG = corrugated(CL, CH, 0.3, 0.07, 'x');
  const s1 = new THREE.Mesh(sideG, contMat); s1.position.set(0, CH / 2, CW / 2); container.add(s1);
  const s2 = new THREE.Mesh(sideG, contMat); s2.position.set(0, CH / 2, -CW / 2); s2.rotation.y = Math.PI; container.add(s2);
  const roof = new THREE.Mesh(corrugated(CL, CW, 0.6, 0.04, 'x'), contMat); roof.rotation.x = -Math.PI / 2; roof.position.y = CH; container.add(roof);
  const fl = new THREE.Mesh(new THREE.BoxGeometry(CL, 0.18, CW), new THREE.MeshStandardMaterial({ color: 0x3a2a1f, roughness: 0.9 })); fl.position.y = 0.09; container.add(fl);
  const front = new THREE.Mesh(corrugated(CW, CH, 0.3, 0.06, 'x'), contMat); front.rotation.y = Math.PI / 2; front.position.set(-CL / 2, CH / 2, 0); container.add(front);
  // frame rails and corner posts
  const railMat = new THREE.MeshStandardMaterial({ color: 0x1d3349, metalness: 0.6, roughness: 0.5 });
  for (const y of [0.1, CH]) for (const z of [-CW / 2, CW / 2]) {
    const r = new THREE.Mesh(new THREE.BoxGeometry(CL + 0.1, 0.2, 0.16), railMat); r.position.set(0, y, z); container.add(r);
  }
  for (const x of [-CL / 2, CL / 2]) for (const z of [-CW / 2, CW / 2]) {
    const r = new THREE.Mesh(new THREE.BoxGeometry(0.2, CH + 0.1, 0.2), railMat); r.position.set(x, CH / 2, z); container.add(r);
  }
  for (const z of [-CW / 2, CW / 2]) { const r = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.1), railMat); r.position.set(CL / 2, CH, z); container.add(r); }
  const topRail = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.24, CW), railMat); topRail.position.set(CL / 2, CH - 0.02, 0); container.add(topRail);
  // doors (hinged on outer edges at +x end)
  const doorG = corrugated(CW / 2 - 0.02, CH - 0.2, 0.26, 0.05, 'x');
  const doors = [];
  for (const sgn of [1, -1]) {
    const pivot = new THREE.Group();
    pivot.position.set(CL / 2 + 0.02, CH / 2, sgn * CW / 2);
    const d = new THREE.Mesh(doorG, contMat);
    d.rotation.y = Math.PI / 2; d.position.z = -sgn * (CW / 4);
    pivot.add(d);
    for (const zz of [0.3, 0.75]) {
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, CH - 0.3, 8), new THREE.MeshStandardMaterial({ color: 0x9aa1a8, metalness: 0.9, roughness: 0.35 }));
      bar.position.set(0.08, 0, -sgn * zz * (CW / 2)); pivot.add(bar);
    }
    pivot.rotation.y = sgn * -1.9; // open
    container.add(pivot); doors.push({ pivot, sgn });
  }
  // stencil on the side
  function stencilTex() {
    const c = document.createElement('canvas'); c.width = 1024; c.height = 256;
    const x = c.getContext('2d');
    x.clearRect(0, 0, 1024, 256);
    x.fillStyle = 'rgba(236,233,228,.92)';
    x.font = '800 92px "Big Shoulders Display", Impact, sans-serif';
    x.textBaseline = 'middle';
    const words = brand.split(' ');
    x.fillText(words.slice(0, 2).join(' '), 24, 80);
    x.font = '700 64px "Big Shoulders Display", Impact, sans-serif';
    x.fillText(words.slice(2).join(' ') + '  ·  MUMBAI', 24, 180);
    // wear
    x.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < 2600; i++) { x.fillStyle = `rgba(0,0,0,${Math.random() * 0.7})`; x.fillRect(Math.random() * 1024, Math.random() * 256, Math.random() * 4, Math.random() * 3); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    return t;
  }
  const stencilMat = new THREE.MeshStandardMaterial({ transparent: true, roughness: 0.7, metalness: 0.2, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  const stencil = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 1.4), stencilMat);
  stencil.position.set(-0.6, CH * 0.62, CW / 2 + 0.085);
  container.add(stencil);
  fontsReady.then(() => { stencilMat.map = stencilTex(); stencilMat.needsUpdate = true; });
  container.position.set(CX, 0, 0);
  container.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  scene.add(container);

  // ---------- Lights ----------
  const key = new THREE.SpotLight(0xdfe7ff, 380, 40, 0.55, 0.6, 2);
  key.position.set(-3, 11, 7); key.target.position.set(0.5, 1, 0);
  key.castShadow = true; key.shadow.mapSize.set(small ? 1024 : 2048, small ? 1024 : 2048); key.shadow.bias = -0.0004; key.shadow.radius = 4;
  scene.add(key, key.target);
  const rim = new THREE.DirectionalLight(0x6f8fb3, 1.1); rim.position.set(-6, 4, -8); scene.add(rim);
  const hot = new THREE.PointLight(0xff6a1a, 0, 16, 2); hot.position.set(4.6, BY + 0.2, 0.6); scene.add(hot);
  const hot2 = new THREE.PointLight(0xff8a3a, 0, 10, 2); hot2.position.set(SAW_X, BY + flat + 0.1, 1.2); scene.add(hot2);
  const contLamp = new THREE.SpotLight(0xffd9a8, 0, 30, 0.6, 0.7, 2);
  contLamp.position.set(CX + 7, 9, 6); contLamp.target.position.set(CX + 1, 1.5, 0); scene.add(contLamp, contLamp.target);
  const amb = new THREE.HemisphereLight(0x8090a0, 0x0a0a0a, 0.15); scene.add(amb);

  // ---------- Post ----------
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.6, 0.5, 0.9);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  // ---------- Camera path ----------
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const wide = () => camera.aspect < 0.8; // portrait phones need to stand further back
  const camK = [
    { p: 0.00, pos: V(5.6, 2.7, 8.6),  tgt: V(-1.4, 1.5, 0),  pP: V(7.5, 3.6, 12.5), tP: V(0.6, 1.4, 0) },  // hero
    { p: 0.20, pos: V(6.4, 2.25, 3.3), tgt: V(3.1, 1.6, 0.3), pP: V(7.8, 2.9, 5.2),  tP: V(3.0, 1.7, 0.2) },   // heat / cut
    { p: 0.45, pos: V(8.4, 2.2, 2.9),  tgt: V(3.6, 1.3, 0.1),  pP: V(10.4, 2.4, 3.4), tP: V(3.8, 1.35, 0) },  // quench, end faces
    { p: 0.70, pos: V(3.4, 3.1, 7.6),  tgt: V(-0.9, 1.0, 0.6),pP: V(2.6, 3.4, 8.6),  tP: V(0.3, 1.2, 0.6) },  // temper, wires, tag
    { p: 1.00, pos: V(0.5, 6.2, 12.5), tgt: V(-12.6, 2.2, 0),  pP: V(3.5, 11, 23),    tP: V(-8.5, 1.5, 0) },  // container
  ];
  const camPos = new THREE.Vector3(), camTgt = new THREE.Vector3();
  function cameraAt(p) {
    let i = 0;
    while (i < camK.length - 2 && p > camK[i + 1].p) i++;
    const a = camK[i], b = camK[i + 1];
    const t = smooth(clamp((p - a.p) / (b.p - a.p)));
    const w = wide();
    camPos.lerpVectors(w ? a.pP : a.pos, w ? b.pP : b.pos, t);
    camTgt.lerpVectors(w ? a.tP : a.tgt, w ? b.tP : b.tgt, t);
  }

  // ---------- State ----------
  let progress = 0, shown = 0, intro = 0, active = true, running = true;
  const pointer = new THREE.Vector2(), pSm = new THREE.Vector2();
  const state = { surface: 0, core: 0 };

  function computeState(p) {
    const ig = smooth(clamp(intro)); // ignition at load
    let hs = lerp(0.74, 0.84, seg(p, 0.0, 0.2));
    hs = lerp(hs, 0.13, seg(p, 0.27, 0.42));          // quench: skin drops fast
    hs = lerp(hs, 0.5, seg(p, 0.46, 0.55));           // self-tempering: core heat climbs back out
    hs = lerp(hs, 0.0, seg(p, 0.56, 0.68));
    let hc = lerp(0.8, 0.9, seg(p, 0.0, 0.2));
    hc = lerp(hc, 0.62, seg(p, 0.42, 0.55));
    hc = lerp(hc, 0.0, seg(p, 0.55, 0.66));
    state.surface = hs * ig; state.core = hc * ig;
    const sparkAmt = (0.55 + 0.45 * seg(p, 0.0, 0.18)) * (1 - seg(p, 0.22, 0.3)) * ig;
    const mist = seg(p, 0.26, 0.34) * (1 - seg(p, 0.48, 0.62));
    const scale = seg(p, 0.28, 0.44);
    const sawDown = 1 - seg(p, 0.23, 0.34);
    const wireT = [seg(p, 0.55, 0.62), seg(p, 0.58, 0.65), seg(p, 0.61, 0.68)];
    const tagA = seg(p, 0.64, 0.7);
    const lift = seg(p, 0.76, 0.81) - seg(p, 0.9, 0.94);
    const slide = seg(p, 0.8, 0.9);
    const slingA = seg(p, 0.74, 0.78) * (1 - seg(p, 0.86, 0.9));
    const doorsC = seg(p, 0.93, 0.995);
    const lamp = seg(p, 0.72, 0.86);
    return { sparkAmt, mist, scale, sawDown, wireT, tagA, lift, slide, slingA, doorsC, lamp, hs: state.surface, hc: state.core };
  }

  // ---------- Simulation ----------
  const G = -11;
  const tmpV = new THREE.Vector3();
  function stepSparks(dt, amt, contact) {
    const rate = amt * (small ? 360 : 820);
    let toEmit = rate * dt + Math.random();
    while (toEmit-- > 1) {
      const s = sp[spCursor]; spCursor = (spCursor + 1) % SP;
      s.p.copy(contact).add(tmpV.set((Math.random() - 0.5) * 0.08, Math.random() * 0.05, (Math.random() - 0.5) * 0.1));
      const sp0 = 4 + Math.random() * 7;
      s.v.set((Math.random() - 0.5) * 2.2, 1.2 + Math.random() * 3.2, 0.6 + Math.random()).normalize().multiplyScalar(sp0);
      s.v.z = Math.abs(s.v.z) * 1.4 + 1.5;
      s.life = 0; s.max = 0.45 + Math.random() * 0.9;
    }
    for (let i = 0; i < SP; i++) {
      const s = sp[i], o = i * 6;
      if (s.life >= s.max) { spPos.fill(0, o, o + 6); spCol.fill(0, o, o + 6); continue; }
      s.life += dt;
      s.v.y += G * dt; s.v.multiplyScalar(1 - 0.6 * dt);
      s.p.addScaledVector(s.v, dt);
      if (s.p.y < 0.02) { s.p.y = 0.02; s.v.y *= -0.32; s.v.x *= 0.6; s.v.z *= 0.6; }
      const k = 1 - s.life / s.max;
      const tl = 0.018 + 0.012 * k;
      spPos[o] = s.p.x; spPos[o + 1] = s.p.y; spPos[o + 2] = s.p.z;
      spPos[o + 3] = s.p.x - s.v.x * tl; spPos[o + 4] = s.p.y - s.v.y * tl; spPos[o + 5] = s.p.z - s.v.z * tl;
      const b = k * 2.4;
      spCol[o] = 1.0 * b; spCol[o + 1] = (0.55 + 0.4 * k) * b; spCol[o + 2] = 0.18 * k * b;
      spCol[o + 3] = 0.9 * b * 0.5; spCol[o + 4] = 0.25 * b * 0.5; spCol[o + 5] = 0.0;
    }
    spGeo.attributes.position.needsUpdate = true; spGeo.attributes.color.needsUpdate = true;
  }
  function stepSteam(dt, amt) {
    let toEmit = amt * (small ? 70 : 150) * dt + Math.random() * amt;
    while (toEmit-- > 1) {
      const s = st[stCursor]; stCursor = (stCursor + 1) % ST;
      const a = Math.random() * Math.PI * 2;
      s.p.set(bundle.position.x + (Math.random() - 0.3) * L * 0.8, BY + Math.cos(a) * corner * 0.9, Math.sin(a) * corner * 0.9);
      s.v.set((Math.random() - 0.5) * 0.3, 0.5 + Math.random() * 0.8, (Math.random() - 0.5) * 0.3 + 0.15);
      s.life = 0; s.max = 1.6 + Math.random() * 1.8;
    }
    for (let i = 0; i < ST; i++) {
      const s = st[i];
      if (s.life >= s.max) { stA[i] = 0; continue; }
      s.life += dt; s.p.addScaledVector(s.v, dt); s.v.x += (Math.random() - 0.5) * dt;
      const k = s.life / s.max;
      stPos[i * 3] = s.p.x; stPos[i * 3 + 1] = s.p.y; stPos[i * 3 + 2] = s.p.z;
      stA[i] = Math.sin(Math.PI * k) * 0.1;
      stS[i] = 0.35 + k * 1.1;
    }
    stGeo.attributes.position.needsUpdate = true; stGeo.attributes.aA.needsUpdate = true; stGeo.attributes.aS.needsUpdate = true;
  }

  // ---------- Resize ----------
  function resize() {
    const w = canvas.clientWidth || innerWidth, h = canvas.clientHeight || innerHeight;
    renderer.setSize(w, h, false);
    composer.setSize(w, h);
    bloom.setSize(Math.round(w / 2), Math.round(h / 2));
    camera.aspect = w / h;
    camera.fov = camera.aspect < 0.8 ? 52 : 38;
    // portrait: lift the subject into the top half, text cards sit at the bottom
    if (camera.aspect < 0.8) camera.setViewOffset(w, h, 0, h * 0.17, w, h); else camera.clearViewOffset();
    camera.updateProjectionMatrix();
    stMat.uniforms.uPx.value = renderer.getPixelRatio() * h * 0.5 / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  }
  resize();
  addEventListener('resize', resize);

  // ---------- Loop ----------
  const clock = new THREE.Clock();
  const contact = new THREE.Vector3();
  let frames = 0, fpsT = 0, lowered = false;
  function frame() {
    if (!running) return;
    requestAnimationFrame(frame);
    if (!active) { clock.getDelta(); return; }
    const dt = Math.min(clock.getDelta(), 1 / 30);
    U.uTime.value += dt;
    intro = opts.snap ? 1 : Math.min(1, intro + dt / 2.4);
    shown = opts.snap ? progress : shown + (progress - shown) * Math.min(1, dt * 6);
    const s = computeState(shown);

    U.uHeat.value = s.hs; U.uCore.value = s.hc; U.uScale.value = s.scale;
    hot.intensity = 14 * Math.pow(Math.max(s.hs, s.hc * 0.6), 2) * (0.92 + 0.08 * Math.sin(U.uTime.value * 9));
    hot2.intensity = 10 * s.sparkAmt * (0.7 + 0.3 * Math.random());
    floorMat.roughness = 0.92 - 0.3 * s.mist;
    contMat.envMapIntensity = 0.12 + 0.6 * s.lamp;
    stencilMat.opacity = s.lamp;
    contLamp.intensity = 520 * s.lamp;
    key.intensity = 300 * (0.35 + 0.65 * smooth(clamp(intro * 1.3)));

    // bundle motion
    bundle.position.set(lerp(0, CX + 0.1, s.slide), BY + 0.75 * s.lift, 0);
    slingMat.opacity = s.slingA; for (const sl of slings) sl.visible = s.slingA > 0.01;

    // wires drawn on
    s.wireT.forEach((t, i) => { const g = wires[i].geometry; g.setDrawRange(0, Math.floor(g.index.count * t / 3) * 3); });
    tagMat.opacity = s.tagA; tag.visible = s.tagA > 0.01; tagString.visible = s.tagA > 0.3;
    tag.rotation.z = 0.03 + Math.sin(U.uTime.value * 1.3) * 0.03 * s.tagA;

    // saw
    const sawY = BY + flat + 1.05 - 0.28 + (1 - s.sawDown) * 4.5;
    saw.position.set(SAW_X, sawY, 0);
    sawDisc.rotation.x += dt * 18; // spin around its own axis (local z after rotation.y)
    saw.visible = s.sawDown > 0.001;
    contact.set(SAW_X, BY + flat - 0.02, 0.15);
    stepSparks(dt, s.sawDown > 0.6 ? s.sparkAmt : 0, contact);
    stepSteam(dt, s.mist);

    // doors
    for (const d of doors) d.pivot.rotation.y = d.sgn * lerp(-1.9, 0, s.doorsC);

    // camera
    cameraAt(shown);
    pSm.lerp(pointer, Math.min(1, dt * 3));
    const drift = Math.sin(U.uTime.value * 0.25) * 0.15;
    camera.position.copy(camPos).add(tmpV.set(pSm.x * 0.45 + drift, -pSm.y * 0.25, 0));
    camera.lookAt(camTgt);

    composer.render();

    // adaptive quality: drop bloom/DPR if slow
    frames++; fpsT += dt;
    if (!lowered && fpsT > 2.5) {
      if (frames / fpsT < 38) { renderer.setPixelRatio(1); resize(); bloom.strength = 0.7; lowered = true; }
      frames = 0; fpsT = 0;
    }
  }
  requestAnimationFrame(frame);

  return {
    setProgress(p) { progress = clamp(p); },
    setPointer(x, y) { pointer.set(x, y); },
    setActive(v) { active = v; },
    temps() {
      return { surface: Math.round(30 + 1080 * state.surface), core: Math.round(30 + 1080 * state.core) };
    },
    jump(p) { progress = shown = clamp(p); intro = 1; },
    dispose() { running = false; renderer.dispose(); },
  };
}
