/* =============================================================================
 * TEMPLAT PDF (ikut templat sekolah: JW KELAS, JW GURU, ANALISIS KESELURUHAN JW GURU)
 * - exportAllClassesPDF(onlyClassId)            -> Jadual Waktu Kelas
 * - exportTeachersPDF(name|null, includeAnalysis)
 *     includeAnalysis = false -> Jadual Waktu Guru
 *     includeAnalysis = true  -> Analisis Keseluruhan Jadual Waktu Guru (panel Subjek / Jumlah)
 * Landskap Letter, satu muka surat setiap kelas / guru. Slot berturutan yang sama
 * digabung (colspan), lajur rehat memaparkan R-E-H-A-T, slot "Blank" dihitamkan.
 * Maklumat sekolah disimpan dalam appData.schoolInfo { name, short, address }.
 * Fail ini menggantikan fungsi eksport asal dalam jadual-kp2027-pk.html.
 * ============================================================================= */
(function () {
  'use strict';
  const brk = v => esc(v).replace(/\//g, '/<wbr>');
  const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const SHORT_DAY = { ISNIN: 'Mo', SELASA: 'Tu', RABU: 'We', KHAMIS: 'Th', JUMAAT: 'Fr' };
  const LONG_DAY = { ISNIN: 'Isnin', SELASA: 'Selasa', RABU: 'Rabu', KHAMIS: 'Khamis', JUMAAT: 'Jumaat' };
  const FOOTER_RIGHT = 'Jadual KP2027 Pendidikan Khas';

  /* ---------- maklumat sekolah ---------- */
  function schoolInfo() {
    if (!appData.schoolInfo) appData.schoolInfo = {};
    const s = appData.schoolInfo;
    const cloudName = window.KP && window.KP.school && window.KP.school.name;
    return { name: s.name || cloudName || '', short: s.short || '', address: s.address || '' };
  }
  const schoolLine = s => [s.short || s.name, s.address].filter(Boolean).join(', ');
  const dateStr = () => { const d = new Date(); return `${d.getDate()}/${d.getMonth() + 1}/${d.getFullYear()}`; };
  const colonTime = t => String(t || '').replace(/\./g, ':').replace(/\s*-\s*/, ' - ');
  const slotTime = (cfg, dayKey, col) => (dayKey === 'ISNIN' ? cfg.mondayTimes[col] : dayKey === 'JUMAAT' ? cfg.fridayTimes[col] : cfg.tueThuTimes[col]) || '';
  const isBlocked = (cfg, dayKey, col) => (dayKey === 'JUMAAT' ? cfg.blockedFriCols.includes(col) : dayKey !== 'ISNIN' && cfg.blockedTueThuCols.includes(col)) || !slotTime(cfg, dayKey, col);
  const dayOf = key => DAYS.find(d => d.key === key);

  /* ---------- gaya bersama ---------- */
  const CSS = `
    @page { size: letter landscape; margin: 0.3in; }
    * { box-sizing: border-box; }
    html, body { margin: 0; padding: 0; background: #fff; color: #000; font-family: Arial, Helvetica, sans-serif; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    .page { width: 10.4in; height: 7.85in; position: relative; overflow: hidden; page-break-after: always; break-after: page; margin: 0 auto; }
    .page:last-child { page-break-after: auto; break-after: auto; }
    @media screen { body { background: #e2e8f0; padding: 16px 0; } .page { background: #fff; padding: 0.3in; width: 11in; height: 8.5in; margin-bottom: 16px; box-shadow: 0 2px 8px rgba(0,0,0,.15); } }
    .logo { position: absolute; top: 0; left: 0; height: 0.55in; width: auto; max-width: 1.2in; object-fit: contain; }
    .title { text-align: center; font-size: 34pt; line-height: 0.62in; height: 0.62in; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; padding: 0 1.3in; }
    .title.sm { font-size: 15pt; font-weight: bold; color: #053b2f; line-height: 0.36in; height: 0.36in; }
    .subtitle { text-align: center; font-size: 10pt; color: #053b2f; height: 0.3in; line-height: 0.24in; text-transform: uppercase; }
    .sline { font-size: 8pt; height: 0.16in; line-height: 0.16in; display: flex; justify-content: space-between; white-space: nowrap; }
    .foot { position: absolute; left: 0; right: 0; bottom: 0; font-size: 8pt; display: flex; justify-content: space-between; }
    @media screen { .foot { left: 0.3in; right: 0.3in; bottom: 0.3in; } }
    table.g { border-collapse: collapse; table-layout: fixed; width: 100%; border: 1.6px solid #000; }
    table.g td, table.g th { border: 0.7px solid #000; padding: 0; position: relative; overflow: hidden; vertical-align: middle; text-align: center; }
    table.g tr.h th { height: 0.78in; font-weight: normal; border-bottom: 1.6px solid #000; }
    table.g th .n { font-size: 15pt; display: block; margin-top: 0.08in; }
    table.g th .t { font-size: 5.5pt; display: block; margin-top: 0.1in; }
    table.g td.day { font-size: 34pt; border-right: 1.6px solid #000; }
    table.g td.vday { border-right: 1.6px solid #000; }
    table.g td.vday span { display: inline-block; transform: rotate(-90deg); font-size: 12pt; white-space: nowrap; }
    table.g td.rehat { font-size: 22pt; }
    table.g td.blank { background: #000; }
    table.g td.off { background: repeating-linear-gradient(45deg, #fff, #fff 4px, #e5e7eb 4px, #e5e7eb 6px); }
    .big { font-size: 14pt; line-height: 1.05; overflow-wrap: anywhere; padding: 0 3px; }
    .br { position: absolute; right: 3px; bottom: 2px; font-size: 7pt; text-align: right; max-width: 96%; line-height: 1.15; }
    .tl { position: absolute; left: 4px; top: 3px; font-size: 7pt; text-align: left; }
    .tlbig { position: absolute; left: 4px; top: 2px; font-size: 12pt; text-align: left; line-height: 1; }
    .ctr { font-size: 7pt; line-height: 1.2; padding: 0 2px; }
    .ctr.lg { font-size: 10pt; line-height: 1.1; }
    .stack { position: absolute; right: 3px; top: 50%; transform: translateY(-50%); font-size: 7pt; text-align: right; line-height: 1.15; max-width: 96%; }
    .tm { position: absolute; left: 3px; bottom: 2px; font-size: 5.5pt; color: #444; }
    .wrap { display: flex; gap: 0; }
    .wrap > table.g { flex: 1; }
    table.side { border-collapse: collapse; width: 3.05in; border: 1.6px solid #000; border-left: none; table-layout: fixed; }
    table.side td { font-size: 7.5pt; padding: 1px 4px; border-bottom: 0.7px solid #999; white-space: nowrap; overflow: hidden; text-overflow: clip; height: 0.15in; }
    table.side td + td { border-left: 0.7px solid #000; width: 0.95in; }
    table.side tr.sh td { height: 0.78in; vertical-align: top; padding-top: 0.12in; font-size: 9pt; border-bottom: 1.6px solid #000; }
    table.side tr.fill td { border-bottom: none; }
    table.side tr.tot td { height: 0.32in; font-size: 9pt; border-top: 1.6px solid #000; border-bottom: none; }
    .foot.flow { position: static; width: calc(100% - 3.05in); margin-top: 3px; }
    .toolbar { display: none; }`;

  function headerRow(cfg, firstColW) {
    let h = `<tr class="h"><th style="width:${firstColW}"></th>`;
    for (let c = 0; c < cfg.slotCount; c++) h += `<th><span class="n">${c + 1}</span><span class="t">${esc(colonTime(cfg.mondayTimes[c]))}</span></th>`;
    return h + '</tr>';
  }
  function docHtml(title, pages) {
    return `<!DOCTYPE html><html lang="ms"><head><meta charset="utf-8"><title>${esc(title)}</title><style>${CSS}</style></head><body>${pages.join('')}</body></html>`;
  }
  const logoTag = () => (appData.schoolLogo ? `<img class="logo" src="${appData.schoolLogo}" alt="">` : '');

  /** Baris satu hari: cells[col] = { sig, html } | null, digabung jika sig sama & bersebelahan (bukan merentasi rehat). */
  function dayRow(cfg, dayKey, labelHtml, cellAt, rowH) {
    let tds = labelHtml;
    let col = 0;
    while (col < cfg.slotCount) {
      if (col === cfg.recessCol) { tds += `<td class="rehat">${esc(dayOf(dayKey).recessLetter)}</td>`; col++; continue; }
      if (isBlocked(cfg, dayKey, col)) { tds += '<td class="off"></td>'; col++; continue; }
      const cell = cellAt(col);
      if (!cell) { tds += '<td></td>'; col++; continue; }
      let span = 1;
      while (col + span < cfg.slotCount && col + span !== cfg.recessCol && !isBlocked(cfg, dayKey, col + span)) {
        const nx = cellAt(col + span);
        if (!nx || nx.sig !== cell.sig) break;
        span++;
      }
      // Masa hari ini berbeza daripada tajuk (cth. KR Selasa-Jumaat): papar masa sebenar
      const own = slotTime(cfg, dayKey, col), last = slotTime(cfg, dayKey, col + span - 1);
      const differs = dayKey !== 'ISNIN' && own !== cfg.mondayTimes[col];
      const tm = differs && !cell.blank ? `<span class="tm">${esc(colonTime(own.split('-')[0] + '-' + (last.split('-')[1] || '')))}</span>` : '';
      tds += `<td colspan="${span}" class="${cell.blank ? 'blank' : ''}">${cell.html}${tm}</td>`;
      col += span;
    }
    return `<tr style="height:${rowH}">${tds}</tr>`;
  }

  /** Saiz fon (pt) supaya teks satu baris muat dalam lebar (inci); anggaran lebar aksara ~0.6em. */
  const fitPt = (text, maxPt, widthIn) => Math.max(12, Math.min(maxPt, Math.floor((widthIn * 72) / (String(text).length * 0.6))));

  /* ---------- JADUAL WAKTU KELAS ---------- */
  function classTeachersAll(gData, classId) {
    const set = new Set();
    Object.values(gData.assignments[classId] || {}).forEach(list => (list || []).forEach(t => set.add(t)));
    return [...set];
  }
  window.exportAllClassesPDF = function (onlyClassId = null) {
    if (!appData.selectedStream) return showToast('Sila pilih aliran terlebih dahulu sebelum mengeksport PDF.', 'warning');
    const streamKey = appData.selectedStream, cfg = STREAM_CONFIGS[streamKey], s = schoolInfo();
    const pages = [];
    getGradeLevels(streamKey).forEach(g => {
      const gData = getGradeData(g.id, streamKey);
      gData.classes.forEach(cls => {
        if (onlyClassId && cls.id !== onlyClassId) return;
        const tt = gData.timetables[cls.id] || {};
        const head = streamHasGrades(streamKey) ? g.label : 'Kefungsian Rendah';
        const title = `${head} (${cls.name})`.toUpperCase();
        const rows = DAYS.map(d => dayRow(cfg, d.key, `<td class="day">${SHORT_DAY[d.key]}</td>`, col => {
          const subjId = tt[`${d.key}-${col}`];
          if (!subjId) return null;
          if (subjId === BLANK_SLOT) return { sig: 'BLANK', blank: true, html: '' };
          const subj = gData.subjects.find(x => x.id === subjId);
          if (!subj) return null;
          if (subj.isGeneral) {
            const all = classTeachersAll(gData, cls.id);
            return { sig: 'G' + subjId, html: `<div class="big">${esc(subj.code === 'P' ? 'PH' : subj.code)}</div>${all.length ? `<div class="stack">${all.map(t => esc(teacherShort(t))).join(' / ')}</div>` : ''}` };
          }
          const ts = (gData.assignments[cls.id] || {})[subjId] || [];
          return { sig: subjId, html: `<div class="big">${brk(subj.code)}</div><div class="br">${ts.map(t => esc(teacherShort(t))).join(' / ')}</div>` };
        }, '1.22in')).join('');
        pages.push(`<div class="page">${logoTag()}<div class="title" style="font-size:${fitPt(title, 30, 7.6)}pt">${esc(title)}</div>
          <div class="sline"><span>${esc(schoolLine(s))}</span></div>
          <table class="g">${headerRow(cfg, '1.2in')}${rows}</table>
          <div class="foot"><span>Jadual waktu terjana:${dateStr()}</span><span>${FOOTER_RIGHT}</span></div></div>`);
      });
    });
    if (!pages.length) return showToast('Tiada kelas untuk dieksport.', 'warning');
    const name = onlyClassId ? `JW_KELAS_${(getClassById(onlyClassId) || {}).name || ''}` : `JW_KELAS_${cfg.shortLabel}`;
    const w = openPrintPreview(name.replace(/\s+/g, '_'));
    w.document.write(docHtml(name, pages));
    w.document.close();
  };

  /* ---------- JADUAL WAKTU GURU & ANALISIS ---------- */
  function teacherCell(entries, analysis) {
    if (!entries || !entries.length) return null;
    const sig = entries.map(e => `${e.code}|${e.className}`).sort().join('#');
    const gen = entries.filter(e => e.isGeneral), reg = entries.filter(e => !e.isGeneral);
    if (reg.length) {
      const codes = [...new Set(reg.map(e => e.code))].join('/');
      const classes = [...new Set(reg.map(e => e.className))].join('/');
      return {
        sig, html: analysis
          ? `<div class="tlbig">${esc(codes)}</div><div class="ctr">${esc(classes)}</div>`
          : `<div class="tl">${esc(codes)}</div><div class="ctr lg">${esc(classes)}</div>`
      };
    }
    const e = gen[0];
    const lines = e.className.split(' / ').map(esc).join('<br>');
    return {
      sig, html: analysis
        ? `<div class="tlbig">${esc(e.code)}</div><div class="ctr" style="padding-top:0.2in">${lines}</div>`
        : `<div class="tl">${esc(e.code)}</div><div class="ctr" style="font-size:7.5pt">${lines}</div>`
    };
  }

  window.exportTeachersPDF = function (singleTeacherName = null, includeAnalysis = true) {
    if (!appData.selectedStream) return showToast('Sila pilih aliran terlebih dahulu sebelum mengeksport PDF guru.', 'warning');
    ensureTeachersArraySynced();
    // Simpan maklumat sekolah daripada tetingkap eksport guru (jika diisi)
    const nIn = document.getElementById('inputPdfSchoolName'), aIn = document.getElementById('inputPdfSchoolAddress');
    if (nIn && aIn && !nIn.closest('.hidden')) {
      const info = appData.schoolInfo || (appData.schoolInfo = {});
      const nv = nIn.value.trim(), av = aIn.value.trim();
      if (nv && nv !== 'SEKOLAH MENENGAH KEBANGSAAN') info.name = nv;
      if (av) info.address = av;
      saveAllToStorage(true);
    }
    const targets = singleTeacherName ? [singleTeacherName] : [...appData.teachers];
    if (!targets.length) return showToast('Tiada guru berdaftar untuk dieksport.', 'warning');
    const s = schoolInfo();
    const pages = [];
    targets.forEach(t => {
      const streams = getTeacherPdfStreams(t);
      streams.forEach(sk => {
        const cfg = STREAM_CONFIGS[sk];
        const data = buildTeacherScheduleAndAnalysis(t, [sk], cfg);
        const tag = streams.length > 1 ? cfg.shortLabel : '';
        const cell = (dk, col) => teacherCell(data.grid[dk][col], includeAnalysis);
        if (!includeAnalysis) {
          const rows = DAYS.map(d => dayRow(cfg, d.key, `<td class="day">${SHORT_DAY[d.key]}</td>`, col => cell(d.key, col), '1.22in')).join('');
          pages.push(`<div class="page">${logoTag()}<div class="title" style="font-size:${fitPt('Guru ' + t, 26, 7.6)}pt">Guru ${esc(t)}</div>
            <div class="sline"><span>${esc(schoolLine(s))}</span><span>${esc(tag)}</span></div>
            <table class="g">${headerRow(cfg, '1.2in')}${rows}</table>
            <div class="foot"><span>Jadual waktu terjana:${dateStr()}</span><span>${FOOTER_RIGHT}</span></div></div>`);
        } else {
          const rows = DAYS.map(d => dayRow(cfg, d.key, `<td class="vday"><span>${LONG_DAY[d.key]}</span></td>`, col => cell(d.key, col), '1.21in')).join('');
          const nRows = data.analysisRows.length;
          const side = `<table class="side"><tr class="sh"><td>Subjek</td><td>Jumlah</td></tr>
            ${data.analysisRows.map(r => `<tr><td>${esc(r.name)}</td><td>${formatPeriodNum(r.total)}</td></tr>`).join('')}
            <tr class="fill"><td style="height:${Math.max(0.1, 5.73 - nRows * 0.15)}in"></td><td></td></tr>
            <tr class="tot"><td>Bil. Pelajaran/Minggu</td><td>${formatPeriodNum(data.totalLessonsPerWeek)}</td></tr></table>`;
          pages.push(`<div class="page">${logoTag()}<div class="title sm">Jadual Waktu: ${esc(t)}</div>
            <div class="subtitle">${esc(s.name)}</div>
            <div class="sline" style="width:calc(100% - 3.05in)"><span>${esc(schoolLine(s))}</span><span>${esc(tag)}</span></div>
            <div class="wrap"><table class="g" style="height:6.83in">${headerRow(cfg, '0.55in')}${rows}</table>${side}</div>
            <div class="foot flow"><span>Jadual waktu terjana:${dateStr()}</span><span>${FOOTER_RIGHT}</span></div></div>`);
        }
      });
    });
    const base = includeAnalysis ? 'ANALISIS_JW_GURU' : 'JW_GURU';
    const name = singleTeacherName ? `${base}_${singleTeacherName}` : `${base}_SEMUA`;
    const w = openPrintPreview(name.replace(/\s+/g, '_'));
    w.document.write(docHtml(name, pages));
    w.document.close();
  };

  /* ---------- tetingkap Maklumat Sekolah ---------- */
  function openSchoolInfoModal() {
    let m = document.getElementById('modalSchoolInfo');
    if (!m) {
      m = document.createElement('div');
      m.id = 'modalSchoolInfo';
      m.className = 'fixed inset-0 z-50 hidden items-center justify-center bg-slate-900/50 p-4';
      m.innerHTML = `<form class="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-3">
        <h3 class="font-display font-bold text-lg text-slate-900">Maklumat Sekolah (Kepala Jadual)</h3>
        <p class="text-xs text-slate-500">Dipaparkan pada semua PDF jadual: baris sekolah di atas jadual, dan nama penuh pada Analisis Jadual Guru.</p>
        <label class="block text-xs font-semibold text-slate-600 space-y-1"><span>Nama penuh sekolah</span><input name="name" maxlength="120" placeholder="SEKOLAH MENENGAH KEBANGSAAN PANTAI" class="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"></label>
        <label class="block text-xs font-semibold text-slate-600 space-y-1"><span>Nama ringkas</span><input name="short" maxlength="60" placeholder="SMK Pantai" class="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"></label>
        <label class="block text-xs font-semibold text-slate-600 space-y-1"><span>Alamat</span><input name="address" maxlength="160" placeholder="87027 Labuan, Wilayah Persekutuan" class="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"></label>
        <div class="flex justify-end gap-2 pt-2"><button type="button" data-close class="px-4 py-2 rounded-xl text-sm font-semibold bg-slate-100 text-slate-700 hover:bg-slate-200 cursor-pointer">Batal</button>
          <button type="submit" class="px-4 py-2 rounded-xl text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 cursor-pointer">Simpan</button></div></form>`;
      document.body.appendChild(m);
      m.querySelector('[data-close]').addEventListener('click', () => closeModal('modalSchoolInfo'));
      m.querySelector('form').addEventListener('submit', e => {
        e.preventDefault();
        const f = e.target.elements;
        appData.schoolInfo = { name: f.name.value.trim(), short: f.short.value.trim(), address: f.address.value.trim() };
        saveAllToStorage(true);
        closeModal('modalSchoolInfo');
        showToast('Maklumat sekolah disimpan.', 'success');
      });
    }
    const s = appData.schoolInfo || {}, f = m.querySelector('form').elements;
    f.name.value = s.name || (window.KP && window.KP.school && window.KP.school.name) || '';
    f.short.value = s.short || ''; f.address.value = s.address || '';
    openModal('modalSchoolInfo');
  }
  window.openSchoolInfoModal = openSchoolInfoModal;

  document.addEventListener('DOMContentLoaded', () => {
    // Item menu Eksport
    const backup = document.getElementById('btnExportBackupJSON');
    const header = backup && backup.previousElementSibling;
    if (header) {
      const b = document.createElement('button');
      b.type = 'button'; b.id = 'btnSchoolInfo';
      b.className = 'w-full px-3.5 py-2 text-left hover:bg-blue-50/70 flex items-start gap-2.5 transition cursor-pointer';
      b.innerHTML = `<div class="w-8 h-8 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center shrink-0 mt-0.5"><i data-lucide="school" class="w-4 h-4"></i></div>
        <div><div class="text-xs font-bold text-slate-800">Maklumat Sekolah</div><div class="text-[11px] text-slate-500 leading-tight mt-0.5">Nama & alamat sekolah pada kepala setiap PDF jadual</div></div>`;
      header.before(b);
      b.addEventListener('click', () => { document.getElementById('exportDropdownMenu').classList.add('hidden'); openSchoolInfoModal(); });
    }
    // Isi awal input sekolah dalam tetingkap eksport guru
    const orig = window.openTeacherPDFModal;
    window.openTeacherPDFModal = function (...args) {
      orig.apply(this, args);
      const s = schoolInfo();
      const nIn = document.getElementById('inputPdfSchoolName'), aIn = document.getElementById('inputPdfSchoolAddress');
      if (nIn && s.name) nIn.value = s.name;
      if (aIn) aIn.value = s.address || '';
    };
  });
})();
