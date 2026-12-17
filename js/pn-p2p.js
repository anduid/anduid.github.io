/* Jalur ganda chat: server tetap sumber utama, WebRTC (langsung / TURN) sebagai jalur kilat.
   Isi dienkripsi dengan kunci turunan dari riwayat percakapan, yang hanya dimiliki kedua peserta. */
(function () {
  'use strict';
  if (window.__pnP2P) return;
  const PREFIX = 'pnchat1_';
  const enc = new TextEncoder(), dec = new TextDecoder();
  let peer = null, peerFor = '', starting = false, lastTry = 0;
  const conns = {}, seen = new Set();

  const ck = u => String(u || '').toLowerCase().replace(/^@/, '').replace(/[^a-z0-9_-]/g, '');
  const me = () => (typeof currentUser !== 'undefined' && currentUser && currentUser.username) ? ck(currentUser.username) : '';
  const openWith = () => (typeof activeChatUsername !== 'undefined' && activeChatUsername) ? ck(activeChatUsername) : '';
  const confirmed = list => list.filter(m => m.status === 'sent' && m.id && !/^(temp_|p2p_)/.test(String(m.id)));

  async function keyFrom(m, a, b) {
    const raw = enc.encode([a, b].sort().join('|') + '|' + m.id + '|' + (m.content || ''));
    const hash = await crypto.subtle.digest('SHA-256', raw);
    return crypto.subtle.importKey('raw', hash, 'AES-GCM', false, ['encrypt', 'decrypt']);
  }

  async function start() {
    const u = me();
    if (starting || !u || typeof window.Peer !== 'function' || (peer && !peer.destroyed && peerFor === u)) return;
    starting = true;
    try {
      if (peer) peer.destroy();
      const ice = window.__pnIce ? await window.__pnIce() : [{ urls: 'stun:stun.l.google.com:19302' }];
      peerFor = u;
      const p = peer = new window.Peer(PREFIX + u, { debug: 0, config: { iceServers: ice } });
      p.on('connection', c => { c.on('data', d => receive(d).catch(() => {})); });
      p.on('disconnected', () => setTimeout(() => { if (p === peer && !p.destroyed && p.disconnected) p.reconnect(); }, 3000));
      p.on('error', e => { if (e && e.type === 'unavailable-id') p.destroy(); }); // tab/HP lain memakai ID ini: dicoba lagi nanti
    } finally { starting = false; }
  }

  function link(to) {
    let c = conns[to];
    if (c && (c.open || Date.now() - c.__at < 10000)) return c;
    if (!peer || peer.destroyed || !peer.open) return null;
    if (c) c.close();
    c = conns[to] = peer.connect(PREFIX + to, { reliable: true });
    c.__at = Date.now();
    c.on('close', () => { if (conns[to] === c) delete conns[to]; });
    return c;
  }

  async function send(to, content, list) {
    try {
      to = ck(to);
      const c = link(to);
      const refs = confirmed(list).slice(-3);
      if (!c || !c.open || !refs.length) return; // jalur server tetap jalan
      const cid = crypto.randomUUID();
      const body = enc.encode(JSON.stringify({ cid, content, at: Date.now() }));
      const boxes = [];
      for (const m of refs) {
        const iv = crypto.getRandomValues(new Uint8Array(12));
        const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await keyFrom(m, me(), to), body);
        boxes.push({ iv: Array.from(iv), data: Array.from(new Uint8Array(data)) });
      }
      c.send({ v: 1, from: me(), boxes });
    } catch (e) {}
  }

  async function receive(d) {
    if (!d || d.v !== 1 || !Array.isArray(d.boxes) || ck(d.from) !== openWith()) return;
    const from = ck(d.from), refs = confirmed(chatMessages).slice(-10).reverse();
    for (const m of refs) {
      const key = await keyFrom(m, me(), from);
      for (const b of d.boxes.slice(0, 3)) {
        let msg;
        try { msg = JSON.parse(dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: new Uint8Array(b.iv) }, key, new Uint8Array(b.data)))); }
        catch (e) { continue; }
        if (openWith() !== from || seen.has(msg.cid) || Math.abs(Date.now() - msg.at) > 600000 || String(msg.content).length > 1000) return;
        seen.add(msg.cid);
        chatMessages.push({ id: 'p2p_' + msg.cid, fromUsername: activeChatUsername, toUsername: currentUser.username,
          content: String(msg.content), createdAt: new Date().toISOString(), read: false, status: 'pending', p2pAt: Date.now() });
        renderChatMessages();
        if (typeof chatMaybeAutoScroll === 'function') chatMaybeAutoScroll('chat', 1, false);
        if (typeof playChatNotificationSound === 'function') playChatNotificationSound();
        if (window.__pnForce) setTimeout(() => window.__pnForce(['thread'], true), 1500);
        return;
      }
    }
  }

  // Dipanggil sebelum pesan server digabung: pesan kilat diganti versi resmi (tidak dobel)
  function reconcile(latest) {
    const known = new Set(chatMessages.map(m => m.id));
    let changed = false, matched = false;
    for (let i = 0; i < chatMessages.length; i++) {
      const m = chatMessages[i];
      if (!m.p2pAt) continue;
      const real = latest.find(x => !known.has(x.id) && ck(x.fromUsername) === ck(m.fromUsername) && x.content === m.content);
      if (real) {
        chatMessages[i] = Object.assign({ status: 'sent' }, real);
        known.add(real.id); changed = matched = true;
      } else if (Date.now() - m.p2pAt > 45000) { // server tidak pernah mengonfirmasi: buang
        chatMessages.splice(i--, 1); changed = true;
      }
    }
    if (matched) apiCall('markConversationRead', { username: currentUser.username, otherUsername: activeChatUsername }).catch(() => {});
    return changed;
  }

  setInterval(() => {
    if (document.hidden) return;
    if (!me()) { if (peer) { peer.destroy(); peer = null; } return; }
    start();
    const to = openWith();
    if (to && Date.now() - lastTry > 12000) { lastTry = Date.now(); link(to); }
    else if (to && !conns[to]) lastTry = 0;
  }, 2000);

  window.__pnP2P = { send, reconcile };
})();
