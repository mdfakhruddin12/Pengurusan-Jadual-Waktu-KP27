/* =========================================================================
 * Ulasan pengguna — Jadual KP2027
 *   Halaman utama (index.html): papar purata bintang + senarai ulasan awam.
 *   Aplikasi (jadual-kp2027-pk.html): butang "Ulasan" dalam pil status;
 *     ahli sekolah yang aktif menulis / mengubah / memadam ulasan sendiri.
 *     Pautan jadual-kp2027-pk.html#ulasan membuka borang terus.
 * Data: reviews/{uid} -> { uid, name, role, schoolId, schoolName, rating 1-5,
 *   text, hidden, createdAt, updatedAt }. Sembunyikan ulasan yang tidak sesuai
 *   dengan menetapkan hidden = true dalam Firebase Console.
 * ========================================================================= */
(function () {
  'use strict';
  const F = window.KPFirebase;
  if (!F) return;
  const d = document.documentElement;
  const T = (ms, en) => d.getAttribute('data-lang') === 'en' ? en : ms;
  const esc = F.esc;
  const stars = n => `<span class="stars" aria-label="${n}/5">${[1, 2, 3, 4, 5].map(i => `<span class="${i <= Math.round(n) ? '' : 'off'}">★</span>`).join('')}</span>`;
  const initials = name => String(name || '?').split(/\s+/).filter(w => w && !/^(en|pn|cik|tn|dr|hj|hjh|puan|encik)\.?$/i.test(w)).slice(0, 2).map(w => w[0]).join('').toUpperCase() || '?';

  /* ===================== Halaman utama: senarai awam ===================== */
  const list = document.getElementById('reviewsList');
  if (list) {
    let all = null, showAll = false;
    const summary = document.getElementById('reviewsSummary');
    const hero = document.getElementById('heroRating');
    function render() {
      if (all === null) return;
      if (!all.length) {
        summary.innerHTML = '';
        hero.classList.add('hidden'); hero.classList.remove('inline-flex');
        list.innerHTML = `<div class="sm:col-span-2 lg:col-span-3 rv items-center text-center py-10">
          <span class="w-12 h-12 rounded-2xl bg-amber-50 text-amber-600 inline-flex items-center justify-center"><i data-lucide="message-square-heart" class="w-6 h-6"></i></span>
          <b class="text-slate-900">${T('Belum ada ulasan.', 'No reviews yet.')}</b>
          <span class="text-sm text-slate-500 max-w-md">${T('Sudah menggunakan Jadual KP2027 di sekolah anda? Log masuk dan jadilah guru pertama yang berkongsi pengalaman.', 'Already using Jadual KP2027 at your school? Log in and be the first teacher to share your experience.')}</span></div>`;
      } else {
        const avg = all.reduce((a, r) => a + r.rating, 0) / all.length;
        const avgTxt = avg.toFixed(1);
        const count = all.length;
        const dist = [5, 4, 3, 2, 1].map(s => [s, all.filter(r => r.rating === s).length]);
        summary.innerHTML = `<div class="rv sm:flex-row sm:items-center gap-6">
          <div class="text-center sm:text-left shrink-0"><div class="font-display font-extrabold text-4xl text-slate-900">${avgTxt}</div>${stars(avg)}
            <div class="text-xs text-slate-500 mt-1">${count} ${T('ulasan', count === 1 ? 'review' : 'reviews')}</div></div>
          <div class="flex-1 space-y-1">${dist.map(([s, n]) => `<div class="flex items-center gap-2 text-xs text-slate-500"><span class="w-6">${s}★</span>
            <span class="flex-1 h-2 rounded-full bg-slate-100 overflow-hidden"><span class="block h-full bg-amber-400" style="width:${count ? n / count * 100 : 0}%"></span></span><span class="w-6 text-right">${n}</span></div>`).join('')}</div></div>`;
        hero.innerHTML = `${stars(avg)}<span>${avgTxt} · ${count} ${T('ulasan guru', count === 1 ? 'teacher review' : 'teacher reviews')}</span>`;
        hero.classList.remove('hidden'); hero.classList.add('inline-flex');
        const shown = showAll ? all : all.slice(0, 6);
        list.innerHTML = shown.map(r => `<figure class="rv">
            ${stars(r.rating)}
            <p>${esc(r.text)}</p>
            <figcaption class="who"><span class="av">${esc(initials(r.name))}</span><span class="min-w-0"><b class="block text-slate-900 truncate">${esc(r.name)}</b>
              <span class="block text-slate-500 truncate">${esc([r.role, r.schoolName].filter(Boolean).join(' · '))}</span></span></figcaption></figure>`).join('')
          + (all.length > 6 && !showAll ? `<div class="sm:col-span-2 lg:col-span-3 text-center"><button type="button" id="rvMore" class="px-4 py-2 rounded-xl text-sm font-bold bg-white border border-slate-200 text-slate-700 hover:border-blue-300 cursor-pointer">${T('Lihat semua', 'Show all')} (${all.length})</button></div>` : '');
        const more = document.getElementById('rvMore');
        if (more) more.addEventListener('click', () => { showAll = true; render(); });
      }
      if (window.lucide) lucide.createIcons({ root: list });
    }
    F.ready.then(fb => fb.firestore().collection('reviews').where('hidden', '==', false).limit(100).get())
      .then(snap => {
        const ts = r => (r.createdAt && r.createdAt.toMillis ? r.createdAt.toMillis() : 0);
        all = snap.docs.map(x => x.data()).filter(r => r.rating >= 1 && r.rating <= 5 && r.text)
          .sort((a, b) => (b.rating - a.rating) || (ts(b) - ts(a)));
        render();
      })
      .catch(e => { console.warn('ulasan:', e); all = []; render(); });
    document.addEventListener('kp:lang', render);
    return;
  }

  /* ===================== Aplikasi: tulis ulasan sendiri ===================== */
  const KP = () => window.KP;
  let mine = null, rating = 0;
  const ready = () => KP() && KP().user && KP().member && KP().school && document.getElementById('cloudStatusMore');

  function addButton() {
    const more = document.getElementById('cloudStatusMore');
    if (document.getElementById('cloudBtnReview')) return;
    const b = document.createElement('button');
    b.id = 'cloudBtnReview'; b.type = 'button';
    b.className = 'font-bold text-slate-500 hover:text-amber-600 cursor-pointer shrink-0';
    b.textContent = 'Ulasan';
    b.addEventListener('click', openModal);
    const guide = more.querySelector('a[href="panduan.html"]');
    more.insertBefore(b, guide || more.lastElementChild);
  }

  function modalHtml() {
    const k = KP();
    const r = mine || {};
    return `<div class="bg-white rounded-2xl shadow-xl w-full max-w-md p-6 relative" role="dialog" aria-modal="true" aria-labelledby="rvTitle">
      <button type="button" data-rv="close" class="absolute top-3 right-3 w-8 h-8 rounded-lg hover:bg-slate-100 flex items-center justify-center cursor-pointer" title="Tutup"><i data-lucide="x" class="w-4 h-4"></i></button>
      <h2 id="rvTitle" class="font-display font-extrabold text-lg text-slate-900">${mine ? 'Ubah ulasan anda' : 'Tulis ulasan'}</h2>
      <p class="text-xs text-slate-500 mt-1">Ulasan anda dipaparkan di halaman utama Jadual KP2027 untuk dilihat oleh guru lain.</p>
      <form id="rvForm" class="mt-4 space-y-4">
        <div><div class="text-xs font-semibold text-slate-600 mb-1.5">Penilaian</div>
          <div class="flex gap-1" id="rvStars">${[1, 2, 3, 4, 5].map(i => `<button type="button" data-star="${i}" class="text-3xl leading-none cursor-pointer text-slate-300 hover:scale-110 transition" aria-label="${i} bintang">★</button>`).join('')}</div></div>
        <label class="block space-y-1.5"><span class="text-xs font-semibold text-slate-600">Ulasan (10–600 aksara)</span>
          <textarea name="text" rows="4" minlength="10" maxlength="600" required class="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" placeholder="cth. Agihan relief setiap pagi kini siap dalam lima minit.">${esc(r.text || '')}</textarea></label>
        <label class="block space-y-1.5"><span class="text-xs font-semibold text-slate-600">Nama dipaparkan</span>
          <input name="name" required minlength="2" maxlength="60" value="${esc(r.name || (k.member && k.member.name) || '')}" class="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"></label>
        <label class="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" name="showSchool" ${!mine || r.schoolName ? 'checked' : ''} class="w-4 h-4 accent-blue-600"> Papar nama sekolah (${esc(k.school.name || '')})</label>
        <div class="flex items-center gap-2 pt-1">
          ${mine ? '<button type="button" data-rv="delete" class="px-3 py-2.5 rounded-xl text-sm font-bold text-rose-600 hover:bg-rose-50 cursor-pointer">Padam</button>' : ''}
          <span class="flex-1"></span>
          <button type="button" data-rv="close" class="px-4 py-2.5 rounded-xl text-sm font-bold bg-white text-slate-700 border border-slate-300 hover:bg-slate-50 cursor-pointer">Batal</button>
          <button type="submit" class="px-4 py-2.5 rounded-xl text-sm font-bold bg-blue-600 text-white hover:bg-blue-700 cursor-pointer disabled:opacity-60">Hantar</button>
        </div>
      </form></div>`;
  }
  function paintStars() {
    document.querySelectorAll('#rvStars [data-star]').forEach(b => {
      const on = +b.dataset.star <= rating;
      b.classList.toggle('text-amber-400', on); b.classList.toggle('text-slate-300', !on);
    });
  }
  function closeModal() {
    const m = document.getElementById('rvModal');
    if (m) m.remove();
    if (location.hash === '#ulasan') history.replaceState(null, '', location.pathname + location.search);
  }
  const toast = (msg, err) => {
    if (KP() && KP().notify && !err) return KP().notify(msg);
    alert(msg);
  };

  async function openModal() {
    const k = KP(), db = firebase.firestore();
    try { const s = await db.doc(`reviews/${k.user.uid}`).get(); mine = s.exists ? s.data() : null; } catch (e) { mine = null; }
    rating = mine ? mine.rating : 0;
    closeModal();
    const m = document.createElement('div');
    m.id = 'rvModal';
    m.className = 'fixed inset-0 z-[80] bg-slate-900/50 flex items-center justify-center p-4';
    m.innerHTML = modalHtml();
    document.body.appendChild(m);
    if (window.lucide) lucide.createIcons({ root: m });
    paintStars();
    m.addEventListener('click', async e => {
      if (e.target === m || e.target.closest('[data-rv="close"]')) return closeModal();
      const s = e.target.closest('[data-star]');
      if (s) { rating = +s.dataset.star; return paintStars(); }
      if (e.target.closest('[data-rv="delete"]')) {
        if (!confirm('Padam ulasan anda? Tindakan ini tidak boleh dibatalkan.')) return;
        try { await db.doc(`reviews/${k.user.uid}`).delete(); mine = null; closeModal(); toast('Ulasan anda telah dipadam.'); }
        catch (err) { console.warn(err); toast('Gagal memadam ulasan: ' + (err.code === 'permission-denied' ? 'tiada kebenaran (peraturan Firestore belum dikemas kini?).' : err.message), true); }
      }
    });
    m.querySelector('#rvForm').addEventListener('submit', async e => {
      e.preventDefault();
      const f = e.target;
      if (!rating) return toast('Sila pilih bilangan bintang.', true);
      const text = f.text.value.trim(), name = f.name.value.trim();
      if (text.length < 10) return toast('Ulasan terlalu pendek (sekurang-kurangnya 10 aksara).', true);
      if (name.length < 2) return toast('Sila isi nama dipaparkan.', true);
      const now = firebase.firestore.FieldValue.serverTimestamp();
      const doc = {
        uid: k.user.uid, name, role: String(k.roleLabel || 'Guru').slice(0, 60),
        schoolId: k.schoolId, schoolName: f.showSchool.checked ? String(k.school.name || '').slice(0, 120) : '',
        rating, text, hidden: mine ? !!mine.hidden : false,
        createdAt: mine && mine.createdAt ? mine.createdAt : now, updatedAt: now
      };
      const btn = f.querySelector('[type="submit"]'); btn.disabled = true;
      try {
        await db.doc(`reviews/${k.user.uid}`).set(doc);
        closeModal();
        toast('Terima kasih! Ulasan anda telah disimpan.');
      } catch (err) {
        console.warn(err); btn.disabled = false;
        toast('Gagal menyimpan ulasan: ' + (err.code === 'permission-denied' ? 'tiada kebenaran (peraturan Firestore belum dikemas kini?).' : err.message), true);
      }
    });
  }

  const wait = setInterval(() => {
    if (!ready()) return;
    clearInterval(wait);
    addButton();
    if (location.hash === '#ulasan') openModal();
  }, 400);
})();
