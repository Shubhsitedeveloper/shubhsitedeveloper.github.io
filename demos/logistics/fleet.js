/* ROUTEX · fleet.js
 * "Fleet blueprints": technical side elevations, every vehicle drawn TO THE SAME SCALE.
 *
 * export function mountFleet(container, fleet)
 *   fleet: [{ id, name, type, length_ft, payload_t, body, bestFor, axles? }]
 *   returns { root, track, destroy() }
 * export function fleetSummary(fleet) -> { count, maxPayload, minPayload }
 *
 * Scale honesty: every card shares one SVG viewBox in feet (S user units per foot) and every
 * card has the same CSS width, so px-per-ft is identical across cards. A 7 ft pickup really is
 * tiny next to a 40 ft trailer.
 */

const S = 10; // SVG user units per foot
let instances = 0;

export function fleetSummary(fleet = []) {
  const list = Array.isArray(fleet) ? fleet : [];
  const p = list.map((v) => +(v && v.payload_t)).filter((n) => Number.isFinite(n) && n > 0);
  return {
    count: list.length,
    maxPayload: p.length ? Math.max(...p) : 0,
    minPayload: p.length ? Math.min(...p) : 0,
  };
}

/* ---------------- classification ---------------- */

function classify(v) {
  const L = Math.max(4, +v.length_ft || 0);
  const payload = +v.payload_t || 0;
  const all = `${v.type || ''} ${v.body || ''} ${v.name || ''} ${v.id || ''}`.toLowerCase();
  const bt = `${v.body || ''} ${v.type || ''}`.toLowerCase();

  let kind = 'rigid';
  if (/trailer|flat ?-?bed|semi|low ?-?bed|tractor|\bodc\b|over.?dimension|hydraulic axle/.test(all) || L >= 38) kind = 'trailer';
  else if (/pick ?-?up|mini ?-?truck|\bace\b|\bscv\b|small commercial/.test(all) || L <= 9) kind = 'pickup';

  let body;
  if (kind === 'trailer') {
    const t = `${all} ${v.bestFor || ''}`.toLowerCase();
    body = /\bodc\b|over.?dimension|low ?-?bed|machinery|project|heavy lift/.test(t) && !/container/.test(bt) ? 'odc' : 'container';
  }
  else if (/reefer|refrigerat|cold chain|temperature|insulated/.test(all)) body = 'reefer';
  else if (/container|\bsxl\b|\bmxl\b|\btxl\b/.test(bt)) body = 'container';
  else if (/open|half|side ?wall|platform|tipper|dumper|flat/.test(bt)) body = 'open';
  else if (/closed|box|covered|van|enclosed/.test(bt)) body = 'closed';
  else body = kind === 'pickup' ? 'open' : /container|sxl|mxl/.test(all) ? 'container' : 'closed';

  // axles: explicit > "10 wheeler"/"12 tyre" > sensible default for the class
  let axles = Number.isFinite(+v.axles) && +v.axles >= 2 ? Math.round(+v.axles) : null;
  if (axles == null) {
    const m = all.match(/(\d{1,2})\s*-?\s*(?:wheel(?:er)?s?|tyres?|tires?)\b/);
    if (m && +m[1] >= 4) axles = 1 + Math.ceil((+m[1] - 2) / 4);
  }
  if (axles == null) {
    if (kind === 'pickup') axles = 2;
    else if (kind === 'trailer') axles = body === 'odc' ? 7 : payload >= 30 ? 6 : 5;
    else if (/\btxl\b/.test(all)) axles = 4;
    else if (/\bmxl\b|multi.?axle|tandem/.test(all)) axles = 3;
    else if (/\bsxl\b|single.?axle/.test(all)) axles = 2;
    else axles = L >= 28 && payload >= 12 ? 3 : 2;
  }
  if (kind === 'pickup') axles = 2;
  let tractorAxles = 0;
  let trailerAxles = 0;
  let axleText;
  if (kind === 'trailer') {
    // For a semi-trailer a small number (<= 4) is read as the trailer's own axles, pulled by a
    // 2-axle tractor; 5+ is read as the whole rig.
    if (axles <= 4) {
      trailerAxles = Math.max(1, axles);
      tractorAxles = 2;
    } else {
      tractorAxles = axles >= 6 ? 3 : 2;
      trailerAxles = Math.max(1, Math.min(5, axles - tractorAxles));
    }
    axles = tractorAxles + trailerAxles;
    axleText = `${tractorAxles}+${trailerAxles}`;
  } else {
    axles = Math.max(2, Math.min(5, axles));
    axleText = String(axles);
  }
  return { L, payload, kind, body, axles, axleText, tractorAxles, trailerAxles };
}

/* ---------------- drawing sheet (coordinates in feet, y up from the ground) ---------------- */

class Sheet {
  constructor() {
    this.items = [];
  }
  add(g, cmds, cls) {
    this.items.push({ g, cmds, cls });
  }
  line(g, x1, y1, x2, y2, cls) {
    this.add(g, ['M', x1, y1, 'L', x2, y2], cls);
  }
  multi(g, segs, cls) {
    const c = [];
    for (const [a, b, d, e] of segs) c.push('M', a, b, 'L', d, e);
    if (c.length) this.add(g, c, cls);
  }
  rect(g, x, y, w, h, cls) {
    this.add(g, ['M', x, y, 'L', x + w, y, 'L', x + w, y + h, 'L', x, y + h, 'Z'], cls);
  }
  rrect(g, x, y, w, h, r, cls) {
    r = Math.min(r, w / 2, h / 2);
    this.add(
      g,
      ['M', x + r, y, 'L', x + w - r, y, 'Q', x + w, y, x + w, y + r, 'L', x + w, y + h - r, 'Q', x + w, y + h, x + w - r, y + h,
        'L', x + r, y + h, 'Q', x, y + h, x, y + h - r, 'L', x, y + r, 'Q', x, y, x + r, y, 'Z'],
      cls
    );
  }
  circle(g, cx, cy, r, cls) {
    this.add(g, ['M', cx - r, cy, 'A', r, r, 0, 1, cx + r, cy, 'A', r, r, 0, 1, cx - r, cy, 'Z'], cls);
  }
  text(g, x, y, str, cls, extra = {}) {
    this.items.push({ g, x, y, text: str, cls, ...extra });
  }
}

const r2 = (v) => Math.round(v * 100) / 100;

function toD(cmds, ox, gy) {
  const X = (x) => r2((ox + x) * S);
  const Y = (y) => r2((gy - y) * S);
  let out = '';
  for (let i = 0; i < cmds.length; ) {
    const c = cmds[i++];
    if (c === 'M' || c === 'L') {
      out += c + X(cmds[i++]);
      out += ' ' + Y(cmds[i++]);
    } else if (c === 'Q') {
      out += 'Q' + X(cmds[i++]);
      out += ' ' + Y(cmds[i++]);
      out += ' ' + X(cmds[i++]);
      out += ' ' + Y(cmds[i++]);
    } else if (c === 'A') {
      const rx = r2(cmds[i++] * S);
      const ry = r2(cmds[i++] * S);
      const la = cmds[i++];
      const sw = cmds[i++];
      out += `A${rx} ${ry} 0 ${la} ${sw} ` + X(cmds[i++]);
      out += ' ' + Y(cmds[i++]);
    } else if (c === 'Z') out += 'Z';
  }
  return out;
}

/* ---------------- parts ---------------- */

function wheel(sh, x, r) {
  sh.circle('wheel', x, r, r, 'w'); // tyre (filled with paper colour so it hides what is behind)
  sh.circle('wheel', x, r, r * 0.84, 'vf'); // sidewall
  sh.circle('wheel', x, r, r * 0.58, 'v'); // rim
  sh.circle('wheel', x, r, r * 0.18, 'v'); // hub
}

function fender(sh, x, r) {
  const R = r + 0.2;
  sh.add('over', ['M', x - 0.866 * R, r + 0.5 * R, 'A', R, R, 0, 1, x + 0.866 * R, r + 0.5 * R], 'vf');
}

function centerline(sh, x, r) {
  sh.multi('cl', [[x, -0.35, x, 2 * r + 0.45], [x - r - 0.45, r, x + r + 0.45, r]], 'c');
}

// Forward-control (cab-over) truck cab, Indian style. Returns the front x.
function cab(sh, { cab0, cl, ch, r, fA }) {
  const F = cab0 + cl;
  const yc = r + 0.18;
  const ra = r + 0.32;
  const ws = ch * 0.57;
  sh.add('veh', ['M', cab0, yc, 'L', cab0, ch - 0.4, 'Q', cab0, ch, cab0 + 0.4, ch, 'L', F - 1.05, ch, 'Q', F - 0.3, ch, F - 0.22, ch - 0.6,
    'L', F, ws, 'L', F, 2.25, 'L', F + 0.14, 2.25, 'L', F + 0.14, 1.3, 'L', F - 0.75, 1.3, 'L', F - 0.75, yc,
    'L', fA + ra, yc, 'A', ra, ra, 0, 0, fA - ra, yc, 'Z'], 'v');
  // windscreen glass edge
  sh.line('veh', F - 0.55, ch - 0.65, F - 0.33, ws + 0.05, 'vf');
  // door, window, handle
  const dF = F - 0.5;
  const dR = dF - cl * 0.52;
  const dB = 2 * r + 0.6;
  const dT = ch - 0.55;
  sh.add('veh', ['M', dR, dB, 'L', dR, dT, 'L', dF - 0.3, dT, 'L', dF, ws + 0.2, 'L', dF, dB, 'Z'], 'v');
  sh.add('veh', ['M', dR + 0.3, ws + 0.35, 'L', dR + 0.3, dT - 0.3, 'L', dF - 0.5, dT - 0.3, 'L', dF - 0.3, ws + 0.35, 'Z'], 'vf');
  sh.line('veh', dR + 0.35, ws - 0.4, dR + 0.95, ws - 0.4, 'v');
  // rear quarter window on long (sleeper) cabs
  if (dR - cab0 > 2) sh.rrect('veh', cab0 + 0.45, ws + 0.5, dR - cab0 - 0.85, dT - ws - 1.0, 0.18, 'vf');
  // step behind the wheel arch
  if (fA - ra - cab0 > 1.3) sh.add('veh', ['M', cab0 + 0.3, yc, 'L', cab0 + 0.3, yc - 0.6, 'L', cab0 + 1.2, yc - 0.6, 'L', cab0 + 1.2, yc], 'vf');
  // sun visor, headlamp, west-coast mirror
  sh.line('veh', F - 0.95, ch + 0.02, F + 0.22, ch - 0.16, 'v');
  sh.rrect('veh', F - 0.62, 2.45, 0.52, 0.5, 0.1, 'vf');
  sh.multi('veh', [[F - 0.15, ch - 1.35, F + 0.6, ch - 1.2], [F - 0.05, ch - 2.6, F + 0.6, ch - 2.45]], 'vf');
  sh.rrect('veh', F + 0.55, ch - 2.9, 0.3, 1.9, 0.12, 'v');
  return F + 0.85;
}

// Cargo bodies. Returns the top of the body over its own length.
function cargoBody(sh, type, x0, x1, yb, yf, H, o = {}) {
  const L = x1 - x0;
  const yt = yf + H;
  if (type === 'open') {
    const hb = o.headboard || 0;
    const ht = yt + hb;
    sh.add('body', ['M', x0, yb, 'L', x0, yt, 'L', x1 - 0.4, yt, 'L', x1 - 0.4, ht, 'L', x1, ht, 'L', x1, yb, 'Z'], 'b');
    const segs = [[x0, yf, x1 - 0.4, yf], [x0, yt - 0.22, x1 - 0.4, yt - 0.22]];
    for (const k of [1 / 3, 2 / 3]) segs.push([x0, yf + (H - 0.22) * k, x1 - 0.4, yf + (H - 0.22) * k]);
    const n = Math.max(2, Math.round(L / 6));
    for (let i = 1; i < n; i++) {
      const x = x0 + (L * i) / n;
      segs.push([x - 0.12, yf, x - 0.12, yt], [x + 0.12, yf, x + 0.12, yt]);
    }
    sh.multi('bodyd', segs, 'bd');
    // rope hooks along the sill
    const m = Math.max(3, Math.round(L / 2.3));
    const hooks = [];
    for (let i = 0; i <= m; i++) {
      const x = x0 + 0.45 + ((L - 1.1) * i) / m;
      hooks.push('M', x, yb, 'L', x, yb - 0.3, 'Q', x, yb - 0.5, x + 0.2, yb - 0.48);
    }
    sh.add('bodyd', hooks, 'bd');
    // the Indian cab-top canopy ("carrier") that runs forward from the headboard
    if (o.canopy) {
      const cx = o.canopy;
      sh.add('body', ['M', x1, ht, 'L', cx, ht, 'Q', cx + 0.45, ht, cx + 0.45, ht - 0.4, 'L', x1, ht - 0.4], 'b');
    }
    return ht;
  }
  if (type === 'container') {
    sh.rect('body', x0, yb, L, yt - yb, 'b');
    const rb = yb + 0.55;
    const rt = yt - 0.42;
    sh.multi('bodyd', [[x0, rb, x1, rb], [x0, rt, x1, rt], [x0 + 0.6, rb, x0 + 0.6, rt], [x1 - 0.6, rb, x1 - 0.6, rt]], 'bd');
    for (const [x, y] of [[x0, yb], [x1 - 0.6, yb], [x0, rt], [x1 - 0.6, rt]]) sh.rect('bodyd', x, y, 0.6, 0.42, 'bd');
    const cor = [];
    for (let x = x0 + 1.05; x < x1 - 0.95; x += 0.72) cor.push([x, rb + 0.12, x, rt - 0.12]);
    sh.multi('bodyd', cor, 'bdf');
    return yt;
  }
  // closed box (and reefer)
  sh.add('body', ['M', x0, yb, 'L', x0, yt - 0.25, 'Q', x0, yt, x0 + 0.25, yt, 'L', x1 - 0.25, yt, 'Q', x1, yt, x1, yt - 0.25, 'L', x1, yb, 'Z'], 'b');
  const rr = yt - 0.38;
  sh.multi('bodyd', [[x0, yf, x1, yf], [x0, rr, x1, rr], [x0 + 0.32, yf, x0 + 0.32, rr]], 'bd');
  const n = Math.max(3, Math.round(L / 4));
  const posts = [];
  for (let i = 1; i < n; i++) posts.push([x0 + (L * i) / n, yf, x0 + (L * i) / n, rr]);
  sh.multi('bodyd', posts, 'bdf');
  for (const k of [0.18, 0.5, 0.82]) sh.rect('bodyd', x0 + 0.06, yf + (rr - yf) * k - 0.12, 0.42, 0.24, 'bd');
  if (type === 'reefer') {
    const ub = Math.max(yt - 2.3, (o.cabTop || 0) + 0.3);
    if (yt - 0.25 - ub > 0.8) {
      sh.rrect('body', x1 - 0.05, ub, 0.75, yt - 0.25 - ub, 0.14, 'b');
      const g = [];
      for (let k = 1; k <= 3; k++) g.push([x1 + 0.12, ub + ((yt - 0.25 - ub) * k) / 4, x1 + 0.55, ub + ((yt - 0.25 - ub) * k) / 4]);
      sh.multi('bodyd', g, 'bd');
    }
  }
  return yt;
}

/* ---------------- vehicles ---------------- */

function buildPickup(sh, sp) {
  const L = sp.L;
  const r = 0.95;
  const floor = 2.35;
  const yb = floor - 0.3;
  const railB = yb - 0.42;
  const cab0 = L + 0.25;
  const F = cab0 + 4.7;
  const ch = 6.0;
  const fA = cab0 + 2.75;
  const rA = Math.max(r + 0.6, L * 0.42);
  // chassis
  sh.rect('chassis', 0.35, railB, F - 0.3 - 0.35, 0.42, 'v');
  // body
  const closed = sp.body === 'closed' || sp.body === 'reefer' || sp.body === 'container';
  const top = closed
    ? cargoBody(sh, 'closed', 0, L, yb, floor, 4.2, {})
    : cargoBody(sh, 'open', 0, L, yb, floor, 1.3, { headboard: 0.9 });
  // cab: compact forward-control mini truck
  const yc = 1.12;
  const ra = r + 0.2;
  sh.add('veh', ['M', cab0, yc, 'L', cab0, ch - 0.3, 'Q', cab0, ch, cab0 + 0.3, ch, 'L', F - 1.45, ch, 'Q', F - 1.0, ch, F - 0.86, ch - 0.35,
    'L', F - 0.2, 3.45, 'Q', F, 3.3, F, 3.0, 'L', F + 0.05, 1.65, 'L', F - 0.12, yc, 'L', fA + ra, yc, 'A', ra, ra, 0, 0, fA - ra, yc, 'Z'], 'v');
  sh.line('veh', F - 1.2, ch - 0.42, F - 0.55, 3.55, 'vf');
  sh.add('veh', ['M', cab0 + 0.35, 2.45, 'L', cab0 + 0.35, ch - 0.4, 'L', F - 1.48, ch - 0.4, 'L', F - 0.68, 3.5, 'L', F - 0.68, 2.45, 'Z'], 'v');
  sh.add('veh', ['M', cab0 + 0.6, 3.85, 'L', cab0 + 0.6, ch - 0.66, 'L', F - 1.6, ch - 0.66, 'L', F - 0.95, 3.85, 'Z'], 'vf');
  sh.line('veh', cab0 + 0.65, 3.55, cab0 + 1.15, 3.55, 'v');
  sh.line('veh', F - 0.6, 4.1, F + 0.05, 4.3, 'vf');
  sh.rrect('veh', F - 0.05, 3.85, 0.22, 0.78, 0.08, 'v');
  sh.rrect('veh', F - 0.52, 2.5, 0.42, 0.36, 0.08, 'vf');
  // wheels
  wheel(sh, rA, r);
  wheel(sh, fA, r);
  fender(sh, rA, r);
  sh.rect('over', rA - r - 0.4, 0.4, 0.12, railB - 0.4, 'vf');
  centerline(sh, rA, r);
  centerline(sh, fA, r);
  return { len: F + 0.2, height: ch, body: [0, L], bodyTop: top };
}

function buildRigid(sh, sp) {
  const L = sp.L;
  const c = L <= 17 ? 0 : L <= 24 ? 1 : 2;
  const r = [1.3, 1.5, 1.72][c];
  const floor = [3.15, 3.6, 4.1][c];
  const sill = [0.4, 0.45, 0.5][c];
  const rail = [0.55, 0.7, 0.8][c];
  const cl = [5.4, 6.3, 7.2][c];
  const ch = [7.5, 8.6, 9.6][c];
  const cab0 = L + 0.55;
  const F = cab0 + cl;
  const fA = cab0 + cl * 0.5;
  const yb = floor - sill;
  const railB = yb - rail;
  const rc = L * 0.35;
  const n = sp.axles;
  let fronts = [fA];
  let rears;
  if (n <= 2) rears = [rc];
  else if (n === 3) rears = [rc - 2.15, rc + 2.15];
  else if (n === 4) {
    rears = [rc - 2.15, rc + 2.15];
    fronts = [fA, cab0 - 1.1];
  } else {
    rears = [rc - 4.3, rc, rc + 4.3];
    fronts = [fA, cab0 - 1.1];
  }

  // chassis + fuel tank
  sh.rect('chassis', 0.75, railB, F - 0.3 - 0.75, rail, 'v');
  const t1 = Math.min(cab0 - 0.25, Math.min(...fronts) - r - 0.5);
  const t0 = Math.max(...rears) + r + 0.6;
  if (t1 - t0 >= 1.8) {
    const tl = Math.min(3.4, t1 - t0);
    const th = c === 0 ? 0.95 : 1.2;
    sh.rrect('chassis', t1 - tl, railB - th - 0.1, tl, th, 0.3, 'v');
    sh.multi('chassis', [[t1 - tl + 0.55, railB - th - 0.1, t1 - tl + 0.55, railB - 0.1], [t1 - 0.55, railB - th - 0.1, t1 - 0.55, railB - 0.1]], 'vf');
  }

  // body
  let H;
  const o = { cabTop: ch };
  if (sp.body === 'open') {
    H = [2.7, 3.1, 3.4][c];
    o.headboard = Math.max(0.8, Math.min(2.6, ch + 0.3 - (floor + H)));
    o.canopy = cab0 + cl * 0.58;
  } else if (sp.body === 'container') H = [6.6, 7.4, 8.0][c];
  else H = [6.0, 7.0, 8.0][c];
  const top = cargoBody(sh, sp.body, 0, L, yb, floor, H, o);

  // cab
  const front = cab(sh, { cab0, cl, ch, r, fA });

  // rear under-run guard
  sh.add('chassis', ['M', 1.05, railB, 'L', 1.05, 1.45], 'v');
  sh.rect('chassis', 0.3, 0.95, 0.95, 0.5, 'v');

  // wheels, fenders, mud flap, axle centre lines
  for (const x of [...rears, ...fronts]) wheel(sh, x, r);
  for (const x of rears) fender(sh, x, r);
  const rMin = Math.min(...rears);
  sh.rect('over', rMin - r - 0.55, 0.45, 0.14, railB - 0.45, 'vf');
  for (const x of [...rears, ...fronts]) centerline(sh, x, r);

  return { len: front, height: Math.max(top, ch + 0.05), body: [0, L], bodyTop: top };
}

function vessel(sh, L, deckT) {
  const Lv = Math.min(L * 0.72, 34);
  const R = 3.6;
  const e = 1.6;
  const x0 = (L - Lv) / 2 - 0.8 + e;
  const x1 = x0 + Lv - 2 * e;
  const sad = 0.95;
  const cy = deckT + sad + R;
  // saddles first (structure, behind the shell)
  for (const sx of [x0 + 2.6, x1 - 2.6])
    sh.add('chassis', ['M', sx - 1.35, deckT, 'L', sx - 1.0, cy - R, 'L', sx + 1.0, cy - R, 'L', sx + 1.35, deckT, 'Z', 'M', sx, deckT, 'L', sx, cy - R], 'v');
  sh.add('body', ['M', x0, cy + R, 'L', x1, cy + R, 'A', e, R, 0, 1, x1, cy - R, 'L', x0, cy - R, 'A', e, R, 0, 1, x0, cy + R, 'Z'], 'b');
  const third = (x1 - x0) / 3;
  sh.multi('bodyd', [[x0, cy - R, x0, cy + R], [x1, cy - R, x1, cy + R]], 'bd');
  sh.multi('bodyd', [[x0 + third, cy - R, x0 + third, cy + R], [x0 + 2 * third, cy - R, x0 + 2 * third, cy + R], [x0 - e * 0.55, cy, x1 + e * 0.55, cy]], 'bdf');
  // nozzles with flanges
  for (const [nx, w] of [[x0 + (x1 - x0) * 0.2, 0.7], [x0 + (x1 - x0) * 0.62, 1.3]]) {
    sh.rect('body', nx - w / 2, cy + R, w, 0.5, 'b');
    sh.rect('body', nx - w / 2 - 0.25, cy + R + 0.5, w + 0.5, 0.18, 'b');
  }
  // lashing chains to the deck, with turnbuckles
  const ch = [[x1 + e * 0.35, cy + R * 0.55, x1 + e + 1.9, deckT], [x0 - e * 0.35, cy + R * 0.55, x0 - e - 1.9, deckT]];
  sh.multi('over', ch, 'vf');
  for (const [a, b, c, d] of ch) sh.rect('over', (a + c) / 2 - 0.12, (b + d) / 2 - 0.3, 0.24, 0.6, 'vf');
  return cy + R + 0.68;
}

function buildTrailer(sh, sp) {
  const L = sp.L;
  const odc = sp.body === 'odc';
  const r = 1.72;
  const deckT = 4.75;
  const deckB = deckT - 1.1;
  const xk = L - 3.2;
  const nT = sp.trailerAxles;
  const pitch = 4.3;
  const ta = Array.from({ length: nT }, (_, i) => 4.4 + i * pitch);

  // trailer frame
  sh.add('chassis', ['M', 0, deckB, 'L', 0, deckT, 'L', L, deckT, 'L', L, deckB, 'Z'], 'v');
  sh.line('chassis', 0, deckT - 0.3, L, deckT - 0.3, 'vf');
  const fb0 = ta[nT - 1] + r + 1.0;
  const fb1 = L - 7.2;
  if (fb1 - fb0 > 6) sh.add('chassis', ['M', fb0 - 1.8, deckB, 'L', fb0, deckB - 0.8, 'L', fb1, deckB - 0.8, 'L', fb1 + 1.8, deckB], 'v');
  const pockets = [];
  for (let i = 0; i <= 8; i++) {
    const x = 0.45 + ((L - 0.9) * i) / 8;
    pockets.push('M', x - 0.15, deckB + 0.2, 'L', x + 0.15, deckB + 0.2, 'L', x + 0.15, deckB + 0.5, 'L', x - 0.15, deckB + 0.5, 'Z');
  }
  sh.add('chassis', pockets, 'vf');
  // landing gear
  const xl = L - 9.6;
  const legTop = fb1 - fb0 > 6 ? deckB - 0.8 : deckB;
  sh.rect('chassis', xl, 0.6, 0.42, legTop - 0.6, 'v');
  sh.rect('chassis', xl - 0.32, 0.3, 1.06, 0.3, 'v');
  sh.circle('chassis', xl + 0.21, 2.15, 0.2, 'vf');
  sh.line('chassis', xl + 0.21, 2.15, xl + 0.75, 1.75, 'vf');
  // rear under-run guard
  sh.add('chassis', ['M', 0.9, deckB, 'L', 0.9, 1.5], 'v');
  sh.rect('chassis', 0.2, 1.0, 0.9, 0.5, 'v');

  // tractor
  const tRears = sp.tractorAxles >= 3 ? [xk - 2.3, xk + 2.0] : [xk - 0.3];
  const cab0 = L + 1.8;
  const cl = 7.4;
  const ch = 10.2;
  const F = cab0 + cl;
  const fA = F - 3.0;
  const railT = deckB - 0.35;
  const railB = railT - 0.8;
  const rs = tRears[0] - r - 1.0;
  sh.rect('chassis', rs, railB, F - 0.3 - rs, 0.8, 'v');
  sh.add('chassis', ['M', xk - 1.6, railT, 'L', xk - 1.3, deckB, 'L', xk + 1.3, deckB, 'L', xk + 1.6, railT, 'Z'], 'v');
  const t0 = Math.max(Math.max(...tRears) + r + 0.5, L + 0.5);
  const t1 = fA - r - 0.45;
  if (t1 - t0 > 1.6) {
    sh.rrect('chassis', t0, railB - 1.3, t1 - t0, 1.2, 0.3, 'v');
    sh.multi('chassis', [[t0 + 0.5, railB - 1.3, t0 + 0.5, railB - 0.1], [t1 - 0.5, railB - 1.3, t1 - 0.5, railB - 0.1]], 'vf');
  }
  sh.rrect('veh', cab0 - 0.55, railT, 0.3, ch + 0.7 - railT, 0.1, 'v'); // exhaust stack
  const front = cab(sh, { cab0, cl, ch, r, fA });

  // load
  let top;
  if (odc) top = vessel(sh, L, deckT);
  else {
    const Lc = L >= 39 ? 40 : 20;
    const x0 = L >= 39 ? (L - 40) / 2 : Math.max(0, L - Lc - 0.5);
    top = cargoBody(sh, 'container', x0, x0 + Lc, deckT, deckT, 8.5);
  }

  for (const x of [...ta, ...tRears, fA]) wheel(sh, x, r);
  for (const x of tRears) fender(sh, x, r);
  sh.rect('over', ta[0] - r - 0.5, 0.45, 0.14, deckB - 0.45, 'vf');
  sh.rect('over', Math.min(...tRears) - r - 0.45, 0.5, 0.14, railB - 0.5, 'vf');
  for (const x of [...ta, ...tRears, fA]) centerline(sh, x, r);

  return { len: front, height: Math.max(top, ch + 0.7), body: [0, L], bodyTop: top };
}

/* ---------------- dimensions, ruler, grid ---------------- */

const fmt = (n) => (Math.round(n * 100) / 100).toString();
const half = (n) => {
  const v = Math.round(n * 2) / 2;
  return Number.isInteger(v) ? String(v) : v.toFixed(1);
};

function dimensions(sh, m, lengthLabel) {
  const [x0, x1] = m.body;
  const dy = m.dimY;
  const a = 0.7;
  const b = 0.26;
  sh.multi('dim', [[x0, m.bodyTop + 0.35, x0, dy + 0.5], [x1, m.bodyTop + 0.35, x1, dy + 0.5]], 'dx');
  sh.add('dim', ['M', x0, dy, 'L', x1, dy], 'ds');
  sh.add('dim', ['M', x0 + a, dy + b, 'L', x0, dy, 'L', x0 + a, dy - b, 'M', x1 - a, dy + b, 'L', x1, dy, 'L', x1 - a, dy - b], 'ds');
  sh.text('dim', (x0 + x1) / 2, dy, lengthLabel, 's', { anchor: 'middle', knock: (x1 - x0) * S });

  const hx = -1.15;
  const h = m.height;
  sh.add('dim', ['M', hx, 0, 'L', hx, h], 'd');
  sh.add('dim', ['M', hx - 0.26, a, 'L', hx, 0, 'L', hx + 0.26, a, 'M', hx - 0.26, h - a, 'L', hx, h, 'L', hx + 0.26, h - a], 'd');
  sh.multi('dim', [[hx + 0.1, h, -0.25, h]], 'dx');
  sh.text('dim', hx - 0.72, h / 2, `≈${half(h)} FT`, 'm', { rotate: -90, anchor: 'middle', hspan: h * S, short: `${half(h)}′` });
}

function ruler(sh, Rmax, xa, xb) {
  sh.line('ruler', xa, 0, xb, 0, 'g');
  const t = [];
  for (let f = 0; f <= Rmax; f++) {
    const l = f % 10 === 0 ? 0.75 : f % 5 === 0 ? 0.5 : 0.25;
    t.push([f, 0, f, -l]);
  }
  sh.multi('ruler', t, 'g');
  for (let f = 0; f <= Rmax; f += 10) sh.text('ruler', f, -1.55, String(f), 'm', { anchor: f === 0 ? 'start' : 'middle', dx: f === 0 ? -0.15 : 0 });
}

function gridPaths(Wft, Hft, ox, gy) {
  let minor = '';
  let major = '';
  const add = (isMajor, d) => {
    if (isMajor) major += d;
    else minor += d;
  };
  for (let f = Math.ceil(-ox); f <= Wft - ox; f++) {
    const x = r2((ox + f) * S);
    add(f % 5 === 0, `M${x} 0V${r2(Hft * S)}`);
  }
  for (let f = Math.ceil(gy - Hft); f <= gy; f++) {
    const y = r2((gy - f) * S);
    add(f % 5 === 0, `M0 ${y}H${r2(Wft * S)}`);
  }
  return { minor, major };
}

/* ---------------- render ---------------- */

const esc = (s) =>
  String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const CLS = {
  v: 'fleet__s fleet__s--v fleet__stroke',
  vf: 'fleet__s fleet__s--vf fleet__stroke',
  w: 'fleet__s fleet__s--w fleet__stroke',
  b: 'fleet__s fleet__s--b fleet__stroke',
  bd: 'fleet__s fleet__s--bd fleet__stroke',
  bdf: 'fleet__s fleet__s--bdf fleet__stroke',
  d: 'fleet__s fleet__s--d fleet__stroke',
  ds: 'fleet__s fleet__s--ds fleet__stroke',
  dx: 'fleet__s fleet__s--dx fleet__fade',
  c: 'fleet__s fleet__s--c fleet__fade',
  g: 'fleet__s fleet__s--g fleet__fade',
};
const GROUPS = ['ruler', 'chassis', 'body', 'bodyd', 'veh', 'wheel', 'over', 'cl', 'dim'];

function svgFor(sh, frame, label) {
  const { Wft, Hft, ox, gy, grid } = frame;
  const groups = Object.fromEntries(GROUPS.map((g) => [g, '']));
  for (const it of sh.items) {
    if (it.text != null) {
      const x = r2((ox + it.x + (it.dx || 0)) * S);
      const y = r2((gy - it.y) * S);
      const rot = it.rotate ? ` transform="rotate(${it.rotate} ${x} ${y})"` : '';
      // a knock-out rect (sized from getBBox at runtime) gaps the dimension line behind a label
      if (it.knock || it.hspan) groups[it.g] += `<rect class="fleet__knock fleet__fade" x="${x}" y="${y}" width="0" height="0"/>`;
      const k = it.knock
        ? ` data-span="${r2(it.knock)}" data-y="${y}"`
        : it.hspan
          ? ` data-hspan="${r2(it.hspan)}" data-long="${esc(it.text)}" data-short="${esc(it.short || it.text)}"`
          : '';
      const extra = it.knock ? ' fleet__lbl' : it.hspan ? ' fleet__hlbl' : '';
      groups[it.g] += `<text class="fleet__t fleet__t--${it.cls}${extra} fleet__fade" x="${x}" y="${y}"${k} text-anchor="${it.anchor || 'middle'}" dominant-baseline="central"${rot}>${esc(it.text)}</text>`;
    } else {
      const fill = it.cls === 'w' ? '' : ' fill="none"';
      const pl = CLS[it.cls].includes('fleet__stroke') ? ' pathLength="1"' : '';
      groups[it.g] += `<path class="${CLS[it.cls]}" d="${toD(it.cmds, ox, gy)}"${fill}${pl}/>`;
    }
  }
  return (
    `<svg class="fleet__svg" viewBox="0 0 ${r2(Wft * S)} ${r2(Hft * S)}" role="img" aria-label="${esc(label)}" preserveAspectRatio="xMidYMid meet">` +
    `<g class="fleet__grid" aria-hidden="true"><path class="fleet__grid1" d="${grid.minor}"/><path class="fleet__grid5" d="${grid.major}"/></g>` +
    GROUPS.map((g) => `<g class="fleet__g fleet__g--${g}">${groups[g]}</g>`).join('') +
    `</svg>`
  );
}

const pad2 = (n) => String(n).padStart(2, '0');

export function mountFleet(container, fleet = []) {
  if (!container) throw new Error('mountFleet: container element required');
  const id = ++instances;
  const list = (Array.isArray(fleet) ? fleet : []).filter(Boolean);
  const mq = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  const reduced = () => !!(mq && mq.matches);

  const built = list.map((v) => {
    const sp = classify(v);
    const sh = new Sheet();
    const m = (sp.kind === 'trailer' ? buildTrailer : sp.kind === 'pickup' ? buildPickup : buildRigid)(sh, sp);
    m.dimY = m.bodyTop + 1.3;
    return { v, sp, sh, m };
  });

  // one frame (viewBox) for every card => one scale
  // Tight frame: the longest vehicle (usually the 40 ft rig) spans nearly the whole card.
  const M = 2.5;
  const maxLen = Math.max(20, ...built.map((b) => b.m.len));
  const maxTop = Math.max(8, ...built.map((b) => Math.max(b.m.height, b.m.dimY + 0.7)));
  const Rmax = Math.floor(maxLen / 10) * 10;
  const Wft = M + Math.max(maxLen, Rmax + 1.3) + 0.45;
  const gy = 3.5 + maxTop;
  const Hft = gy + 2.2;
  const frame = { Wft, Hft, ox: M, gy, grid: gridPaths(Wft, Hft, M, gy) };

  const cards = built
    .map((b, i) => {
      const { v, sp, sh, m } = b;
      dimensions(sh, m, `${fmt(sp.L)} FT`);
      ruler(sh, Rmax, -M + 0.35, Wft - M - 0.3);
      const name = v.name || v.id || 'Vehicle';
      const label = `Side elevation of the ${name}: ${fmt(sp.L)} ft ${sp.kind === 'trailer' ? 'deck' : 'body'}, ${sp.kind === 'trailer' ? `${sp.tractorAxles} tractor and ${sp.trailerAxles} trailer` : sp.axles} axles, drawn to the same scale as the rest of the fleet.`;
      const bodyText = v.body || sp.body;
      return `
<article class="fleet__card" data-id="${esc(v.id || i)}">
  <figure class="fleet__fig">
    ${svgFor(sh, frame, label)}
    <figcaption class="fleet__tags" aria-hidden="true"><span>FIG.${pad2(i + 1)} · SIDE ELEVATION</span><span>GRID 1 FT</span></figcaption>
  </figure>
  <div class="fleet__info">
    <h3 class="fleet__name">${esc(name)}</h3>
    <dl class="fleet__specs">
      <div class="fleet__spec"><dt>Length</dt><dd>${esc(fmt(sp.L))} ft</dd></div>
      <div class="fleet__spec"><dt>Payload</dt><dd>${esc(sp.payload ? fmt(sp.payload) : '—')} t</dd></div>
      <div class="fleet__spec"><dt>Body</dt><dd>${esc(bodyText)}</dd></div>
      <div class="fleet__spec"><dt>Axles</dt><dd>${esc(sp.axleText)}</dd></div>
    </dl>
    ${v.bestFor ? `<p class="fleet__best"><span class="fleet__best-k">Best for</span> ${esc(v.bestFor)}</p>` : ''}
  </div>
</article>`;
    })
    .join('');

  const root = document.createElement('div');
  root.className = 'fleet';
  root.innerHTML = `
<div class="fleet__bar">
  <p class="fleet__legend"><span class="fleet__sq" aria-hidden="true"></span><span>Every drawing to one scale<span class="fleet__sep"> · </span> <span class="fleet__nw">1 square = 1 ft</span></span></p>
  <div class="fleet__nav">
    <span class="fleet__count" aria-hidden="true"><b>01</b> / ${pad2(list.length)}</span>
    <button type="button" class="fleet__btn" data-dir="-1" aria-label="Previous vehicle" aria-controls="fleet-track-${id}"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M12.5 4.5 7 10l5.5 5.5"/></svg></button>
    <button type="button" class="fleet__btn" data-dir="1" aria-label="Next vehicle" aria-controls="fleet-track-${id}"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M7.5 4.5 13 10l-5.5 5.5"/></svg></button>
  </div>
</div>
<div class="fleet__track" id="fleet-track-${id}" tabindex="0" role="region" aria-label="Fleet: ${list.length} vehicles, scroll sideways">${cards}</div>`;
  container.appendChild(root);

  const track = root.querySelector('.fleet__track');
  const cardEls = [...root.querySelectorAll('.fleet__card')];
  const countEl = root.querySelector('.fleet__count b');
  const [prevBtn, nextBtn] = root.querySelectorAll('.fleet__btn');

  /* constant on-screen stroke width + text size, whatever the card width */
  const firstSvg = root.querySelector('.fleet__svg');
  const vbW = Wft * S;
  const labels = [...root.querySelectorAll('.fleet__lbl')];
  const hLabels = [...root.querySelectorAll('.fleet__hlbl')];
  let unit = 0;
  // Dimension labels: knock a gap into the line, or lift the label above a line too short for it.
  const fitLabels = () => {
    if (!unit) return;
    // height labels: centred on the height line, or bottom-aligned when the line is short
    for (const t of hLabels) {
      let bb;
      t.textContent = t.dataset.long;
      try {
        bb = t.getBBox();
      } catch {
        continue;
      }
      if (!bb.width) continue;
      const span = +t.dataset.hspan;
      if (bb.width + 4 * unit > span) {
        // not even room bottom-aligned: fall back to the short form, e.g. 6′
        t.textContent = t.dataset.short;
        bb = t.getBBox();
      }
      const x = +t.getAttribute('x');
      const groundY = r2(gy * S);
      const fits = bb.width + 8 * unit <= span;
      const y = fits ? r2(groundY - span / 2) : r2(groundY - 2 * unit);
      t.setAttribute('y', y);
      t.setAttribute('text-anchor', fits ? 'middle' : 'start');
      t.setAttribute('transform', `rotate(-90 ${x} ${y})`);
      // knock the grid out from behind the label (incl. the gap between words)
      const rect = t.previousElementSibling;
      const w = bb.width + 4 * unit;
      rect.setAttribute('x', r2(fits ? x - w / 2 : x - 2 * unit));
      rect.setAttribute('y', r2(y - 4.5 * unit));
      rect.setAttribute('width', r2(w));
      rect.setAttribute('height', r2(9 * unit));
      rect.setAttribute('transform', `rotate(-90 ${x} ${y})`);
    }
    for (const t of labels) {
      const rect = t.previousElementSibling;
      let bb;
      try {
        bb = t.getBBox();
      } catch {
        continue;
      }
      if (!bb.width) continue;
      const pad = 5 * unit;
      const y = +t.dataset.y;
      if (bb.width + 2 * pad + 18 * unit > +t.dataset.span) {
        t.setAttribute('y', r2(y - 10 * unit));
        rect.setAttribute('width', 0);
      } else {
        t.setAttribute('y', y);
        rect.setAttribute('x', r2(bb.x - pad));
        rect.setAttribute('width', r2(bb.width + 2 * pad));
        rect.setAttribute('y', r2(y - 7.5 * unit));
        rect.setAttribute('height', r2(15 * unit));
      }
    }
  };
  const setUnit = () => {
    const w = firstSvg ? firstSvg.getBoundingClientRect().width : 0;
    if (w > 0) {
      const u = vbW / w;
      if (Math.abs(u - unit) < 1e-4) return;
      unit = u;
      root.style.setProperty('--fleet-u', u.toFixed(4) + 'px');
      fitLabels();
    }
  };
  setUnit();
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(fitLabels);
  const ro = new ResizeObserver(() => {
    setUnit();
    syncNav();
  });
  if (firstSvg) ro.observe(firstSvg);
  ro.observe(track);

  /* drawing animation */
  const timers = new Map();
  function play(card) {
    if (reduced() || timers.has(card)) return;
    card.classList.remove('is-drawing');
    void card.offsetWidth; // restart CSS animations
    card.classList.add('is-drawing');
    timers.set(
      card,
      setTimeout(() => {
        card.classList.remove('is-drawing');
        timers.delete(card);
      }, 1000)
    );
  }

  let io = null;
  if (!reduced() && 'IntersectionObserver' in window) {
    root.classList.add('is-armed');
    io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          e.target.classList.add('is-seen');
          play(e.target);
          io.unobserve(e.target);
        }
      },
      { threshold: 0.35 }
    );
    cardEls.forEach((c) => io.observe(c));
  }
  const onEnter = (e) => {
    if (e.pointerType !== 'mouse') return;
    const card = e.currentTarget;
    if (card.classList.contains('is-seen') || !root.classList.contains('is-armed')) play(card);
  };
  cardEls.forEach((c) => c.addEventListener('pointerenter', onEnter));

  /* prev / next + counter */
  const step = () => {
    if (cardEls.length < 2) return track.clientWidth;
    return cardEls[1].offsetLeft - cardEls[0].offsetLeft;
  };
  function syncNav() {
    const max = track.scrollWidth - track.clientWidth;
    const i = Math.round(track.scrollLeft / Math.max(1, step()));
    if (countEl) countEl.textContent = pad2(Math.min(cardEls.length, i + 1));
    prevBtn.disabled = track.scrollLeft <= 2;
    nextBtn.disabled = track.scrollLeft >= max - 2;
    root.classList.toggle('is-static', max <= 2);
  }
  const onNav = (e) => {
    const dir = +e.currentTarget.dataset.dir;
    track.scrollBy({ left: dir * step(), behavior: reduced() ? 'auto' : 'smooth' });
  };
  prevBtn.addEventListener('click', onNav);
  nextBtn.addEventListener('click', onNav);
  let sraf = 0;
  const onScroll = () => {
    if (sraf) return;
    sraf = requestAnimationFrame(() => {
      sraf = 0;
      syncNav();
    });
  };
  track.addEventListener('scroll', onScroll, { passive: true });
  syncNav();

  return {
    root,
    track,
    destroy() {
      ro.disconnect();
      if (io) io.disconnect();
      timers.forEach((t) => clearTimeout(t));
      timers.clear();
      if (sraf) cancelAnimationFrame(sraf);
      track.removeEventListener('scroll', onScroll);
      prevBtn.removeEventListener('click', onNav);
      nextBtn.removeEventListener('click', onNav);
      cardEls.forEach((c) => c.removeEventListener('pointerenter', onEnter));
      root.remove();
    },
  };
}
