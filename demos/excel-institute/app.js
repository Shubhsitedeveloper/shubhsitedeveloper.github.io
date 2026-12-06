// Excel Institute — page motion and behaviour
document.documentElement.classList.add('js');
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const isPhone = () => matchMedia('(max-width: 767px)').matches;

function whenReady(fn) {
  if (window.gsap && window.ScrollTrigger) return fn();
  let n = 0; const id = setInterval(() => { if ((window.gsap && window.ScrollTrigger) || ++n > 80) { clearInterval(id); fn(); } }, 50);
}

/* ---------- boot screen ---------- */
function boot() {
  const el = $('#boot');
  if (!el) return Promise.resolve();
  if (reduce || sessionStorage.getItem('eips-boot')) { el.classList.add('is-done'); return Promise.resolve(); }
  sessionStorage.setItem('eips-boot', '1');
  return new Promise(res => {
    const lines = $$('.boot__line', el); const bar = $('.boot__bar i', el);
    lines.forEach((l, i) => setTimeout(() => { l.style.transition = 'opacity .25s, transform .25s'; l.style.opacity = 1; l.style.transform = 'none'; }, 120 + i * 190));
    bar.style.transition = 'width 1.15s cubic-bezier(.6,.1,.2,1)'; requestAnimationFrame(() => (bar.style.width = '100%'));
    setTimeout(() => { el.classList.add('is-done'); res(); }, 1450);
    el.addEventListener('click', () => { el.classList.add('is-done'); res(); }, { once: true });
  });
}

/* ---------- hero 3D ---------- */
let hero = null;
async function startHero() {
  const canvas = $('#gl'); const term = $('#termTxt');
  try {
    const m = await import('./scene.js');
    hero = await m.initHero(canvas, { onType: t => { if (term) term.textContent = t; } });
  } catch (e) { console.warn('3D off', e); }
  if (!hero) $('.hero').classList.add('no-gl');
}

/* ---------- nav, sheet, action bar ---------- */
function navUi() {
  const nav = $('#nav'), tog = $('#navToggle'), sheet = $('#sheet');
  let lastY = 0;
  const onScroll = () => {
    const y = scrollY;
    nav.classList.toggle('is-solid', y > 40);
    nav.classList.toggle('is-hidden', y > 600 && y > lastY + 4 && !document.body.classList.contains('sheet-open'));
    if (y < lastY - 4) nav.classList.remove('is-hidden');
    lastY = y;
    const bar = $('.actionbar');
    if (bar) {
      const adm = $('#admission').getBoundingClientRect();
      const inAdm = adm.top < innerHeight && adm.bottom > 0;
      bar.classList.toggle('is-on', y > innerHeight * .8 && !inAdm);
    }
  };
  addEventListener('scroll', onScroll, { passive: true }); onScroll();
  const close = () => { sheet.hidden = true; tog.setAttribute('aria-expanded', 'false'); tog.setAttribute('aria-label', 'Open menu'); document.body.classList.remove('sheet-open'); };
  tog.addEventListener('click', () => {
    const open = tog.getAttribute('aria-expanded') !== 'true';
    sheet.hidden = !open; tog.setAttribute('aria-expanded', String(open)); tog.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
    document.body.classList.toggle('sheet-open', open);
  });
  sheet.addEventListener('click', e => { if (e.target.closest('a') || e.target === sheet) close(); });
  addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
  // current section marker
  const links = $$('.nav__links a');
  const io = new IntersectionObserver(es => es.forEach(en => {
    if (en.isIntersecting) links.forEach(a => a.classList.toggle('is-cur', a.getAttribute('href') === '#' + en.target.id));
  }), { rootMargin: '-45% 0px -50% 0px' });
  links.forEach(a => { const s = $(a.getAttribute('href')); s && io.observe(s); });
}

/* ---------- form -> WhatsApp ---------- */
function form() {
  const f = $('#form'); if (!f) return;
  const name = $('#f-name'), phone = $('#f-phone'), status = $('#formStatus');
  const setErr = (el, msg) => { const e = $('#' + el.getAttribute('aria-describedby')); el.setAttribute('aria-invalid', msg ? 'true' : 'false'); if (e) e.textContent = msg || ''; };
  f.addEventListener('submit', ev => {
    ev.preventDefault();
    let bad = [];
    setErr(name, ''); setErr(phone, '');
    if (name.value.trim().length < 2) { setErr(name, 'Write your name, at least 2 letters'); bad.push(name); }
    const digits = phone.value.replace(/\D/g, '').replace(/^91(?=\d{10}$)/, '');
    if (!/^[6-9]\d{9}$/.test(digits)) { setErr(phone, 'Write a 10-digit mobile number'); bad.push(phone); }
    if (bad.length) { bad[0].focus(); status.textContent = bad.length === 1 ? '1 field needs a fix.' : bad.length + ' fields need a fix.'; return; }
    const msg = [
      'Namaste Excel Institute,',
      `Mera naam ${name.value.trim()} hai. Mujhe ${$('#f-course').value} course ki admission details chahiye.`,
      `Batch time: ${$('#f-time').value}`,
      `Mobile: ${digits}`,
      $('#f-msg').value.trim() ? `Note: ${$('#f-msg').value.trim()}` : ''
    ].filter(Boolean).join('\n');
    const url = 'https://wa.me/919936841281?text=' + encodeURIComponent(msg);
    status.textContent = 'Opening WhatsApp with your message. Press send there.';
    window.open(url, '_blank', 'noopener');
  });
}

/* ---------- lightbox ---------- */
function lightbox() {
  const lb = $('#lightbox'), img = $('#lbImg'); let back = null;
  const close = () => { lb.hidden = true; back && back.focus(); };
  $$('.doc').forEach(d => d.addEventListener('click', () => { back = d; img.src = d.dataset.full; img.alt = d.querySelector('img').alt; lb.hidden = false; $('#lbClose').focus(); }));
  lb.addEventListener('click', e => { if (e.target !== img) close(); });
  addEventListener('keydown', e => { if (e.key === 'Escape' && !lb.hidden) close(); });
}

/* ---------- map loads only when near ---------- */
function lazyMap() {
  const box = $('.visit__map'), fr = box && box.querySelector('iframe'); if (!fr) return;
  new IntersectionObserver((es, o) => { if (es[0].isIntersecting) { fr.src = fr.dataset.src; fr.addEventListener('load', () => box.classList.add('is-live')); o.disconnect(); } }, { rootMargin: '300px' }).observe(box);
}

/* ---------- marquee (JS so it can pause and follow scroll speed) ---------- */
function marquee() {
  const rows = $$('.marquee'); let paused = reduce, vel = 0;
  const btn = $('#galPause');
  const setBtn = () => { btn.setAttribute('aria-pressed', String(paused)); btn.textContent = paused ? 'Play photos' : 'Pause photos'; };
  btn.addEventListener('click', () => { paused = !paused; setBtn(); }); setBtn();
  const st = rows.map(m => {
    const row = m.querySelector('.marquee__row');
    row.innerHTML += row.innerHTML; // seamless loop
    $$('img', row).forEach((im, i) => { if (i >= row.children.length / 2) { im.alt = ''; im.setAttribute('aria-hidden', 'true'); } });
    return { row, dir: +m.dataset.dir, x: 0, hover: false, m };
  });
  st.forEach(s => { s.m.addEventListener('pointerenter', () => s.hover = true); s.m.addEventListener('pointerleave', () => s.hover = false); });
  let lastY = scrollY;
  addEventListener('scroll', () => { vel = Math.max(-40, Math.min(40, scrollY - lastY)); lastY = scrollY; }, { passive: true });
  let last = performance.now();
  (function tick(now) {
    requestAnimationFrame(tick);
    const dt = Math.min(.05, (now - last) / 1000); last = now;
    vel *= .92;
    st.forEach(s => {
      const half = s.row.scrollWidth / 2; if (!half) return;
      const speed = paused ? 0 : (s.hover ? 12 : 45) + Math.abs(vel) * 6;
      s.x += s.dir * speed * dt;
      if (s.x <= -half) s.x += half; if (s.x > 0) s.x -= half;
      s.row.style.transform = `translate3d(${s.x}px,0,0)`;
    });
  })(last);
}

/* ---------- GSAP choreography ---------- */
function motion() {
  const { gsap, ScrollTrigger } = window;
  if (!gsap || !ScrollTrigger) { $$('[data-rv]').forEach(e => { e.style.opacity = 1; e.style.transform = 'none'; }); return; }
  gsap.registerPlugin(ScrollTrigger);

  // smooth scroll
  if (window.Lenis && !reduce) {
    const lenis = new Lenis({ duration: 1.1, smoothWheel: true });
    lenis.on('scroll', ScrollTrigger.update);
    gsap.ticker.add(t => lenis.raf(t * 1000)); gsap.ticker.lagSmoothing(0);
    $$('a[href^="#"]').forEach(a => a.addEventListener('click', e => {
      const id = a.getAttribute('href'); if (id.length < 2) return; const t = $(id); if (!t) return;
      e.preventDefault(); lenis.scrollTo(t, { offset: id === '#top' ? 0 : 0, duration: 1.4 });
      history.replaceState(null, '', id);
    }));
    window.__lenis = lenis;
  }

  // hero entrance
  const tl = gsap.timeline({ defaults: { ease: 'expo.out' } });
  tl.from('.hero__h1 .line>span', { yPercent: 110, duration: 1.3, stagger: .09 })
    .from('.hero__lead', { y: 24, opacity: 0, duration: 1 }, '<.25')
    .from('.hero__actions .btn', { y: 20, opacity: 0, duration: .9, stagger: .08 }, '<.1')
    .from('.term', { y: 16, opacity: 0, duration: .8 }, '<.2')
    .from('.hero__facts > div', { y: 20, opacity: 0, duration: .9, stagger: .07 }, '<')
    .from('#gl', { opacity: 0, duration: 1.8, ease: 'power2.out' }, 0);

  // count up the facts
  $$('.hero__facts b[data-count]').forEach(b => {
    const end = +b.dataset.count, start = end > 100 ? end - 40 : 0, o = { v: start };
    gsap.to(o, { v: end, duration: 2, ease: 'power3.out', delay: .4, onUpdate: () => b.textContent = Math.round(o.v) });
  });

  // hero scroll: keyboard bursts, words drift
  ScrollTrigger.create({
    trigger: '.hero', start: 'top top', end: 'bottom top', scrub: true,
    onUpdate: s => { hero && hero.setProgress(s.progress); },
    onToggle: s => { hero && hero.setVisible(s.isActive || s.progress < 1); },
  });
  gsap.to('.hero__in', { yPercent: -18, opacity: 0, ease: 'none', scrollTrigger: { trigger: '.hero', start: 'top top', end: '70% top', scrub: true } });
  gsap.to('.hero__facts', { opacity: 0, y: -30, ease: 'none', scrollTrigger: { trigger: '.hero', start: '10% top', end: '45% top', scrub: true } });

  // manifesto: words light up one by one
  gsap.to('.manifesto__hi .w', { opacity: 1, stagger: .5, ease: 'none', scrollTrigger: { trigger: '.manifesto', start: 'top 70%', end: 'center 45%', scrub: true } });
  gsap.from('.manifesto__en', { y: 40, opacity: 0, duration: 1.2, ease: 'expo.out', scrollTrigger: { trigger: '.manifesto__en', start: 'top 88%' } });

  const mm = gsap.matchMedia();
  mm.add('(min-width: 768px)', () => {
    // courses: pinned horizontal track
    const track = $('#track');
    const dist = () => Math.max(0, track.scrollWidth - innerWidth);
    gsap.to(track, {
      x: () => -dist(), ease: 'none',
      scrollTrigger: { trigger: '.courses', start: 'top top', end: () => '+=' + dist(), pin: true, scrub: .6, invalidateOnRefresh: true, anticipatePin: 1,
        onUpdate: s => gsap.set('#courseBar', { scaleX: s.progress }) },
    });
    // lab chapters: pinned, photos wipe in
    const photos = $$('.lab__photo'), chaps = $$('.chap'), dots = $$('.lab__dots i');
    let cur = 0;
    const show = i => {
      if (i === cur) return;
      chaps.forEach((c, j) => c.classList.toggle('is-on', j === i));
      dots.forEach((d, j) => d.classList.toggle('is-on', j === i));
      photos.forEach((p, j) => {
        if (j <= i) gsap.to(p, { clipPath: 'inset(0% 0 0% 0)', duration: 1.1, ease: 'expo.inOut', overwrite: true });
        else gsap.to(p, { clipPath: 'inset(0 0 100% 0)', duration: .9, ease: 'expo.inOut', overwrite: true });
      });
      cur = i;
    };
    photos.forEach((p, j) => gsap.set(p, { clipPath: j === 0 ? 'inset(0% 0 0% 0)' : 'inset(0 0 100% 0)', zIndex: j }));
    ScrollTrigger.create({ trigger: '.lab', start: 'top top', end: '+=' + innerHeight * 3, pin: true, scrub: true,
      onUpdate: s => show(Math.min(3, Math.floor(s.progress * 4))) });
    photos.forEach(p => gsap.fromTo(p.querySelector('img'), { scale: 1.18 }, { scale: 1.02, ease: 'none', scrollTrigger: { trigger: '.lab', start: 'top top', end: '+=' + innerHeight * 3, scrub: true } }));

    // docs fan out
    const docs = $$('.doc');
    const fan = [{ x: -62, y: 6, r: -12 }, { x: 0, y: -4, r: 2 }, { x: 62, y: 8, r: 13 }];
    docs.forEach((d, i) => gsap.fromTo(d, { xPercent: -50, yPercent: -50, x: 0, y: 60, rotate: 0, rotateX: 40 },
      { x: () => fan[i].x * (innerWidth > 1200 ? 1.9 : 1.3), y: fan[i].y, rotate: fan[i].r, rotateX: 0, ease: 'power2.out',
        scrollTrigger: { trigger: '.papers', start: 'top 75%', end: 'center 55%', scrub: 1 } }));
    docs.forEach((d, i) => { d.style.zIndex = i === 1 ? 3 : 1; });
  });
  mm.add('(max-width: 767px)', () => {
    const docs = $$('.doc'); const fan = [{ x: -70, r: -10 }, { x: 0, r: 2 }, { x: 70, r: 11 }];
    docs.forEach((d, i) => { gsap.set(d, { xPercent: -50, yPercent: -50, x: fan[i].x, rotate: fan[i].r }); d.style.zIndex = i === 1 ? 3 : 1; });
    // lab chapters on phone: plain stack, cycle photo as each chapter enters
    const photos = $$('.lab__photo'); const chaps = $$('.chap');
    chaps.forEach(c => { c.style.position = 'relative'; c.classList.add('is-on'); c.style.marginBottom = '40px'; });
    $('.lab__chapters').style.minHeight = '0';
    $('.lab__dots').style.display = 'none';
    photos.forEach((p, j) => gsap.set(p, { clipPath: j === 0 ? 'inset(0% 0 0% 0)' : 'inset(0 0 100% 0)' }));
  });

  // story photo + timeline line
  gsap.fromTo('.story__photo img', { scale: 1.22 }, { scale: 1.02, ease: 'none', scrollTrigger: { trigger: '.story__photo', start: 'top bottom', end: 'bottom top', scrub: true } });
  gsap.to('#tlLine', { scaleX: 1, ease: 'none', scrollTrigger: { trigger: '#timeline', start: 'top 85%', end: 'top 45%', scrub: true } });
  gsap.from('.timeline li', { y: 40, opacity: 0, stagger: .12, duration: 1, ease: 'expo.out', scrollTrigger: { trigger: '#timeline', start: 'top 85%' } });

  // section heads and blocks rise in
  $$('.courses__head, .story__text, .teachers .h2, .papers__grid > div:first-child, .gallery__head, .admission__left, .form, .visit__text').forEach(el =>
    gsap.from(el, { y: 50, opacity: 0, duration: 1.2, ease: 'expo.out', scrollTrigger: { trigger: el, start: 'top 85%' } }));
  gsap.from('.person', { y: 60, opacity: 0, duration: 1.1, stagger: .08, ease: 'expo.out', scrollTrigger: { trigger: '.people', start: 'top 85%' } });
  gsap.from('.steps li', { x: -30, opacity: 0, duration: 1, stagger: .1, ease: 'expo.out', scrollTrigger: { trigger: '.steps', start: 'top 85%' } });
  gsap.from('.foot__big span', { yPercent: 60, opacity: 0, duration: 1.4, stagger: .07, ease: 'expo.out', scrollTrigger: { trigger: '.foot', start: 'top 85%' } });

  // magnetic primary buttons
  if (matchMedia('(hover: hover)').matches) $$('.btn--primary, .btn--ghost').forEach(b => {
    b.addEventListener('pointermove', e => { const r = b.getBoundingClientRect(); gsap.to(b, { x: (e.clientX - r.left - r.width / 2) * .18, y: (e.clientY - r.top - r.height / 2) * .3, duration: .4, ease: 'power3.out' }); });
    b.addEventListener('pointerleave', () => gsap.to(b, { x: 0, y: 0, duration: .6, ease: 'elastic.out(1,.5)' }));
  });

  addEventListener('load', () => ScrollTrigger.refresh());
  document.fonts && document.fonts.ready.then(() => ScrollTrigger.refresh());
}

/* ---------- run ---------- */
navUi(); form(); lightbox(); lazyMap(); marquee();
const heroP = startHero();
boot().then(() => whenReady(() => { motion(); document.body.classList.remove('is-loading'); }));
window.__ready = heroP;
