import { BRAND, RATE_PER_KM, PTL } from './config.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
const fmt = (n) => Math.round(n).toLocaleString('en-IN');
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const body = document.body;
const isDesktop = () => innerWidth > 960 && matchMedia('(pointer: fine)').matches;
if (isDesktop()) document.documentElement.classList.add('is-desktop');

/* ---------------- data ---------------- */
const FALLBACK_HUB = { name: 'Mumbai', area: '', lat: 19.076, lon: 72.8777 };
async function loadJSON(url, fallback) {
  try { const r = await fetch(url); if (!r.ok) throw 0; return await r.json(); } catch { return fallback; }
}
const dataP = Promise.all([loadJSON('data/cities.json', null), loadJSON('data/fleet.json', [])]).then(([c, f]) => {
  let hub = FALLBACK_HUB, cities = [];
  if (Array.isArray(c)) cities = c; else if (c) { hub = c.hub || hub; cities = c.cities || []; }
  return { hub, cities, fleet: Array.isArray(f) ? f : (f && f.fleet) || [] };
});

/* ---------------- brand swap ---------------- */
$$('[data-brand]').forEach((el) => (el.textContent = BRAND.name));
document.title = document.title.replace(/^[^:]+/, BRAND.full);
$$('[data-brand-full]').forEach((el) => (el.textContent = BRAND.full));
$('#year').textContent = new Date().getFullYear();
$('#hubAddr').textContent = BRAND.address;
$('#hubHours').textContent = BRAND.hours;
$('#waLink').textContent = BRAND.phoneDisplay;
const wa = (text) => `https://wa.me/${BRAND.whatsapp}?text=${encodeURIComponent(text)}`;
$$('[data-wa]').forEach((a) => { a.href = wa(`Hello ${BRAND.full}, I want a freight quote.`); a.target = '_blank'; a.rel = 'noopener'; });

/* ---------------- loader ---------------- */
const loader = $('#loader');
const bars = $('#loaderBars');
const barW = [1,3,1,2,1,1,3,2,1,2,3,1,1,2,1,3,1,2,2,1,3,1,1,2,1,3,2,1,1,2,3,1,2,1,1,3,1,2];
barW.forEach((w) => { const i = document.createElement('i'); i.style.flex = `0 0 ${w * 2}px`; bars.appendChild(i); });
const barEls = $$('i', bars);
const lrNo = 'MLH-' + String(Math.floor(100000 + Math.random() * 899999));
let loadPct = 0;
function setLoad(p) {
  loadPct = Math.max(loadPct, p);
  const n = Math.floor(loadPct * barEls.length);
  barEls.forEach((b, i) => b.classList.toggle('on', i < n));
  $('#loaderPct').textContent = Math.round(loadPct * 100) + '%';
  $('#loaderLr').textContent = 'LR ' + lrNo.slice(0, 4 + Math.ceil(loadPct * 6)).padEnd(10, '0');
}
const tos = ['ALL INDIA', 'DELHI NCR', 'BENGALURU', 'KOLKATA', 'CHENNAI', 'ALL INDIA'];
let toI = 0;
const toTimer = setInterval(() => { toI = (toI + 1) % tos.length; $('#loaderTo').textContent = tos[toI]; }, 380);
let fake = 0;
const fakeTimer = setInterval(() => { fake = Math.min(.85, fake + .06); setLoad(fake); }, 90);

function finishLoader() {
  clearInterval(fakeTimer); clearInterval(toTimer);
  $('#loaderTo').textContent = 'ALL INDIA';
  setLoad(1);
  loader.classList.add('is-stamped');
  setTimeout(() => {
    loader.classList.add('is-done');
    body.classList.remove('is-loading');
    requestAnimationFrame(() => body.classList.add('is-ready'));
    setTimeout(() => loader.remove(), 900);
  }, RM ? 100 : 650);
}

/* ---------------- smooth scroll ---------------- */
gsap.registerPlugin(ScrollTrigger);
let lenis = null;
if (!RM && typeof Lenis !== 'undefined') {
  lenis = new Lenis({ duration: 1.15, smoothWheel: true });
  lenis.on('scroll', ScrollTrigger.update);
  gsap.ticker.add((t) => lenis.raf(t * 1000));
  gsap.ticker.lagSmoothing(0);
}
function goTo(target) {
  const el = typeof target === 'string' ? $(target) : target;
  if (!el) return;
  if (lenis) lenis.scrollTo(el, { offset: 0, duration: 1.4 }); else el.scrollIntoView({ behavior: RM ? 'auto' : 'smooth' });
}
$$('a[href^="#"]').forEach((a) => a.addEventListener('click', (e) => {
  const id = a.getAttribute('href');
  if (id.length < 2) return;
  const el = $(id); if (!el) return;
  e.preventDefault(); closeSheet(); goTo(el);
  if (a.dataset.service) { const s = $('#qService'); [...s.options].forEach((o) => { if (o.text === a.dataset.service) s.value = o.text; }); if (!s.value) s.selectedIndex = 0; }
}));

/* ---------------- nav ---------------- */
const nav = $('#nav');
let lastY = 0;
function onScrollNav(y) {
  nav.classList.toggle('is-solid', y > 40);
  const down = y > lastY + 4, up = y < lastY - 4;
  if (down && y > innerHeight * .8) nav.classList.add('is-hidden');
  if (up) nav.classList.remove('is-hidden');
  lastY = y;
}
addEventListener('scroll', () => onScrollNav(scrollY), { passive: true });
const toggle = $('#navToggle'), sheet = $('#sheet');
function closeSheet() { if (sheet.hidden) return; sheet.hidden = true; toggle.setAttribute('aria-expanded', 'false'); toggle.setAttribute('aria-label', 'Open menu'); lenis?.start(); }
toggle.addEventListener('click', () => {
  const open = sheet.hidden;
  sheet.hidden = !open; toggle.setAttribute('aria-expanded', String(open)); toggle.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
  if (open) lenis?.stop(); else lenis?.start();
});
addEventListener('keydown', (e) => { if (e.key === 'Escape') closeSheet(); });

/* ---------------- 3D stage ---------------- */
const stage = $('#stage');
let scene = null;
async function bootScene() {
  const canvas = $('#stageCanvas');
  const cores = navigator.hardwareConcurrency || 4;
  const mobile = matchMedia('(max-width: 700px), (pointer: coarse)').matches;
  const forced = new URLSearchParams(location.search);
  const quality = forced.has('hi') ? 'high' : forced.has('low') ? 'low' : (mobile ? 'low' : 'high'); // scene.js steps down by itself on slow GPUs
  try {
    const t = document.createElement('canvas');
    if (!(t.getContext('webgl2') || t.getContext('webgl'))) throw new Error('no webgl');
    const mod = await import('./scene.js');
    scene = await mod.createScene(canvas, { brand: BRAND.name, tagline: BRAND.tagline, quality, reducedMotion: RM });
    scene.setProgress(0);
  } catch (err) {
    console.warn('3D stage off:', err && err.message);
    document.documentElement.classList.add('no-gl');
  }
}

/* run chapters + odometer */
const chaps = $$('.chap');
chaps.forEach((c) => {
  const t = $('.chap__title', c);
  t.innerHTML = t.innerHTML.split('<br>').map((line) => line.trim().split(/\s+/).map((w) => `<span class="w">${w}</span>`).join(' ')).join('<br>');
  $$('.w', t).forEach((w, i) => (w.style.transitionDelay = `${i * 45}ms`));
});
const odoKm = $('#odoKm'), odoBar = $('#odoBar'), odoClock = $('#odoClock'), odoSteps = $$('.odo__steps li');
const ROUTE_KM = 530; // one overnight run
let activeChap = -1;
function setRun(r) {
  scene?.setProgress(r);
  const idx = r < .13 ? -1 : clamp(Math.floor((r - .13) / .25), 0, 3); // chapter k is centred on camera shot p=(k+1)/4
  if (idx !== activeChap) { activeChap = idx; chaps.forEach((c, i) => c.classList.toggle('is-on', i === idx)); odoSteps.forEach((s, i) => s.classList.toggle('on', i <= idx)); }
  const k = clamp(r / .96, 0, 1);
  odoKm.textContent = String(Math.round(k * ROUTE_KM)).padStart(4, '0');
  odoBar.style.transform = `scaleX(${k})`;
  const mins = 18 * 60 + 10 + k * (12 * 60 + 10); // 18:10 -> 06:20
  const h = Math.floor(mins / 60) % 24, m = Math.floor(mins % 60);
  odoClock.textContent = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}


function initRun() {
  ScrollTrigger.create({
    trigger: '#run', start: 'top top', end: 'bottom bottom',
    onUpdate: (st) => setRun(st.progress),
  });
  // hero: let the camera start creeping as you leave the hero
  ScrollTrigger.create({
    trigger: '.hero', start: 'top top', end: 'bottom top',
    onUpdate: (st) => { if (st.progress < 1) scene?.setProgress(0); },
  });
  ScrollTrigger.create({
    trigger: '#run', start: 'bottom bottom', end: 'bottom top',
    onLeave: () => { stage.classList.add('is-off'); scene?.pause(); },
    onEnterBack: () => { stage.classList.remove('is-off'); scene?.resume(); },
  });
  gsap.to('.stage__shade', { opacity: .55, ease: 'none', scrollTrigger: { trigger: '#run', start: 'top bottom', end: 'top top', scrub: true } });
}

/* ---------------- departure board (split flap) ---------------- */
const board = $('#board');
const FLAP_CHARS = ' ABCDEFGHIJKLMNOPQRSTUVWXYZ';
function boardRow() {
  const row = document.createElement('button'); row.type = 'button'; row.className = 'brow';
  row.innerHTML = '<div class="brow__to"></div><span class="brow__meta"></span><span class="brow__meta"></span>';
  for (let i = 0; i < 10; i++) { const f = document.createElement('span'); f.className = 'flap'; f.textContent = ' '; $('.brow__to', row).appendChild(f); }
  board.appendChild(row); return row;
}
function flapTo(row, word, meta1, meta2) {
  const flaps = $$('.flap', row);
  const target = word.toUpperCase().padEnd(flaps.length).slice(0, flaps.length);
  flaps.forEach((f, i) => {
    const goal = target[i];
    if (RM) { f.textContent = goal; return; }
    let cur = FLAP_CHARS.indexOf(f.textContent); if (cur < 0) cur = 0;
    const end = FLAP_CHARS.indexOf(goal) < 0 ? 0 : FLAP_CHARS.indexOf(goal);
    let steps = (end - cur + FLAP_CHARS.length) % FLAP_CHARS.length;
    if (steps === 0) return;
    steps = Math.min(steps, 8 + i);
    const startIdx = (end - steps + FLAP_CHARS.length) % FLAP_CHARS.length;
    let n = 0;
    const tick = () => {
      f.textContent = FLAP_CHARS[(startIdx + n) % FLAP_CHARS.length];
      f.classList.remove('is-flip'); void f.offsetWidth; f.classList.add('is-flip');
      if (n++ < steps) setTimeout(tick, 55 + i * 3);
    };
    setTimeout(tick, i * 40);
  });
  const metas = $$('.brow__meta', row);
  metas[0].innerHTML = meta1; metas[1].innerHTML = meta2;
}
function initBoard(cities) {
  const list = cities.length ? cities.filter((c) => c.km >= 150) : [{ name: 'Delhi', km: 1420 }, { name: 'Bengaluru', km: 985 }, { name: 'Kolkata', km: 1980 }];
  const short = (n) => n.replace(/ NCR| \(.*\)/, '').replace('Visakhapatnam', 'Vizag').replace('Thiruvananthapuram', 'Trivandrum');
  const rows = [boardRow(), boardRow(), boardRow()];
  const vehicles = ['32 FT MXL', '22 FT CLOSED', '19 FT OPEN', '32 FT SXL', '14 FT LCV', '40 FT TRAILER'];
  let k = 0;
  const show = (row, i) => {
    const c = list[(k * 3 + i) % list.length];
    flapTo(row, short(c.name), `<b>${c.state ? c.state.toUpperCase() : 'INDIA'}</b>`, `${vehicles[(k + i) % vehicles.length]} · FTL / PTL`);
    row.dataset.city = c.name;
    row.setAttribute('aria-label', `Price a truck to ${c.name}`);
  };
  rows.forEach((r, i) => show(r, i));
  rows.forEach((r) => r.addEventListener('click', () => { calcApi?.setTo(r.dataset.city); goTo('#tools'); }));
  if (!RM) setInterval(() => { if (document.hidden || scrollY > innerHeight) return; k++; rows.forEach((r, i) => setTimeout(() => show(r, i), i * 500)); }, 4200);
}

/* ---------------- section title reveal ---------------- */
function initTitles() {
  if (RM) return;
  $$('.sec__title').forEach((t) => {
    t.innerHTML = t.innerHTML.split('<br>').map((l) => `<span class="split-line"><span>${l}</span></span>`).join('');
    gsap.from($$('.split-line > span', t), { yPercent: 110, duration: 1.1, ease: 'expo.out', stagger: .09, scrollTrigger: { trigger: t, start: 'top 85%', once: true } });
  });
}

/* ---------------- network ---------------- */
let calcApi = null;
const roadKm = (a, b) => Math.round(haversine(a, b) * 1.25 / 10) * 10;
async function initNetwork({ hub, cities }) {
  const el = $('#networkMap');
  if (!cities.length) return;
  try {
    const { mountNetwork } = await import('./network.js');
    const dest = $('#dest'), fromSel = $('#destFrom');
    const places = [{ ...hub, state: hub.state || 'Maharashtra' }, ...cities].sort((a, b) => a.name.localeCompare(b.name));
    fromSel.innerHTML = places.map((c) => `<option value="${c.name}">${c.name}</option>`).join('');
    fromSel.value = hub.name;
    let current = null, net = null, origin = hub.name;
    const mount = (name, keepTo) => {
      origin = name;
      const o = places.find((c) => c.name === name);
      const list = places.filter((c) => c.name !== name).map((c) => ({ ...c, km: name === hub.name ? c.km : (c.name === hub.name ? (cities.find((x) => x.name === name)?.km ?? roadKm(o, c)) : roadKm(o, c)) }));
      net?.destroy();
      net = mountNetwork(el, {
        hub: o, cities: list,
        onSelect: (c) => {
          current = c;
          $('#destCity').textContent = c.name; $('#destState').textContent = c.state || '';
          $('#destKm').textContent = fmt(c.km); $('#destDays').textContent = c.days; $('#destDaysUnit').textContent = c.days > 1 ? 'days' : 'day';
          dest.classList.remove('is-swap'); void dest.offsetWidth; dest.classList.add('is-swap');
        },
      });
      const want = keepTo && keepTo !== name ? keepTo : (name === 'Delhi NCR' ? 'Mumbai' : 'Delhi NCR');
      setTimeout(() => net?.select?.(want), 0);
    };
    mount(hub.name);
    fromSel.addEventListener('change', () => mount(fromSel.value, current?.name));
    $('#destQuote').addEventListener('click', () => { if (current) calcApi?.setTo(current.name, origin); goTo('#tools'); });
  } catch (e) { console.warn('network', e); }
}

/* ---------------- fleet ---------------- */
async function initFleet(fleet) {
  const track = $('#fleetTrack');
  if (!fleet.length) return;
  try {
    const { mountFleet } = await import('./fleet.js');
    mountFleet(track, fleet);
  } catch (e) { console.warn('fleet', e); return; }
  if (!isDesktop() || RM) return;
  const sec = $('#fleet');
  const dist = () => Math.max(0, track.scrollWidth - innerWidth);
  const setH = () => { sec.style.height = `${innerHeight + dist()}px`; };
  setH();
  gsap.to(track, {
    x: () => -dist(), ease: 'none',
    scrollTrigger: { trigger: sec, start: 'top top', end: () => `+=${dist()}`, scrub: .6, invalidateOnRefresh: true, onRefreshInit: setH },
  });
}

/* ---------------- calculator ---------------- */
function haversine(a, b) {
  const R = 6371, toR = (d) => d * Math.PI / 180;
  const dLat = toR(b.lat - a.lat), dLon = toR(b.lon - a.lon);
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(toR(a.lat)) * Math.cos(toR(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}
function initCalc({ hub, cities, fleet }) {
  const form = $('#calc'), from = $('#calcFrom'), to = $('#calcTo'), veh = $('#calcVehicle'), kg = $('#calcKg');
  const all = [{ ...hub, km: 0, state: 'Uttar Pradesh' }, ...cities].sort((a, b) => a.name.localeCompare(b.name));
  const opt = (c) => `<option value="${c.name}">${c.name}</option>`;
  from.innerHTML = all.map(opt).join(''); to.innerHTML = all.map(opt).join('');
  from.value = hub.name; to.value = cities.find((c) => /Delhi/.test(c.name))?.name || cities[0]?.name;
  const vlist = fleet.length ? fleet : [{ id: 'mcv22', name: '22 ft truck', payload_t: 9 }];
  veh.innerHTML = vlist.map((v) => `<option value="${v.id}">${v.name}${v.payload_t ? ` · up to ${v.payload_t} t` : ''}</option>`).join('');
  veh.value = vlist.find((v) => v.id === 'mcv22')?.id || vlist[0].id;
  $('#cityList').innerHTML = all.map((c) => `<option value="${c.name}">`).join('');
  const byName = (n) => all.find((c) => c.name === n);
  const lo = $('#calcLow'), hi = $('#calcHigh');
  let shown = { lo: 0, hi: 0 }, last = null;
  function distance(a, b) {
    if (a.name === b.name) return 0;
    if (a.name === hub.name) return b.km; if (b.name === hub.name) return a.km;
    return Math.round(haversine(a, b) * 1.25 / 10) * 10;
  }
  function compute() {
    const a = byName(from.value), b = byName(to.value);
    const mode = form.mode.value;
    $$('[data-mode]', form).forEach((f) => (f.hidden = f.dataset.mode !== mode));
    const km = distance(a, b);
    let base, days = Math.max(1, Math.ceil(km / 450));
    if (mode === 'ftl') {
      const rate = RATE_PER_KM[veh.value] || 50;
      base = Math.max(3000, km * rate + (km < 150 ? 1500 : 0));
    } else {
      const w = clamp(+kg.value || 0, 50, 9000);
      const band = PTL.bands.find(([lim]) => km <= lim)[1];
      base = Math.max(PTL.minimum, w * band);
      days += 1;
    }
    if (km === 0) base = 0;
    const L = Math.round(base * .9 / 100) * 100, H = Math.round(base * 1.12 / 100) * 100;
    $('#calcKm').textContent = `${fmt(km)} km`;
    $('#calcDays').textContent = km ? `${days}–${days + 1} days` : 'Same city';
    last = { a, b, km, L, H, mode, days };
    gsap.to(shown, { lo: L, hi: H, duration: RM ? 0 : .8, ease: 'expo.out', onUpdate: () => { lo.textContent = fmt(shown.lo); hi.textContent = fmt(shown.hi); } });
  }
  form.addEventListener('input', compute); form.addEventListener('change', compute);
  form.addEventListener('submit', (e) => {
    e.preventDefault(); if (!last) return;
    const v = vlist.find((x) => x.id === veh.value);
    const what = last.mode === 'ftl' ? `Full truck: ${v ? v.name : ''}` : `Part load: ${kg.value} kg`;
    open(wa(`Hello ${BRAND.full}, I want to book freight.\nFrom: ${last.a.name}\nTo: ${last.b.name}\n${what}\nWebsite estimate: Rs ${fmt(last.L)} to ${fmt(last.H)}`), '_blank', 'noopener');
  });
  compute();
  calcApi = { setTo(name, origin) { if (byName(name)) { if (origin && byName(origin)) from.value = origin; if (from.value === name) from.value = name === hub.name ? cities[0].name : hub.name; to.value = name; compute(); } } };
}

/* ---------------- tracking demo ---------------- */
function initTrack({ hub, cities }) {
  const form = $('#track'), input = $('#trackInput'), err = $('#trackErr');
  const pool = cities.filter((c) => c.km > 300);
  $$('[data-goto-track]').forEach((a) => a.addEventListener('click', () => setTimeout(() => input.focus({ preventScroll: true }), 1500)));
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const v = input.value.trim().toUpperCase();
    if (v.replace(/[^A-Z0-9]/g, '').length < 4) { err.hidden = false; input.setAttribute('aria-invalid', 'true'); input.focus(); return; }
    err.hidden = true; input.removeAttribute('aria-invalid');
    let h = 0; for (const ch of v) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    const dest = pool.length ? pool[h % pool.length] : { name: 'Delhi NCR', km: 1420, lat: 28.61, lon: 77.21 };
    const src0 = cities[(h >>> 7) % cities.length];
    const src = !src0 || src0.name === dest.name ? hub : src0;
    const routeKm = src.name === hub.name ? dest.km : roadKm(src, dest);
    const stage = 1 + (h >>> 3) % 5; // 1..5
    const now = new Date();
    const t = (hoursAgo) => { const d = new Date(now - hoursAgo * 3600e3); return d.toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false }); };
    const left = Math.round(routeKm * (1 - [0, .05, .45, 1, 1, 1][stage]));
    const steps = [
      ['Picked up and LR issued', `${src.name}, from your gate`, 30],
      ['Left the hub, seal locked', 'On NH', 26],
      ['On the highway', `${fmt(left)} km to ${dest.name}`, 12],
      ['Reached destination', dest.name, 4],
      ['Out for delivery', 'Driver on the way', 1.5],
      ['Delivered, POD sent', 'Signed proof on WhatsApp', 0],
    ];
    $('#trkLr').textContent = v; $('#trkFrom').textContent = src.name.toUpperCase(); $('#trkTo').textContent = dest.name.toUpperCase();
    const st = $('#trkStatus'); const done = stage >= 5;
    st.textContent = done ? 'Delivered' : steps[stage][0]; st.classList.toggle('is-done', done);
    const ol = $('#trkSteps');
    ol.innerHTML = steps.map(([a, b, ago], i) => `<li class="${i < stage || done ? 'done' : i === stage ? 'now' : ''}"><span><b>${a}</b><br>${b}</span><time>${i <= stage ? t(ago * (done ? 1.2 : 1)) : ''}</time></li>`).join('');
    $('#trackIdle').hidden = true; $('#trk').hidden = false;
    const p = done ? 100 : [0, 6, 45, 92, 97][stage];
    const fill = $('#trkFill'), truck = $('#trkTruck');
    fill.style.width = '0'; truck.style.left = '0';
    requestAnimationFrame(() => requestAnimationFrame(() => { fill.style.width = p + '%'; truck.style.left = p + '%'; }));
    $$('li', ol).forEach((li, i) => setTimeout(() => li.classList.add('in'), 120 + i * 70));
  });
  // Show a sample run once when the panel comes into view, so it never sits empty.
  ScrollTrigger.create({
    trigger: form, start: 'top 70%', once: true,
    onEnter: () => {
      if (input.value) return;
      const demo = 'MLH-482913';
      if (RM) { input.value = demo; form.requestSubmit(); return; }
      let i = 0;
      const type = () => { input.value = demo.slice(0, ++i); if (i < demo.length) setTimeout(type, 70); else setTimeout(() => form.requestSubmit(), 250); };
      setTimeout(type, 400);
    },
  });
}

/* ---------------- industries hover float ---------------- */
function initInd() {
  const float = $('#indFloat'), img = $('img', float);
  if (!matchMedia('(pointer: fine)').matches || RM) return;
  const xTo = gsap.quickTo(float, 'x', { duration: .6, ease: 'power3' }), yTo = gsap.quickTo(float, 'y', { duration: .6, ease: 'power3' });
  gsap.set(float, { xPercent: 0, yPercent: -100 });
  float.style.transform = '';
  $$('#indList a').forEach((a) => {
    a.addEventListener('mouseenter', () => { img.src = a.dataset.img; float.classList.add('on'); gsap.to(float, { scale: 1, rotate: gsap.utils.random(-3, 3), duration: .5, ease: 'expo.out' }); });
    a.addEventListener('mouseleave', () => { float.classList.remove('on'); gsap.to(float, { scale: .7, duration: .4 }); });
  });
  addEventListener('mousemove', (e) => { xTo(e.clientX + 28); yTo(e.clientY - 28); }, { passive: true });
}

/* ---------------- quote form ---------------- */
function initQuote() {
  const f = $('#qform'), err = $('#qErr');
  f.addEventListener('submit', (e) => {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(f));
    const phone = (d.phone || '').replace(/\D/g, '').slice(-10);
    const bad = [];
    if (!d.name.trim()) bad.push(f.name); if (phone.length !== 10) bad.push(f.phone); if (!d.drop.trim()) bad.push(f.drop);
    $$('input', f).forEach((i) => i.removeAttribute('aria-invalid'));
    if (bad.length) { bad.forEach((i) => i.setAttribute('aria-invalid', 'true')); err.hidden = false; bad[0].focus(); return; }
    err.hidden = true;
    const lines = [`Hello ${BRAND.full}, I need a freight quote.`, `Name: ${d.name}`, d.company && `Company: ${d.company}`, `Phone: ${phone}`, `From: ${d.pickup}`, `To: ${d.drop}`, `Service: ${d.service}`, `Pickup date: ${d.date || 'Not decided yet'}`, `Goods: ${d.goods || 'Will share on call'}`].filter(Boolean);
    open(wa(lines.join('\n')), '_blank', 'noopener');
  });
}

/* ---------------- whatsapp fab ---------------- */
function initFab() {
  const fab = $('.wa-fab');
  ScrollTrigger.create({ trigger: '#services', start: 'top 70%', onEnter: () => fab.classList.add('on'), onLeaveBack: () => fab.classList.remove('on') });
  if (innerWidth < 700) ScrollTrigger.create({ trigger: '#tools', start: 'top 80%', endTrigger: '#quote', end: 'bottom 20%', onToggle: (s) => fab.classList.toggle('away', s.isActive) });
}

/* ---------------- footer word fit ---------------- */
function fitWord() {
  const w = $('.foot__word'); if (!w) return;
  w.style.fontSize = '';
  const avail = w.clientWidth, need = w.scrollWidth;
  if (need > avail) w.style.fontSize = `${parseFloat(getComputedStyle(w).fontSize) * (avail / need) * .98}px`;
}
document.fonts?.ready.then(fitWord); addEventListener('resize', fitWord);

/* ---------------- pointer glow ---------------- */
if (matchMedia('(pointer: fine)').matches) {
  $$('.panel').forEach((el) => el.addEventListener('pointermove', (e) => {
    const r = el.getBoundingClientRect();
    el.style.setProperty('--mx', `${e.clientX - r.left}px`); el.style.setProperty('--my', `${e.clientY - r.top}px`);
  }));
}

/* ---------------- boot ---------------- */
const sceneP = bootScene();
const fontsP = document.fonts ? document.fonts.ready : Promise.resolve();
const timeout = new Promise((r) => setTimeout(r, 4500));
Promise.race([Promise.all([sceneP, fontsP, dataP]), timeout]).then(finishLoader);

dataP.then(async (data) => {
  initBoard(data.cities);
  initRun();
  initTitles();
  await initNetwork(data);
  await initFleet(data.fleet);
  initCalc(data);
  initTrack(data);
  initInd();
  initQuote();
  initFab();
  onScrollNav(scrollY);
  ScrollTrigger.refresh();
  if (location.hash) { const el = $(location.hash); if (el) setTimeout(() => goTo(el), 300); }
});
sceneP.then(() => { if (scene) { ScrollTrigger.refresh(); } });
addEventListener('load', () => ScrollTrigger.refresh());
