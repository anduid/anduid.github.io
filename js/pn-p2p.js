/* Chat teks P2P lebih dulu (WebRTC: LAN / internet / relay TURN, dipilih otomatis).
   Salinan tetap dikirim ke server oleh sendChatMessage; server yang menjadi arsip dan cadangan. */
(function () {
  'use strict';
  if (window.__pnP2P) return;
  const PREFIX = 'pnchat2_';
  const enc = new TextEncoder(), dec = new TextDecoder();
  let peer = null, peerFor = '', starting = false, lastTry = 0;
  let conns = {}, keys = {}, pending = {}, seen = new Set();

  const ck = u => String(u || '').toLowerCase().replace(/^@/, '').replace(/[^a-z0-9_-]/g, '');
  const me = () => (typeof currentUser !== 'undefined' && currentUser && currentUser.username) ? ck(currentUser.username) : '';
  const openWith = () => (typeof activeChatUsername !== 'undefined' && activeChatUsername) ? ck(activeChatUsername) : '';

  function keyFor(other) {
    if (!keys[other]) {
      keys[other] = apiCall('getP2pKey', { username: currentUser.username, peer: other }).then(r => {
        if (!r || !r.success) throw new Error('kunci tidak tersedia');
        const raw = new Uint8Array(r.key.match(/../g).map(h => parseInt(h, 16)));
        return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
      });
      // gagal (mis. server belum diperbarui): chat tetap lewat server, coba lagi 5 menit kemudian
      keys[other].catch(() => setTimeout(() => { delete keys[other]; }, 300000));
    }
    return keys[other];
  }

  async function post(c, other, obj) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const body = enc.encode(JSON.stringify(Object.assign({ from: me(), to: other }, obj)));
    const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await keyFor(other), body);
    c.send({ v: 2, iv: Array.from(iv), data: Array.from(new Uint8Array(data)) });
  }

  function attach(c, other) {
    c.on('open', () => { conns[other] = c; });
    c.on('data', d => receive(c, other, d).catch(() => {}));
    c.on('close', () => { if (conns[other] === c) delete conns[other]; });
  }

  async function start() {
    const u = me();
    if (starting || !u || typeof window.Peer !== 'function' || (peer && !peer.destroyed && peerFor === u)) return;
    starting = true;
    try {
      if (peer) peer.destroy();
      conns = {}; keys = {}; pending = {}; seen = new Set();
      const ice = window.__pnIce ? await window.__pnIce() : [{ urls: 'stun:stun.l.google.com:19302' }];
      peerFor = u;
      const p = peer = new window.Peer(PREFIX + u, { debug: 0, config: { iceServers: ice } });
      p.on('connection', c => attach(c, ck(String(c.peer).slice(PREFIX.length))));
      p.on('disconnected', () => setTimeout(() => { if (p === peer && !p.destroyed && p.disconnected) p.reconnect(); }, 3000));
      p.on('error', e => { if (e && e.type === 'unavailable-id') p.destroy(); }); // tab lain memakai ID ini: dicoba lagi nanti
    } finally { starting = false; }
  }

  function link(to) {
    const c = conns[to];
    if (c && (c.open || Date.now() - c.__at < 10000)) return;
    if (!peer || peer.destroyed || !peer.open) return;
    if (c) c.close();
    const n = conns[to] = peer.connect(PREFIX + to, { reliable: true });
    n.__at = Date.now();
    attach(n, to);
    keyFor(to).catch(() => {});
  }

  async function send(to, msg) {
    try {
      to = ck(to);
      const c = conns[to];
      if (!c || !c.open) { link(to); return; } // pesan ini lewat server saja
      await post(c, to, { k: 'msg', cid: msg.clientId, content: msg.content });
    } catch (e) {}
  }

  async function receive(c, other, d) {
    if (!d || d.v !== 2) return;
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: new Uint8Array(d.iv) }, await keyFor(other), new Uint8Array(d.data));
    const m = JSON.parse(dec.decode(plain));
    if (m.from !== other || m.to !== me() || typeof m.cid !== 'string') return;
    const active = openWith() === other;

    if (m.k === 'ack') {
      const mine = active && chatMessages.find(x => x.clientId === m.cid);
      if (mine) { mine.p2pAck = true; renderChatMessages(); }
      return;
    }
    if (m.k !== 'msg' || typeof m.content !== 'string' || m.content.length > 5000) return;
    post(c, other, { k: 'ack', cid: m.cid }).catch(() => {});
    if (seen.has(m.cid)) return;
    seen.add(m.cid);

    const msg = { id: 'p2p_' + m.cid, clientId: m.cid, fromUsername: active ? activeChatUsername : other, toUsername: currentUser.username,
      content: m.content, createdAt: new Date().toISOString(), read: false, status: 'sent', p2pAt: Date.now() };
    (pending[other] = pending[other] || []).push(msg);
    if (active) {
      if (!chatMessages.some(x => x.clientId === m.cid)) {
        chatMessages.push(msg);
        renderChatMessages();
        if (typeof chatMaybeAutoScroll === 'function') chatMaybeAutoScroll('chat', 1, false);
      }
      if (window.__pnForce) setTimeout(() => window.__pnForce(['thread'], true), 1500);
    } else if (typeof showToast === 'function') {
      showToast('Pesan baru dari @' + other);
    }
    if (typeof playChatNotificationSound === 'function') playChatNotificationSound();
  }

  // Dipanggil sebelum pesan server digabung: versi P2P / sementara diganti versi resmi (tidak dobel)
  function reconcile(latest) {
    const other = openWith();
    let changed = false, matched = false;
    for (let i = 0; i < chatMessages.length; i++) {
      const m = chatMessages[i];
      if (!m.clientId || !/^(p2p_|temp_)/.test(String(m.id))) continue;
      const real = latest.find(x => !String(x.id).startsWith('temp_') && x.clientId === m.clientId && ck(x.fromUsername) === ck(m.fromUsername));
      if (!real) continue;
      chatMessages[i] = Object.assign({ status: 'sent' }, real);
      changed = true;
      if (ck(real.fromUsername) === other) matched = true;
    }
    // Pesan P2P yang belum ada di server (mis. diterima saat chat belum dibuka)
    pending[other] = (pending[other] || []).filter(p => !latest.some(x => !String(x.id).startsWith('temp_') && x.clientId === p.clientId) && Date.now() - p.p2pAt < 600000);
    for (const p of pending[other]) {
      if (!chatMessages.some(x => x.clientId === p.clientId)) { chatMessages.push(p); changed = true; }
    }
    if (matched) apiCall('markConversationRead', { username: currentUser.username, otherUsername: activeChatUsername }).catch(() => {});
    return changed;
  }

  setInterval(() => {
    if (!me()) { if (peer) { peer.destroy(); peer = null; } return; }
    if (document.hidden) return;
    start();
    const to = openWith();
    if (to && (!conns[to] || Date.now() - lastTry > 12000)) { if (Date.now() - lastTry > 3000) { lastTry = Date.now(); link(to); } }
  }, 2000);

  window.__pnP2P = { send, reconcile };
})();
