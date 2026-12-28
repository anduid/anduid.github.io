// Konsol SSO di tab Admin (web & APK). Server tetap memeriksa role admin di setiap aksi (ssoAdminClients_).
// Sesi disertakan otomatis oleh pembungkus fetch Pesaner. Tanpa innerHTML: semua data lewat textContent.
(function () {
  'use strict';
  var semua = [], baru = true, sibuk = false, ui = null;

  function admin() { return typeof currentUser !== 'undefined' && !!currentUser && currentUser.role === 'admin'; }
  function el(tag, teks, induk, kelas) {
    var e = document.createElement(tag);
    if (teks) e.textContent = teks;
    if (kelas) e.className = kelas;
    if (induk) induk.appendChild(e);
    return e;
  }
  function tombol(teks, induk, aksi, utama) {
    var b = el('button', teks, induk, utama ? 'ssoa-btn utama' : 'ssoa-btn');
    b.type = 'button';
    if (aksi) b.onclick = aksi;
    return b;
  }
  function isian(label, induk, tag, petunjuk) {
    var l = el('label', label, induk, 'ssoa-label'), i = el(tag || 'input', '', l, 'ssoa-input');
    i.placeholder = petunjuk || '';
    i.autocomplete = 'off';
    i.setAttribute('autocapitalize', 'off');
    i.spellcheck = false;
    return i;
  }

  function bangun(kotak) {
    var css = el('style', '.ssoa-input{display:block;width:100%;margin-top:4px;padding:9px 12px;border:1px solid rgba(128,128,128,.4);border-radius:10px;background:transparent;color:inherit;font-size:14px}'
      + '.ssoa-label{display:block;margin-top:10px;font-size:12px;font-weight:700}'
      + '.ssoa-btn{margin:8px 8px 0 0;padding:8px 14px;border-radius:999px;border:1px solid rgba(128,128,128,.5);background:transparent;color:inherit;font-weight:700;font-size:13px;cursor:pointer}'
      + '.ssoa-btn.utama{background:#2563EB;border-color:#2563EB;color:#fff}'
      + '.ssoa-app{border-top:1px solid rgba(128,128,128,.3);padding:12px 0;overflow-wrap:anywhere}.ssoa-kecil{font-size:12px;opacity:.75}'
      + '.ssoa-cek{display:inline-block;margin:8px 14px 0 0;font-size:13px}', kotak);
    var u = { kotak: kotak };
    el('h3', 'Aplikasi SSO', kotak, 'font-bold text-base');
    u.pesan = el('p', '', kotak, 'ssoa-kecil');
    u.pesan.setAttribute('role', 'status');
    u.cari = isian('Cari aplikasi', kotak);
    u.cari.type = 'search';
    u.cari.oninput = gambar;
    u.daftar = el('div', '', kotak);
    u.judul = el('h4', '', kotak, 'font-bold mt-3');
    u.cid = isian('Client ID', kotak, 'input', 'voicenotes');
    u.nama = isian('Nama aplikasi', kotak, 'input', 'Voice Notes');
    u.nama.maxLength = 60;
    u.url = isian('Alamat redirect (satu per baris)', kotak, 'textarea', 'android://com.contoh.app/SHA256 atau https://situs.id/callback');
    u.url.rows = 3;
    el('p', 'Bisa juga tempel "baris pendaftaran" dari aplikasi klien ke kolom Client ID.', kotak, 'ssoa-kecil');
    u.izin = [['profile', 'Profil'], ['bio', 'Bio'], ['role', 'Peran']].map(function (x) {
      var l = el('label', '', kotak, 'ssoa-cek'), c = el('input', '', l);
      c.type = 'checkbox'; c.value = x[0]; c.checked = x[0] === 'profile';
      l.appendChild(document.createTextNode(' ' + x[1]));
      return c;
    });
    var baris = el('div', '', kotak);
    u.simpan = tombol('Simpan aplikasi', baris, simpan, true);
    tombol('Kosongkan', baris, kosong);
    tombol('Muat 50 log terbaru', baris, function () { kirim({ op: 'log' }, 'Log dimuat'); });
    u.log = el('div', '', kotak, 'ssoa-kecil');
    // baris dari VoiceNotes: clientId <tab> nama <tab> origin <tab> redirect <tab> scopes <tab> status
    u.cid.addEventListener('paste', function (e) {
      var k = ((e.clipboardData && e.clipboardData.getData('text')) || '').trim().split('\t');
      if (k.length < 4) return;
      e.preventDefault();
      u.cid.value = k[0]; u.nama.value = k[1]; u.url.value = k[3].split(',').join('\n');
      var s = (k[4] || 'profile').split(',');
      u.izin.forEach(function (c) { c.checked = s.indexOf(c.value) >= 0; });
    });
    ui = u;
    kosong();
  }

  function kosong() {
    baru = true;
    ui.judul.textContent = 'Tambah aplikasi';
    ui.cid.value = ''; ui.nama.value = ''; ui.url.value = ''; ui.cid.readOnly = false;
    ui.izin.forEach(function (c) { c.checked = c.value === 'profile'; });
  }
  function ubah(c) {
    kosong();
    baru = false;
    ui.judul.textContent = 'Ubah aplikasi';
    ui.cid.value = c.clientId; ui.cid.readOnly = true; ui.nama.value = c.name;
    ui.url.value = c.redirects.split(',').join('\n');
    var s = c.scopes.split(',');
    ui.izin.forEach(function (x) { x.checked = s.indexOf(x.value) >= 0; });
    ui.judul.scrollIntoView({ block: 'center' });
  }
  function simpan() {
    var id = ui.cid.value.trim(), nama = ui.nama.value.trim(), url = ui.url.value.trim();
    if (!/^[a-z0-9-]{3,40}$/.test(id)) { ui.pesan.textContent = 'Client ID: 3-40 huruf kecil, angka, atau -'; return; }
    if (!nama || !url) { ui.pesan.textContent = 'Isi nama aplikasi dan alamat redirect'; return; }
    var scopes = ui.izin.filter(function (c) { return c.checked; }).map(function (c) { return c.value; }).join(',');
    kirim({ op: 'save', isNew: baru, clientId: id, name: nama, redirects: url, scopes: scopes }, 'Aplikasi disimpan')
      .then(function (ok) { if (ok) kosong(); });
  }

  function gambar() {
    var q = ui.cari.value.toLowerCase();
    ui.daftar.textContent = '';
    var list = semua.filter(function (c) { return (c.name + c.clientId + c.redirects).toLowerCase().indexOf(q) >= 0; });
    if (!list.length) el('p', semua.length ? 'Tidak ada yang cocok.' : 'Belum ada aplikasi.', ui.daftar, 'ssoa-kecil');
    list.forEach(function (c) {
      var k = el('div', '', ui.daftar, 'ssoa-app'), aktif = c.status === 'active';
      el('div', c.name, k, 'font-bold');
      el('div', c.clientId + ' · ' + (aktif ? 'aktif' : 'nonaktif') + ' · izin: ' + c.scopes, k, 'ssoa-kecil');
      c.redirects.split(',').forEach(function (r) { el('div', r, k, 'ssoa-kecil'); });
      tombol('Ubah', k, function () { ubah(c); });
      tombol(aktif ? 'Nonaktifkan' : 'Aktifkan', k, function () {
        kirim({ op: 'status', clientId: c.clientId, status: aktif ? 'off' : 'active' }, aktif ? 'Aplikasi dinonaktifkan' : 'Aplikasi diaktifkan');
      });
      tombol('Hapus', k, function () {
        if (confirm('Hapus permanen "' + c.name + '" (' + c.clientId + ')? Semua token aplikasi ini ikut dicabut.'))
          kirim({ op: 'delete', clientId: c.clientId }, 'Aplikasi dihapus');
      });
    });
  }
  function tulisLog(log) {
    ui.log.textContent = '';
    if (!log.length) el('p', 'Belum ada catatan.', ui.log);
    log.forEach(function (x) {
      el('p', new Date(x.waktu).toLocaleString('id-ID') + ': ' + x.aksi + ', ' + x.hasil + '. Aplikasi: ' + (x.clientId || '-') + '. Akun: ' + (x.username || '-') + '.', ui.log);
    });
  }

  function kirim(data, sukses) {
    if (sibuk || !admin()) return Promise.resolve(false);
    sibuk = true;
    var u = ui, pemilik = currentUser.username;
    u.pesan.textContent = 'Memproses…';
    return apiPostJson('ssoAdminClients', data, { busyText: 'Memproses…' }).then(function (r) {
      sibuk = false;
      if (!admin() || currentUser.username !== pemilik || ui !== u) return false;
      if (!r || !r.success) { u.pesan.textContent = (r && r.message) || 'Gagal'; return false; }
      semua = r.clients || [];
      gambar();
      if (r.log) tulisLog(r.log);
      u.pesan.textContent = sukses;
      return true;
    }, function () {
      sibuk = false;
      u.pesan.textContent = 'Gagal terhubung ke server';
      return false;
    });
  }

  function muat() {
    var kotak = document.getElementById('sso-admin');
    if (!kotak) return;
    if (!admin()) { kotak.textContent = ''; kotak.hidden = true; ui = null; semua = []; return; }
    kotak.hidden = false;
    if (!ui || ui.kotak !== kotak || !kotak.firstChild) { kotak.textContent = ''; bangun(kotak); }
    kirim({ op: 'list' }, '');
  }
  window.pnSsoAdmin = { muat: muat };
})();
