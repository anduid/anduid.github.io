/* Pesaner — Peta interaktif di chat (v1)
 * Dimuat SEBELUM loc-live.js. Menyediakan window.pnMap yang dipakai kartu "Lokasi" dan "Lokasi Langsung":
 *  - geser ke segala arah, cubit/scroll untuk zoom, tombol + / −, tombol perbesar (layar penuh), tombol pusatkan
 *  - ketuk dua kali pada peta = buka Google Maps (satu ketukan tidak membuka apa-apa)
 *  - kartu Lokasi Langsung: titik ikut bergerak + jejak rute yang sudah dilalui
 * Ubin peta OpenStreetMap, tanpa library (ringan). Posisi/zoom terakhir disimpan di memori supaya tidak reset saat chat dirender ulang.
 */
(function () {
  'use strict';
  if (window.pnMap) return;

  var TILE = 'https://tile.openstreetmap.org/', ZMIN = 3, ZMAX = 19, Z0 = 16, TRAIL_MAX = 120;
  var VIEW = {}, TRAIL = {}, inst = [];

  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function mx(lng, z) { return (lng + 180) / 360 * 256 * Math.pow(2, z); }
  function my(lat, z) { var r = clamp(lat, -85.05, 85.05) * Math.PI / 180; return (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * 256 * Math.pow(2, z); }
  function ilng(x, z) { var l = x / (256 * Math.pow(2, z)) * 360 - 180; return ((l + 540) % 360) - 180; }
  function ilat(y, z) { var n = Math.PI - 2 * Math.PI * y / (256 * Math.pow(2, z)); return clamp(180 / Math.PI * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n))), -85.05, 85.05); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function meters(a, b) {
    var R = 6371000, r = Math.PI / 180, dLa = (b[0] - a[0]) * r, dLo = (b[1] - a[1]) * r;
    var x = Math.sin(dLa / 2) * Math.sin(dLa / 2) + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(dLo / 2) * Math.sin(dLo / 2);
    return 2 * R * Math.asin(Math.sqrt(x));
  }
  function openGMaps(lat, lng) {
    var a = document.createElement('a');
    a.href = 'https://maps.google.com/?q=' + lat.toFixed(6) + ',' + lng.toFixed(6);
    a.target = '_blank'; a.rel = 'noopener noreferrer'; a.style.display = 'none';
    document.body.appendChild(a); a.click(); setTimeout(function () { if (a.parentNode) a.parentNode.removeChild(a); }, 600);
  }

  /* ───────── satu peta ───────── */
  function MapView(el, big) {
    var m = this;
    m.el = el; m.big = !!big; m.imgs = {}; m.ptr = {}; m.g = null; m.pin = null; m.lt = null; m.raf = 0; m.gone = false;
    m.key = el.getAttribute('data-key') || '';
    m.kind = el.getAttribute('data-kind') || 'static';
    m.sid = el.getAttribute('data-sid') || '';
    m.mk = { lat: parseFloat(el.getAttribute('data-lat')), lng: parseFloat(el.getAttribute('data-lng')) };
    var sv = VIEW[m.key];
    m.v = sv ? { lat: sv.lat, lng: sv.lng, z: sv.z, follow: sv.follow } : { lat: m.mk.lat, lng: m.mk.lng, z: Z0, follow: true };
    el.innerHTML = '<div class="pnm-tiles"><svg class="pnm-trail" width="1" height="1"><polyline fill="none" stroke="#2563EB" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" opacity=".8"/></svg>' +
      '<div class="pnm-mk ' + m.kind + '">' + (m.kind === 'live' ? '<i></i>' : '<span class="material-symbols-outlined">location_on</span>') + '</div></div>' +
      '<span class="pnm-attr">© OpenStreetMap</span>' +
      '<div class="pnm-ctl">' + (m.big ? '' : '<button type="button" class="pnm-btn" data-a="full" aria-label="Perbesar peta"><span class="material-symbols-outlined">open_in_full</span></button>') +
      '<button type="button" class="pnm-btn" data-a="in" aria-label="Zoom masuk">+</button><button type="button" class="pnm-btn" data-a="out" aria-label="Zoom keluar">−</button></div>' +
      '<button type="button" class="pnm-btn pnm-loc" data-a="center" aria-label="Pusatkan"><span class="material-symbols-outlined">my_location</span></button>';
    m.tl = el.querySelector('.pnm-tiles'); m.svg = el.querySelector('.pnm-trail'); m.line = el.querySelector('polyline'); m.mkEl = el.querySelector('.pnm-mk');
    bind(m); m.render();
  }
  MapView.prototype.sched = function () { var m = this; if (!m.raf && !m.gone) m.raf = requestAnimationFrame(function () { m.raf = 0; m.render(); }); };
  MapView.prototype.render = function () {
    var m = this, v = m.v, W = m.el.clientWidth || 250, H = m.el.clientHeight || 160;
    var zi = clamp(Math.round(v.z), ZMIN, ZMAX), n = Math.pow(2, zi), s = Math.pow(2, v.z - zi);
    var cx = mx(v.lng, zi), cy = my(v.lat, zi), hw = W / 2 / s, hh = H / 2 / s;
    var x0 = Math.floor((cx - hw) / 256), x1 = Math.floor((cx + hw) / 256), y0 = Math.floor((cy - hh) / 256), y1 = Math.floor((cy + hh) / 256);
    m.need = {};
    for (var ty = y0; ty <= y1; ty++) {
      if (ty < 0 || ty >= n) continue;
      for (var tx = x0; tx <= x1; tx++) {
        var wx = ((tx % n) + n) % n, k = zi + '/' + tx + '/' + ty;
        m.need[k] = 1;
        if (!m.imgs[k]) {
          var im = new Image(); im.alt = ''; im.draggable = false; im.decoding = 'async';
          im.onerror = function () { this.style.visibility = 'hidden'; };
          im.src = TILE + zi + '/' + wx + '/' + ty + '.png';
          m.imgs[k] = { el: im, z: zi, x: tx, y: ty };
          m.tl.insertBefore(im, m.svg);
        }
      }
    }
    var cxz = {}, cyz = {};
    for (var k2 in m.imgs) {
      var t = m.imgs[k2], sc = Math.pow(2, v.z - t.z), size = 256 * sc;
      var ccx = cxz[t.z] != null ? cxz[t.z] : (cxz[t.z] = mx(v.lng, t.z)), ccy = cyz[t.z] != null ? cyz[t.z] : (cyz[t.z] = my(v.lat, t.z));
      t.el.style.left = ((t.x * 256 - ccx) * sc).toFixed(1) + 'px'; t.el.style.top = ((t.y * 256 - ccy) * sc).toFixed(1) + 'px';
      t.el.style.width = size.toFixed(2) + 'px'; t.el.style.height = size.toFixed(2) + 'px';
    }
    var X = mx(v.lng, v.z), Y = my(v.lat, v.z);
    m.mkEl.style.left = (mx(m.mk.lng, v.z) - X).toFixed(1) + 'px'; m.mkEl.style.top = (my(m.mk.lat, v.z) - Y).toFixed(1) + 'px';
    var tr = m.kind === 'live' ? TRAIL[m.sid] : null;
    if (tr && tr.length > 1) {
      var pts = tr.map(function (p) { return (mx(p[1], v.z) - X).toFixed(1) + ',' + (my(p[0], v.z) - Y).toFixed(1); });
      pts.push((mx(m.mk.lng, v.z) - X).toFixed(1) + ',' + (my(m.mk.lat, v.z) - Y).toFixed(1));
      m.line.setAttribute('points', pts.join(' '));
    } else m.line.setAttribute('points', '');
    m.el.classList.toggle('off', !v.follow);
    VIEW[m.key] = { lat: v.lat, lng: v.lng, z: v.z, follow: v.follow };
    clearTimeout(m.cl); m.cl = setTimeout(function () {       // buang ubin level zoom lama setelah ubin baru siap
      for (var k3 in m.imgs) if (!m.need[k3]) { var o = m.imgs[k3]; if (o.el.parentNode) o.el.parentNode.removeChild(o.el); delete m.imgs[k3]; }
    }, 450);
  };
  MapView.prototype.pan = function (dx, dy) {
    var v = this.v, z = v.z;
    v.lng = ilng(mx(v.lng, z) - dx, z); v.lat = ilat(my(v.lat, z) - dy, z); v.follow = false; this.sched();
  };
  MapView.prototype.zoomAt = function (z2, qx, qy) {       // qx,qy = titik tumpuan relatif ke pusat peta (px)
    var v = this.v, z = v.z; z2 = clamp(z2, ZMIN, ZMAX);
    if (z2 === z) return;
    var lngP = ilng(mx(v.lng, z) + qx, z), latP = ilat(my(v.lat, z) + qy, z);
    v.lng = ilng(mx(lngP, z2) - qx, z2); v.lat = ilat(my(latP, z2) - qy, z2); v.z = z2;
    if (Math.abs(qx) + Math.abs(qy) > 6) v.follow = false;
    this.sched();
  };
  MapView.prototype.animZoom = function (target) {
    var m = this, z0 = m.v.z, t0 = performance.now(); target = clamp(target, ZMIN, ZMAX);
    (function step(t) {
      var p = clamp((t - t0) / 180, 0, 1); m.zoomAt(z0 + (target - z0) * p, 0, 0);
      if (p < 1 && !m.gone) requestAnimationFrame(step);
    })(t0);
  };
  MapView.prototype.setMarker = function (lat, lng) {
    var m = this; m.mk = { lat: lat, lng: lng };
    if (m.v.follow) { m.v.lat = lat; m.v.lng = lng; }
    m.sched();
  };
  MapView.prototype.openMaps = function () { openGMaps(this.mk.lat, this.mk.lng); };
  MapView.prototype.destroy = function () { this.gone = true; cancelAnimationFrame(this.raf); clearTimeout(this.cl); };

  function bind(m) {
    var el = m.el;
    ['touchstart', 'touchmove', 'touchend', 'mousedown', 'mouseup', 'click', 'dblclick', 'contextmenu'].forEach(function (t) {
      el.addEventListener(t, function (e) { e.stopPropagation(); if (t === 'contextmenu' || t === 'dblclick') e.preventDefault(); });
    });
    el.addEventListener('pointerdown', function (e) {
      if (e.target.closest && e.target.closest('.pnm-btn')) return;
      try { el.setPointerCapture(e.pointerId); } catch (x) {}
      m.ptr[e.pointerId] = { x: e.clientX, y: e.clientY };
      var ids = Object.keys(m.ptr);
      if (ids.length === 1) m.g = { t: Date.now(), x: e.clientX, y: e.clientY, moved: false };
      else if (ids.length === 2) {
        var a = m.ptr[ids[0]], b = m.ptr[ids[1]];
        m.pin = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, z: m.v.z }; if (m.g) m.g.moved = true; m.lt = null;
      }
    });
    el.addEventListener('pointermove', function (e) {
      var p = m.ptr[e.pointerId]; if (!p) return;
      var ids = Object.keys(m.ptr);
      if (ids.length === 1) {
        var dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
        if (m.g && !m.g.moved && Math.hypot(e.clientX - m.g.x, e.clientY - m.g.y) > 8) m.g.moved = true;
        if (m.g && m.g.moved) m.pan(dx, dy);
      } else if (ids.length === 2 && m.pin) {
        var a = m.ptr[ids[0]], b = m.ptr[ids[1]], pmx = (a.x + b.x) / 2, pmy = (a.y + b.y) / 2;
        p.x = e.clientX; p.y = e.clientY;
        var nmx = (a.x + b.x) / 2, nmy = (a.y + b.y) / 2, nd = Math.hypot(a.x - b.x, a.y - b.y) || 1, r = el.getBoundingClientRect();
        m.pan(nmx - pmx, nmy - pmy);
        m.zoomAt(m.pin.z + Math.log(nd / m.pin.d) / Math.LN2, nmx - r.left - r.width / 2, nmy - r.top - r.height / 2);
      }
    });
    function up(e) {
      var p = m.ptr[e.pointerId]; if (!p) return;
      delete m.ptr[e.pointerId];
      var left = Object.keys(m.ptr);
      if (!left.length) {
        var g = m.g; m.g = null; m.pin = null;
        if (g && !g.moved && e.type === 'pointerup' && Date.now() - g.t < 350) {     // ketukan: dua kali berturut-turut = buka Google Maps
          var now = Date.now();
          if (m.lt && now - m.lt.t < 420 && Math.hypot(e.clientX - m.lt.x, e.clientY - m.lt.y) < 40) { m.lt = null; m.openMaps(); }
          else m.lt = { t: now, x: e.clientX, y: e.clientY };
        }
      } else if (left.length === 1) { m.pin = null; var q = m.ptr[left[0]]; m.g = { t: 0, x: q.x, y: q.y, moved: true }; }
    }
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    el.addEventListener('wheel', function (e) {
      e.preventDefault();
      var r = el.getBoundingClientRect();
      m.zoomAt(m.v.z - e.deltaY * (e.ctrlKey ? 0.01 : 0.0025), e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2);
    }, { passive: false });
    el.addEventListener('click', function (e) {
      var b = e.target.closest && e.target.closest('.pnm-btn'); if (!b) return;
      var a = b.getAttribute('data-a');
      if (a === 'in') m.animZoom(Math.round(m.v.z) + 1);
      else if (a === 'out') m.animZoom(Math.round(m.v.z) - 1);
      else if (a === 'center') { m.v.follow = true; m.v.lat = m.mk.lat; m.v.lng = m.mk.lng; m.sched(); }
      else if (a === 'full') openFull(m);
    });
  }

  /* ───────── layar penuh ───────── */
  var full = null;
  function closeFull(fromPop) {
    if (!full) return;
    var f = full; full = null;
    f.map.destroy(); inst = inst.filter(function (x) { return x !== f.map; });
    if (f.ov.parentNode) f.ov.parentNode.removeChild(f.ov);
    var orig = f.orig; if (orig && !orig.gone) { var sv = VIEW[orig.key]; if (sv) orig.v = { lat: sv.lat, lng: sv.lng, z: sv.z, follow: sv.follow }; orig.sched(); }
    if (!fromPop && history.state && history.state.pnmFull) { try { history.back(); } catch (e) {} }
  }
  function openFull(m) {
    if (full) return;
    var ov = document.createElement('div'); ov.id = 'pnm-full';
    ov.innerHTML = '<div class="pnm-fh"><button type="button" class="pnm-fx" data-a="close" aria-label="Tutup"><span class="material-symbols-outlined">close</span></button>' +
      '<div class="pnm-ft">' + (m.kind === 'live' ? 'Lokasi Langsung' : 'Lokasi') + '</div>' +
      '<button type="button" class="pnm-fg" data-a="gmaps">Buka di Google Maps</button></div>' +
      '<div class="pnm pnm-big" data-key="' + esc(m.key) + '" data-kind="' + m.kind + '" data-sid="' + esc(m.sid) + '" data-lat="' + m.mk.lat + '" data-lng="' + m.mk.lng + '"></div>' +
      '<div class="pnm-fhint">Geser &amp; cubit untuk zoom · ketuk 2x untuk buka Google Maps</div>';
    document.body.appendChild(ov);
    var big = new MapView(ov.querySelector('.pnm-big'), true); big.el.setAttribute('data-pnm', '1'); inst.push(big);
    full = { ov: ov, map: big, orig: m };
    ov.addEventListener('click', function (e) {
      var b = e.target.closest('[data-a]'); if (!b) return;
      var a = b.getAttribute('data-a');
      if (a === 'close') closeFull(false); else if (a === 'gmaps') big.openMaps();
    });
    try { history.pushState({ pnmFull: 1 }, ''); } catch (e) {}
  }
  window.addEventListener('popstate', function () { if (full) closeFull(true); });

  /* ───────── API & pemindai ───────── */
  function tilesPre(lat, lng) {
    var z = Z0, n = Math.pow(2, z), W = 250, H = 160, px = mx(lng, z), py = my(lat, z), out = '';
    for (var ty = Math.floor((py - H / 2) / 256); ty <= Math.floor((py + H / 2) / 256); ty++) {
      if (ty < 0 || ty >= n) continue;
      for (var tx = Math.floor((px - W / 2) / 256); tx <= Math.floor((px + W / 2) / 256); tx++) {
        out += '<img src="' + TILE + z + '/' + (((tx % n) + n) % n) + '/' + ty + '.png" alt="" draggable="false" style="left:' + (tx * 256 - px).toFixed(1) + 'px;top:' + (ty * 256 - py).toFixed(1) + 'px">';
      }
    }
    return out;
  }
  function mapHtml(o) {
    var mk = o.kind === 'live' ? '<div class="pnm-mk live"><i></i></div>' : '<div class="pnm-mk static"><span class="material-symbols-outlined">location_on</span></div>';
    return '<div class="pnm" data-key="' + esc(o.key) + '" data-kind="' + (o.kind === 'live' ? 'live' : 'static') + '" data-sid="' + esc(o.sid || '') + '" data-lat="' + o.lat + '" data-lng="' + o.lng + '">' +
      '<div class="pnm-tiles">' + tilesPre(o.lat, o.lng) + mk + '</div></div>';
  }
  function staticCard(loc) {
    return '<div class="loc-card pnm-card">' + mapHtml({ key: 's:' + loc.lat + ',' + loc.lng, kind: 'static', lat: loc.lat, lng: loc.lng }) +
      '<div class="loc-info"><div class="loc-title"><span class="material-symbols-outlined" style="font-size:15px;color:#EF4444;font-variation-settings:\'FILL\' 1">location_on</span>Lokasi</div>' +
      '<div class="loc-coord">' + loc.lat.toFixed(5) + ', ' + loc.lng.toFixed(5) + '</div>' +
      '<div class="loc-open">Geser &amp; cubit untuk zoom · ketuk 2x buka Google Maps</div></div></div>';
  }
  function setLive(sid, lat, lng) {
    var tr = TRAIL[sid] || (TRAIL[sid] = []);
    if (!tr.length || meters(tr[tr.length - 1], [lat, lng]) >= 4) { tr.push([lat, lng]); if (tr.length > TRAIL_MAX) tr.shift(); }
    inst.forEach(function (m) { if (m.kind === 'live' && m.sid === sid) m.setMarker(lat, lng); });
  }
  function scan(root) {
    inst = inst.filter(function (m) { if (m.big || m.el.isConnected) return true; m.destroy(); return false; });
    var els = (root || document).querySelectorAll('.pnm:not([data-pnm])');
    for (var i = 0; i < els.length; i++) { els[i].setAttribute('data-pnm', '1'); inst.push(new MapView(els[i], false)); }
  }
  window.pnMap = { mapHtml: mapHtml, staticCard: staticCard, setLive: setLive, scan: scan };

  var css = document.createElement('style'); css.id = 'pn-peta-css';
  css.textContent =
    '.pnm{position:relative;width:100%;height:160px;background:#E5E7EB;overflow:hidden;touch-action:none;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;cursor:grab}' +
    '.pnm:active{cursor:grabbing}' +
    '.pnm-tiles{position:absolute;left:50%;top:50%;width:0;height:0}' +
    '.pnm-tiles img{position:absolute;width:256px;height:256px;max-width:none;pointer-events:none;-webkit-user-drag:none}' +
    '.pnm-trail{position:absolute;left:0;top:0;overflow:visible;pointer-events:none}' +
    '.pnm-mk{position:absolute;width:0;height:0;pointer-events:none}' +
    '.pnm-mk.static span{position:absolute;left:0;top:0;transform:translate(-50%,-92%);color:#EF4444;font-size:38px;line-height:1;filter:drop-shadow(0 2px 2px rgba(0,0,0,.35));font-variation-settings:"FILL" 1}' +
    '.pnm-mk.live i{position:absolute;left:-9px;top:-9px;width:18px;height:18px;border-radius:50%;background:#2563EB;border:3px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.4)}' +
    '.pnm-mk.live i::after{content:"";position:absolute;left:-12px;top:-12px;width:36px;height:36px;border-radius:50%;background:rgba(37,99,235,.28);animation:pnmpulse 1.8s ease-out infinite}' +
    '@keyframes pnmpulse{0%{transform:scale(.4);opacity:.9}100%{transform:scale(1.5);opacity:0}}' +
    '.pnm-attr{position:absolute;right:3px;bottom:2px;font-size:8px;color:#374151;background:rgba(255,255,255,.75);padding:0 3px;border-radius:3px;pointer-events:none}' +
    '.pnm-ctl{position:absolute;right:6px;top:6px;display:flex;flex-direction:column;gap:6px}' +
    '.pnm-btn{width:28px;height:28px;border-radius:8px;border:0;padding:0;background:rgba(255,255,255,.93);color:#111827;box-shadow:0 1px 3px rgba(0,0,0,.3);display:flex;align-items:center;justify-content:center;font-size:18px;font-weight:800;line-height:1;cursor:pointer;touch-action:manipulation}' +
    '.pnm-btn .material-symbols-outlined{font-size:18px}' +
    '.pnm-loc{position:absolute;left:6px;bottom:6px;display:none}.pnm.off .pnm-loc{display:flex}' +
    '.pnm-big .pnm-btn{width:42px;height:42px;font-size:22px;border-radius:12px}.pnm-big .pnm-btn .material-symbols-outlined{font-size:22px}' +
    '.pnm-big .pnm-loc{left:12px;bottom:calc(env(safe-area-inset-bottom,0px) + 36px)}.pnm-big .pnm-ctl{right:12px;top:12px;gap:10px}' +
    '.pnm-big .pnm-attr{bottom:calc(env(safe-area-inset-bottom,0px) + 22px)}' +
    '#pnm-full{position:fixed;left:0;right:0;top:0;bottom:0;z-index:100000;display:flex;flex-direction:column;background:#111}' +
    '#pnm-full .pnm-fh{display:flex;align-items:center;gap:8px;padding:calc(env(safe-area-inset-top,0px) + 8px) 10px 8px;background:#fff;color:#111827}' +
    '#pnm-full .pnm-fx{border:0;background:none;padding:6px;border-radius:50%;display:flex;color:inherit;cursor:pointer}' +
    '#pnm-full .pnm-ft{flex:1;font-weight:800;font-size:15px}' +
    '#pnm-full .pnm-fg{border:0;border-radius:999px;padding:8px 14px;font-size:12px;font-weight:800;background:#2563EB;color:#fff;cursor:pointer}' +
    '#pnm-full .pnm-big{flex:1;height:auto;min-height:0}' +
    '#pnm-full .pnm-fhint{position:absolute;left:0;right:0;bottom:calc(env(safe-area-inset-bottom,0px) + 4px);text-align:center;font-size:10px;color:#111827;pointer-events:none;text-shadow:0 0 3px #fff,0 0 3px #fff}' +
    '.loc-card.pnm-card{display:block;width:250px;max-width:100%;background:#fff;color:#111827;border-radius:12px;overflow:hidden;box-shadow:0 1px 2px rgba(0,0,0,.12)}';
  document.head.appendChild(css);

  var obsT = 0;
  try {
    new MutationObserver(function () { clearTimeout(obsT); obsT = setTimeout(scan, 40); }).observe(document.body, { childList: true, subtree: true });
  } catch (e) { setInterval(scan, 1000); }
  scan();
})();
