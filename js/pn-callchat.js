/* Chat saat panggilan suara/video: tombol melayang + panel pesan, tanpa memutus panggilan */
(function () {
  const Z = 'position:fixed;z-index:2147483647;';
  const el = (tag, css, text) => { const e = document.createElement(tag); e.style.cssText = css || ''; if (text) e.textContent = text; return e; };
  const btn = el('button', Z + 'display:none;top:calc(env(safe-area-inset-top,0px) + 12px);right:12px;padding:10px 16px;border:0;border-radius:999px;background:#8B5CF6;color:#fff;font-weight:700', '💬 Chat');
  const box = el('div', Z + 'display:none;flex-direction:column;left:8px;right:8px;bottom:130px;height:45vh;max-width:460px;margin:auto;background:rgba(25,19,48,.96);color:#fff;border-radius:18px;overflow:hidden');
  const list = el('div', 'flex:1;overflow-y:auto;padding:10px;display:flex;flex-direction:column;gap:6px;font-size:14px');
  const bar = el('div', 'display:flex;gap:6px;padding:8px');
  const input = el('input', 'flex:1;min-width:0;padding:10px 14px;border:0;border-radius:999px;background:#fff;color:#111');
  const send = el('button', 'padding:0 16px;border:0;border-radius:999px;background:#EC4899;color:#fff;font-weight:700', 'Kirim');
  input.placeholder = 'Tulis pesan...'; input.maxLength = 1000;
  bar.append(input, send); box.append(list, bar); document.body.append(btn, box);

  let peer = '', open = false, seen = null, busy = false, last = '';
  const info = () => (window.__anduCallInfo ? window.__anduCallInfo() : { state: 'idle' });

  async function load() {
    if (busy || !peer || !currentUser) return;
    busy = true;
    try {
      const who = peer;
      const res = await apiCall('getConversation', { username: currentUser.username, otherUsername: who, offset: 0, limit: 30 });
      if (who !== peer || !res || res.success === false) return;
      const msgs = res.messages || [];
      const incoming = msgs.filter(m => m.fromUsername === who);
      const newest = incoming.length ? String(incoming[incoming.length - 1].id) : '';
      if (seen === null) seen = newest;
      if (!open) { btn.textContent = newest !== seen ? '💬 Chat •' : '💬 Chat'; return; }
      if (newest !== seen) apiCall('markConversationRead', { username: currentUser.username, otherUsername: who }).catch(() => {});
      seen = newest;
      const sig = msgs.map(m => m.id + m.content).join('|');
      if (sig === last) return;
      last = sig;
      list.replaceChildren(...msgs.map(m => el('div', 'max-width:80%;padding:8px 12px;border-radius:14px;white-space:pre-wrap;overflow-wrap:anywhere;' +
        (m.fromUsername === who ? 'align-self:flex-start;background:#3B2F63' : 'align-self:flex-end;background:#7C3AED'),
        (m.type || 'text') === 'text' ? m.content : '📎 ' + (m.fileName || 'Lampiran'))));
      list.scrollTop = list.scrollHeight;
    } catch (e) { /* coba lagi pada putaran berikutnya */ }
    finally { busy = false; }
  }
  async function kirim() {
    const text = input.value.trim();
    if (!text || send.disabled || !peer) return;
    send.disabled = true;
    try {
      const res = await apiCall('sendMessage', { fromUsername: currentUser.username, toUsername: peer, content: text });
      if (!res.success) throw new Error(res.message);
      input.value = ''; load();
    } catch (e) { alert(e.message || 'Pesan gagal dikirim'); }
    finally { send.disabled = false; }
  }
  send.onclick = kirim;
  input.onkeydown = (e) => { if (e.key === 'Enter') kirim(); };
  btn.onclick = () => {
    open = !open; last = '';
    box.style.display = open ? 'flex' : 'none';
    btn.textContent = open ? '✕ Tutup chat' : '💬 Chat';
    if (open) { apiCall('markConversationRead', { username: currentUser.username, otherUsername: peer }).catch(() => {}); load(); }
  };
  setInterval(() => {
    const c = info(), active = ['calling', 'connecting', 'connected'].includes(c.state);
    const next = active ? String(c.peer || '').replace(/^@/, '').trim().toLowerCase() : '';
    if (next !== peer) {
      peer = next; open = false; seen = null; last = ''; input.value = ''; list.replaceChildren();
      box.style.display = 'none'; btn.textContent = '💬 Chat';
    }
    btn.style.display = peer ? 'block' : 'none';
  }, 700);
  setInterval(() => { if (peer && !document.hidden) load(); }, 3500);
})();
