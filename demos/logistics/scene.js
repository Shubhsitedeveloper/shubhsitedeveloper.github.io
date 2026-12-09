// scene.js — "The Night Run": hero three.js scene for the ROUTEX logistics demo.
// Contract: export async function createScene(canvas, opts) -> { setProgress, resize, pause, resume, dispose }
// Everything is procedural (no downloaded models or textures). three r160 via the page importmap.

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/* ------------------------------------------------------------------ helpers */
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// World layout (metres). Truck drives toward -Z, world scrolls toward +Z. India drives on the left.
const ROAD = {
  laneDiv: 1.75, leftEdge: -1.95, medEdge: 5.45, medA: 6.6, medB: 10.6, poleX: 8.6,
  oppEdgeIn: 11.75, oppDiv: 15.45, oppEdgeOut: 19.15,
};
const LAMP_SPACING = 32;
const LAMP_Y = 9.72;
const LAMP_ARM = 4.0;
const DASH = 12;
const WRAP = 4800; // common multiple of every periodic pattern (12, 32, 64, 200)

/* --------------------------------------------------------------- shared GLSL */
const GLSL_NOISE = /* glsl */`
float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float vnoise(vec2 p){ vec2 i = floor(p); vec2 f = fract(p); vec2 u = f*f*(3.0-2.0*f);
  return mix(mix(hash12(i), hash12(i+vec2(1.0,0.0)), u.x), mix(hash12(i+vec2(0.0,1.0)), hash12(i+vec2(1.0,1.0)), u.x), u.y); }
float fbm3(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 3; i++){ s += a * vnoise(p); p = p * 2.07 + 13.1; a *= 0.5; } return s; }
`;

const LAMP_PARS = /* glsl */`
uniform float uTravel;
uniform float uLampSpacing;
uniform float uLampY;
uniform vec2 uLampX;
uniform vec3 uLampColor;
uniform float uLampLevel;
uniform float uTime;
uniform vec3 uHeadPos;
varying vec3 vLampW;
`;

// Infinite row of median street lamps, evaluated analytically (nearest 3 poles x 2 arms) and fed
// through three's own BRDF so paint, glass and asphalt all react physically to the passing lamps.
const LAMP_LOOP = /* glsl */`
#if defined( RE_Direct )
if (uLampLevel > 0.001) {
  float lph = mod(uTravel, uLampSpacing);
  float lkc = floor((vLampW.z - lph) / uLampSpacing + 0.5);
  for (int li = -1; li <= 1; li++) {
    float lz = lph + (lkc + float(li)) * uLampSpacing;
    float lfade = 1.0 - smoothstep(1.0, 1.5, abs(lz - vLampW.z) / uLampSpacing);
    for (int lj = 0; lj < 2; lj++) {
      vec3 lw = vec3(lj == 0 ? uLampX.x : uLampX.y, uLampY, lz);
      vec3 lv = (viewMatrix * vec4(lw, 1.0)).xyz;
      vec3 lvec = lv - geometryPosition;
      float ld2 = max(dot(lvec, lvec), 0.6);
      directLight.direction = lvec * inversesqrt(ld2);
      vec3 ldw = normalize(vLampW - lw);
      float lcone = 0.2 + 0.8 * smoothstep(0.1, 0.8, -ldw.y);
      directLight.color = uLampColor * (uLampLevel * lfade * lcone / ld2);
      RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
    }
  }
}
#endif
`;

/* -------------------------------------------------------------- font loader */
async function loadFont() {
  try {
    if (typeof FontFace === 'undefined' || !document.fonts) return null;
    const url = new URL('./assets/fonts/archivo.woff2', import.meta.url).href;
    const ff = new FontFace('RoutexSceneArchivo', `url(${url}) format("woff2")`, { weight: '100 900', stretch: '62% 125%' });
    const loaded = await Promise.race([ff.load(), new Promise((r) => setTimeout(() => r(null), 2500))]);
    if (!loaded) return null;
    document.fonts.add(ff);
    return 'RoutexSceneArchivo';
  } catch (e) { return null; }
}

function setFont(ctx, fam, weight, px, stretch = 'expanded') {
  if (fam) {
    ctx.font = `${weight} ${stretch} ${px}px "${fam}"`;
    if ('fontStretch' in ctx) ctx.fontStretch = stretch;
  } else {
    ctx.font = `${weight >= 700 ? 900 : weight} ${px}px "Arial Black", "Helvetica Neue", Arial, sans-serif`;
  }
}
// Draws `text` with its cap height = capH (px). Returns drawn width. Fallback fonts are widened.
function drawWord(ctx, text, fam, weight, capH, x, y, align = 'center', maxW = Infinity, stretch = 'expanded', spacing = 0) {
  setFont(ctx, fam, weight, 200, stretch);
  const m = ctx.measureText(text);
  const asc = m.actualBoundingBoxAscent || 140;
  let px = 200 * capH / asc;
  setFont(ctx, fam, weight, px, stretch);
  const widen = fam ? 1 : (stretch === 'expanded' ? 1.22 : 0.86);
  const chars = [...text];
  const sp = spacing * px;
  const widthOf = () => chars.reduce((w, c) => w + ctx.measureText(c).width, 0) + sp * (chars.length - 1);
  let w = (spacing ? widthOf() : ctx.measureText(text).width) * widen;
  let s = 1;
  if (w > maxW) { s = maxW / w; w = maxW; }
  ctx.save();
  let x0 = align === 'center' ? x - w / 2 : align === 'right' ? x - w : x;
  ctx.translate(x0, y);
  ctx.scale(widen * s, s);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  if (spacing) { let cx = 0; for (const c of chars) { ctx.fillText(c, cx, 0); cx += ctx.measureText(c).width + sp; } }
  else ctx.fillText(text, 0, 0);
  ctx.restore();
  return w;
}

function canvasTex(c, srgb = true, aniso = 8) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = aniso;
  t.needsUpdate = true;
  return t;
}
function makeCanvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }

/* ----------------------------------------------------------- geometry utils */
const _geoCache = new Map();
function rbox(w, h, d, r = 0.03, seg = 3) {
  const key = [w, h, d, r, seg].join('|');
  if (!_geoCache.has(key)) _geoCache.set(key, new RoundedBoxGeometry(w, h, d, seg, Math.min(r, w / 2 - 1e-3, h / 2 - 1e-3, d / 2 - 1e-3)));
  return _geoCache.get(key);
}

// Corrugated steel panel with flat-shaded trapezoid ribs. along/up/out are unit vectors.
function corrugated({ origin, along, up, out, len, h, pitch = 0.278, depth = 0.034, flipU = false }) {
  const prof = [[0, 0], [0.34, 0], [0.48, -1], [0.84, -1], [0.98, 0]];
  const pts = [];
  const n = Math.max(1, Math.round(len / pitch));
  const p = len / n;
  for (let i = 0; i < n; i++) for (let k = 0; k < prof.length; k++) pts.push([(i + prof[k][0]) * p, prof[k][1] * depth]);
  pts.push([len, 0]);
  const pos = [], nor = [], uv = [];
  const tmp = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), d = new THREE.Vector3();
  const P = (s, z, t, out3) => out3.copy(origin).addScaledVector(along, s).addScaledVector(up, t).addScaledVector(out, z);
  const U = (s) => (flipU ? 1 - s / len : s / len);
  for (let i = 0; i < pts.length - 1; i++) {
    const [s0, z0] = pts[i], [s1, z1] = pts[i + 1];
    const ds = s1 - s0, dz = z1 - z0;
    const nn = tmp.copy(out).multiplyScalar(ds).addScaledVector(along, -dz).normalize();
    P(s0, z0, 0, a); P(s1, z1, 0, b); P(s1, z1, h, c); P(s0, z0, h, d);
    const cr = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a));
    const quad = cr.dot(nn) >= 0 ? [a, b, c, a, c, d] : [a, c, b, a, d, c];
    const uvs = cr.dot(nn) >= 0
      ? [[U(s0), 0], [U(s1), 0], [U(s1), 1], [U(s0), 0], [U(s1), 1], [U(s0), 1]]
      : [[U(s0), 0], [U(s1), 1], [U(s1), 0], [U(s0), 0], [U(s0), 1], [U(s1), 1]];
    for (let k = 0; k < 6; k++) { pos.push(quad[k].x, quad[k].y, quad[k].z); nor.push(nn.x, nn.y, nn.z); uv.push(uvs[k][0], uvs[k][1]); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return g;
}

// Planar quad from 4 corners (counter-clockwise seen from the front) with explicit uvs.
function quadGeo(p0, p1, p2, p3, uv = [[0, 0], [1, 0], [1, 1], [0, 1]]) {
  const g = new THREE.BufferGeometry();
  const P = [p0, p1, p2, p0, p2, p3];
  const UVs = [uv[0], uv[1], uv[2], uv[0], uv[2], uv[3]];
  const n = new THREE.Vector3().subVectors(p1, p0).cross(new THREE.Vector3().subVectors(p2, p0)).normalize();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P.flatMap((v) => [v.x, v.y, v.z]), 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(P.flatMap(() => [n.x, n.y, n.z]), 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(UVs.flat(), 2));
  return g;
}

// sphere-like blobs: use radial normals so low-poly foliage shades softly
function smoothBlob(g) {
  const p = g.attributes.position, n = g.attributes.normal, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).normalize(); n.setXYZ(i, v.x, v.y, v.z); }
  n.needsUpdate = true; return g;
}
function cleanGeo(g) {
  let r = g.index ? g.toNonIndexed() : g.clone();
  for (const k of Object.keys(r.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) r.deleteAttribute(k);
  if (!r.attributes.uv) r.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(r.attributes.position.count * 2), 2));
  r.clearGroups();
  return r;
}
function colorize(g, col) {
  const n = g.attributes.position.count; const a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = col[0]; a[i * 3 + 1] = col[1]; a[i * 3 + 2] = col[2]; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}
// Merge a list of [geometry, matrix, color?] into one non-indexed geometry.
function mergeList(list, withColor = false) {
  const gs = list.map(([g, m, col]) => {
    const c = cleanGeo(g); if (m) c.applyMatrix4(m);
    if (withColor) { if (c.attributes.color) c.deleteAttribute('color'); colorize(c, col || [1, 1, 1]); }
    else if (c.attributes.color) c.deleteAttribute('color');
    return c;
  });
  return mergeGeometries(gs, false);
}
const M4 = () => new THREE.Matrix4();
const TRS = (x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) =>
  M4().compose(V3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), V3(sx, sy, sz));

/* ------------------------------------------------------------------ shaders */
const GLOW_VS = /* glsl */`
uniform vec3 uDir; uniform float uDirPow; uniform float uDirMin; uniform float uFogDensity;
varying vec2 vUv; varying vec3 vCol;
void main(){
  vUv = uv;
  vec4 wc = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  vec4 mv = viewMatrix * wc;
  float sx = length(instanceMatrix[0].xyz); float sy = length(instanceMatrix[1].xyz);
  mv.xy += position.xy * vec2(sx, sy);
  gl_Position = projectionMatrix * mv;
  float dirI = 1.0;
  if (uDirPow > 0.0) {
    vec3 dw = normalize(mat3(modelMatrix) * uDir);
    float facing = dot(normalize(cameraPosition - wc.xyz), dw);
    dirI = mix(uDirMin, 1.0, pow(max(facing, 0.0), uDirPow));
  }
  float dist = -mv.z;
  float fog = exp(-pow(uFogDensity * 0.55 * dist, 2.0));
  vec3 col = vec3(1.0);
  #ifdef USE_INSTANCING_COLOR
  col = instanceColor;
  #endif
  vCol = col * dirI * fog * smoothstep(0.4, 2.0, dist);
}`;
const GLOW_FS = /* glsl */`
uniform float uIntensity; uniform float uCore; uniform float uHalo;
varying vec2 vUv; varying vec3 vCol;
void main(){
  vec2 p = (vUv - 0.5) * 2.0;
  float r2 = dot(p, p);
  float a = exp(-r2 * uCore) + uHalo * exp(-r2 * 3.5);
  a *= 1.0 - smoothstep(0.55, 1.0, r2);
  gl_FragColor = vec4(vCol * a * uIntensity, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const SKY_VS = /* glsl */`
varying vec3 vDir;
void main(){ vDir = position; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; gl_Position.z = gl_Position.w * 0.99999; }`;
const SKY_FS = /* glsl */`
uniform float uDawn; uniform vec3 uSunDir; uniform float uTime;
varying vec3 vDir;
${GLSL_NOISE}
void main(){
  vec3 d = normalize(vDir);
  float h = d.y; float hc = max(h, 0.0);
  float a = clamp(uDawn * 2.0, 0.0, 1.0);
  float b = clamp(uDawn * 2.0 - 1.0, 0.0, 1.0);
  vec3 zen = mix(mix(vec3(0.0022,0.0036,0.0085), vec3(0.006,0.014,0.042), a), vec3(0.018,0.052,0.150), b);
  vec3 hor = mix(mix(vec3(0.014,0.021,0.040), vec3(0.055,0.080,0.150), a), vec3(0.20,0.24,0.27), b);
  float g = pow(1.0 - hc, 5.0);
  vec3 col = mix(zen, hor, g);
  vec3 sd = normalize(uSunDir);
  vec2 dh = normalize(d.xz + 1e-5); vec2 sh = normalize(sd.xz + 1e-5);
  float az = max(dot(dh, sh), 0.0);
  vec3 warm = vec3(1.0, 0.624, 0.341);
  vec3 hot = vec3(1.0, 0.40, 0.12);
  // pre-dawn blue band, then warm dawn band concentrated toward the sun azimuth
  col += vec3(0.03, 0.05, 0.10) * exp(-hc * 5.0) * (0.4 + 0.6 * az * az) * a * (1.0 - b);
  col += warm * exp(-hc * 7.0) * (0.10 + 0.9 * pow(az, 2.5)) * 0.95 * b;
  col += hot * exp(-hc * 22.0) * pow(az, 10.0) * 1.6 * b;
  // faint amber light-pollution dome over distant towns at night
  col += vec3(0.030, 0.016, 0.006) * exp(-hc * 14.0) * (1.0 - uDawn) * (0.6 + 0.4 * vnoise(vec2(atan(d.x, d.z) * 3.0, 0.0)));
  // thin stratus clouds
  vec2 cp = d.xz / (hc + 0.08);
  float cn = fbm3(cp * 0.55 + vec2(uTime * 0.004, 0.0));
  float cover = smoothstep(0.52, 0.78, cn) * smoothstep(0.01, 0.06, h) * (1.0 - smoothstep(0.18, 0.5, h));
  vec3 cloudNight = vec3(0.018, 0.016, 0.017);
  vec3 cloudDawn = mix(vec3(0.10, 0.11, 0.12), warm * 1.3, pow(az, 2.0));
  col = mix(col, mix(cloudNight, cloudDawn, b) + vec3(0.02, 0.03, 0.06) * a * (1.0 - b), cover * 0.75);
  // sun disc + glow
  float cosA = dot(d, sd);
  float disc = smoothstep(0.99986, 0.99992, cosA);
  col += vec3(40.0, 22.0, 10.0) * disc * b;
  col += hot * pow(max(cosA, 0.0), 900.0) * 6.0 * b + warm * pow(max(cosA, 0.0), 40.0) * 0.35 * b;
  if (h < 0.0) col = mix(col, hor * 0.7, smoothstep(0.0, -0.05, h));
  col *= 1.0 + (hash12(gl_FragCoord.xy) - 0.5) * 0.08;
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/* ============================================================== createScene */
export async function createScene(canvas, opts = {}) {
  const o = Object.assign({ brand: 'ROUTEX', tagline: 'LOGISTICS', quality: 'high', reducedMotion: false }, opts || {});
  const HIGH = o.quality !== 'low';
  const RM = !!o.reducedMotion;
  const BRAND = String(o.brand || 'ROUTEX').toUpperCase();
  const TAG = String(o.tagline || 'LOGISTICS').toUpperCase();

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: !HIGH, alpha: false, stencil: false, powerPreference: 'high-performance' });
  } catch (e) {
    throw new Error('WebGL unavailable: ' + (e && e.message ? e.message : e));
  }
  const gl = renderer.getContext();
  if (!gl) throw new Error('WebGL unavailable');
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setClearColor(0x07090d, 1);
  renderer.info.autoReset = false;
  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());

  const fam = await loadFont();

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x0a0f18, 0.0045);
  const camera = new THREE.PerspectiveCamera(32, 16 / 9, 0.2, 2400);
  scene.add(camera);

  /* ---------------------------------------------------------- shared uniforms */
  const U = {
    uTime: { value: 0 }, uTravel: { value: 0 }, uDawn: { value: 0 },
    uLampSpacing: { value: LAMP_SPACING }, uLampY: { value: LAMP_Y - 0.12 },
    uLampX: { value: new THREE.Vector2(ROAD.poleX - LAMP_ARM, ROAD.poleX + LAMP_ARM) },
    uLampColor: { value: new THREE.Color(1.0, 0.56, 0.22).multiplyScalar(300) },
    uLampLevel: { value: 1 },
    uHeadPos: { value: V3(0, 1.36, -6.5) },
    uSunDir: { value: V3(0.62, -0.05, 0.78).normalize() },
    uFogDensity: { value: 0.0045 },
    uFogColor: { value: new THREE.Color() },
    uGps: { value: 0 }, uRetro: { value: 2.5 }, uSpeed: { value: 16 }, uPR: { value: 1 },
    uLiveryGlow: { value: 0.0 }, uRoadSpec: { value: 0.015 },
  };
  const disposables = new Set();
  const track = (x) => { if (x) disposables.add(x); return x; };

  // Inject the analytic lamp row (+ optional extra GLSL) into a built-in lit material.
  function lit(mat, key = 'base', extra = null) {
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, {
        uTravel: U.uTravel, uLampSpacing: U.uLampSpacing, uLampY: U.uLampY, uLampX: U.uLampX,
        uLampColor: U.uLampColor, uLampLevel: U.uLampLevel, uTime: U.uTime, uHeadPos: U.uHeadPos,
      }, extra && extra.uniforms ? extra.uniforms : {});
      sh.vertexShader = 'varying vec3 vLampW;\n' + sh.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
        vec4 lampWP = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          lampWP = instanceMatrix * lampWP;
        #endif
        vLampW = (modelMatrix * lampWP).xyz;`);
      let fs = LAMP_PARS + GLSL_NOISE + (extra && extra.pars ? extra.pars : '') + sh.fragmentShader;
      fs = fs.replace('#include <lights_fragment_begin>', '#include <lights_fragment_begin>\n' + LAMP_LOOP);
      if (extra && extra.replace) for (const [a, b] of extra.replace) fs = fs.replace(a, b);
      sh.fragmentShader = fs;
    };
    mat.customProgramCacheKey = () => 'nightrun-' + key;
    return track(mat);
  }

  /* --------------------------------------------------------------- materials */
  const std = (p) => new THREE.MeshStandardMaterial(p);
  const phys = (p) => new THREE.MeshPhysicalMaterial(p);
  const M = {
    paint: lit(phys({ color: 0xe8e6e1, roughness: 0.3, metalness: 0.02, clearcoat: 1, clearcoatRoughness: 0.06 }), 'paint'),
    accent: lit(phys({ color: 0xff5b14, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.08, emissive: 0xff5b14, emissiveIntensity: 0.35 }), 'accent'),
    trim: lit(std({ color: 0x0c0d10, roughness: 0.5, metalness: 0.25 }), 'trim'),
    trimDS: lit(std({ color: 0x0c0d10, roughness: 0.55, metalness: 0.2, side: THREE.DoubleSide }), 'trimds'),
    trimSoft: lit(std({ color: 0x15171b, roughness: 0.75, metalness: 0.0 }), 'trimSoft'),
    chrome: lit(std({ color: 0xdfe3e8, roughness: 0.1, metalness: 1.0 }), 'chrome'),
    alu: lit(std({ color: 0xc3c8cf, roughness: 0.28, metalness: 0.9 }), 'alu'),
    glass: lit(phys({ color: 0x0a0e14, roughness: 0.03, metalness: 0.0, ior: 1.9, clearcoat: 1, clearcoatRoughness: 0.0, envMapIntensity: 2.2 }), 'glass'),
    mirror: lit(std({ color: 0x9aa4b0, roughness: 0.02, metalness: 1.0 }), 'mirror'),
    frame: lit(phys({ color: 0x2a2f37, roughness: 0.42, metalness: 0.35, clearcoat: 0.6, clearcoatRoughness: 0.2 }), 'frame'),
    chassis: lit(std({ color: 0x121418, roughness: 0.6, metalness: 0.45 }), 'chassis'),
    rubber: lit(std({ color: 0x0b0c0e, roughness: 0.92, metalness: 0.0 }), 'rubber'),
    plate: lit(std({ color: 0xf2c418, roughness: 0.35, metalness: 0.1, emissive: 0xf2c418, emissiveIntensity: 0.06 }), 'plate'),
  };
  // Emissive lamp materials (HDR so only these feed the bloom)
  const emis = (r, g, b) => track(new THREE.MeshBasicMaterial({ color: new THREE.Color(r, g, b) }));
  const L = {
    head: emis(9, 9, 9.6), drl: emis(14, 14.5, 16), amber: emis(10, 4.2, 0.5), tail: emis(9, 0.25, 0.1),
    redDim: emis(5, 0.12, 0.05), fog: emis(5, 4.6, 3.8), sideAmber: emis(7, 3.0, 0.35), dash: emis(0.25, 0.6, 0.7),
  };

  /* ----------------------------------------------------------- livery canvases */
  const texScale = HIGH ? 1 : 0.5;
  function liverySide() {
    const W = Math.round(4096 * texScale), H = Math.round(1000 * texScale);
    const c = makeCanvas(W, H), e = makeCanvas(W >> 1, H >> 1);
    const x = c.getContext('2d'), ex = e.getContext('2d');
    let g = x.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#343a44'); g.addColorStop(0.55, '#282d35'); g.addColorStop(1, '#1e2228');
    x.fillStyle = g; x.fillRect(0, 0, W, H);
    const r = rng(7);
    for (let i = 0; i < 260; i++) { x.fillStyle = `rgba(255,255,255,${0.004 + r() * 0.012})`; x.fillRect(r() * W, 0, 1 + r() * 3 * texScale, H * (0.25 + r() * 0.75)); }
    for (let i = 0; i < 140; i++) { x.fillStyle = `rgba(0,0,0,${0.03 + r() * 0.05})`; const yy = H * (0.6 + r() * 0.4); x.fillRect(r() * W, yy, (2 + r() * 6) * texScale, H - yy); }
    g = x.createLinearGradient(0, H * 0.7, 0, H); g.addColorStop(0, 'rgba(24,18,12,0)'); g.addColorStop(1, 'rgba(24,18,12,0.5)');
    x.fillStyle = g; x.fillRect(0, 0, W, H);
    ex.fillStyle = '#000'; ex.fillRect(0, 0, e.width, e.height);
    // brand word (wide, heavy), tagline letter-spaced under it, right-aligned
    const capH = H * 0.34, base = H * 0.60, cx = W * 0.5;
    x.fillStyle = '#f3f1ec';
    const ww = drawWord(x, BRAND, fam, 800, capH, cx, base, 'center', W * 0.78);
    ex.fillStyle = '#fff';
    ex.save(); ex.scale(0.5, 0.5); drawWord(ex, BRAND, fam, 800, capH, cx, base, 'center', W * 0.78); ex.restore();
    const tagH = capH * 0.15, tagY = base + capH * 0.36;
    x.fillStyle = '#c9ccd2';
    const tw = drawWord(x, TAG, fam, 600, tagH, cx + ww / 2, tagY, 'right', ww, 'expanded', 0.55);
    ex.fillStyle = 'rgba(255,255,255,0.6)';
    ex.save(); ex.scale(0.5, 0.5); drawWord(ex, TAG, fam, 600, tagH, cx + ww / 2, tagY, 'right', ww, 'expanded', 0.55); ex.restore();
    // small orange square accent before the tagline
    if (tw < ww - tagH * 3) { x.fillStyle = '#ff5b14'; x.fillRect(cx - ww / 2, tagY - tagH, tagH * 1.0, tagH); }
    // thin safety-orange stripe at world y = 1.75 m (panel spans 1.46 .. 3.83 m)
    const sy = H * (1 - (1.75 - 1.46) / 2.37);
    x.fillStyle = '#ff5b14'; x.fillRect(0, sy - H * 0.009, W, H * 0.018);
    ex.fillStyle = '#ff5b14'; ex.fillRect(0, (sy - H * 0.009) / 2, e.width, H * 0.009);
    // small spec text
    x.fillStyle = 'rgba(220,224,230,0.55)';
    drawWord(x, '32 FT  ·  CLOSED BODY  ·  GPS TRACKED', fam, 500, H * 0.022, W * 0.035, sy - H * 0.05, 'left', W * 0.4, 'normal', 0.12);
    return { map: canvasTex(c, true, maxAniso), em: canvasTex(e, true, maxAniso) };
  }
  function liveryRear() {
    const S = Math.round(1024 * texScale);
    const c = makeCanvas(S, S), x = c.getContext('2d');
    const g = x.createLinearGradient(0, 0, 0, S); g.addColorStop(0, '#323841'); g.addColorStop(1, '#1f232a');
    x.fillStyle = g; x.fillRect(0, 0, S, S);
    const r = rng(3);
    for (let i = 0; i < 80; i++) { x.fillStyle = `rgba(255,255,255,${0.004 + r() * 0.01})`; x.fillRect(r() * S, 0, 1 + r() * 2, S * (0.3 + r() * 0.7)); }
    x.fillStyle = '#f3f1ec';
    const ww = drawWord(x, BRAND, fam, 800, S * 0.085, S / 2, S * 0.36, 'center', S * 0.7);
    x.fillStyle = '#c9ccd2';
    drawWord(x, TAG, fam, 600, S * 0.017, S / 2 + ww / 2, S * 0.36 + S * 0.042, 'right', ww, 'expanded', 0.55);
    const sy = S * (1 - (1.75 - 1.49) / 2.26);
    x.fillStyle = '#ff5b14'; x.fillRect(0, sy - S * 0.006, S, S * 0.012);
    return canvasTex(c, true, maxAniso);
  }
  function liveryRoof() {
    const W = Math.round(2048 * texScale), H = Math.round(512 * texScale);
    const c = makeCanvas(W, H), x = c.getContext('2d');
    x.fillStyle = '#2b3038'; x.fillRect(0, 0, W, H);
    for (let i = 1; i < 8; i++) { x.fillStyle = 'rgba(0,0,0,0.35)'; x.fillRect(W * i / 8 - 1, 0, 2, H); x.fillStyle = 'rgba(255,255,255,0.05)'; x.fillRect(W * i / 8 + 1, 0, 2, H); }
    for (let i = 0; i < 60; i++) { x.fillStyle = 'rgba(255,255,255,0.025)'; x.fillRect(0, (i / 60) * H, W, 1); }
    x.fillStyle = '#ff5b14'; x.fillRect(0, H * 0.06, W, H * 0.025); x.fillRect(0, H * 0.915, W, H * 0.025);
    x.fillStyle = '#eeece7';
    drawWord(x, BRAND, fam, 800, H * 0.42, W / 2, H * 0.71, 'center', W * 0.8);
    return canvasTex(c, true, maxAniso);
  }
  function cabSide() {
    const S = Math.round(1024 * texScale);
    const c = makeCanvas(S, S), x = c.getContext('2d');
    // uv: u = (z + 6.39) / 2.43 (front -> back), v = (y - 1.01) / 2.38
    const Ux = (z) => ((z + 6.39) / 2.43) * S, Vy = (y) => S - ((y - 1.01) / 2.38) * S;
    x.fillStyle = '#ebe9e4'; x.fillRect(0, 0, S, S);
    // lower graphite skirt
    x.fillStyle = '#1b1e23'; x.fillRect(0, Vy(1.36), S, S);
    // orange line continuing the container stripe
    x.fillStyle = '#ff5b14'; x.fillRect(0, Vy(1.78), S, Vy(1.72) - Vy(1.78));
    // door seams
    x.strokeStyle = 'rgba(30,32,36,0.85)'; x.lineWidth = 3 * texScale;
    x.beginPath();
    x.moveTo(Ux(-6.12), Vy(1.36)); x.lineTo(Ux(-6.12), Vy(2.38)); x.lineTo(Ux(-5.95), Vy(3.12)); x.lineTo(Ux(-4.86), Vy(3.12)); x.lineTo(Ux(-4.86), Vy(1.36));
    x.stroke();
    // handle recess
    x.fillStyle = 'rgba(40,42,46,0.7)'; x.fillRect(Ux(-5.12), Vy(2.36), Ux(-4.94) - Ux(-5.12), Vy(2.31) - Vy(2.36));
    // vents behind the door
    x.fillStyle = 'rgba(25,27,31,0.8)';
    for (let i = 0; i < 6; i++) x.fillRect(Ux(-4.62), Vy(2.95 - i * 0.07), Ux(-4.22) - Ux(-4.62), 4 * texScale);
    return canvasTex(c, true, maxAniso);
  }
  function badge() {
    const c = makeCanvas(1024, 160), x = c.getContext('2d');
    x.clearRect(0, 0, 1024, 160); x.fillStyle = '#ffffff';
    drawWord(x, BRAND, fam, 800, 92, 512, 126, 'center', 980);
    return canvasTex(c, true, maxAniso);
  }
  function shadowTex() {
    const c = makeCanvas(256, 1024), x = c.getContext('2d');
    x.fillStyle = '#000'; x.fillRect(0, 0, 256, 1024);
    if ('filter' in x) x.filter = 'blur(26px)';
    x.fillStyle = 'rgb(235,235,235)';
    x.fillRect(48, 60, 160, 904);
    if ('filter' in x) x.filter = 'blur(10px)';
    x.fillStyle = 'rgb(255,255,255)';
    for (const z of [0.115, 0.6, 0.73]) { x.fillRect(30, 1024 * z - 34, 36, 68); x.fillRect(190, 1024 * z - 34, 36, 68); }
    const t = canvasTex(c, false, 1); return t;
  }

  const side = liverySide();
  const T = { side, rear: liveryRear(), roof: liveryRoof(), cab: cabSide(), badge: badge(), shadow: shadowTex() };
  Object.values(T).forEach((t) => t.map ? (track(t.map), track(t.em)) : track(t));

  M.container = lit(phys({ map: side.map, emissiveMap: side.em, emissive: 0xffffff, emissiveIntensity: 0.06, roughness: 0.4, metalness: 0.18, clearcoat: 0.55, clearcoatRoughness: 0.18 }), 'container');
  M.rear = lit(phys({ map: T.rear, roughness: 0.42, metalness: 0.18, clearcoat: 0.5, clearcoatRoughness: 0.2 }), 'rear');
  M.roof = lit(phys({ map: T.roof, roughness: 0.5, metalness: 0.2, clearcoat: 0.3, clearcoatRoughness: 0.3 }), 'roof');
  M.cabSide = lit(phys({ map: T.cab, roughness: 0.3, metalness: 0.02, clearcoat: 1, clearcoatRoughness: 0.06 }), 'cabside');
  M.badge = lit(std({ map: T.badge, transparent: true, roughness: 0.25, metalness: 0.7, color: 0xf4f4f4, emissive: 0xffffff, emissiveMap: T.badge, emissiveIntensity: 0.25, depthWrite: false }), 'badge');

  /* ================================================================ TRUCK */
  const truck = new THREE.Group();
  truck.name = 'truck';
  scene.add(truck);
  const staticParts = []; // [geometry(local to truck), material]
  const add = (geo, mat, m) => { staticParts.push([geo, mat, m || null]); };

  const CAB = { W: 2.45, front: -6.3, D: 2.25, bottom: 1.1, H: 2.2, bevel: 0.09, bt: 0.1 };
  // --- cab shell: side profile extruded across the width with bevelled (rounded) edges
  {
    const s = new THREE.Shape();
    // shape coords: x = -d (d = metres back from the cab front), y = height above cab bottom
    const P = (d, h) => [-d, h];
    s.moveTo(...P(0.04, 0));
    s.lineTo(...P(0.0, 0.12));
    s.lineTo(...P(0.0, 0.95));
    s.quadraticCurveTo(...P(0.0, 1.06), ...P(0.03, 1.1));
    s.lineTo(...P(0.27, 1.98));
    s.quadraticCurveTo(...P(0.33, 2.2), ...P(0.6, 2.2));
    s.lineTo(...P(2.13, 2.2));
    s.quadraticCurveTo(...P(2.25, 2.2), ...P(2.25, 2.06));
    s.lineTo(...P(2.25, 0.0));
    s.lineTo(...P(0.04, 0));
    const depth = CAB.W - 2 * CAB.bt;
    const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelThickness: CAB.bt, bevelSize: CAB.bevel, bevelSegments: 5, curveSegments: 14, steps: 1 });
    g.rotateY(Math.PI / 2);
    g.translate(-depth / 2, CAB.bottom, CAB.front);
    // uv for every vertex from world z/y (used by the side caps)
    const pos = g.attributes.position, uv = g.attributes.uv;
    for (let i = 0; i < pos.count; i++) uv.setXY(i, (pos.getZ(i) + 6.39) / 2.43, (pos.getY(i) - 1.01) / 2.38);
    // split groups: 0 = caps (cab sides), 1 = walls (front, roof, back)
    for (const gr of g.groups) {
      const sub = new THREE.BufferGeometry();
      for (const k of ['position', 'normal', 'uv']) {
        const a = g.attributes[k];
        sub.setAttribute(k, new THREE.BufferAttribute(a.array.slice(gr.start * a.itemSize, (gr.start + gr.count) * a.itemSize), a.itemSize));
      }
      add(sub, gr.materialIndex === 0 ? M.cabSide : M.paint);
    }
  }
  const CF = CAB.front - CAB.bevel; // front surface z (-6.39)
  // windscreen (on the raked face)
  const rake = { d0: 0.03, h0: 1.1, d1: 0.27, h1: 1.98 };
  const rakeAng = Math.atan2(rake.d1 - rake.d0, rake.h1 - rake.h0); // lean back
  const rakeN = V3(0, Math.sin(rakeAng), -Math.cos(rakeAng));
  function onRake(t, off) { // point on the raked face, t 0..1 bottom->top, off = outward offset from shell surface
    const d = lerp(rake.d0, rake.d1, t), h = lerp(rake.h0, rake.h1, t);
    return V3(0, CAB.bottom + h, CAB.front + d).addScaledVector(rakeN, CAB.bevel + off);
  }
  function roundedRectShape(w, h, r) {
    const s = new THREE.Shape(); const x = -w / 2, y = -h / 2;
    s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r); s.lineTo(x + w, y + h - r);
    s.quadraticCurveTo(x + w, y + h, x + w - r, y + h); s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r);
    s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y); return s;
  }
  const rakeBasis = (center) => {
    const yA = V3(0, Math.cos(rakeAng), Math.sin(rakeAng));
    const zA = rakeN.clone();
    const xA = new THREE.Vector3().crossVectors(yA, zA);
    return M4().makeBasis(xA, yA, zA).setPosition(center);
  };
  {
    const len = Math.hypot(rake.d1 - rake.d0, rake.h1 - rake.h0);
    const g = new THREE.ShapeGeometry(roundedRectShape(2.2, len * 0.9, 0.11), 6);
    add(g, M.glass, rakeBasis(onRake(0.52, 0.008)));
    // black ceramic frit border
    const g2 = new THREE.ShapeGeometry(roundedRectShape(2.3, len * 0.98, 0.13), 6);
    add(g2, M.trim, rakeBasis(onRake(0.5, 0.003)));
    // wipers
    for (const sx of [-0.55, 0.45]) {
      const gw = rbox(0.9, 0.025, 0.025, 0.01, 1);
      add(gw, M.trim, rakeBasis(onRake(0.1, 0.03)).multiply(TRS(sx, 0, 0, 0, 0, 0.22)));
    }
  }
  // sun visor + roof markers
  {
    const c = onRake(1.0, 0.0);
    add(rbox(2.34, 0.07, 0.42, 0.03), M.trim, TRS(0, c.y + 0.06, c.z - 0.1, 0.12, 0, 0));
    for (let i = 0; i < 5; i++) {
      const x = -0.84 + i * 0.42;
      add(rbox(0.16, 0.05, 0.07, 0.02), L.amber, TRS(x, c.y + 0.115, c.z - 0.27, 0.12, 0, 0));
    }
  }
  // roof air deflector bridging to the container top
  {
    const s = new THREE.Shape();
    s.moveTo(-0.62, 0); s.lineTo(-2.2, 0); s.lineTo(-2.2, 0.58); s.quadraticCurveTo(-1.45, 0.6, -0.62, 0.0);
    const depth = 2.2;
    const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.04, bevelSegments: 3, curveSegments: 16 });
    g.rotateY(Math.PI / 2); g.translate(-depth / 2, CAB.bottom + CAB.H + CAB.bevel - 0.02, CAB.front);
    add(g, M.paint);
  }
  // front face: grille, slats, badge, accent line, headlamps, DRLs
  const FZ = CF - 0.005;
  add(rbox(1.56, 0.66, 0.08, 0.04), M.trim, TRS(0, 1.73, FZ));
  for (let i = 0; i < 5; i++) add(rbox(1.46, 0.032, 0.05, 0.012, 2), M.frame, TRS(0, 1.5 + i * 0.105, FZ - 0.035));
  add(new THREE.PlaneGeometry(0.62, 0.097), M.badge, TRS(0, 2.0, FZ - 0.07, 0, Math.PI, 0));
  add(rbox(2.2, 0.03, 0.03, 0.012, 2), M.accent, TRS(0, 2.12, CF - 0.012));
  for (const sx of [-1, 1]) {
    const hx = sx * 0.83;
    add(rbox(0.58, 0.27, 0.1, 0.05), M.trim, TRS(hx, 1.37, FZ));
    add(rbox(0.54, 0.22, 0.02, 0.04), M.chrome, TRS(hx, 1.37, FZ - 0.045));
    for (const lx of [-0.13, 0.12]) {
      const g = new THREE.CylinderGeometry(0.058, 0.058, 0.03, 20); g.rotateX(Math.PI / 2);
      add(g, L.head, TRS(hx + lx * sx, 1.35, FZ - 0.06));
    }
    add(rbox(0.5, 0.024, 0.02, 0.01, 1), L.drl, TRS(hx, 1.475, FZ - 0.06));
    add(rbox(0.024, 0.16, 0.02, 0.01, 1), L.drl, TRS(hx + sx * 0.255, 1.4, FZ - 0.06));
    add(rbox(0.1, 0.06, 0.03, 0.015, 1), L.amber, TRS(sx * 1.16, 1.37, FZ - 0.012));
    // side repeater
    add(rbox(0.03, 0.05, 0.12, 0.012, 1), L.amber, TRS(sx * 1.235, 1.62, -5.7));
  }
  // bumper with fog lamps, plate, steps
  add(rbox(2.5, 0.5, 0.42, 0.08), M.trim, TRS(0, 0.84, CF + 0.17));
  add(rbox(2.3, 0.08, 0.3, 0.03), M.frame, TRS(0, 0.62, CF + 0.18));
  add(rbox(0.56, 0.13, 0.02, 0.015), M.plate, TRS(0, 0.88, CF - 0.05));
  for (const sx of [-1, 1]) {
    const g = new THREE.CylinderGeometry(0.06, 0.06, 0.03, 18); g.rotateX(Math.PI / 2);
    add(g, L.fog, TRS(sx * 0.98, 0.8, CF - 0.05));
    add(rbox(0.24, 0.035, 0.3, 0.012), M.alu, TRS(sx * 1.12, 0.62, -5.85));
    add(rbox(0.24, 0.035, 0.3, 0.012), M.alu, TRS(sx * 1.12, 0.92, -5.85));
    add(rbox(0.05, 0.62, 0.34, 0.02), M.trim, TRS(sx * 1.0, 0.78, -5.85));
  }
  // side windows (glass) + door handle + mirrors
  {
    const s = new THREE.Shape();
    const pts = [[0.231, 1.32], [1.5, 1.32], [1.5, 1.97], [0.43, 1.97]];
    s.moveTo(...pts[0]); for (let i = 1; i < pts.length; i++) s.lineTo(...pts[i]); s.lineTo(...pts[0]);
    const g = new THREE.ShapeGeometry(s); // (d, h) in local x,y
    for (const sx of [-1, 1]) {
      // map local (d,h) -> world: z = front + d, y = bottom + h, x = side
      const m = M4().set(0, 0, sx, sx * (CAB.W / 2 + 0.006), 0, 1, 0, CAB.bottom, 1, 0, 0, CAB.front, 0, 0, 0, 1);
      // ensure facing outward: basis (z, y, x*sx); fix winding by checking determinant
      const gg = g.clone();
      if (m.determinant() < 0) { gg.applyMatrix4(m); const idx = gg.index.array; for (let i = 0; i < idx.length; i += 3) { const t = idx[i]; idx[i] = idx[i + 1]; idx[i + 1] = t; } gg.computeVertexNormals(); add(gg, M.glass); }
      else { gg.applyMatrix4(m); gg.computeVertexNormals(); add(gg, M.glass); }
      add(rbox(0.04, 0.05, 0.2, 0.015), M.chrome, TRS(sx * 1.23, 2.33, -5.03));
      // mirror arm + heads
      const arm = new THREE.CylinderGeometry(0.022, 0.022, 0.5, 8); arm.rotateZ(Math.PI / 2);
      add(arm, M.trim, TRS(sx * 1.43, 3.0, -6.25, 0, sx * -0.45, 0));
      const arm2 = new THREE.CylinderGeometry(0.02, 0.02, 0.5, 8);
      add(arm2, M.trim, TRS(sx * 1.63, 2.78, -6.38));
      add(rbox(0.24, 0.5, 0.09, 0.04), M.trim, TRS(sx * 1.66, 2.6, -6.38, 0, sx * 0.12, 0));
      add(rbox(0.2, 0.44, 0.012, 0.004, 1), M.mirror, TRS(sx * 1.66 + sx * 0.005, 2.6, -6.33, 0, sx * 0.12, 0));
      add(rbox(0.2, 0.22, 0.08, 0.035), M.trim, TRS(sx * 1.63, 2.18, -6.36, 0, sx * 0.2, 0));
      // wheel-arch / fender over the front wheel
      const fen = new THREE.CylinderGeometry(0.66, 0.66, 0.38, 28, 1, true, Math.PI * 0.08, Math.PI * 0.84);
      fen.rotateZ(Math.PI / 2);
      add(fen, M.trimDS, TRS(sx * 1.02, 0.53, -5.0, 0, 0, 0));
    }
  }

  // --- chassis
  const RAIL_Y = 0.98;
  for (const sx of [-1, 1]) add(rbox(0.1, 0.28, 11.9, 0.02, 1), M.chassis, TRS(sx * 0.46, RAIL_Y, 0.05));
  for (let z = -3.7; z <= 5.8; z += 0.8) add(rbox(2.36, 0.1, 0.09, 0.015, 1), M.chassis, TRS(0, 1.22, z));
  for (const z of [-5.0, 2.75, 4.12]) {
    const ax = new THREE.CylinderGeometry(0.075, 0.075, 1.9, 12); ax.rotateZ(Math.PI / 2);
    add(ax, M.chassis, TRS(0, 0.53, z));
    if (z > 0) { add(new THREE.SphereGeometry(0.22, 16, 12), M.chassis, TRS(0, 0.5, z, 0, 0, 0, 1, 0.9, 1.1)); }
    for (const sx of [-1, 1]) add(rbox(0.09, 0.12, 1.3, 0.02, 1), M.chassis, TRS(sx * 0.46, 0.76, z));
  }
  // fuel tank (left), battery box + air tanks (right)
  add(rbox(0.56, 0.58, 1.35, 0.16, 4), M.alu, TRS(-0.86, 0.82, -2.75));
  for (const z of [-3.27, -2.23]) add(rbox(0.6, 0.05, 0.05, 0.02, 1), M.chassis, TRS(-0.86, 1.1, z));
  add(rbox(0.5, 0.46, 0.75, 0.04), M.trim, TRS(0.86, 0.85, -2.9));
  for (const z of [-1.2, 0.4]) { const g = new THREE.CylinderGeometry(0.13, 0.13, 0.95, 14); g.rotateX(Math.PI / 2); add(g, M.chassis, TRS(0.75, 0.72, z)); }
  // side under-run guard
  for (const sx of [-1, 1]) {
    for (const y of [0.6, 0.9]) add(rbox(0.04, 0.11, 6.5, 0.02, 1), M.frame, TRS(sx * 1.2, y, -1.05));
    for (const z of [-3.9, -1.05, 1.8]) add(rbox(0.3, 0.06, 0.06, 0.02, 1), M.chassis, TRS(sx * 1.05, 0.95, z));
  }
  // rear mudguards + mud flaps (+ front flaps)
  for (const sx of [-1, 1]) {
    for (const z of [2.75, 4.12]) {
      const g = new THREE.CylinderGeometry(0.62, 0.62, 0.72, 28, 1, true, Math.PI * 0.12, Math.PI * 0.76);
      g.rotateZ(Math.PI / 2);
      add(g, M.trimDS, TRS(sx * 0.9, 0.53, z));
    }
    add(rbox(0.68, 0.7, 0.025, 0.02, 1), M.rubber, TRS(sx * 0.9, 0.55, 4.86));
    add(rbox(0.44, 0.62, 0.025, 0.02, 1), M.rubber, TRS(sx * 1.02, 0.6, -4.33));
  }
  // rear under-run bar + tail lamps + plate
  add(rbox(2.3, 0.2, 0.12, 0.03), M.frame, TRS(0, 0.58, 6.05));
  for (const sx of [-1, 1]) {
    add(rbox(0.08, 0.5, 0.08, 0.02, 1), M.chassis, TRS(sx * 0.46, 0.8, 5.98));
    add(rbox(0.42, 0.17, 0.08, 0.03), M.trim, TRS(sx * 0.9, 0.9, 6.0));
    add(rbox(0.24, 0.12, 0.02, 0.02), L.tail, TRS(sx * 0.95, 0.9, 6.045));
    add(rbox(0.1, 0.12, 0.02, 0.02), L.amber, TRS(sx * 0.76, 0.9, 6.045));
  }
  add(rbox(0.52, 0.13, 0.02, 0.015), M.plate, TRS(0, 0.9, 6.04));

  // --- container (32 ft): z -3.85 .. 5.9, y 1.30 .. 3.95, x +-1.25
  const C = { z0: -3.85, z1: 5.9, y0: 1.3, y1: 3.95, hw: 1.25 };
  const CL = C.z1 - C.z0;
  add(rbox(2.5, 0.16, CL, 0.03, 2), M.frame, TRS(0, 1.38, (C.z0 + C.z1) / 2));
  add(rbox(2.5, 0.12, CL, 0.03, 2), M.frame, TRS(0, 3.89, (C.z0 + C.z1) / 2));
  for (const sx of [-1, 1]) for (const z of [C.z0 + 0.08, C.z1 - 0.08]) {
    add(rbox(0.16, 2.65, 0.16, 0.025, 2), M.frame, TRS(sx * (C.hw - 0.08), (C.y0 + C.y1) / 2, z));
    for (const y of [C.y0 + 0.06, C.y1 - 0.06]) add(rbox(0.18, 0.12, 0.18, 0.02, 1), M.chassis, TRS(sx * (C.hw - 0.08), y, z));
  }
  // corrugated side walls with livery
  {
    const zs = C.z0 + 0.16, ze = C.z1 - 0.16, y0 = 1.46, hh = 2.37;
    // left side (x<0): viewer's screen-right is +z, so u increases with z
    add(corrugated({ origin: V3(-1.232, y0, zs), along: V3(0, 0, 1), up: V3(0, 1, 0), out: V3(-1, 0, 0), len: ze - zs, h: hh }), M.container);
    // right side: u increases toward -z
    add(corrugated({ origin: V3(1.232, y0, zs), along: V3(0, 0, 1), up: V3(0, 1, 0), out: V3(1, 0, 0), len: ze - zs, h: hh, flipU: true }), M.container);
    // front wall
    add(corrugated({ origin: V3(-1.17, y0, C.z0 - 0.002), along: V3(1, 0, 0), up: V3(0, 1, 0), out: V3(0, 0, -1), len: 2.34, h: hh }), M.frame);
    // roof with livery
    add(quadGeo(V3(1.22, 3.952, C.z1 - 0.05), V3(1.22, 3.952, C.z0 + 0.05), V3(-1.22, 3.952, C.z0 + 0.05), V3(-1.22, 3.952, C.z1 - 0.05),
      [[0, 0], [1, 0], [1, 1], [0, 1]]), M.roof);
  }
  // rear doors: corrugated leaves, lock rods, cams, handles, hinges
  {
    const zR = C.z1 + 0.01, y0 = 1.49, hh = 2.26;
    for (const sx of [-1, 1]) {
      const x0 = sx < 0 ? -1.17 : 0.012;
      const g = corrugated({ origin: V3(x0, y0, zR), along: V3(1, 0, 0), up: V3(0, 1, 0), out: V3(0, 0, 1), len: 1.158, h: hh, pitch: 0.29, depth: 0.028 });
      // remap uv to the full door width so the rear livery spans both leaves
      const p = g.attributes.position, uv = g.attributes.uv;
      for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) + 1.17) / 2.34, (p.getY(i) - y0) / hh);
      add(g, M.rear);
      for (const rx of [0.3, 0.86]) {
        const x = sx * rx;
        const rod = new THREE.CylinderGeometry(0.02, 0.02, 2.42, 8);
        add(rod, M.alu, TRS(x, 2.62, zR + 0.06));
        for (const y of [1.43, 3.82]) add(rbox(0.09, 0.07, 0.08, 0.02, 1), M.alu, TRS(x, y, zR + 0.04));
        for (const y of [2.0, 3.0]) add(rbox(0.07, 0.04, 0.07, 0.015, 1), M.chassis, TRS(x, y, zR + 0.04));
        add(rbox(0.05, 0.05, 0.36, 0.02, 1), M.alu, TRS(x + sx * -0.04, 2.25, zR + 0.12, 0.0, sx * 1.2, 0));
      }
      for (const y of [1.72, 2.35, 2.98, 3.6]) add(rbox(0.06, 0.12, 0.08, 0.02, 1), M.chassis, TRS(sx * 1.18, y, zR + 0.02));
    }
    add(rbox(0.024, hh, 0.03, 0.01, 1), M.chassis, TRS(0, y0 + hh / 2, zR + 0.01));
    add(rbox(2.5, 0.14, 0.1, 0.02, 1), M.frame, TRS(0, 3.84, zR - 0.01));
    add(rbox(2.5, 0.14, 0.1, 0.02, 1), M.frame, TRS(0, 1.42, zR - 0.01));
  }
  // container clearance lamps + side markers
  for (const sx of [-1, 1]) {
    add(rbox(0.12, 0.06, 0.04, 0.015, 1), L.redDim, TRS(sx * 1.08, 3.86, C.z1 + 0.08));
    add(rbox(0.12, 0.06, 0.04, 0.015, 1), L.amber, TRS(sx * 1.08, 3.86, C.z0 - 0.04));
    for (const z of [-3.2, -1.0, 1.2, 3.4, 5.5]) add(rbox(0.03, 0.05, 0.1, 0.012, 1), L.sideAmber, TRS(sx * 1.262, 1.33, z));
  }

  // --- reflective conspicuity tape (red/white, retro-reflective sparkle)
  const tapeMat = track(new THREE.ShaderMaterial({
    uniforms: { uTime: U.uTime, uTravel: U.uTravel, uLampSpacing: U.uLampSpacing, uLampLevel: U.uLampLevel, uLampX: U.uLampX, uLampY: U.uLampY, uFogDensity: U.uFogDensity },
    vertexShader: /* glsl */`
      varying vec3 vW; varying vec3 vN; varying vec2 vUv;
      void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */`
      uniform float uTime, uTravel, uLampSpacing, uLampLevel, uLampY, uFogDensity; uniform vec2 uLampX;
      varying vec3 vW; varying vec3 vN; varying vec2 vUv;
      ${GLSL_NOISE}
      void main(){
        float seg = floor(vUv.x);
        bool red = mod(seg, 2.0) < 1.0;
        vec3 base = red ? vec3(1.0, 0.05, 0.03) : vec3(1.0, 0.97, 0.92);
        vec3 V = normalize(cameraPosition - vW);
        float facing = max(dot(normalize(vN), V), 0.0);
        float lph = mod(uTravel, uLampSpacing);
        float lz = lph + floor((vW.z - lph) / uLampSpacing + 0.5) * uLampSpacing;
        vec3 lw = vec3(uLampX.x, uLampY, lz);
        vec3 Ld = normalize(lw - vW);
        float sweep = exp(-pow((vW.z - lz) / 5.0, 2.0)) * uLampLevel;
        float retro = pow(max(dot(Ld, V), 0.0), 6.0) * uLampLevel;
        float spark = step(0.985, hash12(vec2(floor(vUv.x * 6.0), floor(uTime * 9.0 + vW.z)))) * facing;
        float I = 0.05 + 0.35 * pow(facing, 3.0) + 1.6 * sweep * (0.3 + facing) + 2.5 * retro + 3.0 * spark * (0.2 + sweep);
        float fog = exp(-pow(uFogDensity * length(cameraPosition - vW), 2.0));
        gl_FragColor = vec4(base * I * fog * (red ? 0.8 : 0.55), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  const tapeStrip = (p0, along, up, len, h, segLen = 0.32) => {
    const p1 = p0.clone().addScaledVector(along, len), p2 = p1.clone().addScaledVector(up, h), p3 = p0.clone().addScaledVector(up, h);
    const n = Math.round(len / segLen);
    return quadGeo(p0, p1, p2, p3, [[0, 0], [n, 0], [n, 1], [0, 1]]);
  };
  // along the container bottom rail (both sides); quads wound to face outward
  add(tapeStrip(V3(1.2535, 1.355, C.z1 - 0.2), V3(0, 0, -1), V3(0, 1, 0), CL - 0.4, 0.05), tapeMat);
  add(tapeStrip(V3(-1.2535, 1.355, C.z0 + 0.2), V3(0, 0, 1), V3(0, 1, 0), CL - 0.4, 0.05), tapeMat);
  // rear: under-run bar + door sill + vertical contour strips
  add(tapeStrip(V3(-1.1, 0.53, 6.112), V3(1, 0, 0), V3(0, 1, 0), 2.2, 0.08, 0.2), tapeMat);
  add(tapeStrip(V3(-1.2, 1.37, C.z1 + 0.053), V3(1, 0, 0), V3(0, 1, 0), 2.4, 0.05, 0.24), tapeMat);
  for (const sx of [-1, 1]) add(tapeStrip(V3(sx * 1.17 + 0.03, 1.5, C.z1 + 0.006), V3(0, 1, 0), V3(-1, 0, 0), 2.25, 0.06, 0.3), tapeMat);

  // --- bake static parts into one mesh per material (few draw calls)
  {
    const byMat = new Map();
    for (const [g, mat, m] of staticParts) {
      const c = cleanGeo(g); if (m) c.applyMatrix4(m);
      if (c.attributes.color) c.deleteAttribute('color');
      if (!byMat.has(mat)) byMat.set(mat, []);
      byMat.get(mat).push(c);
    }
    for (const [mat, list] of byMat) {
      const merged = mergeGeometries(list, false);
      track(merged);
      const mesh = new THREE.Mesh(merged, mat);
      if (mat === M.badge || mat === M.glass) mesh.renderOrder = 2;
      truck.add(mesh);
    }
  }

  // --- wheels (instanced, spun every frame)
  const WR = 0.53;
  const tyreGeo = (() => {
    const pts = [[0.30, -0.14], [0.36, -0.148], [0.44, -0.15], [0.49, -0.145], [0.515, -0.132], [0.53, -0.105], [0.535, -0.05], [0.536, 0], [0.535, 0.05], [0.53, 0.105], [0.515, 0.132], [0.49, 0.145], [0.44, 0.15], [0.36, 0.148], [0.30, 0.14]]
      .map(([r, y]) => new THREE.Vector2(r, y));
    const g = new THREE.LatheGeometry(pts, 48); g.rotateZ(-Math.PI / 2); return track(g);
  })();
  const rimGeo = (() => {
    const prof = [[0.312, 0.138], [0.3, 0.13], [0.29, 0.1], [0.27, 0.035], [0.24, 0.02], [0.16, 0.03], [0.12, 0.045], [0.085, 0.055], [0.0, 0.056]]
      .map(([r, y]) => new THREE.Vector2(r, y));
    const dish = new THREE.LatheGeometry(prof, 40); dish.rotateZ(-Math.PI / 2);
    const barrel = new THREE.CylinderGeometry(0.3, 0.3, 0.27, 32, 1, true); barrel.rotateZ(Math.PI / 2);
    const list = [[dish, null, [0.62, 0.64, 0.67]], [barrel, null, [0.12, 0.12, 0.13]]];
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const nut = new THREE.CylinderGeometry(0.02, 0.022, 0.04, 6); nut.rotateZ(Math.PI / 2);
      list.push([nut, TRS(0.075, Math.cos(a) * 0.115, Math.sin(a) * 0.115), [0.95, 0.95, 0.95]]);
    }
    for (let i = 0; i < 8; i++) {
      const a = (i / 8 + 1 / 16) * Math.PI * 2;
      const hole = new THREE.CylinderGeometry(0.036, 0.036, 0.012, 14); hole.rotateZ(Math.PI / 2);
      list.push([hole, TRS(0.032, Math.cos(a) * 0.2, Math.sin(a) * 0.2), [0.015, 0.015, 0.017]]);
    }
    const hub = new THREE.CylinderGeometry(0.06, 0.07, 0.06, 20); hub.rotateZ(Math.PI / 2);
    list.push([hub, TRS(0.085, 0, 0), [0.85, 0.86, 0.88]]);
    return track(mergeList(list, true));
  })();
  const rimMat = lit(std({ vertexColors: true, roughness: 0.3, metalness: 0.85, side: THREE.DoubleSide }), 'rim');
  const tyreMat = lit(std({ color: 0x0e0f11, roughness: 0.86, metalness: 0.0, side: THREE.DoubleSide }), 'tyre');
  const WHEELS = [];
  for (const sx of [-1, 1]) {
    WHEELS.push({ x: sx * 1.06, z: -5.0, s: sx });
    for (const z of [2.75, 4.12]) { WHEELS.push({ x: sx * 1.07, z, s: sx }); WHEELS.push({ x: sx * 0.76, z, s: sx }); }
  }
  const tyres = new THREE.InstancedMesh(tyreGeo, tyreMat, WHEELS.length);
  const rims = new THREE.InstancedMesh(rimGeo, rimMat, WHEELS.length);
  tyres.frustumCulled = rims.frustumCulled = false;
  truck.add(tyres, rims);
  const _wm = new THREE.Matrix4(), _wq = new THREE.Quaternion(), _we = new THREE.Euler(), _wp = new THREE.Vector3(), _ws = V3(1, 1, 1);
  function updateWheels(angle) {
    WHEELS.forEach((w, i) => {
      _we.set(w.s > 0 ? angle : -angle, w.s > 0 ? 0 : Math.PI, 0, 'YXZ');
      _wq.setFromEuler(_we);
      _wm.compose(_wp.set(w.x, WR, w.z), _wq, _ws);
      tyres.setMatrixAt(i, _wm); rims.setMatrixAt(i, _wm);
    });
    tyres.instanceMatrix.needsUpdate = true; rims.instanceMatrix.needsUpdate = true;
  }
  updateWheels(0);

  // --- contact shadow
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 14.2), track(new THREE.MeshBasicMaterial({ color: 0x000000, alphaMap: T.shadow, transparent: true, opacity: 0.92, depthWrite: false })));
  track(shadow.geometry);
  shadow.rotation.x = -Math.PI / 2; shadow.position.set(0, 0.012, -0.2); shadow.renderOrder = 1;
  scene.add(shadow);

  // --- truck lights: spot lights, glows, beams
  const headPos = [V3(-0.83, 1.36, CF - 0.08), V3(0.83, 1.36, CF - 0.08)];
  const spots = headPos.map((p, i) => {
    const s = new THREE.SpotLight(0xfff0dc, 4200, 0, 0.3, 0.75, 2);
    s.position.copy(p);
    s.target.position.set(p.x * 2.2, 0, -38);
    truck.add(s, s.target);
    return s;
  });
  const bounce = new THREE.PointLight(0xffe6cc, 14, 18, 2); bounce.position.set(0, 2.6, -12.5); truck.add(bounce);
  const tailLight = new THREE.PointLight(0xff2010, 4, 9, 2); tailLight.position.set(0, 0.85, 6.6); truck.add(tailLight);

  const glowGeo = track(new THREE.PlaneGeometry(1, 1));
  function glowMesh(items, { dir = null, dirPow = 0, dirMin = 1, intensity = 1, core = 9, halo = 0.12 } = {}) {
    const mat = track(new THREE.ShaderMaterial({
      uniforms: { uDir: { value: dir || V3(0, 0, -1) }, uDirPow: { value: dirPow }, uDirMin: { value: dirMin }, uIntensity: { value: intensity }, uCore: { value: core }, uHalo: { value: halo }, uFogDensity: U.uFogDensity },
      vertexShader: GLOW_VS, fragmentShader: GLOW_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    const m = new THREE.InstancedMesh(glowGeo, mat, Math.max(1, items.length));
    const mm = new THREE.Matrix4(), c = new THREE.Color();
    items.forEach((it, i) => {
      mm.compose(it.p, new THREE.Quaternion(), V3(it.sx, it.sy ?? it.sx, 1)); m.setMatrixAt(i, mm);
      c.setRGB(...it.c); m.setColorAt(i, c);
    });
    m.frustumCulled = false; m.renderOrder = 5;
    return m;
  }
  const frontGlow = glowMesh([
    ...headPos.map((p) => ({ p: p.clone().add(V3(0, 0, -0.05)), sx: 1.2, c: [1.3, 1.3, 1.4] })),
    ...[-1, 1].map((sx) => ({ p: V3(sx * 0.98, 0.8, CF - 0.1), sx: 0.6, c: [0.7, 0.62, 0.5] })),
    ...[-1, 1].map((sx) => ({ p: V3(sx * 0.83, 1.475, CF - 0.1), sx: 0.6, sy: 0.25, c: [0.6, 0.65, 0.8] })),
  ], { dir: V3(0, -0.05, -1), dirPow: 3, dirMin: 0.12, intensity: 1, core: 10, halo: 0.18 });
  const streak = glowMesh(headPos.map((p) => ({ p: p.clone().add(V3(0, 0, -0.06)), sx: 7, sy: 0.12, c: [0.22, 0.32, 0.6] })),
    { dir: V3(0, 0, -1), dirPow: 8, dirMin: 0.0, intensity: 1, core: 6, halo: 0.0 });
  const amberGlow = glowMesh([
    ...Array.from({ length: 5 }, (_, i) => ({ p: onRake(1.0, 0.0).add(V3(-0.84 + i * 0.42, 0.13, -0.3)), sx: 0.4, c: [0.9, 0.35, 0.05] })),
    ...[-1, 1].map((sx) => ({ p: V3(sx * 1.08, 3.87, C.z0 - 0.1), sx: 0.5, c: [1.2, 0.5, 0.06] })),
    ...[-1, 1].flatMap((sx) => [-3.2, -1.0, 1.2, 3.4, 5.5].map((z) => ({ p: V3(sx * 1.3, 1.33, z), sx: 0.38, c: [1.1, 0.45, 0.05] }))),
  ], { core: 9, halo: 0.1 });
  const rearGlow = glowMesh([
    ...[-1, 1].map((sx) => ({ p: V3(sx * 0.95, 0.9, 6.1), sx: 1.1, c: [2.4, 0.08, 0.04] })),
    ...[-1, 1].map((sx) => ({ p: V3(sx * 1.08, 3.86, C.z1 + 0.14), sx: 0.6, c: [1.6, 0.05, 0.03] })),
  ], { dir: V3(0, 0, 1), dirPow: 2, dirMin: 0.25, core: 9, halo: 0.2 });
  truck.add(frontGlow, streak, amberGlow, rearGlow);

  // volumetric headlight beams (additive cones with soft falloff)
  const beamMat = track(new THREE.ShaderMaterial({
    uniforms: { uBeam: { value: 1 }, uTravel: U.uTravel, uTime: U.uTime, uLen: { value: 22 } },
    vertexShader: /* glsl */`
      uniform float uLen; varying float vT; varying vec3 vN; varying vec3 vV; varying vec3 vW;
      void main(){ vT = clamp(-position.z / uLen, 0.0, 1.0); vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz;
        vec4 mv = viewMatrix * w; vN = normalize(normalMatrix * normal); vV = -mv.xyz; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: /* glsl */`
      uniform float uBeam, uTravel, uTime; varying float vT; varying vec3 vN; varying vec3 vV; varying vec3 vW;
      ${GLSL_NOISE}
      void main(){
        float facing = abs(dot(normalize(vN), normalize(vV)));
        float soft = pow(facing, 2.0);
        float along = pow(1.0 - vT, 2.2) * smoothstep(0.0, 0.06, vT);
        float ground = smoothstep(0.0, 0.85, vW.y);
        float dust = 0.65 + 0.35 * vnoise(vec2(vW.x * 1.3 + uTime * 0.3, (vW.z - uTravel) * 0.45));
        float nearCam = smoothstep(1.5, 9.0, length(vV));
        float a = soft * along * ground * dust * nearCam * uBeam;
        gl_FragColor = vec4(vec3(1.0, 0.93, 0.82) * a * 0.085, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  }));
  const beamGeo = new THREE.ConeGeometry(1, 1, 40, 10, true); beamGeo.rotateX(Math.PI / 2); beamGeo.translate(0, 0, -0.5);
  beamGeo.scale(3.4, 1.7, 22); track(beamGeo);
  headPos.forEach((p, i) => {
    const b = new THREE.Mesh(beamGeo, beamMat);
    b.position.copy(p); b.rotation.set(-0.035, (i ? -1 : 1) * -0.03, 0);
    b.renderOrder = 6; b.frustumCulled = false;
    truck.add(b);
  });

  /* =================================================================== WORLD */
  // --- road + terrain (one huge plane, everything procedural in the shader)
  const roadMat = lit(std({ color: 0xffffff, roughness: 0.8, metalness: 0.0 }), 'road', {
    uniforms: { uRetro: U.uRetro, uRoadSpec: U.uRoadSpec },
    pars: /* glsl */`
      uniform float uRetro; uniform float uRoadSpec;
      float lineAA(float x, float c, float hw, float fw){ float d = abs(x - c); return (1.0 - smoothstep(hw - fw, hw + fw, d)) * clamp(hw / fw, 0.0, 1.0); }
      float dashes(float z, float fw){ float m = mod(z, ${DASH.toFixed(1)}); float p = smoothstep(0.0, fw * 2.0, m) * (1.0 - smoothstep(4.5, 4.5 + fw * 2.0, m)); return mix(p, 0.375, clamp(fw / 3.0, 0.0, 1.0)); }
    `,
    replace: [
      ['#include <map_fragment>', /* glsl */`
        float rx = vLampW.x;
        vec2 rp = vec2(rx, vLampW.z - uTravel);
        float fwx = max(fwidth(rx), 1e-4);
        float fwz = max(fwidth(rp.y), 1e-4);
        float camD = length(vLampW - cameraPosition);
        float nA = vnoise(rp * vec2(1.3, 0.9));
        float nB = vnoise(rp * 7.0);
        float nC = hash12(floor(rp * 50.0));
        float nP = vnoise(rp * 0.07 + 3.0);
        vec3 asph = vec3(0.046, 0.048, 0.052) * (0.72 + 0.3 * nA + 0.3 * nP) * (0.9 + 0.2 * nB);
        asph += vec3(0.05) * step(0.93, nC) * (1.0 - smoothstep(8.0, 40.0, camD));
        float trk = 0.0;
        trk += lineAA(rx, -0.9, 0.38, fwx) + lineAA(rx, 0.9, 0.38, fwx) + lineAA(rx, 2.6, 0.38, fwx) + lineAA(rx, 4.4, 0.38, fwx);
        trk += lineAA(rx, 12.85, 0.38, fwx) + lineAA(rx, 14.6, 0.38, fwx) + lineAA(rx, 16.3, 0.38, fwx) + lineAA(rx, 18.05, 0.38, fwx);
        trk = clamp(trk, 0.0, 1.0);
        asph *= 1.0 - 0.25 * trk;
        float rr = mix(0.88, 0.66, trk) - 0.06 * nA;
        float shoulder = (1.0 - smoothstep(-2.15, -2.0, rx)) + smoothstep(5.55, 5.7, rx) * (1.0 - smoothstep(11.6, 11.7, rx)) + smoothstep(19.3, 19.45, rx);
        asph = mix(asph, asph * 1.3 + vec3(0.008, 0.007, 0.005), clamp(shoulder, 0.0, 1.0) * 0.6);
        float wear = 0.6 + 0.4 * smoothstep(0.2, 0.7, vnoise(rp * vec2(4.0, 0.6)));
        float mW = lineAA(rx, ${ROAD.leftEdge.toFixed(2)}, 0.075, fwx) + lineAA(rx, ${ROAD.laneDiv.toFixed(2)}, 0.075, fwx) * dashes(rp.y, fwz)
                 + lineAA(rx, ${ROAD.oppDiv.toFixed(2)}, 0.075, fwx) * dashes(rp.y + 6.0, fwz) + lineAA(rx, ${ROAD.oppEdgeOut.toFixed(2)}, 0.075, fwx);
        float mY = lineAA(rx, ${ROAD.medEdge.toFixed(2)}, 0.075, fwx) + lineAA(rx, ${ROAD.oppEdgeIn.toFixed(2)}, 0.075, fwx);
        mW = clamp(mW, 0.0, 1.0) * wear; mY = clamp(mY, 0.0, 1.0) * wear;
        vec3 rcol = mix(asph, vec3(0.62), mW);
        rcol = mix(rcol, vec3(0.70, 0.46, 0.08), mY);
        rr = mix(rr, 0.45, clamp(mW + mY, 0.0, 1.0));
        float edgeN = (vnoise(rp * vec2(0.6, 0.25)) - 0.5) * 0.9;
        float onRoad = smoothstep(-4.0, -3.5, rx + edgeN) * (1.0 - smoothstep(21.0, 21.5, rx - edgeN));
        float eN = vnoise(rp * 0.12), eM = vnoise(rp * 0.9 + 7.0), eF = vnoise(rp * vec2(6.0, 3.0));
        vec3 earth = mix(vec3(0.030, 0.026, 0.016), vec3(0.016, 0.026, 0.012), smoothstep(0.3, 0.7, eN));
        earth = mix(earth, vec3(0.040, 0.034, 0.022), smoothstep(0.65, 0.9, eM) * 0.6) * (0.55 + 0.7 * eF);
        rcol = mix(earth, rcol, onRoad);
        rr = mix(0.96, rr, onRoad);
        diffuseColor.rgb = rcol;
        float roadRough = rr;
        float roadMark = clamp(mW + mY, 0.0, 1.0) * onRoad;
        float he = 0.05;
        float hC = vnoise(rp * 4.0), hX = vnoise((rp + vec2(he, 0.0)) * 4.0), hZ = vnoise((rp + vec2(0.0, he)) * 4.0);
        float bumpK = 0.010 * (1.0 - smoothstep(10.0, 80.0, camD));
        vec3 roadNW = normalize(vec3(-(hX - hC) / he * bumpK, 1.0, -(hZ - hC) / he * bumpK));
      `],
      ['#include <roughnessmap_fragment>', 'float roughnessFactor = roadRough;'],
      // tame grazing-angle glare from the headlight spots (the lamp row, added after this, keeps full specular)
      ['#include <lights_fragment_begin>', '#include <lights_fragment_begin>\n reflectedLight.directSpecular *= uRoadSpec;'],
      ['#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n normal = normalize((viewMatrix * vec4(roadNW, 0.0)).xyz);'],
      ['#include <emissivemap_fragment>', /* glsl */`#include <emissivemap_fragment>
        {
          vec3 toCamR = normalize(cameraPosition - vLampW);
          vec3 toHeadR = normalize(uHeadPos - vLampW);
          float retro = pow(max(dot(toCamR, toHeadR), 0.0), 18.0);
          float aheadR = uHeadPos.z - vLampW.z;
          float beamR = smoothstep(1.0, 5.0, aheadR) * exp(-aheadR / 60.0) * (1.0 - smoothstep(2.5, 9.0, abs(vLampW.x - uHeadPos.x) - aheadR * 0.08));
          totalEmissiveRadiance += vec3(1.0, 0.95, 0.85) * roadMark * (retro * 1.0 + 0.08) * beamR * uRetro;
        }`],
    ],
  });
  roadMat.extensions = { derivatives: true };
  const road = new THREE.Mesh(track(new THREE.PlaneGeometry(2600, 2600)), roadMat);
  road.rotation.x = -Math.PI / 2; road.position.set(0, 0, -400);
  scene.add(road);

  // --- median: kerbs (striped), soil top, bushes
  const periodic = []; // groups that slide with travel % period
  const kerbMat = lit(std({ roughness: 0.8 }), 'kerb', {
    replace: [['#include <map_fragment>', /* glsl */`
      float kz = vLampW.z - uTravel;
      float stripe = step(0.5, fract(kz / 2.0));
      diffuseColor.rgb = mix(vec3(0.025), vec3(0.5, 0.5, 0.46), stripe) * (0.8 + 0.35 * vnoise(vec2(kz * 3.0, vLampW.y * 30.0)));
    `]],
  });
  const medTopMat = lit(std({ roughness: 0.95 }), 'medtop', {
    replace: [['#include <map_fragment>', /* glsl */`
      vec2 mp = vec2(vLampW.x, vLampW.z - uTravel);
      diffuseColor.rgb = mix(vec3(0.022, 0.018, 0.013), vec3(0.016, 0.03, 0.012), vnoise(mp * 0.9)) * (0.6 + 0.7 * vnoise(mp * 4.0));
    `]],
  });
  {
    const len = 2000, zc = -700;
    const k1 = new THREE.Mesh(track(new THREE.BoxGeometry(0.3, 0.28, len)), kerbMat); k1.position.set(ROAD.medA + 0.15, 0.14, zc);
    const k2 = new THREE.Mesh(k1.geometry, kerbMat); k2.position.set(ROAD.medB - 0.15, 0.14, zc);
    const top = new THREE.Mesh(track(new THREE.PlaneGeometry(ROAD.medB - ROAD.medA - 0.6, len)), medTopMat);
    top.rotation.x = -Math.PI / 2; top.position.set((ROAD.medA + ROAD.medB) / 2, 0.24, zc);
    scene.add(k1, k2, top);
  }
  const vegMat = lit(std({ vertexColors: true, roughness: 0.9, metalness: 0 }), 'veg');
  {
    // bushes: period 64 m, replicated
    const P = 64, r = rng(11);
    const lump = (r, x, y, z) => { const b = cleanGeo(new THREE.IcosahedronGeometry(r, 1)); const pa = b.attributes.position;
      for (let i = 0; i < pa.count; i++) { const v = V3().fromBufferAttribute(pa, i); v.multiplyScalar(0.7 + 0.45 * Math.abs(Math.sin(v.x * 23 + v.y * 17 + v.z * 13))); pa.setXYZ(i, v.x, v.y, v.z); }
      smoothBlob(b); return [b, TRS(x, y, z)]; };
    const lumps = [lump(0.42, 0, 0.05, 0), lump(0.34, 0.42, -0.05, 0.12), lump(0.33, -0.4, -0.06, -0.1), lump(0.3, 0.1, 0.28, -0.25), lump(0.28, -0.15, 0.22, 0.3), lump(0.26, 0.55, 0.1, -0.25)];
    const bushGeo = track(mergeList(lumps.map(([g, m], i) => [g, m, [0.016 + 0.003 * (i % 3), 0.03 + 0.004 * (i % 2), 0.016]]), true));
    const pts = [];
    for (let i = 0; i < 12; i++) pts.push({ z: r() * P, x: ROAD.poleX + (r() - 0.5) * 2.4, s: 0.5 + r() * 0.45 });
    const copies = Math.ceil(900 / P);
    const inst = new THREE.InstancedMesh(bushGeo, vegMat, pts.length * copies);
    let k = 0; const m = new THREE.Matrix4();
    for (let c = 0; c < copies; c++) for (const p of pts) {
      m.compose(V3(p.x, 0.24 + 0.32 * p.s, -800 + c * P + p.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, p.z * 3, 0)), V3(p.s * 1.5, p.s * 0.75, p.s * 1.2));
      inst.setMatrixAt(k++, m);
    }
    inst.frustumCulled = false;
    const g = new THREE.Group(); g.add(inst); scene.add(g); periodic.push({ g, P });
  }
  // roadside scrub clumps on the verges
  {
    const P = 64, r = rng(17);
    const g0 = new THREE.IcosahedronGeometry(0.5, 1); const pa = g0.attributes.position;
    for (let i = 0; i < pa.count; i++) { const v = V3().fromBufferAttribute(pa, i); v.multiplyScalar(0.75 + 0.45 * Math.abs(Math.sin(v.x * 11 + v.y * 7 + v.z * 5))); pa.setXYZ(i, v.x, v.y, v.z); }
    const geo = cleanGeo(g0); smoothBlob(geo); track(colorize(geo, [0.03, 0.036, 0.018]));
    const pts = [];
    for (let i = 0; i < 22; i++) { const left = r() < 0.6; pts.push({ z: r() * P, x: left ? -(4.6 + Math.pow(r(), 1.5) * 24) : 21.8 + Math.pow(r(), 1.5) * 20, s: 0.4 + r() * 0.9 }); }
    const copies = Math.ceil(900 / P);
    const inst = new THREE.InstancedMesh(geo, vegMat, pts.length * copies);
    let k = 0; const m = new THREE.Matrix4();
    for (let c = 0; c < copies; c++) for (const p of pts) {
      m.compose(V3(p.x, 0.12 * p.s, -800 + c * P + p.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, p.z, 0)), V3(p.s * 1.6, p.s * 0.6, p.s * 1.2));
      inst.setMatrixAt(k++, m);
    }
    inst.frustumCulled = false;
    const g = new THREE.Group(); g.add(inst); scene.add(g); periodic.push({ g, P });
  }
  // trees on both sides (eucalyptus-like silhouettes)
  {
    const P = 200, r = rng(5);
    const trunk = new THREE.CylinderGeometry(0.08, 0.17, 6.4, 6); trunk.translate(0, 3.2, 0);
    const blob = (r, x, y, z, sy = 1) => { const b = cleanGeo(new THREE.IcosahedronGeometry(r, 1)); const pa = b.attributes.position;
      for (let i = 0; i < pa.count; i++) { const v = V3().fromBufferAttribute(pa, i); v.multiplyScalar(0.82 + 0.3 * Math.abs(Math.sin(v.x * 9.1 + v.y * 6.3 + v.z * 7.7))); pa.setXYZ(i, v.x, v.y, v.z); }
      smoothBlob(b); return [b, TRS(x, y, z, 0, 0, 0, 1, sy, 1)]; };
    const crown = [blob(1.6, 0, 6.6, 0, 0.8), blob(1.25, 1.2, 7.4, 0.4), blob(1.3, -1.1, 7.2, -0.5, 0.9), blob(1.05, 0.2, 8.5, -0.2), blob(0.9, -0.4, 6.0, 1.1)];
    const treeGeo = track(mergeList([[trunk, null, [0.028, 0.022, 0.018]], ...crown.map(([g, m], i) => [g, m, [0.018 + i * 0.002, 0.032 + i * 0.003, 0.02]])], true));
    const pts = [];
    for (let i = 0; i < 26; i++) { const left = r() < 0.55; pts.push({ z: r() * P, x: left ? -(9 + r() * 38) : 25 + r() * 40, s: 0.7 + r() * 0.8, ry: r() * 6 }); }
    const copies = Math.ceil(1100 / P);
    const inst = new THREE.InstancedMesh(treeGeo, vegMat, pts.length * copies);
    let k = 0; const m = new THREE.Matrix4();
    for (let c = 0; c < copies; c++) for (const p of pts) {
      m.compose(V3(p.x, 0, -1000 + c * P + p.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, p.ry, 0)), V3(p.s, p.s * (0.9 + (p.ry % 1) * 0.5), p.s));
      inst.setMatrixAt(k++, m);
    }
    inst.frustumCulled = false;
    const g = new THREE.Group(); g.add(inst); scene.add(g); periodic.push({ g, P });
  }

  // --- street lights (instanced poles + lamp heads + glows)
  const lampHeadMat = track(new THREE.MeshBasicMaterial({ color: new THREE.Color(9, 4.6, 1.6) }));
  const lampGlows = [];
  let poleRig = null;
  {
    const P = LAMP_SPACING;
    const pole = new THREE.CylinderGeometry(0.08, 0.14, 9.6, 10); pole.translate(0, 4.8, 0);
    const parts = [[pole, null], [new THREE.BoxGeometry(0.5, 0.4, 0.5), TRS(0, 0.2, 0)]];
    for (const sx of [-1, 1]) {
      const curve = new THREE.QuadraticBezierCurve3(V3(0, 9.1, 0), V3(sx * 1.6, 10.15, 0), V3(sx * LAMP_ARM * 0.92, 9.98, 0));
      parts.push([new THREE.TubeGeometry(curve, 16, 0.045, 6), null]);
      parts.push([rbox(0.95, 0.15, 0.36, 0.06), TRS(sx * LAMP_ARM, 9.92, 0, 0, 0, sx * -0.06)]);
    }
    const poleGeo = track(mergeList(parts));
    const poleMat = lit(std({ color: 0x3a3d42, roughness: 0.45, metalness: 0.7 }), 'pole');
    const headGeo = track(rbox(0.8, 0.03, 0.28, 0.012, 1));
    const from = -24, to = 3, n = to - from + 1;
    const poles = new THREE.InstancedMesh(poleGeo, poleMat, n);
    const heads = new THREE.InstancedMesh(headGeo, lampHeadMat, n * 2);
    const m = new THREE.Matrix4();
    const glowItems = [], haloItems = [];
    for (let i = 0; i < n; i++) {
      const z = (from + i) * P;
      m.makeTranslation(ROAD.poleX, 0, z); poles.setMatrixAt(i, m);
      for (let j = 0; j < 2; j++) {
        const x = ROAD.poleX + (j ? 1 : -1) * LAMP_ARM;
        m.makeTranslation(x, 9.83, z); heads.setMatrixAt(i * 2 + j, m);
        glowItems.push({ p: V3(x, 9.72, z), sx: 2.2, c: [2.0, 0.95, 0.3] });
        haloItems.push({ p: V3(x, 9.4, z), sx: 7, sy: 6, c: [0.045, 0.02, 0.006] });
      }
    }
    poles.frustumCulled = heads.frustumCulled = false;
    const g1 = glowMesh(glowItems, { core: 14, halo: 0.08 });
    const g2 = glowMesh(haloItems, { core: 2.2, halo: 0.0 });
    lampGlows.push(g1, g2);
    const g = new THREE.Group(); g.add(poles, heads, g1, g2); scene.add(g); periodic.push({ g, P });
    poleRig = { poles, heads, glows: [g1, g2], from, n, P, hidden: new Array(n).fill(false), base: Array.from({ length: n }, (_, i) => (from + i) * P) };
  }

  // --- reflective road studs (cat's eyes)
  const studMat = track(new THREE.ShaderMaterial({
    uniforms: { uHeadPos: U.uHeadPos, uFogDensity: U.uFogDensity, uLampLevel: U.uLampLevel },
    vertexShader: /* glsl */`
      uniform vec3 uHeadPos; uniform float uFogDensity, uLampLevel; varying vec3 vC;
      void main(){
        vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * viewMatrix * w;
        vec3 c = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
        vec3 toCam = normalize(cameraPosition - c); vec3 toHead = normalize(uHeadPos - c);
        float ahead = uHeadPos.z - c.z;
        float lit = smoothstep(0.0, 4.0, ahead) * exp(-ahead / 90.0) * (1.0 - smoothstep(3.0, 10.0, abs(c.x - uHeadPos.x) - ahead * 0.1));
        float retro = pow(max(dot(toCam, toHead), 0.0), 12.0);
        float d = length(cameraPosition - c);
        float fog = exp(-pow(uFogDensity * 0.7 * d, 2.0));
        vec3 col = vec3(1.0);
        #ifdef USE_INSTANCING_COLOR
        col = instanceColor;
        #endif
        vC = col * (0.08 + 0.12 * uLampLevel + lit * (0.6 + retro * 6.0)) * fog;
      }`,
    fragmentShader: /* glsl */`varying vec3 vC; void main(){ gl_FragColor = vec4(vC, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  }));
  {
    const P = DASH;
    const geo = track(rbox(0.11, 0.035, 0.09, 0.012, 1));
    const per = [
      { x: ROAD.laneDiv, z: 8.25, c: [3.0, 3.0, 2.9] },
      { x: ROAD.leftEdge - 0.2, z: 2.0, c: [3.2, 0.12, 0.06] }, { x: ROAD.leftEdge - 0.2, z: 8.0, c: [3.2, 0.12, 0.06] },
      { x: ROAD.medEdge + 0.2, z: 2.0, c: [3.2, 1.5, 0.15] }, { x: ROAD.medEdge + 0.2, z: 8.0, c: [3.2, 1.5, 0.15] },
    ];
    const copies = 42;
    const inst = new THREE.InstancedMesh(geo, studMat, per.length * copies);
    let k = 0; const m = new THREE.Matrix4(); const c = new THREE.Color();
    for (let i = 0; i < copies; i++) for (const s of per) {
      m.makeTranslation(s.x, 0.012, -480 + i * P + s.z); inst.setMatrixAt(k, m); c.setRGB(...s.c); inst.setColorAt(k, c); k++;
    }
    inst.frustumCulled = false;
    const g = new THREE.Group(); g.add(inst); scene.add(g); periodic.push({ g, P });
  }

  // --- sky dome, stars, hills, distant lights
  const skyMat = track(new THREE.ShaderMaterial({
    uniforms: { uDawn: U.uDawn, uSunDir: U.uSunDir, uTime: U.uTime },
    vertexShader: SKY_VS, fragmentShader: SKY_FS, side: THREE.BackSide, depthWrite: false, fog: false,
  }));
  const sky = new THREE.Mesh(track(new THREE.SphereGeometry(1500, 48, 24)), skyMat);
  sky.frustumCulled = false; sky.renderOrder = -10;
  scene.add(sky);

  const starMat = track(new THREE.ShaderMaterial({
    uniforms: { uDawn: U.uDawn, uTime: U.uTime, uPR: U.uPR },
    vertexShader: /* glsl */`
      attribute float aSize; attribute float aPhase; uniform float uDawn, uTime, uPR; varying float vA; varying vec3 vTint;
      void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; gl_Position.z = gl_Position.w * 0.99998;
        vec3 d = normalize(position);
        float tw = 0.7 + 0.3 * sin(uTime * (0.8 + aPhase * 2.5) + aPhase * 40.0);
        vA = tw * (1.0 - smoothstep(0.05, 0.75, uDawn)) * smoothstep(0.02, 0.22, d.y);
        vTint = mix(vec3(0.75, 0.85, 1.0), vec3(1.0, 0.9, 0.75), fract(aPhase * 7.0));
        gl_PointSize = aSize * uPR; }`,
    fragmentShader: /* glsl */`varying float vA; varying vec3 vTint;
      void main(){ float r = length(gl_PointCoord - 0.5) * 2.0; float a = exp(-r * r * 4.0) * (1.0 - smoothstep(0.7, 1.0, r));
        gl_FragColor = vec4(vTint * a * vA * 0.9, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  const stars = (() => {
    const n = HIGH ? 2200 : 900, r = rng(21);
    const pos = new Float32Array(n * 3), size = new Float32Array(n), ph = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const u = r(), v = r() * 0.95 + 0.03; const th = u * Math.PI * 2; const y = Math.pow(v, 0.8);
      const rr = Math.sqrt(1 - y * y);
      pos.set([Math.cos(th) * rr * 1300, y * 1300, Math.sin(th) * rr * 1300], i * 3);
      const b = r(); size[i] = 0.9 + Math.pow(b, 6) * 2.6; ph[i] = r();
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aSize', new THREE.BufferAttribute(size, 1)); g.setAttribute('aPhase', new THREE.BufferAttribute(ph, 1));
    track(g); const p = new THREE.Points(g, starMat); p.frustumCulled = false; p.renderOrder = -9; return p;
  })();
  scene.add(stars);

  const hillMat = track(new THREE.ShaderMaterial({
    uniforms: { uFogColor: U.uFogColor, uDawn: U.uDawn, uHaze: { value: 0 } },
    vertexShader: /* glsl */`attribute float aH; varying float vH; varying vec3 vW; void main(){ vH = aH; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */`uniform vec3 uFogColor; uniform float uDawn, uHaze; varying float vH; varying vec3 vW;
      void main(){ vec3 dark = mix(vec3(0.004, 0.005, 0.008), vec3(0.06, 0.05, 0.055), uDawn);
        vec3 c = mix(dark, uFogColor, clamp(uHaze + (1.0 - vH) * 0.55, 0.0, 1.0));
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    side: THREE.DoubleSide, fog: false,
  }));
  function hillRing(R, seed, hMin, hMax, haze) {
    const r = rng(seed); const N = 256; const pos = [], hh = [], idx = [];
    const o1 = r() * 10, o2 = r() * 10;
    for (let i = 0; i <= N; i++) {
      const a = (i / N) * Math.PI * 2;
      const n = 0.5 + 0.3 * Math.sin(a * 3 + o1) + 0.15 * Math.sin(a * 7.3 + o2) + 0.08 * Math.sin(a * 17.1 + o1 * 2) + 0.04 * Math.sin(a * 41 + o2);
      const top = hMin + (hMax - hMin) * clamp(n, 0, 1);
      const x = Math.sin(a) * R, z = -Math.cos(a) * R;
      pos.push(x, -8, z, x, top, z); hh.push(0, 1);
      if (i < N) { const b = i * 2; idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aH', new THREE.Float32BufferAttribute(hh, 1)); g.setIndex(idx);
    track(g);
    const m = hillMat.clone(); m.uniforms.uFogColor = U.uFogColor; m.uniforms.uDawn = U.uDawn; m.uniforms.uHaze = { value: haze }; track(m);
    const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = -8;
    return mesh;
  }
  const hills = [hillRing(1150, 3, 4, 46, 0.42), hillRing(820, 9, 2, 22, 0.15)];
  hills.forEach((h) => scene.add(h));

  // distant town lights + telecom tower beacons on the horizon
  const farLightsMat = track(new THREE.ShaderMaterial({
    uniforms: { uDawn: U.uDawn, uTime: U.uTime, uPR: U.uPR },
    vertexShader: /* glsl */`attribute float aSize; attribute vec3 aCol; attribute float aBlink; uniform float uDawn, uTime, uPR; varying vec3 vC;
      void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv;
        float blink = aBlink > 0.5 ? step(0.5, fract(uTime * 0.6 + aBlink)) : 1.0;
        vC = aCol * blink * (1.0 - 0.75 * smoothstep(0.3, 1.0, uDawn)); gl_PointSize = aSize * uPR; }`,
    fragmentShader: /* glsl */`varying vec3 vC; void main(){ float r = length(gl_PointCoord - 0.5) * 2.0; float a = exp(-r * r * 5.0);
      gl_FragColor = vec4(vC * a, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  const farLights = (() => {
    const r = rng(77); const pos = [], size = [], col = [], blink = [];
    const clusters = [[-0.35, 900, 70], [-0.12, 1000, 90], [0.18, 950, 60], [0.55, 880, 40], [-0.75, 860, 40], [2.6, 900, 50], [-2.4, 950, 40]];
    for (const [az, R, n] of clusters) for (let i = 0; i < n; i++) {
      const a = az + (r() - 0.5) * 0.16; const rr = R + (r() - 0.5) * 120;
      pos.push(Math.sin(a) * rr, 1 + r() * r() * 14, -Math.cos(a) * rr);
      const warm = r(); const b = 0.4 + r() * 1.2;
      col.push(b * 1.0, b * (0.55 + 0.3 * warm), b * (0.25 + 0.45 * warm * warm)); size.push(1.2 + r() * 1.8); blink.push(0);
    }
    for (const a of [-0.28, 0.4, -0.9]) { pos.push(Math.sin(a) * 760, 48, -Math.cos(a) * 760); col.push(3, 0.1, 0.05); size.push(3.2); blink.push(0.6 + r() * 0.3); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aSize', new THREE.Float32BufferAttribute(size, 1));
    g.setAttribute('aCol', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('aBlink', new THREE.Float32BufferAttribute(blink, 1));
    track(g); const p = new THREE.Points(g, farLightsMat); p.frustumCulled = false; p.renderOrder = -7; return p;
  })();
  scene.add(farLights);

  // --- other traffic: tail lights far ahead, oncoming headlights on the other carriageway
  const trafficRng = rng(99);
  const ahead = Array.from({ length: 5 }, (_, i) => ({ x: i % 2 ? 3.5 : 0, z: -140 - i * 85 - trafficRng() * 40, v: 0.78 + trafficRng() * 0.12, h: 0.95 + trafficRng() * 0.4, w: 0.8 + trafficRng() * 0.2 }));
  const oncoming = Array.from({ length: 4 }, (_, i) => ({ x: i % 2 ? 13.7 : 17.2, z: -200 - i * 180, v: 18 + trafficRng() * 8, h: 0.9 + trafficRng() * 0.4, w: 0.75 + trafficRng() * 0.2 }));
  const tailTraffic = glowMesh(Array.from({ length: ahead.length * 2 }, () => ({ p: V3(), sx: 1.1, c: [2.2, 0.06, 0.03] })), { core: 9, halo: 0.25 });
  const headTraffic = glowMesh(Array.from({ length: oncoming.length * 2 }, () => ({ p: V3(), sx: 2.0, c: [2.8, 2.6, 2.3] })), { core: 9, halo: 0.3 });
  scene.add(tailTraffic, headTraffic);
  const _tm = new THREE.Matrix4(), _tq = new THREE.Quaternion();
  function updateTraffic(dt, speed) {
    ahead.forEach((c, i) => {
      c.z += speed * (1 - c.v) * dt;
      if (c.z > -110) { c.z -= 380 + trafficRng() * 60; c.x = trafficRng() < 0.5 ? 0 : 3.5; }
      for (let k = 0; k < 2; k++) {
        const f = 1.1 * smooth(-112, -140, c.z) * smooth(-520, -470, c.z);
        _tm.compose(_wp.set(c.x + (k ? 1 : -1) * c.w, c.h, c.z), _tq, _ws.set(f, f, 1)); tailTraffic.setMatrixAt(i * 2 + k, _tm);
      }
    });
    oncoming.forEach((c, i) => {
      c.z += (speed + c.v) * dt;
      if (c.z > -25) { c.z -= 700 + trafficRng() * 200; c.x = trafficRng() < 0.5 ? 13.7 : 17.2; }
      for (let k = 0; k < 2; k++) {
        const f = 2.0 * smooth(-22, -70, c.z) * smooth(-720, -520, c.z);
        _tm.compose(_wp.set(c.x + (k ? 1 : -1) * c.w, c.h, c.z), _tq, _ws.set(f, f, 1)); headTraffic.setMatrixAt(i * 2 + k, _tm);
      }
    });
    _ws.set(1, 1, 1);
    tailTraffic.instanceMatrix.needsUpdate = true; headTraffic.instanceMatrix.needsUpdate = true;
  }

  // --- speed streaks near the camera
  const streakMat = track(new THREE.ShaderMaterial({
    uniforms: { uTravel: U.uTravel, uSpeed: U.uSpeed, uCam: { value: V3() }, uAmt: { value: 1 } },
    vertexShader: /* glsl */`
      attribute vec4 aSeed; uniform float uTravel, uSpeed, uAmt; uniform vec3 uCam; varying float vA;
      void main(){
        float L = 120.0;
        float z = uCam.z - 80.0 + mod(aSeed.z + uTravel * (0.9 + aSeed.w * 0.3), L);
        float len = uSpeed * (0.05 + aSeed.w * 0.06);
        vec3 p = vec3(uCam.x + aSeed.x, 0.2 + aSeed.y * 0.45, z + position.y * len);
        float d = length(p - uCam);
        vA = smoothstep(2.0, 6.0, d) * (1.0 - smoothstep(25.0, 60.0, d)) * uAmt * smoothstep(3.0, 10.0, uSpeed) * (0.4 + 0.6 * position.y);
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: /* glsl */`varying float vA; void main(){ gl_FragColor = vec4(vec3(0.55, 0.65, 0.85) * vA * 0.22, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  const streaks = (() => {
    const n = HIGH ? 160 : 70, r = rng(31);
    const pos = new Float32Array(n * 2 * 3), seed = new Float32Array(n * 2 * 4);
    for (let i = 0; i < n; i++) {
      let x = (r() - 0.5) * 30; if (Math.abs(x) < 2.5) x += Math.sign(x || 1) * 2.5;
      const s = [x, r() * 5.5, r() * 120, r()];
      for (let k = 0; k < 2; k++) { pos.set([0, k, 0], (i * 2 + k) * 3); seed.set(s, (i * 2 + k) * 4); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 4));
    track(g); const l = new THREE.LineSegments(g, streakMat); l.frustumCulled = false; l.renderOrder = 7; return l;
  })();
  scene.add(streaks);

  // --- GPS ping ring under the truck + glowing route line ahead
  const gpsMat = track(new THREE.ShaderMaterial({
    uniforms: { uGps: U.uGps, uTime: U.uTime },
    vertexShader: /* glsl */`varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */`uniform float uGps, uTime; varying vec2 vUv;
      void main(){
        vec2 p = (vUv - 0.5) * 30.0; float r = length(p);
        float a = 0.0;
        for (int i = 0; i < 3; i++) { float ph = fract(uTime * 0.42 + float(i) / 3.0); float rr = 7.6 + ph * 6.5; a += exp(-pow((r - rr) / 0.16, 2.0)) * pow(1.0 - ph, 1.5); }
        float ring = exp(-pow((r - 7.6) / 0.06, 2.0)) * 1.2 + exp(-pow((r - 7.6) / 0.5, 2.0)) * 0.18;
        float ang = atan(p.y, p.x);
        float ticks = step(0.86, fract(ang / 6.28318 * 72.0)) * smoothstep(7.85, 7.95, r) * (1.0 - smoothstep(8.25, 8.35, r));
        float big = step(0.6, fract(ang / 6.28318 * 4.0 + 0.125)) * 0.0;
        float fill = exp(-pow(r / 7.6, 6.0)) * 0.05;
        float A = (a * 0.9 + ring + ticks * 0.7 + fill + big) * uGps * (1.0 - smoothstep(13.0, 15.0, r));
        gl_FragColor = vec4(vec3(1.0, 0.36, 0.08) * A * 3.2, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  const gps = new THREE.Mesh(track(new THREE.PlaneGeometry(30, 30)), gpsMat);
  gps.rotation.x = -Math.PI / 2; gps.position.set(0, 0.03, -0.2); gps.renderOrder = 3; gps.visible = false;
  scene.add(gps);
  const routeMat = track(new THREE.ShaderMaterial({
    uniforms: { uGps: U.uGps, uTime: U.uTime, uFogDensity: U.uFogDensity },
    vertexShader: /* glsl */`varying vec2 vUv; varying vec3 vW; void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */`uniform float uGps, uTime, uFogDensity; varying vec2 vUv; varying vec3 vW;
      void main(){
        float x = (vUv.x - 0.5) * 1.6;
        float core = exp(-pow(x / 0.05, 2.0));
        float glow = exp(-pow(x / 0.32, 2.0)) * 0.3;
        float dist = -vW.z - 7.0;
        float flow = fract((dist - uTime * 26.0) / 24.0);
        float pulse = smoothstep(0.0, 0.03, flow) * (1.0 - smoothstep(0.03, 0.4, flow));
        float fade = exp(-dist / 320.0) * smoothstep(0.0, 4.0, dist);
        float A = (core * (0.55 + 1.4 * pulse) + glow * (0.4 + 1.2 * pulse)) * fade * uGps;
        gl_FragColor = vec4(vec3(1.0, 0.36, 0.08) * A * 2.6, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  const route = new THREE.Mesh(track(new THREE.PlaneGeometry(1.6, 700)), routeMat);
  route.rotation.x = -Math.PI / 2; route.position.set(0, 0.035, -7 - 350); route.renderOrder = 3; route.visible = false;
  scene.add(route);

  /* ------------------------------------------------------------------ lights */
  const hemi = new THREE.HemisphereLight(0x2a3a5c, 0x0b0907, 0.35);
  const moon = new THREE.DirectionalLight(0x8ea4d6, 0.35); moon.position.set(-30, 40, 22);
  const sun = new THREE.DirectionalLight(0xffb47a, 0.0);
  scene.add(hemi, moon, sun, moon.target, sun.target);

  /* --------------------------------------------- environment (generated PMREM) */
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  const envSky = new THREE.Mesh(track(new THREE.SphereGeometry(60, 32, 16)), skyMat);
  envScene.add(envSky);
  const envLampMat = track(new THREE.MeshBasicMaterial({ color: new THREE.Color(6, 3.0, 1.0) }));
  const envGroundMat = track(new THREE.MeshBasicMaterial({ color: new THREE.Color(0.02, 0.016, 0.012), side: THREE.DoubleSide }));
  const envSoftMat = track(new THREE.MeshBasicMaterial({ color: new THREE.Color(0.05, 0.065, 0.1), side: THREE.DoubleSide }));
  {
    const lampBox = track(new THREE.BoxGeometry(2.6, 0.35, 1.2));
    for (let i = -4; i <= 4; i++) {
      const a = new THREE.Mesh(lampBox, envLampMat); a.position.set(16, 22, i * 11); envScene.add(a);
      const b = new THREE.Mesh(lampBox, envLampMat); b.position.set(34, 15, i * 13); b.scale.setScalar(0.7); envScene.add(b);
    }
    const ground = new THREE.Mesh(track(new THREE.CircleGeometry(55, 32)), envGroundMat); ground.rotation.x = -Math.PI / 2; ground.position.y = -3; envScene.add(ground);
    const soft = new THREE.Mesh(track(new THREE.PlaneGeometry(60, 30)), envSoftMat); soft.rotation.x = Math.PI / 2; soft.position.set(-10, 40, 0); envScene.add(soft);
  }
  let envRT = null, envDawn = -1;
  function updateEnv(force) {
    const d = U.uDawn.value;
    if (!force && Math.abs(d - envDawn) < (HIGH ? 0.07 : 0.15) && !(d === 0 && envDawn > 0) && !(d === 1 && envDawn < 1)) return;
    envDawn = d;
    envLampMat.color.setRGB(6, 3.0, 1.0).multiplyScalar(U.uLampLevel.value);
    envGroundMat.color.setRGB(0.02, 0.016, 0.012).lerp(new THREE.Color(0.09, 0.07, 0.06), d);
    envSoftMat.color.setRGB(0.05, 0.065, 0.1).lerp(new THREE.Color(0.25, 0.3, 0.42), d);
    const rt = pmrem.fromScene(envScene, 0.03, 0.1, 200);
    scene.environment = rt.texture;
    if (envRT) envRT.dispose();
    envRT = rt;
  }

  /* -------------------------------------------------------- post-processing */
  let composer = null, bloom = null;
  if (HIGH) {
    try {
      const [{ EffectComposer }, { RenderPass }, { UnrealBloomPass }, { OutputPass }] = await Promise.all([
        import('three/addons/postprocessing/EffectComposer.js'),
        import('three/addons/postprocessing/RenderPass.js'),
        import('three/addons/postprocessing/UnrealBloomPass.js'),
        import('three/addons/postprocessing/OutputPass.js'),
      ]);
      // MSAA only where it pays off: at high DPR the extra pixels already smooth edges
      const msaa = renderer.capabilities.isWebGL2 && Math.min(window.devicePixelRatio || 1, 1.75) < 1.5 ? 4 : 0;
      const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: msaa });
      composer = new EffectComposer(renderer, rt);
      composer.addPass(new RenderPass(scene, camera));
      bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.55, 0.4, 1.0);
      composer.addPass(bloom);
      composer.addPass(new OutputPass());
    } catch (e) { composer = null; bloom = null; }
  }

  /* ----------------------------------------------------------- camera shots */
  // pos / target per chapter (landscape). Portrait reframes these at runtime.
  // Chapter keys (p = 0, .25, .5, .75, 1) plus 'via' keys that keep the truck in the right of frame while moving.
  const KEYS = [
    { p: 0, pos: [4.7, 1.2, -18.8], tgt: [0.3, 2.0, -2.8], ptgt: [0.1, 2.1, -3.2], fov: 30, shift: [0.4, 0], dolly: [0, 0, 0] },
    { p: 0.125, pos: [15.0, 3.0, -10.0], tgt: [2.5, 2.4, 4.5], ptgt: [0.4, 2.3, -1.5], fov: 36, shift: [0.05, 0] },
    { p: 0.25, pos: [19.0, 4.0, 14.0], tgt: [4.7, 2.3, 7.7], ptgt: [0.6, 2.4, 0.8], fov: 40, shift: [0, 0], dolly: [0, 0, -8], ppos: [12.5, 4.8, 27.0], pfocus: [-1.0, 2.2, -0.2] },
    { p: 0.375, pos: [7.0, 2.6, 22.0], tgt: [-5.5, 2.3, -6.0], ptgt: [0.3, 2.3, -2.0], fov: 36, shift: [0, 0] },
    { p: 0.5, pos: [-2.6, 1.65, 15.8], tgt: [-0.7, 2.35, -20], ptgt: [0.1, 2.2, -8], fov: 34, shift: [0, 0], dolly: [0, 0, -6] },
    { p: 0.75, pos: [-10.5, 41.0, 23.0], tgt: [-8.0, 0.0, -9.5], ptgt: [0.0, 0.0, -6.0], fov: 38, shift: [0, 0], dolly: [0, 6, 0] },
    { p: 0.88, pos: [-12.0, 2.2, -24.0], tgt: [7.0, 3.2, -3.0], ptgt: [0.4, 2.5, -2.0], fov: 40, shift: [0, 0], dolly: [2.0, 0.2, 3.0] },
  ];
  const CHAPTERS = [0, 0.25, 0.5, 0.75, 0.88]; // chapter 4 (sunrise) holds from .88 to 1
  const posCurve = new THREE.CatmullRomCurve3(KEYS.map((k) => V3(...k.pos)), false, 'centripetal');
  const tgtCurve = new THREE.CatmullRomCurve3(KEYS.map((k) => V3(...k.tgt)), false, 'centripetal');
  const ptgtCurve = new THREE.CatmullRomCurve3(KEYS.map((k) => V3(...k.ptgt)), false, 'centripetal');
  const _pt = V3();
  const shot = { pos: V3(), tgt: V3(), fov: 30, sx: 0, sy: 0 };
  function computeShot(p, aspect) {
    p = clamp(p, 0, 1);
    // ease within each chapter-to-chapter move so the camera settles (holds) on every chapter
    let pe = 0.88;
    if (p < 0.88) {
      let c = 0; while (c < 3 && p >= CHAPTERS[c + 1]) c++;
      const span = CHAPTERS[c + 1] - CHAPTERS[c];
      const f = (p - CHAPTERS[c]) / span;
      pe = CHAPTERS[c] + (c === 3 ? smooth(0.08, 0.92, f) : smooth(0.16, 0.84, f)) * span;
    }
    let j = 0; while (j < KEYS.length - 2 && pe > KEYS[j + 1].p) j++;
    const u = clamp((pe - KEYS[j].p) / (KEYS[j + 1].p - KEYS[j].p), 0, 1);
    const t = (j + u) / (KEYS.length - 1);
    posCurve.getPoint(t, shot.pos); tgtCurve.getPoint(t, shot.tgt);
    const A = KEYS[j], B = KEYS[j + 1];
    shot.fov = lerp(A.fov, B.fov, u);
    shot.sx = lerp(A.shift[0], B.shift[0], u);
    shot.sy = lerp(A.shift[1], B.shift[1], u);
    // slow dolly while holding on a chapter
    if (p >= 0.88) {
      const dv = KEYS[KEYS.length - 1].dolly, q = (p - 0.88) / 0.12;
      shot.pos.x += dv[0] * q; shot.pos.y += dv[1] * q; shot.pos.z += dv[2] * q;
    } else {
      const x = Math.min(p, 0.75) * 4 + Math.max(0, p - 0.75) * 4, k = Math.min(Math.round(x), 3), dx = x - k, w = 1 - smooth(0.3, 0.5, Math.abs(dx));
      const dv = KEYS.find((kk) => kk.p === CHAPTERS[k]).dolly;
      shot.pos.x += dv[0] * dx / 4 * w; shot.pos.y += dv[1] * dx / 4 * w; shot.pos.z += dv[2] * dx / 4 * w;
    }
    if (aspect < 1.2) {
      // narrow / portrait: centre the truck, pull back horizontally so it fits the width, sit it in the lower half
      const k = smooth(1.2, 0.8, aspect);
      ptgtCurve.getPoint(t, _pt);
      shot.tgt.lerp(_pt, k);
      const hero = 1 - smooth(0.0, 0.25, p);
      const pull = 1 + (1 / Math.min(aspect, 1) - 1) * lerp(0.55, 0.45, 1 - hero);
      _v.subVectors(shot.pos, shot.tgt); _v.x *= pull; _v.z *= pull; _v.y *= lerp(1, pull, 0.35);
      shot.pos.copy(shot.tgt).add(_v);
      if (shot.pos.y < 3.5 && shot.pos.x > 5.3 && shot.pos.x < 6.8 + 4) shot.pos.x = shot.pos.x < 8.6 ? 5.3 : 11.9;
      shot.fov += 7 * clamp(1 / aspect - 1, 0, 1.4);
      // dedicated portrait cameras where a side-on view cannot fit a narrow frame
      for (const kk of KEYS) if (kk.ppos) {
        const wq = k * (1 - smooth(0.02, 0.12, Math.abs(p - kk.p)));
        if (wq > 0) { shot.pos.lerp(_v.set(...kk.ppos), wq); shot.tgt.lerp(_pt.set(...kk.pfocus), wq); }
      }
      shot.sx = lerp(shot.sx, 0, k);
      shot.sy = lerp(shot.sy, -0.32 * hero - 0.08 * (1 - hero), k);
    }
    return shot;
  }

  /* ------------------------------------------------------------------- state */
  let target = 0, cur = 0, first = true;
  let travel = 0, time = 0, wheelAngle = 0, speedNow = 16;
  let raf = 0, running = false, last = 0, disposed = false;
  let width = 1, height = 1, dpr = 1;
  const camPos = V3(), camTgt = V3(), _v = V3();
  const fogNight = new THREE.Color(0.010, 0.015, 0.027), fogPre = new THREE.Color(0.035, 0.05, 0.09), fogDawn = new THREE.Color(0.26, 0.24, 0.21);
  const hemiSkyN = new THREE.Color(0x2a3a5c), hemiSkyD = new THREE.Color(0xa9bedc), hemiGrdN = new THREE.Color(0x0b0907), hemiGrdD = new THREE.Color(0x4a3628);
  const sunAz = V3(0.616, 0, 0.788).normalize();

  function applyProgress(p, dt) {
    const dawn = smooth(0.6, 0.89, p);
    U.uDawn.value = dawn;
    const lampLevel = 1 - smooth(0.66, 0.92, p);
    U.uLampLevel.value = lampLevel;
    lampHeadMat.color.setRGB(9, 4.6, 1.6).multiplyScalar(Math.max(0.02, lampLevel));
    lampGlows.forEach((g) => { g.material.uniforms.uIntensity.value = lampLevel; });
    // sun rises just above the far hills at p = 1
    const elev = lerp(-0.05, 0.03, smooth(0.66, 1.0, p));
    U.uSunDir.value.set(sunAz.x * Math.cos(elev), Math.sin(elev), sunAz.z * Math.cos(elev)).normalize();
    // fog / ambient / sun
    const fc = U.uFogColor.value;
    if (dawn < 0.5) fc.copy(fogNight).lerp(fogPre, dawn * 2); else fc.copy(fogPre).lerp(fogDawn, (dawn - 0.5) * 2);
    scene.fog.color.copy(fc);
    const dens = lerp(0.0045, 0.0032, dawn); scene.fog.density = dens; U.uFogDensity.value = dens;
    hemi.color.copy(hemiSkyN).lerp(hemiSkyD, dawn); hemi.groundColor.copy(hemiGrdN).lerp(hemiGrdD, dawn);
    hemi.intensity = lerp(0.35, 1.25, dawn);
    moon.intensity = 0.35 * (1 - dawn);
    sun.intensity = 3.2 * smooth(0.3, 1.0, dawn);
    sun.position.copy(U.uSunDir.value).multiplyScalar(100);
    renderer.toneMappingExposure = lerp(1.0, 0.95, dawn);
    if (bloom) bloom.strength = lerp(0.55, 0.4, dawn);
    // headlight beams a touch softer once it is light; brake lights at the end
    beamMat.uniforms.uBeam.value = lerp(1, 0.45, dawn) * (1 - 0.85 * smooth(0.6, 0.72, p) * (1 - smooth(0.8, 0.88, p)));
    spots.forEach((sp) => { sp.intensity = 4200 * (1 - 0.55 * dawn); });
    bounce.intensity = 14 * (1 - 0.6 * dawn);
    U.uRoadSpec.value = lerp(0.015, 0.07, dawn);
    const brake = smooth(0.88, 0.98, p);
    L.tail.color.setRGB(9 + 10 * brake, 0.25 + 0.3 * brake, 0.1);
    rearGlow.material.uniforms.uIntensity.value = 1 + 1.2 * brake;
    tailLight.intensity = 4 + 8 * brake;
    // GPS ping
    const g = smooth(0.62, 0.72, p) * (1 - smooth(0.8, 0.86, p));
    U.uGps.value = g; gps.visible = route.visible = g > 0.002;
    // speed (slows to a crawl for the delivery)
    const targetSpeed = RM ? 0 : 17 * (1 - 0.85 * smooth(0.82, 1.0, p));
    speedNow = dt > 0 ? lerp(speedNow, targetSpeed, 1 - Math.exp(-dt * 2.5)) : targetSpeed;
    U.uSpeed.value = speedNow;
    streakMat.uniforms.uAmt.value = 1 - smooth(0.52, 0.66, p);
  }

  function placeCamera(p) {
    const aspect = width / height;
    computeShot(p, aspect);
    camPos.copy(shot.pos); camTgt.copy(shot.tgt);
    // subtle road vibration + handheld drift
    if (!RM) {
      const s = speedNow / 17;
      const near = 1 - smooth(0.6, 0.75, p) * (1 - smooth(0.8, 0.95, p));
      const a = 0.010 * s * near;
      camPos.x += (Math.sin(time * 13.1) * 0.6 + Math.sin(time * 23.7) * 0.4) * a;
      camPos.y += (Math.sin(time * 17.3 + 1.3) * 0.6 + Math.sin(time * 29.1) * 0.4) * a;
      camPos.x += Math.sin(time * 0.31) * 0.06; camPos.y += Math.sin(time * 0.23 + 2.0) * 0.04;
      camTgt.x += Math.sin(time * 0.27 + 1.0) * 0.05;
    }
    camera.position.copy(camPos);
    camera.up.set(0, 1, 0);
    camera.lookAt(camTgt);
    if (!RM) camera.rotateZ(Math.sin(time * 0.37) * 0.003 + Math.sin(time * 11.3) * 0.0008 * (speedNow / 17));
    camera.fov = shot.fov; camera.aspect = aspect;
    camera.updateProjectionMatrix();
    const e = camera.projectionMatrix.elements;
    e[8] -= shot.sx; e[9] -= shot.sy;
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    streakMat.uniforms.uCam.value.copy(camPos);
  }

  function updateWorld(dt) {
    if (!RM) { time += dt; travel = (travel + speedNow * dt) % WRAP; }
    U.uTime.value = time; U.uTravel.value = travel;
    for (const { g, P } of periodic) g.position.z = travel % P;
    wheelAngle = -travel / WR;
    updateWheels(wheelAngle);
    updateTraffic(RM ? 0 : dt, speedNow);
    // body: tiny suspension movement
    const s = speedNow / 17;
    truck.position.y = RM ? 0 : (Math.sin(time * 9.3) * 0.004 + Math.sin(time * 15.7) * 0.0025) * s;
    truck.rotation.z = RM ? 0 : Math.sin(time * 1.1) * 0.0035 * s;
    truck.rotation.x = RM ? 0 : Math.sin(time * 1.7 + 0.5) * 0.0015 * s;
    U.uHeadPos.value.set(0, 1.36, CF - 0.1).applyMatrix4(truck.matrixWorld);
    sky.position.copy(camera.position); stars.position.copy(camera.position);
    updatePoleVisibility();
  }
  const _pm = new THREE.Matrix4(), _zero = new THREE.Matrix4().makeScale(0, 0, 0);
  function updatePoleVisibility() {
    if (!poleRig) return;
    const cx = camera.position.x, cz = camera.position.z, over = cx > ROAD.poleX - 1.6 && camera.position.y < 13;
    const off = travel % poleRig.P; let dirty = false;
    for (let i = 0; i < poleRig.n; i++) {
      const hide = over && Math.abs(poleRig.base[i] + off - cz) < 22;
      if (hide === poleRig.hidden[i]) continue;
      poleRig.hidden[i] = hide; dirty = true;
      const z = poleRig.base[i];
      poleRig.poles.setMatrixAt(i, hide ? _zero : _pm.makeTranslation(ROAD.poleX, 0, z));
      for (let j = 0; j < 2; j++) {
        const x = ROAD.poleX + (j ? 1 : -1) * LAMP_ARM;
        poleRig.heads.setMatrixAt(i * 2 + j, hide ? _zero : _pm.makeTranslation(x, 9.83, z));
        poleRig.glows[0].setMatrixAt(i * 2 + j, hide ? _zero : _pm.compose(V3(x, 9.72, z), new THREE.Quaternion(), V3(2.2, 2.2, 1)));
        poleRig.glows[1].setMatrixAt(i * 2 + j, hide ? _zero : _pm.compose(V3(x, 9.4, z), new THREE.Quaternion(), V3(7, 6, 1)));
      }
    }
    if (dirty) { poleRig.poles.instanceMatrix.needsUpdate = true; poleRig.heads.instanceMatrix.needsUpdate = true; poleRig.glows.forEach((g) => { g.instanceMatrix.needsUpdate = true; }); }
  }

  function render() {
    if (composer) composer.render(); else renderer.render(scene, camera);
  }

  let cpuMs = 0, drawCalls = 0;
  // Adaptive quality: if frames run slower than ~50 fps, step the pixel ratio down (then drop bloom).
  let dprCap = 4, gSum = 0, gN = 0, gSkip = 45;
  function govern(ms) {
    if (!ms || ms > 120) return; // first frame / tab switch
    if (gSkip > 0) { gSkip--; return; }
    gSum += ms; gN++;
    if (gN < 90) return;
    const avg = gSum / gN; gSum = 0; gN = 0;
    if (avg > 20) {
      if (dpr > 1.01) { dprCap = Math.max(1, dpr - 0.3); gSkip = 45; resize(); }
      else if (composer) { composer.renderTarget1.dispose(); composer.renderTarget2.dispose(); composer.passes.forEach((ps) => ps.dispose && ps.dispose()); composer = null; bloom = null; gSkip = 45; }
    }
  }
  function frame(now) {
    if (!running) return;
    raf = requestAnimationFrame(frame);
    const tStart = performance.now();
    renderer.info.reset();
    const rawDt = last ? now - last : 0;
    const dt = last ? clamp(rawDt / 1000, 0, 1 / 20) : 1 / 60;
    last = now;
    govern(rawDt);
    cur += (target - cur) * (1 - Math.exp(-dt * 3.0));
    if (Math.abs(target - cur) < 1e-5) cur = target;
    applyProgress(cur, dt);
    updateWorld(dt);
    placeCamera(cur);
    truck.updateMatrixWorld();
    updateEnv(false);
    render();
    drawCalls = renderer.info.render.calls;
    cpuMs = cpuMs ? cpuMs * 0.9 + (performance.now() - tStart) * 0.1 : performance.now() - tStart;
  }
  function renderStatic() {
    if (disposed) return;
    renderer.info.reset();
    cur = target;
    applyProgress(cur, 0);
    updateWorld(0);
    placeCamera(cur);
    truck.updateMatrixWorld();
    updateEnv(false);
    render();
  }

  function resize() {
    if (disposed) return;
    width = Math.max(1, canvas.clientWidth || window.innerWidth);
    height = Math.max(1, canvas.clientHeight || window.innerHeight);
    dpr = Math.min(window.devicePixelRatio || 1, HIGH ? 1.75 : 1, dprCap);
    U.uPR.value = dpr;
    renderer.setPixelRatio(dpr);
    renderer.setSize(width, height, false);
    if (composer) { composer.setPixelRatio(dpr); composer.setSize(width, height); }
    if (!running) renderStatic();
  }
  const onResize = () => resize();
  window.addEventListener('resize', onResize);

  // initial state
  resize();
  applyProgress(0, 0);
  updateWorld(0);
  placeCamera(0);
  truck.updateMatrixWorld();
  updateEnv(true);
  // compile everything up front to avoid hitches on first scroll
  try { renderer.compile(scene, camera); } catch (e) { /* ignore */ }

  function start() {
    if (running || disposed || RM) return;
    running = true; last = 0; gSkip = 45; gSum = 0; gN = 0;
    raf = requestAnimationFrame(frame);
  }
  function stop() { running = false; cancelAnimationFrame(raf); raf = 0; }
  if (RM) renderStatic(); else start();

  return {
    setProgress(p, instant) {
      if (disposed) return;
      const v = clamp(Number(p) || 0, 0, 1);
      target = v;
      if (first || instant) { cur = v; first = false; }
      if (RM || !running) renderStatic();
    },
    resize,
    pause() { stop(); },
    resume() { if (RM) renderStatic(); else start(); },
    dispose() {
      if (disposed) return;
      stop(); disposed = true;
      window.removeEventListener('resize', onResize);
      scene.traverse((obj) => {
        if (obj.geometry) obj.geometry.dispose();
        const mats = Array.isArray(obj.material) ? obj.material : obj.material ? [obj.material] : [];
        mats.forEach((m) => m.dispose());
      });
      disposables.forEach((d) => d && d.dispose && d.dispose());
      _geoCache.forEach((g) => g.dispose()); _geoCache.clear();
      if (envRT) envRT.dispose();
      pmrem.dispose();
      if (composer) { composer.renderTarget1.dispose(); composer.renderTarget2.dispose(); composer.passes.forEach((p) => p.dispose && p.dispose()); }
      renderer.dispose();
    },
    // diagnostics (not part of the contract)
    get info() { return { drawCalls, cpuMs: +cpuMs.toFixed(2), dpr, high: HIGH, bloom: !!composer, font: fam || 'fallback' }; },
  };
}
