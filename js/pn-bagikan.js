/* Pesaner — "Bagikan ke luar": menu pesan -> WhatsApp, SMS, medsos, dan aplikasi lain. */
(function () {
  'use strict';
  var L = function (id, en) { try { return currentLang === 'en' ? en : id; } catch (e) { return id; } };
  var say = function (m, t) { try { showToast(m, t || 'success'); } catch (e) {} };
  var B = function () { return window.AndroidBridge; };

  function find(row) {
    var list; try { list = row.closest('#group-messages') ? groupMessages : chatMessages; } catch (e) { return null; }
    return list.find(function (x) { return String(x.id) === String(row.dataset.mid); });
  }
  function textOf(m) {
    if (m.type === 'contact') { try { var c = JSON.parse(m.content); return [c.name, c.phone].filter(Boolean).join('\n'); } catch (e) {} }
    return String(m.content || '');
  }
  async function fileOf(m) {
    var blob = null;
    try { var r = await fetch(m.fileUrl); if (r.ok && !/text\/html/.test(r.headers.get('content-type') || '')) blob = await r.blob(); } catch (e) {}
    if (!blob) {   // Drive tidak mengizinkan fetch langsung -> lewat Apps Script
      var id = typeof attDriveId === 'function' ? attDriveId(m.fileUrl) : '';
      var res = id && await apiPostJson('getChatFileData', { username: currentUser.username, fileId: id });
      if (!res || !res.success || !res.base64Data) throw new Error('file tidak bisa diambil');
      var bin = atob(res.base64Data), a = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i);
      blob = new Blob([a], { type: res.mimeType || 'application/octet-stream' });
    }
    var type = blob.type || 'application/octet-stream', name = m.fileName || 'pesaner';
    if (!/\.[a-z0-9]{2,5}$/i.test(name)) name += '.' + (type.split('/')[1] || 'bin').split(/[;+]/)[0].replace('jpeg', 'jpg');
    return new File([blob], name, { type: type });
  }
  function nativeFile(file) {
    return new Promise(function (ok, no) {
      var r = new FileReader();
      r.onload = function () { try { B().shareFile(r.result, file.name, file.type); ok(); } catch (e) { no(e); } };
      r.onerror = no; r.readAsDataURL(file);
    });
  }
  function download(file) {
    var u = URL.createObjectURL(file), a = document.createElement('a');
    a.href = u; a.download = file.name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(u); }, 2000);
  }
  // Browser hanya mengizinkan share() tepat setelah ketukan; kalau unduhan file lama, minta ketuk sekali lagi.
  function retryButton(data) {
    var b = document.createElement('button'); b.type = 'button'; b.textContent = L('File siap. Ketuk untuk membagikan', 'File ready. Tap to share');
    b.style.cssText = 'position:fixed;left:16px;right:16px;bottom:90px;z-index:100001;padding:14px;border:0;border-radius:14px;background:#FFB800;color:#091A4B;font-weight:800';
    b.onclick = function () { b.remove(); navigator.share(data).catch(function () {}); };
    document.body.appendChild(b); setTimeout(function () { b.remove(); }, 15000);
  }
  async function webShare(data, fallback) {
    if (!navigator.share || (data.files && !(navigator.canShare && navigator.canShare(data)))) return fallback();
    try { await navigator.share(data); }
    catch (e) { if (e.name === 'NotAllowedError') retryButton(data); else if (e.name !== 'AbortError') fallback(); }
  }

  async function share(m) {
    try {
      if (m.fileUrl && m.type !== 'contact') {
        say(L('Menyiapkan file…', 'Preparing file…'), 'info');
        var file = await fileOf(m);
        if (B() && B().shareFile) return await nativeFile(file);
        return await webShare({ files: [file] }, function () { download(file); say(L('Browser ini tidak bisa membagikan file. File diunduh.', 'This browser cannot share files. File downloaded.'), 'info'); });
      }
      var text = textOf(m);
      if (B() && B().shareText) return B().shareText(text);
      await webShare({ text: text }, function () { window.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank', 'noopener'); });
    } catch (e) { console.error(e); say(L('Gagal membagikan', 'Could not share'), 'error'); }
  }

  function addButton() {
    var box = document.querySelector('#wa-pop .wa-acts'), row = document.querySelector('.chat-bubble-row.wa-sel');
    if (!box || !row || box.querySelector('[data-pn-share]')) return;
    var m = find(row);
    if (!m || /^viewonce_/i.test(m.fileName || '') || !(m.fileUrl || textOf(m))) return;   // foto sekali lihat tidak boleh keluar
    var b = document.createElement('button'); b.type = 'button'; b.className = 'wa-mi'; b.setAttribute('data-pn-share', '');
    b.innerHTML = '<span class="material-symbols-outlined">share</span><span></span>';
    b.lastChild.textContent = L('Bagikan ke luar', 'Share outside');
    b.onclick = function () { try { waClosePop(); } catch (e) {} share(m); };
    box.appendChild(b);
  }
  function init() {
    var pop = document.getElementById('wa-pop');
    if (pop) new MutationObserver(addButton).observe(pop, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
