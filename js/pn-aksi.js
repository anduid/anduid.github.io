/* Edit & hapus pesan: menambah tombol pada menu pesan */
(function () {
  const key = () => 'pn_hidden_' + currentUser.username;
  const hidden = () => { try { return JSON.parse(localStorage.getItem(key()) || '[]'); } catch (e) { return []; } };
  const style = document.head.appendChild(document.createElement('style'));
  const paint = () => { if (typeof currentUser !== 'undefined' && currentUser) style.textContent = hidden().map(id => '.chat-bubble-row[data-mid="' + CSS.escape(id) + '"]{display:none!important}').join(''); };
  setInterval(paint, 1500);
  async function act(action, m, group, extra) {
    try {
      const res = await apiCall(action, Object.assign({ username: currentUser.username, messageId: m.id, groupId: group ? activeGroupId : '' }, extra));
      if (!res.success) return alert(res.message || 'Gagal');
      Object.assign(m, res.patch);
      group ? renderGroupMessages() : renderChatMessages();
    } catch (e) { alert('Gagal terhubung ke server'); }
  }
  new MutationObserver(() => {
    const box = document.querySelector('.wa-acts:not([data-aksi])'), row = document.querySelector('.chat-bubble-row.wa-sel');
    if (!box || !row) return;
    box.dataset.aksi = '1';
    const group = !!row.closest('#group-thread-view');
    const m = (group ? groupMessages : chatMessages).find(x => String(x.id) === row.dataset.mid);
    if (!m) return;
    const add = (icon, label, fn) => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'wa-mi';
      b.innerHTML = '<span class="material-symbols-outlined">' + icon + '</span><span>' + label + '</span>';
      b.onclick = (e) => { e.stopPropagation(); document.body.click(); fn(); };
      box.appendChild(b);
    };
    const mine = m.fromUsername === currentUser.username, age = Date.now() - new Date(m.createdAt).getTime();
    const gone = String(m.content).startsWith('🚫');
    if (mine && !gone && (m.type || 'text') === 'text' && age < 60000) add('edit', 'Edit', () => {
      const old = String(m.content).replace(/ \(diedit\)$/, ''), v = prompt('Edit pesan', old);
      if (v && v.trim() && v.trim() !== old) act('editMessage', m, group, { content: v.trim() });
    });
    add('visibility_off', 'Hapus untuk saya', () => { localStorage.setItem(key(), JSON.stringify(hidden().concat(String(m.id)).slice(-500))); paint(); });
    if (mine && !gone && age < 48 * 3600000) add('delete', 'Hapus untuk semua', () => { if (confirm('Hapus pesan ini untuk semua?')) act('deleteMessage', m, group); });
  }).observe(document.body, { childList: true, subtree: true });
})();

if (typeof window.isLocMsg !== "function") window.isLocMsg = function () { return false; };
