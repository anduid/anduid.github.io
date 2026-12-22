/* Pesaner — Keamanan akun (ganti password, keluar dari semua perangkat) + captcha pendaftaran. */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var L = function (id, en) { try { return currentLang === 'en' ? en : id; } catch (e) { return id; } };

  function el(tag, cls, teks, induk) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (teks) n.textContent = teks;
    if (induk) induk.appendChild(n);
    return n;
  }
  function pesanServer(r) {
    var m = (r && r.message) || '';
    if (m === 'Password lama salah') return L(m, 'Current password is wrong');
    if (m.indexOf('Terlalu banyak') === 0) return L(m, 'Too many attempts. Try again in a few minutes.');
    if (m === 'Action tidak dikenal' || !m) return L('Server belum diperbarui atau menolak permintaan', 'Server is outdated or rejected the request');
    return m;
  }

  window.pnAkun = function () {
    var back = el('div', 'modal-overlay', '', document.body), box = el('div', 'modal', '', back);
    var tutup = function () { back.remove(); };
    back.onclick = function (e) { if (e.target === back) tutup(); };
    el('h3', 'font-black text-lg mb-3', L('Keamanan akun', 'Account security'), box);
    var info = el('p', 'text-sm mb-3', '', box);
    var isian = [L('Password lama', 'Current password'), L('Password baru (min. 6)', 'New password (min. 6)'), L('Ulangi password baru', 'Repeat new password')].map(function (ph) {
      var i = el('input', 'mb-2', '', box); i.type = 'password'; i.placeholder = ph; i.maxLength = 128; return i;
    });
    var status = el('p', 'text-sm mb-2', '', box); status.setAttribute('role', 'status');
    var ganti = el('button', 'btn-primary w-full text-sm py-2 mb-2', L('Ganti password', 'Change password'), box);
    var semua = el('button', 'btn-outline w-full text-sm py-2 mb-2', L('Keluar dari semua perangkat', 'Log out of all devices'), box);
    var terhubung = el('button', 'btn-outline w-full text-sm py-2 mb-2', L('Aplikasi terhubung', 'Connected apps'), box);
    var daftar = el('div', '', '', box); daftar.style.cssText = 'max-height:35vh;overflow:auto';
    terhubung.onclick = function () { muatAplikasi(''); };
    async function muatAplikasi(cabut) {
      terhubung.disabled = true;
      try {
        var r = await apiPostJson('ssoMyApps', { cabut: cabut }, { busyText: L('Memproses…', 'Working…') });
        if (!r || !r.success) { status.textContent = pesanServer(r); return; }
        daftar.textContent = '';
        status.textContent = cabut ? L('Akses aplikasi dicabut', 'App access removed') : '';
        if (!r.apps.length) el('p', 'text-sm mb-2', L('Belum ada aplikasi terhubung', 'No connected apps'), daftar);
        r.apps.forEach(function (a) {
          el('p', 'text-sm font-bold', a.name, daftar);
          el('p', 'text-xs mb-1', L('Izin: ', 'Access: ') + a.scope + '. ' + L('Terakhir masuk: ', 'Last sign-in: ') + new Date(a.terakhir).toLocaleDateString(), daftar);
          var b = el('button', 'btn-outline w-full text-sm py-2 mb-3', L('Cabut akses', 'Remove access'), daftar), yakin = false;
          b.onclick = function () {
            if (!yakin) { yakin = true; b.textContent = L('Ketuk lagi untuk mencabut', 'Tap again to remove'); return; }
            b.disabled = true; muatAplikasi(a.clientId);
          };
        });
      } catch (e) { status.textContent = L('Gagal terhubung ke server', 'Cannot reach the server'); }
      finally { terhubung.disabled = false; }
    }
    el('button', 'btn-outline w-full text-sm py-2', L('Tutup', 'Close'), box).onclick = tutup;

    function hitung() {
      apiCall('daftarSesi').then(function (r) {
        if (r && r.success) info.textContent = L('Sesi aktif: ', 'Active sessions: ') + r.jumlah;
      }).catch(function () {});
    }
    ganti.onclick = async function () {
      var lama = isian[0].value, baru = isian[1].value;
      if (!lama || baru.length < 6) { status.textContent = L('Isi password lama dan password baru minimal 6 karakter', 'Enter current password and a new one of at least 6 characters'); return; }
      if (baru !== isian[2].value) { status.textContent = L('Password baru tidak sama', 'New passwords do not match'); return; }
      ganti.disabled = true; status.textContent = L('Memproses…', 'Working…');
      try {
        var r = await apiPostJson('gantiPassword', { passwordLama: lama, passwordBaru: baru }, { busyText: L('Memproses…', 'Working…') });
        if (r && r.success) {
          isian.forEach(function (i) { i.value = ''; });
          status.textContent = L('Password diganti. Perangkat lain sudah dikeluarkan.', 'Password changed. Other devices were logged out.');
          hitung();
          // Server melepas semua token notifikasi; daftarkan lagi perangkat ini
          if (window.pnDaftarUlangToken) window.pnDaftarUlangToken();
          try {
            localStorage.removeItem('pesaner_web_fcm'); localStorage.removeItem('pesaner_web_fcm_at');
            if (window.pwaSyncFcm) window.pwaSyncFcm(true);
          } catch (e) {}
        } else status.textContent = pesanServer(r);
      } catch (e) { status.textContent = L('Gagal terhubung ke server', 'Cannot reach the server'); }
      ganti.disabled = false;
    };
    var yakin = false;
    semua.onclick = async function () {
      if (!yakin) { yakin = true; semua.textContent = L('Ketuk lagi untuk konfirmasi', 'Tap again to confirm'); return; }
      semua.disabled = true;
      try {
        var r = await apiCall('logoutSemuaPerangkat');
        if (r && r.success) { tutup(); handleLogout(); return; }
        status.textContent = pesanServer(r);
      } catch (e) { status.textContent = L('Gagal terhubung ke server', 'Cannot reach the server'); }
      semua.disabled = false;
    };
    hitung();
  };

  // ── Captcha: skrip Cloudflare hanya dimuat bila server mengaktifkannya ──
  var widget = null, memuat = false;
  window.pnCaptchaToken = '';
  window.pnCaptchaReset = function () {
    window.pnCaptchaToken = '';
    if (widget !== null && window.turnstile) window.turnstile.reset(widget);
  };
  async function siapkanCaptcha() {
    if (memuat || widget !== null) return;
    memuat = true;
    try {
      var r = await apiCall('infoDaftar');
      if (r && r.success && r.captcha) {
        if (!window.turnstile) await new Promise(function (ok, gagal) {
          var s = document.createElement('script');
          s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
          s.onload = ok; s.onerror = function () { s.remove(); gagal(new Error('captcha')); };
          document.head.appendChild(s);
        });
        var wadah = el('div', 'mt-3', '');
        var tombol = $('btn-register').parentNode;
        tombol.parentNode.insertBefore(wadah, tombol);
        widget = window.turnstile.render(wadah, {
          sitekey: r.siteKey,
          callback: function (t) { window.pnCaptchaToken = t; },
          'expired-callback': function () { window.pnCaptchaToken = ''; }
        });
      }
    } catch (e) { showRegisterError(L('Captcha gagal dimuat. Tutup lalu buka lagi.', 'Captcha failed to load. Close and reopen.')); }
    memuat = false;
  }
  var modal = $('register-modal');
  if (modal) new MutationObserver(function () {
    if (!modal.classList.contains('hidden')) siapkanCaptcha();
  }).observe(modal, { attributes: true, attributeFilter: ['class'] });

  var menu = $('pn-akun-menu');
  var label = function () { if (menu) menu.textContent = L('Keamanan akun', 'Account security'); };
  label();
  document.addEventListener('click', function () { setTimeout(label, 0); });
})();
