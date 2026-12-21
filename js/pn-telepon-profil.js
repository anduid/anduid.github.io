/* Pesaner — menu Telepon: ketuk foto atau nama pengguna untuk membuka profilnya. */
(function () {
  'use strict';
  function userOf(row) {
    var el = row.querySelector('[data-peer]');
    if (el) return el.getAttribute('data-peer');
    var t = row.getAttribute('data-target') || '';                 // riwayat panggilan
    if (t.charAt(0) === '@') return t.slice(1);
    var sub = row.querySelector('.tp-rsub'), m = sub && /@([A-Za-z0-9._-]+)/.exec(sub.textContent);
    if (m) return m[1];
    var b = row.querySelector('[onclick*="pnKontak"]');           // permintaan kontak
    m = b && /\('([^']+)'\)/.exec(b.getAttribute('onclick'));
    return m ? m[1] : '';
  }
  var css = document.head.appendChild(document.createElement('style'));
  css.textContent = '#tab-telepon .tp-av,#tab-telepon .tp-name{cursor:pointer}';
  document.addEventListener('click', function (e) {
    var hit = e.target.closest && e.target.closest('#tab-telepon .tp-av, #tab-telepon .tp-name');
    var row = hit && hit.closest('.tp-row'), user = row && userOf(row);
    if (!user) return;                                             // kontak nomor HP saja: perilaku lama
    e.preventDefault(); e.stopPropagation();
    viewUserProfile(user);
  }, true);
})();
