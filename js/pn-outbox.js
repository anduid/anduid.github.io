/* Antrean chat teks (personal & grup) yang bertahan di localStorage. */
(function () {
  const api = window.apiCall, TTL = 7 * 864e5, MAX = 200;
  const L = (id, en) => (typeof currentLang !== 'undefined' && currentLang === 'en') ? en : id;
  const me = () => (typeof currentUser !== 'undefined' && currentUser) ? String(currentUser.username) : '';
  const key = u => 'pesaner_chat_outbox_v1_' + u.toLowerCase();
  const load = u => { try { return (JSON.parse(localStorage.getItem(key(u))) || []).filter(i => Date.now() - i.at < TTL); } catch (e) { return []; } };
  const save = (u, l) => { localStorage.setItem(key(u), JSON.stringify(l)); badges(); };
  // Ikon antrean pada daftar chat: jam = menunggu, tanda seru = ditolak server
  function badges() {
    const u = me(), list = u ? load(u) : [];
    document.querySelectorAll('[data-ob]').forEach(el => {
      const k = el.getAttribute('data-ob');
      const mine = list.filter(i => (i.data.groupId ? 'g:' + i.data.groupId : 'u:' + i.data.toUsername) === k);
      const bad = mine.filter(i => i.failed).length, wait = mine.length - bad;
      el.textContent = (wait ? '🕓 ' + wait : '') + (bad ? ' ⚠️ ' + bad : '');
      el.title = [wait ? wait + L(' pesan menunggu jaringan', ' message(s) waiting for network') : '', bad ? bad + L(' pesan gagal', ' failed message(s)') : ''].filter(Boolean).join(', ');
    });
  }
  const patch = (u, cid, fn) => save(u, load(u).map(i => (i.cid === cid && fn(i), i)));
  const drop = (u, cid) => save(u, load(u).filter(i => i.cid !== cid));
  const newId = () => (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : 'c-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
  const tid = cid => 'temp_q_' + cid;
  const results = {};
  let chain = Promise.resolve();

  function msgOf(i) {
    return Object.assign({}, i.data, { id: tid(i.cid), clientId: i.cid, fromName: i.name, type: 'text', read: false,
      createdAt: new Date(i.at).toISOString(), status: i.failed ? 'failed' : 'queued' });
  }
  function paint(cid, change) {
    [['chat', chatMessages, renderChatMessages], ['group', groupMessages, renderGroupMessages]].forEach(([, arr, render]) => {
      const n = arr.findIndex(m => m.clientId === cid);
      if (n < 0) return;
      if (change.id && arr.some((m, x) => x !== n && m.id === change.id)) arr.splice(n, 1);
      else Object.assign(arr[n], change);
      render();
    });
  }
  async function run() {
    const u = me(); let sent = 0;
    if (!u) return;
    for (;;) {
      if (!navigator.onLine || me() !== u) break;
      const item = load(u).find(i => !i.failed);
      if (!item) break;
      let r;
      try { r = await api(item.action, item.data); } catch (e) { break; }
      if (r && r.success) {
        results[item.cid] = r; drop(u, item.cid); if (item.waited) sent++;
        paint(item.cid, { id: r.messageId, createdAt: r.createdAt, status: 'sent' });
      } else if (!r || r.code === 'SESI_HABIS' || /sibuk|exception|error:|timeout|timed out|lock|too many|service/i.test(r.message || '')) {
        break;
      } else {
        results[item.cid] = r; patch(u, item.cid, i => { i.failed = r.message || 'Ditolak server'; });
        paint(item.cid, { status: 'failed' });
      }
    }
    load(u).forEach(i => patch(u, i.cid, x => { x.waited = true; }));
    if (sent) showToast(sent + L(' pesan tertunda terkirim ✓', ' pending message(s) sent ✓'));
  }
  const flush = () => (chain = chain.then(run, run));

  window.apiCall = async function (action, data, opts) {
    data = data || {};
    const u = me(), group = action === 'sendGroupMessage';
    if (u && (group || action === 'sendMessage') && (data.type || 'text') === 'text' && !data.fileUrl) {
      const cid = data.clientId || newId(), at = Date.now();
      const list = load(u);
      if (list.length >= MAX) return { success: false, message: L('Antrean penuh (200 pesan). Sambungkan internet dulu.', 'Queue full (200 messages). Connect to the internet first.') };
      if (!list.some(i => i.cid === cid)) {
        list.push({ cid, at, action, name: currentUser.name, data: Object.assign({}, data, { clientId: cid }) });
        try { save(u, list); } catch (e) { return api(action, Object.assign({}, data, { clientId: cid }), opts); }
      }
      await flush();
      const r = results[cid];
      if (r) return r;
      if (!navigator.onLine) showToast(L('Offline — pesan disimpan dan dikirim otomatis saat jaringan kembali', 'Offline — message saved and will send automatically when back online'));
      return { success: true, queued: true, messageId: tid(cid), createdAt: new Date(at).toISOString() };
    }
    const isThread = (action === 'getConversation' || action === 'getGroupMessages') && u && !data.offset;
    if (!isThread) return api(action, data, opts);
    const mine = () => load(u).filter(i => action === 'getGroupMessages'
      ? i.action === 'sendGroupMessage' && String(i.data.groupId) === String(data.groupId)
      : i.action === 'sendMessage' && i.data.toUsername === data.otherUsername);
    let res;
    try { res = await api(action, data, opts); }
    catch (e) { const p = mine(); if (p.length) return { success: true, messages: p.map(msgOf), hasMore: false }; throw e; }
    if (!res || res.success === false) return res;
    const server = res.messages || [];
    server.forEach(m => {
      if (m.clientId && m.fromUsername === u) { drop(u, m.clientId); paint(m.clientId, { id: m.id, createdAt: m.createdAt, status: 'sent' }); }
    });
    return Object.assign({}, res, { messages: server.concat(mine().map(msgOf)) });
  };

  window.pnOutbox = {
    newId, flush, badges,
    retry(cid) { const u = me(); if (!load(u).some(i => i.cid === cid)) return false; patch(u, cid, i => { i.failed = ''; }); paint(cid, { status: 'queued' }); flush(); return true; },
    discard(cid) {
      drop(me(), cid);
      chatMessages = chatMessages.filter(m => m.clientId !== cid); groupMessages = groupMessages.filter(m => m.clientId !== cid);
      renderChatMessages(); renderGroupMessages();
    }
  };
  const wake = () => { if (!document.hidden && navigator.onLine && load(me() || '_').some(i => !i.failed)) flush(); };
  window.addEventListener('online', () => setTimeout(wake, 800));
  document.addEventListener('visibilitychange', wake);
  setInterval(wake, 15000); // juga menangani sesi yang baru dipulihkan / login ulang
})();
