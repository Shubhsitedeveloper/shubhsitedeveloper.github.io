import { BRAND } from './config.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const finePointer = matchMedia('(hover: hover) and (pointer: fine)').matches;
const gsap = window.gsap, ScrollTrigger = window.ScrollTrigger;
gsap.registerPlugin(ScrollTrigger);
const fmt = (n, d = 0) => Number(n).toLocaleString('en-IN', { minimumFractionDigits: d, maximumFractionDigits: d });

// ---------------------------------------------------------------- smooth scroll
let lenis = null;
if (!reduce && window.Lenis) {
  lenis = new window.Lenis({ duration: 1.15, smoothWheel: true });
  lenis.on('scroll', ScrollTrigger.update);
  gsap.ticker.add((t) => lenis.raf(t * 1000));
  gsap.ticker.lagSmoothing(0);
}
$$('a[href^="#"]').forEach((a) => a.addEventListener('click', (e) => {
  const id = a.getAttribute('href');
  if (id.length < 2) return;
  const el = $(id); if (!el) return;
  e.preventDefault();
  if (lenis) lenis.scrollTo(el, { offset: id === '#top' ? 0 : -70, duration: 1.6 });
  else el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth' });
}));

// ---------------------------------------------------------------- 3D stage
const canvas = $('#stage');
let scene = null;
function webglOK() {
  try { const c = document.createElement('canvas'); return !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl'))); } catch { return false; }
}
const sceneReady = (async () => {
  if (!webglOK()) { document.documentElement.classList.add('no-webgl'); return; }
  try {
    const { createScene } = await import('./scene.js');
    scene = createScene(canvas, { brand: BRAND.name.toUpperCase(), snap: /[?&]snap/.test(location.search) });
    canvas.classList.add('on');
  } catch (err) {
    console.warn('3D scene off:', err);
    document.documentElement.classList.add('no-webgl');
  }
})();

// ---------------------------------------------------------------- loader + intro
const loaderNum = $('[data-loader-num]');
const loaderBar = $('.loader-bar i');
const intro = gsap.timeline({ paused: true });
intro
  .to('.loader', { opacity: 0, duration: 0.7, ease: 'power2.out' })
  .set('.loader', { display: 'none' })
  .from('.hero-title .line > span', { yPercent: 110, duration: 1.2, ease: 'expo.out', stagger: 0.09 }, '-=0.35')
  .from('.hero .reveal-up', { y: 24, opacity: 0, duration: 1, ease: 'expo.out', stagger: 0.08 }, '-=0.95')
  .fromTo('.nav', { opacity: 0 }, { opacity: 1, duration: 0.8, ease: 'power2.out' }, '-=1');

const heat = { v: 0 };
const loaderTween = gsap.to(heat, {
  v: 1100, duration: reduce ? 0.2 : 1.7, ease: 'power2.inOut',
  onUpdate: () => { loaderNum.textContent = fmt(heat.v); loaderBar.style.transform = `scaleX(${heat.v / 1100})`; },
});
Promise.all([sceneReady, document.fonts ? document.fonts.ready : null, new Promise((r) => loaderTween.eventCallback('onComplete', r))])
  .then(() => { document.documentElement.classList.add('loaded'); intro.play(); ScrollTrigger.refresh(); });

// ---------------------------------------------------------------- story
const chapters = $$('.chapter');
const chips = $$('[data-chip]');
const windows = [[0.0, 0.33], [0.33, 0.58], [0.58, 0.79], [0.79, 1.01]];
let activeCh = -1;
function showChapter(i) {
  if (i === activeCh) return;
  const prev = chapters[activeCh];
  if (prev) gsap.to(prev, { opacity: 0, y: -30, duration: 0.45, ease: 'power2.in', overwrite: true, onComplete: () => { prev.style.visibility = 'hidden'; } });
  activeCh = i;
  chips.forEach((c, k) => c.classList.toggle('on', k === i));
  const el = chapters[i];
  if (el) {
    el.style.visibility = 'visible';
    gsap.fromTo(el, { opacity: 0, y: 40 }, { opacity: 1, y: 0, duration: 0.9, delay: prev ? 0.2 : 0, ease: 'expo.out', overwrite: true });
    gsap.fromTo(el.children, { opacity: 0, y: 16 }, { opacity: 1, y: 0, duration: 0.8, delay: prev ? 0.28 : 0.08, stagger: 0.06, ease: 'expo.out', overwrite: true });
  }
}
const storyBar = $('[data-story-bar]');
ScrollTrigger.create({
  trigger: '.story', start: 'top top', end: 'bottom bottom',
  onUpdate(self) {
    const p = self.progress;
    scene && scene.setProgress(p);
    storyBar.style.transform = `scaleX(${p})`;
    const i = windows.findIndex(([a, b]) => p >= a && p < b);
    // the first chapter waits until the hero has scrolled away
    showChapter(p < 0.02 ? -1 : i);
  },
  onLeaveBack() { scene && scene.setProgress(0); showChapter(-1); },
});
// pause the renderer when the story is far off screen
ScrollTrigger.create({
  trigger: '.story', start: 'top bottom', end: 'bottom top',
  onToggle(self) { sceneReady.then(() => scene && scene.setActive(self.isActive || window.scrollY < innerHeight)); },
});
ScrollTrigger.create({
  trigger: '.range', start: 'top bottom', end: 'top top',
  onUpdate(self) { canvas.style.opacity = String(1 - self.progress * 0.6); },
});

// HUD temperatures
const tS = $('[data-t-surface]'), tC = $('[data-t-core]'), gS = $('[data-g-surface]'), gC = $('[data-g-core]'), tH = $('[data-temp-hero]');
gsap.ticker.add(() => {
  if (!scene) return;
  const t = scene.temps();
  tS.textContent = fmt(t.surface); tC.textContent = fmt(t.core); tH.textContent = fmt(t.surface);
  gS.style.transform = `scaleX(${t.surface / 1110})`; gC.style.transform = `scaleX(${t.core / 1110})`;
});
if (finePointer) addEventListener('pointermove', (e) => scene && scene.setPointer(e.clientX / innerWidth * 2 - 1, e.clientY / innerHeight * 2 - 1));

// ---------------------------------------------------------------- nav
const nav = $('[data-nav]');
let lastY = 0;
ScrollTrigger.create({
  start: 0, end: 'max',
  onUpdate(self) {
    const y = self.scroll();
    nav.classList.toggle('solid', y > 40);
    nav.classList.toggle('hide', y > lastY && y > innerHeight * 1.2);
    lastY = y;
  },
});

// ---------------------------------------------------------------- open / closed (Mumbai time)
function mumbaiNow() {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).formatToParts(new Date());
  const g = (t) => +parts.find((p) => p.type === t).value;
  return { h: g('hour') % 24, m: g('minute'), s: g('second') };
}
const hm = (h) => `${((h + 11) % 12) + 1} ${h < 12 ? 'AM' : 'PM'}`;
function openState() {
  const { h, m } = mumbaiNow();
  const mins = h * 60 + m, o = BRAND.open * 60, c = BRAND.close * 60;
  const open = mins >= o && mins < c;
  let text;
  if (open) { const left = c - mins; text = left <= 60 ? `Open · closes in ${left} min` : `Open now · till ${hm(BRAND.close)}`; }
  else text = mins < o ? `Closed · opens ${hm(BRAND.open)}` : `Closed · opens ${hm(BRAND.open)} tomorrow`;
  return { open, text, h, m };
}
const statusEl = $('[data-status]'), statusText = $('[data-status-text]');
const clockSvg = $('[data-clock]'), clockTime = $('[data-clock-time]'), clockState = $('[data-clock-state]');
(function buildClock() {
  const NS = 'http://www.w3.org/2000/svg', cx = 110, cy = 110, r = 92;
  const ang = (h) => (h / 24) * Math.PI * 2 - Math.PI / 2;
  const pt = (h, rr) => [cx + Math.cos(ang(h)) * rr, cy + Math.sin(ang(h)) * rr];
  let html = `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="rgba(236,233,228,.12)" stroke-width="10"/>`;
  const [x0, y0] = pt(BRAND.open, r), [x1, y1] = pt(BRAND.close, r);
  const large = BRAND.close - BRAND.open > 12 ? 1 : 0;
  html += `<path d="M${x0} ${y0} A${r} ${r} 0 ${large} 1 ${x1} ${y1}" fill="none" stroke="#ff5a1f" stroke-width="10" stroke-linecap="round" class="open-arc"/>`;
  for (let h = 0; h < 24; h++) {
    const [a, b] = pt(h, r - 14), [c, d] = pt(h, r - (h % 6 ? 19 : 24));
    html += `<line x1="${a}" y1="${b}" x2="${c}" y2="${d}" stroke="rgba(236,233,228,${h % 6 ? 0.25 : 0.6})" stroke-width="1.5"/>`;
  }
  for (const h of [0, 6, 12, 18]) { const [a, b] = pt(h, r - 36); html += `<text x="${a}" y="${b + 4}" fill="#8f959c" font-family="JB, monospace" font-size="11" text-anchor="middle">${String(h).padStart(2, '0')}</text>`; }
  for (const h of [BRAND.open, BRAND.close]) { const [a, b] = pt(h, r + 2); html += `<circle cx="${a}" cy="${b}" r="3" fill="#0a0b0c"/>`; }
  html += `<g class="hand"><line x1="${cx}" y1="${cy}" x2="${cx}" y2="${cy - r + 4}" stroke="#ece9e4" stroke-width="2" stroke-linecap="round"/><circle cx="${cx}" cy="${cy - r + 4}" r="5" fill="#ece9e4"/></g><circle cx="${cx}" cy="${cy}" r="4" fill="#ece9e4"/>`;
  clockSvg.innerHTML = html;
})();
const hand = $('.hand', clockSvg);
function tickTime() {
  const st = openState(), { h, m, s } = mumbaiNow();
  statusEl.classList.toggle('open', st.open);
  statusText.textContent = st.text;
  hand.setAttribute('transform', `rotate(${((h + m / 60 + s / 3600) / 24) * 360} 110 110)`);
  clockTime.textContent = `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
  clockState.textContent = `Mumbai time · ${st.text}`;
  clockState.classList.toggle('open', st.open);
}
tickTime(); setInterval(tickTime, 15000);

// ---------------------------------------------------------------- reveals
function revealOnScroll(targets, vars = {}) {
  $$(targets).forEach((el) => {
    gsap.from(el, { y: 50, opacity: 0, duration: 1.1, ease: 'expo.out', ...vars, scrollTrigger: { trigger: el, start: 'top 88%', once: true } });
  });
}
if (!reduce) {
  revealOnScroll('.sec-head');
  revealOnScroll('.calc-card, .enquiry, .clock, .bar-scale, .fine');
  ScrollTrigger.batch('.product', { start: 'top 88%', once: true, onEnter: (b) => gsap.from(b, { y: 60, opacity: 0, duration: 1.1, ease: 'expo.out', stagger: 0.1 }) });
  ScrollTrigger.batch('.step', { start: 'top 88%', once: true, onEnter: (b) => gsap.from(b, { y: 40, opacity: 0, duration: 1, ease: 'expo.out', stagger: 0.12 }) });
  ScrollTrigger.batch('.contact-list li', { start: 'top 92%', once: true, onEnter: (b) => gsap.from(b, { x: -20, opacity: 0, duration: 0.9, ease: 'expo.out', stagger: 0.07 }) });
  // product drawings ink in
  $$('.p-draw svg').forEach((svg) => {
    const paths = $$('path, circle, rect', svg);
    paths.forEach((p) => { const L = p.getTotalLength ? p.getTotalLength() : 400; p.style.strokeDasharray = L; p.style.strokeDashoffset = L; });
    ScrollTrigger.create({ trigger: svg, start: 'top 85%', once: true, onEnter: () => gsap.to(paths, { strokeDashoffset: 0, duration: 1.8, ease: 'power2.inOut', stagger: 0.05 }) });
  });
  gsap.fromTo('.steps-line path', { strokeDashoffset: 1000 }, { strokeDashoffset: 0, ease: 'none', scrollTrigger: { trigger: '.steps', start: 'top 80%', end: 'bottom 60%', scrub: true } });
}
function placeStepsLine() { const s = $('.steps'); $('.how .wrap').style.setProperty('--how-top', `${s.offsetTop + 7}px`); }
placeStepsLine(); addEventListener('resize', placeStepsLine);

// product spotlight
$$('.product').forEach((el) => el.addEventListener('pointermove', (e) => {
  const r = el.getBoundingClientRect();
  el.style.setProperty('--mx', `${((e.clientX - r.left) / r.width) * 100}%`);
  el.style.setProperty('--my', `${((e.clientY - r.top) / r.height) * 100}%`);
}));

// magnetic buttons
if (finePointer && !reduce) {
  $$('.btn').forEach((b) => {
    b.addEventListener('pointermove', (e) => {
      const r = b.getBoundingClientRect();
      b.style.setProperty('--bx', `${(e.clientX - r.left - r.width / 2) * 0.18}px`);
      b.style.setProperty('--by', `${(e.clientY - r.top - r.height / 2) * 0.28}px`);
    });
    b.addEventListener('pointerleave', () => { b.style.setProperty('--bx', '0px'); b.style.setProperty('--by', '0px'); });
  });
}

// ---------------------------------------------------------------- calculator
const SHAPES = {
  round: {
    name: 'TMT / Round',
    fields: [['d', 'Diameter', 'mm', 16], ['len', 'Length', 'm', 12], ['qty', 'Pieces', 'pcs', 100]],
    perM: (v) => 0.00617 * v.d * v.d,
    piece: (v, m) => m * v.len,
    extra: (v, piece) => ['Bars per tonne', piece > 0 ? fmt(1000 / piece, 1) : '0'],
    formula: 'kg per m = 0.00617 × D²',
    label: (v) => `TMT / round Ø${v.d} mm × ${v.len} m × ${v.qty} pcs`,
  },
  pipe: {
    name: 'Pipe',
    fields: [['od', 'Outside dia', 'mm', 48.3], ['t', 'Wall', 'mm', 3.2], ['len', 'Length', 'm', 6], ['qty', 'Pieces', 'pcs', 20]],
    perM: (v) => Math.max(0, (v.od - v.t) * v.t * 0.02466),
    piece: (v, m) => m * v.len,
    extra: (v, piece) => ['Pipes per tonne', piece > 0 ? fmt(1000 / piece, 1) : '0'],
    formula: 'kg per m = (OD − t) × t × 0.02466',
    label: (v) => `Pipe OD ${v.od} × ${v.t} mm × ${v.len} m × ${v.qty} pcs`,
  },
  hollow: {
    name: 'Square / Rect tube',
    fields: [['a', 'Side A', 'mm', 40], ['b', 'Side B', 'mm', 40], ['t', 'Wall', 'mm', 2.5], ['len', 'Length', 'm', 6], ['qty', 'Pieces', 'pcs', 20]],
    perM: (v) => Math.max(0, (2 * (v.a + v.b) - 4 * v.t) * v.t * 0.00785),
    piece: (v, m) => m * v.len,
    extra: (v, piece) => ['Tubes per tonne', piece > 0 ? fmt(1000 / piece, 1) : '0'],
    formula: 'kg per m = (2(A+B) − 4t) × t × 0.00785',
    label: (v) => `Tube ${v.a}×${v.b}×${v.t} mm × ${v.len} m × ${v.qty} pcs`,
  },
  plate: {
    name: 'Sheet / Plate',
    fields: [['l', 'Length', 'm', 2.5], ['w', 'Width', 'm', 1.25], ['t', 'Thickness', 'mm', 6], ['qty', 'Sheets', 'pcs', 5]],
    perM: (v) => v.t * 7.85, // per m²
    piece: (v, m2) => m2 * v.l * v.w,
    extra: (v) => ['Area per sheet', `${fmt(v.l * v.w, 2)} m²`],
    formula: 'kg = L(m) × W(m) × t(mm) × 7.85',
    label: (v) => `Sheet ${v.l}×${v.w} m × ${v.t} mm × ${v.qty} pcs`,
    perLabel: 'Per m²',
  },
};
const calc = $('[data-calc]'), fieldsBox = $('[data-fields]');
const tabs = $$('[data-shape]', calc), ind = $('.tab-ind', calc);
const out = { kg: $('[data-res-kg]'), piece: $('[data-res-piece]'), m: $('[data-res-m]'), t: $('[data-res-t]'), xk: $('[data-res-extra-k]'), x: $('[data-res-extra]'), f: $('[data-formula]') };
const mLabel = out.m.previousElementSibling;
let shape = 'round', last = null;
const shown = { kg: 0 };
function renderFields() {
  const S = SHAPES[shape];
  fieldsBox.innerHTML = S.fields.map(([k, label, unit, def]) =>
    `<label class="f"><span>${label}</span><span class="unit"><input type="number" inputmode="decimal" min="0" step="any" name="${k}" value="${def}"><b>${unit}</b></span></label>`).join('');
  out.f.textContent = S.formula;
  mLabel.textContent = S.perLabel || 'Per metre';
  $$('input', fieldsBox).forEach((i) => i.addEventListener('input', compute));
  compute();
}
function compute() {
  const S = SHAPES[shape];
  const v = {};
  S.fields.forEach(([k]) => { v[k] = Math.max(0, parseFloat($(`[name="${k}"]`, fieldsBox).value) || 0); });
  const ratio = parseFloat($('input[name="mat"]:checked', calc).value) / 7.85;
  const perM = S.perM(v) * ratio;
  const piece = S.piece(v, perM);
  const total = piece * v.qty;
  const [xk, x] = S.extra(v, piece);
  out.piece.textContent = `${fmt(piece, 2)} kg`;
  out.m.textContent = `${fmt(perM, 3)} kg`;
  out.t.textContent = `${fmt(total / 1000, 3)} t`;
  out.xk.textContent = xk; out.x.textContent = x;
  gsap.to(shown, { kg: total, duration: reduce ? 0 : 0.6, ease: 'expo.out', overwrite: true, onUpdate: () => { out.kg.textContent = fmt(shown.kg); } });
  last = { v, total, label: S.label(v), mat: ratio > 1 ? 'SS' : 'MS' };
  if (shape === 'round') markScale(v.d);
}
function moveInd() {
  const b = tabs.find((t) => t.getAttribute('aria-selected') === 'true');
  ind.style.width = `${b.offsetWidth}px`;
  ind.style.transform = `translateX(${b.offsetLeft - 4}px)`;
}
function setShape(s) {
  shape = s;
  tabs.forEach((t) => t.setAttribute('aria-selected', String(t.dataset.shape === s)));
  moveInd(); renderFields();
}
tabs.forEach((t) => t.addEventListener('click', () => setShape(t.dataset.shape)));
$$('input[name="mat"]', calc).forEach((r) => r.addEventListener('change', compute));
addEventListener('resize', moveInd);

// TMT sizes drawn to one scale
const scaleSvg = $('[data-bar-scale]');
const SIZES = [8, 10, 12, 16, 20, 25, 28, 32];
(function drawScale() {
  let x = 4, html = '';
  const k = 0.95;
  SIZES.forEach((d) => {
    const r = d * k;
    x += r;
    html += `<g data-d="${d}" role="button" tabindex="0" aria-label="Load ${d} mm"><rect x="${x - r - 4}" y="0" width="${2 * r + 8}" height="92" fill="transparent"/><circle cx="${x}" cy="${40}" r="${r}"/><text x="${x}" y="${88}">${d}</text></g>`;
    x += r + 9;
  });
  scaleSvg.setAttribute('viewBox', `0 0 ${x} 92`);
  scaleSvg.innerHTML = html;
  $$('g', scaleSvg).forEach((g) => {
    const go = () => { if (shape !== 'round') setShape('round'); $('[name="d"]', fieldsBox).value = g.dataset.d; compute(); };
    g.addEventListener('click', go);
    g.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } });
  });
})();
function markScale(d) { $$('g', scaleSvg).forEach((g) => g.classList.toggle('on', +g.dataset.d === +d)); }

// list
const list = [];
const listBox = $('[data-list]'), listItems = $('[data-list-items]');
const form = $('[data-form]');
function renderList() {
  listBox.hidden = !list.length;
  listItems.innerHTML = list.map((l) => `<li>${l}</li>`).join('');
}
$('[data-add]').addEventListener('click', () => {
  if (!last || !last.total) return toast('Enter a size first');
  const line = `${last.label}${last.mat === 'SS' ? ' (stainless)' : ''} ≈ ${fmt(last.total)} kg`;
  list.push(line); renderList();
  const ta = form.elements.msg;
  ta.value = (ta.value.trim() ? ta.value.trim() + '\n' : '') + line;
  const prod = { round: 'TMT bars', pipe: 'Pipes and tubes', hollow: 'Pipes and tubes', plate: 'Sheets and plates' }[shape];
  form.elements.product.value = list.length > 1 && form.elements.product.value !== prod ? 'Mixed list' : prod;
  const totalKg = list.reduce((s, l) => s + parseFloat(l.split('≈ ')[1].replace(/,/g, '')), 0);
  form.elements.qty.value = `${fmt(totalKg / 1000, 2)} tonnes (approx.)`;
  updateMailto();
  toast('Added to your list and the enquiry form');
});
$('[data-clear]').addEventListener('click', () => { list.length = 0; renderList(); });
setShape('round');

// ---------------------------------------------------------------- enquiry form
function compose() {
  const f = form.elements;
  const subject = `Steel enquiry: ${f.product.value}${f.qty.value ? ' · ' + f.qty.value : ''}`;
  const L = [`Hello ${BRAND.name},`, '', 'Please send your rate for:', `Product: ${f.product.value}`];
  if (f.qty.value) L.push(`Quantity: ${f.qty.value}`);
  if (f.where.value) L.push(`Deliver to: ${f.where.value}`);
  if (f.msg.value.trim()) L.push('', 'List / details:', f.msg.value.trim());
  L.push('', `Name: ${f.name.value}`);
  if (f.company.value) L.push(`Company: ${f.company.value}`);
  L.push(`Phone: ${f.phone.value}`);
  if (f.email.value) L.push(`Email: ${f.email.value}`);
  const lines = L;
  return { subject, body: lines.join('\n') };
}
const mailtoA = $('[data-mailto]'), waA = $('[data-wa]');
function updateMailto() {
  const { subject, body } = compose();
  mailtoA.href = `mailto:${BRAND.email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  if (BRAND.whatsapp) waA.href = `https://wa.me/${BRAND.whatsapp}?text=${encodeURIComponent(subject + '\n\n' + body)}`;
}
form.addEventListener('input', updateMailto);
updateMailto();
function validate() {
  const f = form.elements, err = $('[data-err]');
  const bad = [];
  if (!f.name.value.trim()) bad.push(f.name);
  if ((f.phone.value.match(/\d/g) || []).length < 7) bad.push(f.phone);
  $$('.f', form).forEach((l) => l.classList.remove('bad'));
  bad.forEach((i) => i.closest('.f').classList.add('bad'));
  err.textContent = bad.length ? 'Please add your name and a phone number so we can call back with the rate.' : '';
  if (bad.length) bad[0].focus();
  return !bad.length;
}
form.addEventListener('submit', (e) => {
  e.preventDefault();
  if (!validate()) return;
  const { subject, body } = compose();
  const url = `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(BRAND.email)}&su=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  window.open(url, '_blank', 'noopener');
  toast('Opening Gmail with your enquiry');
});
mailtoA.addEventListener('click', (e) => { if (!validate()) e.preventDefault(); });
if (BRAND.whatsapp) {
  waA.hidden = false;
  waA.addEventListener('click', (e) => { if (!validate()) e.preventDefault(); });
  waA.target = '_blank'; waA.rel = 'noopener';
  const row = $('[data-wa-row]');
  row.innerHTML = `<span>WhatsApp</span><a href="https://wa.me/${BRAND.whatsapp}" target="_blank" rel="noopener">${BRAND.phoneDisplay || '+' + BRAND.whatsapp}</a>`;
}

// copy + toast
const toastEl = Object.assign(document.createElement('div'), { className: 'toast', role: 'status' });
document.body.append(toastEl);
let toastT;
function toast(msg) { toastEl.textContent = msg; toastEl.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => toastEl.classList.remove('on'), 2200); }
$$('[data-copy]').forEach((b) => b.addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(b.dataset.copy); toast('Email copied'); } catch { toast(b.dataset.copy); }
}));
$('[data-year]').textContent = new Date().getFullYear();
