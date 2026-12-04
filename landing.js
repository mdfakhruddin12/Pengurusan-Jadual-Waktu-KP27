/* =========================================================================
 * Halaman log masuk / daftar — Jadual KP2027 Pendidikan Khas
 * Aliran: log masuk / daftar (e-mel + kata laluan atau Google)
 *   -> sahkan e-mel -> daftar sekolah baharu (Pentadbir) atau sertai sekolah (Guru)
 *   -> guru menunggu kelulusan Pentadbir -> buka aplikasi jadual.
 * ========================================================================= */
(function () {
  'use strict';
  const card = document.getElementById('authCard');
  const APP = 'jadual-kp2027-pk.html';
  const F = window.KPFirebase;
  let view = 'login';
  let busy = false;
  let state = {}; // { user, membership, joinInfo }

  const esc = F ? F.esc : (v => String(v));
  const inputCls = 'w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500';
  const btnPri = 'w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-sm font-bold bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-60 cursor-pointer';
  const btnSec = 'w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-sm font-bold bg-white text-slate-700 border border-slate-300 hover:bg-slate-50 cursor-pointer';
  const link = 'text-blue-600 font-semibold hover:underline cursor-pointer';

  function toast(msg, type = 'ok') {
    const t = document.getElementById('toast');
    t.textContent = msg;
    t.className = `fixed bottom-5 left-1/2 -translate-x-1/2 z-50 px-4 py-3 rounded-xl shadow-lg text-sm font-medium ${type === 'err' ? 'bg-rose-600 text-white' : 'bg-slate-900 text-white'}`;
    clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.add('hidden'), 4500);
  }
  const ERR = {
    'auth/invalid-email': 'Alamat e-mel tidak sah.',
    'auth/user-not-found': 'E-mel atau kata laluan salah.',
    'auth/wrong-password': 'E-mel atau kata laluan salah.',
    'auth/invalid-credential': 'E-mel atau kata laluan salah.',
    'auth/invalid-login-credentials': 'E-mel atau kata laluan salah.',
    'auth/email-already-in-use': 'E-mel ini sudah didaftarkan. Sila log masuk.',
    'auth/weak-password': 'Kata laluan terlalu lemah (sekurang-kurangnya 8 aksara).',
    'auth/too-many-requests': 'Terlalu banyak cubaan. Cuba lagi sebentar.',
    'auth/network-request-failed': 'Tiada sambungan internet.',
    'auth/operation-not-allowed': 'Kaedah log masuk ini belum diaktifkan dalam Firebase (Authentication → Sign-in method).',
    'auth/unauthorized-domain': 'Domain ini belum dibenarkan dalam Firebase (Authentication → Settings → Authorized domains).',
    'auth/account-exists-with-different-credential': 'E-mel ini sudah didaftarkan dengan kaedah lain. Log masuk dengan kaedah asal.',
    'permission-denied': 'Tiada kebenaran. Peraturan Firestore mungkin belum dikemas kini.'
  };
  const errMsg = e => ERR[e && e.code] || (e && e.message) || String(e);

  async function run(fn) {
    if (busy) return;
    busy = true; render();
    try { await fn(); } catch (e) { console.warn(e); toast(errMsg(e), 'err'); }
    busy = false; render();
  }

  /* ---------- paparan (dwibahasa: T(bm, en)) ---------- */
  const T = (ms, en) => document.documentElement.getAttribute('data-lang') === 'en' ? en : ms;
  const googleBtn = label => `<button type="button" data-act="google" class="${btnSec}" ${busy ? 'disabled' : ''}>
      <svg class="w-4 h-4" viewBox="0 0 48 48"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 38.2 44 33 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>
      ${label}</button>`;
  const divider = () => `<div class="flex items-center gap-3 my-4 text-xs text-slate-400"><span class="flex-1 h-px bg-slate-200"></span>${T('atau', 'or')}<span class="flex-1 h-px bg-slate-200"></span></div>`;
  const tabs = () => `<div class="grid grid-cols-2 p-1 rounded-xl bg-slate-100 mb-6">
      ${[['login', T('Log Masuk', 'Log in')], ['register', T('Daftar', 'Sign up')]].map(([k, l]) => `<button type="button" data-view="${k}" class="py-2 rounded-lg text-sm font-bold cursor-pointer ${view === k ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-600'}">${l}</button>`).join('')}</div>`;
  const field = (label, html) => `<label class="block space-y-1.5"><span class="text-xs font-semibold text-slate-600">${label}</span>${html}</label>`;
  const userLine = () => state.user ? `<div class="mt-6 pt-4 border-t border-slate-100 text-xs text-slate-500 flex items-center gap-2"><span class="truncate">${T('Log masuk sebagai', 'Signed in as')} <b>${esc(state.user.email)}</b></span><span class="flex-1"></span><button type="button" data-act="signOut" class="${link}">${T('Log keluar', 'Log out')}</button></div>` : '';

  const VIEWS = {
    loading: () => `<div class="flex items-center gap-3 text-sm text-slate-500"><span class="w-4 h-4 rounded-full border-2 border-blue-600 border-t-transparent animate-spin"></span>${T('Memuat…', 'Loading…')}</div>`,
    offline: () => `<h2 class="font-display font-bold text-xl text-slate-900">${T('Mod luar talian', 'Offline mode')}</h2>
      <p class="text-sm text-slate-600 mt-2">${T('Firebase belum dikonfigurasi (firebase-config.js), jadi tiada akaun. Data disimpan dalam pelayar ini sahaja.', 'Firebase is not configured (firebase-config.js), so there are no accounts. Data is saved in this browser only.')}</p>
      <a href="${APP}" class="${btnPri} mt-5">${T('Buka Jadual', 'Open Timetable')}</a>`,
    login: () => `${tabs()}
      <form data-form="login" class="space-y-4">
        ${field(T('E-mel', 'E-mail'), `<input name="email" type="email" autocomplete="email" required class="${inputCls}">`)}
        ${field(T('Kata laluan', 'Password'), `<input name="password" type="password" autocomplete="current-password" required class="${inputCls}">`)}
        <div class="text-right -mt-2"><button type="button" data-view="reset" class="text-xs ${link}">${T('Lupa kata laluan?', 'Forgot password?')}</button></div>
        <button type="submit" class="${btnPri}" ${busy ? 'disabled' : ''}><i data-lucide="log-in" class="w-4 h-4"></i> ${T('Log Masuk', 'Log in')}</button>
      </form>${divider()}${googleBtn(T('Teruskan dengan Google', 'Continue with Google'))}`,
    register: () => `${tabs()}
      <form data-form="register" class="space-y-4">
        ${field(T('Nama penuh', 'Full name'), `<input name="name" autocomplete="name" required maxlength="80" class="${inputCls}">`)}
        ${field(T('E-mel', 'E-mail'), `<input name="email" type="email" autocomplete="email" required class="${inputCls}">`)}
        ${field(T('Kata laluan (sekurang-kurangnya 8 aksara)', 'Password (at least 8 characters)'), `<input name="password" type="password" autocomplete="new-password" minlength="8" required class="${inputCls}">`)}
        ${field(T('Sahkan kata laluan', 'Confirm password'), `<input name="password2" type="password" autocomplete="new-password" minlength="8" required class="${inputCls}">`)}
        <button type="submit" class="${btnPri}" ${busy ? 'disabled' : ''}><i data-lucide="user-plus" class="w-4 h-4"></i> ${T('Daftar Akaun', 'Create account')}</button>
      </form>${divider()}${googleBtn(T('Daftar dengan Google', 'Sign up with Google'))}
      <p class="text-xs text-slate-500 mt-4">${T('Selepas mendaftar, anda boleh mendaftarkan sekolah (GPK Pendidikan Khas) atau menyertai sekolah dengan kod (guru).', 'After signing up you can register a school (Special Education senior assistant) or join a school with a code (teachers).')}</p>`,
    reset: () => `<h2 class="font-display font-bold text-xl text-slate-900">${T('Set semula kata laluan', 'Reset password')}</h2>
      <p class="text-sm text-slate-600 mt-1 mb-5">${T('Kami akan menghantar pautan set semula ke e-mel anda.', 'We will send a reset link to your e-mail.')}</p>
      <form data-form="reset" class="space-y-4">
        ${field(T('E-mel', 'E-mail'), `<input name="email" type="email" autocomplete="email" required class="${inputCls}">`)}
        <button type="submit" class="${btnPri}" ${busy ? 'disabled' : ''}>${T('Hantar Pautan', 'Send link')}</button>
      </form>
      <button type="button" data-view="login" class="mt-4 text-sm ${link}">← ${T('Kembali ke log masuk', 'Back to log in')}</button>`,
    verify: () => `<div class="w-12 h-12 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center mb-4"><i data-lucide="mail-check" class="w-6 h-6"></i></div>
      <h2 class="font-display font-bold text-xl text-slate-900">${T('Sahkan e-mel anda', 'Verify your e-mail')}</h2>
      <p class="text-sm text-slate-600 mt-2">${T('Kami telah menghantar pautan pengesahan ke', 'We sent a verification link to')} <b>${esc(state.user && state.user.email)}</b>. ${T('Buka e-mel tersebut (semak juga folder Spam), klik pautan, kemudian tekan butang di bawah.', 'Open that e-mail (check Spam too), click the link, then press the button below.')}</p>
      <div class="space-y-2 mt-5">
        <button type="button" data-act="checkVerified" class="${btnPri}" ${busy ? 'disabled' : ''}>${T('Saya sudah sahkan', 'I have verified')}</button>
        <button type="button" data-act="resendVerify" class="${btnSec}" ${busy ? 'disabled' : ''}>${T('Hantar semula e-mel', 'Resend e-mail')}</button>
      </div>${userLine()}`,
    onboard: () => `<h2 class="font-display font-bold text-xl text-slate-900">${T('Hampir siap', 'Almost done')}${state.user && state.user.displayName ? ', ' + esc(state.user.displayName) : ''}</h2>
      <p class="text-sm text-slate-600 mt-1 mb-5">${T('Pilih satu:', 'Choose one:')}</p>
      <div class="space-y-4">
        <form data-form="createSchool" class="rounded-xl border border-indigo-200 bg-indigo-50/40 p-4 space-y-3">
          <div class="flex items-center gap-2 font-bold text-slate-900"><i data-lucide="shield-check" class="w-4 h-4 text-indigo-600"></i> ${T('Daftar sekolah baharu', 'Register a new school')}</div>
          <p class="text-xs text-slate-600">${T('Untuk <b>GPK Pendidikan Khas</b>. Anda akan menjadi Pentadbir sekolah ini.', 'For the <b>Special Education senior assistant</b>. You become this school\'s Admin.')}</p>
          ${field(T('Nama sekolah', 'School name'), `<input name="school" required maxlength="120" placeholder="${T('cth.', 'e.g.')} SMK Taman Melati" class="${inputCls}">`)}
          <button type="submit" class="${btnPri}" ${busy ? 'disabled' : ''}>${T('Daftar Sekolah', 'Register School')}</button>
        </form>
        <form data-form="joinSchool" class="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 space-y-3">
          <div class="flex items-center gap-2 font-bold text-slate-900"><i data-lucide="users" class="w-4 h-4 text-emerald-600"></i> ${T('Sertai sekolah', 'Join a school')}</div>
          <p class="text-xs text-slate-600">${T('Untuk <b>guru</b>. Minta kod sekolah daripada GPK Pendidikan Khas.', 'For <b>teachers</b>. Ask the senior assistant for the school code.')}</p>
          ${field(T('Kod sekolah', 'School code'), `<input name="code" required maxlength="8" placeholder="${T('cth.', 'e.g.')} K7Q2MX" class="${inputCls} uppercase tracking-widest font-bold">`)}
          <button type="submit" class="${btnPri} !bg-emerald-600 hover:!bg-emerald-700" ${busy ? 'disabled' : ''}>${T('Mohon Sertai', 'Request to join')}</button>
        </form>
      </div>${userLine()}`,
    pending: () => `<div class="w-12 h-12 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center mb-4"><i data-lucide="hourglass" class="w-6 h-6"></i></div>
      <h2 class="font-display font-bold text-xl text-slate-900">${T('Menunggu kelulusan', 'Waiting for approval')}</h2>
      <p class="text-sm text-slate-600 mt-2">${T('Permohonan anda untuk menyertai', 'Your request to join')} <b>${esc((state.membership && state.membership.schoolName) || T('sekolah ini', 'this school'))}</b> ${T('telah dihantar. GPK Pendidikan Khas perlu meluluskannya di halaman <b>Pasukan</b>.', 'has been sent. The senior assistant must approve it on the <b>Team</b> page.')}</p>
      <div class="space-y-2 mt-5">
        <button type="button" data-act="recheck" class="${btnPri}" ${busy ? 'disabled' : ''}>${T('Semak semula', 'Check again')}</button>
        <button type="button" data-act="cancelJoin" class="${btnSec}" ${busy ? 'disabled' : ''}>${T('Batal permohonan', 'Cancel request')}</button>
      </div>${userLine()}`
  };

  function render() {
    card.innerHTML = VIEWS[view]();
    if (window.lucide) lucide.createIcons({ root: card });
  }
  function go(v) { view = v; render(); }

  /* ---------- logik ---------- */
  const codeChars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const newCode = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), b => codeChars[b % codeChars.length]).join('');
  const actionSettings = () => ({ url: location.href.split('#')[0].split('?')[0] });
  const displayName = () => (state.user.displayName || state.user.email.split('@')[0]).trim();

  /** Tentukan langkah seterusnya untuk pengguna yang sudah log masuk. */
  async function route() {
    const u = state.user;
    if (!u) return go(view === 'register' || view === 'reset' ? view : 'login');
    if (!F.isVerified(u)) return go('verify');
    go('loading');
    let ms = await F.loadMembership(u);
    if (!ms.schoolId && await acceptInvite()) ms = await F.loadMembership(u);
    state.membership = ms;
    if (ms.schoolId && ms.member && ms.member.status === 'active') { location.replace(APP); return; }
    if (ms.schoolId && ms.member && ms.member.status === 'pending') {
      ms.schoolName = ms.member.schoolName || '';
      return go('pending');
    }
    go('onboard');
  }

  /** Jemputan e-mel daripada Pentadbir: terus menyertai sekolah sebagai ahli aktif. */
  async function acceptInvite() {
    const db = firebase.firestore(), u = state.user;
    const ref = db.doc(`invites/${u.email.toLowerCase()}`);
    let inv;
    try { inv = await ref.get(); } catch (e) { return false; }
    if (!inv.exists) return false;
    const { schoolId, schoolName, role, ppki } = inv.data();
    const now = firebase.firestore.FieldValue.serverTimestamp();
    const b = db.batch();
    b.set(db.doc(`schools/${schoolId}/members/${u.uid}`), {
      uid: u.uid, email: u.email, name: displayName(), role, status: 'active',
      ppki: !!ppki, pembuatJadual: false, guruRelief: false, teacherName: '', schoolName: schoolName || '', joinedAt: now
    });
    b.set(db.doc(`users/${u.uid}`), { schoolId, name: displayName(), email: u.email, updatedAt: now });
    b.delete(ref);
    try { await b.commit(); return true; } catch (e) { console.warn('invite:', e); return false; }
  }

  async function createSchool(name) {
    const db = firebase.firestore(), u = state.user;
    const ref = db.collection('schools').doc();
    const now = firebase.firestore.FieldValue.serverTimestamp();
    let lastErr = null;
    for (let i = 0; i < 4; i++) {
      const code = newCode();
      const b = db.batch();
      b.set(ref, { name, ownerUid: u.uid, code, createdAt: now });
      b.set(db.doc(`schools/${ref.id}/members/${u.uid}`), {
        uid: u.uid, email: u.email, name: displayName(), role: 'pentadbir', status: 'active',
        ppki: false, pembuatJadual: false, guruRelief: false, teacherName: '', joinedAt: now
      });
      b.set(db.doc(`joinCodes/${code}`), { schoolId: ref.id, schoolName: name });
      b.set(db.doc(`users/${u.uid}`), { schoolId: ref.id, name: displayName(), email: u.email, updatedAt: now });
      try { await b.commit(); lastErr = null; break; } catch (e) { lastErr = e; } // kod bertembung -> cuba kod lain
    }
    if (lastErr) throw lastErr;
    // Pindahkan data lama (sebelum sistem akaun) jika akaun ini dibenarkan membacanya
    try {
      const old = await db.doc(window.CLOUD_DOC_PATH || 'jadual/kp2027').get();
      if (old.exists && typeof old.get('data') === 'string') {
        await db.doc(`schools/${ref.id}/data/main`).set({ data: old.get('data'), updatedAt: now, updatedBy: u.email });
      }
    } catch (e) { /* tiada data lama / tiada kebenaran */ }
  }

  async function joinSchool(code) {
    const db = firebase.firestore(), u = state.user;
    const jc = await db.doc(`joinCodes/${code}`).get();
    if (!jc.exists) throw new Error('Kod sekolah tidak dijumpai. Semak semula dengan GPK Pendidikan Khas.');
    const { schoolId, schoolName } = jc.data();
    const now = firebase.firestore.FieldValue.serverTimestamp();
    const b = db.batch();
    b.set(db.doc(`schools/${schoolId}/members/${u.uid}`), {
      uid: u.uid, email: u.email, name: displayName(), role: 'guru', status: 'pending',
      ppki: false, pembuatJadual: false, guruRelief: false, teacherName: '', schoolName: schoolName || '', joinedAt: now
    });
    b.set(db.doc(`users/${u.uid}`), { schoolId, name: displayName(), email: u.email, updatedAt: now });
    await b.commit();
  }

  async function google() {
    const provider = new firebase.auth.GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    try { await firebase.auth().signInWithPopup(provider); }
    catch (e) {
      if (e && (e.code === 'auth/popup-blocked' || e.code === 'auth/operation-not-supported-in-this-environment')) return firebase.auth().signInWithRedirect(provider);
      if (e && (e.code === 'auth/popup-closed-by-user' || e.code === 'auth/cancelled-popup-request')) return;
      throw e;
    }
  }

  async function afterSignIn() {
    state.user = firebase.auth().currentUser;
    if (state.user) await route();
  }

  const SUBMIT = {
    login: f => run(async () => { await firebase.auth().signInWithEmailAndPassword(f.email.value.trim(), f.password.value); await afterSignIn(); }),
    register: f => {
      if (f.password.value !== f.password2.value) return toast('Kata laluan tidak sepadan.', 'err');
      const name = f.name.value.trim();
      run(async () => {
        const cred = await firebase.auth().createUserWithEmailAndPassword(f.email.value.trim(), f.password.value);
        await cred.user.updateProfile({ displayName: name });
        await cred.user.sendEmailVerification(actionSettings()).catch(() => cred.user.sendEmailVerification());
        state.user = firebase.auth().currentUser;
        go('verify');
      });
    },
    reset: f => run(async () => {
      await firebase.auth().sendPasswordResetEmail(f.email.value.trim(), actionSettings()).catch(e => { if (e.code !== 'auth/user-not-found') throw e; });
      toast('Jika e-mel ini berdaftar, pautan set semula telah dihantar.');
      view = 'login';
    }),
    createSchool: f => run(async () => { await createSchool(f.school.value.trim()); toast('Sekolah didaftarkan. Membuka jadual…'); await route(); }),
    joinSchool: f => run(async () => { await joinSchool(f.code.value.trim().toUpperCase()); await route(); })
  };
  const ACT = {
    google: () => run(async () => { await google(); await afterSignIn(); }),
    signOut: () => run(() => firebase.auth().signOut()),
    resendVerify: () => run(async () => { await state.user.sendEmailVerification(actionSettings()).catch(() => state.user.sendEmailVerification()); toast('E-mel pengesahan dihantar semula.'); }),
    checkVerified: () => run(async () => {
      await state.user.reload();
      state.user = firebase.auth().currentUser;
      if (!F.isVerified(state.user)) return toast('E-mel belum disahkan. Klik pautan dalam e-mel dahulu.', 'err');
      await state.user.getIdToken(true); // token baharu dengan email_verified = true
      await route();
    }),
    recheck: () => run(route),
    cancelJoin: () => run(async () => {
      const db = firebase.firestore(), u = state.user, sid = state.membership.schoolId;
      await db.doc(`schools/${sid}/members/${u.uid}`).delete();
      await db.doc(`users/${u.uid}`).delete();
      toast('Permohonan dibatalkan.');
      await route();
    })
  };

  card.addEventListener('click', e => {
    const v = e.target.closest('[data-view]');
    if (v) return go(v.dataset.view);
    const a = e.target.closest('[data-act]');
    if (a && ACT[a.dataset.act]) ACT[a.dataset.act]();
  });
  // Butang "Log Masuk" / "Daftar" di header dan bahagian lain halaman
  document.addEventListener('kp:goto', e => { if (!state.user && !busy && (view === 'login' || view === 'register' || view === 'reset')) go(e.detail); });
  document.addEventListener('kp:lang', () => render());
  card.addEventListener('submit', e => {
    const f = e.target.closest('form[data-form]');
    if (!f) return;
    e.preventDefault();
    SUBMIT[f.dataset.form](f.elements);
  });

  /* ---------- mula ---------- */
  if (window.lucide) lucide.createIcons();
  if (!F) { view = 'offline'; render(); return; }
  view = 'loading'; render();
  F.ready.then(fb => {
    fb.auth().getRedirectResult().catch(e => toast(errMsg(e), 'err'));
    fb.auth().onAuthStateChanged(u => {
      state.user = u;
      if (!u) { if (view !== 'register' && view !== 'reset') view = 'login'; busy = false; render(); return; }
      if (busy) return; // run() akan memanggil route() / render selepas selesai
      route().catch(e => { toast(errMsg(e), 'err'); go('onboard'); });
    });
  }).catch(() => { card.innerHTML = '<p class="text-sm text-rose-600">Tidak dapat menyambung ke pelayan. Semak sambungan internet dan muat semula halaman.</p>'; });
})();
