/* =========================================================================
 * SEGERAK AWAN (Firebase) — Jadual KP2027 Pendidikan Khas
 * -------------------------------------------------------------------------
 * - Jika window.FIREBASE_CONFIG kosong: aplikasi berfungsi seperti biasa
 *   (data disimpan dalam pelayar sahaja).
 * - Jika diisi: pengguna perlu log masuk dengan Google. Semua data dikongsi
 *   secara langsung (live) antara semua pengguna yang dibenarkan.
 * - Siapa yang dibenarkan ditentukan oleh firestore.rules (senarai e-mel).
 * - Pilihan aliran (Rendah / Sederhana) kekal peribadi bagi setiap pengguna.
 * ========================================================================= */
(function () {
  'use strict';

  const SDK = 'https://www.gstatic.com/firebasejs/10.12.2/';
  const cfg = window.FIREBASE_CONFIG;
  const docPath = window.CLOUD_DOC_PATH || 'jadual/kp2027';
  if (!cfg || !cfg.apiKey || !cfg.projectId) return; // mod luar talian

  let db = null;
  let docRef = null;
  let user = null;
  let unsubscribe = null;
  let lastSyncedJson = null;   // salinan terakhir yang sama dengan awan
  let saveTimer = null;
  let ready = false;           // true selepas snapshot pertama diterima

  /* ---------- Utiliti ---------- */
  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src; s.onload = resolve; s.onerror = () => reject(new Error('Gagal memuat ' + src));
      document.head.appendChild(s);
    });
  }
  // Data untuk awan: tanpa pilihan aliran (peribadi setiap pengguna)
  function cloudJson() {
    return JSON.stringify(Object.assign({}, appData, { selectedStream: null }));
  }
  function esc(v) {
    return String(v || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  /* ---------- UI: skrin log masuk & status ---------- */
  function buildUi() {
    const gate = document.createElement('div');
    gate.id = 'cloudGate';
    gate.className = 'fixed inset-0 z-[90] bg-slate-900/80 flex items-center justify-center p-4';
    gate.innerHTML = `
      <div class="bg-white rounded-2xl shadow-xl max-w-sm w-full p-6 text-center">
        <div class="w-12 h-12 mx-auto rounded-2xl bg-blue-600 text-white flex items-center justify-center mb-3">
          <i data-lucide="cloud" class="w-6 h-6"></i>
        </div>
        <h2 class="font-display font-extrabold text-lg text-slate-900">Jadual KP2027 Pendidikan Khas</h2>
        <p id="cloudGateMsg" class="text-xs text-slate-600 mt-2 leading-relaxed">Sedang menyambung…</p>
        <button id="cloudBtnSignIn" type="button" class="hidden mt-4 w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-sm font-bold bg-blue-600 text-white hover:bg-blue-700 cursor-pointer">
          <i data-lucide="log-in" class="w-4 h-4"></i> Log masuk dengan Google
        </button>
        <button id="cloudBtnSignOutGate" type="button" class="hidden mt-2 w-full px-4 py-2 rounded-xl text-xs font-bold bg-slate-100 text-slate-700 hover:bg-slate-200 cursor-pointer">
          Log keluar &amp; guna akaun lain
        </button>
      </div>`;
    document.body.appendChild(gate);

    const pill = document.createElement('div');
    pill.id = 'cloudStatus';
    pill.className = 'hidden fixed bottom-4 left-4 z-[65] items-center gap-2 px-3 py-1.5 rounded-full bg-white border border-slate-200 shadow-md text-[11px] text-slate-600';
    pill.innerHTML = `
      <span id="cloudStatusDot" class="w-2 h-2 rounded-full bg-slate-400"></span>
      <span id="cloudStatusText">Menyambung…</span>
      <span id="cloudStatusUser" class="hidden sm:inline text-slate-400"></span>
      <button id="cloudBtnSignOut" type="button" class="font-bold text-slate-500 hover:text-rose-600 cursor-pointer">Log keluar</button>`;
    document.body.appendChild(pill);

    document.getElementById('cloudBtnSignIn').addEventListener('click', signIn);
    document.getElementById('cloudBtnSignOutGate').addEventListener('click', () => firebase.auth().signOut());
    document.getElementById('cloudBtnSignOut').addEventListener('click', () => firebase.auth().signOut());
    if (window.lucide) lucide.createIcons({ root: gate });
  }
  function showGate(msg, { signIn = false, signOut = false } = {}) {
    document.getElementById('cloudGate').classList.remove('hidden');
    document.getElementById('cloudGateMsg').innerHTML = msg;
    document.getElementById('cloudBtnSignIn').classList.toggle('hidden', !signIn);
    document.getElementById('cloudBtnSignOutGate').classList.toggle('hidden', !signOut);
  }
  function hideGate() { document.getElementById('cloudGate').classList.add('hidden'); }
  function setStatus(state, text) {
    const pill = document.getElementById('cloudStatus');
    pill.classList.remove('hidden'); pill.classList.add('flex');
    const colors = { ok: 'bg-emerald-500', saving: 'bg-amber-500', error: 'bg-rose-500', idle: 'bg-slate-400' };
    document.getElementById('cloudStatusDot').className = 'w-2 h-2 rounded-full ' + (colors[state] || colors.idle);
    document.getElementById('cloudStatusText').textContent = text;
    const u = document.getElementById('cloudStatusUser');
    u.textContent = user ? '• ' + user.email : '';
    u.classList.toggle('hidden', !user);
  }

  /* ---------- Log masuk ---------- */
  async function signIn() {
    const provider = new firebase.auth.GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    try {
      await firebase.auth().signInWithPopup(provider);
    } catch (e) {
      if (e && (e.code === 'auth/popup-blocked' || e.code === 'auth/operation-not-supported-in-this-environment')) {
        await firebase.auth().signInWithRedirect(provider);
      } else if (e && e.code !== 'auth/popup-closed-by-user' && e.code !== 'auth/cancelled-popup-request') {
        showGate('Log masuk gagal: ' + esc(e.message), { signIn: true });
      }
    }
  }

  /* ---------- Terima data daripada awan ---------- */
  function applyRemote(json) {
    const keepStream = appData.selectedStream;
    const data = JSON.parse(json);
    if (!data || !data.streams) return;
    appData = data;
    appData.selectedStream = keepStream;
    lastSyncedJson = json;
    ensureTeachersArraySynced();
    // Pastikan kelas aktif masih wujud
    if (activeClassId) {
      const gd = getGradeData(activeGradeId);
      if (!gd.classes.some(c => c.id === activeClassId)) {
        activeClassId = gd.classes.length ? gd.classes[0].id : null;
      }
    }
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(appData)); } catch (e) { /* abaikan */ }
    if (typeof renderSchoolLogo === 'function') renderSchoolLogo();
    // Lukis semula langkah semasa tanpa menukar langkah
    if (currentStep === 0) renderStep0();
    else if (currentStep === 1) renderStep1();
    else if (currentStep === 2) renderStep2();
  }

  function subscribe() {
    if (unsubscribe) unsubscribe();
    ready = false;
    setStatus('idle', 'Memuat data…');
    unsubscribe = docRef.onSnapshot(snap => {
      if (snap.metadata.hasPendingWrites) return; // gema tulisan sendiri
      hideGate();
      if (!snap.exists) {
        // Kali pertama: muat naik data sedia ada dalam pelayar ini sebagai permulaan
        ready = true;
        writeNow();
        return;
      }
      const json = snap.get('data');
      const firstLoad = !ready;
      ready = true;
      if (typeof json === 'string' && json !== lastSyncedJson) {
        applyRemote(json);
        if (!firstLoad) {
          const who = snap.get('updatedBy');
          if (who && user && who !== user.email) showToast('Data dikemas kini oleh ' + who, 'info');
        }
      }
      setStatus('ok', 'Disegerakkan');
    }, err => {
      ready = false;
      if (err && err.code === 'permission-denied') {
        showGate('Akaun <strong>' + esc(user && user.email) + '</strong> tidak mempunyai kebenaran untuk mengakses jadual ini. Sila hubungi pentadbir sekolah.', { signOut: true });
        setStatus('error', 'Tiada kebenaran');
      } else {
        setStatus('error', 'Ralat sambungan — data disimpan dalam pelayar');
        console.warn('Firestore:', err);
      }
    });
  }

  /* ---------- Hantar data ke awan ---------- */
  function writeNow() {
    if (!docRef || !user || !ready) return;
    const json = cloudJson();
    if (json === lastSyncedJson) { setStatus('ok', 'Disegerakkan'); return; }
    if (json.length > 900000) {
      setStatus('error', 'Data terlalu besar untuk disegerakkan');
      showToast('Data melebihi had 1 MB awan. Cuba guna logo yang lebih kecil.', 'error');
      return;
    }
    lastSyncedJson = json;
    setStatus('saving', 'Menyimpan…');
    docRef.set({
      data: json,
      updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
      updatedBy: user.email
    }).then(() => setStatus('ok', 'Disegerakkan'))
      .catch(err => {
        lastSyncedJson = null; // cuba lagi pada perubahan seterusnya
        setStatus('error', err && err.code === 'permission-denied' ? 'Tiada kebenaran menyimpan' : 'Gagal menyimpan — cuba lagi');
        console.warn('Firestore set:', err);
      });
  }
  function queueSave() {
    if (!user || !ready) return;
    if (cloudJson() === lastSyncedJson) return;
    setStatus('saving', 'Menyimpan…');
    clearTimeout(saveTimer);
    saveTimer = setTimeout(writeNow, 700);
  }

  // Sambung ke fungsi simpan sedia ada: setiap simpanan tempatan juga dihantar ke awan
  const originalSave = window.saveAllToStorage;
  window.saveAllToStorage = function (silent) {
    originalSave(silent);
    queueSave();
  };

  /* ---------- Mula ---------- */
  window.addEventListener('DOMContentLoaded', async () => {
    buildUi();
    try {
      await loadScript(SDK + 'firebase-app-compat.js');
      await loadScript(SDK + 'firebase-auth-compat.js');
      await loadScript(SDK + 'firebase-firestore-compat.js');
    } catch (e) {
      showGate('Tidak dapat menyambung ke pelayan. Semak sambungan internet dan muat semula halaman.');
      return;
    }
    firebase.initializeApp(cfg);
    db = firebase.firestore();
    docRef = db.doc(docPath);
    firebase.auth().getRedirectResult().catch(() => {});
    firebase.auth().onAuthStateChanged(u => {
      user = u;
      if (unsubscribe) { unsubscribe(); unsubscribe = null; }
      if (!u) {
        ready = false;
        lastSyncedJson = null;
        document.getElementById('cloudStatus').classList.add('hidden');
        showGate('Sila log masuk dengan akaun Google yang dibenarkan untuk melihat dan mengemas kini jadual waktu.', { signIn: true });
        return;
      }
      showGate('Log masuk sebagai <strong>' + esc(u.email) + '</strong>. Memuat data…');
      subscribe();
    });
  });

  window.addEventListener('beforeunload', e => {
    if (saveTimer && user && ready && cloudJson() !== lastSyncedJson) {
      writeNow();
      e.preventDefault();
      e.returnValue = '';
    }
  });
})();
