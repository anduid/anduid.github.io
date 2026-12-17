/* =====================================================================
   WA-style upgrade — menu ⋮, balas / reaksi / teruskan, laman Telepon
   Memakai backend Code.gs apa adanya: sendMessage / sendGroupMessage
   (replyToId, replyToContent, replyToName), toggleMessageReaction,
   getConversations, getGroups, searchUsers, listOrang, mintaKontak, jawabKontak.
   ===================================================================== */
(function () {
  'use strict';
  if (window.__waUpgrade) return; window.__waUpgrade = true;

  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const meUser = () => (typeof currentUser !== 'undefined' && currentUser) ? currentUser : null;
  const isTemp = m => String(m && m.id).indexOf('temp_') === 0;
  const toast = (msg, type) => { try { showToast(msg, type || 'success'); } catch (e) {} };
  const _api = window.apiCall;                 // apiCall asli (tanpa injeksi balasan)
  const QUICK = ['👍', '❤️', '😂', '😮', '😢', '🙏'];

  /* ------------------------------------------------------------------ */
  /* 1) MENU ⋮                                                          */
  /* ------------------------------------------------------------------ */
  window.waToggleMenu = function (e) {
    if (e) e.stopPropagation();
    $('wa-menu').classList.contains('open') ? waCloseMenu() : waOpenMenu();
  };
  function waOpenMenu() {
    const u = meUser();
    if (u) {
      try { $('wa-mh-av').src = resolveAvatarUrl(u); } catch (e) {}
      $('wa-mh-name').textContent = u.name || u.username;
      $('wa-mh-user').textContent = '@' + u.username;
    }
    const adm = $('nav-admin-side');
    $('wa-mi-admin').style.display = (adm && adm.style.display && adm.style.display !== 'none') ? 'flex' : 'none';
    const src = $('p2p-badge-side'), mb = $('wa-mb-p2p');
    if (src && mb) { mb.textContent = src.textContent; mb.classList.toggle('hidden', src.classList.contains('hidden') || !String(src.textContent).trim() || src.textContent.trim() === '0'); }
    $('wa-menu').classList.add('open'); $('wa-menu-back').classList.add('open');
    $('wa-menu-btn').setAttribute('aria-expanded', 'true');
  }
  window.waCloseMenu = function () {
    $('wa-menu').classList.remove('open'); $('wa-menu-back').classList.remove('open');
    const b = $('wa-menu-btn'); if (b) b.setAttribute('aria-expanded', 'false');
  };
  window.waGo = function (tab) {
    waCloseMenu();
    if (tab === 'profile') { goToOwnProfile(); return; }
    switchTab(tab);
  };
  window.waMusic = function () { waCloseMenu(); try { PN.power(); } catch (e) {} };
  document.addEventListener('keydown', e => { if (e.key === 'Escape') { waCloseMenu(); waClosePop(); waFwdClose(); } });

  /* tab aktif di bar bawah */
  function syncNav() {
    let cur = '';
    ['chat', 'telepon'].forEach(t => { const el = $('tab-' + t); if (el && !el.classList.contains('hidden')) cur = t; });
    ['chat', 'telepon'].forEach(t => { const b = $('mnav-' + t); if (b) b.classList.toggle('wa-on', t === cur); });
  }
  const _switchTab = window.switchTab;
  window.switchTab = function (tab) {
    const r = _switchTab.apply(this, arguments);
    waCloseMenu(); syncNav();
    return r;
  };
  setTimeout(syncNav, 600);
  setInterval(syncNav, 3000);

  /* ------------------------------------------------------------------ */
  /* 2) BALAS · REAKSI · TERUSKAN                                        */
  /* ------------------------------------------------------------------ */
  function parseReacts(m) {
    try { const a = JSON.parse(m.reactionsJson || '[]'); return Array.isArray(a) ? a.filter(r => r && r.emoji) : []; } catch (e) { return []; }
  }
  function preview(m) {
    const t = m.type || 'text';
    try { if (isStickerMsg(m)) return '🏷️ Stiker'; if (isLocMsg(m)) return '📍 Lokasi'; } catch (e) {}
    const map = { image: '📷 Foto', video: '🎥 Video', document: '📄 ' + (m.fileName || 'Dokumen'), audio: '🎵 Audio', voice: '🎤 Pesan suara', contact: '👤 ' + (m.contactName || 'Kontak') };
    if (t !== 'text') return map[t] || '';
    let s = m.content || '';
    try { if (typeof chatPreviewText === 'function') s = chatPreviewText(s); } catch (e) {}
    return String(s).replace(/\s+/g, ' ').trim();
  }

  /* dipanggil dari template render pesan (lihat patch) */
  window.waReplyQuote = function (m) {
    if (!m.replyToId && !m.replyToContent) return '';
    let name = m.replyToName || '';
    const u = meUser(); if (u && name && name === u.name) name = 'Kamu';
    return '<div class="wa-quote" data-qid="' + esc(m.replyToId || '') + '"><b>' + esc(name || 'Pesan') + '</b><span>' + esc(m.replyToContent || '') + '</span></div>';
  };
  window.waAfterBubble = function (m) {
    if (isTemp(m) || m.status === 'failed') return '';
    const rs = parseReacts(m);
    let h = '<button type="button" class="wa-more" data-mid="' + esc(m.id) + '" aria-label="Aksi pesan"><span class="material-symbols-outlined">expand_more</span></button>';
    if (rs.length) {
      const u = meUser(), map = new Map();
      rs.forEach(r => { const o = map.get(r.emoji) || { n: 0, mine: false }; o.n++; if (u && r.username === u.username) o.mine = true; map.set(r.emoji, o); });
      h += '<div class="wa-reacts">';
      map.forEach((o, e) => { h += '<button type="button" class="wa-react' + (o.mine ? ' mine' : '') + '" data-mid="' + esc(m.id) + '" data-emoji="' + esc(e) + '">' + esc(e) + (o.n > 1 ? '<small>' + o.n + '</small>' : '') + '</button>'; });
      h += '</div>';
    }
    return h;
  };
  window.waSyncReactions = function (arr, latest) {
    let ch = false; const by = {};
    latest.forEach(x => { by[x.id] = x; });
    arr.forEach(m => { const f = by[m.id]; if (f && (f.reactionsJson || '') !== (m.reactionsJson || '')) { m.reactionsJson = f.reactionsJson || ''; ch = true; } });
    return ch;
  };

  const rerender = inGroup => { try { inGroup ? renderGroupMessages() : renderChatMessages(); } catch (e) {} };
  const listOf = inGroup => inGroup ? groupMessages : chatMessages;
  function findByRow(row) {
    const inGroup = !!row.closest('#group-messages');
    const m = listOf(inGroup).find(x => String(x.id) === String(row.dataset.mid));
    return { m, inGroup };
  }

  /* --- reaksi --- */
  async function toggleReact(mid, emoji, inGroup) {
    const u = meUser(); if (!u) return;
    const m = listOf(inGroup).find(x => String(x.id) === String(mid));
    if (!m || isTemp(m)) return;
    const before = m.reactionsJson || '';
    let rs = parseReacts(m);
    const mine = rs.find(r => r.username === u.username);
    rs = rs.filter(r => r.username !== u.username);
    if (!(mine && mine.emoji === emoji)) rs.push({ username: u.username, emoji });
    m.reactionsJson = JSON.stringify(rs); rerender(inGroup);
    try {
      const p = { messageId: m.id, username: u.username, emoji };
      if (inGroup) p.groupId = activeGroupId;
      const res = await _api('toggleMessageReaction', p);
      if (res && res.success) m.reactionsJson = JSON.stringify(res.reactions || []);
      else throw new Error((res && res.message) || 'gagal');
    } catch (e) { m.reactionsJson = before; toast('Reaksi gagal dikirim', 'error'); }
    rerender(inGroup);
  }

  /* --- balas --- */
  let waReply = null;
  function ensureBar(inGroup) {
    const id = inGroup ? 'wa-rb-group' : 'wa-rb-chat';
    let bar = $(id); if (bar) return bar;
    const host = document.querySelector((inGroup ? '#group-thread-view' : '#chat-thread-view') + ' .chat-input-bar');
    if (!host) return null;
    bar = document.createElement('div'); bar.id = id; bar.className = 'wa-replybar';
    bar.innerHTML = '<div class="wa-rb-body"><b></b><span></span></div><button type="button" class="wa-rb-x" aria-label="Batal membalas"><span class="material-symbols-outlined" style="font-size:18px">close</span></button>';
    bar.querySelector('.wa-rb-x').onclick = clearReply;
    host.insertBefore(bar, host.firstChild);
    return bar;
  }
  function startReply(m, inGroup) {
    const u = meUser(); if (!u || isTemp(m)) return;
    const name = m.fromUsername === u.username ? (u.name || u.username) : (inGroup ? (m.fromName || m.fromUsername) : (activeChatName || m.fromUsername));
    clearReply();
    waReply = { id: m.id, name, content: preview(m).slice(0, 150), kind: inGroup ? 'group' : 'user', key: inGroup ? activeGroupId : activeChatUsername };
    const bar = ensureBar(inGroup); if (!bar) { waReply = null; return; }
    bar.querySelector('b').textContent = m.fromUsername === u.username ? 'Kamu' : name;
    bar.querySelector('span').textContent = waReply.content || '…';
    bar.classList.add('show');
    const view = $(inGroup ? 'group-thread-view' : 'chat-thread-view'); if (view) view.classList.add('wa-reply-on');
    const inp = $(inGroup ? 'group-input' : 'chat-input'); if (inp) { try { inp.focus(); } catch (e) {} }
    try { scrollThreadToBottom(inGroup ? 'group' : 'chat'); } catch (e) {}
  }
  function clearReply() {
    waReply = null;
    ['wa-rb-chat', 'wa-rb-group'].forEach(id => { const b = $(id); if (b) b.classList.remove('show'); });
    ['chat-thread-view', 'group-thread-view'].forEach(id => { const v = $(id); if (v) v.classList.remove('wa-reply-on'); });
  }
  ['openChatThread', 'openGroupThread', 'openChatList', 'backToChatList'].forEach(fn => {
    const orig = window[fn]; if (typeof orig !== 'function') return;
    window[fn] = function () { clearReply(); return orig.apply(this, arguments); };
  });

  /* sisipkan data balasan ke setiap sendMessage / sendGroupMessage */
  window.apiCall = async function (action, data, opts) {
    data = data || {};
    if (waReply && !data.replyToId && (action === 'sendMessage' || action === 'sendGroupMessage')) {
      const grp = action === 'sendGroupMessage';
      const ok = grp ? (waReply.kind === 'group' && String(data.groupId) === String(waReply.key))
                     : (waReply.kind === 'user' && data.toUsername === waReply.key);
      if (ok) {
        const r = waReply;
        data = Object.assign({}, data, { replyToId: r.id, replyToContent: r.content, replyToName: r.name });
        try { // tampilkan kutipan langsung di pesan sementara
          const arr = grp ? groupMessages : chatMessages;
          for (let i = arr.length - 1; i >= 0; i--) {
            if (isTemp(arr[i]) && arr[i].status === 'pending' && !arr[i].replyToId) {
              arr[i].replyToId = r.id; arr[i].replyToContent = r.content; arr[i].replyToName = r.name; rerender(grp); break;
            }
          }
        } catch (e) {}
        clearReply();
      }
    }
    return _api(action, data, opts);
  };

  function jumpTo(id) {
    const cont = document.querySelector('#chat-thread-view:not(.hidden) #chat-messages, #group-thread-view:not(.hidden) #group-messages');
    let el = null;
    if (cont && id) { try { el = cont.querySelector('[data-mid="' + String(id).replace(/"/g, '\\"') + '"]'); } catch (e) {} }
    if (!el) { toast('Pesan asli belum dimuat', 'error'); return; }
    el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    el.classList.add('wa-flash'); setTimeout(() => el.classList.remove('wa-flash'), 1300);
  }

  /* --- popover aksi pesan --- */
  let popCtx = null;
  window.waClosePop = function () {
    const p = $('wa-pop'); if (p) p.classList.remove('open');
    const b = $('wa-pop-back'); if (b) b.classList.remove('open');
    if (popCtx && popCtx.row) popCtx.row.classList.remove('wa-sel');
    popCtx = null;
  };
  function openPop(row) {
    const f = findByRow(row), m = f.m, u = meUser();
    if (!m || !u || isTemp(m) || m.status === 'failed') return;
    if (popCtx && popCtx.row === row) return;
    waClosePop();
    popCtx = { m, inGroup: f.inGroup, row };
    row.classList.add('wa-sel');
    const mine = parseReacts(m).find(r => r.username === u.username);
    const t = m.type || 'text';
    let canCopy = t === 'text'; try { if (isLocMsg(m)) canCopy = false; } catch (e) {}
    let h = '<div class="wa-emos">' + QUICK.map(e => '<button type="button" data-e="' + e + '" class="' + (mine && mine.emoji === e ? 'on' : '') + '" aria-label="Reaksi ' + e + '">' + e + '</button>').join('')
      + '<button type="button" class="wa-plus" data-more="1" aria-label="Emoji lain"><span class="material-symbols-outlined">add</span></button></div>';
    h += '<div class="wa-acts">'
      + '<button type="button" class="wa-mi" data-a="reply"><span class="material-symbols-outlined">reply</span><span>Balas</span></button>'
      + '<button type="button" class="wa-mi" data-a="fwd"><span class="material-symbols-outlined">forward</span><span>Teruskan</span></button>'
      + (canCopy ? '<button type="button" class="wa-mi" data-a="copy"><span class="material-symbols-outlined">content_copy</span><span>Salin</span></button>' : '')
      + '</div>';
    const pop = $('wa-pop'); pop.innerHTML = h;
    pop.style.visibility = 'hidden'; pop.classList.add('open'); $('wa-pop-back').classList.add('open');
    const bub = row.querySelector('.chat-bubble') || row, r = bub.getBoundingClientRect();
    const vw = window.innerWidth, vh = window.innerHeight, w = pop.offsetWidth, ph = pop.offsetHeight;
    let top = r.top - ph - 8; if (top < 64) top = r.bottom + 8;
    top = Math.max(60, Math.min(top, vh - ph - 12));
    let left = row.classList.contains('me') ? r.right - w : r.left;
    left = Math.max(12, Math.min(left, vw - w - 12));
    pop.style.top = top + 'px'; pop.style.left = left + 'px'; pop.style.visibility = '';
  }
  $('wa-pop').addEventListener('click', e => {
    const c = popCtx; if (!c) return;
    const eb = e.target.closest('[data-e]'), more = e.target.closest('[data-more]'), act = e.target.closest('[data-a]');
    if (eb) { const em = eb.dataset.e; waClosePop(); toggleReact(c.m.id, em, c.inGroup); }
    else if (more) {
      waClosePop();
      if (typeof window.openEmojiPickerFor === 'function') window.openEmojiPickerFor(em => toggleReact(c.m.id, em, c.inGroup));
    } else if (act) {
      const a = act.dataset.a; waClosePop();
      if (a === 'reply') startReply(c.m, c.inGroup);
      else if (a === 'fwd') openForward(c.m);
      else if (a === 'copy') copyText(c.m.content || '');
    }
  });
  function copyText(txt) {
    const done = () => toast('Pesan disalin');
    if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(txt).then(done, () => fb()); } else fb();
    function fb() { const ta = document.createElement('textarea'); ta.value = txt; ta.style.position = 'fixed'; ta.style.opacity = '0'; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); done(); } catch (e) {} ta.remove(); }
  }

  /* --- gestur: tekan lama / klik kanan / geser kanan untuk balas --- */
  function bindThread(cont) {
    if (!cont || cont._waBound) return; cont._waBound = true;
    const inGroup = cont.id === 'group-messages';
    let timer = 0, sx = 0, sy = 0, dx = 0, row = null, swiping = false, suppressUntil = 0;
    const wrapOf = r => r && r.querySelector('.chat-bubble-wrap');
    cont.addEventListener('touchstart', e => {
      row = e.touches.length === 1 ? e.target.closest('.chat-bubble-row') : null;
      clearTimeout(timer); swiping = false; dx = 0;
      if (!row) return;
      sx = e.touches[0].clientX; sy = e.touches[0].clientY;
      const r0 = row;
      timer = setTimeout(() => { suppressUntil = Date.now() + 700; try { navigator.vibrate && navigator.vibrate(12); } catch (x) {} openPop(r0); }, 420);
    }, { passive: true });
    cont.addEventListener('touchmove', e => {
      if (!row) return;
      const t = e.touches[0]; dx = t.clientX - sx; const dy = t.clientY - sy;
      if (Math.abs(dx) > 8 || Math.abs(dy) > 8) clearTimeout(timer);
      if (!swiping && dx > 14 && Math.abs(dx) > Math.abs(dy) * 1.6 && !e.target.closest('audio,video,input,textarea')) swiping = true;
      if (swiping) { const w = wrapOf(row); if (w) { w.style.transition = 'none'; w.style.transform = 'translateX(' + Math.min(dx, 72) + 'px)'; } }
    }, { passive: true });
    const end = () => {
      clearTimeout(timer);
      if (row && swiping) {
        const w = wrapOf(row); if (w) { w.style.transition = 'transform .18s'; w.style.transform = ''; }
        if (dx >= 60) { const f = findByRow(row); if (f.m) startReply(f.m, inGroup); }
      }
      row = null; swiping = false;
    };
    cont.addEventListener('touchend', end); cont.addEventListener('touchcancel', end);
    cont.addEventListener('contextmenu', e => { const r = e.target.closest('.chat-bubble-row'); if (!r) return; e.preventDefault(); suppressUntil = Date.now() + 500; openPop(r); });
    cont.addEventListener('click', e => {
      if (Date.now() < suppressUntil) { e.stopPropagation(); e.preventDefault(); return; }
      const chip = e.target.closest('.wa-react'); if (chip) { e.stopPropagation(); toggleReact(chip.dataset.mid, chip.dataset.emoji, inGroup); return; }
      const q = e.target.closest('.wa-quote'); if (q) { e.stopPropagation(); jumpTo(q.dataset.qid); return; }
      const mo = e.target.closest('.wa-more'); if (mo) { e.stopPropagation(); const r = mo.closest('.chat-bubble-row'); if (r) openPop(r); }
    }, true);
  }
  bindThread($('chat-messages')); bindThread($('group-messages'));

  /* --- teruskan --- */
  let fwdMsg = null, fwdSel = new Set(), fwdItems = [];
  async function openForward(m) {
    if (/^viewonce_/i.test(m.fileName || '')) { toast('Foto sekali lihat tidak bisa diteruskan', 'error'); return; }
    fwdMsg = m; fwdSel = new Set(); fwdItems = [];
    $('wa-fwd-q').textContent = preview(m) || 'Pesan';
    $('wa-fwd-search').value = '';
    $('wa-fwd-list').innerHTML = '<div class="wa-empty">Memuat daftar chat…</div>';
    $('wa-fwd').classList.add('open'); fwdCount();
    const u = meUser();
    try {
      const [c, g] = await Promise.all([
        _api('getConversations', { username: u.username }),
        _api('getGroups', { username: u.username }).catch(() => ({ groups: [] }))
      ]);
      fwdItems = (c.conversations || []).map(x => ({ kind: 'user', key: x.username, name: x.name || x.username, avatarUrl: x.avatarUrl, lastAt: x.lastAt }))
        .concat((g.groups || []).map(x => ({ kind: 'group', key: x.id, name: x.name, lastAt: x.lastAt })))
        .sort((a, b) => new Date(b.lastAt || 0) - new Date(a.lastAt || 0));
    } catch (e) { $('wa-fwd-list').innerHTML = '<div class="wa-empty">Daftar chat gagal dimuat. Tutup lalu coba lagi.</div>'; return; }
    waFwdRender();
  }
  window.waFwdRender = function () {
    const q = ($('wa-fwd-search').value || '').trim().toLowerCase();
    const list = fwdItems.filter(i => !q || String(i.name).toLowerCase().includes(q) || String(i.key).toLowerCase().includes(q));
    if (!list.length) { $('wa-fwd-list').innerHTML = '<div class="wa-empty">' + (fwdItems.length ? 'Tidak ada yang cocok.' : 'Belum ada chat atau grup.') + '</div>'; return; }
    $('wa-fwd-list').innerHTML = list.map(i => {
      const k = i.kind + ':' + i.key;
      const av = i.kind === 'group' ? '<span class="wa-gav"><span class="material-symbols-outlined">groups</span></span>'
        : '<img alt="" src="' + esc(resolveAvatarUrl({ name: i.name, avatarUrl: i.avatarUrl })) + '">';
      return '<button type="button" class="wa-fwd-row' + (fwdSel.has(k) ? ' sel' : '') + '" data-k="' + esc(k) + '">' + av
        + '<span style="min-width:0"><b>' + esc(i.name) + '</b><small>' + (i.kind === 'group' ? 'Grup' : '@' + esc(i.key)) + '</small></span>'
        + '<span class="wa-chk"><span class="material-symbols-outlined" style="font-size:16px">check</span></span></button>';
    }).join('');
  };
  $('wa-fwd-list').addEventListener('click', e => {
    const r = e.target.closest('.wa-fwd-row'); if (!r) return;
    const k = r.dataset.k;
    if (fwdSel.has(k)) fwdSel.delete(k);
    else { if (fwdSel.size >= 5) { toast('Maksimal 5 tujuan sekali kirim', 'error'); return; } fwdSel.add(k); }
    r.classList.toggle('sel', fwdSel.has(k)); fwdCount();
  });
  function fwdCount() {
    $('wa-fwd-count').textContent = fwdSel.size ? fwdSel.size + ' dipilih' : 'Pilih maksimal 5 tujuan';
    $('wa-fwd-send').disabled = !fwdSel.size;
  }
  window.waFwdClose = function () { const f = $('wa-fwd'); if (f) f.classList.remove('open'); };
  window.waFwdSend = async function () {
    const u = meUser(); if (!u || !fwdMsg || !fwdSel.size) return;
    const btn = $('wa-fwd-send'); btn.disabled = true; btn.textContent = 'Mengirim…';
    const base = {};
    ['content', 'type', 'fileUrl', 'fileName', 'mimeType', 'fileSize', 'duration', 'contactName', 'contactPhone'].forEach(k => {
      const v = fwdMsg[k]; if (v !== undefined && v !== null && v !== '') base[k] = v;
    });
    if (!base.type) base.type = 'text';
    const targets = fwdItems.filter(i => fwdSel.has(i.kind + ':' + i.key));
    let ok = 0, fail = 0, firstErr = '';
    for (const t of targets) {
      const p = Object.assign({}, base, { fromUsername: u.username });
      try {
        let res;
        if (t.kind === 'group') { p.groupId = t.key; res = await _api('sendGroupMessage', p); }
        else { p.toUsername = t.key; res = await _api('sendMessage', p); }
        if (res && res.success) ok++; else { fail++; if (!firstErr && res) firstErr = res.message || ''; }
      } catch (e) { fail++; }
    }
    btn.textContent = 'Kirim'; waFwdClose();
    if (ok && !fail) toast('Diteruskan ke ' + ok + ' chat');
    else if (ok) toast('Diteruskan ke ' + ok + ' chat, ' + fail + ' gagal', 'error');
    else toast('Gagal meneruskan' + (firstErr ? ': ' + firstErr : ''), 'error');
    try {
      if (activeChatUsername && targets.some(t => t.kind === 'user' && t.key === activeChatUsername)) pollNewChatMessages();
      if (activeGroupId && targets.some(t => t.kind === 'group' && String(t.key) === String(activeGroupId))) pollNewGroupMessages();
    } catch (e) {}
  };

  /* ------------------------------------------------------------------ */
  /* 3) TELEPON                                                          */
  /* ------------------------------------------------------------------ */
  const CK = 'andu_contacts_v1', LK = 'andu_call_logs_v1';
  const COLORS = ['#7C5CFF', '#FF5E9C', '#10B981', '#F59E0B', '#38BDF8', '#EF4444', '#8B5CF6', '#14B8A6'];
  const avBg = seed => { let h = 0; String(seed || '?').split('').forEach(c => { h = (h * 31 + c.charCodeAt(0)) >>> 0; }); return COLORS[h % COLORS.length]; };
  const clean = raw => String(raw || '').replace(/[^\d+]/g, '');
  const waNum = raw => { let d = String(raw || '').replace(/\D+/g, ''); if (d.indexOf('0') === 0) d = '62' + d.slice(1); return d; };
  const loadC = () => { try { const a = JSON.parse(localStorage.getItem(CK) || 'null'); if (Array.isArray(a)) return a; } catch (e) {} return []; };
  const saveC = l => { try { localStorage.setItem(CK, JSON.stringify(l)); } catch (e) {} };
  const loadL = () => { try { const a = JSON.parse(localStorage.getItem(LK) || 'null'); if (Array.isArray(a)) return a; } catch (e) {} return []; };
  const ic = n => '<span class="material-symbols-outlined">' + n + '</span>';
  let usrResults = [];

  window.logCall = function (channel, overrideTarget) {
    const di = $('tp-dial');
    const target = overrideTarget || ((di && di.value) || '').trim();
    if (!target) return;
    const hit = loadC().find(c => (clean(c.phone) && clean(c.phone) === clean(target)) || (c.peerId && c.peerId === String(target).replace(/^@/, '')));
    const logs = loadL();
    logs.unshift({ id: 'lg-' + Date.now(), name: hit ? hit.name : target, target, channel, ts: Date.now(), time: new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) });
    try { localStorage.setItem(LK, JSON.stringify(logs.slice(0, 40))); } catch (e) {}
    renderLogs();
  };
  window.telLog = function (ch) { window.logCall(ch); };

  window.telTab = function (k) {
    document.querySelectorAll('#tab-telepon .tp-pane').forEach(p => p.classList.toggle('on', p.id === 'tp-pane-' + k));
    document.querySelectorAll('#tel-tabs button').forEach(b => b.classList.toggle('on', b.dataset.k === k));
    const tabs = $('tel-tabs'); if (tabs) tabs.style.display = (k === 'keypad' || k === 'settings') ? 'none' : '';
    if (k === 'logs') renderLogs();
    if (k === 'contacts') renderContacts();
    if (k === 'orang') loadOrang(true);
    window.scrollTo(0, 0);
  };
  window.telInit = function () { renderContacts(); renderLogs(); };

  /* kontak */
  function renderContacts() {
    const list = loadC(), qEl = $('tp-csearch');
    const q = ((qEl && qEl.value) || '').trim().toLowerCase();
    const rows = (q ? list.filter(c => String(c.name).toLowerCase().includes(q) || String(c.phone || '').includes(q) || String(c.peerId || '').toLowerCase().includes(q)) : list)
      .slice().sort((a, b) => String(a.name).localeCompare(String(b.name), 'id'));
    $('tp-ccount').textContent = String(list.length);
    const box = $('tp-clist');
    if (!rows.length) { box.innerHTML = '<div class="tp-empty">' + (list.length ? 'Tidak ada kontak yang cocok.' : 'Belum ada kontak. Ketuk + untuk menambah.') + '</div>'; return; }
    box.innerHTML = '<div class="tp-list">' + rows.map(c => {
      const hasTel = c.phone && c.phone !== '-', tel = clean(c.phone), wa = waNum(c.phone);
      const main = c.peerId ? '<button type="button" class="tp-ic green" data-act="call" data-peer="' + esc(c.peerId) + '" aria-label="Telepon">' + ic('call') + '</button>'
        : (hasTel ? '<a class="tp-ic green" href="tel:' + esc(tel) + '" data-act="logtel" data-phone="' + esc(c.phone) + '" aria-label="Telepon">' + ic('call') + '</a>' : '');
      const msg = c.peerId ? '<button type="button" class="tp-ic" data-act="chat" data-peer="' + esc(c.peerId) + '" aria-label="Kirim pesan">' + ic('chat') + '</button>' : '';
      return '<div class="tp-row" data-act="toggle"><div class="tp-av" style="background:' + avBg(c.name) + '">' + esc(String(c.name || '?').slice(0, 1).toUpperCase()) + '</div>'
        + '<div class="tp-main"><div class="tp-name">' + esc(c.name) + '</div><div class="tp-rsub">' + (hasTel ? esc(c.phone) : '') + (c.peerId ? (hasTel ? ' • ' : '') + '@' + esc(c.peerId) : '') + '</div></div>'
        + msg + main
        + '<div class="tp-rexp">'
        + (c.peerId ? '<button type="button" class="tp-btn" data-act="video" data-peer="' + esc(c.peerId) + '">' + ic('videocam') + 'Video</button>' : '')
        + (hasTel ? '<a class="tp-btn" href="tel:' + esc(tel) + '" data-act="logtel" data-phone="' + esc(c.phone) + '">' + ic('call') + 'Telepon HP</a>'
          + '<a class="tp-btn" href="https://wa.me/' + esc(wa) + '" target="_blank" rel="noopener noreferrer" data-act="logwa" data-phone="' + esc(c.phone) + '">' + ic('chat') + 'WhatsApp</a>'
          + '<button type="button" class="tp-btn" data-act="dial" data-phone="' + esc(c.phone) + '">Keypad</button>' : '')
        + '<button type="button" class="tp-btn" data-act="del" data-id="' + esc(c.id) + '">' + ic('delete') + 'Hapus</button></div></div>';
    }).join('') + '</div>';
  }

  /* pencarian pengguna */
  let searchTm = 0;
  window.telOnSearch = function (v) {
    renderContacts();
    clearTimeout(searchTm);
    const box = $('tp-usersearch'), q = String(v || '').trim().replace(/^@/, '');
    if (q.length < 3) { box.innerHTML = ''; usrResults = []; return; }
    searchTm = setTimeout(async () => {
      try {
        const u = meUser();
        const j = await _api('searchUsers', { query: q, excludeUsername: u ? u.username : '' });
        if (!j || !j.success || !Array.isArray(j.users) || !j.users.length) { usrResults = []; box.innerHTML = '<p class="tp-sub" style="margin:4px">' + (j && j.success ? 'Nama tidak ditemukan.' : 'Pencarian gagal. Coba lagi.') + '</p>'; return; }
        usrResults = j.users.slice(0, 6); renderUsers();
      } catch (e) { box.innerHTML = '<p class="tp-sub" style="margin:4px">Pencarian gagal. Coba lagi.</p>'; }
    }, 320);
  };
  const isSaved = un => loadC().some(c => String(c.peerId || '').toLowerCase() === String(un).toLowerCase());
  function renderUsers() {
    const box = $('tp-usersearch');
    if (!usrResults.length) { box.innerHTML = ''; return; }
    box.innerHTML = '<div class="tp-sec">Pengguna Pesaner</div><div class="tp-list">' + usrResults.map(usr => {
      const nm = usr.name || usr.username;
      const add = isSaved(usr.username) ? '<span class="tp-ic" title="Sudah tersimpan">' + ic('check') + '</span>'
        : '<button type="button" class="tp-ic" data-act="save" data-peer="' + esc(usr.username) + '" aria-label="Simpan ke kontak">' + ic('person_add') + '</button>';
      return '<div class="tp-row" style="cursor:default"><div class="tp-av" style="background:' + avBg(usr.username) + '">' + esc(String(nm).slice(0, 1).toUpperCase()) + '</div>'
        + '<div class="tp-main"><div class="tp-name">' + esc(nm) + '</div><div class="tp-rsub tp-mono">@' + esc(usr.username) + '</div></div>'
        + add
        + '<button type="button" class="tp-ic" data-act="chat" data-peer="' + esc(usr.username) + '" aria-label="Kirim pesan">' + ic('chat') + '</button>'
        + '<button type="button" class="tp-ic green" data-act="call" data-peer="' + esc(usr.username) + '" aria-label="Telepon suara">' + ic('call') + '</button>'
        + '<button type="button" class="tp-ic green" data-act="video" data-peer="' + esc(usr.username) + '" aria-label="Telepon video">' + ic('videocam') + '</button></div>';
    }).join('') + '</div>';
  }

  /* aksi (delegasi klik) */
  function callPeer(peer, video) {
    if (typeof anduCallStart !== 'function') { toast('Fitur telepon belum siap', 'error'); return; }
    anduCallStart(peer, !!video);
  }
  function openChatWith(un) { if (typeof openChatThreadByUsername === 'function') openChatThreadByUsername(un); else switchTab('chat'); }
  $('tab-telepon').addEventListener('click', e => {
    const el = e.target.closest('[data-act]'); if (!el) return;
    const a = el.dataset.act;
    if (a === 'toggle') { if (e.target.closest('button,a')) return; el.classList.toggle('open'); return; }
    if (a !== 'logtel' && a !== 'logwa') e.preventDefault();
    e.stopPropagation();
    if (a === 'call') callPeer(el.dataset.peer, false);
    else if (a === 'video') callPeer(el.dataset.peer, true);
    else if (a === 'chat') openChatWith(el.dataset.peer);
    else if (a === 'logtel') window.logCall('Perangkat (tel:)', el.dataset.phone);
    else if (a === 'logwa') window.logCall('WhatsApp', el.dataset.phone);
    else if (a === 'dial') { $('tp-dial').value = el.dataset.phone; telSyncDial(); telTab('keypad'); }
    else if (a === 'del') { saveC(loadC().filter(c => c.id !== el.dataset.id)); renderContacts(); renderUsers(); }
    else if (a === 'save') saveUser(el.dataset.peer);
    else if (a === 'again') { const t = el.dataset.target; if (String(t).charAt(0) === '@') callPeer(t.slice(1), el.dataset.video === '1'); else { $('tp-dial').value = t; telSyncDial(); telTab('keypad'); } }
  });
  function saveUser(un) {
    const usr = usrResults.find(u => String(u.username).toLowerCase() === String(un).toLowerCase());
    const uname = usr ? usr.username : String(un || '').replace(/^@/, '');
    if (!uname) return;
    if (isSaved(uname)) { toast('Sudah ada di kontak'); renderUsers(); return; }
    const name = (usr && usr.name) || uname, list = loadC();
    list.unshift({ id: 'c-' + Date.now(), name, phone: '-', peerId: uname });
    saveC(list); toast(name + ' disimpan ke kontak'); renderContacts(); renderUsers();
  }

  /* tambah kontak manual */
  window.telOpenAdd = function () { $('tp-add-sheet').classList.remove('hidden'); setTimeout(() => { try { $('tp-n').focus(); } catch (e) {} }, 50); };
  window.telCloseAdd = function () { $('tp-add-sheet').classList.add('hidden'); };
  window.telSaveNew = function () {
    const name = $('tp-n').value.trim(), phone = $('tp-p').value.trim(), peerId = $('tp-u').value.trim().replace(/^@/, '');
    if (!name || (!phone && !peerId)) { toast('Isi nama dan nomor HP / username Pesaner', 'error'); return; }
    const list = loadC(); list.unshift({ id: 'c-' + Date.now(), name, phone: phone || '-', peerId });
    saveC(list); $('tp-n').value = ''; $('tp-p').value = ''; $('tp-u').value = '';
    toast('Kontak ' + name + ' tersimpan'); telCloseAdd(); renderContacts(); renderUsers();
  };

  /* terbaru */
  function dayLabel(ts) {
    const d = new Date(ts), n = new Date(), sod = x => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
    const diff = Math.round((sod(n) - sod(d)) / 86400000);
    if (diff === 0) return 'Hari ini'; if (diff === 1) return 'Kemarin';
    return d.toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
  }
  function renderLogs() {
    const logs = loadL(); $('tp-lcount').textContent = String(logs.length);
    const box = $('tp-llist');
    if (!logs.length) { box.innerHTML = '<div class="tp-empty">Belum ada riwayat panggilan.</div>'; return; }
    let html = '', last = null, open = false;
    logs.forEach(l => {
      const day = dayLabel(l.ts);
      if (day !== last) { if (open) html += '</div>'; html += '<div class="tp-sec">' + esc(day) + '</div><div class="tp-list">'; open = true; last = day; }
      const ch = String(l.channel || ''), missed = /Tak Terjawab|Ditolak/i.test(ch), incoming = /Masuk/i.test(ch) || /^Ditolak$|Tak Terjawab/i.test(ch), video = /Video/i.test(ch);
      html += '<div class="tp-row" data-act="again" data-target="' + esc(l.target) + '" data-video="' + (video ? 1 : 0) + '"><div class="tp-av" style="background:' + avBg(l.name) + '">' + esc(String(l.name || '?').replace(/^@/, '').slice(0, 1).toUpperCase()) + '</div>'
        + '<div class="tp-main"><div class="tp-name ' + (missed ? 'miss' : '') + '">' + esc(l.name) + '</div><div class="tp-rsub"><span class="tp-dir ' + (missed ? 'miss' : (incoming ? 'in' : 'out')) + '">' + (incoming ? '↙' : '↗') + '</span>' + esc(ch) + ' • ' + esc(l.time) + '</div></div>'
        + '<span class="tp-ic" style="color:var(--tp-sub)">' + ic(video ? 'videocam' : 'call') + '</span></div>';
    });
    if (open) html += '</div>';
    box.innerHTML = html;
  }
  window.telClearLogs = function () { try { localStorage.removeItem(LK); } catch (e) {} renderLogs(); toast('Riwayat dibersihkan'); };

  /* tambah kontak (daftar orang + permintaan kontak) */
  let oOffset = 0, oSeq = 0, oTm = 0;
  window.telOrangSearch = function () { clearTimeout(oTm); oTm = setTimeout(() => loadOrang(true), 500); };
  function oBtn(label, fn, pri) { const b = document.createElement('button'); b.type = 'button'; b.className = 'tp-btn' + (pri ? ' pri' : ''); b.textContent = label; b.onclick = () => { b.disabled = true; fn(); }; return b; }
  function oRow(u) {
    const row = document.createElement('div'); row.className = 'tp-row'; row.style.cursor = 'default';
    row.innerHTML = '<div class="tp-av" style="background:' + avBg(u.username) + '">' + esc(String(u.name || u.username).slice(0, 1).toUpperCase()) + '</div><div class="tp-main"><div class="tp-name">' + esc(u.name || u.username) + '</div><div class="tp-rsub">@' + esc(u.username) + '</div></div>';
    const act = document.createElement('div'); act.style.cssText = 'display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end';
    const me_ = meUser() ? meUser().username : '';
    const change = o => { o.username = me_; _api(o.action, o).then(j => { if (!j || !j.success) throw 0; loadOrang(true); }).catch(() => loadOrang(true)); };
    if (u.status === 'diterima') act.append(oBtn('Telepon', () => { callPeer(u.username, false); loadOrang(true); }, true), oBtn('Video', () => { callPeer(u.username, true); loadOrang(true); }), oBtn('Chat', () => openChatWith(u.username)));
    else if (u.status === 'masuk') act.append(oBtn('Terima', () => change({ action: 'jawabKontak', target: u.username, jawab: 'terima' }), true), oBtn('Tolak', () => change({ action: 'jawabKontak', target: u.username, jawab: 'tolak' })));
    else if (u.status === 'menunggu') { const s = document.createElement('span'); s.className = 'tp-sub'; s.textContent = 'Menunggu diterima'; act.append(s); }
    else act.append(oBtn('+ Tambah kontak', () => change({ action: 'mintaKontak', target: u.username }), true));
    row.append(act); return row;
  }
  async function loadOrang(reset) {
    const box = $('tp-olist'), u = meUser();
    if (!u) { box.innerHTML = '<div class="tp-empty">Masuk dulu untuk melihat daftar orang.</div>'; return; }
    if (reset) { oOffset = 0; box.innerHTML = '<div class="tp-empty">Memuat…</div>'; }
    const id = ++oSeq;
    try {
      const j = await _api('listOrang', { username: u.username, query: $('tp-osearch').value || '', offset: oOffset });
      if (id !== oSeq) return;
      if (!j || !j.success || !j.users) throw 0;
      if (reset) { box.innerHTML = ''; var list = document.createElement('div'); list.className = 'tp-list'; list.id = 'tp-olist-in'; box.append(list); }
      const inner = $('tp-olist-in') || box;
      j.users.forEach(x => inner.append(oRow(x)));
      oOffset += j.users.length;
      if (j.hasMore) { const more = oBtn('Tampilkan lagi', () => { more.remove(); loadOrang(false); }); more.style.margin = '10px auto 0'; more.style.display = 'flex'; box.append(more); }
      if (!oOffset) box.innerHTML = '<div class="tp-empty">Tidak ditemukan.</div>';
    } catch (e) {
      if (id !== oSeq) return;
      box.innerHTML = '<div class="tp-empty">Daftar belum bisa dimuat.</div>';
      const r = oBtn('Coba lagi', () => loadOrang(true)); r.style.margin = '0 auto'; r.style.display = 'flex'; box.append(r);
    }
  }

  /* keypad (telepon pulsa) */
  window.telSyncDial = function () {
    const v = ($('tp-dial').value || '').trim(), d = clean(v);
    $('tp-tel').setAttribute('href', d ? 'tel:' + d : '#');
    $('tp-wa').setAttribute('href', 'https://wa.me/' + waNum(v));
  };
  window.telDigit = function (d) { $('tp-dial').value += d; telSyncDial(); };
  window.telBackspace = function () { const i = $('tp-dial'); i.value = i.value.slice(0, -1); telSyncDial(); };

  /* pengaturan */
  function myId() { const t = (($('myCallId') || {}).textContent || '').trim(); if (t && !/Menyiapkan|Menghubungkan|Menyambung|Menunggu/i.test(t)) return t.replace(/^@/, ''); const u = meUser(); return u ? u.username : ''; }
  window.telCopyId = function () { const id = myId(); if (!id) { toast('ID belum siap', 'error'); return; } copyText2(id, 'ID Telepon disalin: ' + id); };
  function copyText2(txt, msg) {
    const ok = () => toast(msg);
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(ok, () => fb()); else fb();
    function fb() { const ta = document.createElement('textarea'); ta.value = txt; ta.style.position = 'fixed'; ta.style.opacity = '0'; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); ok(); } catch (e) {} ta.remove(); }
  }
  window.telShareLink = function () {
    const id = myId(); if (!id) { toast('ID belum siap', 'error'); return; }
    const url = location.origin + location.pathname + '?call=' + encodeURIComponent(id);
    if (navigator.share) { navigator.share({ title: 'Telepon saya di Pesaner', text: 'Telepon saya gratis lewat Pesaner:', url }).catch(() => {}); } else copyText2(url, 'Link telepon disalin');
  };
  window.telExport = function () {
    const vcf = loadC().map(c => 'BEGIN:VCARD\nVERSION:3.0\nFN:' + String(c.name).replace(/\r?\n/g, ' ') + '\nTEL;TYPE=CELL:' + String(c.phone || '').replace(/\r?\n/g, ' ') + '\nEND:VCARD').join('\n');
    const url = URL.createObjectURL(new Blob([vcf], { type: 'text/vcard;charset=utf-8' }));
    const a = document.createElement('a'); a.href = url; a.download = 'kontak-pesaner.vcf'; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000); toast('Kontak diekspor ke .vcf');
  };
  window.telImport = function (input) {
    const f = input && input.files && input.files[0]; if (!f) return;
    const rd = new FileReader();
    rd.onload = () => {
      const cards = String(rd.result || '').split(/BEGIN:VCARD/i).slice(1), list = loadC(); let n = 0;
      cards.forEach(b => { const fn = (b.match(/FN[^:]*:(.+)/i) || [])[1], tel = (b.match(/TEL[^:]*:(.+)/i) || [])[1]; if (fn && tel) { list.unshift({ id: 'c-' + Date.now() + '-' + n, name: fn.trim(), phone: tel.trim(), peerId: '' }); n++; } });
      saveC(list); renderContacts(); toast(n + ' kontak berhasil diimpor'); input.value = '';
    };
    rd.readAsText(f);
  };
})();
