/* Pesaner — tampilan panggilan suara/video:
 *  1) chat dalam panggilan dengan tampilan yang sama seperti menu Chat (gelembung, menu lampiran +, kolom tulis)
 *  2) tombol panggilan lebih kecil + tombol sembunyikan/tampilkan tombol (video call)
 *  3) ketuk video kecil -> bertukar tempat dengan video besar (seperti WhatsApp)
 * Tidak mengubah andu-call-js.js: hanya membaca window.__anduCallInfo() dan menambah elemen/CSS. */
(function () {
  'use strict';
  if (window.__pnCallChat) return; window.__pnCallChat = 1;
  const $ = (id) => document.getElementById(id);
  const card = () => $('activeCallCard');
  const toast = (m, t) => { try { if (typeof showToast === 'function') showToast(m, t || 'info'); } catch (e) {} };
  const info = () => (window.__anduCallInfo ? window.__anduCallInfo() : { state: 'idle' });
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  /* ============================ CSS ============================ */
  const css = document.createElement('style'); css.id = 'pnc-css';
  css.textContent = [
    /* --- tombol panggilan diperkecil --- */
    '#andu-call-root .cs-panel{padding:10px 8px 8px!important;margin:0 10px calc(10px + env(safe-area-inset-bottom,0px))!important;border-radius:24px!important;gap:2px!important;flex-wrap:nowrap!important}',
    '#andu-call-root .cs-panel .cbtn{width:46px!important;height:46px!important}',
    '#andu-call-root .cs-panel .cbtn .ic{width:21px!important;height:21px!important}',
    '#andu-call-root .cs-panel .cs-ctl{gap:4px!important;font-size:10.5px!important;min-width:0}',
    '#andu-call-root .call-screen.pnc-video .cs-panel{padding:6px 8px!important;background:rgba(20,28,34,.58)!important;border-radius:22px!important}',
    '#andu-call-root .call-screen.pnc-video .cs-panel .cbtn{width:40px!important;height:40px!important}',
    '#andu-call-root .call-screen.pnc-video .cs-panel .cbtn .ic{width:19px!important;height:19px!important}',
    '#andu-call-root .call-screen.pnc-video .cs-panel .cs-ctl>span{display:none!important}',
    '#andu-call-root .call-screen.pnc-video .cs-top{padding:10px 56px 2px!important}',
    '#andu-call-root .call-screen.pnc-hide .cs-panel,#andu-call-root .call-screen.pnc-hide .cs-top{display:none!important}',
    '#andu-call-root .call-screen.pnc-hide .video-stage::after{display:none}',
    /* --- video kecil (PiP) lebih rendah + bisa diketuk untuk bertukar --- */
    '#andu-call-root #activeCallCard #localVideo{bottom:calc(76px + env(safe-area-inset-bottom,0px))!important;width:22vw!important;max-width:104px!important;cursor:pointer;touch-action:manipulation}',
    '#andu-call-root #activeCallCard.pnc-hide #localVideo{bottom:calc(16px + env(safe-area-inset-bottom,0px))!important}',
    '#andu-call-root #activeCallCard.pnc-chat #localVideo{bottom:auto!important;top:calc(env(safe-area-inset-top,0px) + 52px)!important}',
    '#andu-call-root #videoStage.pnc-swap #localVideo{top:0!important;left:0!important;right:0!important;bottom:0!important;width:100%!important;height:100%!important;max-width:none!important;aspect-ratio:auto!important;border-radius:0!important;border:0!important;z-index:0!important;cursor:default}',
    '#andu-call-root #videoStage.pnc-swap #remoteVideo{position:absolute!important;right:14px!important;bottom:calc(76px + env(safe-area-inset-bottom,0px))!important;top:auto!important;width:22vw!important;max-width:104px!important;height:auto!important;aspect-ratio:3/4;object-fit:cover;border-radius:16px;border:2px solid rgba(255,255,255,.4);z-index:4;cursor:pointer;touch-action:manipulation;background:#111}',
    '#andu-call-root #activeCallCard.pnc-hide #videoStage.pnc-swap #remoteVideo{bottom:calc(16px + env(safe-area-inset-bottom,0px))!important}',
    '#andu-call-root #activeCallCard.pnc-chat #videoStage.pnc-swap #remoteVideo{bottom:auto!important;top:calc(env(safe-area-inset-top,0px) + 52px)!important}',
    /* --- tombol sembunyikan --- */
    '#andu-call-root #pncHide{position:absolute;top:calc(env(safe-area-inset-top,0px) + 8px);right:10px;z-index:6;width:34px;height:34px;border-radius:50%;border:0;padding:0;display:none;place-items:center;color:#fff;background:rgba(0,0,0,.42);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);cursor:pointer}',
    '#andu-call-root .call-screen.pnc-video #pncHide{display:grid}',
    '#pncHide svg{width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}',
    '#andu-call-root .call-screen.ended #pncHide{display:none!important}',
    '#pncHide .on{display:none}#andu-call-root .call-screen.pnc-hide #pncHide .on{display:block}#andu-call-root .call-screen.pnc-hide #pncHide .off{display:none}',
    '#pncCtlChat .cbtn svg{fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}',
    '#pncCtlChat .cbtn .dot{display:none;position:absolute;top:7px;right:7px;width:10px;height:10px;border-radius:50%;background:#FF5E9C;border:2px solid #14202a}',
    '#pncCtlChat.unread .cbtn .dot{display:block}',

    /* --- tombol kunci layar + video kecil bisa digeser --- */
    '#andu-call-root #pncLock{position:absolute;top:calc(env(safe-area-inset-top,0px) + 8px);right:52px;z-index:6;width:34px;height:34px;border-radius:50%;border:0;padding:0;display:none;place-items:center;color:#fff;background:rgba(0,0,0,.42);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);cursor:pointer}',
    '#andu-call-root .call-screen.pnc-video #pncLock{display:grid}',
    '#pncLock svg{width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}',
    '#andu-call-root .call-screen.ended #pncLock{display:none!important}',
    '#andu-call-root #videoStage:not(.pnc-swap) #localVideo,#andu-call-root #videoStage.pnc-swap #remoteVideo{touch-action:none!important;-webkit-user-select:none;user-select:none}',
    '#andu-call-root #pncLockOv{position:absolute;inset:0;z-index:90;display:none;flex-direction:column;align-items:center;justify-content:flex-end;gap:10px;padding-bottom:calc(34px + env(safe-area-inset-bottom,0px));background:rgba(0,0,0,.001);touch-action:none;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none}',
    '#andu-call-root #pncLockOv.show{display:flex}',
    '#andu-call-root #pncLockOv .pl-top{position:absolute;top:calc(env(safe-area-inset-top,0px) + 12px);left:50%;transform:translateX(-50%);padding:6px 14px;border-radius:999px;background:rgba(0,0,0,.45);color:#fff;font-size:12px;font-weight:700;white-space:nowrap}',
    '#andu-call-root #pncLockOv .pl-hint{color:rgba(255,255,255,.8);font-size:12px;text-shadow:0 1px 3px rgba(0,0,0,.6)}',
    '#andu-call-root #pncUnlock{position:relative;overflow:hidden;padding:14px 26px;border-radius:999px;border:1px solid rgba(255,255,255,.3);background:rgba(20,28,34,.7);color:#fff;font-weight:700;font-size:14px}',
    '#andu-call-root #pncUnlock::after{content:"";position:absolute;left:0;top:0;bottom:0;width:0;background:rgba(255,255,255,.28)}',
    '#andu-call-root #pncUnlock.holding::after{width:100%;transition:width 1.2s linear}',
    /* --- panel chat --- */
    '#pnc-chat{position:fixed;left:0;right:0;bottom:0;z-index:99000;margin:0 auto;max-width:520px;height:50vh;height:50dvh;max-height:calc(100vh - 120px);max-height:calc(100dvh - 120px);display:none;flex-direction:column;border-radius:24px 24px 0 0;background:rgba(28,20,56,.93);backdrop-filter:blur(16px);-webkit-backdrop-filter:blur(16px);border:1px solid rgba(255,255,255,.13);border-bottom:0;box-shadow:0 -10px 34px rgba(0,0,0,.45);color:#FFF7FD;padding-bottom:env(safe-area-inset-bottom,0px)}',
    '#pnc-chat.on{display:flex;animation:pncUp .22s ease-out}@keyframes pncUp{from{transform:translateY(30px);opacity:0}}',
    '#pnc-chat .pnc-hd{display:flex;align-items:center;gap:10px;padding:9px 12px 7px;border-bottom:1px solid rgba(255,255,255,.08)}',
    '#pnc-chat .pnc-av{flex:none;width:30px;height:30px;border-radius:50%;display:grid;place-items:center;font-weight:800;font-size:13px;color:#fff;background:linear-gradient(145deg,#FF5E9C,#8B5CF6)}',
    '#pnc-chat .pnc-nm{flex:1;min-width:0;line-height:1.2}#pnc-chat .pnc-nm b{display:block;font-size:14px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}#pnc-chat .pnc-nm small{font-size:11px;opacity:.65}',
    '#pnc-chat .pnc-x{flex:none;width:32px;height:32px;border-radius:50%;border:0;background:rgba(255,255,255,.12);color:#fff;font-size:15px;cursor:pointer}',
    '#pnc-msgs{flex:1;min-height:0;overflow-y:auto;overscroll-behavior:contain;padding:10px 12px;display:flex;flex-direction:column;gap:8px;-webkit-overflow-scrolling:touch}',
    '#pnc-msgs .pnc-empty{margin:auto;font-size:13px;opacity:.6;text-align:center}',
    '#pnc-chat .chat-input-bar{padding:6px 10px 8px!important;margin:0;background:transparent!important;position:static!important;display:flex;gap:8px;align-items:flex-end}',
    '#pnc-chat .chat-input-bar .chat-textarea{min-height:40px;max-height:110px;padding:8px 14px!important;font-size:15px!important}',
    '#pnc-chat .chat-input-bar .btn-primary{min-height:40px;padding:0 16px}',
    '#pnc-attach-menu.hidden{display:none!important}',
    '#pnc-attach-menu.cute-menu:not(.hidden){display:grid!important;grid-template-columns:repeat(4,1fr);gap:4px;padding:8px!important;margin:0 8px 4px;border:1.5px solid var(--clay-border,rgba(139,92,246,.3));border-radius:20px;background:var(--clay-surface,rgba(49,35,89,.9));box-shadow:var(--clay-shadow,none);animation:cmSheet .22s ease-out}',
    '#pnc-attach-menu:not(.hidden)~.chat-input-bar>button:first-child{transform:rotate(135deg);background:linear-gradient(145deg,#fb7185,#f43f5e)!important}',
    '.pnc-in{display:block;width:100%;box-sizing:border-box;margin:0 0 10px;padding:11px 13px;border-radius:14px;border:1.5px solid rgba(139,92,246,.32);background:rgba(139,92,246,.1);color:inherit;font:inherit;font-size:15px;outline:0}',
    '.pnc-in:focus{border-color:var(--c-pink,#FF5E9C);box-shadow:0 0 0 3px rgba(255,94,156,.22)}'
  ].join('\n');
  document.head.appendChild(css);

  const L = (id, en) => { try { return (typeof currentLang !== 'undefined' && currentLang === 'en') ? en : id; } catch (e) { return id; } };

  /* ============================ STATE ============================ */
  let peer = '', open = false, seen = null, busy = false, last = '', stkArmed = false;
  let server = [], pending = [];

  /* ============================ PANEL CHAT ============================ */
  const panel = document.createElement('div'); panel.id = 'pnc-chat';
  panel.innerHTML =
    '<div class="pnc-hd"><span class="pnc-av" id="pnc-av">?</span><div class="pnc-nm"><b id="pnc-name">@</b><small>Chat selama panggilan</small></div><button type="button" class="pnc-x" id="pnc-close" aria-label="Tutup chat">✕</button></div>' +
    '<div id="pnc-msgs"></div>' +
    '<div id="pnc-attach-menu" class="hidden cute-menu att-grid">' +
      tile(0, '📸', 'Kamera', '#ffa0c0', '#ff5c93', '#c2185b', "pncPick('cam')") +
      tile(1, '🖼️', 'Foto', '#8ff0c8', '#19c3a0', '#0b7f68', "pncPick('image')") +
      tile(2, '🎞️', 'Video', '#fff08a', '#ffc400', '#b88700', "pncPick('video')") +
      tile(3, '📄', 'Dokumen', '#9fd8ff', '#3b8cff', '#1e4fb3', "pncPick('document')") +
      tile(4, '🎵', 'Audio', '#d2b8ff', '#8b5cf6', '#5b2fc0', "pncPick('audio')") +
      tile(5, '🪪', 'Kontak', '#aeb9ff', '#5b6cf0', '#3340b0', 'pncContact()') +
      tile(6, '👾', 'Stiker', '#fff08a', '#ffa94d', '#c2750a', 'pncSticker()') +
    '</div>' +
    '<input type="file" id="pnc-f-image" accept="image/*" class="hidden"/>' +
    '<input type="file" id="pnc-f-cam" accept="image/*" capture="environment" class="hidden"/>' +
    '<input type="file" id="pnc-f-video" accept="video/*" class="hidden"/>' +
    '<input type="file" id="pnc-f-document" accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.zip,.rar" class="hidden"/>' +
    '<input type="file" id="pnc-f-audio" accept="audio/*" class="hidden"/>' +
    '<div class="chat-input-bar flex gap-2 items-end">' +
      '<button type="button" id="pnc-plus" aria-label="Buka menu lampiran" title="Lampiran" class="flex items-center justify-center rounded-full flex-shrink-0" style="width:38px;height:38px;background:#F3F4F6;margin-bottom:2px"><span class="material-symbols-outlined text-lg">add</span></button>' +
      '<textarea id="pnc-input" class="chat-textarea" rows="1" enterkeyhint="send" maxlength="5000" placeholder="Tulis pesan..."></textarea>' +
      '<button type="button" id="pnc-send" class="btn-primary text-sm py-2.5 px-4 flex-shrink-0">Kirim</button>' +
    '</div>';
  function tile(n, emoji, label, a, b, d, fn) {
    return '<button type="button" class="att-tile" title="' + label + '" style="--n:' + n + ';--a:' + a + ';--b:' + b + ';--d:' + d + '" onclick="' + fn + '"><span class="o"><span>' + emoji + '</span></span><b>' + label + '</b></button>';
  }
  document.body.appendChild(panel);
  const msgsEl = $('pnc-msgs'), input = $('pnc-input'), menu = $('pnc-attach-menu');

  window.pncPick = (kind) => { menu.classList.add('hidden'); const f = $('pnc-f-' + kind); if (f) f.click(); };
  ['image', 'cam', 'video', 'document', 'audio'].forEach((k) => {
    $('pnc-f-' + k).addEventListener('change', (e) => {
      const f = e.target.files && e.target.files[0]; e.target.value = '';
      if (!f) return;
      const type = (k === 'cam') ? 'image' : k;
      if (typeof CHAT_MAX_FILE_BYTES !== 'undefined' && f.size > CHAT_MAX_FILE_BYTES) return toast('Ukuran file maksimal 25MB', 'error');
      sendFile(f, type, f.name || '');
    });
  });
  window.pncSticker = () => {
    menu.classList.add('hidden');
    if (typeof openStickerSheet !== 'function') return toast('Stiker belum tersedia', 'error');
    stkArmed = true; openStickerSheet('chat'); // sheet bawaan (z-index 120) tampil di atas layar panggilan
  };
  // saat stiker dipilih dari panel ini, kirim ke lawan bicara panggilan (bukan ke chat yang sedang terbuka)
  function hookSticker() {
    const orig = window.stickerSendFile;
    if (typeof orig !== 'function' || orig.__pnc) return;
    const w = async function (file, kind) {
      if (stkArmed && open && peer) {
        const ext = ((file.type || '').split('/')[1] || 'png').replace('jpeg', 'jpg').replace(/[^a-z0-9]/gi, '');
        const name = 'sticker_' + Date.now() + '.' + ext;
        if (file.size > 8 * 1024 * 1024) return toast('Stiker terlalu besar (maks 8MB)', 'error');
        return sendFile(new File([file], name, { type: file.type || 'image/png' }), 'image', name);
      }
      return orig.apply(this, arguments);
    };
    w.__pnc = 1; window.stickerSendFile = w;
  }
  hookSticker(); window.addEventListener('load', hookSticker);

  /* ---- kirim kontak: formulir kecil bertema ---- */
  window.pncContact = () => {
    menu.classList.add('hidden');
    if ($('pn-dlg')) return;
    const d = document.createElement('div'); d.id = 'pn-dlg'; d.dataset.kind = 'contact';
    d.innerHTML = '<div class="pn-card"><div class="pn-hd"><span class="pn-ic"><span class="material-symbols-outlined">badge</span></span><h3>Bagikan kontak</h3></div>' +
      '<input class="pnc-in" id="pnc-cn" placeholder="Nama kontak" maxlength="80"/><input class="pnc-in" id="pnc-cp" placeholder="Nomor telepon" inputmode="tel" maxlength="30"/>' +
      '<div class="pn-row">' + ((window.AndroidBridge && typeof window.AndroidBridge.pickChatContact === 'function') ? '<button type="button" class="pn-no" id="pnc-cpick">Pilih…</button>' : '') +
      '<button type="button" class="pn-no" id="pnc-cno">Batal</button><button type="button" class="pn-ok" id="pnc-cok">Kirim</button></div></div>';
    document.body.appendChild(d);
    const close = () => d.remove();
    $('pnc-cno').onclick = close;
    d.addEventListener('mousedown', (e) => { if (e.target === d) close(); });
    const pk = $('pnc-cpick'); if (pk) pk.onclick = () => { try { window.AndroidBridge.pickChatContact(); } catch (e) {} };
    $('pnc-cok').onclick = () => {
      const name = $('pnc-cn').value.trim(), phone = $('pnc-cp').value.trim();
      if (!name) return toast('Nama kontak wajib diisi', 'error');
      close(); sendRaw({ type: 'contact', content: JSON.stringify({ name, phone }) });
    };
    setTimeout(() => $('pnc-cn').focus(), 60);
  };
  const prevNative = window.onNativeContactPicked;
  window.onNativeContactPicked = function (name, phone) {
    const d = $('pn-dlg');
    if (d && d.dataset.kind === 'contact') { $('pnc-cn').value = name || ''; $('pnc-cp').value = phone || ''; return; }
    return typeof prevNative === 'function' ? prevNative.apply(this, arguments) : undefined;
  };

  /* ---- render: pakai renderer gelembung asli aplikasi ---- */
  function bubble(m) {
    const me = m.fromUsername === currentUser.username, type = m.type || 'text';
    const media = ['image', 'video', 'document', 'audio', 'voice', 'contact'].includes(type);
    const cls = (media ? ' media' : '') + ((typeof isStickerMsg === 'function' && isStickerMsg(m)) ? ' sticker' : '');
    let body = '';
    try { body = typeof chatBubbleContent === 'function' ? chatBubbleContent(m) : esc(m.content); } catch (e) { body = esc(m.content || '📎 ' + (m.fileName || 'Lampiran')); }
    let tm = ''; try { tm = formatDateTime(m.createdAt); } catch (e) {}
    let st = ''; try { st = (me && typeof chatStatusHtml === 'function') ? chatStatusHtml(m) : ''; } catch (e) {}
    const who = me ? 'me' : 'them';
    return '<div class="chat-bubble-row ' + who + '"><div class="chat-bubble-wrap"><div class="chat-bubble ' + who + cls + '">' + body + '</div>' +
      '<div class="chat-bubble-time ' + who + '"><span>' + tm + '</span>' + st + '</div></div></div>';
  }
  function render(forceBottom) {
    const ids = new Set(server.map((m) => String(m.id)));
    pending = pending.filter((p) => !ids.has(String(p.id)));
    const all = server.concat(pending);
    const near = msgsEl.scrollHeight - msgsEl.scrollTop - msgsEl.clientHeight < 90;
    const html = all.length ? all.map(bubble).join('') : '<div class="pnc-empty">Belum ada pesan. Tulis sesuatu 👋</div>';
    if (typeof attSetMessagesHtml === 'function') attSetMessagesHtml(msgsEl, html); else msgsEl.innerHTML = html;
    if (forceBottom || near) msgsEl.scrollTop = msgsEl.scrollHeight;
  }

  /* ---- muat pesan ---- */
  async function load(forceBottom) {
    if (busy || !peer || !currentUser) return;
    busy = true;
    try {
      const who = peer;
      const res = await apiCall('getConversation', { username: currentUser.username, otherUsername: who, offset: 0, limit: 40 });
      if (who !== peer || !res || res.success === false) return;
      const msgs = res.messages || [];
      const incoming = msgs.filter((m) => m.fromUsername === who);
      const newest = incoming.length ? String(incoming[incoming.length - 1].id) : '';
      if (seen === null) seen = newest;
      if (!open) { setUnread(newest !== seen); return; }
      if (newest !== seen) apiCall('markConversationRead', { username: currentUser.username, otherUsername: who }).catch(() => {});
      seen = newest; setUnread(false);
      const sig = msgs.map((m) => m.id + '|' + (m.content || '') + '|' + (m.status || '') + (m.read ? 'r' : '')).join(',');
      server = msgs;
      if (sig !== last || forceBottom) { last = sig; render(forceBottom); } else render(false);
    } catch (e) { /* coba lagi pada putaran berikutnya */ }
    finally { busy = false; }
  }

  /* ---- kirim ---- */
  function newTemp(extra) {
    return Object.assign({ id: 'temp_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7), fromUsername: currentUser.username, toUsername: peer,
      content: '', type: 'text', createdAt: new Date().toISOString(), read: false, status: 'pending' }, extra);
  }
  async function sendRaw(fields) {
    if (!peer) return;
    const to = peer, tmp = newTemp(fields); pending.push(tmp); render(true);
    try {
      const res = await apiCall('sendMessage', Object.assign({ fromUsername: currentUser.username, toUsername: to }, fields));
      if (!res.success) throw new Error(res.message || 'gagal');
      tmp.id = res.messageId; tmp.createdAt = res.createdAt || tmp.createdAt; tmp.status = 'sent';
    } catch (e) { tmp.status = 'failed'; toast((e && e.message) || 'Pesan gagal dikirim', 'error'); }
    render(false); load(false);
  }
  async function sendFile(file, type, name) {
    if (!peer) return;
    const to = peer;
    let local = ''; try { local = URL.createObjectURL(file); } catch (e) {}
    const tmp = newTemp({ type, fileUrl: local, fileName: name || file.name || '', fileSize: file.size });
    pending.push(tmp); render(true);
    try {
      if (window.pnmPrepare) { const r = await window.pnmPrepare(file, type, name); file = r.file; name = r.name || name; }
      const base64Data = await fileToBase64(file);
      const up = await apiPostJson('uploadChatFile', { username: currentUser.username, base64Data, fileName: name || file.name || ('file_' + Date.now()), mimeType: file.type || '' });
      if (!up.success) throw new Error((typeof translateServerMsg === 'function' ? translateServerMsg(up.message) : up.message) || 'Gagal mengunggah file');
      const res = await apiCall('sendMessage', { fromUsername: currentUser.username, toUsername: to, type, fileUrl: up.directUrl || up.viewUrl, fileName: up.fileName || '', mimeType: up.mimeType || '', duration: '' });
      if (!res.success) throw new Error(res.message || 'Pesan gagal dikirim');
      tmp.id = res.messageId; tmp.createdAt = res.createdAt || tmp.createdAt; tmp.status = 'sent';
    } catch (e) { tmp.status = 'failed'; toast('Gagal mengirim file: ' + ((e && e.message) || 'koneksi bermasalah'), 'error'); }
    render(false); load(false);
  }
  function sendText() {
    const text = input.value.trim(); if (!text) return;
    input.value = ''; input.style.height = ''; sendRaw({ content: text }); input.focus();
  }
  $('pnc-send').onclick = sendText;
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); sendText(); } });
  input.addEventListener('input', () => { input.style.height = 'auto'; input.style.height = Math.min(input.scrollHeight, 110) + 'px'; });
  $('pnc-plus').onclick = () => menu.classList.toggle('hidden');

  /* ---- buka / tutup ---- */
  function setOpen(v) {
    open = !!v; panel.classList.toggle('on', open);
    const c = card(); if (c) c.classList.toggle('pnc-chat', open);
    document.body.classList.toggle('pnc-on', open);
    menu.classList.add('hidden');
    if (!open) { stkArmed = false; return; }
    last = ''; setUnread(false);
    $('pnc-name').textContent = '@' + peer; $('pnc-av').textContent = (peer[0] || '?').toUpperCase();
    apiCall('markConversationRead', { username: currentUser.username, otherUsername: peer }).catch(() => {});
    render(true); load(true);
  }
  $('pnc-close').onclick = () => setOpen(false);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && open && !document.getElementById('img-viewer') && !document.getElementById('vid-viewer') && !$('pn-dlg')) setOpen(false); });

  /* ============================ UI PANGGILAN ============================ */
  let ctlChat = null;
  function setUnread(v) { if (ctlChat) ctlChat.classList.toggle('unread', !!v); }
  function setupCallUi() {
    const c = card(), bar = $('csPanel');
    if (!c || !bar || $('pncCtlChat')) return !!$('pncCtlChat');
    // tombol Chat di barisan tombol panggilan (sebelum "Akhiri")
    ctlChat = document.createElement('div'); ctlChat.className = 'cs-ctl'; ctlChat.id = 'pncCtlChat';
    ctlChat.innerHTML = '<button type="button" class="cbtn dark" aria-label="Chat"><svg class="ic" viewBox="0 0 24 24"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/></svg><i class="dot"></i></button><span>Chat</span>';
    bar.insertBefore(ctlChat, bar.lastElementChild);
    ctlChat.querySelector('button').onclick = () => { if (!peer) return toast('Chat belum tersedia', 'info'); setOpen(!open); };
    // tombol sembunyikan tombol
    const hb = document.createElement('button'); hb.type = 'button'; hb.id = 'pncHide'; hb.setAttribute('aria-label', 'Sembunyikan tombol'); hb.title = 'Sembunyikan / tampilkan tombol';
    hb.innerHTML = '<svg class="off" viewBox="0 0 24 24"><path d="M3 3l18 18"/><path d="M10.6 6.1A10.9 10.9 0 0 1 12 6c6 0 9.5 6 9.5 6a17 17 0 0 1-3.2 3.9M6.6 6.6A16.6 16.6 0 0 0 2.5 12S6 18 12 18a9.7 9.7 0 0 0 4.2-1"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>' +
      '<svg class="on" viewBox="0 0 24 24"><path d="M2.5 12S6 6 12 6s9.5 6 9.5 6-3.5 6-9.5 6S2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/></svg>';
    hb.onclick = () => toggleControls();
    c.appendChild(hb);
    // tombol kunci layar (di samping tombol sembunyikan)
    const lk = document.createElement('button'); lk.type = 'button'; lk.id = 'pncLock';
    lk.innerHTML = '<svg viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>';
    lk.onclick = () => setLock(true);
    c.appendChild(lk);
    const ov = document.createElement('div'); ov.id = 'pncLockOv'; ov.setAttribute('oncontextmenu', 'return false');
    ov.innerHTML = '<div class="pl-top"></div><div class="pl-hint"></div><button type="button" id="pncUnlock"></button>';
    c.appendChild(ov);
    (function () {
      const b = ov.querySelector('#pncUnlock'); let tm = null;
      const stop = () => { clearTimeout(tm); tm = null; b.classList.remove('holding'); };
      b.addEventListener('pointerdown', (e) => { e.preventDefault(); stop(); b.classList.add('holding'); tm = setTimeout(() => { stop(); setLock(false); }, 1200); });
      ['pointerup', 'pointercancel', 'pointerleave'].forEach((n) => b.addEventListener(n, stop));
    })();
    lockText();
    // ketuk video kecil -> tukar; ketuk video utama saat tombol tersembunyi -> tampilkan lagi
    c.addEventListener('click', (e) => {
      if (Date.now() < suppressUntil) return;   // klik setelah menggeser video kecil
      const t = e.target, stage = $('videoStage'); if (!stage) return;
      const swapped = stage.classList.contains('pnc-swap');
      const pip = swapped ? 'remoteVideo' : 'localVideo', main = swapped ? 'localVideo' : 'remoteVideo';
      if (t.id === pip) { stage.classList.toggle('pnc-swap'); applyPip(); return; }
      if (t.id === main && c.classList.contains('pnc-hide')) toggleControls(false);
    });
    // video kecil: tahan lalu geser ke mana saja (atas/bawah/kiri/kanan)
    c.addEventListener('pointerdown', (e) => {
      const p = pipEls(); if (!p || !p.pip || e.target !== p.pip || c.classList.contains('pnc-locked')) return;
      const op = p.pip.offsetParent; if (!op) return;
      const r = p.pip.getBoundingClientRect();
      drag = { id: e.pointerId, sx: e.clientX, sy: e.clientY, ox: e.clientX - r.left, oy: e.clientY - r.top, moved: false, el: p.pip, op };
    }, true);
    c.addEventListener('pointermove', (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      if (!drag.moved) {
        if (Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < 8) return;
        drag.moved = true; try { drag.el.setPointerCapture(e.pointerId); } catch (x) {}
      }
      const b = drag.op.getBoundingClientRect(), w = drag.el.offsetWidth, h = drag.el.offsetHeight;
      const mx = Math.max(1, b.width - w), my = Math.max(1, b.height - h);
      const l = Math.min(mx, Math.max(0, e.clientX - b.left - drag.ox)), t = Math.min(my, Math.max(0, e.clientY - b.top - drag.oy));
      pipPos = { fx: l / mx, fy: t / my }; applyPip(); e.preventDefault();
    }, true);
    const endDrag = (e) => { if (!drag || e.pointerId !== drag.id) return; if (drag.moved) suppressUntil = Date.now() + 350; drag = null; };
    c.addEventListener('pointerup', endDrag, true); c.addEventListener('pointercancel', endDrag, true);
    window.addEventListener('resize', applyPip);
    // tandai mode video pada kartu panggilan
    const st = $('videoStage');
    const sync = () => { c.classList.toggle('pnc-video', !!(st && st.classList.contains('show'))); };
    if (st) { new MutationObserver(sync).observe(st, { attributes: true, attributeFilter: ['class'] }); sync(); }
    return true;
  }
  /* ---- kunci layar ---- */
  function lockText() {
    const ov = $('pncLockOv'); if (!ov) return;
    ov.querySelector('.pl-top').textContent = L('🔒 Layar terkunci', '🔒 Screen locked');
    ov.querySelector('.pl-hint').textContent = L('Layar tidak bisa disentuh', 'Touch is disabled');
    $('pncUnlock').textContent = L('Tahan untuk membuka kunci', 'Hold to unlock');
    const lk = $('pncLock'); if (lk) { lk.setAttribute('aria-label', L('Kunci layar', 'Lock screen')); lk.title = L('Kunci layar', 'Lock screen'); }
  }
  function setLock(on) {
    const c = card(), ov = $('pncLockOv'); if (!c || !ov) return;
    if (on) { lockText(); try { setOpen(false); } catch (e) {} }
    ov.classList.toggle('show', !!on); c.classList.toggle('pnc-locked', !!on);
    try { if (window.AndroidBridge && AndroidBridge.callLock) AndroidBridge.callLock(!!on); } catch (e) {}
  }
  /* ---- video kecil yang bisa digeser ---- */
  let pipPos = null, drag = null, suppressUntil = 0;
  function pipEls() {
    const st = $('videoStage'); if (!st) return null;
    const sw = st.classList.contains('pnc-swap');
    return { st, pip: $(sw ? 'remoteVideo' : 'localVideo'), main: $(sw ? 'localVideo' : 'remoteVideo') };
  }
  function applyPip() {
    const p = pipEls(); if (!p) return;
    const P = ['left', 'top', 'right', 'bottom', 'z-index'];
    if (p.main) P.forEach((k) => p.main.style.removeProperty(k));
    if (!p.pip) return;
    if (!pipPos) { P.forEach((k) => p.pip.style.removeProperty(k)); return; }
    const op = p.pip.offsetParent; if (!op) return;
    const mx = Math.max(0, op.clientWidth - p.pip.offsetWidth), my = Math.max(0, op.clientHeight - p.pip.offsetHeight);
    const set = (k, v) => p.pip.style.setProperty(k, v, 'important');
    set('left', Math.round(pipPos.fx * mx) + 'px'); set('top', Math.round(pipPos.fy * my) + 'px');
    set('right', 'auto'); set('bottom', 'auto'); set('z-index', '5');
  }
  function toggleControls(force) {
    const c = card(); if (!c) return;
    const on = (typeof force === 'boolean') ? force : !c.classList.contains('pnc-hide');
    c.classList.toggle('pnc-hide', on);
    const hb = $('pncHide'); if (hb) hb.setAttribute('aria-label', on ? 'Tampilkan tombol' : 'Sembunyikan tombol');
  }
  function resetCallUi() {
    const c = card(); if (c) c.classList.remove('pnc-hide', 'pnc-chat');
    const st = $('videoStage'); if (st) st.classList.remove('pnc-swap');
    setLock(false); pipPos = null; drag = null; applyPip();
    ['localVideo', 'remoteVideo'].forEach((id) => { const v = $(id); if (v) ['left', 'top', 'right', 'bottom', 'z-index'].forEach((k) => v.style.removeProperty(k)); });
  }

  /* ============================ SIKLUS PANGGILAN ============================ */
  const ready = () => setupCallUi();
  if (document.readyState !== 'loading') ready(); else document.addEventListener('DOMContentLoaded', ready);
  setInterval(() => {
    if (!$('pncCtlChat')) ready();
    const c = info(), active = ['calling', 'connecting', 'connected'].includes(c.state);
    const next = active ? String(c.peer || '').replace(/^@/, '').trim().toLowerCase() : '';
    if (next !== peer) {
      const wasActive = !!peer;
      peer = next; seen = null; last = ''; server = []; pending = []; input.value = ''; msgsEl.replaceChildren(); msgsEl._attHtml = '';
      setOpen(false); setUnread(false);
      if (wasActive || !peer) resetCallUi();
    }
  }, 700);
  setInterval(() => { if (peer && !document.hidden) load(false); }, 3500);
})();
