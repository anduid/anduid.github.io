/* v7 — Bel realtime untuk chat & telepon.
   Firebase Realtime Database dipakai lewat REST + EventSource (tanpa SDK, jadi tidak bentrok dengan FCM/typing).
   - Chat : pengirim menulis "bel" kecil ke kotak penerima -> penerima langsung menarik pesan (bukan menunggu polling).
   - Telepon: sinyal dering/batal/tolak/terima lewat RTDB, paralel dengan FCM + PeerJS yang sudah ada.
   Bila RTDB gagal/aturan menolak, semuanya otomatis kembali ke polling lama. */
(function () {
  'use strict';
  if (window.__pnRealtimeLoaded) return; window.__pnRealtimeLoaded = true;

  var DB = 'https://pesaner-996bc-default-rtdb.asia-southeast1.firebasedatabase.app/pn/';
  var SV = { '.sv': 'timestamp' };
  var me = '', es = null, state = {}, offset = 0, lastEvt = 0, retryT = 0, backoff = 1500;
  var lastM = '', lastC = '', wasOpen = false, gotInitial = false;
  var groupMembers = {};

  function $(id) { return document.getElementById(id); }
  function ck(u) { return String(u == null ? '' : u).trim().toLowerCase().replace(/^@/, '').replace(/[^a-z0-9_-]/g, ''); }
  function curUser() { try { return (typeof currentUser !== 'undefined' && currentUser && currentUser.username) ? String(currentUser.username) : ''; } catch (e) { return ''; } }
  function myName() { try { return String((currentUser && (currentUser.name || currentUser.displayName)) || curUser()); } catch (e) { return curUser(); } }
  function nowSrv() { return Date.now() + offset; }
  function url(path) { return DB + path + '.json'; }
  function setOk(v) { try { if (window.__pnRt) window.__pnRt(v); } catch (e) {} }

  /* ---------- REST ---------- */
  function req(method, path, body) {
    try {
      return fetch(url(path), { method: method, body: JSON.stringify(body) })
        .then(function (r) { return r.ok ? r.json().catch(function () { return null; }) : null; })
        .catch(function () { return null; });
    } catch (e) { return Promise.resolve(null); }
  }
  function put(path, body) { return req('PUT', path, body); }
  function patch(path, body) { return req('PATCH', path, body); }
  function getJ(path) {
    return fetch(url(path), { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; });
  }
  function syncClock() {
    var t0 = Date.now();
    return put('box/' + me + '/clk', SV).then(function (v) {
      if (typeof v === 'number') offset = v - Math.round((t0 + Date.now()) / 2);
    });
  }

  /* ---------- terapkan event SSE (put/patch) ke objek lokal ---------- */
  function applyEvt(root, type, path, data) {
    if (path === '/' || path === '' || path == null) {
      if (type === 'put') return (data === null || data === undefined) ? {} : data;
      return Object.assign(root || {}, data || {});
    }
    var parts = String(path).split('/').filter(Boolean);
    root = root || {};
    var o = root;
    for (var i = 0; i < parts.length - 1; i++) {
      if (typeof o[parts[i]] !== 'object' || o[parts[i]] === null) o[parts[i]] = {};
      o = o[parts[i]];
    }
    var k = parts[parts.length - 1];
    if (type === 'put') { if (data === null || data === undefined) delete o[k]; else o[k] = data; }
    else o[k] = Object.assign((o[k] && typeof o[k] === 'object') ? o[k] : {}, data || {});
    return root;
  }

  /* ---------- CHAT: bel masuk ---------- */
  function visible(el) { return !!(el && el.offsetParent !== null); }
  function bell(m) {
    var f = m.f, k = m.k, kinds = [], dmOpen = false, gOpen = false;
    try {
      var cv = $('chat-thread-view'), gv = $('group-thread-view');
      dmOpen = !!(cv && !cv.classList.contains('hidden') && typeof activeChatUsername !== 'undefined' && activeChatUsername && ck(activeChatUsername) === f);
      gOpen = !!(gv && !gv.classList.contains('hidden') && typeof activeGroupId !== 'undefined' && activeGroupId && String(activeGroupId) === String(m.g));
    } catch (e) {}
    if (k === 'rd') { if (dmOpen) kinds.push('thread'); }
    else if (k === 'dm') kinds.push(dmOpen ? 'thread' : 'badge');
    else if (k === 'g') kinds.push(gOpen ? 'group' : 'badge');
    else if (k === 'gr') { if (gOpen) kinds.push('group'); }
    if (kinds.indexOf('badge') >= 0 && visible($('chat-list-view'))) kinds.push('list');
    if (kinds.length && window.__pnForce) window.__pnForce(kinds, true);
  }

  /* ---------- TELEPON: kotak masuk ---------- */
  function incomingCall(c) {
    var H = window.__anduHandleMsg;
    if (typeof H !== 'function' || !c || !c.id) return;
    if (c.s === 'ringing') {
      if (nowSrv() - (c.t || 0) > 40000) return; // sudah basi
      H({ type: 'andu-call-push', callEvent: 'ring', caller: c.f, video: c.v === 1 || c.v === '1', callId: c.id, callerName: c.n || c.f });
    } else if (c.s === 'cancelled') {
      H({ type: 'andu-call-push', callEvent: 'cancel', caller: c.f, callId: c.id });
    }
  }

  function processState(initial) {
    var m = state && state.m, c = state && state.c;
    if (m && m.t) {
      var km = m.t + '|' + m.f + '|' + m.k + '|' + (m.g || '');
      if (km !== lastM) {
        lastM = km;
        if (!(initial && nowSrv() - m.t > 8000)) bell(m); // snapshot awal yang lama = sekadar baseline
      }
    }
    if (c && c.id) {
      var kc = c.id + '|' + c.s;
      if (kc !== lastC) { lastC = kc; incomingCall(c); }
    }
  }

  function resumeRefresh() {
    var kinds = ['thread', 'group', 'badge'];
    if (visible($('chat-list-view'))) kinds.push('list');
    if (window.__pnForce) window.__pnForce(kinds, false);
  }

  /* ---------- koneksi SSE ---------- */
  function closeEs() { if (es) { try { es.close(); } catch (e) {} } es = null; }
  function schedule(ms) {
    clearTimeout(retryT);
    retryT = setTimeout(function () { if (me) connect(); }, ms || backoff);
    backoff = Math.min(backoff * 2, 30000);
  }
  function connect() {
    closeEs();
    if (!me) return;
    gotInitial = false;
    var src;
    try { src = new EventSource(url('box/' + me)); } catch (e) { schedule(); return; }
    es = src;
    lastEvt = Date.now();
    src.onopen = function () {
      lastEvt = Date.now(); backoff = 1500; setOk(true);
      syncClock();
      if (wasOpen) resumeRefresh(); // tersambung ulang: kejar yang terlewat
      wasOpen = true;
    };
    src.onerror = function () { setOk(false); if (src.readyState === 2) schedule(); };
    function ev(type, e) {
      lastEvt = Date.now();
      try {
        var m = JSON.parse(e.data);
        var initial = (type === 'put' && (m.path === '/' || m.path === '') && !gotInitial);
        if (initial) gotInitial = true;
        state = applyEvt(state, type, m.path, m.data);
        processState(initial);
      } catch (x) {}
    }
    src.addEventListener('put', function (e) { ev('put', e); });
    src.addEventListener('patch', function (e) { ev('patch', e); });
    src.addEventListener('keep-alive', function () { lastEvt = Date.now(); });
    function denied() { setOk(false); closeEs(); schedule(60000); } // aturan DB menolak -> pakai polling lama
    src.addEventListener('cancel', denied);
    src.addEventListener('auth_revoked', denied);
  }

  setInterval(function () {
    var u = ck(curUser());
    if (u !== me) {
      me = u; lastM = ''; lastC = ''; state = {}; wasOpen = false; backoff = 1500;
      if (me) connect(); else { closeEs(); setOk(false); }
      return;
    }
    if (me && !document.hidden && (!es || es.readyState === 2 || Date.now() - lastEvt > 75000)) connect();
  }, 3000);

  var resumeT = 0;
  function resume() {
    clearTimeout(resumeT);
    resumeT = setTimeout(function () {
      if (!me) return;
      if (!es || es.readyState === 2 || Date.now() - lastEvt > 75000) connect();
      resumeRefresh();
    }, 400);
  }
  document.addEventListener('visibilitychange', function () { if (!document.hidden) resume(); });
  window.addEventListener('focus', resume);
  window.addEventListener('online', resume);
  window.addEventListener('pageshow', resume);

  /* ---------- CHAT: bel keluar ---------- */
  function sendBell(users, kind, groupId) {
    var seen = {};
    users = (users || []).map(ck).filter(function (u) { if (!u || u === ck(curUser()) || seen[u]) return false; seen[u] = 1; return true; });
    if (!users.length) return;
    var obj = { t: SV, f: ck(curUser()), k: kind };
    if (groupId != null) obj.g = String(groupId);
    if (users.length === 1) { put('box/' + users[0] + '/m', obj); return; }
    var multi = {};
    users.forEach(function (u) { multi[u + '/m'] = obj; });
    patch('box', multi);
  }
  function fanGroup(gid, kind) {
    var key = String(gid), mm = groupMembers[key];
    if (mm) { sendBell(mm, kind, gid); return; }
    try {
      window.apiCall('getGroupInfo', { groupId: gid }).then(function () {
        var m2 = groupMembers[key]; if (m2) sendBell(m2, kind, gid);
      }).catch(function () {});
    } catch (e) {}
  }
  window.__pnAfterApi = function (action, data, res) {
    try {
      if (!curUser()) return;
      if (action === 'getGroupInfo') {
        if (res && res.success && res.group && res.group.members) groupMembers[String(data.groupId)] = res.group.members.map(function (m) { return m.username; });
        return;
      }
      if (res && res.success === false) return;
      if (action === 'sendMessage') sendBell([data.toUsername], 'dm');
      else if (action === 'markConversationRead') sendBell([data.otherUsername], 'rd');
      else if (action === 'sendGroupMessage') fanGroup(data.groupId, 'g');
      else if (action === 'toggleMessageReaction') {
        if (data.groupId) fanGroup(data.groupId, 'gr');
        else if (typeof activeChatUsername !== 'undefined' && activeChatUsername) sendBell([activeChatUsername], 'rd');
      }
    } catch (e) {}
  };

  /* ---------- TELEPON: sinyal keluar ---------- */
  var outEs = null, outT = 0;
  function unwatch() { clearTimeout(outT); if (outEs) { try { outEs.close(); } catch (e) {} } outEs = null; }
  function watchOut(callee, id) {
    unwatch();
    var obj = null, src;
    try { src = new EventSource(url('box/' + callee + '/c')); } catch (e) { return; }
    outEs = src;
    outT = setTimeout(unwatch, 60000);
    function ev(type, e) {
      try {
        var m = JSON.parse(e.data);
        obj = applyEvt(obj, type, m.path, m.data);
        if (obj && obj.id === id && (obj.s === 'rejected' || obj.s === 'accepted')) {
          if (window.__anduCallEvent) window.__anduCallEvent({ type: 'remote-status', callId: id, status: obj.s });
          if (obj.s === 'rejected') setTimeout(unwatch, 800);
        }
      } catch (x) {}
    }
    src.addEventListener('put', function (e) { ev('put', e); });
    src.addEventListener('patch', function (e) { ev('patch', e); });
  }
  function setStatus(users, id, s) {
    users.forEach(function (u) {
      u = ck(u); if (!u) return;
      if (u === me && state.c && state.c.id === id) { patch('box/' + u + '/c', { s: s }); return; } // kotak sendiri: 1 RTT
      getJ('box/' + u + '/c').then(function (c) { if (c && c.id === id) patch('box/' + u + '/c', { s: s }); });
    });
  }
  window.__pnCall = {
    mirror: function (ev, target, from, id, video) {
      target = ck(target); from = ck(from);
      if (!id || !target) return;
      if (ev === 'ring') {
        put('box/' + target + '/c', { id: id, f: from, n: myName(), v: video ? 1 : 0, s: 'ringing', t: SV });
        watchOut(target, id);
      } else if (ev === 'cancel') { setStatus([target], id, 'cancelled'); setTimeout(unwatch, 1500); }
      else if (ev === 'reject') setStatus([target, from], id, 'rejected');
      else if (ev === 'accept') setStatus([target, from], id, 'accepted');
    }
  };

  /* ---------- judul tab: (3) Pesaner ---------- */
  function setTitle(n) {
    try {
      var base = document.title.replace(/^\(\d+\+?\)\s*/, '');
      document.title = n > 0 ? '(' + (n > 99 ? '99+' : n) + ') ' + base : base;
    } catch (e) {}
  }
  var prevUnread = window.pwaOnUnread;
  window.pwaOnUnread = function (total) {
    setTitle(total);
    return typeof prevUnread === 'function' ? prevUnread.apply(this, arguments) : undefined;
  };

  /* hook uji (tidak dipakai aplikasi) */
  window.__pnRtDebug = { applyEvt: applyEvt, state: function () { return state; }, me: function () { return me; } };
})();
