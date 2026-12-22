/* PesanerSSO.init({clientId, redirectUri, apiUrl, scope}); tombol: PesanerSSO.login()
   redirectUri harus memuat SDK ini dan memanggil handleRedirectCallback(). */
window.PesanerSSO = (() => {
  const ORIGIN = 'https://andu.my.id', K = 'pesaner_sso', P = 'pesaner_sso_tx';
  let cfg, listeners = [], native;
  const b64 = a => btoa(String.fromCharCode(...new Uint8Array(a))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const rand = () => b64(crypto.getRandomValues(new Uint8Array(32)));
  const api = async (action, d) => {
    const r = await (await fetch(cfg.apiUrl, { method: 'POST', redirect: 'follow',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action, ...d }) })).json();
    if (!r.success) throw Object.assign(Error(r.message), { code: r.code });
    return r;
  };
  const getSession = () => JSON.parse(localStorage.getItem(K + cfg.clientId) || 'null');
  const save = s => { s ? localStorage.setItem(K + cfg.clientId, JSON.stringify(s)) : localStorage.removeItem(K + cfg.clientId);
    listeners.forEach(f => f(s)); };
  async function finish(code, state) {
    const tx = JSON.parse(localStorage.getItem(P) || 'null');
    if (!tx || tx.state !== state) throw Error('State tidak cocok');
    localStorage.removeItem(P);
    const r = await api('ssoExchange', { code, codeVerifier: tx.verifier, clientId: cfg.clientId, redirectUri: cfg.redirectUri });
    save({ ssoToken: r.ssoToken, profile: r.profile });
    return getSession();
  }
  async function login() {
    if (window.PesanerNativeSSO) return new Promise((ok, no) => { native = { ok, no }; window.PesanerNativeSSO.login(); });
    const tab = window.open('', '_blank'); /* sinkron agar tidak diblokir */
    const verifier = rand(), state = rand();
    const challenge = b64(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
    localStorage.setItem(P, JSON.stringify({ state, verifier }));
    const url = ORIGIN + '/sso.html?' + new URLSearchParams({ client_id: cfg.clientId, redirect_uri: cfg.redirectUri,
      scope: cfg.scope || 'profile', state, code_challenge: challenge });
    if (!tab) return location.assign(url);
    return new Promise((ok, no) => {
      const on = e => {
        if (e.origin !== ORIGIN || e.source !== tab || e.data?.state !== state) return;
        if (e.data.type === 'PESANER_SSO_DENIED') { removeEventListener('message', on); return no(Error('Dibatalkan')); }
        if (e.data.type !== 'PESANER_SSO_CODE') return;
        removeEventListener('message', on);
        tab.postMessage({ type: 'PESANER_SSO_ACK' }, ORIGIN);
        finish(e.data.code, state).then(ok, no);
      };
      addEventListener('message', on);
      tab.location = url;
    });
  }
  return {
    init: c => { cfg = c; },
    _native: r => {
      if (!r.success) return native?.no(Error(r.message));
      save({ ssoToken: r.ssoToken, profile: r.profile }); native?.ok(getSession());
    },
    renderButton: el => {
      const b = document.createElement('button'), i = new Image();
      i.src = ORIGIN + '/assets/piner/piner-loader.webp'; i.width = i.height = 22; i.alt = '';
      b.type = 'button'; b.append(i, 'Masuk dengan Pesaner'); b.onclick = () => login().catch(e => console.warn(e.message));
      b.style.cssText = 'all:initial;display:inline-flex;gap:8px;align-items:center;cursor:pointer;background:#174fd0;color:#fff;font:700 15px system-ui;padding:11px 20px;border-radius:999px';
      el.replaceChildren(b);
    }, login, getSession, isLoggedIn: () => !!getSession(),
    onAuthStateChanged: f => { listeners.push(f); f(getSession()); },
    handleRedirectCallback: async () => {
      const h = new URLSearchParams(location.hash.slice(1));
      if (h.get('error')) { history.replaceState(null, '', location.pathname + location.search); throw Error('Dibatalkan'); }
      if (!h.get('code')) return null;
      history.replaceState(null, '', location.pathname + location.search);
      return finish(h.get('code'), h.get('state'));
    },
    syncProfile: async () => { const s = getSession(); if (!s) return null;
      try { s.profile = (await api('ssoUserInfo', { ssoToken: s.ssoToken })).profile; save(s); return s; }
      catch (e) { if (e.code === 'SESI_HABIS') save(null); throw e; } },
    logout: async () => { const s = getSession(); if (s) await api('ssoRevoke', { ssoToken: s.ssoToken }); save(null); }
  };
})();
