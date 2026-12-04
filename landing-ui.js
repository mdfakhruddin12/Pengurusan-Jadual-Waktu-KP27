/* =========================================================================
 * Interaksi halaman utama: bahasa & tema, header melekit, menu telefon,
 * kata berputar, karusel skrin, tab langkah automatik, butang ke atas.
 * Semua animasi dimatikan jika pengguna memilih "kurangkan gerakan".
 * ========================================================================= */
(function () {
  'use strict';
  const d = document.documentElement;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const lang = () => d.getAttribute('data-lang') === 'en' ? 'en' : 'ms';

  /* ---------- bahasa & tema ---------- */
  function syncToggles() {
    document.querySelectorAll('[data-set-lang]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.setLang === lang())));
    document.title = lang() === 'en'
      ? 'Jadual KP2027 Special Education · Timetable, Relief & Leave for SEN Teachers'
      : 'Jadual KP2027 Pendidikan Khas · Jadual, Relief & Cuti Guru PPKI';
  }
  function setLang(l) {
    d.setAttribute('data-lang', l); d.lang = l;
    try { localStorage.setItem('kp2027_lang', l); } catch (e) { /* abaikan */ }
    syncToggles();
    document.dispatchEvent(new CustomEvent('kp:lang', { detail: l }));
  }
  function toggleTheme() {
    const t = d.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    d.setAttribute('data-theme', t); d.classList.toggle('dark', t === 'dark');
    try { localStorage.setItem('kp2027_theme', t); } catch (e) { /* abaikan */ }
  }
  document.addEventListener('click', e => {
    const l = e.target.closest('[data-set-lang]');
    if (l) return setLang(l.dataset.setLang);
    if (e.target.closest('[data-toggle-theme]')) return toggleTheme();
    const g = e.target.closest('[data-goto]');
    if (g) {
      document.getElementById('authCard').scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
      document.dispatchEvent(new CustomEvent('kp:goto', { detail: g.dataset.goto }));
      closeMenu();
    }
  });
  syncToggles();

  /* ---------- header & menu telefon ---------- */
  const header = document.getElementById('siteHeader');
  const navBtn = document.getElementById('navToggle'), mnav = document.getElementById('mobileNav');
  function closeMenu() { mnav.classList.add('hidden'); navBtn.setAttribute('aria-expanded', 'false'); }
  navBtn.addEventListener('click', () => {
    const open = mnav.classList.toggle('hidden') === false;
    navBtn.setAttribute('aria-expanded', String(open));
  });
  mnav.addEventListener('click', e => { if (e.target.closest('a')) closeMenu(); });

  /* ---------- butang ke atas + cincin kemajuan ---------- */
  const top = document.getElementById('toTop'), bar = top.querySelector('.bar');
  function onScroll() {
    const y = scrollY, max = d.scrollHeight - innerHeight;
    header.classList.toggle('scrolled', y > 8);
    top.classList.toggle('show', y > 600);
    bar.style.strokeDashoffset = String(100 - (max > 0 ? Math.min(100, y / max * 100) : 0));
  }
  addEventListener('scroll', onScroll, { passive: true }); onScroll();
  top.addEventListener('click', e => { e.preventDefault(); scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' }); });

  /* ---------- kata berputar ---------- */
  const rot = document.querySelector('.rotator');
  if (rot) {
    let i = 0;
    const words = () => rot.getAttribute('data-words-' + lang()).split('|');
    const word = () => rot.querySelector('.rot-word');
    const fit = () => { rot.style.width = word().offsetWidth + 'px'; };
    const show = (w, animate) => {
      const old = word();
      if (!animate) { old.textContent = w; fit(); return; }
      const nw = document.createElement('span');
      nw.className = 'rot-word in'; nw.textContent = w;
      nw.style.position = 'absolute'; nw.style.left = '0';
      rot.appendChild(nw);
      rot.style.width = nw.offsetWidth + 'px';
      requestAnimationFrame(() => { old.classList.add('out'); nw.classList.remove('in'); });
      setTimeout(() => { old.remove(); nw.style.position = ''; }, 460);
    };
    show(words()[0], false);
    document.addEventListener('kp:lang', () => { i = 0; show(words()[0], false); });
    addEventListener('resize', fit);
    if (document.fonts) document.fonts.ready.then(fit);
    if (!reduce) setInterval(() => { if (document.hidden) return; i = (i + 1) % words().length; show(words()[i], true); }, 2400);
  }

  /* ---------- karusel skrin ---------- */
  const shots = [...document.querySelectorAll('#shotStack .shot')];
  const shotTabs = [...document.querySelectorAll('#shotTabs .shot-tab')];
  if (shots.length) {
    let cur = 0, paused = false;
    const showShot = n => {
      cur = n;
      shots.forEach((s, k) => s.setAttribute('data-pos', String((k - n + shots.length) % shots.length)));
      shotTabs.forEach((t, k) => t.setAttribute('aria-selected', String(k === n)));
    };
    showShot(0);
    shotTabs.forEach((t, k) => t.addEventListener('click', () => { showShot(k); paused = true; }));
    const stack = document.getElementById('shotStack');
    stack.addEventListener('mouseenter', () => { paused = true; });
    stack.addEventListener('mouseleave', () => { paused = false; });
    stack.addEventListener('click', () => showShot((cur + 1) % shots.length));
    if (!reduce) setInterval(() => { if (!paused && !document.hidden) showShot((cur + 1) % shots.length); }, 4500);
  }

  /* ---------- tab langkah automatik (7 s setiap satu, berhenti apabila diklik) ---------- */
  document.querySelectorAll('[data-how]').forEach(root => {
    const tabs = [...root.querySelectorAll('.how-tab')], panels = [...root.querySelectorAll('.how-panel')];
    const DUR = 7000; let i = 0, timer = null, stopped = reduce;
    root.style.setProperty('--how-dur', DUR + 'ms');
    function show(n) {
      i = n;
      tabs.forEach((t, k) => {
        const on = k === n;
        t.classList.toggle('on', on); t.classList.remove('run');
        t.setAttribute('aria-selected', String(on));
        if (on && !stopped) { void t.offsetWidth; t.classList.add('run'); }
      });
      panels.forEach((p, k) => p.classList.toggle('on', k === n));
      clearTimeout(timer);
      if (!stopped) timer = setTimeout(() => show((i + 1) % tabs.length), DUR);
    }
    tabs.forEach((t, k) => t.addEventListener('click', () => { stopped = true; show(k); }));
    // Mula hanya apabila bahagian kelihatan
    if ('IntersectionObserver' in window && !stopped) {
      show(0); clearTimeout(timer); tabs[0].classList.remove('run');
      const io = new IntersectionObserver(es => { if (es[0].isIntersecting) { io.disconnect(); if (!stopped) show(i); } }, { threshold: .35 });
      io.observe(root);
    } else show(0);
  });

  if (window.lucide) lucide.createIcons();
})();
