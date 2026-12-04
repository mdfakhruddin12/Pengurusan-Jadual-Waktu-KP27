/* =========================================================================
 * SEGERAK AWAN (Firebase) — Jadual KP2027 Pendidikan Khas, berbilang sekolah
 * -------------------------------------------------------------------------
 * - Jika window.FIREBASE_CONFIG kosong: aplikasi berfungsi seperti biasa
 *   (data disimpan dalam pelayar sahaja, tiada akaun).
 * - Jika diisi: pengguna mesti log masuk di index.html. Data jadual setiap
 *   sekolah disimpan di schools/{id}/data/main dan dikongsi secara langsung
 *   antara ahli sekolah tersebut.
 * - Peranan: Pentadbir (GPK Pendidikan Khas) & Pembuat Jadual boleh mengubah
 *   jadual; guru lain melihat sahaja (perubahan tempatan dipulihkan).
 * - Pilihan aliran (Rendah / Sederhana) kekal peribadi bagi setiap pengguna.
 * - window.KP: keadaan akaun, ahli & cuti untuk akaun.js / relief.js.
 * ========================================================================= */
(function () {
  'use strict';

  const F = window.KPFirebase;
  if (!F) return; // mod luar talian
  const LOGIN = 'index.html';
  const CACHE_OWNER_KEY = 'kp2027_cloud_owner'; // sekolah/pengguna yang memiliki salinan localStorage

  let db = null;
  let docRef = null;
  let user = null;
  let unsubs = [];
  let lastSyncedJson = null;   // salinan terakhir yang sama dengan awan
  let saveTimer = null;
  let ready = false;           // true selepas snapshot pertama diterima
  let reverting = false;
  let revertTimer = null;
  const listeners = [];

  const KP = window.KP = {
    mode: 'cloud', user: null, member: null, school: null, schoolId: null,
    isAdmin: false, canEdit: false, members: [], leaves: [], leavesReady: false,
    roleLabel: '', onChange(fn) { listeners.push(fn); }
  };
  const emit = () => listeners.forEach(fn => { try { fn(); } catch (e) { console.warn(e); } });
  const esc = F.esc;

  // Data untuk awan: tanpa pilihan aliran (peribadi setiap pengguna)
  function cloudJson() {
    return JSON.stringify(Object.assign({}, appData, { selectedStream: null }));
  }

  /* ---------- UI: skrin tunggu & status ---------- */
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
        <a id="cloudGateLogin" href="${LOGIN}" class="hidden mt-4 w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-sm font-bold bg-blue-600 text-white hover:bg-blue-700">Ke halaman log masuk</a>
      </div>`;
    document.body.appendChild(gate);

    const pill = document.createElement('div');
    pill.id = 'cloudStatus';
    pill.className = 'hidden fixed bottom-4 left-4 z-[65] items-center gap-2 px-3 py-1.5 rounded-full bg-white border border-slate-200 shadow-md text-[11px] text-slate-600 max-w-[calc(100vw-2rem)]';
    pill.innerHTML = `
      <span id="cloudStatusDot" class="w-2 h-2 rounded-full bg-slate-400 shrink-0"></span>
      <span id="cloudStatusText">Menyambung…</span>
      <span id="cloudStatusUser" class="hidden sm:inline text-slate-400 truncate"></span>
      <button id="cloudBtnSignOut" type="button" class="font-bold text-slate-500 hover:text-rose-600 cursor-pointer shrink-0">Log keluar</button>`;
    document.body.appendChild(pill);

    const banner = document.createElement('div');
    banner.id = 'cloudReadOnly';
    banner.className = 'hidden max-w-[1680px] w-full mx-auto px-4 sm:px-6 pt-3';
    banner.innerHTML = `<div class="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800">
      <i data-lucide="eye" class="w-4 h-4 shrink-0"></i><span><b>Mod paparan sahaja.</b> Hanya GPK Pendidikan Khas dan Pembuat Jadual boleh mengubah jadual. Mohon cuti di tab <b>Cuti</b>.</span></div>`;
    const header = document.querySelector('header');
    if (header) header.after(banner); else document.body.prepend(banner);

    document.getElementById('cloudBtnSignOut').addEventListener('click', () => firebase.auth().signOut());
    if (window.lucide) lucide.createIcons({ root: gate });
  }
  function showGate(msg, { login = false } = {}) {
    document.getElementById('cloudGate').classList.remove('hidden');
    document.getElementById('cloudGateMsg').innerHTML = msg;
    document.getElementById('cloudGateLogin').classList.toggle('hidden', !login);
  }
  function hideGate() { document.getElementById('cloudGate').classList.add('hidden'); }
  function setStatus(state, text) {
    const pill = document.getElementById('cloudStatus');
    pill.classList.remove('hidden'); pill.classList.add('flex');
    const colors = { ok: 'bg-emerald-500', saving: 'bg-amber-500', error: 'bg-rose-500', idle: 'bg-slate-400' };
    document.getElementById('cloudStatusDot').className = 'w-2 h-2 rounded-full shrink-0 ' + (colors[state] || colors.idle);
    document.getElementById('cloudStatusText').textContent = text;
    const u = document.getElementById('cloudStatusUser');
    u.textContent = user ? `• ${(KP.member && KP.member.name) || user.email} · ${KP.roleLabel}${KP.school ? ' · ' + KP.school.name : ''}` : '';
    u.classList.toggle('hidden', !user);
  }
  function applyRoleUi() {
    document.body.classList.toggle('kp-readonly', !KP.canEdit);
    document.getElementById('cloudReadOnly').classList.toggle('hidden', KP.canEdit);
    if (window.lucide) lucide.createIcons({ root: document.getElementById('cloudReadOnly') });
    const style = document.getElementById('kpRoleStyle') || document.head.appendChild(Object.assign(document.createElement('style'), { id: 'kpRoleStyle' }));
    // Sembunyikan butang yang mengubah data bagi guru yang hanya melihat
    style.textContent = KP.canEdit ? '' : `
      body.kp-readonly #btnOpenGenerateAI, body.kp-readonly #btnSaveAll, body.kp-readonly #btnResetDefaultData,
      body.kp-readonly #btnClearCurrentClass, body.kp-readonly #btnImportBackupJSON, body.kp-readonly #tabStepRelief,
      body.kp-readonly #btnOpenAddClass, body.kp-readonly #btnOpenAddSubject, body.kp-readonly #btnOpenAddTeacherModal,
      body.kp-readonly #btnLoadOfficialPreset, body.kp-readonly #btnSchoolInfo, body.kp-readonly #btnChangeSchoolLogo, body.kp-readonly #btnRemoveSchoolLogo { display: none !important; }
      body.kp-readonly #btnSchoolLogo { pointer-events: none; }
      body.kp-readonly #viewStep1 form, body.kp-readonly #viewStep2 aside,
      body.kp-readonly [title^="Sunting"], body.kp-readonly [title^="Padam"], body.kp-readonly [title^="Gabung kelas ini"] { display: none !important; }
      body.kp-readonly #viewStep1 select, body.kp-readonly #viewStep1 td[onclick], body.kp-readonly [title^="Klik untuk"],
      body.kp-readonly [data-cell-key] { pointer-events: none !important; }`;
  }

  /* ---------- Terima data daripada awan ---------- */
  function redraw() {
    if (typeof renderSchoolLogo === 'function') renderSchoolLogo();
    if (currentStep === 0) renderStep0();
    else if (currentStep === 1) renderStep1();
    else if (currentStep === 2) renderStep2();
    else if (currentStep === 3 && typeof renderReliefView === 'function') {
      // Jangan lukis semula ketika pengguna sedang mengisi borang relief
      const f = document.activeElement && document.activeElement.closest && document.activeElement.closest('#reliefAbsForm, #reliefSettingsForm');
      if (!f) renderReliefView();
    } else if (currentStep >= 4 && typeof renderAkaunView === 'function') renderAkaunView();
  }
  function applyRemote(json) {
    const keepStream = appData.selectedStream;
    const data = JSON.parse(json);
    if (!data || !data.streams) return;
    appData = data;
    appData.selectedStream = keepStream;
    lastSyncedJson = json;
    ensureTeachersArraySynced();
    if (activeClassId) {
      const gd = getGradeData(activeGradeId);
      if (!gd.classes.some(c => c.id === activeClassId)) activeClassId = gd.classes.length ? gd.classes[0].id : null;
    }
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(appData)); } catch (e) { /* abaikan */ }
    reverting = true;
    try { redraw(); } finally { reverting = false; }
  }

  function subscribeData() {
    ready = false;
    setStatus('idle', 'Memuat data…');
    unsubs.push(docRef.onSnapshot(snap => {
      if (snap.metadata.hasPendingWrites) return; // gema tulisan sendiri
      hideGate();
      if (!snap.exists) {
        ready = true;
        if (KP.canEdit) writeNow(); // sekolah baharu: muat naik data permulaan
        else setStatus('ok', 'Belum ada jadual');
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
      setStatus('ok', KP.canEdit ? 'Disegerakkan' : 'Disegerakkan (paparan)');
    }, err => {
      ready = false;
      if (err && err.code === 'permission-denied') {
        showGate('Akaun <strong>' + esc(user && user.email) + '</strong> tiada kebenaran untuk sekolah ini lagi.', { login: true });
        setStatus('error', 'Tiada kebenaran');
      } else {
        setStatus('error', 'Ralat sambungan — data disimpan dalam pelayar');
        console.warn('Firestore:', err);
      }
    }));
  }

  function subscribeTeam() {
    const sid = KP.schoolId;
    // Keahlian sendiri: peranan boleh berubah pada bila-bila masa
    unsubs.push(db.doc(`schools/${sid}/members/${user.uid}`).onSnapshot(snap => {
      if (!snap.exists || snap.get('status') !== 'active') {
        showGate('Akses anda ke sekolah ini telah ditarik balik atau belum diluluskan.', { login: true });
        return;
      }
      const before = KP.canEdit + '|' + KP.isAdmin;
      setMember(snap.data());
      if (before !== KP.canEdit + '|' + KP.isAdmin) { applyRoleUi(); restartLeaves(); redraw(); }
      setStatus('ok', KP.canEdit ? 'Disegerakkan' : 'Disegerakkan (paparan)');
      emit();
    }));
    unsubs.push(db.collection(`schools/${sid}/members`).onSnapshot(snap => {
      KP.members = snap.docs.map(d => d.data()).sort((a, b) => (a.name || '').localeCompare(b.name || ''));
      emit();
    }, err => console.warn('members:', err)));
    restartLeaves();
  }
  let leaveUnsub = null;
  function restartLeaves() {
    if (leaveUnsub) leaveUnsub();
    KP.leavesReady = false;
    const col = db.collection(`schools/${KP.schoolId}/leave`);
    const q = KP.canEdit ? col : col.where('teacherUid', '==', user.uid);
    leaveUnsub = q.onSnapshot(snap => {
      KP.leaves = snap.docs.map(d => Object.assign({ id: d.id }, d.data()));
      KP.leavesReady = true;
      emit();
      if (currentStep === 3 && typeof renderReliefView === 'function') redraw();
    }, err => console.warn('leave:', err));
  }

  function setMember(m) {
    KP.member = m;
    KP.isAdmin = m.role === 'pentadbir';
    KP.canEdit = KP.isAdmin || m.pembuatJadual === true;
    KP.roleLabel = KP.isAdmin ? 'GPK Pendidikan Khas' : m.pembuatJadual ? 'Pembuat Jadual' : 'Guru';
  }

  /* ---------- Hantar data ke awan ---------- */
  function writeNow() {
    if (!docRef || !user || !ready || !KP.canEdit) return;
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
    if (!user || !ready || reverting) return;
    if (cloudJson() === lastSyncedJson) return;
    if (!KP.canEdit) {
      // Guru paparan sahaja: pulihkan salinan awan (sekali, selepas lukisan semasa selesai)
      clearTimeout(revertTimer);
      revertTimer = setTimeout(() => {
        if (lastSyncedJson && cloudJson() !== lastSyncedJson) {
          showToast('Mod paparan sahaja — perubahan tidak disimpan.', 'warning');
          applyRemote(lastSyncedJson);
        }
      }, 400);
      return;
    }
    setStatus('saving', 'Menyimpan…');
    clearTimeout(saveTimer);
    saveTimer = setTimeout(writeNow, 700);
  }

  // Sambung ke fungsi simpan sedia ada: setiap simpanan tempatan juga dihantar ke awan
  const originalSave = window.saveAllToStorage;
  window.saveAllToStorage = function (silent) {
    if (KP.member && !KP.canEdit) { queueSave(); return; } // jangan tulis localStorage bagi paparan sahaja
    originalSave(silent);
    queueSave();
  };

  /* ---------- Mula ---------- */
  window.addEventListener('DOMContentLoaded', async () => {
    buildUi();
    showGate('Sedang menyambung…');
    let fb;
    try { fb = await F.ready; } catch (e) {
      showGate('Tidak dapat menyambung ke pelayan. Semak sambungan internet dan muat semula halaman.');
      return;
    }
    db = fb.firestore();
    fb.auth().onAuthStateChanged(async u => {
      unsubs.forEach(fn => fn()); unsubs = [];
      if (leaveUnsub) { leaveUnsub(); leaveUnsub = null; }
      user = KP.user = u;
      if (!u || !F.isVerified(u)) { location.replace(LOGIN); return; }
      showGate('Log masuk sebagai <strong>' + esc(u.email) + '</strong>. Memuat data sekolah…');
      try {
        const ms = await F.loadMembership(u);
        if (!ms.schoolId || !ms.member || ms.member.status !== 'active') { location.replace(LOGIN); return; }
        KP.schoolId = ms.schoolId;
        setMember(ms.member);
        const school = await db.doc(`schools/${ms.schoolId}`).get();
        KP.school = Object.assign({ id: ms.schoolId }, school.data());
      } catch (e) {
        console.warn(e);
        showGate('Gagal memuat akaun: ' + esc(e.message), { login: true });
        return;
      }
      // Salinan tempatan milik sekolah / pengguna lain? Mulakan kosong supaya data tidak bercampur.
      const owner = `${KP.schoolId}/${u.uid}`;
      if (localStorage.getItem(CACHE_OWNER_KEY) !== owner) {
        const keepStream = appData.selectedStream;
        appData = getEmptyAppData();
        appData.selectedStream = keepStream;
        try { localStorage.removeItem(STORAGE_KEY); localStorage.setItem(CACHE_OWNER_KEY, owner); } catch (e) { /* abaikan */ }
        redraw();
      }
      lastSyncedJson = null;
      docRef = db.doc(`schools/${KP.schoolId}/data/main`);
      applyRoleUi();
      subscribeTeam();
      subscribeData();
      emit();
    });
  });

  window.addEventListener('beforeunload', e => {
    if (saveTimer && user && ready && KP.canEdit && cloudJson() !== lastSyncedJson) {
      writeNow();
      e.preventDefault();
      e.returnValue = '';
    }
  });
})();
