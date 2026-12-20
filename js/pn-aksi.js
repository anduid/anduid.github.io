/* Edit & hapus pesan: menambah tombol pada menu pesan */
(function () {
  /* ---------- dialog bertema aplikasi (pengganti prompt/confirm/alert sistem) ---------- */
  const css = document.head.appendChild(document.createElement('style'));
  css.textContent = [
    '#pn-dlg{position:fixed;inset:0;z-index:100000;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(10,7,30,.55);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);animation:pnDlgBg .18s ease-out}',
    '#pn-dlg .pn-card{width:100%;max-width:380px;max-height:90vh;max-height:90dvh;overflow:auto;padding:18px 16px 14px;border-radius:26px;border:1.5px solid var(--clay-border,rgba(139,92,246,.3));background:var(--clay-surface,linear-gradient(155deg,rgba(49,35,89,.96),rgba(30,22,58,.98)));color:var(--c-ink,#FFF7FD);box-shadow:var(--clay-shadow,0 18px 50px rgba(0,0,0,.5));animation:pnDlgIn .26s cubic-bezier(.34,1.45,.64,1)}',
    '#pn-dlg .pn-hd{display:flex;align-items:center;gap:10px;margin-bottom:12px}',
    '#pn-dlg .pn-ic{flex:none;width:38px;height:38px;border-radius:14px;display:grid;place-items:center;color:#fff;background:linear-gradient(145deg,var(--c-pink,#FF5E9C),var(--c-lilac,#8B5CF6));box-shadow:inset 0 2px 3px rgba(255,255,255,.5),0 3px 0 var(--c-lilac-d,#5b2fc0)}',
    '#pn-dlg.danger .pn-ic{background:linear-gradient(145deg,#fb7185,#e11d48);box-shadow:inset 0 2px 3px rgba(255,255,255,.45),0 3px 0 #9f1239}',
    '#pn-dlg .pn-ic .material-symbols-outlined{font-size:21px}',
    '#pn-dlg h3{margin:0;font-family:Fredoka,"Plus Jakarta Sans",sans-serif;font-size:17px;font-weight:600;line-height:1.2}',
    '#pn-dlg .pn-sub{margin:0 0 10px;font-size:13px;line-height:1.45;color:var(--c-ink-muted,rgba(255,247,253,.7))}',
    '#pn-dlg textarea{display:block;width:100%;min-height:76px;max-height:40vh;resize:none;box-sizing:border-box;padding:11px 13px;border-radius:16px;border:1.5px solid rgba(139,92,246,.32);background:rgba(139,92,246,.1);color:inherit;font:inherit;font-size:15px;line-height:1.45;outline:0;transition:border-color .15s,box-shadow .15s}',
    '#pn-dlg textarea:focus{border-color:var(--c-pink,#FF5E9C);box-shadow:0 0 0 3px rgba(255,94,156,.22)}',
    '#pn-dlg .pn-meta{display:flex;justify-content:space-between;gap:8px;margin:7px 4px 0;font-size:11.5px;color:var(--c-ink-muted,rgba(255,247,253,.65));min-height:15px}',
    '#pn-dlg .pn-meta .warn{color:#fb7185;font-weight:700}',
    '#pn-dlg .pn-row{display:flex;gap:8px;justify-content:flex-end;margin-top:14px}',
    '#pn-dlg .pn-row button{border:0;cursor:pointer;font:inherit;font-size:14px;font-weight:700;padding:10px 18px;border-radius:14px;transition:transform .12s,opacity .15s}',
    '#pn-dlg .pn-row button:active{transform:scale(.96)}',
    '#pn-dlg .pn-no{background:rgba(139,92,246,.14);color:inherit}',
    '#pn-dlg .pn-ok{color:#fff;background:linear-gradient(145deg,var(--c-pink,#FF5E9C),var(--c-lilac,#8B5CF6));box-shadow:inset 0 2px 3px rgba(255,255,255,.45),0 3px 0 var(--c-lilac-d,#5b2fc0)}',
    '#pn-dlg.danger .pn-ok{background:linear-gradient(145deg,#fb7185,#e11d48);box-shadow:inset 0 2px 3px rgba(255,255,255,.4),0 3px 0 #9f1239}',
    '#pn-dlg .pn-ok:disabled{opacity:.42;cursor:not-allowed;box-shadow:none}',
    '@keyframes pnDlgBg{from{opacity:0}}@keyframes pnDlgIn{from{opacity:0;transform:translateY(18px) scale(.92)}}'
  ].join('\n');

  /* opts: { title, text, icon, value (isi awal → mode edit), okLabel, danger, deadline (ms epoch batas waktu) }
     Hasil: string (mode edit) / true (konfirmasi) / null (batal) */
  function pnAsk(opts) {
    return new Promise((resolve) => {
      const edit = typeof opts.value === 'string';
      const d = document.createElement('div');
      d.id = 'pn-dlg'; if (opts.danger) d.className = 'danger';
      d.setAttribute('role', 'dialog'); d.setAttribute('aria-modal', 'true');
      d.innerHTML =
        '<div class="pn-card">' +
          '<div class="pn-hd"><span class="pn-ic"><span class="material-symbols-outlined">' + (opts.icon || 'edit') + '</span></span><h3></h3></div>' +
          (opts.text ? '<p class="pn-sub"></p>' : '') +
          (edit ? '<textarea rows="3" maxlength="2000" spellcheck="true" enterkeyhint="done"></textarea><div class="pn-meta"><span class="pn-left"></span><span class="pn-cnt"></span></div>' : '') +
          '<div class="pn-row"><button type="button" class="pn-no">Batal</button><button type="button" class="pn-ok"></button></div>' +
        '</div>';
      d.querySelector('h3').textContent = opts.title || '';
      if (opts.text) d.querySelector('.pn-sub').textContent = opts.text;
      const ok = d.querySelector('.pn-ok'), no = d.querySelector('.pn-no');
      ok.textContent = opts.okLabel || (edit ? 'Simpan' : 'Ya');
      const ta = d.querySelector('textarea'), cnt = d.querySelector('.pn-cnt'), left = d.querySelector('.pn-left');
      const prevFocus = document.activeElement;
      let tick = 0, closed = false;
      const done = (v) => {
        if (closed) return; closed = true;
        clearInterval(tick); document.removeEventListener('keydown', onKey, true); d.remove();
        try { prevFocus && prevFocus.focus && prevFocus.focus({ preventScroll: true }); } catch (e) {}
        resolve(v);
      };
      let expired = false;
      const refresh = () => {
        if (!ta) return;
        const v = ta.value.trim();
        ok.disabled = expired || !v || v === opts.value.trim();
        cnt.textContent = ta.value.length + '/2000';
        ta.style.height = 'auto'; ta.style.height = Math.min(ta.scrollHeight + 2, window.innerHeight * 0.4) + 'px';
      };
      const onKey = (e) => {
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(null); }
        else if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
          if (ta && document.activeElement !== ta) return;
          e.preventDefault(); if (!ok.disabled) done(ta ? ta.value.trim() : true);
        }
      };
      no.onclick = () => done(null);
      ok.onclick = () => { if (!ok.disabled) done(ta ? ta.value.trim() : true); };
      d.addEventListener('mousedown', (e) => { if (e.target === d) done(null); });
      document.addEventListener('keydown', onKey, true);
      document.body.appendChild(d);
      if (ta) {
        ta.value = opts.value; ta.addEventListener('input', refresh); refresh();
        if (opts.deadline) {
          const upd = () => {
            const s = Math.max(0, Math.ceil((opts.deadline - Date.now()) / 1000));
            if (s <= 0) { expired = true; left.innerHTML = '<span class="warn">Waktu edit habis</span>'; refresh(); clearInterval(tick); return; }
            left.textContent = 'Sisa waktu edit: ' + s + ' dtk';
          };
          upd(); tick = setInterval(upd, 1000);
        } else left.textContent = 'Enter = simpan · Shift+Enter = baris baru';
        setTimeout(() => { ta.focus({ preventScroll: true }); ta.setSelectionRange(ta.value.length, ta.value.length); }, 60);
      } else setTimeout(() => ok.focus({ preventScroll: true }), 60);
    });
  }
  window.pnAsk = pnAsk;
  const warn = (m) => { try { if (typeof showToast === 'function') return showToast(m, 'error'); } catch (e) {} pnAsk({ title: 'Pemberitahuan', text: m, icon: 'info', okLabel: 'OK' }); };

  const key = () => 'pn_hidden_' + currentUser.username;
  const hidden = () => { try { return JSON.parse(localStorage.getItem(key()) || '[]'); } catch (e) { return []; } };
  const style = document.head.appendChild(document.createElement('style'));
  const paint = () => { if (typeof currentUser !== 'undefined' && currentUser) style.textContent = hidden().map(id => '.chat-bubble-row[data-mid="' + CSS.escape(id) + '"]{display:none!important}').join(''); };
  setInterval(paint, 1500);
  async function act(action, m, group, extra) {
    try {
      const res = await apiCall(action, Object.assign({ username: currentUser.username, messageId: m.id, groupId: group ? activeGroupId : '' }, extra));
      if (!res.success) return warn(res.message || 'Gagal');
      Object.assign(m, res.patch);
      group ? renderGroupMessages() : renderChatMessages();
    } catch (e) { warn('Gagal terhubung ke server'); }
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
    if (mine && !gone && (m.type || 'text') === 'text' && age < 60000) add('edit', 'Edit', async () => {
      const old = String(m.content).replace(/ \(diedit\)$/, '');
      const v = await pnAsk({ title: 'Edit pesan', icon: 'edit', value: old, okLabel: 'Simpan', deadline: new Date(m.createdAt).getTime() + 60000 });
      if (v && v !== old.trim()) act('editMessage', m, group, { content: v });
    });
    add('visibility_off', 'Hapus untuk saya', () => { localStorage.setItem(key(), JSON.stringify(hidden().concat(String(m.id)).slice(-500))); paint(); });
    if (mine && !gone && age < 48 * 3600000) add('delete', 'Hapus untuk semua', async () => { if (await pnAsk({ title: 'Hapus untuk semua?', text: 'Pesan ini akan dihapus dari percakapan semua orang. Tindakan ini tidak bisa dibatalkan.', icon: 'delete', danger: true, okLabel: 'Hapus' })) act('deleteMessage', m, group); });
  }).observe(document.body, { childList: true, subtree: true });
})();

if (typeof window.isLocMsg !== "function") window.isLocMsg = function () { return false; };
