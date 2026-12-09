/* ROUTEX · network.js
 * "Route network": every city is a point, the hub sends curved freight arcs to each one.
 * There is deliberately NO country outline: the shape of India emerges from the cities.
 *
 * export function mountNetwork(container, { hub, cities, onSelect })
 *   hub:    { name, lat, lon }
 *   cities: [{ name, state, lat, lon, km }]   km = road km from the hub
 *   onSelect({ name, state, km, days })        days = Math.max(1, Math.ceil(km / 450))
 *   returns { select(name) -> boolean, destroy() }
 *
 * Canvas 2D, DPR aware (max 2). The container decides the size; with no explicit height the
 * widget keeps an aspect ratio of 1 : 1.05 (see network.css).
 */

const DEG = Math.PI / 180;
const TAU = Math.PI * 2;
const MONO = '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
const KM_PER_DAY = 450; // round-the-clock FTL with two drivers

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const easeOut = (t) => 1 - Math.pow(1 - t, 3);
const fract = (x) => x - Math.floor(x);
const hash = (i) => fract(Math.sin(i * 127.1 + 311.7) * 43758.5453);
const norm = (s) => String(s == null ? '' : s).trim().toLowerCase();
const nf = new Intl.NumberFormat('en-IN');

// Label priority: metros first, then regional hubs, then everything else.
const TIER0 = new Set(['delhi', 'new delhi', 'delhi ncr', 'ncr', 'mumbai', 'kolkata', 'chennai', 'bengaluru', 'bangalore', 'hyderabad', 'ahmedabad', 'pune']);
const TIER1 = new Set(['lucknow', 'kanpur', 'varanasi', 'patna', 'jaipur', 'nagpur', 'indore', 'bhopal', 'guwahati', 'surat', 'ludhiana',
  'chandigarh', 'coimbatore', 'visakhapatnam', 'bhubaneswar', 'ranchi', 'raipur', 'kochi', 'agra']);
// Optional per-city override in data: labelSide = 'left' | 'right' | 'above' | 'below' | 'ne' | 'nw' | 'se' | 'sw'
const SIDE = { right: 0, e: 0, east: 0, se: 45, below: 90, s: 90, south: 90, bottom: 90, sw: 135, left: 180, w: 180, west: 180, nw: -135, above: -90, n: -90, north: -90, top: -90, ne: -45 };

export const transitDays = (km) => Math.max(1, Math.ceil(km / KM_PER_DAY));

/* Fallbacks only; real values are read from the CSS custom properties (brief tokens). */
const FALLBACK = {
  signal: [255, 91, 20],
  text: [233, 236, 241],
  muted: [139, 149, 167],
  panel: [13, 17, 24],
  ink: [7, 9, 13],
  amber: [255, 181, 71],
  dawn: [255, 207, 158],
};

function parseColor(str, fb) {
  const s = String(str || '').trim();
  let m = s.match(/^#([0-9a-f]{3}|[0-9a-f]{6})([0-9a-f]{2})?$/i);
  if (m) {
    let h = m[1];
    if (h.length === 3) h = h.replace(/./g, (c) => c + c);
    const n = parseInt(h, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  m = s.match(/rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/i);
  if (m) return [+m[1], +m[2], +m[3]];
  return fb;
}

function haversineKm(a, b) {
  const dLat = (b.lat - a.lat) * DEG;
  const dLon = (b.lon - a.lon) * DEG;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * DEG) * Math.cos(b.lat * DEG) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.min(1, Math.sqrt(s)));
}

export function mountNetwork(container, { hub, cities = [], onSelect } = {}) {
  if (!container) throw new Error('mountNetwork: container element required');
  const hubPt = { name: String((hub && hub.name) || 'Hub'), lat: +(hub && hub.lat), lon: +(hub && hub.lon) };
  if (!Number.isFinite(hubPt.lat) || !Number.isFinite(hubPt.lon)) throw new Error('mountNetwork: hub needs lat/lon');
  const hubLabel = hubPt.name.split('(')[0].trim().toUpperCase() || 'HUB';

  /* ---------- data ---------- */
  const routes = [];
  const seen = new Set();
  for (const c of cities || []) {
    const lat = +c.lat;
    const lon = +c.lon;
    const name = String((c && c.name) || '').trim();
    if (!name || !Number.isFinite(lat) || !Number.isFinite(lon) || seen.has(norm(name))) continue;
    const crow = haversineKm(hubPt, { lat, lon });
    if (crow < 8) continue; // the hub city itself
    seen.add(norm(name));
    // km should come from data (road km). Fallback: great-circle x 1.25 road factor.
    const km = Number.isFinite(+c.km) && +c.km > 0 ? Math.round(+c.km) : Math.round(crow * 1.25);
    const n = norm(name);
    const tier = c.metro === true ? 0 : c.tier != null && c.tier !== '' && Number.isFinite(+c.tier) ? +c.tier : TIER0.has(n) ? 0 : TIER1.has(n) ? 1 : 2;
    const side = c.labelSide != null ? SIDE[norm(c.labelSide)] : undefined;
    routes.push({ name, state: c.state ? String(c.state) : '', lat, lon, km, days: transitDays(km), tier, side });
  }
  routes.sort((a, b) => a.km - b.km);
  const labelOrder = routes.slice().sort((a, b) => a.tier - b.tier || a.km - b.km);
  routes.forEach((r, i) => {
    r.rank = i;
    r.seed = hash(i + 1);
    // Freight pulse cycle: travel time grows with km (speed ~ 1/km), so short routes cycle faster.
    r.travel = 1150 + r.km * 3.1; // ms
    r.rest = 450 + r.seed * 1500; // ms idle at the city before the next pulse leaves the hub
  });

  /* ---------- DOM ---------- */
  const root = document.createElement('div');
  root.className = 'net';
  const canvas = document.createElement('canvas');
  canvas.className = 'net__canvas';
  canvas.setAttribute('role', 'img');
  canvas.setAttribute(
    'aria-label',
    `Route network: ${routes.length} routes from ${hubLabel.charAt(0) + hubLabel.slice(1).toLowerCase()}. Use the list of cities to explore each route.`
  );
  const listEl = document.createElement('ul');
  listEl.className = 'net__list';
  listEl.setAttribute('aria-label', `Routes from ${hubPt.name}`);
  const buttons = routes.map((r) => {
    const li = document.createElement('li');
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'net__btn';
    b.setAttribute('aria-pressed', 'false');
    b.textContent = `${r.name}${r.state ? ', ' + r.state : ''}: ${nf.format(r.km)} km, about ${r.days} ${r.days === 1 ? 'day' : 'days'} by full truck`;
    b._route = r;
    li.appendChild(b);
    listEl.appendChild(li);
    return b;
  });
  root.append(canvas, listEl);
  container.appendChild(root);

  const ctx = canvas.getContext('2d');
  const staticCv = document.createElement('canvas');
  const glowCv = document.createElement('canvas');
  const hasLS = 'letterSpacing' in ctx;

  /* ---------- state ---------- */
  const tokens = {};
  let W = 0;
  let H = 0;
  let dpr = 1;
  let small = false;
  let fs = 10;
  let kx = 1;
  let s = 1;
  let ox = 0;
  let oy = 0;
  let hx = 0;
  let hy = 0;
  let hubBox = null;
  let sel = null;
  let hover = null;
  let focused = null;
  let clock = 0;
  let introAt = null; // clock time when the draw-in began (first time on screen)
  let raf = 0;
  let last = 0;
  let visible = false;
  let destroyed = false;
  let lastPointer = 'mouse';
  const mq = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  let reduced = !!(mq && mq.matches);

  const DUR = 900;
  const stagger = clamp(1900 / Math.max(routes.length, 1), 38, 90);
  const delayOf = (r) => 300 + r.rank * stagger;

  const col = (k, a = 1) => {
    const c = tokens[k] || FALLBACK[k];
    return `rgba(${c[0]},${c[1]},${c[2]},${a})`;
  };
  const X = (lon) => ox + lon * kx * s;
  const Y = (lat) => oy - lat * s;
  const font = (w, size) => `${w} ${size}px ${MONO}`;
  const labelLS = () => (small ? 0.02 : 0.06); // tighter tracking on narrow maps
  const setLS = (c, em, size) => {
    if (hasLS) c.letterSpacing = (em * size).toFixed(2) + 'px';
  };

  function readTokens() {
    const cs = getComputedStyle(root);
    for (const k in FALLBACK) tokens[k] = parseColor(cs.getPropertyValue('--' + k), FALLBACK[k]);
  }

  /* ---------- layout ---------- */
  function layout() {
    const w = root.clientWidth;
    const h = root.clientHeight;
    if (w < 40 || h < 40) return false;
    W = w;
    H = h;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    small = w < 520;
    fs = 11; // labels never go below 11px
    readTokens();

    let minLat = hubPt.lat;
    let maxLat = hubPt.lat;
    let minLon = hubPt.lon;
    let maxLon = hubPt.lon;
    for (const r of routes) {
      minLat = Math.min(minLat, r.lat);
      maxLat = Math.max(maxLat, r.lat);
      minLon = Math.min(minLon, r.lon);
      maxLon = Math.max(maxLon, r.lon);
    }
    // Equirectangular with a standard parallel at the middle latitude, fitted with padding.
    kx = Math.cos(((minLat + maxLat) / 2) * DEG);
    const spanX = Math.max((maxLon - minLon) * kx, 2);
    const spanY = Math.max(maxLat - minLat, 2);
    let padL = small ? 34 : 54;
    let padR = small ? 30 : 50;
    if (!small) {
      // leave room for the east- and west-most labels to sit outward, fully inside the canvas
      ctx.save();
      ctx.font = font(500, fs);
      setLS(ctx, labelLS(), fs);
      for (const r of routes) {
        const lw = ctx.measureText(r.name.toUpperCase()).width + 16;
        if (r.lon <= minLon + 1.2) padL = Math.max(padL, lw);
        if (r.lon >= maxLon - 1.2) padR = Math.max(padR, lw);
      }
      ctx.restore();
    }
    const padT = small ? 30 : 42;
    const padB = small ? 44 : 60;
    s = Math.min((w - padL - padR) / spanX, (h - padT - padB) / spanY);
    ox = padL + (w - padL - padR - (maxLon - minLon) * kx * s) / 2 - minLon * kx * s;
    oy = padT + (h - padT - padB - (maxLat - minLat) * s) / 2 + maxLat * s;

    hx = X(hubPt.lon);
    hy = Y(hubPt.lat);
    for (const r of routes) {
      r.x = X(r.lon);
      r.y = Y(r.lat);
      const dx = r.x - hx;
      const dy = r.y - hy;
      const d = Math.hypot(dx, dy) || 1;
      let nx = -dy / d;
      let ny = dx / d;
      if (ny > 0) {
        // bow towards the pole, like a great circle on a flat chart
        nx = -nx;
        ny = -ny;
      }
      const bow = d * 0.2;
      r.cx = (hx + r.x) / 2 + nx * bow;
      r.cy = (hy + r.y) / 2 + ny * bow;
      // arc-length lookup table so pulses travel at constant speed
      const N = 48;
      const lut = new Float32Array((N + 1) * 3);
      let px = hx;
      let py = hy;
      let acc = 0;
      for (let i = 0; i <= N; i++) {
        const t = i / N;
        const u = 1 - t;
        const x = u * u * hx + 2 * u * t * r.cx + t * t * r.x;
        const y = u * u * hy + 2 * u * t * r.cy + t * t * r.y;
        acc += Math.hypot(x - px, y - py);
        lut[i * 3] = x;
        lut[i * 3 + 1] = y;
        lut[i * 3 + 2] = acc;
        px = x;
        py = y;
      }
      r.lut = lut;
      r.len = acc || 1;
      r.path = new Path2D();
      r.path.moveTo(hx, hy);
      r.path.quadraticCurveTo(r.cx, r.cy, r.x, r.y);
    }
    buildGlow();
    placeLabels();
    buildStatic();
    return true;
  }

  // point at arc-length fraction u (0..1)
  function at(r, u) {
    const lut = r.lut;
    const n = lut.length / 3 - 1;
    const target = clamp(u, 0, 1) * r.len;
    let lo = 0;
    let hi = n;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (lut[mid * 3 + 2] < target) lo = mid;
      else hi = mid;
    }
    const l0 = lut[lo * 3 + 2];
    const l1 = lut[hi * 3 + 2];
    const f = l1 > l0 ? (target - l0) / (l1 - l0) : 0;
    return [lerp(lut[lo * 3], lut[hi * 3], f), lerp(lut[lo * 3 + 1], lut[hi * 3 + 1], f), (lo + f) / n];
  }

  // partial bezier from the hub up to arc fraction u (exact, via de Casteljau split)
  function partialPath(r, u) {
    const t = at(r, u)[2];
    const q0x = lerp(hx, r.cx, t);
    const q0y = lerp(hy, r.cy, t);
    const q1x = lerp(r.cx, r.x, t);
    const q1y = lerp(r.cy, r.y, t);
    const p = new Path2D();
    p.moveTo(hx, hy);
    p.quadraticCurveTo(q0x, q0y, lerp(q0x, q1x, t), lerp(q0y, q1y, t));
    return p;
  }

  function buildGlow() {
    const n = 64;
    glowCv.width = glowCv.height = n;
    const g = glowCv.getContext('2d');
    const grad = g.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2);
    grad.addColorStop(0, col('signal', 1));
    grad.addColorStop(0.22, col('signal', 0.42));
    grad.addColorStop(0.55, col('signal', 0.1));
    grad.addColorStop(1, col('signal', 0));
    g.clearRect(0, 0, n, n);
    g.fillStyle = grad;
    g.fillRect(0, 0, n, n);
  }

  /* ---------- labels: 8-position collision avoidance, priority order ---------- */
  let reserved = [];
  let labelBoxes = [];
  let hubW1 = 0;
  const LPAD = 4;

  // 8 slots around a point, cheapest first: closest to the preferred angle (deg, screen space),
  // with a small penalty for the stacked N / S slots (side-by-side labels read better).
  function slots(x, y, w, h, pref, g = 7) {
    const d = g * 0.75;
    const list = [
      { a: 0, x: x + g, y: y - h / 2 },
      { a: 45, x: x + d, y: y + d - 2 },
      { a: 90, x: x - w / 2, y: y + g },
      { a: 135, x: x - d - w, y: y + d - 2 },
      { a: 180, x: x - g - w, y: y - h / 2 },
      { a: -135, x: x - d - w, y: y - d - h + 2 },
      { a: -90, x: x - w / 2, y: y - g - h },
      { a: -45, x: x + d, y: y - d - h + 2 },
    ];
    for (const c of list) {
      c.cost = Math.abs(((((c.a - pref) % 360) + 540) % 360) - 180) + (c.a === 90 || c.a === -90 ? 25 : 0);
      c.w = w;
      c.h = h;
    }
    return list.sort((p, q) => p.cost - q.cost);
  }
  const inside = (b) => b.x >= 3 && b.y >= 3 && b.x + b.w <= W - 3 && b.y + b.h <= H - 3;
  const collides = (b, boxes, self) =>
    boxes.some(
      (o) => o.dot !== self && (!self || o !== self.label) && b.x < o.x + o.w + LPAD && b.x + b.w + LPAD > o.x && b.y < o.y + o.h + LPAD && b.y + b.h + LPAD > o.y
    );
  const prefOf = (r) => (r.side != null ? r.side : (Math.atan2(r.y - hy, r.x - hx) * 180) / Math.PI);

  function placeLabels() {
    ctx.save();
    const boxes = [];
    for (const r of routes) boxes.push({ x: r.x - 4, y: r.y - 4, w: 8, h: 8, dot: r });
    boxes.push({ x: hx - 9, y: hy - 9, w: 18, h: 18 });
    // chart furniture: scale bar (bottom right) and north arrow (top right)
    reserved = [
      { x: W - (small ? 118 : 156), y: H - (small ? 46 : 50), w: small ? 114 : 152, h: small ? 32 : 34 },
      { x: W - 36, y: 8, w: 32, h: 46 },
    ];
    // survey-grid edge labels (left: latitudes, bottom: longitudes)
    const latMax = oy / s;
    const latMin = (oy - H) / s;
    for (let lat = Math.ceil(latMin / 5) * 5; lat <= latMax; lat += 5) {
      const y = Y(lat);
      if (y >= 16 && y <= H - 34) reserved.push({ x: 4, y: y - 16, w: 36, h: 14 });
    }
    const lonMin = -ox / (kx * s);
    const lonMax = (W - ox) / (kx * s);
    for (let lon = Math.ceil(lonMin / 5) * 5; lon <= lonMax; lon += 5) {
      const x = X(lon);
      if (x >= 34 && x <= W - 36) reserved.push({ x: x + 2, y: H - 19, w: 36, h: 15 });
    }
    boxes.push(...reserved);

    // hub label first (single line: PRAYAGRAJ · HUB), preferring the west side
    ctx.font = font(600, fs + 1);
    setLS(ctx, 0.08, fs + 1);
    hubW1 = ctx.measureText(hubLabel).width;
    ctx.font = font(500, fs);
    setLS(ctx, 0.1, fs);
    const hw = hubW1 + ctx.measureText(' · FROM').width;
    hubBox = null;
    for (const c of slots(hx, hy, hw, fs + 1, 180, 12)) {
      if (inside(c) && !collides(c, boxes, null)) {
        hubBox = c;
        break;
      }
    }
    if (!hubBox) hubBox = slots(hx, hy, hw, fs + 1, 180, 12).find(inside) || { x: hx - hw - 12, y: hy - fs / 2, w: hw, h: fs + 1 };
    boxes.push(hubBox);

    // cities, highest priority first; a label is dropped only when all 8 slots collide.
    // Narrow maps label only the metros (plus whatever is hovered / selected).
    ctx.font = font(500, fs);
    setLS(ctx, labelLS(), fs);
    for (const r of labelOrder) {
      r.text = r.name.toUpperCase();
      r.tw = ctx.measureText(r.text).width;
      r.label = null;
      r.alt = null;
      r.selSlot = null;
      if (small && r.tier > 0) continue;
      for (const c of slots(r.x, r.y, r.tw, fs, prefOf(r))) {
        if (inside(c) && !collides(c, boxes, r)) {
          r.label = { x: c.x, y: c.y, w: c.w, h: c.h };
          boxes.push(r.label);
          break;
        }
      }
    }
    labelBoxes = boxes;
    ctx.restore();
  }

  // Slot for a city that has no resting label (shown on hover / select): avoid every placed
  // label if possible, otherwise the best in-bounds slot (drawn with a backing plate).
  function altSlot(r) {
    if (r.alt) return r.alt;
    const all = slots(r.x, r.y, r.tw + 8, fs + 6, prefOf(r), 6);
    const b = all.find((c) => inside(c) && !collides(c, labelBoxes, r)) || all.find(inside) || all[0];
    r.alt = { x: Math.round(clamp(b.x, 3, W - b.w - 3)), y: Math.round(clamp(b.y, 3, H - b.h - 3)), w: b.w, h: b.h, plate: true };
    return r.alt;
  }

  /* ---------- static layer: survey grid, edge labels, scale bar, north arrow ---------- */
  function buildStatic() {
    staticCv.width = canvas.width;
    staticCv.height = canvas.height;
    const g = staticCv.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    const lonMin = (0 - ox) / (kx * s);
    const lonMax = (W - ox) / (kx * s);
    const latMax = oy / s;
    const latMin = (oy - H) / s;
    const cx = W / 2;
    const cy = H / 2;
    const R = Math.hypot(cx, cy);
    const snap = (v) => Math.round(v * dpr) / dpr;
    const fade = (x, y) => 1 - 0.6 * Math.pow(Math.hypot(x - cx, y - cy) / R, 2);
    const step = small ? 4 : 5;
    const lats = [];
    const lons = [];
    for (let lat = Math.ceil(latMin / 5) * 5; lat <= latMax; lat += 5) lats.push(lat);
    for (let lon = Math.ceil(lonMin / 5) * 5; lon <= lonMax; lon += 5) lons.push(lon);

    g.fillStyle = col('text', 1);
    for (const lat of lats) {
      const y = snap(Y(lat));
      for (let x = 2; x < W; x += step) {
        g.globalAlpha = 0.15 * fade(x, y);
        g.fillRect(snap(x), y, 1, 1);
      }
    }
    for (const lon of lons) {
      const x = snap(X(lon));
      for (let y = 2; y < H; y += step) {
        g.globalAlpha = 0.15 * fade(x, y);
        g.fillRect(x, snap(y), 1, 1);
      }
    }
    // intersections: small survey crosses
    g.strokeStyle = col('text', 1);
    g.lineWidth = 1;
    for (const lat of lats)
      for (const lon of lons) {
        const x = snap(X(lon)) + 0.5;
        const y = snap(Y(lat)) + 0.5;
        g.globalAlpha = 0.34 * fade(x, y);
        g.beginPath();
        g.moveTo(x - 3.5, y);
        g.lineTo(x + 3.5, y);
        g.moveTo(x, y - 3.5);
        g.lineTo(x, y + 3.5);
        g.stroke();
      }
    g.globalAlpha = 1;

    // edge labels
    const lfs = 11;
    g.font = font(400, lfs);
    setLS(g, 0.04, lfs);
    g.fillStyle = col('muted', 0.75);
    g.textBaseline = 'alphabetic';
    g.textAlign = 'left';
    for (const lat of lats) {
      const y = Y(lat);
      if (y < 16 || y > H - 34) continue;
      g.fillText(`${Math.abs(lat)}°${lat >= 0 ? 'N' : 'S'}`, 6, Math.round(y - 5));
    }
    for (const lon of lons) {
      const x = X(lon);
      if (x < 34 || x > W - 36) continue;
      g.fillText(`${Math.abs(lon)}°${lon >= 0 ? 'E' : 'W'}`, Math.round(x + 4), H - 7);
    }

    // scale bar (bottom right): kilometres at the middle latitude
    const pxPerKm = s / 111.32;
    let km = 500;
    while (km * pxPerKm > (small ? 84 : 120) && km > 100) km /= 2;
    const len = km * pxPerKm;
    const x1 = Math.round(W - (small ? 14 : 20)) + 0.5;
    const x0 = Math.round(x1 - len) + 0.5;
    const yb = Math.round(H - (small ? 24 : 28)) + 0.5;
    g.strokeStyle = col('muted', 0.7);
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(x0, yb);
    g.lineTo(x1, yb);
    for (const x of [x0, (x0 + x1) / 2, x1]) {
      g.moveTo(Math.round(x) + 0.5, yb - 4);
      g.lineTo(Math.round(x) + 0.5, yb + (x === x0 || x === x1 ? 4 : 0));
    }
    g.stroke();
    g.fillStyle = col('muted', 0.85);
    g.fillRect(x0, yb - 1.5, (x1 - x0) / 2, 2);
    g.textAlign = 'left';
    g.fillText('0', x0 - 1, yb - 8);
    g.textAlign = 'right';
    g.fillText(`${km} KM`, x1 + 2, yb - 8);

    // north arrow (top right)
    const nx = Math.round(W - (small ? 18 : 24)) + 0.5;
    const ny = small ? 14 : 18;
    g.strokeStyle = col('muted', 0.8);
    g.beginPath();
    g.moveTo(nx, ny + 22);
    g.lineTo(nx, ny);
    g.moveTo(nx - 3.5, ny + 6);
    g.lineTo(nx, ny);
    g.lineTo(nx + 3.5, ny + 6);
    g.stroke();
    g.textAlign = 'center';
    g.fillStyle = col('muted', 0.9);
    g.fillText('N', nx + 0.5, ny + 37);
    g.textAlign = 'left';
  }

  /* ---------- per-frame render ---------- */
  function arcProgress(r, it) {
    if (reduced) return 1;
    if (it < 0) return 0;
    return easeOut(clamp((it - delayOf(r)) / DUR, 0, 1));
  }
  function dotAlpha(r, it) {
    if (reduced) return 1;
    if (it < 0) return 0;
    return clamp((it - delayOf(r) - DUR * 0.82) / 260, 0, 1);
  }

  function roundRect(c, x, y, w, h, rad) {
    c.beginPath();
    if (c.roundRect) c.roundRect(x, y, w, h, rad);
    else c.rect(x, y, w, h);
  }

  // text with a dark knock-out halo so labels stay legible where arcs converge
  function haloText(str, x, y, fill) {
    x = Math.round(x * dpr) / dpr;
    y = Math.round(y * dpr) / dpr;
    ctx.lineWidth = 3;
    ctx.strokeStyle = col('ink', 0.72);
    ctx.strokeText(str, x, y);
    ctx.fillStyle = fill;
    ctx.fillText(str, x, y);
  }

  // The selected label sits a little further out so it clears the selection rings.
  function selSlot(r) {
    if (r.selSlot) return r.selSlot;
    const c = slots(r.x, r.y, r.tw, fs, prefOf(r), 15).find((b) => inside(b) && !collides(b, labelBoxes, r));
    r.selSlot = c ? { x: c.x, y: c.y, w: c.w, h: c.h } : r.label || altSlot(r);
    return r.selSlot;
  }

  function drawLabel(r, color, weight, slot) {
    const b = slot || r.label || altSlot(r);
    ctx.font = font(weight, fs);
    setLS(ctx, labelLS(), fs);
    if (b.plate) {
      ctx.fillStyle = col('ink', 0.88);
      roundRect(ctx, b.x, b.y, b.w, b.h, 3);
      ctx.fill();
      haloText(r.text, b.x + 4, b.y + b.h / 2 + fs * 0.36, color);
    } else haloText(r.text, b.x, b.y + b.h / 2 + fs * 0.36, color);
  }

  function render() {
    if (!W) return;
    const T = clock;
    const it = reduced ? 1e9 : introAt == null ? -1 : T - introAt;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.clearRect(0, 0, W, H);
    ctx.drawImage(staticCv, 0, 0, W, H);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';

    // 1. base arcs
    const pens = [];
    ctx.lineWidth = 1;
    ctx.strokeStyle = col('signal', 0.35);
    for (const r of routes) {
      const p = arcProgress(r, it);
      r.p = p;
      if (p <= 0) continue;
      if (p >= 1) ctx.stroke(r.path);
      else {
        ctx.stroke(partialPath(r, p));
        pens.push(at(r, p));
      }
    }

    // 2. hovered arc
    if (hover && hover !== sel && hover.p > 0) {
      ctx.strokeStyle = col('signal', 0.8);
      ctx.lineWidth = 1.25;
      ctx.stroke(hover.p >= 1 ? hover.path : partialPath(hover, hover.p));
    }

    // 3. freight pulses (comet heads with short tails), additive
    const tailPx = small ? 22 : 34;
    const G = small ? 9 : 12;
    if (!reduced && it > 0) {
      ctx.globalCompositeOperation = 'lighter';
      for (const r of routes) {
        const local = it - delayOf(r) - DUR - 250;
        r.flash = 0;
        if (local <= 0) continue;
        const cycle = r.travel + r.rest;
        const ph = (local + r.seed * cycle) % cycle;
        const fadeIn = clamp(local / 700, 0, 1);
        if (ph > r.travel) {
          const q = (ph - r.travel) / 520;
          if (q < 1 && local > ph) r.flash = (1 - q) * fadeIn;
          continue;
        }
        const u = ph / r.travel;
        const tl = Math.min(tailPx / r.len, u);
        const steps = 9;
        let prev = at(r, u - tl);
        for (let k = 1; k <= steps; k++) {
          const cur = at(r, u - tl + (tl * k) / steps);
          const a = k / steps;
          ctx.strokeStyle = col('signal', a * a * 0.9 * fadeIn);
          ctx.lineWidth = 0.6 + a * 1.5;
          ctx.beginPath();
          ctx.moveTo(prev[0], prev[1]);
          ctx.lineTo(cur[0], cur[1]);
          ctx.stroke();
          prev = cur;
        }
        ctx.globalAlpha = 0.85 * fadeIn;
        ctx.drawImage(glowCv, prev[0] - G, prev[1] - G, G * 2, G * 2);
        ctx.globalAlpha = 1;
        ctx.fillStyle = col('dawn', 0.95 * fadeIn);
        ctx.beginPath();
        ctx.arc(prev[0], prev[1], 1.25, 0, TAU);
        ctx.fill();
      }
      // drawing pens during the intro
      for (const p of pens) {
        ctx.globalAlpha = 0.9;
        ctx.drawImage(glowCv, p[0] - G, p[1] - G, G * 2, G * 2);
        ctx.globalAlpha = 1;
        ctx.fillStyle = col('dawn', 1);
        ctx.beginPath();
        ctx.arc(p[0], p[1], 1.3, 0, TAU);
        ctx.fill();
      }
      ctx.globalCompositeOperation = 'source-over';
    }

    // 4. selected arc: fully lit, with a dash running hub -> city
    if (sel && sel.p > 0) {
      const path = sel.p >= 1 ? sel.path : partialPath(sel, sel.p);
      ctx.save();
      ctx.strokeStyle = col('signal', 0.16);
      ctx.lineWidth = 7;
      ctx.stroke(path);
      ctx.strokeStyle = col('signal', 1);
      ctx.lineWidth = 1.6;
      ctx.stroke(path);
      ctx.setLineDash([2.5, 8]);
      ctx.lineDashOffset = reduced ? 0 : -T * 0.028;
      ctx.strokeStyle = col('dawn', 0.95);
      ctx.lineWidth = 1.7;
      ctx.stroke(path);
      ctx.restore();
    }

    // 5. city dots + labels
    for (const r of routes) {
      const da = dotAlpha(r, it);
      if (da <= 0) continue;
      const isSel = r === sel;
      const isHov = r === hover;
      if (!reduced) {
        const lt = it - delayOf(r) - DUR;
        if (lt > 0 && lt < 720) {
          const q = lt / 720;
          ctx.strokeStyle = col('signal', (1 - q) * 0.85);
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.arc(r.x, r.y, 2 + easeOut(q) * 13, 0, TAU);
          ctx.stroke();
        }
        if (r.flash > 0) {
          ctx.strokeStyle = col('signal', r.flash * 0.7);
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.arc(r.x, r.y, 2.5 + (1 - r.flash) * 7, 0, TAU);
          ctx.stroke();
        }
      }
      ctx.fillStyle = col('text', (isSel || isHov ? 1 : 0.82 + (r.flash || 0) * 0.18) * da);
      ctx.beginPath();
      ctx.arc(r.x, r.y, isSel ? 2.6 : isHov ? 2.4 : 1.9, 0, TAU);
      ctx.fill();
      if (isSel) continue; // drawn on top, after the hub
      if (isHov) drawLabel(r, col('text', 1), 500);
      else if (r.label) drawLabel(r, col('text', 0.74 * da), 500);
    }

    // 6. hub beacon
    drawHub(T);

    // 7. selected city: ring, rotating dashed halo, label in signal orange (always shown)
    if (sel && dotAlpha(sel, it) > 0) drawSelected(T, dotAlpha(sel, it));

    // 8. keyboard focus reticle
    if (focused) {
      const x = focused.x;
      const y = focused.y;
      const a = 15;
      const l = 5;
      ctx.strokeStyle = col('text', 0.95);
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        ctx.moveTo(x + sx * a, y + sy * (a - l));
        ctx.lineTo(x + sx * a, y + sy * a);
        ctx.lineTo(x + sx * (a - l), y + sy * a);
      }
      ctx.stroke();
    }
  }

  function drawHub(T) {
    const R = small ? 34 : 52;
    ctx.lineWidth = 1;
    if (!reduced) {
      for (let i = 0; i < 3; i++) {
        const p = fract(T / 3300 + i / 3);
        ctx.strokeStyle = col('signal', Math.pow(1 - p, 1.7) * 0.65);
        ctx.beginPath();
        ctx.arc(hx, hy, 5 + easeOut(p) * R, 0, TAU);
        ctx.stroke();
      }
    } else {
      for (const [rad, a] of [[14, 0.35], [26, 0.18]]) {
        ctx.strokeStyle = col('signal', a);
        ctx.beginPath();
        ctx.arc(hx, hy, rad, 0, TAU);
        ctx.stroke();
      }
    }
    const pulse = reduced ? 1 : 0.88 + 0.12 * Math.sin(T / 420);
    const G = (small ? 20 : 27) * pulse;
    ctx.globalCompositeOperation = 'lighter';
    ctx.drawImage(glowCv, hx - G, hy - G, G * 2, G * 2);
    ctx.globalCompositeOperation = 'source-over';
    ctx.strokeStyle = col('signal', 1);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(hx, hy, 5.5, 0, TAU);
    ctx.stroke();
    ctx.fillStyle = col('dawn', 1);
    ctx.beginPath();
    ctx.arc(hx, hy, 2.6, 0, TAU);
    ctx.fill();

    if (hubBox) {
      const b = hubBox;
      const base = b.y + b.h / 2 + (fs + 1) * 0.36;
      ctx.font = font(600, fs + 1);
      setLS(ctx, 0.08, fs + 1);
      haloText(hubLabel, b.x, base, col('signal', 1));
      ctx.font = font(500, fs);
      setLS(ctx, 0.1, fs);
      haloText(' · FROM', b.x + hubW1, base, col('muted', 1));
    }
  }

  function drawSelected(T, a) {
    const r = sel;
    ctx.globalAlpha = a;
    ctx.strokeStyle = col('signal', 1);
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(r.x, r.y, 7, 0, TAU);
    ctx.stroke();
    ctx.save();
    ctx.translate(r.x, r.y);
    ctx.rotate(reduced ? 0 : T / 2600);
    ctx.setLineDash([2, 3.5]);
    ctx.strokeStyle = col('signal', 0.55);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(0, 0, 11.5, 0, TAU);
    ctx.stroke();
    ctx.restore();

    drawLabel(r, col('signal', 1), 600, selSlot(r));
    ctx.globalAlpha = 1;
  }

  /* ---------- loop ---------- */
  const shouldRun = () => !destroyed && visible && !document.hidden && !reduced && W > 0;
  function tick(now) {
    raf = 0;
    const dt = last ? Math.min(now - last, 50) : 16;
    last = now;
    clock += dt;
    render();
    if (shouldRun()) raf = requestAnimationFrame(tick);
  }
  function update() {
    if (shouldRun()) {
      if (!raf) {
        last = 0;
        raf = requestAnimationFrame(tick);
      }
    } else if (raf) {
      cancelAnimationFrame(raf);
      raf = 0;
    }
  }
  let pending = 0;
  function kick() {
    if (raf || pending || destroyed) return; // the running loop will pick it up
    pending = requestAnimationFrame(() => {
      pending = 0;
      render();
    });
  }

  /* ---------- selection ---------- */
  function selectRoute(r, silent) {
    if (!r || r === sel) return;
    sel = r;
    for (const b of buttons) b.setAttribute('aria-pressed', b._route === r ? 'true' : 'false');
    if (!silent && typeof onSelect === 'function') onSelect({ name: r.name, state: r.state, km: r.km, days: r.days });
    kick();
  }
  function find(name) {
    const n = norm(name);
    if (!n) return null;
    return routes.find((r) => norm(r.name) === n) || routes.find((r) => norm(r.name).startsWith(n)) || null;
  }
  function hit(x, y, radius) {
    let best = null;
    let bd = radius * radius;
    for (const r of routes) {
      if (r.p !== undefined && r.p < 1 && !reduced) continue; // not drawn yet
      const d = (r.x - x) ** 2 + (r.y - y) ** 2;
      if (d <= bd) {
        bd = d;
        best = r;
      }
    }
    return best;
  }
  function localXY(e) {
    const rect = canvas.getBoundingClientRect();
    return [e.clientX - rect.left, e.clientY - rect.top];
  }

  const onMove = (e) => {
    lastPointer = e.pointerType || 'mouse';
    if (e.pointerType && e.pointerType !== 'mouse' && e.pointerType !== 'pen') return;
    const [x, y] = localXY(e);
    const r = hit(x, y, 18);
    if (r !== hover) {
      hover = r;
      canvas.classList.toggle('is-hot', !!r);
      if (r) selectRoute(r);
      kick();
    }
  };
  const onLeave = () => {
    if (hover) {
      hover = null;
      canvas.classList.remove('is-hot');
      kick();
    }
  };
  const onDown = (e) => {
    lastPointer = e.pointerType || 'mouse';
  };
  const onClick = (e) => {
    const [x, y] = localXY(e);
    const r = hit(x, y, lastPointer === 'touch' ? 28 : 20);
    if (r) selectRoute(r);
  };
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerleave', onLeave);
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('click', onClick);

  const onFocusIn = (e) => {
    const b = e.target.closest && e.target.closest('.net__btn');
    if (!b) return;
    focused = b._route;
    selectRoute(b._route);
    kick();
  };
  const onFocusOut = () => {
    focused = null;
    kick();
  };
  const onListClick = (e) => {
    const b = e.target.closest && e.target.closest('.net__btn');
    if (b) selectRoute(b._route);
  };
  listEl.addEventListener('focusin', onFocusIn);
  listEl.addEventListener('focusout', onFocusOut);
  listEl.addEventListener('click', onListClick);

  /* ---------- observers ---------- */
  const ro = new ResizeObserver(() => {
    if (layout()) {
      render();
      update();
    }
  });
  ro.observe(root);

  const io = new IntersectionObserver(
    (entries) => {
      const e = entries[entries.length - 1];
      visible = e.isIntersecting;
      if (visible && introAt == null && e.intersectionRatio >= 0.25) introAt = clock;
      update();
      if (!visible) render(); // leave a correct still frame
    },
    { threshold: [0, 0.25, 0.5] }
  );
  io.observe(root);

  const onVis = () => update();
  document.addEventListener('visibilitychange', onVis);

  const onMotion = () => {
    reduced = !!(mq && mq.matches);
    update();
    kick();
  };
  if (mq) {
    if (mq.addEventListener) mq.addEventListener('change', onMotion);
    else if (mq.addListener) mq.addListener(onMotion);
  }

  if (document.fonts && document.fonts.load) {
    Promise.all([document.fonts.load(font(500, 10)), document.fonts.load(font(600, 10))])
      .catch(() => {})
      .then(() => {
        if (destroyed || !W) return;
        if (layout()) kick();
      });
  }

  if (layout()) render();

  // Default selection: Mumbai if present, else the farthest route.
  const initial = find('Mumbai') || routes[routes.length - 1] || null;
  if (initial) {
    selectRoute(initial, true);
    queueMicrotask(() => {
      if (!destroyed && sel === initial && typeof onSelect === 'function')
        onSelect({ name: initial.name, state: initial.state, km: initial.km, days: initial.days });
    });
  }

  return {
    select(name) {
      const r = find(name);
      if (r) selectRoute(r);
      return !!r;
    },
    destroy() {
      destroyed = true;
      if (raf) cancelAnimationFrame(raf);
      if (pending) cancelAnimationFrame(pending);
      raf = pending = 0;
      ro.disconnect();
      io.disconnect();
      document.removeEventListener('visibilitychange', onVis);
      if (mq) {
        if (mq.removeEventListener) mq.removeEventListener('change', onMotion);
        else if (mq.removeListener) mq.removeListener(onMotion);
      }
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerleave', onLeave);
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('click', onClick);
      listEl.removeEventListener('focusin', onFocusIn);
      listEl.removeEventListener('focusout', onFocusOut);
      listEl.removeEventListener('click', onListClick);
      root.remove();
    },
  };
}
