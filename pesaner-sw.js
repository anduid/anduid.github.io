/* Pesaner — Service Worker (v10)
 * - Cache ringan & aman: network-first untuk halaman Pesaner, stale-while-revalidate untuk aset statis & CDN
 * - Deteksi otomatis host: aman untuk andu.my.id/pesaner (tidak menyentuh blog) maupun root pesaner.andu.my.id/
 * - Push FCM untuk chat & telepon saat background/tertutup + memicu 'pesaner-chat-push' untuk #pn-push-sync
 * - Menyimpan token sesi di IndexedDB SW agar aksi Tolak telepon background tetap terautentikasi di code.gs
 * - Panggilan API Apps Script, Firebase RTDB, dan semua non-GET TIDAK pernah di-cache. */

const VERSION = 'pesaner-v52-lite';
const NAV_TIMEOUT = 4000; // sinyal lemah: pakai halaman tersimpan setelah 4 detik

// ---- Notifikasi mengikuti bahasa yang dipilih di aplikasi (ID/EN) ----
const SW_TR = [
  ['Tes Notifikasi Pesaner', 'Pesaner Notification Test'], ['Tes Lokal Pesaner', 'Pesaner Local Test'],
  ['Tes notifikasi telepon berhasil', 'Phone notification test succeeded'],
  ['Service Worker aktif. Perangkat ini siap menerima notifikasi chat & telepon.', 'Service Worker is active. This device is ready to receive chat & call notifications.'],
  ['Perangkat ini siap menerima telepon Pesaner.', 'This device is ready to receive Pesaner calls.'],
  ['Notifikasi perangkat aktif. Menguji jalur push FCM server', 'Device notification is active. Testing the FCM server push path'],
  ['Panggilan tak terjawab', 'Missed call'], ['Telepon Pesaner', 'Pesaner Call']
];
function swTr(t) {
  if (typeof t !== 'string') return t;
  for (const p of SW_TR) { if (t === p[0]) return p[1]; if (t.startsWith(p[0])) return p[1] + t.slice(p[0].length); }
  return t;
}
async function swLang() {
  try {
    const cl = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of cl) {
      const r = await new Promise((res) => {
        const ch = new MessageChannel(); const t = setTimeout(() => res(null), 500);
        ch.port1.onmessage = (e) => { clearTimeout(t); res(e.data); };
        c.postMessage({ type: 'pn-get-lang' }, [ch.port2]);
      });
      if (r === 'en' || r === 'id') return r;
    }
  } catch (e) {}
  return 'id';
}
const _pnShow = ServiceWorkerRegistration.prototype.showNotification;
ServiceWorkerRegistration.prototype.showNotification = async function (title, opts) {
  if ((await swLang()) === 'en') {
    title = swTr(title);
    if (opts && opts.body) opts = Object.assign({}, opts, { body: swTr(opts.body) });
  }
  return _pnShow.call(this, title, opts);
};
const PESANER_API = 'https://script.google.com/macros/s/AKfycbyohmBDHfhqdb7Vc8GXp49q0MXzL8eI0LJSZ9eogoRQmHCqGU95bAEBxpPSUx9MhY02/exec';

const IS_SUBDOMAIN = self.location.hostname.indexOf('pesaner.') === 0;
const APP_ROOT = IS_SUBDOMAIN ? '/' : '/pesaner';
const APP_PATHS = IS_SUBDOMAIN
  ? ['/', '/index.html', '/pesaner', '/pesaner.html', '/pesaner/']
  : ['/pesaner', '/pesaner.html', '/pesaner/'];

// Kerangka: cukup untuk membuka, chat, notifikasi, dan telepon
const CORE = [
  APP_ROOT,
  '/pesaner.webmanifest',
  '/pesaner-icons/icon-192.png',
  '/assets/piner/piner-loader.webp',
  '/assets/css/pesaner-tailwind.css?v=7',
  '/js/pesaner-app.js?v=v159',
  '/js/pn-sso-admin.js?v=1',
  '/js/inline-2.js?v=6',
  '/js/pwa-js.js?v=7',
  '/js/pn-js.js?v=6',
  '/js/andu-call-js.js?v=11',
  '/js/pn-outbox.js?v=2',
  '/js/wa-upgrade-js.js?v=6',
  '/js/pn-realtime.js?v=6',
  '/js/pn-notif-upgrade.js?v=6',
  '/js/pn-i18n.js?v=v157',
  '/js/pn-akun.js?v=1',
  '/pesaner-vendor/fonts.css',
  '/pesaner-vendor/fonts/material-symbols-pesaner.woff2',
  '/pesaner-vendor/fonts/plus-jakarta-sans-latin-400-normal.woff2',
  '/pesaner-vendor/fonts/plus-jakarta-sans-latin-700-normal.woff2'
];
// Pelengkap: tidak diunduh saat pemasangan agar tidak berebut sinyal
const EXTRA = [
  '/pesaner-icons/icon-512.png',
  '/pesaner-icons/badge-96.png',
  '/pesaner-vendor/peerjs.min.js',
  '/js/emoji-picker-script.js?v=6',
  '/js/stk-lib-script.js?v=6',
  '/js/loc-share-js.js?v=6',
  '/js/pn-peta.js?v=1',
  '/js/loc-live.js?v=2',
  '/js/pesaner-ux-script.js?v=6',
  '/js/pn-kontak.js?v=2',
  '/js/pn-p2p.js?v=v157',
  '/js/pn-aksi.js?v=3',
  '/js/pn-callchat.js?v=3b',
  '/js/pn-ultah.js?v=2',
  '/js/pn-was.js?v=1',
  '/js/pn-stiker.js?v=2',
  '/js/pn-stikerlab.js?v=3',
  '/js/pn-media.js?v=3',
  '/js/pn-stiker-online.js?v=1',
  '/js/pn-telepon-profil.js?v=1',
  '/js/pn-stiker-gerak.js?v=1',
  '/js/pn-gambar.js?v=1',
  '/js/pn-bagikan.js?v=1',
  '/js/pn-berkas.js?v=1',
  '/js/lottie_canvas.min.js',
  '/pesaner-vendor/fonts/caveat-latin-600-normal.woff2',
  '/pesaner-vendor/fonts/caveat-latin-700-normal.woff2',
  '/pesaner-vendor/fonts/fredoka-latin-400-normal.woff2',
  '/pesaner-vendor/fonts/fredoka-latin-500-normal.woff2',
  '/pesaner-vendor/fonts/fredoka-latin-600-normal.woff2',
  '/pesaner-vendor/fonts/fredoka-latin-700-normal.woff2',
  '/pesaner-vendor/fonts/newsreader-latin-400-italic.woff2',
  '/pesaner-vendor/fonts/newsreader-latin-400-normal.woff2',
  '/pesaner-vendor/fonts/newsreader-latin-600-italic.woff2',
  '/pesaner-vendor/fonts/newsreader-latin-600-normal.woff2',
  '/pesaner-vendor/fonts/plus-jakarta-sans-latin-500-normal.woff2',
  '/pesaner-vendor/fonts/plus-jakarta-sans-latin-600-normal.woff2',
  '/pesaner-vendor/fonts/plus-jakarta-sans-latin-800-normal.woff2'
];

const CDN_HOSTS = [
  'cdn.tailwindcss.com',
  'cdn.jsdelivr.net',
  'cdnjs.cloudflare.com',
  'fonts.googleapis.com',
  'fonts.gstatic.com',
  'unpkg.com'
];

const BYPASS_HOST_PARTS = [
  'script.google.com',
  'googleusercontent.com',
  'firebasedatabase.app',
  'firebaseio.com',
  'googleapis.com',
  'googletagmanager.com',
  'google-analytics.com'
];

const ICON = '/pesaner-icons/icon-192.png';
const BADGE = '/pesaner-icons/badge-96.png';

// ===== Mini IndexedDB (simpan token sesi untuk aksi background seperti Tolak telepon) =====
const SW_DB_NAME = 'pesaner-sw-meta';
const SW_STORE = 'kv';

function openSwDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(SW_DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(SW_STORE)) db.createObjectStore(SW_STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function swKvSet(key, value) {
  try {
    const db = await openSwDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(SW_STORE, 'readwrite');
      const store = tx.objectStore(SW_STORE);
      if (value) store.put(String(value), key);
      else store.delete(key);
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch (e) {}
}

async function swKvGet(key) {
  try {
    const db = await openSwDb();
    const val = await new Promise((resolve, reject) => {
      const tx = db.transaction(SW_STORE, 'readonly');
      const req = tx.objectStore(SW_STORE).get(key);
      req.onsuccess = () => resolve(req.result || '');
      req.onerror = () => reject(req.error);
    });
    db.close();
    return val;
  } catch (e) {
    return '';
  }
}

// ===== Helper URL & Client =====
function isPesanerUrl(rawUrl) {
  try {
    const u = new URL(rawUrl);
    if (u.origin !== self.location.origin) return false;
    return IS_SUBDOMAIN ? true : u.pathname.indexOf('/pesaner') === 0;
  } catch (e) {
    return false;
  }
}

async function allWins() {
  return self.clients.matchAll({ type: 'window', includeUncontrolled: true });
}

async function pesanerWins() {
  const wins = await allWins();
  return wins.filter(c => isPesanerUrl(c.url));
}

function tellClients(wins, msg) {
  wins.forEach(c => {
    try { c.postMessage(msg); } catch (e) {}
  });
}

function buildAppUrl(paramsObj) {
  const qs = new URLSearchParams();
  Object.keys(paramsObj || {}).forEach((k) => {
    const v = paramsObj[k];
    if (v !== undefined && v !== null && String(v) !== '') qs.set(k, String(v));
  });
  const q = qs.toString();
  return q ? (APP_ROOT + '?' + q) : APP_ROOT;
}

// ===== Lifecycle =====
async function simpan(cache, u) {
  try { if (!(await cache.match(u))) await cache.add(u); } catch (e) {}
}
function sinyalLemah() {
  const c = self.navigator && self.navigator.connection;
  return !!(c && (c.saveData || (c.effectiveType && c.effectiveType !== '4g')));
}
let warming = null;
function warm() {
  if (sinyalLemah()) return Promise.resolve();
  if (!warming) warming = (async () => {
    const cache = await caches.open(VERSION);
    for (const u of EXTRA) await simpan(cache, u); // satu per satu
  })().catch(() => {}).then(() => { warming = null; });
  return warming;
}
self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(VERSION);
    await Promise.all(CORE.map(u => simpan(cache, u)));
    // Pengguna lama: pelengkap dipindahkan dari cache lama tanpa mengunduh apa pun
    await Promise.all(EXTRA.map(async (u) => {
      try { const lama = await caches.match(u); if (lama) await cache.put(u, lama); } catch (e) {}
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(
      keys.filter(k => k.startsWith('pesaner-') && k !== VERSION).map(k => caches.delete(k))
    );
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  const msg = event.data || {};
  if (msg.type === 'SKIP_WAITING') {
    self.skipWaiting();
    return;
  }
  if (msg.type === 'SET_SESSION_TOKEN') {
    event.waitUntil(swKvSet('session_token', msg.token || ''));
    return;
  }
  if (msg.type === 'TEST_LOCAL_NOTIF') {
    event.waitUntil(
      self.registration.showNotification(msg.title || 'Tes Notifikasi Pesaner', {
        body: msg.body || 'Service Worker aktif. Perangkat ini siap menerima notifikasi chat & telepon.',
        tag: 'pesaner-local-test',
        renotify: true,
        icon: ICON,
        badge: BADGE,
        vibrate: [150, 80, 150],
        data: { tab: 'chat' }
      })
    );
  }
});

// ===== Fetch Strategy =====
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.pathname.startsWith('/sso') || url.pathname.startsWith('/sdk/') || url.pathname === '/demo.html') return;
  if (BYPASS_HOST_PARTS.some(h => url.hostname.indexOf(h) !== -1)) return;

  const isSameOrigin = url.origin === self.location.origin;
  const isApp = isSameOrigin && APP_PATHS.indexOf(url.pathname) !== -1;
  const isOwnAsset = isSameOrigin && (
    url.pathname.indexOf('/pesaner-icons/') === 0 ||
    url.pathname.indexOf('/assets/piner/') === 0 ||
    url.pathname.indexOf('/pesaner-vendor/') === 0 ||
    url.pathname === '/assets/css/pesaner-tailwind.css' ||
    url.pathname.indexOf('/js/') === 0 ||
    url.pathname === '/pesaner.webmanifest' ||
    url.pathname === '/pesaner-channels.js'
  );
  const isCdn = CDN_HOSTS.indexOf(url.hostname) !== -1;

  if (!(isApp || isOwnAsset || isCdn)) return;

  // Halaman utama: jaringan dulu, tetapi tidak menunggu lebih dari NAV_TIMEOUT bila ada salinan
  if (req.mode === 'navigate') {
    const cacheP = caches.open(VERSION);
    const net = cacheP.then(async (cache) => {
      const res = await fetch(req);
      if (res && res.ok) await cache.put(req, res.clone()).catch(() => {});
      return res;
    });
    event.waitUntil(net.then(warm).catch(() => {}));
    event.respondWith((async () => {
      const cache = await cacheP;
      const saved = (await cache.match(req, { ignoreSearch: true })) || (await cache.match(APP_ROOT));
      if (!saved) return net.catch(() => Response.error());
      let t;
      const lambat = new Promise((ok) => { t = setTimeout(ok, NAV_TIMEOUT, saved); });
      try { return await Promise.race([net, lambat]); }
      catch (e) { return saved; }
      finally { clearTimeout(t); }
    })());
    return;
  }

  // Tampilkan cache, perbarui di belakang. Di sinyal lemah, aset ber-?v= tidak diunduh ulang
  event.respondWith((async () => {
    const cache = await caches.open(VERSION);
    const cached = await cache.match(req);
    if (cached && url.searchParams.has('v') && sinyalLemah()) return cached;
    const net = fetch(req).then((res) => {
      if (res && (res.ok || res.type === 'opaque')) cache.put(req, res.clone()).catch(() => {});
      return res;
    }).catch(() => null);
    return cached || (await net) || Response.error();
  })());
});

// ===== Klik Notifikasi =====
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  if (data.type === 'incoming_call') {
    event.waitUntil(handleCallClick(event.action, data));
    return;
  }

  event.waitUntil((async () => {
    const wins = await pesanerWins();
    for (const c of wins) {
      if ('focus' in c) {
        try { await c.focus(); } catch (e) {}
        try { c.postMessage({ type: 'pesaner-open', data }); } catch (e) {}
        return;
      }
    }
    // Cold-start: bawa tujuan chat lewat URL agar langsung terbuka meski koneksi HP lambat
    const targetUrl = buildAppUrl({
      pwa: data.tab || 'chat',
      chatKey: data.chatKey || '',
      chatType: data.chatType || '',
      chatName: data.chatName || ''
    });
    const w = await self.clients.openWindow(targetUrl);
    if (w) {
      setTimeout(() => {
        try { w.postMessage({ type: 'pesaner-open', data }); } catch (e) {}
      }, 2500);
    }
  })());
});

// ===== PUSH (FCM) =====
self.addEventListener('push', (event) => {
  let p = {};
  try {
    p = event.data ? event.data.json() : {};
  } catch (e) {
    p = { title: 'Pesaner', body: event.data ? event.data.text() : '' };
  }

  const d = (p.data && typeof p.data === 'object') ? p.data : p;
  const n = (p.notification && typeof p.notification === 'object') ? p.notification : {};

  if (d.type === 'incoming_call' || d.type === 'call') {
    event.waitUntil(handleCallPush(d));
    return;
  }

  const title = d.title || n.title || d.senderName || 'Pesaner';
  const body = d.body || n.body || d.message || 'Pesan baru masuk';
  const tag = d.tag || n.tag || (d.chatKey ? ('pesaner-chat-' + d.chatKey) : 'pesaner-push');

  event.waitUntil((async () => {
    const wins = await pesanerWins();
    // Wajib kirim ke halaman agar #pn-push-sync menarik pesan instan & menandai push aktif
    tellClients(wins, {
      type: 'pesaner-chat-push',
      data: {
        tab: d.tab || 'chat',
        chatKey: d.chatKey || d.groupId || d.fromUsername || '',
        chatType: d.chatType || (d.groupId ? 'group' : 'personal'),
        chatName: d.chatName || '',
        sentAt: Number(d.sentAt || d.timestamp || Date.now())
      }
    });

    // Jika jendela Pesaner sedang aktif & fokus di layar, tidak perlu notifikasi OS ganda
    if (wins.some(c => c.visibilityState === 'visible' && c.focused)) return;

    await self.registration.showNotification(title, {
      body,
      tag,
      renotify: true,
      icon: ICON,
      badge: BADGE,
      vibrate: [120, 60, 120],
      timestamp: Number(d.sentAt || d.timestamp || Date.now()),
      data: {
        tab: d.tab || 'chat',
        chatKey: d.chatKey || d.groupId || d.fromUsername || '',
        chatType: d.chatType || (d.groupId ? 'group' : 'personal'),
        chatName: d.chatName || ''
      }
    });
  })());
});

// ===== TELEPON: Push Panggilan Masuk =====
function fmtClock(ts) {
  try {
    return new Date(ts)
      .toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' })
      .replace('.', ':') + ' WIB';
  } catch (e) {
    return '';
  }
}

function callInfo(d) {
  const caller = String(d.caller || d.fromUsername || '');
  return {
    caller,
    toUsername: String(d.toUsername || ''),
    callId: String(d.callId || ''),
    callerName: String(d.callerName || d.senderName || caller || 'Pengguna andu'),
    isVideo: d.video === '1' || d.video === 'true' || d.video === true,
    callEvent: String(d.callEvent || 'ring'),
    sentAt: Number(d.sentAt || d.timestamp || 0)
  };
}

async function closeByTag(tag) {
  try {
    const list = await self.registration.getNotifications({ tag });
    list.forEach(item => item.close());
  } catch (e) {}
}

async function handleCallPush(d) {
  const c = callInfo(d);
  const tag = d.tag || ('andu-call-' + c.caller);
  const ageMs = c.sentAt > 0 ? (Date.now() - c.sentAt) : 0;
  // Lindungi dari selisih jam HP ekstrem: hanya dianggap basi bila 50 detik s.d. 24 jam
  const isStale = c.sentAt > 0 && ageMs > 50000 && ageMs < 86400000;
  const wins = await pesanerWins();

  const base = {
    type: 'andu-call-push',
    callEvent: c.callEvent,
    callId: c.callId,
    caller: c.caller,
    toUsername: c.toUsername,
    callerName: c.callerName,
    video: c.isVideo,
    sentAt: c.sentAt
  };

  if (c.callEvent === 'test') {
    await self.registration.showNotification('Tes notifikasi telepon berhasil', {
      body: 'Perangkat ini siap menerima telepon Pesaner.',
      tag: 'andu-test-push',
      renotify: true,
      icon: ICON,
      badge: BADGE,
      vibrate: [200, 100, 200],
      data: { type: 'incoming_call', callEvent: 'test' }
    });
    return;
  }

  // Pembatalan penelepon atau push panggilan yang sudah basi
  if (c.callEvent === 'cancel' || (c.callEvent === 'ring' && isStale)) {
    await closeByTag(tag);
    tellClients(wins, Object.assign({}, base, { callEvent: 'cancel' }));
    const jam = c.sentAt > 0 ? (' (pukul ' + fmtClock(c.sentAt) + ')') : '';
    await self.registration.showNotification('Panggilan tak terjawab', {
      body: c.callerName + ' (@' + c.caller + ') menelepon Anda' + jam,
      tag: 'andu-missed-' + (c.callId || c.caller),
      renotify: true,
      icon: ICON,
      badge: BADGE,
      data: { type: 'incoming_call', callEvent: 'missed', caller: c.caller }
    });
    return;
  }

  // Status terima/tolak/selesai: bersihkan dering & teruskan ke aplikasi
  if (c.callEvent !== 'ring') {
    await closeByTag(tag);
    tellClients(wins, base);
    if (!wins.some(w => w.visibilityState === 'visible')) {
      const t = 'andu-status-' + (c.callId || Date.now());
      await self.registration.showNotification('Telepon Pesaner', {
        body: 'Status panggilan diperbarui',
        tag: t,
        silent: true,
        icon: ICON,
        badge: BADGE
      });
      await closeByTag(t);
    }
    return;
  }

  // Panggilan masuk baru
  tellClients(wins, base);
  if (wins.some(w => w.visibilityState === 'visible' && w.focused)) return;

  await self.registration.showNotification(
    (c.isVideo ? 'Panggilan video dari ' : 'Panggilan suara dari ') + c.callerName,
    {
      body: '@' + c.caller + ' sedang menelepon Anda di Pesaner',
      tag,
      renotify: true,
      requireInteraction: true,
      icon: ICON,
      badge: BADGE,
      vibrate: [400, 200, 400, 200, 400, 200, 400],
      actions: [
        { action: 'accept', title: 'Terima' },
        { action: 'reject', title: 'Tolak' }
      ],
      data: {
        type: 'incoming_call',
        callEvent: 'ring',
        caller: c.caller,
        toUsername: c.toUsername,
        callerName: c.callerName,
        callId: c.callId,
        video: c.isVideo ? '1' : '0',
        sentAt: c.sentAt
      }
    }
  );
}

async function handleCallClick(action, data) {
  const caller = String(data.caller || '');
  const toUsername = String(data.toUsername || '');
  const callId = String(data.callId || '');
  const isVideo = data.video === '1' || data.video === true;
  const callerName = String(data.callerName || caller);
  const wins = await pesanerWins();
  const app = wins[0];

  if (data.callEvent === 'missed' || data.callEvent === 'test') {
    if (app && 'focus' in app) {
      try { await app.focus(); } catch (e) {}
      if (caller && data.callEvent === 'missed') {
        try {
          app.postMessage({
            type: 'pesaner-open',
            data: { tab: 'chat', chatKey: caller, chatType: 'personal' }
          });
        } catch (e) {}
      }
      return;
    }
    await self.clients.openWindow(
      caller && data.callEvent === 'missed'
        ? buildAppUrl({ chat: caller })
        : APP_ROOT
    );
    return;
  }

  if (action === 'reject') {
    tellClients(wins, {
      type: 'andu-call-action',
      action: 'reject',
      callId,
      caller,
      toUsername,
      video: isVideo
    });
    if (caller && toUsername) {
      try {
        const token = await swKvGet('session_token');
        const payload = {
          action: 'notifyWebCall',
          fromUsername: toUsername,
          toUsername: caller,
          callId,
          callEvent: 'reject',
          video: isVideo ? '1' : '0'
        };
        if (token) payload.sesi = token;
        await fetch(PESANER_API, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify(payload)
        });
      } catch (e) {}
    }
    return;
  }

  // Terima, atau ketuk badan notifikasi
  const msg = {
    type: 'andu-call-action',
    action: 'accept',
    callId,
    caller,
    toUsername,
    callerName,
    video: isVideo
  };
  if (app && 'focus' in app) {
    try { await app.focus(); } catch (e) {}
    try { app.postMessage(msg); } catch (e) {}
    return;
  }

  await self.clients.openWindow(buildAppUrl({
    incoming: caller,
    callId,
    name: callerName,
    video: isVideo ? '1' : '0',
    auto: '1'
  }));
}