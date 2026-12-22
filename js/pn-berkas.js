/* Pesaner — buka dokumen/lampiran chat lewat server (berlaku juga untuk file privat). */
(function () {
  'use strict';
  var L = function (id, en) { try { return currentLang === 'en' ? en : id; } catch (e) { return id; } };
  var PILIH = 'a[href*="drive.google.com/uc?export=view"], a.att-fallback, #vid-viewer a';
  var sibuk = false;

  document.addEventListener('click', async function (e) {
    var a = e.target.closest && e.target.closest(PILIH);
    var id = a && attDriveId(a.getAttribute('href'));
    if (!id) return;
    e.preventDefault(); e.stopPropagation();
    if (sibuk) return;
    sibuk = true;
    var judul = a.querySelector('.truncate');
    try {
      var r = await apiPostJson('getChatFileData', { username: currentUser.username, fileId: id }, { busyText: L('Mengambil file…', 'Fetching file…') });
      if (!r || !r.success || !r.base64Data) throw new Error((r && r.message) || '');
      var nama = (judul && judul.textContent.trim()) || r.fileName || 'pesaner';
      var tipe = r.mimeType || 'application/octet-stream';
      var data = 'data:' + tipe + ';base64,' + r.base64Data;
      if (window.AndroidBridge && AndroidBridge.saveFile) AndroidBridge.saveFile(data, nama, tipe);
      else { var u = document.createElement('a'); u.href = data; u.download = nama; document.body.appendChild(u); u.click(); u.remove(); }
    } catch (x) { showToast(L('File tidak bisa dibuka', 'Cannot open file'), 'error'); }
    sibuk = false;
  }, true);
})();
