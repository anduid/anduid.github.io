/* Pesaner — media: kompres kirim (foto/stiker/video), penampil video diperbesar, menu lampiran ringkas.
 * Dimuat PALING AKHIR (setelah pn-stiker.js). Tidak mengubah alur lama: hanya membungkus
 * uploadThenSendChatFile / uploadThenSendGroupFile sehingga semua jalur (galeri, kamera, stiker,
 * video note, grup) ikut terkompres. Bila kompresi gagal / hasilnya tidak lebih kecil -> file asli dikirim. */
(function () {
  'use strict';
  if (window.__pnMedia) return; window.__pnMedia = 1;

  /* ======================= PENGATURAN ======================= */
  var CFG = {
    imgMax: 1280,        // sisi terpanjang foto (px)
    imgQuality: 0.74,    // kualitas JPEG/WebP foto
    stkMax: 512,         // sisi terpanjang stiker (px)
    stkQuality: 0.85,
    vidMax: 640,         // sisi terpanjang video (px)
    vidBitrate: 700000,  // bit/detik video
    audBitrate: 64000,   // bit/detik audio
    vidMinBytes: 1.2 * 1024 * 1024, // di bawah ini tidak dikompres
    vidMaxSeconds: 240,  // video lebih panjang dari ini dilewati (kompresi berjalan real-time)
    gain: 0.92           // hasil harus < 92% ukuran asli, kalau tidak pakai file asli
  };

  var $ = function (id) { return document.getElementById(id); };
  function toast(m, t) { try { if (typeof showToast === 'function') return showToast(m, t || 'info'); } catch (e) {} }
  function swapExt(name, ext) {
    name = String(name || '');
    if (!name) return name;
    return /\.[A-Za-z0-9]{2,5}$/.test(name) ? name.replace(/\.[A-Za-z0-9]{2,5}$/, '.' + ext) : name + '.' + ext;
  }
  function fmt(n) { return n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB'; }

  /* ======================= KOMPRES FOTO / STIKER ======================= */
  function loadBitmap(file) {
    if (window.createImageBitmap) {
      return createImageBitmap(file, { imageOrientation: 'from-image' }).catch(function () { return viaImg(file); });
    }
    return viaImg(file);
  }
  function viaImg(file) {
    return new Promise(function (res, rej) {
      var u = URL.createObjectURL(file), im = new Image();
      im.onload = function () { URL.revokeObjectURL(u); res(im); };
      im.onerror = function () { URL.revokeObjectURL(u); rej(new Error('gambar tidak terbaca')); };
      im.src = u;
    });
  }
  function toBlob(canvas, mime, q) {
    return new Promise(function (res) { try { canvas.toBlob(res, mime, q); } catch (e) { res(null); } });
  }

  async function compressImage(file, isSticker) {
    var mime = (file.type || '').toLowerCase();
    if (!/^image\//.test(mime) || /gif|svg/.test(mime)) return null; // GIF animasi & SVG dibiarkan
    var head = new TextDecoder('latin1').decode(await file.slice(0, 4096).arrayBuffer());
    if (head.indexOf('acTL') > 0 || head.indexOf('ANIM') > 0) return null; // APNG & WebP animasi dibiarkan
    var bmp = await loadBitmap(file);
    var w = bmp.width, h = bmp.height;
    var max = isSticker ? CFG.stkMax : CFG.imgMax;
    var s = Math.min(1, max / Math.max(w, h));
    var cw = Math.max(1, Math.round(w * s)), ch = Math.max(1, Math.round(h * s));
    var c = document.createElement('canvas'); c.width = cw; c.height = ch;
    var ctx = c.getContext('2d');
    var keepAlpha = isSticker || /png|webp/.test(mime);
    var out = null, ext = 'jpg';
    if (keepAlpha) {
      // WebP menjaga transparansi dengan ukuran kecil. Jika browser tak mendukung, toBlob memberi PNG.
      ctx.drawImage(bmp, 0, 0, cw, ch);
      var q = isSticker ? CFG.stkQuality : CFG.imgQuality;
      var wb = await toBlob(c, 'image/webp', q);
      if (wb && wb.type === 'image/webp') { out = wb; ext = 'webp'; }
      else if (isSticker) { var pb = await toBlob(c, 'image/png'); if (pb) { out = pb; ext = 'png'; } }
    }
    if (!out) {
      ctx.clearRect(0, 0, cw, ch);
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cw, ch); // JPEG tak punya alpha
      ctx.drawImage(bmp, 0, 0, cw, ch);
      out = await toBlob(c, 'image/jpeg', CFG.imgQuality); ext = 'jpg';
    }
    try { if (bmp.close) bmp.close(); } catch (e) {}
    if (!out) return null;
    // Tidak diperkecil & tidak lebih kecil -> pakai asli
    if (s === 1 && out.size >= file.size * CFG.gain) return null;
    if (out.size >= file.size) return null;
    var base = (file.name || 'foto').replace(/\.[A-Za-z0-9]{2,5}$/, '');
    return { file: new File([out], base + '.' + ext, { type: out.type, lastModified: Date.now() }), ext: ext };
  }

  /* ======================= KOMPRES VIDEO ======================= */
  var vidCancel = null;
  function pill(text, onSkip) {
    var p = $('pnm-pill');
    if (!p) {
      p = document.createElement('div'); p.id = 'pnm-pill';
      p.innerHTML = '<span class="pnm-spin"></span><span class="pnm-t"></span><button type="button">Lewati</button>';
      document.body.appendChild(p);
    }
    p.querySelector('.pnm-t').textContent = text;
    var b = p.querySelector('button'); b.onclick = onSkip || null; b.style.display = onSkip ? '' : 'none';
    p.classList.add('on');
  }
  function pillOff() { var p = $('pnm-pill'); if (p) p.classList.remove('on'); }

  function pickRecorderMime() {
    if (!window.MediaRecorder || !MediaRecorder.isTypeSupported) return '';
    // WebM lebih dulu: paling andal di Chrome/Android WebView. MP4 hanya cadangan (Safari).
    var list = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4'];
    for (var i = 0; i < list.length; i++) { try { if (MediaRecorder.isTypeSupported(list[i])) return list[i]; } catch (e) {} }
    return '';
  }

  /* ---- WebM hasil MediaRecorder tidak punya durasi (Infinity) -> sisipkan elemen Duration ---- */
  function vint(u8, p) { // baca EBML variable-int; kembalikan {len, val, unk}
    var b = u8[p], len = 1, mask = 0x80;
    while (len <= 8 && !(b & mask)) { len++; mask >>= 1; }
    if (len > 8) return null;
    var val = b & (mask - 1), allOnes = (val === mask - 1);
    for (var i = 1; i < len; i++) { val = val * 256 + u8[p + i]; if (u8[p + i] !== 255) allOnes = false; }
    return { len: len, val: val, unk: allOnes };
  }
  async function fixWebmDuration(blob, durSec) {
    try {
      if (!/webm/.test(blob.type)) return blob;
      var head = new Uint8Array(await blob.slice(0, 4096).arrayBuffer());
      var p = 0;
      if (!(head[0] === 0x1A && head[1] === 0x45 && head[2] === 0xDF && head[3] === 0xA3)) return blob;
      var sz = vint(head, 4); p = 4 + sz.len + sz.val;                 // lewati header EBML
      if (!(head[p] === 0x18 && head[p + 1] === 0x53 && head[p + 2] === 0x80 && head[p + 3] === 0x67)) return blob;
      var ss = vint(head, p + 4); if (!ss || !ss.unk) return blob;      // hanya Segment berukuran "unknown"
      p += 4 + ss.len;
      while (p < head.length - 12) {
        var idLen = 1, m = 0x80; while (idLen <= 4 && !(head[p] & m)) { idLen++; m >>= 1; }
        var id = 0; for (var i = 0; i < idLen; i++) id = id * 256 + head[p + i];
        var es = vint(head, p + idLen); if (!es) return blob;
        var start = p + idLen + es.len, end = start + es.val;
        if (id === 0x1549A966) {                                         // Info
          if (end > head.length) return blob;
          var info = head.subarray(start, end), scale = 1000000, q = 0;
          while (q < info.length - 2) {
            var cl = 1, cm = 0x80; while (cl <= 4 && !(info[q] & cm)) { cl++; cm >>= 1; }
            var cid = 0; for (var k = 0; k < cl; k++) cid = cid * 256 + info[q + k];
            var cs = vint(info, q + cl); if (!cs) break;
            if (cid === 0x4489) return blob;                             // sudah ada Duration
            if (cid === 0x2AD7B1) { var v = 0; for (var z = 0; z < cs.val; z++) v = v * 256 + info[q + cl + cs.len + z]; scale = v || scale; }
            q += cl + cs.len + cs.val;
          }
          var dur = new Uint8Array(11); dur[0] = 0x44; dur[1] = 0x89; dur[2] = 0x88;
          new DataView(dur.buffer).setFloat64(3, durSec * 1e9 / scale, false);
          var nl = info.length + dur.length;
          var hdr = new Uint8Array(4 + 8); hdr.set([0x15, 0x49, 0xA9, 0x66, 0x01]);
          for (var j = 6, t = nl; j >= 0; j--) { hdr[5 + j] = t % 256; t = Math.floor(t / 256); }
          return new Blob([head.subarray(0, p), hdr, info, dur, blob.slice(end)], { type: blob.type });
        }
        p = end;
      }
    } catch (e) { console.warn('[pn-media] fix durasi webm gagal', e && e.message); }
    return blob;
  }

  /* ---- ukur kecerahan frame (deteksi video hitam) ---- */
  var lumCv = null;
  function lum(el) {
    try {
      if (!lumCv) { lumCv = document.createElement('canvas'); lumCv.width = lumCv.height = 16; }
      var c = lumCv.getContext('2d', { willReadFrequently: true });
      c.drawImage(el, 0, 0, 16, 16);
      var d = c.getImageData(0, 0, 16, 16).data, sum = 0;
      for (var i = 0; i < d.length; i += 4) sum += d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11;
      return sum / (d.length / 4);
    } catch (e) { return -1; }
  }
  // Putar hasil kompresi dan pastikan gambarnya muncul (tidak hitam) & waktu berjalan.
  async function verifyPlayable(blob, srcLum) {
    var u = URL.createObjectURL(blob), v = document.createElement('video');
    v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = u;
    try {
      await new Promise(function (res, rej) {
        var t = setTimeout(function () { rej(new Error('verifikasi timeout')); }, 8000);
        v.onloadeddata = function () { clearTimeout(t); res(); };
        v.onerror = function () { clearTimeout(t); rej(new Error('hasil tidak bisa dibuka')); };
      });
      await v.play();
      var best = -1, t0 = v.currentTime, moved = false;
      for (var i = 0; i < 12; i++) {
        await new Promise(function (r) { setTimeout(r, 250); });
        best = Math.max(best, lum(v));
        if (v.currentTime > t0 + 0.2) moved = true;
        if (moved && best > 12) break;
      }
      if (!moved) return false;
      if (best < 0) return false;
      if (srcLum > 20 && best < Math.min(10, srcLum * 0.3)) return false; // sumber terang tapi hasil hitam
      return true;
    } catch (e) { return false; }
    finally { try { v.pause(); } catch (e) {} v.removeAttribute('src'); try { v.load(); } catch (e) {} URL.revokeObjectURL(u); }
  }

  async function compressVideo(file) {
    var mime = pickRecorderMime();
    if (!mime || !HTMLCanvasElement.prototype.captureStream) return null;
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;

    var url = URL.createObjectURL(file);
    var v = document.createElement('video');
    v.src = url; v.playsInline = true; v.preload = 'auto'; v.setAttribute('playsinline', '');
    var ac = null, rec = null, raf = 0, done = false, skipped = false, timer = 0, srcLum = 0;
    var cleanup = function () {
      done = true; cancelAnimationFrame(raf); clearTimeout(timer);
      try { if (rec && rec.state !== 'inactive') rec.stop(); } catch (e) {}
      try { v.pause(); } catch (e) {}
      try { if (ac) ac.close(); } catch (e) {}
      v.removeAttribute('src'); try { v.load(); } catch (e) {}
      URL.revokeObjectURL(url); vidCancel = null; pillOff();
    };
    try {
      await new Promise(function (res, rej) {
        var t = setTimeout(function () { rej(new Error('metadata timeout')); }, 10000);
        v.onloadeddata = function () { clearTimeout(t); res(); }; // frame pertama sudah siap digambar
        v.onerror = function () { clearTimeout(t); rej(new Error('video tidak terbaca')); };
      });
      var dur = v.duration;
      if (!isFinite(dur) || dur <= 0 || dur > CFG.vidMaxSeconds || !v.videoWidth) { cleanup(); return null; }

      var s = Math.min(1, CFG.vidMax / Math.max(v.videoWidth, v.videoHeight));
      var cw = Math.max(2, Math.round(v.videoWidth * s / 2) * 2), ch = Math.max(2, Math.round(v.videoHeight * s / 2) * 2);
      var c = document.createElement('canvas'); c.width = cw; c.height = ch;
      var ctx = c.getContext('2d');
      ctx.fillStyle = '#000'; ctx.fillRect(0, 0, cw, ch);
      ctx.drawImage(v, 0, 0, cw, ch);                 // gambar frame pertama SEBELUM merekam
      srcLum = Math.max(0, lum(v));

      ac = new AC();
      try { if (ac.state === 'suspended') await ac.resume(); } catch (e) {}
      var src = ac.createMediaElementSource(v);
      var dest = ac.createMediaStreamDestination();
      src.connect(dest); // tidak disambung ke speaker -> senyap saat diproses

      var stream = c.captureStream(30);
      dest.stream.getAudioTracks().forEach(function (t) { stream.addTrack(t); });

      var chunks = [];
      rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: CFG.vidBitrate, audioBitsPerSecond: CFG.audBitrate });
      rec.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
      var stopped = new Promise(function (res) { rec.onstop = res; });

      vidCancel = function () { skipped = true; try { if (rec.state !== 'inactive') rec.stop(); } catch (e) {} };
      var label = 'Mengompres video… ';
      pill(label + '0%', function () { vidCancel && vidCancel(); });

      var lastLum = 0;
      var draw = function () {
        if (done) return;
        try { ctx.drawImage(v, 0, 0, cw, ch); } catch (e) {}
        var now = performance.now();
        if (now - lastLum > 500) { lastLum = now; srcLum = Math.max(srcLum, lum(v)); }
        pill(label + Math.min(99, Math.round(v.currentTime / dur * 100)) + '%', function () { vidCancel && vidCancel(); });
        raf = requestAnimationFrame(draw);
      };
      v.onended = function () { try { if (rec.state !== 'inactive') rec.stop(); } catch (e) {} };
      timer = setTimeout(function () { skipped = true; try { if (rec.state !== 'inactive') rec.stop(); } catch (e) {} }, dur * 1000 * 2 + 20000);

      rec.start(500);
      await v.play(); // gagal bila diblokir kebijakan autoplay -> masuk catch -> file asli
      draw();
      await stopped;
      var ok = !skipped && chunks.length;
      var blob = ok ? new Blob(chunks, { type: (rec.mimeType || mime).split(';')[0] }) : null;
      cleanup();
      if (!blob || blob.size >= file.size * CFG.gain) return null;

      blob = await fixWebmDuration(blob, dur);
      pill('Memeriksa hasil kompresi…');
      var good = await verifyPlayable(blob, srcLum);
      pillOff();
      if (!good) { console.warn('[pn-media] hasil kompresi gagal diverifikasi, kirim video asli'); return null; }

      var ext = /mp4/.test(blob.type) ? 'mp4' : 'webm';
      var base = (file.name || 'video').replace(/\.[A-Za-z0-9]{2,5}$/, '');
      return { file: new File([blob], base + '.' + ext, { type: blob.type, lastModified: Date.now() }), ext: ext };
    } catch (e) {
      console.warn('[pn-media] kompres video dilewati:', e && e.message);
      cleanup();
      return null;
    }
  }

  /* ======================= PEMBUNGKUS UPLOAD ======================= */
  async function prepare(file, type, displayName) {
    try {
      var name = displayName || file.name || '';
      var res = null;
      if (type === 'image') {
        res = await compressImage(file, /^sticker_/i.test(name));
      } else if (type === 'video' && !/^videonote_/i.test(name) && file.size >= CFG.vidMinBytes) {
        res = await compressVideo(file);
      }
      if (res) {
        console.log('[pn-media] ' + type + ': ' + fmt(file.size) + ' -> ' + fmt(res.file.size));
        return { file: res.file, name: swapExt(name, res.ext) };
      }
    } catch (e) { console.warn('[pn-media] kompres gagal, kirim asli:', e && e.message); pillOff(); }
    return { file: file, name: displayName };
  }

  function wrap(fn) {
    var orig = window[fn];
    if (typeof orig !== 'function' || orig.__pnm) return;
    var w = async function (file, type, displayName, extra) {
      if (file && file.size) { var r = await prepare(file, type, displayName); file = r.file; displayName = r.name; }
      return orig.call(this, file, type, displayName, extra);
    };
    w.__pnm = 1; window[fn] = w;
  }
  window.pnmFixWebm = fixWebmDuration;
  window.pnmPrepare = prepare; // dipakai chat dalam panggilan
  wrap('uploadThenSendChatFile');
  wrap('uploadThenSendGroupFile');

  /* ======================= PENAMPIL VIDEO DIPERBESAR ======================= */
  var pv = null, pvSrcVideo = null;
  function closeVideoViewer() {
    var v = $('vid-viewer'); if (!v) return;
    var vv = v.querySelector('video');
    if (vv && pvSrcVideo) { try { if (isFinite(vv.currentTime)) pvSrcVideo.currentTime = vv.currentTime; } catch (e) {} }
    if (vv) { try { vv.pause(); } catch (e) {} vv.removeAttribute('src'); try { vv.load(); } catch (e) {} }
    v.remove(); pv = null; pvSrcVideo = null;
    document.removeEventListener('keydown', pvKey, true);
  }
  function pvKey(e) { if (e.key === 'Escape') { e.stopPropagation(); closeVideoViewer(); } }

  function openVideoViewer(inline) {
    var src = inline.currentSrc || inline.src; if (!src) return;
    closeVideoViewer();
    try { inline.pause(); } catch (e) {}
    pvSrcVideo = inline;
    var fid = inline.dataset.fid || '';
    var link = fid ? 'https://drive.google.com/file/d/' + fid + '/view' : '';
    var v = document.createElement('div'); v.id = 'vid-viewer';
    v.innerHTML = '<div class="pv-top"><span class="pv-note"></span><span class="pv-btns">' +
      (link ? '<a href="' + link + '" target="_blank" rel="noopener noreferrer">Buka asli</a>' : '') +
      '<button type="button" id="pv-close">Tutup ✕</button></span></div>' +
      '<video playsinline controls autoplay></video><div class="pv-err">Video gagal diputar.</div>';
    var vv = v.querySelector('video');
    vv.addEventListener('error', function () { v.classList.add('bad'); });
    vv.addEventListener('loadedmetadata', function () {
      // WebM hasil MediaRecorder kadang durasinya Infinity -> paksa hitung agar bisa digeser
      if (vv.duration === Infinity) {
        vv.currentTime = 1e101;
        vv.addEventListener('timeupdate', function fix() { vv.removeEventListener('timeupdate', fix); vv.currentTime = 0; });
      }
      var t = inline.currentTime; if (t > 0.3 && isFinite(t)) { try { vv.currentTime = t; } catch (e) {} }
    }, { once: true });
    vv.src = src.replace(/#.*$/, '');
    v.addEventListener('click', function (e) {
      if (e.target.id === 'pv-close' || e.target === v) closeVideoViewer();
    });
    document.body.appendChild(v);
    document.addEventListener('keydown', pvKey, true);
    var p = vv.play(); if (p && p.catch) p.catch(function () {});
  }
  window.openVideoViewer = openVideoViewer;

  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('.pnm-expand'); if (!b) return;
    e.preventDefault(); e.stopPropagation();
    var vid = b.parentNode.querySelector('video.att-player'); if (vid) openVideoViewer(vid);
  }, true);

  var scanQ = 0;
  function scan() {
    scanQ = 0;
    var list = document.querySelectorAll('.att-media video.att-player:not([data-pnm])');
    for (var i = 0; i < list.length; i++) {
      var vid = list[i]; vid.setAttribute('data-pnm', '1');
      var box = vid.parentNode; if (!box || !box.classList.contains('att-media')) continue;
      box.classList.add('pnm-vid');
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'pnm-expand'; b.title = 'Perbesar'; b.setAttribute('aria-label', 'Perbesar video');
      b.innerHTML = '<span class="material-symbols-outlined">fullscreen</span>';
      vid.insertAdjacentElement('afterend', b);
    }
  }
  new MutationObserver(function () { if (!scanQ) scanQ = requestAnimationFrame(scan); })
    .observe(document.body, { childList: true, subtree: true });
  scan();

  /* ======================= CSS ======================= */
  var css = document.createElement('style'); css.id = 'pnm-css';
  css.textContent = [
    /* ---- penampil video (serupa penampil foto) ---- */
    '#vid-viewer{position:fixed;inset:0;z-index:99999;background:rgba(0,0,0,.94);display:flex;align-items:center;justify-content:center;flex-direction:column;padding:env(safe-area-inset-top) 0 env(safe-area-inset-bottom)}',
    '#vid-viewer video{max-width:100vw;max-height:84vh;width:auto;height:auto;background:#000;outline:0}',
    '#vid-viewer .pv-top{position:absolute;top:env(safe-area-inset-top);left:0;right:0;display:flex;justify-content:space-between;align-items:center;padding:12px 16px;color:#fff;font-size:13px;z-index:2}',
    '#vid-viewer .pv-btns{display:flex;gap:8px;margin-left:auto}',
    '#vid-viewer button,#vid-viewer a{color:#fff;background:rgba(255,255,255,.16);border:0;border-radius:999px;padding:8px 14px;font-size:13px;text-decoration:none;cursor:pointer}',
    '#vid-viewer .pv-err{display:none;color:#fff;font-size:14px;opacity:.8;position:absolute}',
    '#vid-viewer.bad video{display:none}#vid-viewer.bad .pv-err{display:block}',
    /* tombol perbesar di pojok video */
    '.att-media.pnm-vid{position:relative;width:fit-content;max-width:100%}',
    '.pnm-expand{position:absolute;top:6px;right:6px;width:30px;height:30px;padding:0;border:0;border-radius:50%;background:rgba(0,0,0,.55);color:#fff;display:grid;place-items:center;cursor:pointer;z-index:2;backdrop-filter:blur(4px);-webkit-backdrop-filter:blur(4px)}',
    '.pnm-expand .material-symbols-outlined{font-size:19px}',
    '.att-media.failed .pnm-expand{display:none}',
    /* pil progres kompres */
    '#pnm-pill{position:fixed;left:50%;bottom:calc(84px + env(safe-area-inset-bottom));transform:translate(-50%,20px);opacity:0;pointer-events:none;z-index:100000;display:flex;align-items:center;gap:10px;padding:8px 8px 8px 14px;border-radius:999px;background:rgba(20,16,44,.92);color:#fff;font-size:13px;font-weight:600;box-shadow:0 8px 24px rgba(0,0,0,.4);transition:.25s}',
    '#pnm-pill.on{opacity:1;transform:translate(-50%,0);pointer-events:auto}',
    '#pnm-pill button{border:0;border-radius:999px;padding:6px 12px;font-size:12px;font-weight:700;color:#fff;background:rgba(255,255,255,.18);cursor:pointer}',
    '.pnm-spin{width:14px;height:14px;border-radius:50%;border:2px solid rgba(255,255,255,.3);border-top-color:#fff;animation:pnmspin .8s linear infinite}',
    '@keyframes pnmspin{to{transform:rotate(360deg)}}',

    /* ---- menu lampiran ringkas: 4 kolom, tanpa scroll ---- */
    '#chat-attach-menu.cute-menu:not(.hidden),#group-attach-menu.cute-menu:not(.hidden){grid-template-columns:repeat(4,1fr)!important;gap:4px!important;padding:8px 8px 8px!important;margin:0 6px 6px!important;max-height:none!important;overflow:visible!important;border-radius:20px!important;animation-duration:.22s!important}',
    '.cute-menu .cm-head{display:none!important}',
    '.cute-menu .att-tile{padding:5px 2px 4px!important;gap:1px!important;border-radius:14px!important;border-bottom-width:2px!important;animation-duration:.2s!important;animation-delay:calc(var(--n)*12ms)!important;min-width:0}',
    '.cute-menu .att-tile .o{width:34px!important;height:34px!important;border-radius:12px!important;font-size:18px!important;box-shadow:inset 0 2px 3px rgba(255,255,255,.5),inset 0 -3px 5px rgba(0,0,0,.18),0 3px 0 var(--d)!important}',
    '.cute-menu .att-tile b{font-size:10px!important;margin-top:3px!important;line-height:1.1!important;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%}',
    '.cute-menu .att-tile small{display:none!important}',
    '.cute-menu .att-tile.w{flex-direction:row!important;gap:8px!important;padding:5px 8px!important;justify-content:flex-start}',
    '.cute-menu .att-tile.w .o{flex:none}',
    '.cute-menu .att-tile.w b{margin-top:0!important;font-size:11px!important}',
    '.chat-input-bar>button:first-child{width:38px!important;height:38px!important}',
    /* menu P2P: satu baris */
    '#p2p-attach-menu{grid-template-columns:repeat(5,1fr)!important;gap:4px!important;padding-top:6px!important;padding-bottom:6px!important}',
    '#p2p-attach-menu>button{padding:4px 0!important;gap:0!important}',
    '#p2p-attach-menu>button .material-symbols-outlined{font-size:22px!important}',
    '#p2p-attach-menu>button span.text-\\[10px\\]{font-size:9.5px!important}'
  ].join('\n');
  document.head.appendChild(css);
})();
