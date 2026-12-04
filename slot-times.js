/* =============================================================================
 * MASA WAKTU BOLEH DIUBAH (setiap sekolah ada waktu persekolahan sendiri)
 * - appData.slotTimes[streamKey] = { mondayTimes[], tueThuTimes[], fridayTimes[] }
 *   menggantikan masa templat dalam STREAM_CONFIGS (bilangan slot & lajur rehat kekal).
 * - Butang "Masa Waktu" di Langkah 3 (Susun Jadual); hanya Pentadbir / Pembuat Jadual
 *   (mod paparan menyembunyikan butang ini).
 * - Format masa sama seperti templat: "7.00 - 7.30", "12.30 - 1.00" (1.00 - 6.59 = petang).
 * ============================================================================= */
(function () {
  'use strict';
  const KEYS = ['mondayTimes', 'tueThuTimes', 'fridayTimes'];
  const DAY_LABEL = { mondayTimes: 'Isnin', tueThuTimes: 'Selasa – Khamis', fridayTimes: 'Jumaat' };
  const DEFAULTS = {};
  Object.keys(STREAM_CONFIGS).forEach(sk => {
    DEFAULTS[sk] = {};
    KEYS.forEach(k => { DEFAULTS[sk][k] = STREAM_CONFIGS[sk][k].slice(); });
  });

  /* ---------- tukar format ---------- */
  const pad = n => String(n).padStart(2, '0');
  /** "7.30" -> "07:30", "1.00" -> "13:00" (untuk <input type="time">) */
  function toInput(t) {
    if (!t) return '';
    const m = parseClock(t);
    return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
  }
  /** "13:00" -> "1.00", "07:30" -> "7.30" */
  function fromInput(v) {
    if (!v) return '';
    let [h, m] = v.split(':').map(Number);
    if (h > 12) h -= 12;
    return `${h}.${pad(m)}`;
  }
  const toMin = v => { if (!v) return null; const [h, m] = v.split(':').map(Number); return h * 60 + m; };

  /* ---------- guna masa tersuai ---------- */
  let applied = null;
  function applyCustomTimes(force) {
    const sig = JSON.stringify((typeof appData !== 'undefined' && appData && appData.slotTimes) || null);
    if (!force && sig === applied) return;
    applied = sig;
    Object.keys(STREAM_CONFIGS).forEach(sk => {
      const custom = appData && appData.slotTimes && appData.slotTimes[sk];
      KEYS.forEach(k => {
        const d = DEFAULTS[sk][k];
        const c = custom && Array.isArray(custom[k]) && custom[k].length === d.length ? custom[k] : d;
        STREAM_CONFIGS[sk][k] = c.slice();
      });
    });
  }
  window.applyCustomTimes = applyCustomTimes;

  // Pastikan masa terkini digunakan sebelum melukis / mengeksport / menyemak relief
  ['renderStep0', 'renderStep1', 'renderStep2', 'renderReliefView', 'exportAllClassesPDF', 'exportTeachersPDF',
    'collectTeacherPlacements', 'exportAllClassesCSV', 'loadFromStorage'].forEach(name => {
    const orig = window[name];
    if (typeof orig !== 'function') return;
    window[name] = function (...args) {
      if (name === 'loadFromStorage') { const r = orig.apply(this, args); applyCustomTimes(true); return r; }
      applyCustomTimes();
      return orig.apply(this, args);
    };
  });

  /* ---------- tetingkap ubah masa ---------- */
  let draft = null; // { sk, mondayTimes:[[s,e]...], ... } dalam format input "HH:MM"
  const inputCls = 'w-[104px] px-1.5 py-1 rounded-md border border-slate-300 text-xs focus:outline-none focus:ring-1 focus:ring-indigo-500';

  function buildModal() {
    const m = document.createElement('div');
    m.id = 'modalSlotTimes';
    m.className = 'fixed inset-0 z-50 hidden items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4';
    m.innerHTML = `<div class="bg-white rounded-2xl shadow-xl w-full max-w-4xl max-h-[92vh] flex flex-col">
      <div class="px-5 py-4 border-b border-slate-100 flex items-center gap-2">
        <h3 class="font-display font-bold text-slate-900 inline-flex items-center gap-2"><i data-lucide="clock" class="w-4 h-4 text-indigo-600"></i><span id="slotTimesTitle">Masa Waktu</span></h3>
        <span class="flex-1"></span>
        <button type="button" data-st="close" class="text-slate-400 hover:text-slate-600 cursor-pointer"><i data-lucide="x" class="w-5 h-5"></i></button>
      </div>
      <div id="slotTimesBody" class="p-5 overflow-auto"></div>
      <div class="px-5 py-3 border-t border-slate-100 flex flex-wrap items-center gap-2">
        <button type="button" data-st="reset" class="px-3 py-2 rounded-xl text-xs font-semibold border border-slate-300 text-slate-700 hover:bg-slate-50 cursor-pointer">Kembali ke Templat</button>
        <span class="flex-1"></span>
        <button type="button" data-st="close" class="px-4 py-2 rounded-xl text-xs font-semibold border border-slate-300 text-slate-700 hover:bg-slate-50 cursor-pointer">Batal</button>
        <button type="button" data-st="save" class="px-4 py-2 rounded-xl text-xs font-bold bg-indigo-600 text-white hover:bg-indigo-700 cursor-pointer">Simpan Masa</button>
      </div></div>`;
    document.body.appendChild(m);
    m.addEventListener('click', e => {
      const b = e.target.closest('[data-st]');
      if (!b) { if (e.target === m) close(); return; }
      const a = b.dataset.st;
      if (a === 'close') close();
      else if (a === 'save') save();
      else if (a === 'reset') { readDraft(); KEYS.forEach(k => { draft[k] = DEFAULTS[draft.sk][k].map(splitSlot); }); renderBody(); }
      else if (a === 'gen') { readDraft(); generate(b.dataset.k); renderBody(); }
      else if (a === 'copy') { readDraft(); const src = draft.mondayTimes; ['tueThuTimes', 'fridayTimes'].forEach(k => { draft[k] = draft[k].map((x, i) => (x[0] || x[1] || k !== 'fridayTimes' ? src[i].slice() : x)); }); renderBody(); }
    });
  }
  const splitSlot = str => {
    if (!str || !str.includes('-')) return ['', ''];
    const [a, b] = str.split('-');
    return [toInput(a), toInput(b)];
  };

  function open() {
    const sk = appData.selectedStream;
    if (!sk) return showToast('Sila pilih aliran terlebih dahulu.', 'warning');
    applyCustomTimes(true);
    const cfg = STREAM_CONFIGS[sk];
    draft = { sk };
    KEYS.forEach(k => { draft[k] = cfg[k].map(splitSlot); });
    if (!document.getElementById('modalSlotTimes')) buildModal();
    document.getElementById('slotTimesTitle').textContent = `Masa Waktu · ${cfg.shortLabel}`;
    renderBody();
    const m = document.getElementById('modalSlotTimes');
    m.classList.remove('hidden'); m.classList.add('flex');
    lucide.createIcons({ root: m });
  }
  function close() {
    const m = document.getElementById('modalSlotTimes');
    if (m) { m.classList.add('hidden'); m.classList.remove('flex'); }
  }

  function renderBody() {
    const cfg = STREAM_CONFIGS[draft.sk];
    const n = DEFAULTS[draft.sk].mondayTimes.length;
    const blocked = { tueThuTimes: cfg.blockedTueThuCols || [], fridayTimes: cfg.blockedFriCols || [], mondayTimes: [] };
    const gen = k => `<div class="flex flex-wrap items-end gap-1.5 text-[11px] text-slate-600">
        <label class="space-y-0.5"><span class="block">Mula</span><input type="time" data-gen="${k}" data-f="start" value="${draft[k][0][0] || '07:00'}" class="${inputCls}"></label>
        <label class="space-y-0.5"><span class="block">Minit/waktu</span><input type="number" min="5" max="120" data-gen="${k}" data-f="len" value="30" class="w-16 px-1.5 py-1 rounded-md border border-slate-300 text-xs"></label>
        <label class="space-y-0.5"><span class="block">Minit rehat</span><input type="number" min="5" max="120" data-gen="${k}" data-f="rest" value="30" class="w-16 px-1.5 py-1 rounded-md border border-slate-300 text-xs"></label>
        <button type="button" data-st="gen" data-k="${k}" class="px-2 py-1 rounded-md bg-indigo-50 text-indigo-700 border border-indigo-200 font-bold cursor-pointer">Jana</button></div>`;
    const rows = Array.from({ length: n }, (_, i) => {
      const rest = i === cfg.recessCol;
      return `<tr class="border-t border-slate-100 ${rest ? 'bg-slate-50' : ''}">
        <td class="py-1.5 pr-3 text-xs font-bold text-slate-700 whitespace-nowrap">${rest ? 'Rehat' : 'Waktu ' + (i < cfg.recessCol ? i + 1 : i)}</td>
        ${KEYS.map(k => {
          const [a, b] = draft[k][i];
          const off = blocked[k].includes(i);
          return `<td class="py-1.5 pr-3 whitespace-nowrap ${off ? 'opacity-50' : ''}"><input type="time" data-k="${k}" data-i="${i}" data-p="0" value="${a}" class="${inputCls}"> – <input type="time" data-k="${k}" data-i="${i}" data-p="1" value="${b}" class="${inputCls}">${off ? '<div class="text-[10px] text-slate-400">tidak aktif</div>' : ''}</td>`;
        }).join('')}</tr>`;
    }).join('');
    document.getElementById('slotTimesBody').innerHTML = `
      <p class="text-xs text-slate-500 mb-3">Tetapkan masa mengikut waktu persekolahan sekolah anda. Bilangan waktu dan kedudukan rehat kekal. Kosongkan kedua-dua masa jika slot tidak digunakan pada hari itu. Masa digunakan dalam jadual, PDF dan semakan pertindihan / relief.</p>
      <div class="overflow-x-auto"><table class="w-full"><thead><tr class="text-left text-xs text-slate-500">
        <th class="pb-2 pr-3"></th>${KEYS.map(k => `<th class="pb-2 pr-3 align-bottom"><div class="font-bold text-slate-800 text-sm mb-1.5">${DAY_LABEL[k]}</div>${gen(k)}</th>`).join('')}</tr></thead>
        <tbody>${rows}</tbody></table></div>
      <button type="button" data-st="copy" class="mt-3 px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-300 text-slate-700 hover:bg-slate-50 cursor-pointer">Salin masa Isnin ke semua hari</button>`;
  }

  function readDraft() {
    document.querySelectorAll('#slotTimesBody input[data-k]').forEach(inp => {
      draft[inp.dataset.k][+inp.dataset.i][+inp.dataset.p] = inp.value;
    });
  }
  function generate(k) {
    const get = f => document.querySelector(`#slotTimesBody [data-gen="${k}"][data-f="${f}"]`).value;
    let t = toMin(get('start'));
    const len = Math.max(5, +get('len') || 30), rest = Math.max(5, +get('rest') || 30);
    if (t == null) return;
    const cfg = STREAM_CONFIGS[draft.sk];
    const blocked = k === 'fridayTimes' ? cfg.blockedFriCols || [] : k === 'tueThuTimes' ? cfg.blockedTueThuCols || [] : [];
    const fmt = m => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
    draft[k] = draft[k].map((_, i) => {
      if (blocked.includes(i)) return ['', ''];
      const d = i === cfg.recessCol ? rest : len;
      const slot = [fmt(t), fmt(t + d)];
      t += d;
      return slot;
    });
  }

  function save() {
    readDraft();
    const errs = [];
    const out = {};
    KEYS.forEach(k => {
      let prevEnd = null;
      out[k] = draft[k].map(([a, b], i) => {
        const label = `${DAY_LABEL[k]}, ${i === STREAM_CONFIGS[draft.sk].recessCol ? 'Rehat' : 'slot ' + (i + 1)}`;
        if (!a && !b) {
          if (k !== 'fridayTimes' && !(STREAM_CONFIGS[draft.sk].blockedTueThuCols || []).includes(i)) errs.push(`${label}: masa kosong`);
          return '';
        }
        const s = toMin(a), e = toMin(b);
        if (s == null || e == null) { errs.push(`${label}: isi masa mula dan tamat`); return ''; }
        if (s < 7 * 60 || e > 18 * 60 + 59) errs.push(`${label}: masa mesti antara 7.00 pagi dan 6.59 petang`);
        if (e <= s) errs.push(`${label}: masa tamat mesti selepas masa mula`);
        if (prevEnd != null && s < prevEnd) errs.push(`${label}: bertindih dengan slot sebelumnya`);
        prevEnd = e;
        return `${fromInput(a)} - ${fromInput(b)}`;
      });
    });
    if (errs.length) return showToast(errs.slice(0, 3).join(' · ') + (errs.length > 3 ? ` (+${errs.length - 3} lagi)` : ''), 'warning');
    const same = KEYS.every(k => out[k].every((v, i) => v === DEFAULTS[draft.sk][k][i]));
    if (!appData.slotTimes) appData.slotTimes = {};
    if (same) delete appData.slotTimes[draft.sk]; else appData.slotTimes[draft.sk] = out;
    applyCustomTimes(true);
    saveAllToStorage(true);
    close();
    if (currentStep === 2) renderStep2(); else if (currentStep === 1) renderStep1();
    showToast(same ? 'Masa waktu dikembalikan kepada templat.' : 'Masa waktu disimpan.', 'success');
  }

  /* ---------- butang ---------- */
  document.addEventListener('DOMContentLoaded', () => {
    applyCustomTimes(true);
    const ref = document.getElementById('btnClearCurrentClass');
    if (!ref) return;
    const b = document.createElement('button');
    b.id = 'btnSlotTimes';
    b.type = 'button';
    b.className = 'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100 transition cursor-pointer';
    b.innerHTML = '<i data-lucide="clock" class="w-3.5 h-3.5 text-amber-600"></i><span>Masa Waktu</span>';
    b.addEventListener('click', open);
    ref.before(b);
    lucide.createIcons({ root: b.parentNode });
  });
})();
