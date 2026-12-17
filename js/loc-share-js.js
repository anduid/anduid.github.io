/* ======= BAGIKAN LOKASI (gaya WhatsApp) =======
   Format pesan (tipe 'text', jadi backend tidak perlu diubah):
     📍 Lokasi\nhttps://maps.google.com/?q=LAT,LNG
   Klien baru merender pola ini jadi kartu peta; klien lama / notifikasi
   tetap melihat teks + link yang bisa diklik. */
const LOC_RE = /^📍[^\n]*\n?\s*https:\/\/maps\.google\.com\/\?q=(-?\d{1,3}(?:\.\d+)?),(-?\d{1,3}(?:\.\d+)?)\s*$/;
function locParse(content) {
  if (typeof content !== 'string' || content.length > 200 || content.charCodeAt(0) !== 0xD83D) return null;
  const m = content.match(LOC_RE);
  if (!m) return null;
  const lat = parseFloat(m[1]), lng = parseFloat(m[2]);
  if (!isFinite(lat) || !isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return { lat, lng };
}
function isLocMsg(m) { return (m.type || 'text') === 'text' && !!locParse(m.content); }
function locBuild(lat, lng) { return '📍 Lokasi\nhttps://maps.google.com/?q=' + lat.toFixed(6) + ',' + lng.toFixed(6); }
function chatPreviewText(txt) {
  txt = txt || '';
  if (locParse(txt)) return '📍 Lokasi';
  return txt.length > 40 ? txt.slice(0, 40) + '…' : (txt || 'Belum ada pesan');
}

// Peta mini statis dari tile OpenStreetMap (ringan, tanpa membuat instance Leaflet per bubble)
function locCardHtml(loc) {
  const z = 16, n = Math.pow(2, z), W = 260, H = 132;
  const latR = loc.lat * Math.PI / 180;
  const px = (loc.lng + 180) / 360 * n * 256;
  const py = (1 - Math.log(Math.tan(latR) + 1 / Math.cos(latR)) / Math.PI) / 2 * n * 256;
  const tx0 = Math.floor((px - W / 2) / 256), tx1 = Math.floor((px + W / 2) / 256);
  const ty0 = Math.floor((py - H / 2) / 256), ty1 = Math.floor((py + H / 2) / 256);
  let tiles = '';
  for (let ty = ty0; ty <= ty1; ty++) {
    if (ty < 0 || ty >= n) continue;
    for (let tx = tx0; tx <= tx1; tx++) {
      const wx = ((tx % n) + n) % n;
      tiles += `<img src="https://tile.openstreetmap.org/${z}/${wx}/${ty}.png" alt="" loading="lazy" draggable="false" style="left:${(tx * 256 - px).toFixed(1)}px;top:${(ty * 256 - py).toFixed(1)}px">`;
    }
  }
  const href = `https://maps.google.com/?q=${loc.lat},${loc.lng}`;
  return `<a class="loc-card" href="${href}" target="_blank" rel="noopener noreferrer" onclick="event.stopPropagation()">
    <div class="loc-map"><div class="loc-tiles">${tiles}</div>
      <span class="material-symbols-outlined loc-pin">location_on</span>
      <span class="loc-attr">© OpenStreetMap</span></div>
    <div class="loc-info">
      <div class="loc-title"><span class="material-symbols-outlined" style="font-size:15px;color:#EF4444;font-variation-settings:'FILL' 1">location_on</span>Lokasi</div>
      <div class="loc-coord">${loc.lat.toFixed(5)}, ${loc.lng.toFixed(5)}</div>
      <div class="loc-open">Buka di Maps ›</div>
    </div></a>`;
}

// ---- Modal pilih lokasi ----
const LOC = { ctx: 'chat', map: null, marker: null, accCircle: null, lat: null, lng: null, busy: false };

function locSetStatus(txt, isErr) {
  const el = document.getElementById('loc-share-status');
  if (!el) return;
  el.textContent = txt;
  el.style.color = isErr ? '#DC2626' : '';
}
function locSetPoint(lat, lng, accuracy, pan) {
  LOC.lat = lat; LOC.lng = lng;
  if (!LOC.marker) {
    LOC.marker = L.marker([lat, lng], {
      draggable: true,
      icon: L.divIcon({ className: 'loc-pin-icon', html: '<span class="material-symbols-outlined">location_on</span>', iconSize: [42, 42], iconAnchor: [21, 38] })
    }).addTo(LOC.map);
    LOC.marker.on('dragend', () => { const p = LOC.marker.getLatLng(); locSetPoint(p.lat, p.lng, null, false); });
  } else {
    LOC.marker.setLatLng([lat, lng]);
  }
  if (LOC.accCircle) { LOC.map.removeLayer(LOC.accCircle); LOC.accCircle = null; }
  if (accuracy && accuracy > 0) {
    LOC.accCircle = L.circle([lat, lng], { radius: accuracy, color: '#2563EB', weight: 1, fillOpacity: 0.12 }).addTo(LOC.map);
  }
  if (pan) LOC.map.setView([lat, lng], Math.max(LOC.map.getZoom(), 16));
  locSetStatus(`${lat.toFixed(5)}, ${lng.toFixed(5)}` + (accuracy ? ` · akurasi ±${Math.round(accuracy)} m` : ''));
  document.getElementById('loc-share-send').disabled = false;
}

function openLocationShare(ctx) {
  if (ctx === 'group') {
    if (!activeGroupId) return;
    document.getElementById('group-attach-menu').classList.add('hidden');
  } else {
    if (!activeChatUsername) return;
    document.getElementById('chat-attach-menu').classList.add('hidden');
  }
  if (!window.L) {
    if (window.pnEnsureLeaflet) { showToast('Memuat peta…'); window.pnEnsureLeaflet().then(function () { openLocationShare(ctx); }).catch(function () { showToast('Peta belum termuat. Periksa koneksi internet lalu coba lagi.', 'error'); }); }
    else showToast('Peta belum termuat. Periksa koneksi internet lalu coba lagi.', 'error');
    return;
  }
  LOC.ctx = ctx;
  LOC.lat = LOC.lng = null;
  document.getElementById('loc-share-send').disabled = true;
  document.getElementById('loc-share-modal').classList.remove('hidden');
  locSetStatus('Ketuk peta atau geser pin untuk memilih titik.');

  setTimeout(() => {
    if (!LOC.map) {
      LOC.map = L.map('loc-share-map', { zoomControl: true, attributionControl: true }).setView([-6.2088, 106.8456], 12);
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; OpenStreetMap' }).addTo(LOC.map);
      LOC.map.on('click', (e) => locSetPoint(e.latlng.lat, e.latlng.lng, null, false));
    }
    if (LOC.marker) { LOC.map.removeLayer(LOC.marker); LOC.marker = null; }
    if (LOC.accCircle) { LOC.map.removeLayer(LOC.accCircle); LOC.accCircle = null; }
    LOC.map.invalidateSize();
    locUseMyLocation();
  }, 60);
}
function closeLocationShare() {
  document.getElementById('loc-share-modal').classList.add('hidden');
}

function locUseMyLocation() {
  if (!navigator.geolocation) { locSetStatus('Perangkat tidak mendukung GPS. Pilih titik secara manual di peta.', true); return; }
  locSetStatus('Mencari lokasi GPS…');
  navigator.geolocation.getCurrentPosition(
    (pos) => locSetPoint(pos.coords.latitude, pos.coords.longitude, pos.coords.accuracy, true),
    (err) => {
      const msg = err && err.code === 1
        ? 'Izin lokasi ditolak. Aktifkan izin lokasi, atau pilih titik manual di peta.'
        : 'Lokasi GPS tidak ditemukan. Pilih titik manual di peta.';
      locSetStatus(msg, true);
    },
    { enableHighAccuracy: true, timeout: 12000, maximumAge: 15000 }
  );
}

async function sendSelectedLocation() {
  if (LOC.busy || LOC.lat == null) return;
  LOC.busy = true;
  const content = locBuild(LOC.lat, LOC.lng);
  const ctx = LOC.ctx;
  closeLocationShare();
  const tempId = 'temp_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
  try {
    if (ctx === 'group') {
      if (!activeGroupId) return;
      const tempMsg = { id: tempId, groupId: activeGroupId, fromUsername: currentUser.username, fromName: currentUser.name, content, createdAt: new Date().toISOString(), status: 'pending' };
      groupMessages.push(tempMsg);
      renderGroupMessages(); scrollGroupToBottom();
      try {
        const res = await apiCall('sendGroupMessage', { groupId: activeGroupId, fromUsername: currentUser.username, content });
        if (res.success) { tempMsg.id = res.messageId; tempMsg.createdAt = res.createdAt; tempMsg.status = 'sent'; }
        else { tempMsg.status = 'failed'; showToast(translateServerMsg(res.message) || t('toast_send_fail'), 'error'); }
      } catch (e) { tempMsg.status = 'failed'; showToast(t('toast_send_fail'), 'error'); }
      renderGroupMessages(); scrollGroupToBottom();
    } else {
      if (!activeChatUsername) return;
      const tempMsg = { id: tempId, fromUsername: currentUser.username, toUsername: activeChatUsername, content, createdAt: new Date().toISOString(), read: false, status: 'pending' };
      chatMessages.push(tempMsg);
      renderChatMessages(); scrollChatToBottom();
      try {
        const res = await apiCall('sendMessage', { fromUsername: currentUser.username, toUsername: activeChatUsername, content });
        if (res.success) { tempMsg.id = res.messageId; tempMsg.createdAt = res.createdAt; tempMsg.status = 'sent'; }
        else { tempMsg.status = 'failed'; showToast(translateServerMsg(res.message) || t('toast_send_fail'), 'error'); }
      } catch (e) { tempMsg.status = 'failed'; showToast(t('toast_send_fail'), 'error'); }
      renderChatMessages(); scrollChatToBottom();
    }
  } finally { LOC.busy = false; }
}
