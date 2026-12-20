/* Pesaner — Lokasi Langsung (gaya WhatsApp) v2 (peta interaktif lewat pn-peta.js bila tersedia)
 * Dimuat SETELAH loc-share-js. Menambah: pilihan durasi di modal Bagikan Lokasi, kartu peta yang bergerak,
 * banner "sedang berbagi", tombol Hentikan, dan (Android) layanan latar agar GPS tetap jalan saat app diminimalkan.
 *
 * Format pesan (tipe 'text', backend lama tetap jalan):
 *   📍 Lokasi Langsung\nhttps://maps.google.com/?q=LAT,LNG\n🔴 live:SID:EXPIRY_MS
 * Pembaruan posisi dikirim lewat dua jalur paralel:
 *   1) WebRTC langsung (PeerJS, ID pnlive1_<username>)  -> tanpa backend, tapi kedua HP harus online bersamaan
 *   2) Server (opsional): action updateLiveLocation / getLiveLocation -> lihat BACKEND_LIVE_LOCATION.gs
 *      Bila backend belum punya action itu, jalur ini mati otomatis dan hanya jalur 1 yang dipakai.
 */
(function () {
  'use strict';
  if (window.__pnLive) return;
  window.__pnLive = true;

  var LS_SESS = 'pn_live_sessions_v1', LS_END = 'pn_live_ended_v1';
  var STALE_MS = 90000, PUSH_MIN_MS = 6000, PUSH_HEARTBEAT_MS = 25000, PUSH_MIN_DIST = 8, SRV_MIN_MS = 10000;
  var LIVE_RE = /^📍[^\n]*\n\s*https:\/\/maps\.google\.com\/\?q=(-?\d{1,3}(?:\.\d+)?),(-?\d{1,3}(?:\.\d+)?)\s*\n\s*🔴 ?live:([a-z0-9]{8,24}):(\d{10,14})\s*$/;

  var pos = {};              // sid -> {lat,lng,acc,ts,stop}
  var seen = {};             // sid -> true (sid yang pernah tampil di chat = sah menerima paket)
  var ended = loadJson(LS_END, []).reduce(function (o, s) { o[s] = 1; return o; }, {});
  var sessions = [];         // sesi milik saya
  var watchId = null, srvFail = 0, srvOff = false, lastPollAt = 0;

  /* ───────── util ───────── */
  function loadJson(k, d) { try { var v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } }
  function saveJson(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function toast(m, t) { try { if (typeof showToast === 'function') showToast(m, t || 'success'); } catch (e) {} }
  function ck(u) { return String(u || '').toLowerCase().replace(/^@/, '').replace(/[^a-z0-9_-]/g, ''); }
  function meU() { try { return (typeof currentUser !== 'undefined' && currentUser && currentUser.username) ? ck(currentUser.username) : ''; } catch (e) { return ''; } }
  function rid() { var a = new Uint8Array(9); (window.crypto || window.msCrypto).getRandomValues(a); return Array.prototype.map.call(a, function (b) { return (b % 36).toString(36); }).join(''); }
  function dist(a, b) {
    var R = 6371000, r = Math.PI / 180, dLa = (b.lat - a.lat) * r, dLo = (b.lng - a.lng) * r;
    var x = Math.sin(dLa / 2) * Math.sin(dLa / 2) + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLo / 2) * Math.sin(dLo / 2);
    return 2 * R * Math.asin(Math.sqrt(x));
  }
  function fmtLeft(ms) {
    var m = Math.max(0, Math.round(ms / 60000));
    return m >= 60 ? Math.floor(m / 60) + ' j ' + (m % 60 ? (m % 60) + ' mnt' : '') : m + ' mnt';
  }
  function fmtAge(ms) {
    var s = Math.round(ms / 1000);
    if (s < 20) return 'baru saja';
    if (s < 90) return s + ' dtk lalu';
    var m = Math.round(s / 60);
    return m < 60 ? m + ' mnt lalu' : Math.round(m / 60) + ' jam lalu';
  }
  function native() { try { return window.AndroidBridge && typeof window.AndroidBridge.isNativeApp === 'function' && window.AndroidBridge.isNativeApp(); } catch (e) { return false; } }
  function nativeLive(on) {
    try {
      var B = window.AndroidBridge; if (!native()) return;
      if (on && typeof B.liveLocationStart === 'function') B.liveLocationStart();
      if (!on && typeof B.liveLocationStop === 'function') B.liveLocationStop();
    } catch (e) {}
  }

  /* ───────── parsing & render (menimpa fungsi dari loc-share-js) ───────── */
  var origParse = window.locParse, origCard = window.locCardHtml, origPreview = window.chatPreviewText;

  function parseLive(c) {
    if (typeof c !== 'string' || c.length > 230 || c.charCodeAt(0) !== 0xD83D) return null;
    var m = c.match(LIVE_RE); if (!m) return null;
    var lat = parseFloat(m[1]), lng = parseFloat(m[2]);
    if (!isFinite(lat) || !isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
    return { lat: lat, lng: lng, live: { sid: m[3], exp: parseInt(m[4], 10) } };
  }
  window.locParse = function (c) { return parseLive(c) || (origParse ? origParse(c) : null); };
  window.chatPreviewText = function (txt) {
    if (parseLive(txt)) return '🔴 Lokasi langsung';
    return origPreview ? origPreview(txt) : (txt || '');
  };

  function tilesHtml(lat, lng) {
    var z = 16, n = Math.pow(2, z), W = 260, H = 132, latR = lat * Math.PI / 180;
    var px = (lng + 180) / 360 * n * 256;
    var py = (1 - Math.log(Math.tan(latR) + 1 / Math.cos(latR)) / Math.PI) / 2 * n * 256;
    var tx0 = Math.floor((px - W / 2) / 256), tx1 = Math.floor((px + W / 2) / 256);
    var ty0 = Math.floor((py - H / 2) / 256), ty1 = Math.floor((py + H / 2) / 256), out = '';
    for (var ty = ty0; ty <= ty1; ty++) {
      if (ty < 0 || ty >= n) continue;
      for (var tx = tx0; tx <= tx1; tx++) {
        var wx = ((tx % n) + n) % n;
        out += '<img src="https://tile.openstreetmap.org/' + z + '/' + wx + '/' + ty + '.png" alt="" loading="lazy" draggable="false" style="left:' + (tx * 256 - px).toFixed(1) + 'px;top:' + (ty * 256 - py).toFixed(1) + 'px">';
      }
    }
    return out;
  }
  function mapsUrl(lat, lng) { return 'https://maps.google.com/?q=' + lat.toFixed(6) + ',' + lng.toFixed(6); }

  window.locCardHtml = function (loc) {
    if (!loc) return '';
    if (!loc.live) return window.pnMap ? window.pnMap.staticCard(loc) : (origCard ? origCard(loc) : '');
    var L = loc.live, p = pos[L.sid], lat = p ? p.lat : loc.lat, lng = p ? p.lng : loc.lng;
    seen[L.sid] = true;
    var mine = sessions.some(function (s) { return s.sid === L.sid; });
    var mapBlock = window.pnMap
      ? window.pnMap.mapHtml({ key: 'l:' + L.sid, kind: 'live', sid: L.sid, lat: lat, lng: lng })
      : '<a class="lv-link" href="' + mapsUrl(lat, lng) + '" target="_blank" rel="noopener noreferrer" onclick="event.stopPropagation()">' +
        '<div class="loc-map"><div class="loc-tiles">' + tilesHtml(lat, lng) + '</div><span class="lv-pin"><i></i></span><span class="loc-attr">© OpenStreetMap</span></div></a>';
    var h = '<div class="loc-card live" data-live="' + esc(L.sid) + '" data-exp="' + L.exp + '" data-mine="' + (mine ? 1 : 0) + '" data-pos="' + lat + ',' + lng + '">' +
      mapBlock +
      '<div class="loc-info"><div class="loc-title"><span class="lv-badge">LANGSUNG</span>Lokasi Langsung</div>' +
      '<div class="loc-coord lv-status">Menunggu pembaruan…</div>' +
      (window.pnMap ? '<div class="loc-open" style="font-size:10px;font-weight:700;color:#0077CC;margin-top:3px">Geser &amp; cubit untuk zoom · ketuk 2x buka Google Maps</div>' : '') +
      '<button type="button" class="lv-stop" onclick="event.stopPropagation();pnLiveStop(\'' + esc(L.sid) + '\')">Hentikan berbagi</button></div></div>';
    setTimeout(function () { try { tick(true); } catch (e) {} }, 30);
    return h;
  };

  function updateCard(el) {
    var sid = el.getAttribute('data-live'), exp = parseInt(el.getAttribute('data-exp'), 10), now = Date.now();
    var p = pos[sid], mine = sessions.some(function (s) { return s.sid === sid; });
    var isEnded = !!ended[sid] || now >= exp || !!(p && p.stop);
    if (p && el.getAttribute('data-pos') !== p.lat + ',' + p.lng) {
      el.setAttribute('data-pos', p.lat + ',' + p.lng);
      if (window.pnMap) window.pnMap.setLive(sid, p.lat, p.lng);
      else {
        var t = el.querySelector('.loc-tiles'); if (t) t.innerHTML = tilesHtml(p.lat, p.lng);
        var a = el.querySelector('.lv-link'); if (a) a.setAttribute('href', mapsUrl(p.lat, p.lng));
      }
    }
    var age = p && p.ts ? now - p.ts : null, st = el.querySelector('.lv-status'), bd = el.querySelector('.lv-badge'), txt;
    if (isEnded) txt = 'Berbagi lokasi berakhir';
    else if (mine) txt = 'Kamu sedang berbagi · tersisa ' + fmtLeft(exp - now);
    else if (age == null) txt = 'Posisi awal · menunggu pembaruan';
    else if (age < STALE_MS) txt = 'Diperbarui ' + fmtAge(age) + ' · tersisa ' + fmtLeft(exp - now);
    else txt = 'Terakhir terlihat ' + fmtAge(age);
    if (st && st.textContent !== txt) st.textContent = txt;
    if (bd) bd.textContent = isEnded ? 'BERAKHIR' : 'LANGSUNG';
    el.classList.toggle('ended', isEnded);
    el.classList.toggle('stale', !isEnded && !mine && (age == null || age >= STALE_MS));
    el.setAttribute('data-mine', mine ? '1' : '0');
  }
  function refreshCards(sid) {
    var q = sid ? '.loc-card.live[data-live="' + sid + '"]' : '.loc-card.live';
    var els = document.querySelectorAll(q);
    for (var i = 0; i < els.length; i++) updateCard(els[i]);
  }

  /* ───────── jalur 1: WebRTC langsung (PeerJS) ───────── */
  var PREFIX = 'pnlive1_', peer = null, peerFor = '', peerStarting = false, conns = {};
  async function peerStart() {
    var u = meU();
    if (peerStarting || !u || typeof window.Peer !== 'function' || (peer && !peer.destroyed && peerFor === u)) return;
    peerStarting = true;
    try {
      if (peer) peer.destroy();
      var ice = window.__pnIce ? await window.__pnIce() : [{ urls: 'stun:stun.l.google.com:19302' }];
      peerFor = u;
      var p = peer = new window.Peer(PREFIX + u, { debug: 0, config: { iceServers: ice } });
      p.on('connection', function (c) { c.on('data', onData); });
      p.on('disconnected', function () { setTimeout(function () { if (p === peer && !p.destroyed && p.disconnected) p.reconnect(); }, 3000); });
      p.on('error', function (e) { if (e && e.type === 'unavailable-id') p.destroy(); });
    } catch (e) {} finally { peerStarting = false; }
  }
  function link(to) {
    var c = conns[to];
    if (c && (c.open || Date.now() - c.__at < 10000)) return c;
    if (!peer || peer.destroyed || !peer.open) return null;
    if (c) { try { c.close(); } catch (e) {} }
    c = conns[to] = peer.connect(PREFIX + to, { reliable: true });
    c.__at = Date.now();
    c.on('open', function () { if (c.__last) { try { c.send(c.__last); } catch (e) {} c.__last = null; } });
    c.on('close', function () { if (conns[to] === c) delete conns[to]; });
    return c;
  }
  function p2pSend(to, obj) {
    try {
      var c = link(ck(to)); if (!c) return;
      if (c.open) c.send(obj); else c.__last = obj;
    } catch (e) {}
  }
  function onData(d) {
    try {
      if (!d || d.v !== 1 || d.t !== 'live' || typeof d.sid !== 'string' || !seen[d.sid]) return;
      apply({ sid: d.sid, lat: +d.lat, lng: +d.lng, acc: +d.acc || 0, ts: +d.ts || Date.now(), stop: !!d.stop });
    } catch (e) {}
  }
  function apply(d) {
    if (!d || !seen[d.sid]) return;
    var now = Date.now();
    if (d.stop) {
      ended[d.sid] = 1; saveJson(LS_END, Object.keys(ended).slice(-60));
      pos[d.sid] = Object.assign({}, pos[d.sid] || {}, { stop: true, ts: d.ts });
      refreshCards(d.sid); return;
    }
    if (!isFinite(d.lat) || !isFinite(d.lng) || Math.abs(d.lat) > 90 || Math.abs(d.lng) > 180) return;
    if (d.ts > now + 120000) d.ts = now;
    if (pos[d.sid] && pos[d.sid].ts && d.ts <= pos[d.sid].ts) return;
    pos[d.sid] = { lat: d.lat, lng: d.lng, acc: d.acc, ts: d.ts };
    refreshCards(d.sid);
  }

  /* ───────── jalur 2: server (opsional) ───────── */
  function srvNote(res) {
    if (res && res.success) srvFail = 0;
    else if (++srvFail >= 3) srvOff = true;     // backend belum mendukung -> berhenti mencoba sampai app dimuat ulang
  }
  async function srvPush(s, d, stop) {
    if (srvOff || typeof apiCall !== 'function') return;
    try {
      var res = await apiCall('updateLiveLocation', { sid: s.sid, username: meU(), lat: d.lat, lng: d.lng, acc: Math.round(d.acc || 0), ts: d.ts, exp: s.exp, stop: stop ? 1 : 0 }, { silent: true });
      srvNote(res);
    } catch (e) { srvNote(null); }
  }
  async function pollServer() {
    if (srvOff || document.hidden || typeof apiCall !== 'function') return;
    var els = document.querySelectorAll('.loc-card.live:not(.ended)[data-mine="0"]'), sids = [];
    for (var i = 0; i < els.length && sids.length < 5; i++) { var s = els[i].getAttribute('data-live'); if (sids.indexOf(s) < 0) sids.push(s); }
    for (var j = 0; j < sids.length; j++) {
      try {
        var res = await apiCall('getLiveLocation', { sid: sids[j] }, { silent: true });
        srvNote(res);
        if (res && res.success && res.live) apply({ sid: sids[j], lat: +res.live.lat, lng: +res.live.lng, acc: +res.live.acc || 0, ts: +res.live.ts || Date.now(), stop: !!(+res.live.stop) });
      } catch (e) { srvNote(null); }
    }
  }

  /* ───────── sisi pengirim ───────── */
  function getPos(opts) {
    return new Promise(function (ok, no) {
      if (!navigator.geolocation) return no({ code: 0 });
      navigator.geolocation.getCurrentPosition(ok, no, opts);
    });
  }
  function ensureWatch() {
    if (watchId != null || !sessions.length || !navigator.geolocation) return;
    watchId = navigator.geolocation.watchPosition(onPos, function (err) {
      if (err && err.code === 1) { toast('Izin lokasi ditolak. Berbagi lokasi langsung dihentikan.', 'error'); stopAll(); }
    }, { enableHighAccuracy: true, maximumAge: 5000, timeout: 30000 });
  }
  function dropWatch() { if (watchId != null) { try { navigator.geolocation.clearWatch(watchId); } catch (e) {} watchId = null; } }

  function onPos(p) {
    var c = p.coords, d = { lat: c.latitude, lng: c.longitude, acc: c.accuracy || 0, ts: Date.now() };
    sessions.forEach(function (s) {
      pos[s.sid] = d;
      var moved = s.last ? dist(s.last, d) : 1e9, dt = Date.now() - (s.lastPush || 0);
      if (dt >= PUSH_MIN_MS && (moved >= PUSH_MIN_DIST || dt >= PUSH_HEARTBEAT_MS)) push(s, d, false);
      refreshCards(s.sid);
    });
  }
  function push(s, d, stop) {
    s.last = { lat: d.lat, lng: d.lng }; s.lastPush = Date.now();
    var pkt = { v: 1, t: 'live', sid: s.sid, lat: d.lat, lng: d.lng, acc: d.acc, ts: d.ts, stop: stop ? 1 : 0 };
    (s.to || []).forEach(function (u) { p2pSend(u, pkt); });
    if (stop || !s.lastSrv || Date.now() - s.lastSrv >= SRV_MIN_MS) { s.lastSrv = Date.now(); srvPush(s, d, stop); }
  }
  async function loadMembers(s) {
    if (s.ctx !== 'group' || typeof apiCall !== 'function') return;
    try {
      var res = await apiCall('getGroupInfo', { groupId: s.gid }, { silent: true });
      if (res && res.success && res.group && res.group.members) {
        s.to = res.group.members.map(function (m) { return ck(m.username); }).filter(function (u) { return u && u !== meU(); }).slice(0, 30);
        s.membersAt = Date.now(); persist();
      }
    } catch (e) {}
  }
  function persist() { saveJson(LS_SESS, sessions.map(function (s) { return { sid: s.sid, user: s.user, ctx: s.ctx, to: s.to, gid: s.gid, exp: s.exp, msgId: s.msgId }; })); }

  function bar() {
    var el = document.getElementById('pn-live-bar');
    if (!sessions.length) { if (el) el.style.display = 'none'; return; }
    if (!el) {
      el = document.createElement('div'); el.id = 'pn-live-bar';
      el.innerHTML = '<span class="lv-dot"></span><span class="lv-t"></span><button type="button" onclick="pnLiveStopAll()">Hentikan</button>';
      document.body.appendChild(el);
    }
    el.style.display = 'flex';
    el.querySelector('.lv-t').textContent = 'Membagikan lokasi langsung' + (sessions.length > 1 ? ' (' + sessions.length + ' chat)' : '');
  }

  function stopSession(s, silent) {
    var d = pos[s.sid] || s.last || { lat: 0, lng: 0, acc: 0 };
    try { push(s, { lat: d.lat, lng: d.lng, acc: d.acc || 0, ts: Date.now() }, true); } catch (e) {}
    ended[s.sid] = 1; saveJson(LS_END, Object.keys(ended).slice(-60));
    sessions = sessions.filter(function (x) { return x !== s; });
    persist();
    if (!sessions.length) { dropWatch(); nativeLive(false); }
    bar(); refreshCards(s.sid);
    if (!silent) toast('Berbagi lokasi langsung dihentikan');
  }
  function stopAll() { sessions.slice().forEach(function (s) { stopSession(s, true); }); }
  window.pnLiveStop = function (sid) { var s = sessions.filter(function (x) { return x.sid === sid; })[0]; if (s) stopSession(s); };
  window.pnLiveStopAll = function () { if (!sessions.length) return; stopAll(); toast('Berbagi lokasi langsung dihentikan'); };

  async function sendContent(ctx, content) {
    var tempId = 'temp_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7), id = null, ok = false;
    try {
      if (ctx === 'group') {
        if (!activeGroupId) return { ok: false };
        var tm = { id: tempId, groupId: activeGroupId, fromUsername: currentUser.username, fromName: currentUser.name, content: content, createdAt: new Date().toISOString(), status: 'pending' };
        groupMessages.push(tm); renderGroupMessages(); scrollGroupToBottom();
        try {
          var r = await apiCall('sendGroupMessage', { groupId: activeGroupId, fromUsername: currentUser.username, content: content });
          if (r.success) { tm.id = r.messageId; tm.createdAt = r.createdAt; tm.status = 'sent'; id = r.messageId; ok = true; }
          else { tm.status = 'failed'; toast((typeof translateServerMsg === 'function' && translateServerMsg(r.message)) || 'Gagal mengirim', 'error'); }
        } catch (e) { tm.status = 'failed'; toast('Gagal mengirim', 'error'); }
        renderGroupMessages(); scrollGroupToBottom();
      } else {
        if (!activeChatUsername) return { ok: false };
        var tp = { id: tempId, fromUsername: currentUser.username, toUsername: activeChatUsername, content: content, createdAt: new Date().toISOString(), read: false, status: 'pending' };
        chatMessages.push(tp); renderChatMessages(); scrollChatToBottom();
        try {
          var r2 = await apiCall('sendMessage', { fromUsername: currentUser.username, toUsername: activeChatUsername, content: content });
          if (r2.success) { tp.id = r2.messageId; tp.createdAt = r2.createdAt; tp.status = 'sent'; id = r2.messageId; ok = true; }
          else { tp.status = 'failed'; toast((typeof translateServerMsg === 'function' && translateServerMsg(r2.message)) || 'Gagal mengirim', 'error'); }
        } catch (e) { tp.status = 'failed'; toast('Gagal mengirim', 'error'); }
        renderChatMessages(); scrollChatToBottom();
      }
    } catch (e) {}
    return { ok: ok, id: id };
  }

  var starting = false;
  window.pnLiveStart = async function () {
    if (starting) return;
    var ctx = (typeof LOC !== 'undefined' && LOC && LOC.ctx) || 'chat';
    var to = ctx === 'group' ? null : (typeof activeChatUsername !== 'undefined' ? activeChatUsername : null);
    var gid = ctx === 'group' ? (typeof activeGroupId !== 'undefined' ? activeGroupId : null) : null;
    if (!to && !gid) return;
    var sel = document.getElementById('loc-live-dur'), btn = document.getElementById('loc-live-go');
    var dur = parseInt(sel && sel.value, 10) || 15 * 60000;
    starting = true; if (btn) btn.disabled = true;
    try {
      var p;
      try { p = await getPos({ enableHighAccuracy: true, timeout: 15000, maximumAge: 5000 }); }
      catch (err) {
        toast(err && err.code === 1 ? 'Izin lokasi ditolak. Aktifkan izin lokasi lalu coba lagi.' : 'Lokasi GPS tidak ditemukan. Coba lagi di tempat terbuka.', 'error'); return;
      }
      var c = p.coords, sid = rid(), exp = Date.now() + dur;
      sessions.filter(function (s) { return ctx === 'group' ? s.gid === gid : (s.ctx === 'chat' && s.to && s.to[0] === ck(to)); }).forEach(function (s) { stopSession(s, true); });
      var content = '📍 Lokasi Langsung\n' + mapsUrl(c.latitude, c.longitude) + '\n🔴 live:' + sid + ':' + exp;
      if (typeof closeLocationShare === 'function') closeLocationShare();
      var r = await sendContent(ctx, content);
      if (!r.ok) return;
      var s = { sid: sid, user: meU(), ctx: ctx, to: ctx === 'group' ? [] : [ck(to)], gid: gid, exp: exp, msgId: r.id };
      seen[sid] = true; sessions.push(s); persist();
      var d = { lat: c.latitude, lng: c.longitude, acc: c.accuracy || 0, ts: Date.now() };
      pos[sid] = d;
      peerStart(); ensureWatch(); nativeLive(true); bar();
      if (ctx === 'group') await loadMembers(s);
      push(s, d, false);
      refreshCards(sid);
      toast('Berbagi lokasi langsung dimulai');
    } finally { starting = false; if (btn) btn.disabled = false; }
  };

  /* ───────── modal: sisipkan kontrol lokasi langsung ───────── */
  function injectModalBox() {
    var modal = document.querySelector('#loc-share-modal .modal');
    if (!modal || document.getElementById('loc-live-box')) return;
    var box = document.createElement('div'); box.id = 'loc-live-box';
    box.innerHTML = '<div class="lv-box-h"><span class="lv-dot"></span><b>Lokasi Langsung</b></div>' +
      '<p class="lv-box-p">Teman melihat posisimu bergerak di peta sampai waktu habis atau kamu menghentikannya.</p>' +
      '<div class="lv-box-r"><select id="loc-live-dur"><option value="900000">15 menit</option><option value="3600000">1 jam</option><option value="28800000">8 jam</option></select>' +
      '<button type="button" id="loc-live-go" onclick="pnLiveStart()">Mulai berbagi</button></div>';
    modal.appendChild(box);
  }
  var origOpen = window.openLocationShare;
  if (typeof origOpen === 'function') {
    window.openLocationShare = function (ctx) {
      var r = origOpen.apply(this, arguments);
      try { injectModalBox(); } catch (e) {}
      return r;
    };
  }

  /* ───────── gaya ───────── */
  var css = document.createElement('style'); css.id = 'loc-live-css';
  css.textContent =
    '.loc-card.live{display:block;width:250px;max-width:100%;background:#fff;color:#111827;border-radius:12px;overflow:hidden;box-shadow:0 1px 2px rgba(0,0,0,.12)}' +
    '.loc-card.live .lv-link{display:block;text-decoration:none;color:inherit}' +
    '.lv-pin{position:absolute;left:50%;top:50%;width:0;height:0}' +
    '.lv-pin i{position:absolute;left:-9px;top:-9px;width:18px;height:18px;border-radius:50%;background:#2563EB;border:3px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.4)}' +
    '.lv-pin i::after{content:"";position:absolute;left:-12px;top:-12px;width:36px;height:36px;border-radius:50%;background:rgba(37,99,235,.28);animation:lvpulse 1.8s ease-out infinite}' +
    '@keyframes lvpulse{0%{transform:scale(.4);opacity:.9}100%{transform:scale(1.5);opacity:0}}' +
    '.lv-badge{font-size:9px;font-weight:800;letter-spacing:.04em;color:#fff;background:#EF4444;border-radius:4px;padding:1px 5px;margin-right:5px}' +
    '.loc-card.live.ended .lv-badge{background:#6B7280}.loc-card.live.stale .lv-badge{background:#F59E0B}' +
    '.loc-card.live.ended .lv-pin i,.loc-card.live.stale .lv-pin i{background:#6B7280}' +
    '.loc-card.live.ended .lv-pin i::after{display:none}.loc-card.live.ended .loc-map,.loc-card.live.ended .pnm{filter:grayscale(1)}' +
    '.loc-card.live.ended .pnm-mk.live i{background:#6B7280}.loc-card.live.ended .pnm-mk.live i::after{display:none}.loc-card.live.stale .pnm-mk.live i{background:#6B7280}' +
    '.lv-status{font-family:inherit!important}' +
    '.lv-stop{display:none;margin-top:6px;width:100%;border:0;border-radius:8px;padding:6px 8px;font-size:11px;font-weight:800;color:#B91C1C;background:#FEE2E2;cursor:pointer}' +
    '.loc-card.live[data-mine="1"]:not(.ended) .lv-stop{display:block}' +
    '#pn-live-bar{position:fixed;left:0;right:0;top:0;z-index:99990;display:none;align-items:center;gap:8px;padding:calc(env(safe-area-inset-top,0px) + 6px) 12px 6px;background:#DC2626;color:#fff;font-size:12px;font-weight:700}' +
    '#pn-live-bar .lv-t{flex:1}#pn-live-bar button{border:0;border-radius:999px;padding:4px 12px;font-size:11px;font-weight:800;background:#fff;color:#B91C1C;cursor:pointer}' +
    '.lv-dot{width:9px;height:9px;border-radius:50%;background:#fff;display:inline-block;animation:lvblink 1.2s infinite}' +
    '#loc-live-box .lv-dot{background:#EF4444}' +
    '@keyframes lvblink{50%{opacity:.25}}' +
    '#loc-live-box{margin-top:12px;padding-top:12px;border-top:1px solid rgba(127,127,127,.3)}' +
    '#loc-live-box .lv-box-h{display:flex;align-items:center;gap:6px;font-size:14px}' +
    '#loc-live-box .lv-box-p{font-size:11px;opacity:.7;margin:4px 0 8px}' +
    '#loc-live-box .lv-box-r{display:flex;gap:8px}' +
    '#loc-live-box select{flex:0 0 38%;border:1px solid rgba(127,127,127,.4);border-radius:12px;padding:8px;font-size:13px;font-weight:700;background:rgba(127,127,127,.12);color:inherit}' +
    '#loc-live-box button{flex:1;border:0;border-radius:12px;padding:10px;font-size:13px;font-weight:800;color:#fff;background:#EF4444;cursor:pointer}' +
    '#loc-live-box button[disabled]{opacity:.5}';
  document.head.appendChild(css);

  /* ───────── siklus hidup ───────── */
  function tick(quick) {
    var now = Date.now();
    sessions.slice().forEach(function (s) {
      if (s.exp <= now) { stopSession(s, true); toast('Berbagi lokasi langsung berakhir'); }
      else if (s.ctx === 'group' && (!s.membersAt || now - s.membersAt > 300000)) { s.membersAt = now; loadMembers(s); }
    });
    var cards = document.querySelectorAll('.loc-card.live');
    for (var i = 0; i < cards.length; i++) updateCard(cards[i]);
    if (quick) return;
    if (cards.length || sessions.length) peerStart();
    if (now - lastPollAt >= 10000) { lastPollAt = now; pollServer(); }
  }
  setInterval(function () { try { tick(false); } catch (e) {} }, 3000);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) { try { tick(false); } catch (e) {} } });

  function resume() {
    var u = meU();
    if (!u) { setTimeout(resume, 2000); return; }
    var saved = loadJson(LS_SESS, []).filter(function (s) { return s && s.user === u && s.exp > Date.now(); });
    if (!saved.length) { saveJson(LS_SESS, []); return; }
    sessions = saved; seen = seen || {};
    sessions.forEach(function (s) { seen[s.sid] = true; });
    peerStart(); ensureWatch(); nativeLive(true); bar();
  }
  resume();
})();
