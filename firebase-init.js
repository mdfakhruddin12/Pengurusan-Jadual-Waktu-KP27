/* =========================================================================
 * Pemuat Firebase bersama (halaman log masuk & aplikasi jadual)
 * window.KPFirebase.ready -> Promise yang selesai apabila SDK dimuat & dimulakan.
 * Jika FIREBASE_CONFIG kosong, window.KPFirebase = null (mod luar talian).
 * ========================================================================= */
(function () {
  'use strict';
  const SDK = 'https://www.gstatic.com/firebasejs/10.12.2/';
  const cfg = window.FIREBASE_CONFIG;
  if (!cfg || !cfg.apiKey || !cfg.projectId) { window.KPFirebase = null; return; }

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src; s.onload = resolve; s.onerror = () => reject(new Error('Gagal memuat ' + src));
      document.head.appendChild(s);
    });
  }

  const ready = (async () => {
    await loadScript(SDK + 'firebase-app-compat.js');
    await loadScript(SDK + 'firebase-auth-compat.js');
    await loadScript(SDK + 'firebase-firestore-compat.js');
    if (!firebase.apps.length) firebase.initializeApp(cfg);
    return firebase;
  })();

  const ROLE_LABEL = { pentadbir: 'Pentadbir (GPK Pendidikan Khas)', guru: 'Guru' };
  const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  /** Akaun e-mel perlu disahkan; Google sentiasa disahkan. */
  const isVerified = u => !!u && (u.emailVerified || u.providerData.some(p => p.providerId === 'google.com'));

  /** Profil + keahlian pengguna semasa: { profile, schoolId, member } */
  async function loadMembership(user) {
    const db = firebase.firestore();
    const prof = await db.doc(`users/${user.uid}`).get();
    const schoolId = prof.exists ? prof.get('schoolId') : null;
    if (!schoolId) return { profile: prof.exists ? prof.data() : null, schoolId: null, member: null };
    const m = await db.doc(`schools/${schoolId}/members/${user.uid}`).get();
    return { profile: prof.data(), schoolId, member: m.exists ? m.data() : null };
  }

  window.KPFirebase = { ready, ROLE_LABEL, esc, isVerified, loadMembership };
})();
