(function () {
  // 1. Deteksi HP spesifikasi rendah
  try {
    var lowMem = navigator.deviceMemory && navigator.deviceMemory <= 4;
    var lowCpu = navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4;
    if (lowMem || lowCpu) document.documentElement.setAttribute('data-perf', 'low');
  } catch (e) {}

  var PREF_KEY = 'pn_notif_pref';
  var queriedPerm = '';
  var grantedInSession = false;

  function isApk() {
    try {
      var b = window.AndroidBridge;
      if (!b) return false;
      return typeof b.isNativeApp === 'function' ? !!b.isNativeApp() : true;
    } catch (e) { return false; }
  }
  function isInIframe() { try { return window.self !== window.top; } catch (e) { return true; } }
  function isIosSafariTab() {
    var ua = navigator.userAgent || '';
    var ios = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    var standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
    return ios && !standalone;
  }
  function notifPrefOn() {
    try { return localStorage.getItem(PREF_KEY) !== '0'; } catch (e) { return true; }
  }
  function setNotifPref(on) {
    try { localStorage.setItem(PREF_KEY, on ? '1' : '0'); } catch (e) {}
    window.dispatchEvent(new CustomEvent('pesaner:notif-pref', { detail: { enabled: !!on } }));
  }
  // Sakelar ON/OFF benar-benar mendaftarkan / melepas token push perangkat ini di server
  window.addEventListener('pesaner:notif-pref', function (e) {
    try {
      if (isApk() || typeof currentUser === 'undefined' || !currentUser) return;
      if (e.detail && e.detail.enabled) { if (window.pwaSyncFcm) window.pwaSyncFcm(true); }
      else if (window.pwaUnregisterFcm) window.pwaUnregisterFcm(currentUser.username);
    } catch (x) {}
  });
  function toast(msg) {
    if (typeof window.showToast === 'function') window.showToast(msg);
    else alert(msg);
  }

  // Cek izin aktual dari Notification.permission, Permissions API, dan hasil klik sesi ini
  function getEffectivePerm() {
    if (!('Notification' in window)) return 'unsupported';
    var raw = Notification.permission;
    if (raw === 'granted' || raw === 'denied') return raw;
    if (queriedPerm === 'granted' || queriedPerm === 'denied') return queriedPerm;
    if (grantedInSession) return 'granted';
    return 'default';
  }

  function isNotifActive() {
    if (isApk()) return true;
    return getEffectivePerm() === 'granted' && notifPrefOn();
  }

  function refreshPermissionsApi() {
    if (!navigator.permissions || !navigator.permissions.query) return Promise.resolve();
    return navigator.permissions.query({ name: 'notifications' }).then(function (st) {
      queriedPerm = st.state === 'prompt' ? 'default' : st.state;
      st.onchange = function () {
        queriedPerm = st.state === 'prompt' ? 'default' : st.state;
        syncNotifUI();
      };
      syncNotifUI();
    }).catch(function () {});
  }

  function askNotifPermission() {
    return new Promise(function (resolve) {
      try {
        var res = Notification.requestPermission(function (cbPerm) { resolve(cbPerm); });
        if (res && typeof res.then === 'function') {
          res.then(resolve, function () { resolve(Notification.permission || 'default'); });
        }
      } catch (e) {
        resolve(Notification.permission || 'default');
      }
    });
  }

  function syncNotifUI() {
    var badge = document.getElementById('wa-notif-status');
    if (!badge) return;
    if (isApk()) {
      badge.textContent = 'APK';
      badge.style.background = '#10B981';
      return;
    }
    if (isIosSafariTab()) {
      badge.textContent = 'PWA';
      badge.style.background = '#F59E0B';
      return;
    }
    var perm = getEffectivePerm();
    if (perm === 'unsupported') {
      badge.textContent = 'N/A';
      badge.style.background = '#64748B';
    } else if (perm === 'denied') {
      badge.textContent = 'BLOKIR';
      badge.style.background = '#EF4444';
    } else if (perm === 'granted' && notifPrefOn()) {
      badge.textContent = 'ON';
      badge.style.background = '#10B981';
    } else {
      badge.textContent = 'OFF';
      badge.style.background = '#94A3B8';
    }
  }

  window.waToggleNotif = async function () {
    if (isApk()) {
      toast('Notifikasi dikelola langsung oleh aplikasi Android Pesaner (Setelan HP > Aplikasi > Pesaner > Notifikasi).');
      syncNotifUI();
      return;
    }
    if (isIosSafariTab()) {
      toast('Di iPhone/iPad, pilih Bagikan > Tambah ke Layar Utama agar notifikasi aktif.');
      syncNotifUI();
      return;
    }
    if (!('Notification' in window)) {
      toast('Browser ini tidak mendukung notifikasi web.');
      syncNotifUI();
      return;
    }
    if (getEffectivePerm() === 'denied') {
      toast('Notifikasi diblokir browser. Buka Ikon Gembok di kolom alamat lalu izinkan Notifikasi.');
      syncNotifUI();
      return;
    }

    if (isNotifActive()) {
      // Matikan sakelar
      setNotifPref(false);
      syncNotifUI();
      toast('Notifikasi dinonaktifkan di perangkat ini.');
      return;
    }

    // Aktifkan sakelar
    var perm = getEffectivePerm();
    if (perm !== 'granted') {
      perm = await askNotifPermission();
    }
    if (perm !== 'granted') {
      toast('Izin notifikasi belum diberikan (status: ' + perm + ').');
      syncNotifUI();
      return;
    }

    grantedInSession = true;
    setNotifPref(true);
    await refreshPermissionsApi();
    syncNotifUI();

    if (Notification.permission !== 'granted') {
      toast(
        isInIframe()
          ? 'Notifikasi ON, tapi halaman berada di iframe (buka langsung di tab sendiri/PWA agar push stabil).'
          : 'Notifikasi ON (mode sesi; pastikan wrapper/browser mengizinkan cek izin notifikasi).'
      );
    } else {
      toast('Notifikasi chat & telepon diaktifkan.');
    }
  };

  window.waTestNotif = async function () {
    if (!isApk() && !isNotifActive()) {
      toast('Aktifkan sakelar Notifikasi terlebih dahulu.');
      return;
    }

    // 1. Uji notifikasi lokal (SW dulu, fallback ke Notification API)
    var localOk = false;
    if (!isApk()) {
      try {
        var reg = ('serviceWorker' in navigator) ? await navigator.serviceWorker.getRegistration() : null;
        if (reg && typeof reg.showNotification === 'function') {
          await reg.showNotification('Tes Lokal Pesaner', {
            body: 'Notifikasi perangkat aktif. Menguji jalur push FCM server...',
            tag: 'pesaner-local-test',
            renotify: true,
            icon: '/pesaner-icons/icon-192.png',
            badge: '/pesaner-icons/badge-96.png',
            vibrate: [150, 80, 150],
            data: { tab: 'chat' }
          });
          localOk = true;
        }
      } catch (e) {
        console.warn('[Notif] SW showNotification gagal:', e);
      }

      if (!localOk) {
        try {
          new Notification('Tes Lokal Pesaner', {
            body: 'Notifikasi browser aktif. Menguji jalur push FCM server...',
            icon: '/pesaner-icons/icon-192.png'
          });
          localOk = true;
        } catch (e) {
          console.warn('[Notif] new Notification gagal:', e);
          toast('Gagal memunculkan notifikasi lokal: ' + (e && e.message ? e.message : 'ditahan browser/iframe'));
        }
      }
    }

    // 1b. Pastikan token push perangkat ini sudah terdaftar; jika belum, daftarkan & beri tahu user
    if (!isApk() && !localStorage.getItem('pesaner_web_fcm_token')) {
      if (window.pwaSyncFcm) window.pwaSyncFcm(true);
      toast(localOk
        ? 'Tes lokal muncul, tetapi token push belum terdaftar di server. Mendaftarkan… coba tes lagi 5 detik lagi.'
        : 'Token push belum terdaftar. Mendaftarkan… coba tes lagi 5 detik lagi.');
      return;
    }
    // 2. Uji jalur FCM server (Apps Script -> FCM -> perangkat)
    try {
      var user = (typeof currentUser !== 'undefined' && currentUser)
        ? currentUser
        : JSON.parse(localStorage.getItem('pesaner_user') || 'null');
      if (user && user.username && typeof SCRIPT_URL === 'string') {
        var res = await fetch(SCRIPT_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify({
            action: 'notifyWebCall',
            fromUsername: user.username,
            toUsername: user.username,
            callId: 'test-' + Date.now(),
            callEvent: 'test',
            video: '0'
          })
        });
        var j = await res.json().catch(function () { return {}; });
        if (j && j.success === false) {
          toast('Tes FCM ditolak server: ' + (j.message || j.code || 'cek token FCM'));
        } else {
          toast(localOk ? 'Tes lokal muncul & tes FCM terkirim ke server.' : 'Tes FCM terkirim ke server. Tunggu 2–5 detik.');
        }
      }
    } catch (e) {
      toast('Gagal menghubungi server untuk tes FCM.');
    }
  };

  function injectNotifMenu() {
    var menu = document.getElementById('wa-menu');
    if (!menu || document.getElementById('wa-notif-toggle')) return;

    var sep = document.createElement('div');
    sep.className = 'wa-msep';

    var btnToggle = document.createElement('button');
    btnToggle.type = 'button';
    btnToggle.id = 'wa-notif-toggle';
    btnToggle.className = 'wa-mi';
    btnToggle.innerHTML =
      '<span class="material-symbols-outlined">notifications</span>' +
      '<span>Notifikasi</span>' +
      '<span class="wa-mb" id="wa-notif-status">OFF</span>';
    btnToggle.onclick = function () { window.waToggleNotif(); };

    var btnTest = document.createElement('button');
    btnTest.type = 'button';
    btnTest.id = 'wa-notif-test';
    btnTest.className = 'wa-mi';
    btnTest.innerHTML =
      '<span class="material-symbols-outlined">notifications_active</span>' +
      '<span>Tes Notifikasi HP</span>';
    btnTest.onclick = function () { window.waTestNotif(); };

    var dangerBtn = menu.querySelector('.wa-mi.danger');
    if (dangerBtn) {
      menu.insertBefore(sep, dangerBtn);
      menu.insertBefore(btnToggle, dangerBtn);
      menu.insertBefore(btnTest, dangerBtn);
    } else {
      menu.appendChild(sep);
      menu.appendChild(btnToggle);
      menu.appendChild(btnTest);
    }
    syncNotifUI();
  }

  function syncChatListBodyClass() {
    var tabChat = document.getElementById('tab-chat');
    var listView = document.getElementById('chat-list-view');
    var on = !!(tabChat && !tabChat.classList.contains('hidden') && listView && !listView.classList.contains('hidden'));
    document.body.classList.toggle('wa-chat-list', on);
  }

  window.addEventListener('load', function () {
    injectNotifMenu();
    refreshPermissionsApi();
    syncChatListBodyClass();

    var oldToggle = window.waToggleMenu;
    if (typeof oldToggle === 'function') {
      window.waToggleMenu = function () {
        injectNotifMenu();
        syncNotifUI();
        return oldToggle.apply(this, arguments);
      };
    }
    var oldSwitch = window.switchTab;
    if (typeof oldSwitch === 'function') {
      window.switchTab = function () {
        var r = oldSwitch.apply(this, arguments);
        syncChatListBodyClass();
        return r;
      };
    }
  });
})();
