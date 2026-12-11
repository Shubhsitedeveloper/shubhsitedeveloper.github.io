import { BRAND } from './config.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const finePointer = matchMedia('(hover: hover) and (pointer: fine)').matches;
const gsap = window.gsap, ScrollTrigger = window.ScrollTrigger;
gsap.registerPlugin(ScrollTrigger);
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));

// ---------------------------------------------------------------- contact links
const waLink = (text) => `https://wa.me/${BRAND.whatsapp}?text=${encodeURIComponent(text || `Namaste ${BRAND.short} Security, I found your website. We need security guards.`)}`;
function wireContacts() {
  $$('[data-wa]').forEach((a) => { if (!a.hasAttribute('data-plan-send')) { a.href = waLink(a.dataset.waText); a.target = '_blank'; a.rel = 'noopener'; } });
  $$('[data-tel]').forEach((a) => { a.href = `tel:${BRAND.phone}`; });
  $$('[data-mail]').forEach((a) => { a.href = `mailto:${BRAND.email}?subject=${encodeURIComponent('Security guards enquiry')}`; a.textContent = BRAND.email; });
  $$('[data-maps]').forEach((a) => { a.href = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(BRAND.mapsQuery)}`; });
  $$('[data-phone-display]').forEach((el) => { el.textContent = BRAND.phoneDisplay; });
  $$('[data-address]').forEach((el) => { el.textContent = BRAND.address; });
  $$('[data-year]').forEach((el) => { el.textContent = new Date().getFullYear(); });
}
wireContacts();

// live Kalyan (IST) clock in the nav
const istEl = $('[data-ist]');
const istFmt = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit', hour12: true });
const tickIST = () => { istEl.textContent = istFmt.format(new Date()).toUpperCase(); };
tickIST(); setInterval(tickIST, 15000);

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
  if (!id.startsWith('#') || id.length < 2) return;
  const el = $(id); if (!el) return;
  e.preventDefault();
  if (lenis) lenis.scrollTo(el, { offset: id === '#top' ? 0 : -60, duration: 1.6 });
  else el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth' });
}));

// ---------------------------------------------------------------- 3D stage
const canvas = $('#stage');
let scene = null;
function webglOK() {
  try { const c = document.createElement('canvas'); return !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl'))); } catch { return false; }
}
const snap = /[?&]snap/.test(location.search);
const sceneReady = (async () => {
  if (!webglOK()) { document.documentElement.classList.add('no-webgl'); return; }
  try {
    const { createScene } = await import('./scene.js');
    scene = createScene(canvas, { snap });
    canvas.classList.add('on');
  } catch (err) {
    console.warn('3D scene off:', err);
    document.documentElement.classList.add('no-webgl');
  }
})();

// ---------------------------------------------------------------- loader + intro
const loaderClock = $('[data-loader-clock]');
const loaderBar = $('.loader-bar i');
const intro = gsap.timeline({ paused: true });
intro
  .to('.loader', { opacity: 0, duration: 0.7, ease: 'power2.out' })
  .set('.loader', { display: 'none' })
  .from('.hero-title .line > span', { yPercent: 110, duration: 1.25, ease: 'expo.out', stagger: 0.1 }, '-=0.35')
  .from('.hero .reveal-up', { y: 24, opacity: 0, duration: 1, ease: 'expo.out', stagger: 0.08 }, '-=0.95')
  .fromTo('.nav', { opacity: 0, y: -10 }, { opacity: 1, y: 0, duration: 0.8, ease: 'power2.out' }, '-=1');
const lc = { v: 0 };
const loaderTween = gsap.to(lc, {
  v: 1, duration: reduce || snap ? 0.1 : 1.8, ease: 'power2.inOut',
  onUpdate: () => {
    const m = Math.round(lc.v * 120); // 19:58:00 -> 20:00:00 in seconds
    const mm = 58 + Math.floor(m / 60), ss = m % 60;
    loaderClock.textContent = mm >= 60 ? '20:00' : `19:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
    loaderBar.style.transform = `scaleX(${lc.v})`;
  },
});
Promise.all([sceneReady, document.fonts ? document.fonts.ready : null, new Promise((r) => loaderTween.eventCallback('onComplete', r))])
  .then(() => { loaderClock.textContent = '20:00'; setTimeout(() => (snap ? intro.progress(1) : intro.play()), snap ? 0 : 250); ScrollTrigger.refresh(); });
setTimeout(() => { if (intro.progress() === 0) intro.play(); }, 6000);

// nav background
ScrollTrigger.create({ start: 60, end: 'max', onToggle: (s) => $('[data-nav]').classList.toggle('scrolled', s.isActive) });

// ---------------------------------------------------------------- story
const story = $('.story');
const chapters = $$('.chapter');
const chips = $$('.chapters-nav li');
const BOUNDS = [0, 0.245, 0.555, 0.8, 1.01];
let current = -1;
function showChapter(i) {
  if (i === current) return;
  const prev = chapters[current];
  current = i;
  chips.forEach((c, k) => c.classList.toggle('on', k === i));
  if (prev) gsap.to(prev, { opacity: 0, y: -20, duration: 0.4, ease: 'power2.in', onComplete: () => prev.classList.remove('on'), overwrite: true });
  const el = chapters[i];
  if (!el) return;
  el.classList.add('on');
  gsap.fromTo(el, { opacity: 0, y: 30 }, { opacity: 1, y: 0, duration: 0.8, delay: prev ? 0.25 : 0, ease: 'expo.out', overwrite: true });
  gsap.fromTo(el.querySelectorAll('h2, p'), { opacity: 0, y: 16 }, { opacity: 1, y: 0, duration: 0.8, delay: prev ? 0.3 : 0.05, stagger: 0.07, ease: 'expo.out' });
}
let storyP = 0;
const storyBar = $('[data-story-bar]');
ScrollTrigger.create({
  trigger: story, start: 'top top', end: 'bottom bottom',
  onUpdate(self) {
    storyP = self.progress;
    scene && scene.setProgress(storyP);
    storyBar.style.transform = `scaleX(${storyP})`;
    let i = 0; while (i < 3 && storyP >= BOUNDS[i + 1]) i++;
    showChapter(i);
  },
  onToggle(self) { story.classList.toggle('live', self.isActive); },
  onLeaveBack() { scene && scene.setProgress(0); },
});
// the 3D only renders while hero or story is on screen
ScrollTrigger.create({
  trigger: story, start: 'top bottom', end: 'bottom top',
  onToggle(self) { sceneReady.then(() => scene && scene.setActive(self.isActive || window.scrollY < innerHeight)); },
});
if (finePointer) addEventListener('pointermove', (e) => scene && scene.setPointer(e.clientX / innerWidth * 2 - 1, e.clientY / innerHeight * 2 - 1));

// HUD
const H = { clock: $('[data-h-clock]'), ampm: $('[data-h-ampm]'), gate: $('[data-h-gate]'), cp: $('[data-h-cp]'), lit: $('[data-h-lit]'), bar: $('[data-h-bar]') };
let lastHud = '';
gsap.ticker.add(() => {
  if (!story.classList.contains('live')) return;
  const st = scene ? scene.state() : { hour: 20 + 12 * storyP, lit: Math.round(220 * (1 - storyP)), scanned: 0, gateOpen: false };
  const hr = st.hour % 24, h12 = ((Math.floor(hr) + 11) % 12) + 1, mins = Math.floor((hr % 1) * 60 / 5) * 5;
  const key = `${h12}${mins}${st.lit}${st.scanned}${st.gateOpen}`;
  if (key === lastHud) return; lastHud = key;
  H.clock.textContent = `${h12}:${String(mins).padStart(2, '0')}`;
  H.ampm.textContent = hr >= 12 ? 'PM' : 'AM';
  H.gate.textContent = st.gateOpen ? 'Open' : 'Closed';
  H.gate.className = st.gateOpen ? 'open' : '';
  H.cp.textContent = st.scanned;
  H.lit.textContent = st.lit;
  H.bar.style.transform = `scaleX(${clamp((st.hour - 20) / 12)})`;
});

// ---------------------------------------------------------------- headings: split words + reveal
$$('.split').forEach((h) => {
  const words = h.textContent.trim().split(/\s+/);
  h.setAttribute('aria-label', h.textContent.trim());
  h.innerHTML = words.map((w) => `<span class="w" aria-hidden="true"><span>${w}</span></span>`).join(' ');
  if (reduce) return;
  gsap.from(h.querySelectorAll('.w > span'), { yPercent: 105, duration: 1.1, ease: 'expo.out', stagger: 0.04, scrollTrigger: { trigger: h, start: 'top 85%', once: true } });
});
$$('.reveal').forEach((el, i) => {
  ScrollTrigger.create({ trigger: el, start: 'top 88%', once: true, onEnter: () => setTimeout(() => el.classList.add('in'), (i % 4) * 90) });
});
$$('.sec-head .lede, .sec-head .kicker').forEach((el) => {
  if (reduce) return;
  gsap.from(el, { opacity: 0, y: 18, duration: 1, ease: 'expo.out', scrollTrigger: { trigger: el, start: 'top 90%', once: true } });
});

// ---------------------------------------------------------------- duty kit
const kitItems = $$('.kit-list li'), kitPins = $$('.kit-pin');
function kit(i) {
  kitItems.forEach((li, k) => li.classList.toggle('on', k === i));
  kitPins.forEach((p, k) => { p.classList.toggle('on', k === i); p.setAttribute('aria-pressed', k === i); });
}
kitItems.forEach((li, i) => li.querySelector('button').addEventListener('click', () => kit(i)));
kitPins.forEach((p, i) => p.addEventListener('click', () => kit(i)));
kit(0);
let kitAuto = 0, kitTimer = null;
ScrollTrigger.create({
  trigger: '.kit-board', start: 'top 70%', end: 'bottom 30%',
  onToggle(self) {
    clearInterval(kitTimer);
    if (self.isActive && !reduce) kitTimer = setInterval(() => { kitAuto = (kitAuto + 1) % kitItems.length; kit(kitAuto); }, 3200);
  },
});
$('.kit-board').addEventListener('pointerdown', () => clearInterval(kitTimer), { once: true });

// ---------------------------------------------------------------- guard planner
const form = $('[data-plan]');
const counts = { gates: 1, extra: 0 };
const LIM = { gates: [1, 6], extra: [0, 8] };
$$('[data-step]').forEach((b) => b.addEventListener('click', () => {
  const k = b.dataset.step; counts[k] = clamp(counts[k] + Number(b.dataset.d), ...LIM[k]);
  $(`[data-out="${k}"]`).textContent = counts[k];
  plan();
}));
form.addEventListener('change', plan);
const totalEl = $('[data-total]');
let shownTotal = 0;
function plan() {
  const fd = new FormData(form);
  const type = fd.get('type'), cover = fd.get('cover');
  const shiftField = $('[data-shift-field]');
  const shiftInputs = $$('input[name="shift"]', shiftField);
  if (cover !== '24') { shiftInputs.forEach((i) => { i.disabled = true; }); shiftInputs[0].checked = true; } else shiftInputs.forEach((i) => { i.disabled = false; });
  const shift = Number(fd.get('shift') || 12);
  const posts = counts.gates + counts.extra;
  const shifts = cover === '24' ? 24 / shift : 1;
  const duty = posts * shifts;
  const relief = Math.ceil(duty / 6);
  const total = duty + relief;
  const lady = fd.get('lady') === 'on', hk = fd.get('hk') === 'on';
  const coverTxt = cover === '24' ? `24 hours, ${shift}-hour shifts` : cover === 'night' ? 'night only' : 'day only';
  $('[data-total-sub]').textContent = `for ${posts} post${posts > 1 ? 's' : ''}, ${coverTxt}`;
  $('[data-l-duty]').textContent = posts;
  $('[data-l-shifts]').textContent = shifts;
  $('[data-l-relief]').textContent = relief;
  $('[data-hk-line]').hidden = !hk;
  // counter
  gsap.to({ v: shownTotal }, { v: total, duration: reduce ? 0 : 0.6, ease: 'power2.out', onUpdate() { totalEl.textContent = Math.round(this.targets()[0].v); } });
  shownTotal = total;
  // roster figures
  const roster = $('[data-roster]');
  const cls = [];
  for (let s = 0; s < shifts; s++) for (let p = 0; p < posts; p++) cls.push(cover === 'night' ? 'n' : cover === 'day' ? 'd' : (s === 0 ? 'd' : 'n'));
  for (let r = 0; r < relief; r++) cls.push('r');
  if (lady) cls[0] = 'l';
  roster.innerHTML = cls.map((c) => `<i class="${c}"></i>`).join('');
  if (!reduce) gsap.from(roster.children, { y: 10, opacity: 0, duration: 0.4, stagger: 0.025, ease: 'power2.out' });
  // whatsapp message
  const msg = [
    `Namaste ${BRAND.short} Security, guard plan from your website:`,
    `Site: ${type}`,
    `Gates: ${counts.gates}, extra posts: ${counts.extra}`,
    `Cover: ${coverTxt}`,
    `Estimate: ${total} guards (${duty} shift duties + ${relief} relief)`,
    lady ? 'Lady guard: needed' : null,
    hk ? 'Housekeeping staff: needed' : null,
    'Building name / area: ___',
    'Please call us for a site visit.',
  ].filter(Boolean).join('\n');
  const send = $('[data-plan-send]');
  send.href = waLink(msg); send.target = '_blank'; send.rel = 'noopener';
}
plan();

// ---------------------------------------------------------------- areas
$$('[data-area]').forEach((b) => {
  const pt = $(`[data-pt="${b.dataset.area}"]`);
  const on = (v) => { b.classList.toggle('hl', v); pt && pt.classList.toggle('hl', v); };
  b.addEventListener('pointerenter', () => on(true));
  b.addEventListener('pointerleave', () => on(false));
  b.addEventListener('focus', () => on(true));
  b.addEventListener('blur', () => on(false));
  b.addEventListener('click', () => window.open(waLink(`Namaste ${BRAND.short} Security, do you provide security guards in ${b.dataset.area}? Our building: ___`), '_blank', 'noopener'));
});

// ---------------------------------------------------------------- steps line
$$('.step-list li').forEach((li, i) => ScrollTrigger.create({ trigger: li, start: 'top 85%', once: true, onEnter: () => setTimeout(() => li.classList.add('in'), i * 180) }));

// ---------------------------------------------------------------- mobile dock
const dock = $('.dock');
ScrollTrigger.create({ start: () => innerHeight * 0.8, end: 'max', onToggle: (s) => dock.classList.toggle('show', s.isActive) });

// ---------------------------------------------------------------- magnetic buttons
if (finePointer && !reduce) {
  $$('.btn').forEach((b) => {
    b.addEventListener('pointermove', (e) => { const r = b.getBoundingClientRect(); b.style.setProperty('--bx', `${(e.clientX - r.left - r.width / 2) * 0.12}px`); b.style.setProperty('--by', `${(e.clientY - r.top - r.height / 2) * 0.18}px`); });
    b.addEventListener('pointerleave', () => { b.style.setProperty('--bx', '0px'); b.style.setProperty('--by', '0px'); });
  });
}

// test hook: ?p=0.5 jumps the story to that point (for screenshots)
const pq = /[?&]p=([\d.]+)/.exec(location.search);
if (pq) sceneReady.then(() => { const y = story.offsetTop + (story.offsetHeight - innerHeight) * Number(pq[1]); window.scrollTo(0, y); ScrollTrigger.update(); });

// ---------------------------------------------------------------- bouncers
{
  const range = $('[data-bnc-range]'), outG = $('[data-bnc-guests]'), outN = $('[data-bnc-num]'), send = $('[data-bnc-send]');
  let shownB = 4;
  const calc = () => {
    const guests = Number(range.value);
    const type = $('[data-bnc-type] input:checked').value;
    // rule of thumb: 2 on the door, then about 1 per 100 guests on the floor (more for club nights and pandals)
    const per = /club|Ganpati/.test(type) ? 75 : 100;
    const n = Math.max(2, 2 + Math.ceil(Math.max(0, guests - 100) / per));
    outG.textContent = guests.toLocaleString('en-IN');
    gsap.to({ v: shownB }, { v: n, duration: reduce ? 0 : 0.5, ease: 'power2.out', onUpdate() { outN.textContent = Math.round(this.targets()[0].v); } });
    shownB = n;
    send.href = waLink(`Namaste ${BRAND.short} Security, we need bouncers.\nEvent: ${type}\nGuests: about ${guests}\nSuggested on your website: ${n} bouncers\nDate: ___\nVenue / area in Mumbai: ___`);
    send.target = '_blank'; send.rel = 'noopener';
  };
  range.addEventListener('input', calc);
  $$('[data-bnc-type] input').forEach((i) => i.addEventListener('change', calc));
  calc();
  if (!reduce) gsap.from('.bnc-title .bt-line > span', { yPercent: 110, duration: 1.2, ease: 'expo.out', stagger: 0.12, scrollTrigger: { trigger: '.bnc-title', start: 'top 85%', once: true } });
}
