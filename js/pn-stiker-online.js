/* Pesaner — Koleksiku online. File stiker diunggah ke Drive, catatannya dititip di backend Jurnal
 * dengan tanda "#pnstiker " lalu disaring agar tidak muncul di Jurnal. IndexedDB tetap jadi salinan di perangkat. */
(function () {
  'use strict';
  var TAG = '#pnstiker ', PAGE = 50;
  var api = window.apiCall, put = window.stickerPut, del = window.stickerDel;
  var me = function () { try { return currentUser ? currentUser.username : ''; } catch (e) { return ''; } };
  var isSticker = function (e) { return String(e.content || '').indexOf(TAG) === 0; };

  /* ---------- sembunyikan catatan stiker dari Jurnal (offset dihitung ulang) ---------- */
  var pos = {};
  window.apiCall = async function (action, data, opts) {
    if (action !== 'getJournalEntries') return api.apply(this, arguments);
    var shown = data.offset || 0, raw = shown ? (pos[shown] || shown) : 0, out = [], res;
    do {
      res = await api(action, Object.assign({}, data, { offset: raw }), opts);
      var got = res.entries || [];
      raw += got.length;
      out = out.concat(got.filter(function (e) { return !isSticker(e); }));
    } while (res.success !== false && res.hasMore && (res.entries || []).length && out.length < (data.limit || 10));
    pos[shown + out.length] = raw;
    return Object.assign({}, res, { entries: out });
  };

  /* ---------- sinkronisasi ---------- */
  async function hash(blob) {
    var h = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
    return Array.from(new Uint8Array(h)).map(function (b) { return b.toString(16).padStart(2, '0'); }).join('');
  }
  var delKey = function () { return 'pn_stk_del_' + me(); };
  function deleted() { try { return JSON.parse(localStorage.getItem(delKey()) || '[]'); } catch (e) { return []; } }
  function setDeleted(a) { try { localStorage.setItem(delKey(), JSON.stringify(a.slice(-500))); } catch (e) {} }

  async function online() { // seluruh catatan stiker milik akun ini; gagal = lempar error (jangan hapus apa pun)
    var list = [], off = 0, res, user = me();
    for (var i = 0; i < 200; i++) {
      res = await api('getJournalEntries', { username: user, offset: off, limit: PAGE }, { silent: true });
      if (!res || res.success === false || !Array.isArray(res.entries)) throw new Error('daftar stiker online gagal dimuat');
      off += res.entries.length;
      res.entries.filter(isSticker).forEach(function (e) {
        try { var s = JSON.parse(e.content.slice(TAG.length)); if (s.h && s.f) list.push({ id: e.id, h: s.h, f: s.f, t: s.t, a: s.a }); } catch (x) {}
      });
      if (!res.hasMore || !res.entries.length) return list;
    }
    throw new Error('daftar terlalu panjang');
  }

  async function syncOnce() {
    var user = me(); if (!user) return;
    var remote = await online(), gone = deleted(), byHash = {}, changed = false;
    for (var r of remote) {
      if (gone.indexOf(r.h) >= 0) {
        var d = await api('deleteJournalEntry', { username: user, entryId: r.id }, { silent: true });
        if (!d || d.success === false) throw new Error('gagal menghapus stiker online');
      } else byHash[r.h] = r;
    }
    setDeleted([]);
    var local = await stickerAll(), have = {};
    for (var x of local) {
      if (me() !== user) return;
      if (x.owner && x.owner !== user) continue;       // koleksi akun lain di perangkat yang sama
      if (!x.h) x.h = await hash(x.blob);
      have[x.h] = 1;
      if (byHash[x.h]) { if (!x.cloud) { x.cloud = 1; x.owner = user; await put(x); } continue; }
      if (x.cloud) { await del(x.id); changed = true; continue; }   // sudah dihapus dari perangkat lain
      try {
        var up = await apiPostJson('uploadChatFile', { username: user, base64Data: await fileToBase64(x.blob), fileName: 'koleksi_' + x.h.slice(0, 16) + '.' + ((x.type || 'image/png').split('/')[1]), mimeType: x.type || 'image/png' }, { silent: true });
        var fid = up && up.success && (up.fileId || attDriveId(up.directUrl || up.viewUrl));
        if (!fid) continue;
        var res = await api('createJournalEntry', { username: user, content: TAG + JSON.stringify({ h: x.h, f: fid, t: x.type || 'image/png', a: x.added }), mood: '' }, { silent: true });
        if (res && res.success) { x.cloud = 1; x.owner = user; byHash[x.h] = { h: x.h }; await put(x); }
      } catch (e) { console.warn('[stiker online] unggah', e.message); }
    }
    for (var h in byHash) {
      if (have[h] || !byHash[h].f) continue;
      if (me() !== user || deleted().indexOf(h) >= 0) continue;
      try {
        var q = byHash[h], g = await apiPostJson('getChatFileData', { username: user, fileId: q.f }, { silent: true });
        if (!g || !g.success || !g.base64Data) continue;
        var bin = atob(g.base64Data), arr = new Uint8Array(bin.length);
        for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
        await put({ id: 'st_' + h.slice(0, 24), blob: new Blob([arr], { type: q.t }), type: q.t, added: q.a || Date.now(), h: h, cloud: 1, owner: user });
        changed = true;
      } catch (e) { console.warn('[stiker online] unduh', e.message); }
    }
    if (changed && document.getElementById('sticker-grid')) renderStickerGrid();
  }

  var running = false, again = false, timer = 0;
  async function sync() {
    if (running) { again = true; return; }
    running = true;
    try { do { again = false; await syncOnce(); } while (again); }
    catch (e) { console.warn('[stiker online]', e.message); }
    running = false;
  }
  function later() { clearTimeout(timer); timer = setTimeout(sync, 1500); }

  window.stickerPut = async function (rec) {
    var out = await put.apply(this, arguments);
    if (!rec.cloud) later();
    return out;
  };
  window.stickerDel = async function (id) {
    var rec = (await stickerAll()).find(function (r) { return r.id === id; });
    var out = await del.apply(this, arguments);
    if (rec && me() && (!rec.owner || rec.owner === me())) { setDeleted(deleted().concat(rec.h || await hash(rec.blob))); later(); }
    return out;
  };
  var open = window.openStickerSheet;
  window.openStickerSheet = function () { later(); return open.apply(this, arguments); };

  var last = '';
  setInterval(function () { var u = me(); if (u !== last) { last = u; pos = {}; if (u) later(); } }, 1000);
})();
