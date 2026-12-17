/* Ucapan ulang tahun: hanya tanggal 18 Desember (waktu perangkat), khusus akun yangmuliaratu & anpuspita.
 * Menampilkan kartu ucapan + konfeti. Konfeti turun pelan selama tab Beranda (feed) terbuka. */
(function () {
  const USERS = ['yangmuliaratu', 'anpuspita'];
  const COLORS = ['#EC4899', '#8B5CF6', '#F59E0B', '#10B981', '#3B82F6', '#F43F5E', '#FDE047', '#fff'];
  const reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  let done = false, rain = false, cv = null, ctx = null, parts = [], raf = 0, W = 0, H = 0, dpr = 1;

  const isDay = () => { const d = new Date(); return d.getMonth() === 11 && d.getDate() === 18; };
  const isTarget = () => typeof currentUser !== 'undefined' && currentUser &&
    USERS.indexOf(String(currentUser.username || '').toLowerCase()) > -1;
  const feedVisible = () => { const f = document.getElementById('tab-feed'); return !!(f && f.getClientRects().length && !document.hidden); };

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = innerWidth; H = innerHeight;
    cv.width = W * dpr; cv.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  function ensureCanvas() {
    if (cv) return;
    cv = document.createElement('canvas');
    cv.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:2147483001';
    ctx = cv.getContext('2d');
    document.body.append(cv); resize();
    addEventListener('resize', resize);
  }
  function piece(x, y, vx, vy) {
    return { x, y, vx, vy, w: 6 + Math.random() * 7, h: 4 + Math.random() * 6, r: Math.random() * 6.28,
      vr: (Math.random() - .5) * .3, c: COLORS[(Math.random() * COLORS.length) | 0], t: 0, circ: Math.random() < .25 };
  }
  function burst(n) {
    ensureCanvas();
    for (let i = 0; i < n; i++) {
      const left = i % 2 === 0, ang = (50 + Math.random() * 40) * Math.PI / 180, sp = 9 + Math.random() * 10;
      parts.push(piece(left ? 0 : W, H * .8, (left ? 1 : -1) * Math.cos(ang) * sp, -Math.sin(ang) * sp * 1.3));
    }
    start();
  }
  function start() { if (!raf) raf = requestAnimationFrame(loop); }
  function loop() {
    raf = 0;
    if (!cv) return;
    ctx.clearRect(0, 0, W, H);
    if (rain && Math.random() < .5) parts.push(piece(Math.random() * W, -12, (Math.random() - .5) * 1.2, 1.4 + Math.random() * 1.6));
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i];
      p.vy += .22; p.vx *= .992; p.vy = Math.min(p.vy, 4.2 + (p.t < 60 ? 12 : 0));
      p.x += p.vx + Math.sin((p.t += 1) / 12 + p.r) * .6; p.y += p.vy; p.r += p.vr;
      if (p.y > H + 20) { parts.splice(i, 1); continue; }
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r); ctx.fillStyle = p.c;
      if (p.circ) { ctx.beginPath(); ctx.arc(0, 0, p.w / 2, 0, 6.28); ctx.fill(); }
      else ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      ctx.restore();
    }
    if (parts.length || rain) raf = requestAnimationFrame(loop);
    else { removeEventListener('resize', resize); cv.remove(); cv = ctx = null; }
  }
  function setRain(on) { if (reduce) on = false; if (on === rain) return; rain = on; if (on) { ensureCanvas(); start(); } }

  function card() {
    done = true;
    const el = (tag, css, text) => { const e = document.createElement(tag); e.style.cssText = css; if (text) e.textContent = text; return e; };
    const bg = el('div', 'position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;padding:20px;background:rgba(10,6,25,.82)');
    const c = el('div', 'max-width:360px;max-height:90vh;overflow-y:auto;text-align:center;padding:28px 22px;border-radius:28px;color:#fff;background:linear-gradient(145deg,#EC4899,#8B5CF6);box-shadow:0 20px 60px rgba(0,0,0,.45);line-height:1.6');
    const ok = el('button', 'margin-top:18px;padding:12px 28px;border:0;border-radius:999px;background:#fff;color:#7C3AED;font-weight:800', 'Aamiin, terima kasih 💖');
    ok.onclick = () => { bg.remove(); if (!reduce) burst(90); };
    c.append(
      el('div', 'font-size:56px', '🎂'),
      el('div', 'font-size:22px;font-weight:800', 'Selamat Ulang Tahun'),
      el('div', 'font-size:19px;font-weight:700;margin:4px 0 14px', 'Puspita Anugerah Ni’mawati'),
      el('div', 'font-size:14px', 'Semoga di usia yang baru ini kamu selalu diberi kesehatan, kebahagiaan, rezeki yang berkah, dan dimudahkan meraih semua yang kamu cita-citakan. Semoga hari-harimu penuh senyum, seindah namamu. 🌸✨'),
      ok);
    bg.append(c); document.body.append(bg);
    if (!reduce) burst(160);
  }

  setInterval(() => {
    if (!isDay() || !isTarget()) { setRain(false); return; }
    if (!done) card();
    setRain(feedVisible());
  }, 1500);
})();
