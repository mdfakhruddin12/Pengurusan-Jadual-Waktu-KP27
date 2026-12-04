/* =============================================================================
 * AKAUN SEKOLAH: tab "Cuti" (semua ahli) & "Pasukan" (Pentadbir sahaja)
 * - Pentadbir (GPK Pendidikan Khas): luluskan ahli baharu, tanda guru PPKI,
 *   lantik Pembuat Jadual & Guru Relief (beberapa orang), pautkan akaun dengan nama dalam jadual.
 * - Guru PPKI: isi borang cuti. Tiada kelulusan: cuti terus muncul dalam Relief Guru.
 * Hanya aktif dalam mod awan (window.KP daripada cloud-sync.js).
 * ============================================================================= */
(function () {
  'use strict';
  const KP = window.KP;
  if (!KP) return; // mod luar talian: tiada akaun

  const H = window.ReliefHelpers;
  const esc = window.KPFirebase.esc;
  const UI = { step: 4 };
  let invites = [], inviteUnsub = null;
  /** Senarai jemputan e-mel sekolah ini (Pentadbir sahaja). */
  function watchInvites() {
    if (KP.isAdmin && !inviteUnsub && KP.schoolId) {
      inviteUnsub = db().collection('invites').where('schoolId', '==', KP.schoolId).onSnapshot(snap => {
        invites = snap.docs.map(d => Object.assign({ email: d.id }, d.data())).sort((a, b) => a.email.localeCompare(b.email));
        if (currentStep === 5) window.renderAkaunView();
      }, err => console.warn('invites:', err));
    } else if (!KP.isAdmin && inviteUnsub) { inviteUnsub(); inviteUnsub = null; invites = []; }
  }
  const db = () => firebase.firestore();
  const col = name => db().collection(`schools/${KP.schoolId}/${name}`);
  const now = () => firebase.firestore.FieldValue.serverTimestamp();
  const inputCls = 'w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500';
  const optHtml = (v, l, sel) => `<option value="${esc(v)}"${sel ? ' selected' : ''}>${esc(l)}</option>`;
  const ic = n => `<i data-lucide="${n}" class="w-3.5 h-3.5"></i>`;
  const btn = (act, label, tone = 'plain', attrs = '') => {
    const cls = {
      plain: 'bg-white text-slate-700 border border-slate-300 hover:bg-slate-50',
      pri: 'bg-blue-600 text-white hover:bg-blue-700',
      ok: 'bg-emerald-600 text-white hover:bg-emerald-700',
      danger: 'bg-white text-rose-600 border border-rose-200 hover:bg-rose-50'
    }[tone];
    return `<button type="button" data-kact="${act}" ${attrs} class="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold ${cls} transition cursor-pointer">${label}</button>`;
  };
  const card = (title, body, extra = '') => `<section class="bg-white rounded-2xl border border-slate-200/90 shadow-card overflow-hidden">
    <div class="px-5 py-3.5 border-b border-slate-100 flex flex-wrap items-center gap-2"><h2 class="inline-flex items-center gap-2 font-display font-bold text-sm sm:text-base text-slate-900">${title}</h2><span class="flex-1"></span>${extra}</div>
    <div class="p-5">${body}</div></section>`;
  const empty = t => `<div class="text-center text-sm text-slate-500 py-5">${t}</div>`;
  const leaveDates = l => (l.dateTo && l.dateTo !== l.date ? `${H.fmtDate(l.date)} – ${H.fmtDate(l.dateTo)}` : H.fmtDate(l.date));
  function toastErr(e) {
    console.warn(e);
    showToast(e && e.code === 'permission-denied' ? 'Tiada kebenaran untuk tindakan ini. Jika berlaku semasa mengisi borang cuti, GPK perlu menerbitkan firestore.rules terkini dalam Firebase Console.' : (e && e.message) || String(e), 'error');
  }

  /* ---------- cuti -> ketidakhadiran untuk relief.js ---------- */
  function nameFor(l) {
    const m = l.teacherUid && KP.members.find(x => x.uid === l.teacherUid);
    return (m && m.teacherName) || l.teacherName || '';
  }
  /** Semua cuti (kecuali rekod lama yang ditolak) dalam bentuk rekod ketidakhadiran relief. */
  KP.absences = function () {
    return KP.leaves.filter(l => l.status !== 'rejected').map(l => ({
      id: l.id, teacher: nameFor(l), date: l.date, dateTo: l.dateTo || null, from: l.from == null ? null : l.from,
      to: l.to == null ? null : l.to, reason: l.reason, note: l.note || '', status: l.status, requestedBy: l.requestedBy
    })).filter(a => a.teacher);
  };
  /** Rekod ketidakhadiran oleh Guru Relief / Pentadbir (terus berkuat kuasa). */
  KP.recordLeave = function (a) {
    const m = KP.members.find(x => x.status === 'active' && x.teacherName === a.teacher);
    return col('leave').add({
      teacherUid: m ? m.uid : '', teacherName: a.teacher, date: a.date, dateTo: a.dateTo || null,
      from: a.from, to: a.to, reason: a.reason, note: a.note || '',
      status: 'approved', requestedBy: KP.user.uid, requestedByName: KP.member.name || KP.user.email, createdAt: now()
    });
  };
  KP.deleteLeave = id => { KP.ownDeletes.add(id); return col('leave').doc(id).delete(); };
  KP.canDeleteLeave = l => KP.canRelief || l.requestedBy === KP.user.uid || l.teacherUid === KP.user.uid;
  /** Tukar nama guru dalam direktori: kemas kini cuti & pautan ahli. */
  KP.renameTeacher = function (oldName, newName) {
    const b = db().batch();
    let n = 0;
    KP.leaves.filter(l => l.teacherName === oldName).forEach(l => { b.update(col('leave').doc(l.id), { teacherName: newName }); n++; });
    if (KP.isAdmin) KP.members.filter(m => m.teacherName === oldName).forEach(m => { b.update(col('members').doc(m.uid), { teacherName: newName }); n++; });
    if (n) b.commit().catch(toastErr);
  };

  /* ---------- tab Cuti ---------- */
  function leaveForm() {
    const m = KP.member;
    if (!m.teacherName) return `<div class="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-3">Akaun anda belum dipautkan kepada nama dalam jadual. Minta GPK Pendidikan Khas pautkan nama anda di tab <b>Pasukan</b>.</div>`;
    if (!m.ppki && !KP.isAdmin) return `<div class="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-3">Hanya guru PPKI boleh mengisi borang cuti di sini. Minta GPK Pendidikan Khas tandakan anda sebagai <b>Guru PPKI</b>.</div>`;
    const fromOpts = optHtml('', 'Sepanjang hari / dari awal', true) + H.timeOptions('from').map(x => optHtml(x, H.fmtMin(x))).join('');
    const toOpts = optHtml('', 'Hingga akhir hari', true) + H.timeOptions('to').map(x => optHtml(x, H.fmtMin(x))).join('');
    const lbl = (t, h, span = '') => `<label class="text-xs font-semibold text-slate-600 space-y-1 ${span}"><span>${t}</span>${h}</label>`;
    return `<form id="kpLeaveForm" class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
      ${lbl('Nama dalam jadual', `<input value="${esc(m.teacherName)}" disabled class="${inputCls} bg-slate-50">`)}
      ${lbl('Tarikh', `<input type="date" name="date" value="${H.todayISO()}" required class="${inputCls}">`)}
      ${lbl('Hingga tarikh (jika lebih sehari)', `<input type="date" name="dateTo" class="${inputCls}">`)}
      ${lbl('Sebab', `<select name="reason" class="${inputCls}">${H.REASONS.map(r => optHtml(r, r)).join('')}</select>`)}
      ${lbl('Dari masa', `<select name="from" class="${inputCls}">${fromOpts}</select>`)}
      ${lbl('Hingga masa', `<select name="to" class="${inputCls}">${toOpts}</select>`)}
      ${lbl('Catatan', `<input name="note" maxlength="300" placeholder="cth. Kursus di PPD, MC dari Klinik Kesihatan" class="${inputCls}">`, 'sm:col-span-2 lg:col-span-3')}
      <div class="sm:col-span-2 lg:col-span-3"><button type="submit" class="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-blue-600 text-white hover:bg-blue-700 cursor-pointer">${ic('send')} Hantar</button></div>
    </form>`;
  }
  function leaveRow(l) {
    return `<tr class="border-b border-slate-100 align-top">
      <td class="py-2 pr-3"><div class="font-bold text-slate-800">${esc(nameFor(l) || l.teacherName)}</div>${l.note ? `<div class="text-xs text-slate-500">${esc(l.note)}</div>` : ''}</td>
      <td class="py-2 pr-3 text-slate-700">${leaveDates(l)}<div class="text-xs text-slate-500">${H.absWhen(l)}</div></td>
      <td class="py-2 pr-3"><span class="px-2 py-0.5 rounded-md text-xs font-bold bg-slate-50 text-slate-700 border border-slate-200">${esc(l.reason)}</span></td>
      <td class="py-2 pr-3 text-xs text-slate-500">${esc(l.requestedByName || '')}</td>
      <td class="py-2 text-right whitespace-nowrap">${KP.canDeleteLeave(l) ? btn('delLeave', ic('trash-2'), 'danger', `data-id="${l.id}" title="Padam"`) : ''}</td></tr>`;
  }
  const leaveTable = list => list.length ? `<div class="overflow-x-auto"><table class="w-full text-sm"><thead><tr class="text-left text-xs text-slate-500 border-b"><th class="py-2 pr-3">Guru</th><th class="py-2 pr-3">Tarikh</th><th class="py-2 pr-3">Sebab</th><th class="py-2 pr-3">Direkod oleh</th><th></th></tr></thead><tbody>${list.map(leaveRow).join('')}</tbody></table></div>` : null;
  const byDateDesc = (a, b) => b.date.localeCompare(a.date);

  function cutiView() {
    const mine = KP.leaves.filter(l => l.teacherUid === KP.user.uid).sort(byDateDesc).slice(0, 50);
    const all = KP.leaves.slice().sort(byDateDesc).slice(0, 100);
    let html = `<section class="bg-gradient-to-r from-slate-900 via-slate-800 to-emerald-900 text-white rounded-2xl shadow-card p-5">
        <h2 class="font-display font-bold text-lg">Cuti</h2>
        <p class="text-xs text-slate-300 mt-1">Isi borang cuti. Tiada kelulusan diperlukan: cuti terus direkod dalam Relief Guru supaya Guru Relief boleh mengatur guru ganti.</p></section>`;
    html += card(`${ic('calendar-plus')} Borang Cuti`, leaveForm());
    html += card(`${ic('history')} Cuti Saya`, leaveTable(mine) || empty('Belum ada rekod cuti.'));
    if (KP.canRelief) html += card(`${ic('list')} Semua Rekod Cuti`, leaveTable(all) || empty('Belum ada rekod cuti.'));
    return html;
  }

  /* ---------- tab Pasukan ---------- */
  function pasukanView() {
    if (!KP.isAdmin) return empty('Hanya GPK Pendidikan Khas boleh mengurus pasukan.');
    const s = KP.school || {};
    const pending = KP.members.filter(m => m.status === 'pending');
    const active = KP.members.filter(m => m.status === 'active');
    const names = (appData.teachers || []).slice().sort();
    const linkCount = {};
    active.forEach(m => { if (m.teacherName) linkCount[m.teacherName] = (linkCount[m.teacherName] || 0) + 1; });
    let html = `<section class="bg-gradient-to-r from-slate-900 via-slate-800 to-indigo-900 text-white rounded-2xl shadow-card p-5 flex flex-col md:flex-row md:items-center gap-4">
        <div class="flex-1"><h2 class="font-display font-bold text-lg">Pasukan PPKI · ${esc(s.name || '')}</h2>
          <p class="text-xs text-slate-300 mt-1">Guru mendaftar di halaman log masuk, kemudian memasukkan kod sekolah ini. Luluskan mereka di bawah.</p></div>
        <div class="flex items-center gap-2"><div class="px-4 py-2 rounded-xl bg-white/10 text-center"><div class="text-[10px] uppercase tracking-wider text-slate-300">Kod sekolah</div><div class="font-display font-extrabold text-xl tracking-[0.25em]">${esc(s.code || '—')}</div></div>
          <div class="flex flex-col gap-1.5">${btn('copyCode', ic('copy') + ' Salin')}${btn('newCode', ic('refresh-cw') + ' Kod baharu')}</div></div>
      </section>`;
    html += card(`${ic('mail-plus')} Jemput melalui E-mel`, `<p class="text-xs text-slate-500 mb-3">Guru yang dijemput terus menjadi ahli selepas mendaftar atau log masuk dengan e-mel ini (tanpa kod sekolah dan tanpa kelulusan).</p>
      <form id="kpInviteForm" class="flex flex-wrap gap-2 items-end">
        <label class="text-xs font-semibold text-slate-600 space-y-1 flex-1 min-w-[220px]"><span>E-mel guru</span><input type="email" name="email" required placeholder="nama@gmail.com" class="${inputCls}"></label>
        <label class="text-xs font-semibold text-slate-600 space-y-1"><span>Peranan</span><select name="role" class="${inputCls}">${optHtml('guru', 'Guru', true)}${optHtml('pentadbir', 'Pentadbir (GPK PK)')}</select></label>
        <label class="inline-flex items-center gap-1.5 text-xs pb-2.5"><input type="checkbox" name="ppki" checked> Guru PPKI</label>
        <button type="submit" class="px-4 py-2 rounded-xl text-xs font-bold bg-blue-600 text-white hover:bg-blue-700 cursor-pointer">Jemput</button></form>
      ${invites.length ? `<div class="mt-4 divide-y divide-slate-100">${invites.map(v => `<div class="py-2 flex flex-wrap items-center gap-3"><div class="flex-1 min-w-[180px]"><div class="font-semibold text-slate-800 text-sm">${esc(v.email)}</div><div class="text-xs text-slate-500">${v.role === 'pentadbir' ? 'Pentadbir (GPK PK)' : 'Guru'}${v.ppki ? ' · Guru PPKI' : ''} · menunggu pendaftaran</div></div>${btn('delInvite', ic('x') + ' Batal', 'danger', `data-email="${esc(v.email)}"`)}</div>`).join('')}</div>` : ''}`);
    html += card(`${ic('user-plus')} Permohonan Menyertai <span class="text-xs text-slate-400">${pending.length}</span>`, pending.length
      ? `<div class="divide-y divide-slate-100">${pending.map(m => `<div class="py-2.5 flex flex-wrap items-center gap-3"><div class="flex-1 min-w-[180px]"><div class="font-bold text-slate-800">${esc(m.name)}</div><div class="text-xs text-slate-500">${esc(m.email)}</div></div>
          <label class="inline-flex items-center gap-1.5 text-xs"><input type="checkbox" data-pending-ppki="${m.uid}" checked> Guru PPKI</label>
          ${btn('approveMember', ic('check') + ' Luluskan', 'ok', `data-uid="${m.uid}"`)}${btn('rejectMember', 'Tolak', 'danger', `data-uid="${m.uid}"`)}</div>`).join('')}</div>`
      : empty('Tiada permohonan baharu.'));
    const row = m => {
      const self = m.uid === KP.user.uid;
      const nameOpts = optHtml('', '— Belum dipautkan —', !m.teacherName) + names.map(n => optHtml(n, n + (linkCount[n] > 1 ? ' (bertindih)' : ''), m.teacherName === n)).join('')
        + (m.teacherName && !names.includes(m.teacherName) ? optHtml(m.teacherName, `${m.teacherName} (tiada dalam direktori)`, true) : '');
      return `<tr class="border-b border-slate-100 align-top">
        <td class="py-2.5 pr-3"><div class="font-bold text-slate-800">${esc(m.name)}${self ? ' <span class="text-[11px] text-slate-400">(anda)</span>' : ''}</div><div class="text-xs text-slate-500">${esc(m.email)}</div></td>
        <td class="py-2.5 pr-3"><select data-kchg="role" data-uid="${m.uid}" ${self ? 'disabled' : ''} class="px-2 py-1.5 rounded-lg border border-slate-300 text-xs">${optHtml('guru', 'Guru', m.role === 'guru')}${optHtml('pentadbir', 'Pentadbir (GPK PK)', m.role === 'pentadbir')}</select></td>
        <td class="py-2.5 pr-3 text-center"><input type="checkbox" data-kchg="ppki" data-uid="${m.uid}" ${m.ppki ? 'checked' : ''} class="w-4 h-4"></td>
        <td class="py-2.5 pr-3"><select data-kchg="teacherName" data-uid="${m.uid}" class="w-full max-w-[220px] px-2 py-1.5 rounded-lg border border-slate-300 text-xs">${nameOpts}</select></td>
        <td class="py-2.5 text-right">${self ? '' : btn('removeMember', ic('user-minus'), 'danger', `data-uid="${m.uid}" title="Buang daripada sekolah"`)}</td></tr>`;
    };
    html += card(`${ic('users')} Ahli Sekolah <span class="text-xs text-slate-400">${active.length}</span>`, `
      <p class="text-xs text-slate-500 mb-3"><b>Guru PPKI</b> boleh mengisi borang cuti. <b>Nama dalam jadual</b> memautkan akaun dengan nama guru dalam Direktori Guru (Langkah 2), supaya cuti mereka muncul dalam Relief Guru.</p>
      <div class="overflow-x-auto"><table class="w-full text-sm"><thead><tr class="text-left text-xs text-slate-500 border-b"><th class="py-2 pr-3">Ahli</th><th class="py-2 pr-3">Peranan</th><th class="py-2 pr-3 text-center">Guru PPKI</th><th class="py-2 pr-3">Nama dalam jadual</th><th></th></tr></thead>
      <tbody>${active.map(row).join('')}</tbody></table></div>
      ${names.length ? '' : '<p class="text-xs text-amber-700 mt-3">Direktori Guru masih kosong. Tambah guru di Langkah 2 untuk memautkan nama.</p>'}`);
    html += dutiesCard(active);
    html += card(`${ic('school')} Maklumat Sekolah`, `<form id="kpSchoolForm" class="flex flex-wrap gap-2 items-end">
        <label class="text-xs font-semibold text-slate-600 space-y-1 flex-1 min-w-[220px]"><span>Nama sekolah</span><input name="name" value="${esc(s.name || '')}" maxlength="120" required class="${inputCls}"></label>
        <button type="submit" class="px-4 py-2 rounded-xl text-xs font-bold bg-blue-600 text-white hover:bg-blue-700 cursor-pointer">Simpan</button></form>`);
    return html;
  }

  /** Lantikan tugas: pilih beberapa guru sebagai Pembuat Jadual dan Guru Relief. */
  function dutiesCard(active) {
    const staff = active.filter(m => m.role !== 'pentadbir');
    const picker = (key, title, desc, icon) => {
      const chosen = staff.filter(m => m[key]);
      const chips = staff.map(m => `<label class="inline-flex items-center gap-2 px-3 py-2 rounded-xl border text-xs cursor-pointer transition ${m[key] ? 'bg-blue-50 border-blue-300 text-blue-800 font-semibold' : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'}">
          <input type="checkbox" data-kchg="${key}" data-uid="${m.uid}" ${m[key] ? 'checked' : ''} class="w-4 h-4">
          <span>${esc(m.name)}${m.teacherName && m.teacherName !== m.name ? ` <span class="text-slate-400 font-normal">(${esc(m.teacherName)})</span>` : ''}</span></label>`).join('');
      return `<div class="rounded-xl border border-slate-200 p-4">
        <div class="flex items-center gap-2"><span class="w-8 h-8 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center">${ic(icon)}</span>
          <div class="flex-1"><div class="font-bold text-slate-900 text-sm">${title} <span class="text-xs font-semibold text-slate-400">${chosen.length} dipilih</span></div><div class="text-xs text-slate-500">${desc}</div></div></div>
        <div class="flex flex-wrap gap-2 mt-3">${chips || '<span class="text-xs text-slate-500">Belum ada guru aktif.</span>'}</div></div>`;
    };
    return card(`${ic('badge-check')} Lantikan Tugas`, `<p class="text-xs text-slate-500 mb-3">Tandakan seberapa ramai guru yang diperlukan. Pentadbir (GPK Pendidikan Khas) sudah mempunyai semua akses.</p>
      <div class="grid grid-cols-1 lg:grid-cols-2 gap-3">
        ${picker('pembuatJadual', 'Pembuat Jadual', 'Boleh mengubah jadual waktu (Langkah 1 &amp; 2).', 'calendar-cog')}
        ${picker('guruRelief', 'Guru Relief', 'Boleh merekod ketidakhadiran dan mengagih guru ganti dalam Relief Guru.', 'user-check')}
      </div>`);
  }

  /* ---------- lukis ---------- */
  window.renderAkaunView = function () {
    const view = document.getElementById('viewAkaun');
    if (!view || !KP.member) return;
    view.innerHTML = UI.step === 5 ? pasukanView() : cutiView();
    lucide.createIcons({ root: view });
  };

  /* ---------- tindakan ---------- */
  const member = uid => col('members').doc(uid);
  const ACT = {
    delInvite: el => db().doc(`invites/${el.dataset.email}`).delete().then(() => showToast('Jemputan dibatalkan.', 'info'), toastErr),
    delLeave: el => {
      const l = KP.leaves.find(x => x.id === el.dataset.id); if (!l) return;
      openConfirmModal('Padam Rekod Cuti?', `Rekod cuti ${nameFor(l) || l.teacherName} (${l.reason}, ${leaveDates(l)}) akan dipadam. Relief berkaitan juga akan dibuang.`,
        () => KP.deleteLeave(l.id).then(() => showToast('Rekod cuti dipadam.', 'info'), toastErr));
    },
    copyCode: () => {
      const code = (KP.school && KP.school.code) || '';
      const text = `Sertai ${KP.school.name} dalam Jadual KP2027: daftar di ${location.href.replace(/[^/]*$/, '')} dan masukkan kod ${code}`;
      (navigator.clipboard && window.isSecureContext ? navigator.clipboard.writeText(text) : Promise.reject()).then(
        () => showToast('Kod & pautan disalin.', 'success'), () => prompt('Salin kod sekolah:', code));
    },
    newCode: () => openConfirmModal('Jana Kod Sekolah Baharu?', 'Kod lama tidak boleh digunakan lagi untuk menyertai sekolah. Ahli sedia ada tidak terjejas.', async () => {
      const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
      const old = KP.school.code;
      for (let i = 0; i < 4; i++) {
        const code = Array.from(crypto.getRandomValues(new Uint8Array(6)), b => chars[b % chars.length]).join('');
        const b = db().batch();
        b.set(db().doc(`joinCodes/${code}`), { schoolId: KP.schoolId, schoolName: KP.school.name });
        if (old) b.delete(db().doc(`joinCodes/${old}`));
        b.update(db().doc(`schools/${KP.schoolId}`), { code });
        try { await b.commit(); KP.school.code = code; window.renderAkaunView(); showToast(`Kod baharu: ${code}`, 'success'); return; } catch (e) { if (i === 3) toastErr(e); }
      }
    }, { confirmText: 'Jana Kod Baharu', tone: 'violet' }),
    approveMember: el => {
      const uid = el.dataset.uid;
      const ppki = !!document.querySelector(`[data-pending-ppki="${uid}"]`)?.checked;
      member(uid).update({ status: 'active', ppki, approvedBy: KP.user.uid, approvedAt: now() })
        .then(() => showToast('Ahli diluluskan. Pautkan nama mereka dalam jadual di bawah.', 'success'), toastErr);
    },
    rejectMember: el => {
      const m = KP.members.find(x => x.uid === el.dataset.uid); if (!m) return;
      openConfirmModal('Tolak Permohonan?', `${m.name} (${m.email}) tidak akan dapat mengakses sekolah ini.`, () => member(m.uid).delete().then(() => showToast('Permohonan ditolak.', 'info'), toastErr));
    },
    removeMember: el => {
      const m = KP.members.find(x => x.uid === el.dataset.uid); if (!m) return;
      openConfirmModal('Buang Ahli?', `${m.name} (${m.email}) akan dibuang daripada sekolah ini dan tidak lagi dapat mengakses jadual. Rekod cuti mereka kekal.`, () => member(m.uid).delete().then(() => showToast('Ahli dibuang.', 'info'), toastErr));
    }
  };

  function onChange(e) {
    const el = e.target.closest('[data-kchg]');
    if (!el) return;
    const k = el.dataset.kchg, uid = el.dataset.uid;
    let patch;
    if (k === 'role') patch = el.value === 'pentadbir' ? { role: 'pentadbir', pembuatJadual: false, guruRelief: false } : { role: 'guru' };
    else if (k === 'ppki' || k === 'pembuatJadual' || k === 'guruRelief') patch = { [k]: el.checked };
    else if (k === 'teacherName') patch = { teacherName: el.value };
    if (!patch) return;
    member(uid).update(patch).then(() => {
      // Kemas kini nama pada cuti sedia ada ahli ini supaya relief kekal tepat
      if (k === 'teacherName' && el.value) {
        const b = db().batch(); let n = 0;
        KP.leaves.filter(l => l.teacherUid === uid && l.teacherName !== el.value).forEach(l => { b.update(col('leave').doc(l.id), { teacherName: el.value }); n++; });
        if (n) b.commit().catch(toastErr);
      }
      showToast('Dikemas kini.', 'success');
    }, e => { toastErr(e); window.renderAkaunView(); });
  }
  function onSubmit(e) {
    const form = e.target;
    if (form.id === 'kpLeaveForm') {
      e.preventDefault();
      const f = form.elements;
      const from = f.from.value === '' ? null : +f.from.value, to = f.to.value === '' ? null : +f.to.value;
      if (from != null && to != null && to <= from) return showToast('"Hingga masa" mesti selepas "Dari masa".', 'warning');
      if (f.dateTo.value && f.dateTo.value < f.date.value) return showToast('"Hingga tarikh" mesti selepas tarikh mula.', 'warning');
      col('leave').add({
        teacherUid: KP.user.uid, teacherName: KP.member.teacherName, date: f.date.value, dateTo: f.dateTo.value || null,
        from, to, reason: f.reason.value, note: f.note.value.trim(),
        status: 'approved', requestedBy: KP.user.uid, requestedByName: KP.member.name || KP.user.email, createdAt: now()
      }).then(() => { form.reset(); showToast('Cuti direkod dan dihantar ke Relief Guru.', 'success'); }, toastErr);
    } else if (form.id === 'kpInviteForm') {
      e.preventDefault();
      const f = form.elements, email = f.email.value.trim().toLowerCase();
      if (!email) return;
      if (KP.members.some(m => (m.email || '').toLowerCase() === email)) return showToast('E-mel ini sudah menjadi ahli sekolah.', 'warning');
      if (invites.some(v => v.email === email)) return showToast('E-mel ini sudah dijemput.', 'warning');
      db().doc(`invites/${email}`).set({
        schoolId: KP.schoolId, schoolName: KP.school.name || '', role: f.role.value, ppki: f.ppki.checked,
        invitedBy: KP.member.name || KP.user.email, createdAt: now()
      }).then(() => { form.reset(); showToast(`${email} dijemput. Minta guru daftar / log masuk dengan e-mel ini.`, 'success'); },
        e => toastErr(e && e.code === 'permission-denied' ? { message: 'Tidak dapat menjemput: e-mel ini mungkin sudah dijemput oleh sekolah lain.' } : e));
    } else if (form.id === 'kpSchoolForm') {
      e.preventDefault();
      const name = form.elements.name.value.trim();
      if (!name) return;
      const b = db().batch();
      b.update(db().doc(`schools/${KP.schoolId}`), { name });
      b.commit().then(() => { KP.school.name = name; showToast('Nama sekolah disimpan.', 'success'); window.renderAkaunView(); }, toastErr);
    }
  }

  /* ---------- tab & paparan ---------- */
  const TAB_ON = 'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer bg-white text-emerald-700 shadow-2xs';
  const TAB_OFF = 'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer text-slate-600 hover:text-slate-900';
  function setupTabs() {
    const ref = document.getElementById('tabStepRelief');
    const mk = (id, icon, label) => {
      const b = document.createElement('button');
      b.type = 'button'; b.id = id; b.className = TAB_OFF + ' hidden';
      b.innerHTML = `<i data-lucide="${icon}" class="w-3.5 h-3.5"></i><span>${label}</span>`;
      ref.parentNode.appendChild(b);
      return b;
    };
    mk('tabStepCuti', 'calendar-check', 'Cuti').addEventListener('click', () => window.switchStep(4));
    mk('tabStepPasukan', 'users', 'Pasukan').addEventListener('click', () => window.switchStep(5));
    lucide.createIcons({ root: ref.parentNode });
    const main = document.createElement('main');
    main.id = 'viewAkaun';
    main.className = 'hidden flex-1 max-w-[1280px] w-full mx-auto px-4 sm:px-6 py-5 space-y-4';
    document.getElementById('viewRelief').after(main);
    main.addEventListener('click', e => { const a = e.target.closest('[data-kact]'); if (a && ACT[a.dataset.kact]) ACT[a.dataset.kact](a); });
    main.addEventListener('change', onChange);
    main.addEventListener('submit', onSubmit);
  }
  function syncTabs() {
    const cuti = document.getElementById('tabStepCuti'), pas = document.getElementById('tabStepPasukan');
    if (!cuti) return;
    cuti.classList.toggle('hidden', !KP.member);
    pas.classList.toggle('hidden', !KP.isAdmin);
    const joinN = KP.isAdmin ? KP.members.filter(m => m.status === 'pending').length : 0;
    const badge = (el, n) => {
      let s = el.querySelector('.kp-badge');
      if (!n) { if (s) s.remove(); return; }
      if (!s) { s = document.createElement('span'); s.className = 'kp-badge min-w-4 h-4 px-1 rounded-full bg-rose-600 text-white text-[10px] flex items-center justify-center'; el.appendChild(s); }
      s.textContent = n;
    };
    badge(pas, joinN);
    // Bukan pentadbir lagi tetapi masih di tab Pasukan / bukan Guru Relief di tab Relief
    if ((currentStep === 5 && !KP.isAdmin) || (currentStep === 3 && !KP.canRelief)) window.switchStep(KP.member ? 4 : 0);
  }

  const prevSwitch = window.switchStep;
  window.switchStep = function (stepNum) {
    const view = document.getElementById('viewAkaun');
    const tabs = { 4: document.getElementById('tabStepCuti'), 5: document.getElementById('tabStepPasukan') };
    if (stepNum === 4 || stepNum === 5) {
      prevSwitch(stepNum); // sembunyikan paparan lain, currentStep = stepNum
      UI.step = stepNum;
      view.classList.remove('hidden');
      Object.entries(tabs).forEach(([k, t]) => { if (t) t.className = (+k === stepNum ? TAB_ON : TAB_OFF) + (t.classList.contains('hidden') ? ' hidden' : ''); });
      window.renderAkaunView();
      return;
    }
    if (view) view.classList.add('hidden');
    Object.values(tabs).forEach(t => { if (t) t.className = TAB_OFF + (t.classList.contains('hidden') ? ' hidden' : ''); });
    prevSwitch(stepNum);
  };

  document.addEventListener('DOMContentLoaded', setupTabs);
  KP.onChange(() => {
    watchInvites();
    syncTabs();
    if (currentStep >= 4) {
      const f = document.activeElement && document.activeElement.closest && document.activeElement.closest('#kpLeaveForm, #kpSchoolForm, #kpInviteForm');
      if (!f) window.renderAkaunView();
    }
  });
})();
