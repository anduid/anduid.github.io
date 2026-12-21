/* Pesaner — Stiker+ :
 *  1) Ketuk stiker di chat (atau tekan-lama > "Simpan ke koleksi") untuk menyimpannya ke Koleksiku.
 *  2) Tombol "Impor" di panel stiker: dari folder WhatsApp (Android), galeri/file, atau dibagikan dari aplikasi lain.
 * Memakai fungsi koleksi bawaan (stickerAll / stickerPut / stickerNormalize) sehingga koleksi tetap satu tempat.
 * Salinan stiker disimpan sebagai Blob di perangkat (IndexedDB), jadi tetap ada walau pesan/file Drive-nya dihapus. */
(function () {
  'use strict';
  if (window.__pnStiker) return; window.__pnStiker = true;

  var $ = function (id) { return document.getElementById(id); };
  function toast(m, t) { try { showToast(m, t || 'success'); } catch (e) {} }
  function nativeFolder() { try { return !!(window.AndroidBridge && typeof window.AndroidBridge.importStickerFolder === 'function'); } catch (e) { return false; } }

  /* ---------- CSS ---------- */
  var st = document.createElement('style');
  st.textContent =
    '.chat-sticker{cursor:pointer}' +
    '#pn-stk-tap,#pn-stk-imp{position:fixed;inset:0;z-index:125;background:rgba(0,0,0,.45);display:none;align-items:flex-end;justify-content:center}' +
    '#pn-stk-tap.open,#pn-stk-imp.open{display:flex}' +
    '@media (min-width:768px){#pn-stk-tap,#pn-stk-imp{align-items:center}#pn-stk-tap .sticker-panel,#pn-stk-imp .sticker-panel{border-radius:22px}}' +
    '#pn-stk-imp .sticker-panel{max-height:80vh;overflow-y:auto}' +
    '.pn-imp-opt{display:block;width:100%;text-align:left;border:0;border-radius:16px;padding:12px 14px;margin-bottom:8px;background:rgba(255,255,255,.12);color:#fff;cursor:pointer}' +
    '.pn-imp-opt b{display:block;font-size:14px}.pn-imp-opt span{display:block;font-size:12px;opacity:.85;margin-top:2px;line-height:1.35}' +
    '.pn-imp-opt:active{transform:scale(.98)}' +
    '#pn-stk-imp-status{font-size:13px;font-weight:700;color:var(--amber,#FFB800);min-height:18px;margin:2px 2px 8px}' +
    '.pn-imp-note{font-size:12px;opacity:.85;line-height:1.45;margin:4px 2px 2px}' +
    '#sticker-sheet.stk-lib-on #pn-stk-imp-btn{display:none}';
  document.head.appendChild(st);

  /* ---------- util gambar ---------- */
  function sniffBytes(a) {
    if (!a || a.length < 12) return '';
    if (a[0] === 0x89 && a[1] === 0x50 && a[2] === 0x4E && a[3] === 0x47) return 'image/png';
    if (a[0] === 0x47 && a[1] === 0x49 && a[2] === 0x46 && a[3] === 0x38) return 'image/gif';
    if (a[0] === 0xFF && a[1] === 0xD8 && a[2] === 0xFF) return 'image/jpeg';
    if (a[0] === 0x52 && a[1] === 0x49 && a[2] === 0x46 && a[3] === 0x46 && a[8] === 0x57 && a[9] === 0x45 && a[10] === 0x42 && a[11] === 0x50) return 'image/webp';
    return '';
  }
  async function sniffBlob(b) {
    try { return sniffBytes(new Uint8Array(await b.slice(0, 16).arrayBuffer())); } catch (e) { return ''; }
  }
  async function sha(blob) {
    try {
      var d = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
      return Array.prototype.map.call(new Uint8Array(d), function (x) { return x.toString(16).padStart(2, '0'); }).join('');
    } catch (e) {
      // crypto.subtle tidak ada (mis. halaman non-HTTPS): hash isi file sederhana (FNV-1a 32-bit x2) + ukuran, bukan ukuran saja
      try {
        var a = new Uint8Array(await blob.arrayBuffer()), h1 = 0x811c9dc5, h2 = 0x01000193 ^ a.length;
        for (var i = 0; i < a.length; i++) { h1 = Math.imul(h1 ^ a[i], 0x01000193) >>> 0; h2 = Math.imul(h2 + a[i] + i, 0x85ebca6b) >>> 0; }
        return 'f' + a.length + '-' + h1.toString(16) + h2.toString(16);
      } catch (e2) { return 'r' + Date.now() + Math.random(); }   // tak bisa dibaca: anggap unik, jangan buang stiker
    }
  }

  /* ---------- simpan ke koleksi (dengan deteksi duplikat) ---------- */
  var hashes = null;
  async function loadHashes() {
    var set = {}, list = await stickerAll();
    for (var i = 0; i < list.length; i++) {
      var r = list[i];
      if (!r.hash) { r.hash = await sha(r.blob); try { await stickerPut(r); } catch (e) {} }
      set[r.hash] = 1;
    }
    return set;
  }
  // return 'ok' | 'dup'
  async function saveBlob(blob, from) {
    if (window.pnWas && await pnWas.isZip(blob)) blob = await pnWas.convert(blob);   // stiker animasi WhatsApp
    var type = (await sniffBlob(blob)) || blob.type;
    if (!/^image\//.test(type || '')) throw new Error('bukan gambar');
    if (!hashes) hashes = await loadHashes();
    var h = await sha(blob);
    if (hashes[h]) return 'dup';
    var ext = type.split('/')[1].replace('jpeg', 'jpg');
    var f = await stickerNormalize(new File([blob], 'stiker.' + ext, { type: type }));
    await stickerPut({ id: 'st_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7), blob: f, type: f.type || type, added: Date.now(), hash: h, from: from || '' });
    hashes[h] = 1;
    try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) {}
    return 'ok';
  }
  function refreshGrid() {
    var sh = $('sticker-sheet');
    if (sh && sh.classList.contains('open') && typeof renderStickerGrid === 'function') { try { renderStickerGrid(); } catch (e) {} }
  }

  /* ---------- ambil gambar stiker dari pesan chat ---------- */
  async function fetchStickerBlob(url) {
    if (!url) throw new Error('url kosong');
    // 1) langsung (berhasil untuk blob:/data:/file lokal P2P dan sumber yang mengizinkan CORS)
    try {
      var r = await fetch(url);
      if (r.ok) { var b = await r.blob(); if (await sniffBlob(b)) return b; }
    } catch (e) {}
    // 2) lewat Apps Script (sama seperti pemutar media di chat) — Drive tidak mengizinkan fetch langsung
    var fid = (typeof attDriveId === 'function') ? attDriveId(url) : '';
    if (fid && typeof apiPostJson === 'function' && typeof currentUser !== 'undefined' && currentUser) {
      var res = await apiPostJson('getChatFileData', { username: currentUser.username, fileId: fid }, { busyText: 'Mengambil stiker…' });
      if (res && res.success && res.base64Data) {
        var bin = atob(res.base64Data), arr = new Uint8Array(bin.length);
        for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
        return new Blob([arr], { type: sniffBytes(arr) || res.mimeType || 'image/png' });
      }
    }
    throw new Error('gagal mengambil gambar');
  }

  /* ---------- sheet "simpan stiker" ---------- */
  var tapUrl = '', tapBusy = false;
  function buildTapSheet() {
    if ($('pn-stk-tap')) return;
    var d = document.createElement('div'); d.id = 'pn-stk-tap';
    d.innerHTML =
      '<div class="sticker-panel">' +
      '<div class="sticker-head"><h3>Simpan stiker ini?</h3><button type="button" class="sticker-btn" id="pn-stk-tap-x" aria-label="Tutup">✕</button></div>' +
      '<div class="sticker-preview"><img id="pn-stk-tap-img" alt="Stiker"/></div>' +
      '<div style="display:flex;gap:8px;justify-content:center;padding-bottom:4px"><button type="button" class="sticker-btn primary" id="pn-stk-tap-save">Simpan ke koleksi</button></div>' +
      '</div>';
    document.body.appendChild(d);
    d.addEventListener('click', function (e) { if (e.target === d) closeTap(); });
    $('pn-stk-tap-x').onclick = closeTap;
    $('pn-stk-tap-save').onclick = doTapSave;
  }
  function closeTap() { var d = $('pn-stk-tap'); if (d) d.classList.remove('open'); tapUrl = ''; }
  function openTap(url) {
    buildTapSheet(); tapUrl = url; tapBusy = false;
    $('pn-stk-tap-img').src = url;
    var b = $('pn-stk-tap-save'); b.disabled = false; b.textContent = 'Simpan ke koleksi';
    $('pn-stk-tap').classList.add('open');
  }
  async function doTapSave() {
    if (tapBusy || !tapUrl) return; tapBusy = true;
    var b = $('pn-stk-tap-save'); b.disabled = true; b.textContent = 'Menyimpan…';
    hashes = null;
    try {
      var blob = await fetchStickerBlob(tapUrl);
      var r = await saveBlob(blob, 'chat');
      toast(r === 'dup' ? 'Stiker ini sudah ada di koleksimu' : 'Disimpan ke koleksi stiker', r === 'dup' ? 'info' : 'success');
      closeTap(); refreshGrid();
    } catch (e) {
      console.error(e); toast('Gagal menyimpan stiker', 'error');
      b.disabled = false; b.textContent = 'Coba lagi';
    }
    tapBusy = false;
  }
  // ketuk stiker di chat personal / grup
  document.addEventListener('click', function (e) {
    var img = e.target && e.target.closest && e.target.closest('img.chat-sticker');
    if (!img) return;
    e.preventDefault();
    openTap(img.getAttribute('src'));
  });
  // tekan-lama > menu pesan: tambah "Simpan ke koleksi" untuk pesan stiker
  new MutationObserver(function () {
    var box = document.querySelector('.wa-acts:not([data-pnstk])'), row = document.querySelector('.chat-bubble-row.wa-sel');
    if (!box || !row) return;
    box.dataset.pnstk = '1';
    var img = row.querySelector('img.chat-sticker');
    if (!img) return;
    var b = document.createElement('button');
    b.type = 'button'; b.className = 'wa-mi';
    b.innerHTML = '<span class="material-symbols-outlined">bookmark_add</span><span>Simpan ke koleksi</span>';
    b.onclick = function (ev) { ev.stopPropagation(); document.body.click(); openTap(img.getAttribute('src')); };
    box.appendChild(b);
  }).observe(document.body, { childList: true, subtree: true });

  /* ---------- impor stiker ---------- */
  var impState = null, impQueue = Promise.resolve();
  function setStatus(t) { var s = $('pn-stk-imp-status'); if (s) s.textContent = t || ''; }
  function impBegin() { impState = { ok: 0, dup: 0, bad: 0 }; hashes = null; setStatus('Mengimpor…'); }
  function impText(s) { return s.ok + ' baru' + (s.dup ? ', ' + s.dup + ' sudah ada' : '') + (s.bad ? ', ' + s.bad + ' dilewati' : ''); }

  async function handleB64(b64) {
    try {
      var bin = atob(b64), arr = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
      var mime = sniffBytes(arr) || (arr[0] === 0x50 && arr[1] === 0x4B ? 'application/zip' : '');
      if (!mime) { impState.bad++; return; }
      var r = await saveBlob(new Blob([arr], { type: mime }), 'import');
      if (r === 'dup') impState.dup++; else impState.ok++;
    } catch (e) { impState.bad++; }
    setStatus('Mengimpor… ' + impText(impState));
  }
  // dipanggil native (folder WhatsApp / berbagi dari aplikasi lain): satu file per panggilan, isi base64
  window.pnStickerImportItem = function (b64) {
    if (!impState) impBegin();
    impQueue = impQueue.then(function () { return handleB64(b64); }).catch(function () {});
  };
  window.pnStickerImportDone = function (total) {
    impQueue = impQueue.then(function () {
      var s = impState || { ok: 0, dup: 0, bad: 0 }; impState = null;
      var msg = (total === 0 && !s.ok && !s.dup) ? 'Tidak ada stiker ditemukan di folder itu' : 'Selesai: ' + impText(s);
      setStatus(msg); toast(msg, s.ok ? 'success' : 'info'); refreshGrid();
    }).catch(function () {});
  };

  function buildImpSheet() {
    if ($('pn-stk-imp')) return;
    var d = document.createElement('div'); d.id = 'pn-stk-imp';
    var native = nativeFolder();
    d.innerHTML =
      '<div class="sticker-panel">' +
      '<div class="sticker-head"><h3>Impor stiker</h3><button type="button" class="sticker-btn" id="pn-stk-imp-x" aria-label="Tutup">✕</button></div>' +
      '<div id="pn-stk-imp-status"></div>' +
      (native ?
        '<button type="button" class="pn-imp-opt" data-k="whatsapp"><b>Dari WhatsApp</b><span>Pilih folder “WhatsApp Stickers” (stiker yang pernah kamu terima/kirim di WhatsApp). Ketuk “Gunakan folder ini”.</span></button>' +
        '<button type="button" class="pn-imp-opt" data-k="whatsapp_business"><b>Dari WhatsApp Business</b><span>Sama seperti di atas, untuk WhatsApp Business.</span></button>' +
        '<button type="button" class="pn-imp-opt" data-k="any"><b>Pilih folder lain…</b><span>Impor semua gambar stiker dari satu folder (mis. hasil unduhan/ekspor).</span></button>' : '') +
      '<button type="button" class="pn-imp-opt" data-k="files"><b>Pilih gambar dari galeri / file</b><span>Pilih satu atau banyak gambar (PNG, WebP, GIF).</span></button>' +
      '<div class="pn-imp-note">' +
      (native ? 'Dari aplikasi lain (mis. TikTok, galeri): simpan/bagikan gambarnya, lalu pilih <b>Pesaner</b> di menu Bagikan — otomatis masuk koleksi. ' : '') +
      'TikTok menyimpan stikernya di server dan di data privat aplikasinya, jadi riwayatnya tidak bisa dibaca dari aplikasi lain.' +
      '</div></div>';
    document.body.appendChild(d);
    d.addEventListener('click', function (e) {
      if (e.target === d) { d.classList.remove('open'); return; }
      var o = e.target.closest && e.target.closest('[data-k]');
      if (!o) return;
      var k = o.getAttribute('data-k');
      if (k === 'files') { var fi = $('sticker-file-input'); if (fi) fi.click(); return; }
      try { impBegin(); window.AndroidBridge.importStickerFolder(k); } catch (err) { toast('Fitur ini hanya ada di aplikasi Android', 'error'); }
    });
    $('pn-stk-imp-x').onclick = function () { d.classList.remove('open'); };
  }
  function openImp() { buildImpSheet(); setStatus(''); $('pn-stk-imp').classList.add('open'); }

  // dari tombol "Impor": kalau pilih file lewat input bawaan, impor bawaan sudah menyimpan; di sini hanya jaga status.
  function addImportButton() {
    var head = document.querySelector('#sticker-sheet .sticker-head');
    if (!head || $('pn-stk-imp-btn')) return !!head;
    var b = document.createElement('button');
    b.type = 'button'; b.id = 'pn-stk-imp-btn'; b.className = 'sticker-btn'; b.textContent = 'Impor';
    b.onclick = openImp;
    var add = head.querySelector('.sticker-btn.primary');
    head.insertBefore(b, add || head.lastElementChild);
    return true;
  }
  if (!addImportButton()) document.addEventListener('DOMContentLoaded', addImportButton);
})();
