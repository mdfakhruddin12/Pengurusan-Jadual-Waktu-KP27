/* =============================================================================
   RELIEF GURU (diadaptasi daripada sistem relief TadbirHub: js/relief.js)
   - Kehadiran: rekod guru tidak hadir (sepanjang hari atau julat masa).
   - Relief: setiap slot yang kehilangan guru disenaraikan; pilih guru ganti
     (disusun ikut skor) atau gabung dengan kelas lain; "Agih Automatik".
   - Merentasi KR & KS: semakan masa guru menggunakan julat jam sebenar
     (collectTeacherPlacements / getSlotInterval dalam fail utama).
   Data: appData.relief = { absences: [], records: [], settings: {} }
     absence: { id, teacher, date, dateTo, from, to, reason, note }   from/to = minit (null = sepanjang hari)
     record:  { id, key, date, absent, streamKey, cells[], ivs[], classes, subj, time,
                reliefTeacher, merge: {gradeId, classId, name} | null }
   Mod awan: hanya Pentadbir & Guru Relief boleh mengubah relief (schools/{s}/data/relief).
   ============================================================================= */
(function () {
  const REASONS = ['MC', 'Cuti Rehat', 'Cuti Kecemasan', 'Kursus / Bengkel', 'Urusan Rasmi', 'Mesyuarat', 'Cuti Bersalin', 'Lain-lain'];
  const DEFAULTS = { maxPerDay: 3, maxPerWeek: 0, wStream: 25, wSubject: 30, wCont: 20, wKnows: 15, wToday: 12, wFair: 8, wLoad: 0.5, exclude: [] };
  const WEIGHTS = [
    ['wStream', 'Mengajar aliran kelas ini (KR / KS)'], ['wSubject', 'Mengajar subjek yang sama'],
    ['wCont', 'Waktu bersambung dengan kelas ini'], ['wKnows', 'Mengajar kelas ini'],
    ['wToday', 'Penalti setiap relief hari ini'], ['wFair', 'Penalti setiap relief bulan ini (kesaksamaan)'],
    ['wLoad', 'Penalti setiap waktu mengajar hari ini']
  ];
  const HARI = ['Ahad', 'Isnin', 'Selasa', 'Rabu', 'Khamis', 'Jumaat', 'Sabtu'];
  const BULAN = ['Januari', 'Februari', 'Mac', 'April', 'Mei', 'Jun', 'Julai', 'Ogos', 'September', 'Oktober', 'November', 'Disember'];
  const UI = { date: null, tab: 'avail', month: null, settings: false };

  /* ---------- utiliti ---------- */
  const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const pad = n => String(n).padStart(2, '0');
  const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parseISO = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  const todayISO = () => iso(new Date());
  const addDays = (s, n) => { const d = parseISO(s); d.setDate(d.getDate() + n); return iso(d); };
  const weekStart = s => { const d = parseISO(s); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return iso(d); };
  const fmtDate = s => { const d = parseISO(s); return `${HARI[d.getDay()]}, ${d.getDate()} ${BULAN[d.getMonth()]} ${d.getFullYear()}`; };
  const dayKeyOf = s => { const g = parseISO(s).getDay(); return g >= 1 && g <= 5 ? DAYS[g - 1].key : null; };
  const fmtMin = m => { let h = Math.floor(m / 60); const mm = m % 60; if (h > 12) h -= 12; return `${h}.${pad(mm)}`; };
  const span = ivs => `${fmtMin(ivs[0].start)} - ${fmtMin(ivs[ivs.length - 1].end)}`;
  const uid = () => 'rl' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const ovl = (a, b) => a.start < b.end && b.start < a.end;

  function R() {
    if (!appData.relief) appData.relief = {};
    const r = appData.relief;
    if (!Array.isArray(r.absences)) r.absences = [];
    if (!Array.isArray(r.records)) r.records = [];
    r.settings = Object.assign({}, DEFAULTS, r.settings || {});
    if (!Array.isArray(r.settings.exclude)) r.settings.exclude = [];
    return r;
  }
  function save() { window.saveAllToStorage(true); }

  /* ---------- pilihan masa (gabungan masa slot KR & KS) ---------- */
  function timeOptions(kind) {
    const set = new Set();
    Object.values(STREAM_CONFIGS).forEach(cfg => {
      [cfg.mondayTimes, cfg.tueThuTimes, cfg.fridayTimes].forEach(list => list.forEach(str => {
        if (!str || !str.includes('-')) return;
        const [a, b] = str.split('-');
        set.add(parseClock(kind === 'from' ? a : b));
      }));
    });
    return [...set].sort((x, y) => x - y);
  }

  /* ---------- kehadiran ----------
     Mod awan (akaun sekolah): ketidakhadiran = cuti dalam Firestore (KP.absences).
     Tiada kelulusan: setiap cuti yang diisi terus mewujudkan keperluan relief.
     Mod luar talian: appData.relief.absences (direkod terus). */
  const cloud = () => !!(window.KP && window.KP.mode === 'cloud' && window.KP.absences);
  const allAbsences = any => (cloud() ? window.KP.absences(any) : R().absences);
  const inDate = (a, date) => date >= a.date && date <= (a.dateTo || a.date);
  const inWindow = (a, iv) => (a.from == null || iv.end > a.from) && (a.to == null || iv.start < a.to);
  const absencesOn = date => allAbsences(false).filter(a => inDate(a, date));
  const absentAt = (t, date, iv, any = false) => allAbsences(any).find(a => a.teacher === t && inDate(a, date) && inWindow(a, iv));
  const absWhen = a => (a.from == null && a.to == null ? 'Sepanjang hari' : `${a.from == null ? 'Awal' : fmtMin(a.from)} – ${a.to == null ? 'akhir hari' : fmtMin(a.to)}`);
  const absDates = a => (a.dateTo && a.dateTo !== a.date ? `${fmtDate(a.date)} – ${fmtDate(a.dateTo)}` : fmtDate(a.date));

  /* ---------- konteks satu tarikh ---------- */
  function makeCtx(date) {
    const P = collectTeacherPlacements();
    const info = {}; // guru -> { codes:Set('KR|BM'), classes:Set('RENDAH/T1/c1') }
    ['RENDAH', 'SEDERHANA'].forEach(sk => getGradeLevels(sk).forEach(g => {
      const gd = getGradeData(g.id, sk);
      gd.classes.forEach(cls => gd.subjects.forEach(subj => {
        if (subj.isGeneral) return;
        ((gd.assignments[cls.id] || {})[subj.id] || []).forEach(t => {
          const o = info[t] || (info[t] = { codes: new Set(), classes: new Set() });
          o.codes.add(`${sk}|${subj.code}`);
          o.classes.add(`${sk}/${g.id}/${cls.id}`);
        });
      }));
    }));
    return { date, dayKey: dayKeyOf(date), P, info };
  }
  const memberKey = (sk, m) => `${sk}/${m.gradeId}/${m.classId}`;
  const classLabel = (sk, m) => `${streamTag(sk)}${streamHasGrades(sk) ? ' ' + m.gradeShort : ''} ${m.className}`;

  /** Setiap slot mengajar yang kehilangan guru pada tarikh ctx.date. */
  function needs(ctx) {
    if (!ctx.dayKey) return [];
    const teachers = [...new Set(absencesOn(ctx.date).map(a => a.teacher))];
    const out = [];
    teachers.forEach(t => {
      const slots = {};
      (ctx.P[t] || []).forEach(p => {
        if (!p.iv || p.iv.day !== ctx.dayKey || !absentAt(t, ctx.date, p.iv)) return;
        const k = `${p.streamKey}|${p.cellKey}`;
        const s = slots[k] || (slots[k] = { streamKey: p.streamKey, cellKey: p.cellKey, iv: p.iv, members: [], codes: new Set() });
        if (!s.members.some(m => m.gradeId === p.gradeId && m.classId === p.classId)) {
          s.members.push({ gradeId: p.gradeId, gradeShort: p.gradeShort, classId: p.classId, className: p.className });
        }
        s.codes.add(p.subjCode);
      });
      const list = Object.values(slots).map(s => ({
        streamKey: s.streamKey, cells: [s.cellKey], ivs: [s.iv], members: s.members,
        subj: [...s.codes].join('/'), sig: s.members.map(m => memberKey(s.streamKey, m)).sort().join(',')
      })).sort((a, b) => a.streamKey.localeCompare(b.streamKey) || a.ivs[0].start - b.ivs[0].start);
      // Slot berturutan bagi kelas & subjek yang sama digabung menjadi satu keperluan
      const merged = [];
      list.forEach(n => {
        const last = merged[merged.length - 1];
        if (last && last.streamKey === n.streamKey && last.sig === n.sig && last.subj === n.subj && last.ivs[last.ivs.length - 1].end === n.ivs[0].start) {
          last.cells.push(n.cells[0]); last.ivs.push(n.ivs[0]);
        } else merged.push(n);
      });
      merged.forEach(n => out.push(Object.assign(n, {
        key: `${ctx.date}|${t}|${n.streamKey}|${n.cells[0]}`, date: ctx.date, absent: t,
        absence: absentAt(t, ctx.date, n.ivs[0]),
        classes: n.members.map(m => classLabel(n.streamKey, m)).join(' + '), time: span(n.ivs)
      })));
    });
    return out.sort((a, b) => a.ivs[0].start - b.ivs[0].start || a.classes.localeCompare(b.classes));
  }

  const recordsOn = date => R().records.filter(r => r.date === date);
  /** Buang rekod relief yang tidak lagi sepadan (cuti dipadam, jadual berubah). */
  function sync(ctx) {
    if (cloud() && !window.KP.leavesReady) return 0; // cuti belum dimuat: jangan buang rekod relief
    const keys = new Set(needs(ctx).map(n => n.key));
    const r = R(), before = r.records.length;
    r.records = r.records.filter(x => x.date !== ctx.date || keys.has(x.key));
    let pruned = 0;
    if (r.notes) Object.keys(r.notes).forEach(k => { if (k.startsWith(ctx.date + '|') && !keys.has(k)) { delete r.notes[k]; pruned++; } });
    return before - r.records.length + pruned;
  }
  const slotsOf = (list, t) => list.filter(r => r.reliefTeacher === t).reduce((a, r) => a + r.cells.length, 0);

  /** Senarai guru yang boleh mengganti, disusun ikut skor (dengan sebab). */
  function candidates(ctx, need) {
    const S = R().settings;
    const others = R().records.filter(r => r.key !== need.key);
    const today = others.filter(r => r.date === need.date);
    const wk = weekStart(need.date), month = need.date.slice(0, 7);
    const week = others.filter(r => weekStart(r.date) === wk);
    const monthList = others.filter(r => r.date.startsWith(month));
    const needClasses = new Set(need.members.map(m => memberKey(need.streamKey, m)));
    const first = need.ivs[0], last = need.ivs[need.ivs.length - 1];
    const out = [];
    appData.teachers.forEach(t => {
      if (t === need.absent || S.exclude.includes(t)) return;
      const mine = (ctx.P[t] || []).filter(p => p.iv && p.iv.day === ctx.dayKey);
      const busy = need.ivs.some(iv => absentAt(t, need.date, iv, true) || mine.some(p => ovl(p.iv, iv))
        || today.some(r => r.reliefTeacher === t && r.ivs.some(x => ovl(x, iv))));
      if (busy) return;
      const len = need.cells.length;
      const nToday = slotsOf(today, t), nWeek = slotsOf(week, t), nMonth = slotsOf(monthList, t);
      if (+S.maxPerDay && nToday + len > +S.maxPerDay) return;
      if (+S.maxPerWeek && nWeek + len > +S.maxPerWeek) return;
      const inf = ctx.info[t] || { codes: new Set(), classes: new Set() };
      const teachToday = new Set(mine.map(p => `${p.streamKey}|${p.cellKey}`)).size;
      const parts = [];
      if (teacherCanTeach(t, need.streamKey)) parts.push([`Aliran ${streamTag(need.streamKey)}`, +S.wStream]);
      if (need.subj.split('/').some(c => inf.codes.has(`${need.streamKey}|${c}`))) parts.push(['Subjek sama', +S.wSubject]);
      if (mine.some(p => needClasses.has(memberKey(p.streamKey, p)) && (p.iv.end === first.start || p.iv.start === last.end))) parts.push(['Waktu bersambung dengan kelas ini', +S.wCont]);
      if ([...needClasses].some(k => inf.classes.has(k))) parts.push(['Mengajar kelas ini', +S.wKnows]);
      if (nToday) parts.push([`${nToday} relief hari ini`, -S.wToday * nToday]);
      if (nMonth) parts.push([`${nMonth} relief bulan ini`, -S.wFair * nMonth]);
      if (teachToday) parts.push([`${teachToday} waktu mengajar hari ini`, -S.wLoad * teachToday]);
      const score = Math.round(parts.reduce((a, p) => a + p[1], 0) * 10) / 10;
      out.push({ teacher: t, score, parts, nMonth });
    });
    return out.sort((a, b) => b.score - a.score || a.nMonth - b.nMonth || a.teacher.localeCompare(b.teacher));
  }

  /** Kelas lain dalam aliran yang sama yang ada guru hadir pada semua slot berkenaan. */
  function mergeOptions(ctx, need) {
    const sk = need.streamKey, out = [];
    const taken = new Set(need.members.map(m => memberKey(sk, m)));
    const sameGrade = new Set(need.members.map(m => m.gradeId));
    getGradeLevels(sk).forEach(g => {
      const gd = getGradeData(g.id, sk);
      gd.classes.forEach(cls => {
        if (taken.has(`${sk}/${g.id}/${cls.id}`)) return;
        const tt = gd.timetables[cls.id] || {};
        const ok = need.cells.every((cellKey, i) => {
          const subjId = tt[cellKey];
          const subj = subjId && subjId !== BLANK_SLOT && gd.subjects.find(x => x.id === subjId);
          if (!subj || subj.isGeneral) return false;
          const ts = (gd.assignments[cls.id] || {})[subjId] || [];
          return ts.length && ts.every(t => !absentAt(t, need.date, need.ivs[i], true));
        });
        if (ok) out.push({ gradeId: g.id, classId: cls.id, name: classLabel(sk, { gradeShort: g.short, className: cls.name }), same: sameGrade.has(g.id) });
      });
    });
    return out.sort((a, b) => b.same - a.same || a.name.localeCompare(b.name));
  }

  function assign(need, { teacher = null, merge = null } = {}) {
    const r = R();
    r.records = r.records.filter(x => x.key !== need.key);
    if (!teacher && !merge) return;
    r.records.push({
      id: uid(), key: need.key, date: need.date, absent: need.absent, streamKey: need.streamKey,
      cells: need.cells.slice(), ivs: need.ivs.map(iv => ({ start: iv.start, end: iv.end })),
      classes: need.classes, subj: need.subj, time: need.time, reason: need.absence ? need.absence.reason : '',
      reliefTeacher: teacher, merge: merge ? { gradeId: merge.gradeId, classId: merge.classId, name: merge.name } : null
    });
  }

  /** Tamak: isi keperluan yang paling sedikit pilihan dahulu, skor semula selepas setiap pilihan. */
  function auto(ctx) {
    sync(ctx);
    const done = new Set(recordsOn(ctx.date).map(r => r.key));
    let open = needs(ctx).filter(n => !done.has(n.key));
    const res = { assigned: 0, merged: 0, left: 0 };
    while (open.length) {
      const scored = open.map(n => ({ n, c: candidates(ctx, n) }));
      scored.sort((a, b) => (a.c.length || 1e9) - (b.c.length || 1e9));
      const pick = scored.find(x => x.c.length);
      if (!pick) break;
      assign(pick.n, { teacher: pick.c[0].teacher });
      res.assigned++;
      open = open.filter(n => n !== pick.n);
    }
    open.forEach(n => {
      const m = mergeOptions(ctx, n);
      if (m.length) { assign(n, { merge: m[0] }); res.merged++; } else res.left++;
    });
    return res;
  }

  function message(ctx) {
    const rel = Object.fromEntries(recordsOn(ctx.date).map(r => [r.key, r]));
    const list = needs(ctx);
    const lines = ['*JADUAL RELIEF*', `_${fmtDate(ctx.date)}_`, 'Pendidikan Khas KP2027', ''];
    if (!list.length) return lines.concat('Tiada relief diperlukan.').join('\n');
    let lastHead = null;
    const missing = [];
    list.forEach(n => {
      const r = rel[n.key];
      const what = `${n.classes} · ${n.subj}`;
      const abs = `${n.absent}${n.absence ? ', ' + n.absence.reason : ''}`;
      if (!r) { missing.push(`• ${n.time}: ${what} (${abs})`); return; }
      if (n.time !== lastHead) { lines.push(`*${n.time}*`); lastHead = n.time; }
      lines.push(`• ${what} → ${r.reliefTeacher ? 'Cikgu ' + r.reliefTeacher : 'Gabung dengan ' + r.merge.name}`, `   _ganti ${abs}_`);
    });
    if (missing.length) lines.push('', '*Belum ada guru ganti:*', ...missing);
    lines.push('', 'Terima kasih cikgu 🙏');
    return lines.join('\n');
  }

  /* ---------- kemas kini nama / padam guru (dipanggil oleh fail utama) ---------- */
  window.reliefRenameTeacher = function (oldName, newName) {
    if (cloud() && window.KP.renameTeacher) window.KP.renameTeacher(oldName, newName);
    if (!appData.relief) return;
    const r = R();
    r.absences.forEach(a => { if (a.teacher === oldName) a.teacher = newName; });
    r.records.forEach(x => {
      if (x.absent === oldName) { x.absent = newName; x.key = x.key.replace(`|${oldName}|`, `|${newName}|`); }
      if (x.reliefTeacher === oldName) x.reliefTeacher = newName;
    });
    r.settings.exclude = r.settings.exclude.map(t => (t === oldName ? newName : t));
  };
  window.reliefDeleteTeacher = function (name) {
    if (!appData.relief) return;
    const r = R();
    r.absences = r.absences.filter(a => a.teacher !== name);
    r.records = r.records.filter(x => x.absent !== name && x.reliefTeacher !== name);
    r.settings.exclude = r.settings.exclude.filter(t => t !== name);
  };

  /* ---------- paparan ---------- */
  const card = (title, body, extra = '') => `<section class="bg-white rounded-2xl border border-slate-200/90 shadow-card overflow-hidden">
    <div class="px-5 py-3.5 border-b border-slate-100 flex flex-wrap items-center gap-2"><h2 class="inline-flex items-center gap-2 font-display font-bold text-sm sm:text-base text-slate-900">${title}</h2><span class="flex-1"></span>${extra}</div>
    <div class="p-5">${body}</div></section>`;
  const btn = (act, label, tone = 'plain', attrs = '') => {
    const cls = {
      plain: 'bg-white text-slate-700 border border-slate-300 hover:bg-slate-50',
      pri: 'bg-blue-600 text-white hover:bg-blue-700',
      ai: 'bg-gradient-to-r from-violet-600 to-indigo-600 text-white hover:from-violet-700 hover:to-indigo-700',
      danger: 'bg-white text-rose-600 border border-rose-200 hover:bg-rose-50'
    }[tone];
    return `<button type="button" data-ract="${act}" ${attrs} class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold ${cls} transition cursor-pointer">${label}</button>`;
  };
  const ic = n => `<i data-lucide="${n}" class="w-3.5 h-3.5"></i>`;
  const empty = t => `<div class="text-center text-sm text-slate-500 py-6">${t}</div>`;
  const inputCls = 'w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500';
  const optHtml = (v, l, sel) => `<option value="${esc(v)}"${sel ? ' selected' : ''}>${esc(l)}</option>`;

  function attendanceCard(ctx) {
    const list = allAbsences(true).filter(a => inDate(a, ctx.date));
    const teachers = appData.teachers || [];
    const fromOpts = optHtml('', 'Sepanjang hari / dari awal', true) + timeOptions('from').map(m => optHtml(m, fmtMin(m))).join('');
    const toOpts = optHtml('', 'Hingga akhir hari', true) + timeOptions('to').map(m => optHtml(m, fmtMin(m))).join('');
    const form = teachers.length ? `<form id="reliefAbsForm" class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        <label class="text-xs font-semibold text-slate-600 space-y-1"><span>Guru</span><select name="teacher" class="${inputCls}" required>${teachers.map(t => optHtml(t, t)).join('')}</select></label>
        <label class="text-xs font-semibold text-slate-600 space-y-1"><span>Tarikh</span><input type="date" name="date" value="${ctx.date}" class="${inputCls}" required></label>
        <label class="text-xs font-semibold text-slate-600 space-y-1"><span>Hingga tarikh (jika lebih sehari)</span><input type="date" name="dateTo" class="${inputCls}"></label>
        <label class="text-xs font-semibold text-slate-600 space-y-1"><span>Sebab</span><select name="reason" class="${inputCls}">${REASONS.map(r => optHtml(r, r)).join('')}</select></label>
        <label class="text-xs font-semibold text-slate-600 space-y-1"><span>Dari masa</span><select name="from" class="${inputCls}">${fromOpts}</select></label>
        <label class="text-xs font-semibold text-slate-600 space-y-1"><span>Hingga masa</span><select name="to" class="${inputCls}">${toOpts}</select></label>
        <label class="text-xs font-semibold text-slate-600 space-y-1 sm:col-span-2 lg:col-span-3"><span>Catatan</span><input name="note" maxlength="300" placeholder="cth. Kursus di PPD, MC dari Klinik Kesihatan" class="${inputCls}"></label>
        <div class="sm:col-span-2 lg:col-span-3 flex flex-wrap items-center gap-3"><button type="submit" class="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-blue-600 text-white hover:bg-blue-700 cursor-pointer">${ic('user-x')} Rekod Ketidakhadiran</button></div>
      </form>` : `<div class="text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded-xl p-3">Belum ada guru dalam Direktori Guru. Tambah guru di Langkah 2 dahulu.</div>`;
    const rows = list.length ? `<div class="mt-5 overflow-x-auto"><table class="w-full text-sm"><thead><tr class="text-left text-xs text-slate-500 border-b"><th class="py-2 pr-3">Guru</th><th class="py-2 pr-3">Sebab</th><th class="py-2 pr-3">Masa</th><th class="py-2 pr-3">Tarikh</th><th></th></tr></thead><tbody>
      ${list.map(a => `<tr class="border-b border-slate-100 align-top"><td class="py-2 pr-3 font-bold text-slate-800">${esc(a.teacher)}${a.note ? `<div class="text-xs font-normal text-slate-500">${esc(a.note)}</div>` : ''}</td>
        <td class="py-2 pr-3"><span class="px-2 py-0.5 rounded-md text-xs font-bold bg-amber-50 text-amber-700 border border-amber-200">${esc(a.reason)}</span></td>
        <td class="py-2 pr-3 text-slate-600">${absWhen(a)}</td><td class="py-2 pr-3 text-slate-600">${absDates(a)}</td>
        <td class="py-2 text-right">${!cloud() || window.KP.canDeleteLeave(a) ? btn('delAbs', ic('trash-2') + ' Padam', 'danger', `data-id="${a.id}"`) : ''}</td></tr>`).join('')}
      </tbody></table></div>` : `<div class="mt-4">${empty(`Tiada guru tidak hadir pada ${fmtDate(ctx.date)}.`)}</div>`;
    return card(`${ic('clipboard-list')} Kehadiran Guru`, form + rows);
  }

  function listTab(ctx) {
    if (!ctx.dayKey) return empty('Tarikh ini hujung minggu. Pilih hari Isnin hingga Jumaat.');
    const list = needs(ctx);
    if (!absencesOn(ctx.date).length) return empty('Tiada guru tidak hadir pada tarikh ini.');
    if (!list.length) return empty('Guru yang tidak hadir tiada kelas pada masa tersebut. Tiada relief diperlukan.');
    const rel = Object.fromEntries(recordsOn(ctx.date).map(r => [r.key, r]));
    const done = list.filter(n => rel[n.key]).length;
    const rows = list.map(n => {
      const r = rel[n.key], cands = candidates(ctx, n), merges = mergeOptions(ctx, n);
      const cur = r ? (r.reliefTeacher ? `t:${r.reliefTeacher}` : `m:${r.merge.gradeId}/${r.merge.classId}`) : '';
      let opts = optHtml('', '— Belum diagih —', !cur);
      if (r && r.reliefTeacher && !cands.some(c => c.teacher === r.reliefTeacher)) opts += optHtml(cur, `${r.reliefTeacher} (semasa)`, true);
      opts += cands.length ? `<optgroup label="Guru ganti (skor)">${cands.map(c => optHtml(`t:${c.teacher}`, `${c.teacher} · ${c.score}`, cur === `t:${c.teacher}`)).join('')}</optgroup>` : '';
      opts += merges.length ? `<optgroup label="Gabung kelas">${merges.map(m => optHtml(`m:${m.gradeId}/${m.classId}`, `Gabung dengan ${m.name}`, cur === `m:${m.gradeId}/${m.classId}`)).join('')}</optgroup>` : '';
      if (r && r.merge && !merges.some(m => `m:${m.gradeId}/${m.classId}` === cur)) opts += optHtml(cur, `Gabung dengan ${r.merge.name} (semasa)`, true);
      const chosen = r && r.reliefTeacher ? cands.find(c => c.teacher === r.reliefTeacher) : null;
      const why = chosen ? chosen.parts.map(p => `${p[0]} (${p[1] > 0 ? '+' : ''}${Math.round(p[1] * 10) / 10})`).join(' · ')
        : !cands.length && !merges.length ? '<span class="text-rose-600 font-semibold">Tiada guru kosong pada masa ini.</span>' : '';
      return `<tr class="border-b border-slate-100 align-top ${r ? '' : 'bg-amber-50/40'}">
        <td class="py-2.5 pr-3 whitespace-nowrap font-bold text-slate-800">${n.time}<div class="text-[11px] font-normal text-slate-500">${n.cells.length} slot</div></td>
        <td class="py-2.5 pr-3"><div class="font-semibold text-slate-800">${esc(n.classes)}</div><div class="text-xs text-slate-500">${esc(n.subj)}</div></td>
        <td class="py-2.5 pr-3"><div class="font-semibold text-slate-700">${esc(n.absent)}</div><div class="text-xs text-slate-500">${esc(n.absence ? n.absence.reason : '')}</div></td>
        <td class="py-2.5"><select data-rchg="pick" data-key="${esc(n.key)}" class="w-full max-w-[300px] px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs">${opts}</select><div class="text-[11px] text-slate-500 mt-1">${why}</div>
          <input data-rchg="note" data-key="${esc(n.key)}" value="${esc(noteOf(n.key))}" maxlength="80" placeholder="Nota slip (cth. ${r ? 'Bawa lembaran kerja' : DEFAULT_NOTE})" class="mt-1.5 w-full max-w-[300px] px-2.5 py-1 rounded-lg border border-slate-200 text-[11px]"></td></tr>`;
    }).join('');
    return `<div class="flex flex-wrap items-center gap-2 mb-3"><span class="text-sm text-slate-600"><b>${list.length}</b> keperluan relief · <b>${done}</b> sudah diagih · <b>${list.length - done}</b> belum</span><span class="flex-1"></span>
        ${btn('clear', ic('eraser') + ' Kosongkan', 'danger')}${btn('auto', ic('sparkles') + ' Agih Automatik', 'ai')}</div>
      <div class="overflow-x-auto"><table class="w-full text-sm"><thead><tr class="text-left text-xs text-slate-500 border-b"><th class="py-2 pr-3">Masa</th><th class="py-2 pr-3">Kelas · Subjek</th><th class="py-2 pr-3">Guru tidak hadir</th><th class="py-2">Guru ganti</th></tr></thead><tbody>${rows}</tbody></table></div>
      <div class="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-4">
        <div class="flex flex-wrap items-center gap-2 mb-2"><h3 class="font-bold text-sm text-slate-800">Mesej WhatsApp</h3><span class="flex-1"></span>${btn('print', ic('file-down') + ' Slip Relief (PDF)')}${btn('copy', ic('copy') + ' Salin Mesej', 'pri')}</div>
        <pre id="reliefWaText" class="whitespace-pre-wrap text-xs text-slate-700 font-mono bg-white border border-slate-200 rounded-lg p-3 max-h-72 overflow-auto">${esc(message(ctx))}</pre></div>`;
  }

  /** Ketersediaan: waktu guru tidak hadir (lajur) x semua guru (baris); klik "Kosong" untuk memilih guru ganti. */
  function availTab(ctx) {
    if (!ctx.dayKey) return empty('Tarikh ini hujung minggu. Pilih hari Isnin hingga Jumaat.');
    if (!absencesOn(ctx.date).length) return empty('Tiada guru tidak hadir pada tarikh ini. Cuti yang diisi guru akan muncul di sini secara automatik.');
    const all = needs(ctx);
    if (!all.length) return empty('Guru yang tidak hadir tiada kelas pada masa tersebut. Tiada relief diperlukan.');
    const S = R().settings;
    const recs = recordsOn(ctx.date);
    const rel = Object.fromEntries(recs.map(r => [r.key, r]));
    const absentNames = [...new Set(all.map(n => n.absent))];
    const done = all.filter(n => rel[n.key]).length;
    const legend = [['bg-emerald-50 text-emerald-700 border-emerald-300', 'Kosong (klik untuk pilih)'], ['bg-emerald-600 text-white border-emerald-600', 'Dipilih'],
      ['bg-slate-50 text-slate-500 border-slate-200', 'Mengajar'], ['bg-amber-50 text-amber-800 border-amber-300', 'Relief lain'], ['bg-rose-50 text-rose-700 border-rose-200', 'Tidak hadir / had penuh']]
      .map(([c, l]) => `<span class="inline-block px-2 py-0.5 rounded-md text-[11px] font-semibold border ${c}">${l}</span>`).join('');
    const status = (n, t, cands) => {
      const r = rel[n.key];
      if (r && r.reliefTeacher === t) return `<button type="button" data-ract="availPick" data-key="${esc(n.key)}" data-t="" title="Klik untuk batalkan" class="w-full px-1.5 py-1.5 rounded-lg text-[11px] font-bold bg-emerald-600 text-white hover:bg-emerald-700 cursor-pointer">✓ Dipilih</button>`;
      const c = cands.find(x => x.teacher === t);
      if (c) return `<button type="button" data-ract="availPick" data-key="${esc(n.key)}" data-t="${esc(t)}" title="${esc(c.parts.map(p => p[0]).join(' · ') || 'Kosong')}" class="w-full px-1.5 py-1.5 rounded-lg text-[11px] font-semibold border border-emerald-300 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 cursor-pointer">Kosong<span class="block text-[10px] font-normal text-emerald-600">skor ${c.score}</span></button>`;
      const box = (cls, text) => `<div class="px-1.5 py-1.5 rounded-lg text-[10px] leading-tight border ${cls}">${text}</div>`;
      if (S.exclude.includes(t)) return box('bg-slate-50 text-slate-400 border-slate-200', 'Dikecualikan');
      if (n.ivs.some(iv => absentAt(t, ctx.date, iv, true))) return box('bg-rose-50 text-rose-700 border-rose-200', 'Tidak hadir');
      const teach = (ctx.P[t] || []).find(p => p.iv && p.iv.day === ctx.dayKey && n.ivs.some(iv => ovl(p.iv, iv)));
      if (teach) return box('bg-slate-50 text-slate-500 border-slate-200', `${esc(classLabel(teach.streamKey, teach))}<br>${esc(teach.subjCode)}`);
      const other = recs.find(r => r.key !== n.key && r.reliefTeacher === t && r.ivs.some(x => n.ivs.some(iv => ovl(x, iv))));
      if (other) return box('bg-amber-50 text-amber-800 border-amber-300', `Relief ${esc(other.classes)}`);
      return box('bg-rose-50 text-rose-700 border-rose-200', 'Had relief penuh');
    };
    const blocks = absentNames.map(a => {
      const list = all.filter(n => n.absent === a);
      const abs = list[0].absence;
      const cands = list.map(n => candidates(ctx, n));
      const free = t => cands.reduce((k, cs) => k + (cs.some(c => c.teacher === t) ? 1 : 0), 0);
      const best = t => Math.max(-1e9, ...cands.map(cs => (cs.find(c => c.teacher === t) || { score: -1e9 }).score));
      const rows = (appData.teachers || []).filter(t => t !== a)
        .sort((x, y) => free(y) - free(x) || best(y) - best(x) || x.localeCompare(y));
      const head = list.map(n => {
        const r = rel[n.key];
        const who = r ? (r.reliefTeacher ? `<div class="mt-1 text-[10px] font-bold text-emerald-700">→ ${esc(r.reliefTeacher)}</div>` : `<div class="mt-1 text-[10px] font-bold text-violet-700">Gabung ${esc(r.merge.name)}</div>`) : '<div class="mt-1 text-[10px] font-bold text-amber-700">Belum diagih</div>';
        return `<th class="p-2 align-top text-left min-w-[120px] border-l border-slate-200 ${r ? 'bg-emerald-50/60' : 'bg-amber-50/60'}"><div class="text-xs font-bold text-slate-900">${n.time}</div><div class="text-[11px] font-semibold text-slate-700">${esc(n.classes)}</div><div class="text-[11px] text-slate-500">${esc(n.subj)}</div>${who}</th>`;
      }).join('');
      const body = rows.map(t => `<tr class="border-t border-slate-100"><td class="p-2 pr-3 text-xs font-semibold text-slate-800 whitespace-nowrap sticky left-0 bg-white">${esc(t)}<span class="block text-[10px] font-normal text-slate-400">${free(t)}/${list.length} waktu kosong</span></td>
        ${list.map((n, i) => `<td class="p-1.5 border-l border-slate-100 align-middle">${status(n, t, cands[i])}</td>`).join('')}</tr>`).join('');
      return `<div class="rounded-xl border border-slate-200 overflow-hidden">
        <div class="px-4 py-2.5 bg-rose-50 border-b border-rose-100 flex flex-wrap items-center gap-2"><span class="font-bold text-sm text-rose-800">${esc(a)}</span>
          <span class="text-xs text-rose-700">${esc(abs ? abs.reason : '')} · ${abs ? absWhen(abs) : ''}</span><span class="flex-1"></span><span class="text-xs text-slate-600">${list.length} waktu perlu diganti</span></div>
        <div class="overflow-x-auto"><table class="text-sm w-full"><thead><tr><th class="p-2 text-left text-[11px] text-slate-500 sticky left-0 bg-white">Guru</th>${head}</tr></thead><tbody>${body}</tbody></table></div></div>`;
    }).join('');
    return `<div class="flex flex-wrap items-center gap-2 mb-3"><span class="text-sm text-slate-600"><b>${all.length}</b> waktu perlu diganti · <b>${done}</b> sudah diagih · <b>${all.length - done}</b> belum</span><span class="flex-1"></span>
        ${btn('print', ic('file-down') + ' Slip Relief (PDF)')}${btn('clear', ic('eraser') + ' Kosongkan', 'danger')}${btn('auto', ic('sparkles') + ' Agih Automatik', 'ai')}</div>
      <div class="flex flex-wrap gap-1.5 mb-3">${legend}</div>
      <div class="space-y-4">${blocks}</div>
      <p class="text-[11px] text-slate-500 mt-3">Guru disusun ikut bilangan waktu kosong, kemudian skor (subjek sama, mengajar kelas ini, kesaksamaan). Gabung kelas dan mesej WhatsApp ada di tab <b>Senarai Relief</b>.</p>`;
  }

  function gridTab(ctx) {
    if (!ctx.dayKey) return empty('Tarikh ini hujung minggu.');
    const rel = recordsOn(ctx.date);
    const teachers = appData.teachers || [];
    if (!teachers.length) return empty('Belum ada guru.');
    const chip = (cls, text) => `<span class="inline-block px-2 py-0.5 rounded-md text-[11px] font-semibold border ${cls}">${esc(text)}</span>`;
    return `<div class="flex flex-wrap gap-2 mb-3 text-[11px]">${chip('bg-blue-50 text-blue-700 border-blue-200', 'Mengajar')}${chip('bg-amber-50 text-amber-800 border-amber-300', 'Relief')}${chip('bg-rose-50 text-rose-700 border-rose-200', 'Tidak hadir')}</div>
      <div class="divide-y divide-slate-100">${teachers.map(t => {
        const items = [];
        (ctx.P[t] || []).filter(p => p.iv && p.iv.day === ctx.dayKey).forEach(p => {
          const k = `${p.streamKey}|${p.cellKey}`;
          if (items.some(x => x.k === k)) { items.find(x => x.k === k).text += ` + ${p.className}`; return; }
          const off = absentAt(t, ctx.date, p.iv);
          items.push({ k, start: p.iv.start, cls: off ? 'bg-rose-50 text-rose-700 border-rose-200 line-through' : 'bg-blue-50 text-blue-700 border-blue-200', text: `${fmtMin(p.iv.start)}-${fmtMin(p.iv.end)} ${classLabel(p.streamKey, p)} · ${p.subjCode}` });
        });
        rel.filter(r => r.reliefTeacher === t).forEach(r => items.push({ start: r.ivs[0].start, cls: 'bg-amber-50 text-amber-800 border-amber-300', text: `${r.time} Relief ${r.classes} · ${r.subj}` }));
        items.sort((a, b) => a.start - b.start);
        const abs = absencesOn(ctx.date).filter(a => a.teacher === t);
        const n = slotsOf(rel, t);
        return `<div class="py-2.5 flex flex-col sm:flex-row gap-2"><div class="sm:w-48 shrink-0 font-bold text-sm text-slate-800">${esc(t)}${n ? ` <span class="text-[11px] font-bold text-amber-700">(${n} relief)</span>` : ''}
            ${abs.map(a => `<div class="text-[11px] font-semibold text-rose-600">Tidak hadir: ${esc(a.reason)} · ${absWhen(a)}</div>`).join('')}</div>
          <div class="flex flex-wrap gap-1.5">${items.length ? items.map(x => chip(x.cls, x.text)).join('') : '<span class="text-xs text-slate-400">Tiada kelas — kosong sepanjang hari</span>'}</div></div>`;
      }).join('')}</div>`;
  }

  function statsTab() {
    const ym = UI.month;
    const r = R();
    const rows = (appData.teachers || []).map(t => {
      const mine = r.records.filter(x => x.reliefTeacher === t && x.date.startsWith(ym));
      return { t, slots: mine.reduce((a, x) => a + x.cells.length, 0), count: mine.length };
    }).sort((a, b) => b.slots - a.slots || a.t.localeCompare(b.t));
    const total = rows.reduce((a, x) => a + x.slots, 0);
    const active = rows.filter(x => !r.settings.exclude.includes(x.t));
    const avg = active.length ? (total / active.length).toFixed(1) : '0';
    const max = Math.max(1, ...rows.map(x => x.slots));
    return `<div class="flex flex-wrap items-center gap-2 mb-3"><input type="month" data-rchg="month" value="${ym}" class="px-3 py-1.5 rounded-xl border border-slate-300 text-sm">
        <span class="text-sm text-slate-600">${total} slot relief · purata ${avg} seorang</span><span class="flex-1"></span>${btn('csv', ic('download') + ' Muat Turun CSV')}</div>
      ${rows.length ? `<table class="w-full text-sm"><thead><tr class="text-left text-xs text-slate-500 border-b"><th class="py-2 pr-3">Guru</th><th class="py-2 pr-3 w-1/2"></th><th class="py-2 pr-3 text-right">Slot</th><th class="py-2 text-right">Kali</th></tr></thead><tbody>
        ${rows.map(x => `<tr class="border-b border-slate-100"><td class="py-2 pr-3 font-semibold text-slate-800">${esc(x.t)}${r.settings.exclude.includes(x.t) ? ' <span class="text-[11px] text-slate-400">dikecualikan</span>' : ''}</td>
          <td class="py-2 pr-3"><div class="h-2 rounded-full bg-slate-100"><div class="h-2 rounded-full bg-amber-500" style="width:${(x.slots / max) * 100}%"></div></div></td>
          <td class="py-2 pr-3 text-right font-bold">${x.slots}</td><td class="py-2 text-right text-slate-500">${x.count}</td></tr>`).join('')}</tbody></table>` : empty('Belum ada guru.')}`;
  }

  function settingsCard() {
    const S = R().settings;
    const body = UI.settings ? `<form id="reliefSettingsForm" class="space-y-4">
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label class="text-xs font-semibold text-slate-600 space-y-1"><span>Had relief sehari (slot, 0 = tiada had)</span><input type="number" min="0" name="maxPerDay" value="${S.maxPerDay}" class="${inputCls}"></label>
          <label class="text-xs font-semibold text-slate-600 space-y-1"><span>Had relief seminggu (slot, 0 = tiada had)</span><input type="number" min="0" name="maxPerWeek" value="${S.maxPerWeek}" class="${inputCls}"></label>
        </div>
        <div><div class="text-xs font-bold text-slate-700 mb-2">Pemberat skor guru ganti</div><div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          ${WEIGHTS.map(([k, l]) => `<label class="text-xs font-semibold text-slate-600 space-y-1"><span>${l}</span><input type="number" step="0.5" min="0" name="${k}" value="${S[k]}" class="${inputCls}"></label>`).join('')}</div></div>
        <div><div class="text-xs font-bold text-slate-700 mb-2">Kecualikan daripada relief</div><div class="flex flex-wrap gap-2">
          ${(appData.teachers || []).map(t => `<label class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-slate-200 text-xs cursor-pointer"><input type="checkbox" name="exclude" value="${esc(t)}"${S.exclude.includes(t) ? ' checked' : ''}> ${esc(t)}</label>`).join('') || '<span class="text-xs text-slate-400">Belum ada guru.</span>'}</div></div>
        <div class="flex gap-2"><button type="submit" class="px-4 py-2 rounded-xl text-xs font-bold bg-blue-600 text-white hover:bg-blue-700 cursor-pointer">Simpan Peraturan</button>${btn('resetSettings', 'Tetapan Asal')}</div>
      </form>` : `<p class="text-xs text-slate-500">Had sehari: <b>${+S.maxPerDay || 'tiada'}</b> · Had seminggu: <b>${+S.maxPerWeek || 'tiada'}</b> · Dikecualikan: <b>${S.exclude.length ? esc(S.exclude.join(', ')) : 'tiada'}</b></p>`;
    return card(`${ic('sliders-horizontal')} Peraturan Relief`, body, btn('toggleSettings', UI.settings ? 'Tutup' : 'Ubah'));
  }

  window.renderReliefView = function () {
    const view = document.getElementById('viewRelief');
    if (!view) return;
    UI.date = UI.date || todayISO();
    UI.month = UI.month || UI.date.slice(0, 7);
    const ctx = makeCtx(UI.date);
    if (sync(ctx)) save();
    const tabs = [['avail', 'Guru Kosong'], ['list', 'Senarai Relief'], ['grid', 'Semua Guru'], ['stats', 'Statistik Kesaksamaan']];
    const body = UI.tab === 'avail' ? availTab(ctx) : UI.tab === 'list' ? listTab(ctx) : UI.tab === 'grid' ? gridTab(ctx) : statsTab();
    view.innerHTML = `
      <section class="bg-gradient-to-r from-slate-900 via-slate-800 to-amber-900 text-white rounded-2xl shadow-card p-5 flex flex-col md:flex-row md:items-center gap-4">
        <div class="flex-1"><h2 class="font-display font-bold text-lg">Relief Guru</h2>
          <p class="text-xs text-slate-300 mt-1">Rekod guru tidak hadir, kemudian agih guru ganti. Semakan masa merentasi Kefungsian Rendah & Sederhana.</p></div>
        <div class="flex items-center gap-2">
          <button type="button" data-ract="prevDay" class="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer" title="Hari sebelum">${ic('chevron-left')}</button>
          <input type="date" data-rchg="date" value="${UI.date}" class="px-3 py-2 rounded-xl text-sm text-slate-900">
          <button type="button" data-ract="nextDay" class="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer" title="Hari berikut">${ic('chevron-right')}</button>
          <button type="button" data-ract="today" class="px-3 py-2 rounded-xl text-xs font-bold bg-white/10 hover:bg-white/20 cursor-pointer">Hari ini</button>
        </div>
      </section>
      <div class="text-sm font-bold text-slate-700">${fmtDate(UI.date)}</div>
      ${attendanceCard(ctx)}
      ${card(`${ic('repeat')} Relief`, `<div class="inline-flex flex-wrap p-1 rounded-xl bg-slate-100 border border-slate-200 gap-1 mb-4">${tabs.map(([k, l]) =>
        `<button type="button" data-ract="tab" data-tab="${k}" class="px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${UI.tab === k ? 'bg-white text-amber-700 shadow-2xs' : 'text-slate-600 hover:text-slate-900'}">${l}</button>`).join('')}</div>${body}`)}
      ${settingsCard()}`;
    lucide.createIcons({ root: view });
  };

  /* ---------- tindakan ---------- */
  function rerender(msg, type) { save(); window.renderReliefView(); if (msg) showToast(msg, type || 'success'); }
  function needByKey(key) { return needs(makeCtx(UI.date)).find(n => n.key === key); }

  function copyText(text) {
    const done = () => showToast('Mesej disalin. Tampal dalam WhatsApp.', 'success');
    if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(text).then(done, () => fallback());
    fallback();
    function fallback() {
      const ta = document.createElement('textarea');
      ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); done(); } catch (e) { showToast('Gagal menyalin. Pilih teks dan salin secara manual.', 'error'); }
      ta.remove();
    }
  }

  /* ---------- slip relief (PDF) ---------- */
  const DEFAULT_NOTE = 'Ketua Kelas / Pengawas';
  const noteOf = key => (R().notes && R().notes[key]) || '';
  /** Nombor waktu (rehat tidak dikira) dan masa bagi satu petak. */
  function periodOf(streamKey, cellKey) {
    const [day, colStr] = cellKey.split('-');
    const col = +colStr, cfg = STREAM_CONFIGS[streamKey];
    const str = getSlotTimeStr(streamKey, day, col) || '';
    return { no: col < cfg.recessCol ? col + 1 : col, time: str.replace(/\s*-\s*/, ' – ') };
  }
  function printSlip() {
    const ctx = makeCtx(UI.date);
    if (!ctx.dayKey) return showToast('Tarikh ini hujung minggu.', 'warning');
    const list = needs(ctx);
    if (!list.length) return showToast('Tiada relief diperlukan pada tarikh ini.', 'warning');
    const rel = Object.fromEntries(recordsOn(UI.date).map(r => [r.key, r]));
    const info = Object.assign({}, appData.schoolInfo || {});
    const school = info.name || (window.KP && window.KP.school && window.KP.school.name) || '';
    const now = new Date();
    const printed = `${now.getDate()}/${now.getMonth() + 1}/${now.getFullYear()} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    const by = window.KP && window.KP.member ? `${window.KP.member.name || ''}${window.KP.roleLabel ? ' (' + window.KP.roleLabel + ')' : ''}` : '';

    // Satu baris bagi setiap waktu, dikumpul ikut guru tidak hadir
    const groups = [];
    list.forEach(n => {
      let g = groups.find(x => x.teacher === n.absent);
      if (!g) { g = { teacher: n.absent, absence: n.absence, rows: [] }; groups.push(g); }
      const r = rel[n.key];
      n.cells.forEach(cellKey => {
        const p = periodOf(n.streamKey, cellKey);
        g.rows.push({
          p, subj: n.subj, classes: n.classes, done: !!r,
          sub: r ? (r.reliefTeacher || `Gabung dengan ${r.merge.name}`) : '',
          note: noteOf(n.key) || (r ? '' : DEFAULT_NOTE)
        });
      });
    });
    groups.forEach(g => g.rows.sort((a, b) => a.p.no - b.p.no));
    groups.sort((a, b) => a.rows[0].p.no - b.rows[0].p.no || a.teacher.localeCompare(b.teacher));
    const total = groups.reduce((k, g) => k + g.rows.length, 0);
    const done = groups.reduce((k, g) => k + g.rows.filter(r => r.done).length, 0);
    // [3,4,7,8,9] -> "3–4, 7–9"
    const range = rows => {
      const ns = [...new Set(rows.map(r => r.p.no))].sort((x, y) => x - y), out = [];
      ns.forEach(n => { const last = out[out.length - 1]; if (last && n === last[1] + 1) last[1] = n; else out.push([n, n]); });
      return out.map(([x, y]) => (x === y ? `${x}` : `${x}–${y}`)).join(', ');
    };
    const absentLine = absencesOn(UI.date).map(a => {
      const g = groups.find(x => x.teacher === a.teacher);
      return `<b>${esc(a.teacher)}</b> <span class="mut">(${esc(a.reason)}${g ? ', waktu ' + range(g.rows) : a.from == null && a.to == null ? '' : ', ' + absWhen(a)})</span>`;
    }).join(' · ');
    const tally = {};
    groups.forEach(g => g.rows.forEach(r => { if (r.done && !r.sub.startsWith('Gabung')) tally[r.sub] = (tally[r.sub] || 0) + 1; }));
    const body = groups.map(g => g.rows.map((r, i) => `<tr class="${r.done ? '' : 'open'}${i === 0 ? ' first' : ''}">
        ${i === 0 ? `<td class="abs" rowspan="${g.rows.length}"><div class="nm">${esc(g.teacher)}</div>${g.absence ? `<div class="mut">${esc(g.absence.reason)}</div>` : ''}</td>` : ''}
        <td class="wk"><div class="no">${r.p.no}</div><div class="tm">${esc(r.p.time)}</div></td>
        <td class="c">${esc(r.subj)}</td><td class="c">${esc(r.classes)}</td>
        <td class="sub">${r.sub ? esc(r.sub) : '<span class="dash">—</span>'}</td>
        <td class="note">${esc(r.note)}</td><td class="sign"></td></tr>`).join('')).join('');
    const w = openPrintPreview(`Slip_Relief_${UI.date}`);
    w.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>Slip Relief ${UI.date}</title><style>
      @page { size: A4 portrait; margin: 12mm; }
      * { box-sizing: border-box; }
      body { margin: 0; font-family: Arial, Helvetica, sans-serif; color: #0f172a; font-size: 10.5pt; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
      .hd { display: flex; align-items: center; gap: 14px; border-bottom: 2.5px solid #0f172a; padding-bottom: 8px; }
      .hd img { height: 58px; width: auto; }
      .hd .t { flex: 1; } .sch { font-size: 10pt; font-weight: bold; text-transform: uppercase; letter-spacing: .3px; }
      h1 { margin: 2px 0 0; font-size: 20pt; letter-spacing: .5px; } .date { font-size: 12pt; margin-top: 2px; }
      .stats { display: flex; gap: 8px; margin: 10px 0 8px; }
      .stat { flex: 1; border: 1px solid #cbd5e1; border-radius: 8px; padding: 6px 10px; } .stat b { display: block; font-size: 16pt; } .stat span { font-size: 8.5pt; color: #475569; }
      .stat.warn { border-color: #f59e0b; background: #fffbeb; }
      .absbox { border: 1px solid #fecaca; background: #fff1f2; border-radius: 8px; padding: 7px 10px; font-size: 9.5pt; line-height: 1.5; }
      .absbox .lbl { font-weight: bold; color: #9f1239; font-size: 8.5pt; text-transform: uppercase; letter-spacing: .4px; display: block; margin-bottom: 2px; }
      table { width: 100%; border-collapse: collapse; margin-top: 10px; }
      th { background: #0f172a; color: #fff; font-size: 8.5pt; text-transform: uppercase; letter-spacing: .4px; padding: 6px 6px; text-align: left; }
      td { border-bottom: 1px solid #e2e8f0; padding: 6px; vertical-align: middle; }
      tr.first td { border-top: 1.5px solid #64748b; }
      tr.open td:not(.abs) { background: #fffbeb; }
      td.abs { background: #f8fafc; border-right: 1px solid #e2e8f0; width: 24%; } .nm { font-weight: bold; font-size: 10.5pt; }
      td.wk { width: 13%; text-align: center; } .no { font-size: 15pt; font-weight: bold; line-height: 1; } .tm { font-size: 7.5pt; color: #475569; margin-top: 2px; }
      td.c { font-weight: bold; } td.sub { font-weight: bold; font-size: 10.5pt; color: #065f46; } .dash { color: #b45309; }
      td.note { font-size: 8.5pt; color: #334155; width: 15%; } td.sign { width: 11%; }
      .mut { color: #64748b; font-size: 8.5pt; font-weight: normal; }
      .tally { margin-top: 10px; font-size: 9pt; } .tally b { font-size: 8.5pt; text-transform: uppercase; letter-spacing: .4px; color: #475569; }
      .chip { display: inline-block; border: 1px solid #a7f3d0; background: #ecfdf5; border-radius: 6px; padding: 1px 7px; margin: 2px 3px 0 0; }
      .signs { display: flex; gap: 40px; margin-top: 28px; font-size: 9pt; } .signs div { flex: 1; border-top: 1px solid #0f172a; padding-top: 4px; }
      .ft { margin-top: 14px; display: flex; justify-content: space-between; font-size: 8pt; color: #64748b; border-top: 1px solid #e2e8f0; padding-top: 5px; }
      tr { page-break-inside: avoid; }
    </style></head><body>
      <div class="hd">${appData.schoolLogo ? `<img src="${appData.schoolLogo}" alt="">` : ''}<div class="t">
        ${school ? `<div class="sch">${esc(school)}</div>` : ''}<h1>JADUAL GURU GANTI (RELIEF)</h1><div class="date">${esc(fmtDate(UI.date))}</div></div></div>
      <div class="stats"><div class="stat"><b>${groups.length}</b><span>Guru tidak hadir (ada kelas)</span></div><div class="stat"><b>${total}</b><span>Waktu perlu diganti</span></div>
        <div class="stat"><b>${done}</b><span>Sudah ada guru ganti</span></div><div class="stat${total - done ? ' warn' : ''}"><b>${total - done}</b><span>Belum diganti</span></div></div>
      <div class="absbox"><span class="lbl">Guru tidak hadir hari ini</span>${absentLine || '—'}</div>
      <table><thead><tr><th>Tidak Hadir</th><th style="text-align:center">Waktu</th><th>Subjek</th><th>Kelas</th><th>Guru Ganti</th><th>Nota</th><th>T/tangan</th></tr></thead><tbody>${body}</tbody></table>
      ${Object.keys(tally).length ? `<div class="tally"><b>Tugas guru ganti:</b> ${Object.entries(tally).sort((a, b) => b[1] - a[1]).map(([t, n]) => `<span class="chip">${esc(t)} · ${n} waktu</span>`).join('')}</div>` : ''}
      <div class="signs"><div>Disediakan oleh${by ? ': ' + esc(by) : ''}</div><div>Disahkan: GPK Pendidikan Khas</div></div>
      <div class="ft"><span>Dicetak: ${printed}</span><span>${esc([school, info.address].filter(Boolean).join(', ')) || 'Jadual KP2027 Pendidikan Khas'}</span></div>
    </body></html>`);
    w.document.close();
  }

  function downloadCSV() {
    const list = R().records.filter(r => r.date.startsWith(UI.month)).sort((a, b) => a.date.localeCompare(b.date) || a.ivs[0].start - b.ivs[0].start);
    if (!list.length) return showToast('Tiada rekod relief untuk bulan ini.', 'warning');
    const head = ['Tarikh', 'Masa', 'Slot', 'Kelas', 'Subjek', 'Guru tidak hadir', 'Sebab', 'Guru ganti', 'Gabung dengan'];
    const rows = list.map(r => [r.date, r.time, r.cells.length, r.classes, r.subj, r.absent, r.reason || '', r.reliefTeacher || '', r.merge ? r.merge.name : '']);
    downloadTextFile(`Relief_${UI.month}.csv`, '﻿' + [head, ...rows].map(row => row.map(escapeCSVField).join(',')).join('\n'), 'text/csv;charset=utf-8');
  }

  const ACT = {
    prevDay: () => { UI.date = addDays(UI.date, -1); window.renderReliefView(); },
    nextDay: () => { UI.date = addDays(UI.date, 1); window.renderReliefView(); },
    today: () => { UI.date = todayISO(); window.renderReliefView(); },
    tab: el => { UI.tab = el.dataset.tab; window.renderReliefView(); },
    toggleSettings: () => { UI.settings = !UI.settings; window.renderReliefView(); },
    resetSettings: () => { R().settings = Object.assign({}, DEFAULTS, { exclude: R().settings.exclude }); UI.settings = false; rerender('Peraturan relief dikembalikan kepada tetapan asal.', 'info'); },
    delAbs: el => {
      if (cloud()) {
        const a = window.KP.absences(true).find(x => x.id === el.dataset.id);
        if (!a) return;
        return openConfirmModal('Padam Rekod Ketidakhadiran?', `Rekod ${a.teacher} (${a.reason}, ${absDates(a)}) akan dipadam. Relief berkaitan juga akan dibuang.`, () =>
          window.KP.deleteLeave(a.id).then(() => showToast('Rekod ketidakhadiran dipadam.', 'info'), e => showToast(e.code === 'permission-denied' ? 'Tiada kebenaran.' : e.message, 'error')));
      }
      const a = R().absences.find(x => x.id === el.dataset.id);
      if (!a) return;
      openConfirmModal('Padam Rekod Ketidakhadiran?', `Rekod ${a.teacher} (${a.reason}, ${absDates(a)}) akan dipadam. Relief berkaitan juga akan dibuang.`, () => {
        const r = R();
        r.absences = r.absences.filter(x => x.id !== a.id);
        for (let d = a.date; d <= (a.dateTo || a.date); d = addDays(d, 1)) sync(makeCtx(d));
        rerender('Rekod ketidakhadiran dipadam.', 'info');
      });
    },
    availPick: el => {
      const n = needByKey(el.dataset.key);
      if (!n) return;
      const t = el.dataset.t || null;
      assign(n, t ? { teacher: t } : {});
      rerender(t ? `${t} menggantikan ${n.absent} (${n.time}, ${n.classes}).` : 'Pilihan guru ganti dibatalkan.', t ? 'success' : 'info');
    },
    auto: () => {
      const res = auto(makeCtx(UI.date));
      rerender(`Agihan automatik: ${res.assigned} guru ganti, ${res.merged} gabung kelas${res.left ? `, ${res.left} tiada pilihan` : ''}.`, res.left ? 'warning' : 'success');
    },
    clear: () => {
      if (!recordsOn(UI.date).length) return showToast('Tiada relief untuk dikosongkan.', 'info');
      openConfirmModal('Kosongkan Relief?', `Semua agihan relief pada ${fmtDate(UI.date)} akan dibuang. Rekod ketidakhadiran kekal.`, () => {
        R().records = R().records.filter(r => r.date !== UI.date);
        rerender('Agihan relief dikosongkan.', 'info');
      });
    },
    copy: () => copyText(message(makeCtx(UI.date))),
    print: printSlip,
    csv: downloadCSV
  };

  function onClick(e) {
    const el = e.target.closest('[data-ract]');
    if (!el || !ACT[el.dataset.ract]) return;
    ACT[el.dataset.ract](el);
  }
  function onChange(e) {
    const el = e.target.closest('[data-rchg]');
    if (!el) return;
    const k = el.dataset.rchg;
    if (k === 'date') { if (el.value) { UI.date = el.value; UI.month = el.value.slice(0, 7); } window.renderReliefView(); }
    else if (k === 'month') { UI.month = el.value || UI.month; window.renderReliefView(); }
    else if (k === 'note') {
      const r = R();
      if (!r.notes) r.notes = {};
      const v = el.value.trim();
      if (v) r.notes[el.dataset.key] = v; else delete r.notes[el.dataset.key];
      save();
      showToast('Nota slip disimpan.', 'success');
    }
    else if (k === 'pick') {
      const need = needByKey(el.dataset.key);
      if (!need) return window.renderReliefView();
      const v = el.value;
      if (!v) assign(need);
      else if (v.startsWith('t:')) assign(need, { teacher: v.slice(2) });
      else {
        const [gradeId, classId] = v.slice(2).split('/');
        const m = mergeOptions(makeCtx(UI.date), need).find(x => x.gradeId === gradeId && x.classId === classId);
        const old = recordsOn(UI.date).find(r => r.key === need.key);
        assign(need, { merge: m || (old && old.merge) });
      }
      rerender();
    }
  }
  function onSubmit(e) {
    const form = e.target;
    if (form.id === 'reliefAbsForm') {
      e.preventDefault();
      const f = form.elements;
      const from = f.from.value === '' ? null : +f.from.value, to = f.to.value === '' ? null : +f.to.value;
      if (from != null && to != null && to <= from) return showToast('"Hingga masa" mesti selepas "Dari masa".', 'warning');
      if (f.dateTo.value && f.dateTo.value < f.date.value) return showToast('"Hingga tarikh" mesti selepas tarikh mula.', 'warning');
      const a = { id: uid(), teacher: f.teacher.value, date: f.date.value, dateTo: f.dateTo.value || null, from, to, reason: f.reason.value, note: f.note.value.trim() };
      const clash = allAbsences(true).find(x => x.teacher === a.teacher && a.date <= (x.dateTo || x.date) && (a.dateTo || a.date) >= x.date
        && (x.from == null || a.to == null || a.to > x.from) && (x.to == null || a.from == null || a.from < x.to));
      if (clash) return showToast(`${a.teacher} sudah direkod tidak hadir (${clash.reason}, ${absDates(clash)}).`, 'warning');
      UI.date = a.date; UI.month = a.date.slice(0, 7);
      if (cloud()) {
        window.KP.recordLeave(a).then(() => {
          window.renderReliefView();
          showToast(`${a.teacher} direkod tidak hadir (${a.reason}).`, 'success');
        }, e => showToast(e.code === 'permission-denied' ? 'Tiada kebenaran merekod ketidakhadiran.' : e.message, 'error'));
        return;
      }
      R().absences.push(a);
      rerender(`${a.teacher} direkod tidak hadir (${a.reason}).`);
    } else if (form.id === 'reliefSettingsForm') {
      e.preventDefault();
      const f = form.elements, S = R().settings;
      ['maxPerDay', 'maxPerWeek', ...WEIGHTS.map(w => w[0])].forEach(k => { const v = Number(f[k].value); S[k] = Number.isFinite(v) && v >= 0 ? v : DEFAULTS[k]; });
      S.exclude = [...form.querySelectorAll('input[name="exclude"]:checked')].map(x => x.value);
      UI.settings = false;
      rerender('Peraturan relief disimpan.');
    }
  }

  window.ReliefHelpers = { REASONS, timeOptions, fmtMin, fmtDate, todayISO, absWhen };

  /* ---------- tab "Relief Guru" dalam navigasi langkah ---------- */
  const TAB_ON = 'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer bg-white text-amber-700 shadow-2xs';
  const TAB_OFF = 'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer text-slate-600 hover:text-slate-900';
  const origSwitch = window.switchStep;
  window.switchStep = function (stepNum) {
    const view = document.getElementById('viewRelief'), tab = document.getElementById('tabStepRelief');
    if (stepNum === 3) {
      origSwitch(3); // sembunyikan paparan langkah 1-3 dan tetapkan currentStep = 3
      view.classList.remove('hidden');
      tab.className = TAB_ON;
      window.renderReliefView();
      return;
    }
    view.classList.add('hidden');
    tab.className = TAB_OFF;
    origSwitch(stepNum);
  };

  document.addEventListener('DOMContentLoaded', () => {
    const view = document.getElementById('viewRelief');
    view.addEventListener('click', onClick);
    view.addEventListener('change', onChange);
    view.addEventListener('submit', onSubmit);
    document.getElementById('tabStepRelief').addEventListener('click', () => window.switchStep(3));
  });
})();
