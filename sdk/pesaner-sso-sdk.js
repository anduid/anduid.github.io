/* PesanerSSO.init({clientId, redirectUri, apiUrl, scope, ssoOrigin, timeoutMs}); tombol: PesanerSSO.login()
   redirectUri harus memuat SDK ini dan memanggil handleRedirectCallback(). */
window.PesanerSSO = (() => {
  const ORIGIN = 'https://andu.my.id', K = 'pesaner_sso', P = 'pesaner_sso_tx';
  const CEK_TAB = 350, TUNGGU_TUTUP = 1200, BATAS = 180000;
  let cfg, listeners = [], native = null;
  const galat = (message, code) => Object.assign(Error(message), { code: code || 'SSO_ERROR' });
  const asal = () => {
    try { return new URL(cfg.ssoOrigin || cfg.origin || ORIGIN).origin; }
    catch (e) { throw galat('init() belum dipanggil atau ssoOrigin tidak valid', 'CONFIG'); }
  };
  const batasWaktu = () => Number(cfg.timeoutMs) > 0 ? Number(cfg.timeoutMs) : BATAS;
  const b64 = a => btoa(String.fromCharCode(...new Uint8Array(a))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const rand = () => b64(crypto.getRandomValues(new Uint8Array(32)));
  const api = async (action, d) => {
    let r;
    try {
      r = await (await fetch(cfg.apiUrl, { method: 'POST', redirect: 'follow',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action, ...d }) })).json();
    } catch (e) { throw galat('Gagal terhubung ke server', 'JARINGAN'); }
    if (!r.success) throw galat(r.message, r.code);
    return r;
  };
  const getSession = () => JSON.parse(localStorage.getItem(K + cfg.clientId) || 'null');
  const save = s => { s ? localStorage.setItem(K + cfg.clientId, JSON.stringify(s)) : localStorage.removeItem(K + cfg.clientId);
    listeners.forEach(f => f(s)); };
  async function finish(code, state) {
    let tx = null;
    try { tx = JSON.parse(localStorage.getItem(P) || 'null'); } catch (e) { /* data rusak = tidak ada transaksi */ }
    /* Transaksi TIDAK dihapus bila tidak cocok: callback palsu/basi tidak boleh membatalkan login yang sah. */
    if (!tx || tx.state !== state) throw galat('State tidak cocok', 'BAD_STATE');
    localStorage.removeItem(P);
    const r = await api('ssoExchange', { code, codeVerifier: tx.verifier, clientId: cfg.clientId, redirectUri: cfg.redirectUri });
    save({ ssoToken: r.ssoToken, profile: r.profile });
    return getSession();
  }
  /* Jalur APK (PesanerSsoWebBridge): hasilnya datang lewat _native(). */
  function loginNative() {
    native?.no(galat('Digantikan permintaan login baru', 'USER_CANCELLED'));
    return new Promise((ok, no) => {
      const aktif = {};
      const selesai = fn => v => { if (native !== aktif) return; native = null; clearTimeout(t); fn(v); };
      aktif.ok = selesai(ok); aktif.no = selesai(no);
      const t = setTimeout(() => aktif.no(galat('Waktu login habis', 'TIMEOUT')), batasWaktu());
      native = aktif;
      try { window.PesanerNativeSSO.login(cfg.scope || 'profile'); }
      catch (e) { /* bridge lama: login() tanpa argumen */
        try { window.PesanerNativeSSO.login(); }
        catch (x) { aktif.no(galat('Bridge aplikasi tidak bisa dipanggil', 'BRIDGE_DENIED')); }
      }
    });
  }
  async function login() {
    if (window.PesanerNativeSSO) return loginNative();
    const origin = asal();
    const tab = window.open('', '_blank'); /* sinkron agar tidak diblokir */
    let verifier, state, url;
    try {
      verifier = rand(); state = rand();
      const challenge = b64(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
      localStorage.setItem(P, JSON.stringify({ state, verifier }));
      url = origin + '/sso.html?' + new URLSearchParams({ client_id: cfg.clientId, redirect_uri: cfg.redirectUri,
        scope: cfg.scope || 'profile', state, code_challenge: challenge });
    } catch (e) { tab?.close(); throw galat('Login tidak bisa disiapkan di browser ini', 'SSO_ERROR'); }
    if (!tab) return location.assign(url);
    return new Promise((ok, no) => {
      let settled = false, pantau, tunggu, batas;
      const cleanup = () => { settled = true; removeEventListener('message', on);
        clearInterval(pantau); clearTimeout(tunggu); clearTimeout(batas); };
      const gagal = (message, code) => { if (settled) return; cleanup(); no(galat(message, code)); };
      const on = e => {
        if (settled || e.origin !== origin || e.source !== tab || e.data?.state !== state) return;
        if (e.data.type === 'PESANER_SSO_DENIED') return gagal('Dibatalkan', 'USER_CANCELLED');
        if (e.data.type !== 'PESANER_SSO_CODE') return;
        cleanup(); /* kode sudah diterima: tab yang menutup setelah ini bukan pembatalan */
        tab.postMessage({ type: 'PESANER_SSO_ACK' }, origin);
        finish(e.data.code, state).then(ok, no);
      };
      addEventListener('message', on);
      pantau = setInterval(() => {
        /* tunggu sebentar: pesan sukses bisa masih antre saat tab sudah tertutup */
        if (tab.closed && !tunggu) tunggu = setTimeout(() => gagal('Tab login ditutup sebelum selesai', 'USER_CANCELLED'), TUNGGU_TUTUP);
      }, CEK_TAB);
      batas = setTimeout(() => { if (!tab.closed) tab.close(); gagal('Waktu login habis', 'TIMEOUT'); }, batasWaktu());
      try { tab.location = url; } catch (e) { gagal('Halaman login tidak bisa dibuka', 'SSO_ERROR'); }
    });
  }
  return {
    init: c => { cfg = c; },
    _native: r => {
      const tunggu = native;
      if (!r.success) return tunggu?.no(galat(r.message, r.code));
      save({ ssoToken: r.ssoToken, profile: r.profile }); tunggu?.ok(getSession());
    },
    renderButton: el => {
      const b = document.createElement('button'), i = new Image();
      i.src = asal() + '/assets/piner/piner-loader.webp'; i.width = i.height = 22; i.alt = '';
      b.type = 'button'; b.append(i, 'Masuk dengan Pesaner'); b.onclick = () => login().catch(e => console.warn(e.message));
      b.style.cssText = 'all:initial;display:inline-flex;gap:8px;align-items:center;cursor:pointer;background:#174fd0;color:#fff;font:700 15px system-ui;padding:11px 20px;border-radius:999px';
      el.replaceChildren(b);
    }, login, getSession, isLoggedIn: () => !!getSession(),
    onAuthStateChanged: f => { listeners.push(f); f(getSession()); },
    handleRedirectCallback: async () => {
      const h = new URLSearchParams(location.hash.slice(1));
      if (h.get('error')) { history.replaceState(null, '', location.pathname + location.search); throw galat('Dibatalkan', 'USER_CANCELLED'); }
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
