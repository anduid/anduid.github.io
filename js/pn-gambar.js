/* Pesaner — gambar feed online. Gambar diunggah lewat uploadChatFile (Drive), referensinya disimpan di teks post:
 * [img:gd<hex fileId>]  (hanya huruf/angka, jadi tetap dikenali sebagai post gambar oleh filter "Gambar"). */
(function () {
  'use strict';
  var L = function (id, en) { try { return currentLang === 'en' ? en : id; } catch (e) { return id; } };
  var say = function (m, t) { try { showToast(m, t || 'success'); } catch (e) {} };
  var hex = function (s) { return Array.prototype.map.call(s, function (c) { return c.charCodeAt(0).toString(16).padStart(2, '0'); }).join(''); };
  var unhex = function (h) { return (h.match(/../g) || []).map(function (x) { return String.fromCharCode(parseInt(x, 16)); }).join(''); };
  var pending = null, cache = {};

  function shrink(file) {
    return createImageBitmap(file).then(function (b) {
      var k = Math.min(1, 1280 / Math.max(b.width, b.height)), c = document.createElement('canvas');
      c.width = Math.round(b.width * k); c.height = Math.round(b.height * k);
      var x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(b, 0, 0, c.width, c.height);
      return new Promise(function (r) { c.toBlob(r, 'image/jpeg', 0.82); });
    });
  }
  function base64(blob) {
    return new Promise(function (ok, no) { var r = new FileReader(); r.onload = function () { ok(r.result.split(',')[1]); }; r.onerror = no; r.readAsDataURL(blob); });
  }
  function load(id) {
    if (!cache[id]) cache[id] = (async function () {
      var res = await apiPostJson('getChatFileData', { username: currentUser.username, fileId: unhex(id.slice(2)) });
      if (!res || !res.success || !res.base64Data) throw new Error('gambar tidak tersedia');
      return 'data:' + (/^image\//.test(res.mimeType) ? res.mimeType : 'image/jpeg') + ';base64,' + res.base64Data;
    })().catch(function (e) { delete cache[id]; throw e; });
    return cache[id];
  }
  function paint() {
    document.querySelectorAll('[data-iid^="gd"]:not([data-gd])').forEach(function (n) {
      try { if (!currentUser) return; } catch (e) { return; }
      n.setAttribute('data-gd', '1');
      load(n.dataset.iid).then(function (u) { n.style.backgroundImage = 'url("' + u + '")'; n.classList.remove('miss'); n.classList.add('has'); })
        .catch(function () { n.classList.add('miss'); });
    });
  }

  function init() {
    if (!window.PN) return;
    var pick = PN.pick_, unpick = PN.unpick, zoom = PN.zoom;
    PN.pick_ = function (input) {
      var f = input.files && input.files[0];
      pending = f ? shrink(f) : null;
      return pick.apply(this, arguments);
    };
    PN.unpick = function () { pending = null; return unpick.apply(this, arguments); };
    PN.zoom = async function (id) {
      if (id.indexOf('gd') !== 0) return zoom.apply(this, arguments);
      try { document.getElementById('pn-lb-img').src = await load(id); document.getElementById('pn-lb').classList.remove('hidden'); } catch (e) {}
    };
    var open = window.openPostModal;
    window.openPostModal = function () { pending = null; return open.apply(this, arguments); };

    var submit = window.submitPost, busy = false;
    window.submitPost = async function () {
      if (!pending) return submit.apply(this, arguments);
      if (busy) return;
      busy = true;
      var btn = document.getElementById('btn-submit-post'), ta = document.getElementById('post-content');
      try {
        if (btn) btn.disabled = true;
        // teks dicek SEBELUM mengunggah, supaya tidak ada file yatim bila terlalu panjang
        if (ta.value.trim().length > 180) { say(L('Teks untuk post gambar maksimal 180 huruf', 'Text for image posts is limited to 180 characters'), 'error'); return; }
        say(L('Mengunggah gambar…', 'Uploading image…'), 'info');
        var blob = await pending;
        var res = await apiPostJson('uploadChatFile', { username: currentUser.username, base64Data: await base64(blob), fileName: 'feed_' + Date.now() + '.jpg', mimeType: 'image/jpeg' });
        var fid = res && res.success ? (res.fileId || attDriveId(res.fileUrl || res.url)) : '';
        if (!fid) throw new Error('unggah gagal');
        ta.value = (ta.value.trim() + ' [img:gd' + hex(fid) + ']').trim();
        PN.unpick();   // cegah modul lama menyimpan salinan lokal lagi
        await submit.apply(this, []);
      } catch (e) {
        console.error(e); say(L('Gambar gagal diunggah. Coba lagi.', 'Image upload failed. Try again.'), 'error');
      } finally { busy = false; if (btn) btn.disabled = false; }
    };

    // tombol "Posting ke Feed" di pembuat Status WA Mood
    var canvas = document.getElementById('wa-canvas'), share = document.querySelector('[onclick="shareWaStatus()"]');
    if (canvas && share) {
      var b = document.createElement('button'); b.type = 'button'; b.id = 'pn-wa-post'; b.className = 'btn-outline w-full text-sm py-2 mt-2';
      b.textContent = '🖼 ' + L('Posting ke Feed', 'Post to Feed');
      var setLabel = window.setLang;
      if (setLabel) window.setLang = function () { var r = setLabel.apply(this, arguments); b.textContent = '🖼 ' + L('Posting ke Feed', 'Post to Feed'); return r; };
      b.onclick = function () {
        if (!waSelectedMood) return;
        renderWaCanvas();
        var label = moodLabel(waSelectedMood);
        canvas.toBlob(function (blob) {
          closeWaStatusModal(); openPostModal();
          PN.pick_({ files: [new File([blob], 'status.png', { type: 'image/png' })] });
          var ta = document.getElementById('post-content');
          ta.value = label + ' #statusgambar'; ta.dispatchEvent(new Event('input'));
        }, 'image/png');
      };
      share.parentNode.insertAdjacentElement('afterend', b);
    }
    new MutationObserver(paint).observe(document.body, { childList: true, subtree: true });
    paint();
  }
  if (document.readyState === 'complete') init(); else window.addEventListener('load', init);
})();
