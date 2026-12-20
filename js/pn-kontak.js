/* Pesaner — Kontak = Follow (v1)
 * Dimuat SETELAH wa-upgrade-js & andu-call-js.
 *  - Tambah kontak = follow, terima = follow back. Saling follow = kontak = boleh telepon suara/video.
 *  - Chat tetap terbuka untuk semua pengguna; riwayat chat tidak membuat kontak.
 *  - Header chat: belum saling follow -> tombol "Tambah" (di samping alarm), telepon/video disembunyikan.
 *    Permintaan masuk -> bar "Terima / Tolak". Saling follow -> tombol telepon & video muncul.
 *  - Menu Telepon > Kontak: daftar kontak saling-follow dengan tombol chat / telepon / video.
 *  - Penjaga: anduCallStart (keluar) dan triggerIncomingRing (masuk) menolak non-kontak. Server menjaga juga.
 * Bila backend belum diperbarui (action kontakSaya belum ada) semuanya diam dan telepon berjalan seperti semula.
 */
(function () {
  'use strict';
  if (window.__pnKontak) return;
  window.__pnKontak = true;

  var LS = 'pn_kontak_v1';
  // Teks mengikuti pilihan bahasa (toggle ID/EN)
  function L(id, en) { try { return (typeof currentLang !== 'undefined' && currentLang === 'en') ? en : id; } catch (e) { return id; } }
  var S = { user: '', loaded: false, at: 0, diterima: {}, menunggu: {}, masuk: {}, list: { diterima: [], menunggu: [], masuk: [] } };
  var loading = null, filterQ = '';

  /* ───────── util ───────── */
  function ck(u) { return String(u == null ? '' : u).trim().toLowerCase().replace(/^@/, ''); }
  function me() { try { return (typeof currentUser !== 'undefined' && currentUser && currentUser.username) ? ck(currentUser.username) : ''; } catch (e) { return ''; } }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function toast(m, t) { try { if (typeof showToast === 'function') showToast(m, t || 'success'); } catch (e) {} }
  function $(id) { return document.getElementById(id); }
  function api(a, d) { return window.apiCall(a, Object.assign({ username: me() }, d || {}), { silent: true }); }
  function status(u) { u = ck(u); return S.diterima[u] ? 'diterima' : S.menunggu[u] ? 'menunggu' : S.masuk[u] ? 'masuk' : ''; }
  function isMutual(u) { return !!S.diterima[ck(u)]; }
  function nameOf(u) {
    u = ck(u);
    var all = S.list.diterima.concat(S.list.menunggu, S.list.masuk);
    for (var i = 0; i < all.length; i++) if (ck(all[i].username) === u) return all[i].name || all[i].username;
    return u;
  }
  function hue(s) { var h = 0; s = String(s); for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 360; return 'hsl(' + h + ',55%,48%)'; }

  /* ───────── data ───────── */
  function apply(j) {
    S.diterima = {}; S.menunggu = {}; S.masuk = {};
    S.list = { diterima: j.diterima || [], menunggu: j.menunggu || [], masuk: j.masuk || [] };
    ['diterima', 'menunggu', 'masuk'].forEach(function (k) { S.list[k].forEach(function (x) { S[k][ck(x.username)] = 1; }); });
    S.loaded = true; S.at = Date.now(); S.user = me();
  }
  function persist() { try { localStorage.setItem(LS, JSON.stringify({ user: S.user, list: S.list })); } catch (e) {} }
  function restore() {
    try {
      var o = JSON.parse(localStorage.getItem(LS) || 'null');
      if (o && o.user && o.user === me() && o.list) { apply(o.list); S.at = 0; }
    } catch (e) {}
  }
  function load(force) {
    if (!me() || typeof window.apiCall !== 'function') return Promise.resolve();
    if (S.user && S.user !== me()) { S.loaded = false; S.diterima = {}; S.menunggu = {}; S.masuk = {}; S.list = { diterima: [], menunggu: [], masuk: [] }; }
    if (!force && S.loaded && Date.now() - S.at < 20000) return Promise.resolve();
    if (loading) return loading;
    loading = api('kontakSaya').then(function (j) {
      if (j && j.success && j.diterima) { apply(j); persist(); renderAll(); }
    }).catch(function () {}).then(function () { loading = null; });
    return loading;
  }

  /* ───────── aksi ───────── */
  function aksi(action, target, okMsg, extra) {
    return api(action, Object.assign({ target: target }, extra || {})).then(function (r) {
      if (r && r.success) toast(okMsg); else toast((r && r.message) || L('Gagal, coba lagi', 'Failed, please try again'), 'error');
      return load(true);
    }).catch(function () { toast(L('Gagal, coba lagi', 'Failed, please try again'), 'error'); });
  }
  var cancelArm = {};
  window.pnKontakAdd = function (u) { aksi('mintaKontak', u, L('Permintaan kontak dikirim. Menunggu ' + nameOf(u) + ' follow back', 'Contact request sent. Waiting for ' + nameOf(u) + ' to follow back')); };
  window.pnKontakAccept = function (u) { aksi('jawabKontak', u, L('Kamu dan ' + nameOf(u) + ' sekarang saling kontak', 'You and ' + nameOf(u) + ' are now contacts'), { jawab: 'terima' }); };
  window.pnKontakDecline = function (u) { aksi('jawabKontak', u, L('Permintaan kontak ditolak', 'Contact request declined'), { jawab: 'tolak' }); };
  window.pnKontakCancel = function (u) {
    u = ck(u);
    if (!cancelArm[u]) { cancelArm[u] = setTimeout(function () { delete cancelArm[u]; }, 3500); toast(L('Ketuk sekali lagi untuk membatalkan permintaan', 'Tap once more to cancel the request')); return; }
    clearTimeout(cancelArm[u]); delete cancelArm[u];
    aksi('batalKontak', u, L('Permintaan kontak dibatalkan', 'Contact request cancelled'));
  };
  function deny(u) {
    var s = status(u), n = nameOf(u);
    toast(s === 'menunggu' ? L('Menunggu ' + n + ' menerima permintaan kontak, baru bisa telepon', 'Waiting for ' + n + ' to accept your contact request before you can call')
      : s === 'masuk' ? L(n + ' ingin jadi kontakmu. Terima dulu supaya bisa saling telepon', n + ' wants to be your contact. Accept first so you can call each other')
      : L('Telepon suara & video hanya untuk kontak. Tambahkan ' + n + ' sebagai kontak dulu', 'Voice & video calls are for contacts only. Add ' + n + ' as a contact first'), 'error');
  }

  /* ───────── penjaga panggilan ───────── */
  window.pnKontakBlocked = function (from) {   // dipakai triggerIncomingRing (panggilan masuk)
    return !!(S.loaded && me() && !isMutual(from));
  };
  function guardStart() {
    var o = window.anduCallStart;
    if (typeof o !== 'function' || o.__pnk) return !!(o && o.__pnk);
    var w = function (u, v) {
      var t = ck(u); if (!t) return;
      var go = function () { if (S.loaded && me() && !isMutual(t)) { deny(t); return; } o.call(window, u, v); };
      if (S.loaded && Date.now() - S.at < 60000) return go();
      load(true).then(go, go);
    };
    w.__pnk = true; window.anduCallStart = w; return true;
  }

  /* ───────── header chat ───────── */
  var hdrKey = '';
  function peerNow() { try { return (typeof activeChatUsername !== 'undefined' && activeChatUsername) ? ck(activeChatUsername) : ''; } catch (e) { return ''; } }
  function renderHeader(force) {
    var callBtns = document.querySelectorAll('button[onclick^="anduCallFromChat"]');
    if (!callBtns.length) return;
    var hdr = callBtns[0].parentNode, rem = hdr.querySelector('button[onclick^="remOpenFormFromChat"]');
    var peer = peerNow(), st = S.loaded ? status(peer) : 'unk';
    var key = peer + '|' + st + '|' + (hdr.offsetParent ? 1 : 0);
    if (!force && key === hdrKey) return;
    hdrKey = key;
    var mutual = st === 'diterima' || st === 'unk' || !peer;
    for (var i = 0; i < callBtns.length; i++) callBtns[i].style.display = mutual ? '' : 'none';
    var b = $('pn-kon-btn');
    if (!b) {
      b = document.createElement('button'); b.type = 'button'; b.id = 'pn-kon-btn'; b.className = 'pnk-pill flex-shrink-0';
      b.onclick = function () {
        var p = peerNow(), s = status(p); if (!p) return;
        if (s === 'menunggu') window.pnKontakCancel(p); else if (s === 'masuk') window.pnKontakAccept(p); else window.pnKontakAdd(p);
      };
      if (rem) hdr.insertBefore(b, rem); else hdr.appendChild(b);
    }
    var bar = $('pn-kon-bar');
    if (mutual) { b.style.display = 'none'; if (bar) bar.style.display = 'none'; return; }
    b.style.display = 'inline-flex';
    b.setAttribute('data-st', st || 'none');
    b.innerHTML = st === 'menunggu' ? '<span class="material-symbols-outlined">hourglass_top</span><span>' + L('Menunggu', 'Pending') + '</span>'
      : st === 'masuk' ? '<span class="material-symbols-outlined">how_to_reg</span><span>' + L('Terima', 'Accept') + '</span>'
      : '<span class="material-symbols-outlined">person_add</span><span>' + L('Tambah', 'Add') + '</span>';
    b.title = st === 'menunggu' ? L('Menunggu diterima (ketuk untuk membatalkan)', 'Waiting for acceptance (tap to cancel)') : st === 'masuk' ? L('Terima permintaan kontak', 'Accept contact request') : L('Tambah kontak (follow)', 'Add contact (follow)');
    if (st === 'masuk') {
      if (!bar) { bar = document.createElement('div'); bar.id = 'pn-kon-bar'; hdr.parentNode.insertBefore(bar, hdr.nextSibling); }
      bar.style.display = 'flex';
      bar.innerHTML = '<div class="pnk-t"><b>' + esc(nameOf(peer)) + '</b> ' + L('memfollow kamu dan ingin jadi kontakmu. Terima = follow back, lalu kalian bisa saling telepon suara & video.', 'followed you and wants to be your contact. Accept = follow back, then you can call each other by voice & video.') + '</div>' +
        '<button type="button" class="pnk-ok" onclick="pnKontakAccept(\'' + esc(peer) + '\')">' + L('Terima', 'Accept') + '</button>' +
        '<button type="button" class="pnk-no" onclick="pnKontakDecline(\'' + esc(peer) + '\')">' + L('Tolak', 'Decline') + '</button>';
    } else if (bar) bar.style.display = 'none';
  }

  /* ───────── menu Telepon ───────── */
  function btnIc(act, peer, icon, label, green) {
    return '<button type="button" class="tp-ic' + (green ? ' green' : '') + '" data-act="' + act + '" data-peer="' + esc(peer) + '" aria-label="' + label + '"><span class="material-symbols-outlined">' + icon + '</span></button>';
  }
  function renderMutual() {
    var pane = $('tp-pane-contacts'); if (!pane) return;
    var box = $('pn-kon-mutual');
    if (!box) {
      box = document.createElement('div'); box.id = 'pn-kon-mutual';
      var anchor = $('tp-usersearch'); if (anchor && anchor.parentNode === pane) pane.insertBefore(box, anchor); else pane.appendChild(box);
    }
    if (!S.loaded) { box.innerHTML = ''; return; }
    var q = filterQ, rows = S.list.diterima.filter(function (x) { return !q || (x.name + ' ' + x.username).toLowerCase().indexOf(q) !== -1; });
    var h = '<div class="tp-sec">' + L('Kontak Pesaner', 'Pesaner Contacts') + ' <span>(' + S.list.diterima.length + ')</span></div>';
    if (!rows.length) {
      h += '<div class="tp-empty">' + (S.list.diterima.length ? L('Tidak ada kontak dengan nama itu.', 'No contacts with that name.') :
        L('Belum ada kontak. Buka tab <b>Tambah kontak</b>, lalu kirim permintaan. Setelah saling follow, kontak muncul di sini dan bisa ditelepon.', 'No contacts yet. Open the <b>Add contact</b> tab, then send a request. Once you follow each other, the contact appears here and can be called.')) + '</div>';
    } else {
      h += '<div class="tp-list">' + rows.map(function (x) {
        var nm = x.name || x.username;
        return '<div class="tp-row" style="cursor:default"><div class="tp-av" style="background:' + hue(x.username) + '">' + esc(String(nm).slice(0, 1).toUpperCase()) + '</div>' +
          '<div class="tp-main"><div class="tp-name">' + esc(nm) + '</div><div class="tp-rsub tp-mono">@' + esc(x.username) + '</div></div>' +
          btnIc('chat', x.username, 'chat', L('Kirim pesan', 'Send message')) + btnIc('call', x.username, 'call', L('Telepon suara', 'Voice call'), 1) + btnIc('video', x.username, 'videocam', L('Telepon video', 'Video call'), 1) + '</div>';
      }).join('') + '</div>';
    }
    if (S.list.masuk.length) {
      h += '<div class="tp-sec">' + L('Permintaan kontak', 'Contact requests') + ' <span>(' + S.list.masuk.length + ')</span></div><div class="tp-list">' + S.list.masuk.map(function (x) {
        var nm = x.name || x.username;
        return '<div class="tp-row" style="cursor:default"><div class="tp-av" style="background:' + hue(x.username) + '">' + esc(String(nm).slice(0, 1).toUpperCase()) + '</div>' +
          '<div class="tp-main"><div class="tp-name">' + esc(nm) + '</div><div class="tp-rsub">' + L('ingin jadi kontakmu', 'wants to be your contact') + '</div></div>' +
          '<button type="button" class="pnk-ok" onclick="pnKontakAccept(\'' + esc(x.username) + '\')">' + L('Terima', 'Accept') + '</button>' +
          '<button type="button" class="pnk-no" onclick="pnKontakDecline(\'' + esc(x.username) + '\')">' + L('Tolak', 'Decline') + '</button></div>';
      }).join('') + '</div>';
    }
    if (box.__h !== h) { box.innerHTML = h; box.__h = h; }
  }
  function renderBadge() {
    var b = document.querySelector('#tel-tabs button[data-k="orang"]'); if (!b) return;
    var n = S.list.masuk.length;
    var t = L('Tambah kontak', 'Add contact') + (n ? ' (' + n + ')' : '');
    if (b.textContent !== t) b.textContent = t;
  }
  // baris lain di menu Telepon (kontak lokal & hasil cari pengguna): sembunyikan telepon/video untuk non-kontak
  function fixRows() {
    var tab = $('tab-telepon'); if (!tab || !S.loaded) return;
    var btns = tab.querySelectorAll('[data-act="call"][data-peer],[data-act="video"][data-peer]');
    for (var i = 0; i < btns.length; i++) {
      var el = btns[i];
      if (el.closest('#pn-kon-mutual')) continue;
      if (!isMutual(el.getAttribute('data-peer'))) el.parentNode.removeChild(el);
    }
    var saves = tab.querySelectorAll('#tp-usersearch [data-act="save"][data-peer]');
    for (var j = 0; j < saves.length; j++) {
      var sv = saves[j], u = sv.getAttribute('data-peer'), st = status(u), nb = document.createElement('button');
      nb.type = 'button'; nb.className = 'pnk-mini';
      if (st === 'menunggu') { nb.textContent = L('Menunggu', 'Pending'); nb.disabled = true; }
      else if (st === 'masuk') { nb.textContent = L('Terima', 'Accept'); nb.setAttribute('onclick', "pnKontakAccept('" + esc(u) + "')"); nb.className += ' on'; }
      else if (st === 'diterima') { nb.textContent = L('Kontak', 'Contact'); nb.disabled = true; }
      else { nb.textContent = L('+ Tambah', '+ Add'); nb.setAttribute('onclick', "pnKontakAdd('" + esc(u) + "')"); nb.className += ' on'; }
      sv.parentNode.replaceChild(nb, sv);
    }
  }
  function renderAll() { try { renderMutual(); renderBadge(); fixRows(); renderHeader(true); } catch (e) {} }

  var obsT = 0;
  function watchTelepon() {
    var tab = $('tab-telepon'); if (!tab || tab.__pnk) return !!tab;
    tab.__pnk = true;
    new MutationObserver(function () { clearTimeout(obsT); obsT = setTimeout(function () { try { fixRows(); } catch (e) {} }, 60); })
      .observe(tab, { childList: true, subtree: true });
    // aksi di panel "Tambah kontak" memakai apiCall asli, jadi segarkan cache setelah klik
    var orang = $('tp-pane-orang');
    if (orang) orang.addEventListener('click', function (e) {
      if (e.target.closest('button')) { setTimeout(function () { load(true); }, 1500); setTimeout(function () { load(true); }, 4500); }
    }, true);
    return true;
  }

  /* ───────── pasang hook ───────── */
  function hook() {
    var ok1 = guardStart();
    var ok2 = watchTelepon();
    if (typeof window.telOnSearch === 'function' && !window.telOnSearch.__pnk) {
      var o = window.telOnSearch;
      window.telOnSearch = function (v) { filterQ = String(v || '').toLowerCase().trim(); try { renderMutual(); } catch (e) {} return o.apply(this, arguments); };
      window.telOnSearch.__pnk = true;
    }
    if (typeof window.setLang === 'function' && !window.setLang.__pnk) {
      var sl = window.setLang;
      window.setLang = function () {
        var r = sl.apply(this, arguments);
        setTimeout(function () { try { hdrKey = ''; var m = $('pn-kon-mutual'); if (m) m.__h = ''; renderAll(); } catch (e) {} }, 40);
        return r;
      };
      window.setLang.__pnk = true;
    }
    if (typeof window.telTab === 'function' && !window.telTab.__pnk) {
      var t = window.telTab;
      window.telTab = function (k) { var r = t.apply(this, arguments); if (k === 'contacts' || k === 'orang') load(true); return r; };
      window.telTab.__pnk = true;
    }
    if (typeof window.apiCall === 'function' && !window.apiCall.__pnk) {
      var a = window.apiCall;
      window.apiCall = function (name) {
        var p = a.apply(this, arguments);
        if (/^(toggleFollow|mintaKontak|jawabKontak|batalKontak)$/.test(name) && p && p.then) p.then(function () { load(true); }, function () {});
        return p;
      };
      window.apiCall.__pnk = true;
    }
    return ok1 && ok2;
  }

  /* ───────── gaya ───────── */
  var css = document.createElement('style'); css.id = 'pn-kontak-css';
  css.textContent =
    '.pnk-pill{display:none;align-items:center;gap:3px;border:0;border-radius:999px;padding:5px 10px 5px 7px;font-size:11px;font-weight:800;cursor:pointer;background:#EEF2FF;color:#4338CA}' +
    '.pnk-pill .material-symbols-outlined{font-size:18px}' +
    '.pnk-pill[data-st="masuk"]{background:#DCFCE7;color:#166534}.pnk-pill[data-st="menunggu"]{background:#FEF3C7;color:#92400E}' +
    '#pn-kon-bar{display:none;align-items:center;gap:8px;flex-wrap:wrap;margin:0 0 10px;padding:8px 10px;border-radius:12px;background:rgba(99,102,241,.14);font-size:12px;line-height:1.35}' +
    '#pn-kon-bar .pnk-t{flex:1 1 180px}' +
    '.pnk-ok,.pnk-no{border:0;border-radius:999px;padding:6px 14px;font-size:12px;font-weight:800;cursor:pointer}' +
    '.pnk-ok{background:#16A34A;color:#fff}.pnk-no{background:rgba(127,127,127,.2);color:inherit}' +
    '.pnk-mini{border:0;border-radius:999px;padding:6px 10px;font-size:11px;font-weight:800;background:rgba(127,127,127,.2);color:inherit;white-space:nowrap}' +
    '.pnk-mini.on{background:#6366F1;color:#fff;cursor:pointer}.pnk-mini[disabled]{opacity:.6}';
  document.head.appendChild(css);

  /* ───────── siklus hidup ───────── */
  var tries = 0, hookT = setInterval(function () { tries++; if (hook() || tries > 40) clearInterval(hookT); }, 500);
  hook();
  setInterval(function () { try { renderHeader(false); } catch (e) {} }, 500);
  setInterval(function () {
    if (!me()) return;
    if (document.hidden) return;
    var peerOpen = !!$('pn-kon-btn') || !!document.querySelector('#tab-telepon:not(.hidden)');
    if (peerOpen || Date.now() - S.at > 120000) load(false);
  }, 15000);
  (function boot() {
    if (!me()) { setTimeout(boot, 1500); return; }
    restore(); renderAll(); load(true);
  })();
  document.addEventListener('visibilitychange', function () { if (!document.hidden) load(false); });
})();
