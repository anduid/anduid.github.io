/* Pesaner — stiker animasi WhatsApp (.was = zip berisi animation/animation.json Lottie) -> APNG.
 * Dimuat sebelum pn-stiker.js. window.pnWas = { isZip(blob), convert(blob) } */
(function () {
  'use strict';
  var LIB = '/js/lottie_canvas.min.js', libP = null;
  function loadLib() {
    if (window.lottie) return Promise.resolve();
    return libP || (libP = new Promise(function (ok, no) {
      var s = document.createElement('script'); s.src = LIB; s.onload = ok;
      s.onerror = function () { libP = null; s.remove(); no(new Error('lottie gagal dimuat')); };
      document.head.appendChild(s);
    }));
  }
  async function isZip(blob) {
    var a = new Uint8Array(await blob.slice(0, 4).arrayBuffer());
    return a[0] === 0x50 && a[1] === 0x4B && a[2] === 3 && a[3] === 4;
  }
  async function readJson(blob) {
    if (blob.size > 3 * 1024 * 1024) throw new Error('file terlalu besar');
    var buf = await blob.arrayBuffer(), v = new DataView(buf), u = new Uint8Array(buf), e = u.length - 22;
    while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
    if (e < 0) throw new Error('zip rusak');
    var p = v.getUint32(e + 16, true), n = v.getUint16(e + 10, true);
    for (var i = 0; i < n; i++) {
      var method = v.getUint16(p + 10, true), csize = v.getUint32(p + 20, true), size = v.getUint32(p + 24, true);
      var nl = v.getUint16(p + 28, true), skip = nl + v.getUint16(p + 30, true) + v.getUint16(p + 32, true), lo = v.getUint32(p + 42, true);
      var name = new TextDecoder().decode(u.subarray(p + 46, p + 46 + nl));
      if (name === 'animation/animation.json') {
        if (size > 8 * 1024 * 1024) throw new Error('animasi terlalu besar');
        var start = lo + 30 + v.getUint16(lo + 26, true) + v.getUint16(lo + 28, true), data = u.subarray(start, start + csize);
        if (method === 8) data = new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
        return JSON.parse(new TextDecoder().decode(data));
      }
      p += 46 + skip;
    }
    throw new Error('bukan stiker WhatsApp');
  }

  var CRC = (function () { var t = new Uint32Array(256); for (var i = 0; i < 256; i++) { var c = i; for (var k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[i] = c >>> 0; } return t; })();
  function chunk(type, data) {
    var out = new Uint8Array(12 + data.length), v = new DataView(out.buffer), c = 0xffffffff, i;
    v.setUint32(0, data.length);
    for (i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
    out.set(data, 8);
    for (i = 4; i < 8 + data.length; i++) c = CRC[(c ^ out[i]) & 255] ^ (c >>> 8);
    v.setUint32(8 + data.length, (c ^ 0xffffffff) >>> 0);
    return out;
  }
  function words(list) { var b = new Uint8Array(list.length * 4), v = new DataView(b.buffer); list.forEach(function (x, i) { v.setUint32(i * 4, x); }); return b; }
  async function parts(canvas) {           // ambil IHDR + IDAT dari PNG satu frame
    var blob = await new Promise(function (r) { canvas.toBlob(r, 'image/png'); });
    var u = new Uint8Array(await blob.arrayBuffer()), v = new DataView(u.buffer), p = 8, out = { idat: [] };
    while (p < u.length) {
      var len = v.getUint32(p), t = String.fromCharCode(u[p + 4], u[p + 5], u[p + 6], u[p + 7]), d = u.subarray(p + 8, p + 8 + len);
      if (t === 'IHDR') out.ihdr = d; else if (t === 'IDAT') out.idat.push(d);
      p += 12 + len;
    }
    return out;
  }
  async function encode(anim, canvas, total, seconds, size, fps) {
    var count = Math.max(1, Math.min(90, Math.round(seconds * fps))), seq = 0, chunks = [];
    var small = document.createElement('canvas'); small.width = small.height = size;
    var ctx = small.getContext('2d');
    for (var i = 0; i < count; i++) {
      anim.goToAndStop(i * total / count, true);
      ctx.clearRect(0, 0, size, size); ctx.drawImage(canvas, 0, 0, size, size);
      var f = await parts(small);
      if (!i) chunks.push(new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', f.ihdr), chunk('acTL', words([count, 0])));
      var fc = new Uint8Array(26), v = new DataView(fc.buffer);
      v.setUint32(0, seq++); v.setUint32(4, size); v.setUint32(8, size);
      v.setUint16(20, Math.round(seconds * 1000 / count)); v.setUint16(22, 1000);   // dispose 0, blend 0 = ganti penuh
      chunks.push(chunk('fcTL', fc));
      f.idat.forEach(function (d) {
        if (!i) return chunks.push(chunk('IDAT', d));
        var x = new Uint8Array(4 + d.length); new DataView(x.buffer).setUint32(0, seq++); x.set(d, 4); chunks.push(chunk('fdAT', x));
      });
    }
    chunks.push(chunk('IEND', new Uint8Array(0)));
    return new Blob(chunks, { type: 'image/png' });
  }
  async function convert(blob) {
    var json = await readJson(blob);
    // jangan memuat apa pun dari luar file
    (json.assets || []).forEach(function (a) { if (a.p && !/^data:image\//.test(a.p)) throw new Error('aset eksternal ditolak'); });
    await loadLib();
    var box = document.createElement('div');
    box.style.cssText = 'position:fixed;left:-9999px;top:0;width:512px;height:512px';
    document.body.appendChild(box);
    var anim;
    try {
      anim = window.lottie.loadAnimation({ container: box, renderer: 'canvas', loop: false, autoplay: false, animationData: json, rendererSettings: { dpr: 1, clearCanvas: true } });
      if (!anim.isLoaded) await new Promise(function (ok, no) { anim.addEventListener('DOMLoaded', ok); setTimeout(function () { no(new Error('animasi tidak termuat')); }, 8000); });
      var total = anim.getDuration(true), seconds = anim.getDuration(false), canvas = box.querySelector('canvas'), out;
      var tries = [[320, 12], [256, 10], [200, 8]];
      for (var i = 0; i < tries.length; i++) {
        out = await encode(anim, canvas, total, seconds, tries[i][0], tries[i][1]);
        if (out.size <= 1500 * 1024) break;
      }
      return out;
    } finally { if (anim) anim.destroy(); box.remove(); }
  }
  window.pnWas = { isZip: isZip, convert: convert };
})();
