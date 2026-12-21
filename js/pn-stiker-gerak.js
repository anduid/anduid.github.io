/* Pesaner — (1) file .was SELALU dikirim sebagai stiker, (2) stiker bergerak tetap bergerak di chat.
 * Dimuat setelah pn-media.js supaya pembungkus upload ini berada paling luar. */
(function () {
  'use strict';
  function tr(id, en) { try { return currentLang === 'en' ? en : id; } catch (e) { return id; } }

  /* ---------- .was -> stiker, dari jalur mana pun (Bagikan, lampiran dokumen) ---------- */
  function isWas(file, name) { return /\.was$/i.test(name || file.name || '') || /application\/was/i.test(file.type || ''); }
  [['uploadThenSendChatFile', 'chat'], ['uploadThenSendGroupFile', 'group']].forEach(function (x) {
    var orig = window[x[0]];
    window[x[0]] = async function (file, type, name) {
      if (!file || !isWas(file, name)) return orig.apply(this, arguments);
      var png;
      try { png = await pnWas.convert(file); }
      catch (e) { console.error(e); showToast(tr('Stiker WhatsApp tidak bisa dibaca', 'Could not read the WhatsApp sticker'), 'error'); return; }
      await stickerSendFile(png, x[1]);
    };
  });

  /* ---------- stiker di chat: ganti thumbnail Drive (1 frame diam) dengan file asli ---------- */
  var loading = {};
  function original(fid) {
    if (ATT_BLOB_CACHE[fid]) return Promise.resolve(ATT_BLOB_CACHE[fid]);
    return loading[fid] || (loading[fid] = apiPostJson('getChatFileData', { username: currentUser.username, fileId: fid }, { silent: true })
      .then(function (res) {
        if (!res || !res.success || !res.base64Data) throw new Error('data stiker tidak ada');
        var bin = atob(res.base64Data), arr = new Uint8Array(bin.length);
        for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
        return (ATT_BLOB_CACHE[fid] = URL.createObjectURL(new Blob([arr], { type: res.mimeType || 'image/png' })));
      })
      .finally(function () { delete loading[fid]; }));
  }
  function isStill(img) { // ditandai "sticker_s_" saat dikirim -> tidak perlu diunduh ulang
    var row = img.closest('[data-mid]'); if (!row) return false;
    var list = [];
    try { list = list.concat(chatMessages); } catch (e) {}
    try { list = list.concat(groupMessages); } catch (e) {}
    var m = list.find(function (y) { return String(y.id) === row.dataset.mid; });
    return !!m && /^sticker_s_/i.test(m.fileName || '');
  }
  function upgrade(img) {
    var src = img.getAttribute('src') || '';
    if (/^(blob|data):/.test(src)) return;
    var fid = attDriveId(src); if (!fid || isStill(img)) return;
    original(fid).then(function (u) { img.src = u; }).catch(function (e) { console.warn('[stiker]', e.message); });
  }
  var seen = new IntersectionObserver(function (es) {
    es.forEach(function (e) { if (e.isIntersecting) { seen.unobserve(e.target); upgrade(e.target); } });
  }, { rootMargin: '200px' });
  function scan() {
    document.querySelectorAll('img.chat-sticker:not([data-gerak])').forEach(function (img) {
      img.dataset.gerak = '1';
      var fid = attDriveId(img.getAttribute('src') || '');
      if (fid && ATT_BLOB_CACHE[fid]) img.src = ATT_BLOB_CACHE[fid]; else seen.observe(img);
    });
  }
  new MutationObserver(scan).observe(document.body, { childList: true, subtree: true });
  scan();
})();
