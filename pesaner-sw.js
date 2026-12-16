/* Pesaner — Service Worker
 * - Cache ringan agar aplikasi bisa dibuka cepat/offline (network-first untuk halaman, stale-while-revalidate untuk aset)
 * - Menampilkan notifikasi lewat registration.showNotification (wajib di Android) + menangani klik notifikasi
 * - Handler "push" menerima pesan Firebase Cloud Messaging (FCM) dari Apps Script (code.gs) walau aplikasi DITUTUP.
 *   Backend mengirim data-message murni (tanpa blok "notification"), jadi SW inilah yang menampilkan notifikasinya
 *   -> tidak ada notifikasi ganda, dan klik notifikasi langsung membuka chat yang tepat.
 * Panggilan API (Google Apps Script) dan semua non-GET TIDAK pernah di-cache. */
const VERSION = 'pesaner-v4';
const PESANER_API = 'https://script.google.com/macros/s/AKfycbyohmBDHfhqdb7Vc8GXp49q0MXzL8eI0LJSZ9eogoRQmHCqGU95bAEBxpPSUx9MhY02/exec';
const APP_PATHS = ['/pesaner', '/pesaner.html', '/pesaner/'];  // hanya halaman Pesaner yang disentuh SW; blog & halaman lain andu.my.id lewat normal
const CORE = ['/pesaner', '/pesaner.webmanifest', '/pesaner-icons/icon-192.png', '/pesaner-icons/icon-512.png', '/pesaner-icons/badge-96.png'];
const CDN_HOSTS = ['cdn.tailwindcss.com', 'cdn.jsdelivr.net', 'cdnjs.cloudflare.com', 'fonts.googleapis.com', 'fonts.gstatic.com', 'unpkg.com'];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(VERSION);
    await Promise.all(CORE.map(u => cache.add(u).catch(() => {}))); // satu gagal tidak membatalkan yang lain
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k.startsWith('pesaner-') && k !== VERSION).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.hostname.indexOf('script.google.com') !== -1 || url.hostname.indexOf('googleusercontent.com') !== -1) return;

  const isApp = APP_PATHS.indexOf(url.pathname) !== -1;
  const isOwnAsset = url.origin === self.location.origin && (url.pathname.indexOf('/pesaner-icons/') === 0 || url.pathname === '/pesaner.webmanifest');
  const isCdn = CDN_HOSTS.indexOf(url.hostname) !== -1;
  if (!(isApp || isOwnAsset || isCdn)) return; // bukan urusan Pesaner: biarkan browser

  // Halaman utama: network-first, fallback ke cache saat offline
  if (req.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const res = await fetch(req);
        const cache = await caches.open(VERSION);
        cache.put(req, res.clone()).catch(() => {});
        return res;
      } catch (e) {
        const cache = await caches.open(VERSION);
        return (await cache.match(req, { ignoreSearch: true })) || (await cache.match('/pesaner')) || Response.error();
      }
    })());
    return;
  }

  // Aset statis Pesaner & CDN: stale-while-revalidate
  {
    event.respondWith((async () => {
      const cache = await caches.open(VERSION);
      const cached = await cache.match(req);
      const net = fetch(req).then(res => { if (res && (res.ok || res.type === 'opaque')) cache.put(req, res.clone()).catch(() => {}); return res; }).catch(() => null);
      return cached || (await net) || Response.error();
    })());
  }
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  if (data.type === 'incoming_call') { event.waitUntil(handleCallClick(event.action, data)); return; }
  event.waitUntil((async () => {
    const list = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of list) {
      if ('focus' in c) {
        await c.focus();
        c.postMessage({ type: 'pesaner-open', data });
        return;
      }
    }
    // Aplikasi benar-benar tertutup: buka jendela baru (halaman akan membuka tab yang sesuai)
    const tab = data.tab ? ('?pwa=' + encodeURIComponent(data.tab)) : '';
    const w = await self.clients.openWindow('/pesaner' + tab);
    if (w) setTimeout(() => { try { w.postMessage({ type: 'pesaner-open', data }); } catch (e) {} }, 3500);
  })());
});

// ===== PUSH (FCM) =====
// Format payload yang diterima dari FCM: { data: {...}, ... } (data-message dari code.gs).
// Field yang dipakai: title, body, tag, tab, chatKey, chatType, chatName.
self.addEventListener('push', (event) => {
  let p = {};
  try { p = event.data ? event.data.json() : {}; } catch (e) { p = { title: 'Pesaner', body: event.data ? event.data.text() : '' }; }
  const d = (p.data && typeof p.data === 'object') ? p.data : p;
  const n = (p.notification && typeof p.notification === 'object') ? p.notification : {};
  if (d.type === 'incoming_call' || d.type === 'call') { event.waitUntil(handleCallPush(d)); return; }   // telepon masuk (andu OS Telepon / Pesaner)

  const title = d.title || n.title || d.senderName || 'Pesaner';
  const body = d.body || n.body || d.message || '';
  const tag = d.tag || n.tag || 'pesaner-push';

  event.waitUntil((async () => {
    // Kalau jendela Pesaner sedang terlihat & fokus, aplikasi sudah menampilkan pesan sendiri -> jangan dobel.
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    if (wins.some(c => c.visibilityState === 'visible' && c.focused)) return;

    await self.registration.showNotification(title, {
      body,
      tag,
      renotify: true,
      icon: '/pesaner-icons/icon-192.png',
      badge: '/pesaner-icons/badge-96.png',
      vibrate: [120, 60, 120],
      data: {
        tab: d.tab || 'chat',
        chatKey: d.chatKey || '',
        chatType: d.chatType || 'personal',
        chatName: d.chatName || ''
      }
    });
  })());
});


// ===== TELEPON: push panggilan masuk (walau aplikasi ditutup) =====
const ICON = '/pesaner-icons/icon-192.png', BADGE = '/pesaner-icons/badge-96.png';
async function allWins() { return self.clients.matchAll({ type: 'window', includeUncontrolled: true }); }
function tellClients(wins, msg) { wins.forEach(c => { try { c.postMessage(msg); } catch (e) {} }); }
function fmtClock(ts) { try { return new Date(ts).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' }).replace('.', ':') + ' WIB'; } catch (e) { return ''; } }
function callInfo(d) {
  const caller = String(d.caller || d.fromUsername || '');
  return {
    caller, toUsername: String(d.toUsername || ''), callId: String(d.callId || ''),
    callerName: String(d.callerName || d.senderName || caller || 'Pengguna andu'),
    isVideo: d.video === '1' || d.video === 'true' || d.video === true,
    callEvent: String(d.callEvent || 'ring'),
    sentAt: Number(d.sentAt || d.timestamp || 0)
  };
}
async function handleCallPush(d) {
  const c = callInfo(d), tag = d.tag || ('andu-call-' + c.caller);
  const ageMs = c.sentAt > 0 ? (Date.now() - c.sentAt) : 0;
  const wins = await allWins();
  const base = { type: 'andu-call-push', callEvent: c.callEvent, callId: c.callId, caller: c.caller, toUsername: c.toUsername, callerName: c.callerName, video: c.isVideo, sentAt: c.sentAt };

  if (c.callEvent === 'test') {
    await self.registration.showNotification('Tes notifikasi telepon berhasil', { body: 'Perangkat ini siap menerima telepon Pesaner.', tag: 'andu-test-push', renotify: true, icon: ICON, badge: BADGE, data: { type: 'incoming_call', callEvent: 'test' } });
    return;
  }
  // Pembatalan penelpon, atau push yang sudah basi (> 50 detik)
  if (c.callEvent === 'cancel' || (c.callEvent === 'ring' && ageMs > 50000)) {
    (await self.registration.getNotifications({ tag })).forEach(i => i.close());
    tellClients(wins, Object.assign({}, base, { callEvent: 'cancel' }));
    const jam = c.sentAt > 0 ? (' (pukul ' + fmtClock(c.sentAt) + ')') : '';
    await self.registration.showNotification('Panggilan tak terjawab', { body: c.callerName + ' (@' + c.caller + ') menelepon Anda' + jam, tag: 'andu-missed-' + (c.callId || c.caller), renotify: true, icon: ICON, badge: BADGE, data: { type: 'incoming_call', callEvent: 'missed', caller: c.caller } });
    return;
  }
  // Kabar terima/tolak bukan panggilan baru: teruskan ke aplikasi saja
  if (c.callEvent !== 'ring') {
    tellClients(wins, base);
    if (!wins.some(w => w.visibilityState === 'visible')) {
      const t = 'andu-status-' + c.callId;
      await self.registration.showNotification('Telepon', { tag: t, silent: true, icon: ICON });
      (await self.registration.getNotifications({ tag: t })).forEach(i => i.close());
    }
    return;
  }
  // Panggilan masuk. Jika Pesaner sedang terbuka & terlihat, aplikasi berdering sendiri.
  tellClients(wins, base);
  if (wins.some(w => w.visibilityState === 'visible' && w.focused)) return;
  await self.registration.showNotification((c.isVideo ? 'Panggilan video dari ' : 'Panggilan suara dari ') + c.callerName, {
    body: '@' + c.caller + ' sedang menelepon Anda di Pesaner',
    tag, renotify: true, requireInteraction: true, icon: ICON, badge: BADGE,
    vibrate: [400, 200, 400, 200, 400, 200, 400],
    actions: [{ action: 'accept', title: 'Terima' }, { action: 'reject', title: 'Tolak' }],
    data: { type: 'incoming_call', callEvent: 'ring', caller: c.caller, toUsername: c.toUsername, callerName: c.callerName, callId: c.callId, video: c.isVideo ? '1' : '0', sentAt: c.sentAt }
  });
}
async function handleCallClick(action, data) {
  const caller = String(data.caller || ''), toUsername = String(data.toUsername || ''), callId = String(data.callId || '');
  const isVideo = data.video === '1' || data.video === true, callerName = String(data.callerName || caller);
  const wins = await allWins();
  const app = wins.find(c => { try { return new URL(c.url).pathname.indexOf('/pesaner') === 0; } catch (e) { return false; } });

  if (data.callEvent === 'missed' || data.callEvent === 'test') {
    if (app && 'focus' in app) { try { await app.focus(); } catch (e) {} return; }
    await self.clients.openWindow('/pesaner' + (caller && data.callEvent === 'missed' ? '?chat=' + encodeURIComponent(caller) : ''));
    return;
  }
  if (action === 'reject') {
    tellClients(wins, { type: 'andu-call-action', action: 'reject', callId, caller, toUsername, video: isVideo });
    if (caller && toUsername) {
      try {
        await fetch(PESANER_API, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify({ action: 'notifyWebCall', fromUsername: toUsername, toUsername: caller, callId, callEvent: 'reject', video: isVideo ? '1' : '0' }) });
      } catch (e) {}
    }
    return;
  }
  // Terima, atau ketuk badan notifikasi
  const msg = { type: 'andu-call-action', action: 'accept', callId, caller, toUsername, callerName, video: isVideo };
  if (app && 'focus' in app) { try { await app.focus(); } catch (e) {} try { app.postMessage(msg); } catch (e) {} return; }
  await self.clients.openWindow('/pesaner?incoming=' + encodeURIComponent(caller) + '&callId=' + encodeURIComponent(callId) + '&name=' + encodeURIComponent(callerName) + '&video=' + (isVideo ? '1' : '0') + '&auto=1');
}
