(function () {
  'use strict';
  if (window.__anduCallLoaded) return; window.__anduCallLoaded = true;
  const PEER_PREFIX = 'anduos_v5_';          // sama dengan andu OS Telepon agar saling terhubung
  const GUEST_ID_KEY = 'andu_phone_guest_id_v2';
  const PESANER_API = (typeof SCRIPT_URL !== 'undefined') ? SCRIPT_URL : '';
  const phoneBus = null;
  function notifyParent() {}
  window.logCall = function () {};
  window.checkCallReadiness = function () {};

function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function avBg(seed) {
    let h = 0; const t = String(seed || '?');
    for (let i = 0; i < t.length; i++) h = (h * 31 + t.charCodeAt(i)) % 360;
    return `hsl(${h} 38% 40%)`;
  }
  function dayLabel(ts) {
    if (!ts) return 'Sebelumnya';
    const d = new Date(ts), n = new Date();
    const day = x => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
    const diff = Math.round((day(n) - day(d)) / 86400000);
    if (diff <= 0) return 'Hari ini';
    if (diff === 1) return 'Kemarin';
    return d.toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: diff > 300 ? 'numeric' : undefined });
  }
  function icon(id, cls) { return `<svg class="ic ${cls || ''}"><use href="#i-${id}"/></svg>`; }
  function toast(msg){try{if(typeof showToast==='function')showToast(msg);else alert(msg)}catch(e){}}
  
function showNotice(text, isErr) {
    const el = document.getElementById('callNotice');
    const tx = document.getElementById('callNoticeText');
    if (!el || !tx) return;
    tx.textContent = text;
    el.className = 'call-notice show ' + (isErr ? 'err' : 'ok');
  }
  window.hideNotice = function () {
    const el = document.getElementById('callNotice');
    if (el) el.className = 'call-notice';
  };

  
// ===== Audio Synthesizer (DTMF, Ringback, Ringtone, Reject) + Live Visualizer =====
  const DTMF = {
    '1': [697, 1209], '2': [697, 1336], '3': [697, 1477],
    '4': [770, 1209], '5': [770, 1336], '6': [770, 1477],
    '7': [852, 1209], '8': [852, 1336], '9': [852, 1477],
    '*': [941, 1209], '0': [941, 1336], '#': [941, 1477],
  };
  let audioCtx = null;
  function getAudioCtx() {
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return null;
      if (!audioCtx) audioCtx = new Ctx();
      if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
      return audioCtx;
    } catch (e) { return null; }
  }
  function playTone(freqs, dur, vol) {
    const ctx = getAudioCtx();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const g = ctx.createGain();
      g.gain.setValueAtTime(vol || 0.06, now);
      g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      g.connect(ctx.destination);
      freqs.forEach(f => {
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(f, now);
        osc.connect(g);
        osc.start(now);
        osc.stop(now + dur + 0.02);
      });
    } catch (e) {}
  }
  function playDtmf(d) { if (DTMF[d]) playTone(DTMF[d], 0.13, 0.07); }

  let ringbackIv = null;
  function startRingback() {
    stopRingback();
    playTone([425, 450], 0.75, 0.04);
    ringbackIv = setInterval(() => playTone([425, 450], 0.75, 0.04), 2800);
  }
  function stopRingback() { if (ringbackIv) { clearInterval(ringbackIv); ringbackIv = null; } }

  let ringtoneIv = null;
  function startRingtone() {
    stopRingtone();
    const chime = () => {
      playTone([587.3, 880], 0.22, 0.07);
      setTimeout(() => playTone([659.3, 987.8], 0.25, 0.07), 240);
      setTimeout(() => playTone([784, 1174.7], 0.35, 0.07), 500);
    };
    chime();
    ringtoneIv = setInterval(chime, 2400);
  }
  function stopRingtone() { if (ringtoneIv) { clearInterval(ringtoneIv); ringtoneIv = null; } }
  function playRejectBeep() {
    playTone([480, 620], 0.18, 0.06);
    setTimeout(() => playTone([480, 620], 0.18, 0.06), 240);
    setTimeout(() => playTone([480, 620], 0.22, 0.06), 480);
  }

  let vizRaf = 0;
  function startVoiceVisualizer(stream) {
    stopVoiceVisualizer();
    const ctx = getAudioCtx();
    const bars = document.querySelectorAll('#voiceViz span');
    if (!ctx || !stream || !bars.length) return;
    try {
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 32;
      src.connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);
      const loop = () => {
        analyser.getByteFrequencyData(data);
        bars.forEach((b, idx) => {
          const val = data[idx + 1] || 0;
          b.style.height = Math.max(5, Math.min(22, Math.round((val / 255) * 22))) + 'px';
        });
        vizRaf = requestAnimationFrame(loop);
      };
      loop();
    } catch (e) {}
  }
  function stopVoiceVisualizer() {
    if (vizRaf) { cancelAnimationFrame(vizRaf); vizRaf = 0; }
    document.querySelectorAll('#voiceViz span').forEach(b => { b.style.height = '6px'; });
  }

  
// ===========================================================================
  // REAL-TIME DUAL-CHANNEL WEBRTC ENGINE (v5.0)
  // ===========================================================================
  let peer = null;
  let myPeerId = '';
  let myShortId = '';
  let callState = 'idle'; // 'idle' | 'calling' | 'ringing_in' | 'connecting' | 'connected'
  let callWithVideo = false;
  let facingMode = 'user';
  let currentPeerLabel = '';
  let activeCallId = '';
  let localStream = null;
  let activeMediaCall = null;
  let incomingMediaCall = null;
  let pendingAccept = false;
  let sigConn = null;
  let timerIv = null;
  let unansweredTm = null;
  let connectTm = null;
  let retryIv = null;
  let cachePollIv = null;
  let pushSentForCall = false;
  let callSec = 0;
  let ringTm = null;
  let ringPollIv = null;
  let answerTm = null;
  let peerRetryTm = null;

  function stopRingWatch() {
    clearTimeout(ringTm); ringTm = null;
    clearInterval(ringPollIv); ringPollIv = null;
  }
  async function fetchPendingCall(username) {
    const u = new URLSearchParams({ action: 'getPendingCall', username, _: Date.now() });
    const r = await fetch(PESANER_API + '?' + u.toString(), { redirect: 'follow', cache: 'no-store' });
    return r.json();
  }
  function endIncomingAsMissed(msg) {
    const caller = currentPeerLabel;
    window.logCall('Tak Terjawab', '@' + caller);
    notifyParent({ type: 'missed-call', caller });
    cleanupAllCallState(msg || `Panggilan tak terjawab dari @${caller}`, false);
  }
  // Dering dibatasi 45 detik dan berhenti begitu server menyatakan panggilan sudah selesai
  function startRingWatch() {
    stopRingWatch();
    const cid = activeCallId;
    ringTm = setTimeout(() => { if (callState === 'ringing_in' && activeCallId === cid) endIncomingAsMissed(); }, 45000);
    ringPollIv = setInterval(async () => {
      try {
        const j = await fetchPendingCall(resolveOwnShortId());
        if (callState !== 'ringing_in' || activeCallId !== cid) return;
        const c = j && j.success && j.call;
        if (c && c.callId === cid && /^(cancel|cancelled|rejected|ended|missed|expired)$/.test(c.status)) endIncomingAsMissed();
      } catch (e) {}
    }, 3000);
  }
  // Kirim penolakan dalam dua bentuk: bentuk aplikasi, dan bentuk yang dipakai tombol Tolak di notifikasi
  function sendReject(caller, isVideo, callId) {
    sendWebCallSignal(caller, isVideo, 'reject', callId);
    sendWebCallSignal(resolveOwnShortId(), isVideo, 'reject', callId, caller);
  }

  // ===== Server ICE (STUN + TURN) =====
  // Isi dengan alamat Cloudflare Worker (tools/turn-worker). Kosong = hanya STUN.
  const TURN_ENDPOINT = 'https://andu-turn.andhuvatamourgana.workers.dev/';
  const ICE_SERVERS = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }];
  const STUN_ONLY = ICE_SERVERS.slice();
  let iceExpiry = 0;
  let iceJob = null;
  const ICE_CACHE = 'pesaner_ice_v1';
  try {
    const c = JSON.parse(localStorage.getItem(ICE_CACHE) || 'null');
    if (c && c.exp > Date.now() + 600000 && c.list && c.list.length) { ICE_SERVERS.splice(0, ICE_SERVERS.length, ...STUN_ONLY, ...c.list); iceExpiry = c.exp; }
  } catch (e) {}
  window.addEventListener('online', () => { if (Date.now() >= iceExpiry) ensureIce(); });
  function ensureIce() {
    if (!TURN_ENDPOINT || Date.now() < iceExpiry) return Promise.resolve();
    if (!iceJob) {
      iceJob = (async () => {
        const ctl = new AbortController();
        const tm = setTimeout(() => ctl.abort(), 4000);
        try {
          const get = () => fetch(TURN_ENDPOINT, { signal: ctl.signal, cache: 'no-store' }).then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r; });
          const res = await get().catch(() => new Promise(r => setTimeout(r, 400)).then(get));
          if (!res.ok) throw new Error('HTTP ' + res.status);
          const list = [].concat((await res.json()).iceServers || [])
            // port 53 diblokir browser dan hanya memperlambat penyambungan
            .map(x => Object.assign({}, x, { urls: [].concat(x.urls).filter(u => !/:53(\?|$)/.test(u)) }))
            .filter(x => x.urls.length);
          if (!list.length) throw new Error('kosong');
          // diubah di tempat agar koneksi PeerJS berikutnya memakai daftar baru
          ICE_SERVERS.splice(0, ICE_SERVERS.length, ...STUN_ONLY, ...list);
          iceExpiry = Date.now() + 3 * 3600000;
          try { localStorage.setItem(ICE_CACHE, JSON.stringify({ exp: iceExpiry, list })); } catch (e) {}
        } catch (e) {
          console.warn('[Telepon] TURN tidak tersedia, memakai STUN:', e.message);
        } finally {
          clearTimeout(tm);
          iceJob = null;
        }
      })();
    }
    return iceJob;
  }

  // Tes dari konsol: await anduTestTurn()  -> true bila server TURN benar-benar memberi jalur relay
  window.anduTestTurn = async function () {
    await ensureIce();
    const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS, iceTransportPolicy: 'relay' });
    try {
      pc.createDataChannel('tes');
      const found = new Promise(resolve => {
        pc.onicecandidate = e => { if (e.candidate) resolve(true); else resolve(false); };
        setTimeout(() => resolve(false), 8000);
      });
      await pc.setLocalDescription(await pc.createOffer());
      return await found;
    } finally { pc.close(); }
  };

  // Lewat relay TURN bitrate video diturunkan agar lancar dan hemat kuota
  async function tuneSenders(pc) {
    try {
      const stats = await pc.getStats();
      let pair = null;
      stats.forEach(r => { if (r.type === 'transport' && r.selectedCandidatePairId) pair = stats.get(r.selectedCandidatePairId); });
      if (!pair) stats.forEach(r => { if (r.type === 'candidate-pair' && r.nominated && r.state === 'succeeded') pair = r; });
      const relay = !!pair && [pair.localCandidateId, pair.remoteCandidateId].some(id => (stats.get(id) || {}).candidateType === 'relay');
      console.info('[Telepon] jalur:', relay ? 'relay TURN' : 'langsung');
      for (const s of pc.getSenders()) {
        if (!s.track || s.track.kind !== 'video') continue;
        const p = s.getParameters();
        if (!p.encodings || !p.encodings.length) continue;
        p.encodings[0].maxBitrate = relay ? 600000 : 1200000;
        await s.setParameters(p);
      }
    } catch (e) {}
  }

  window.__pnIce = async () => { await ensureIce(); return ICE_SERVERS; };

  function resolveOwnShortId() {
    try {
      const u = JSON.parse(localStorage.getItem('pesaner_user') || 'null');
      if (u && u.username) return String(u.username).toLowerCase().replace(/[^a-z0-9_-]/g, '');
    } catch (e) {}
    let g = '';
    try { g = localStorage.getItem(GUEST_ID_KEY) || ''; } catch (e) {}
    if (!g) {
      g = 'tamu-' + Math.floor(1000 + Math.random() * 9000);
      try { localStorage.setItem(GUEST_ID_KEY, g); } catch (e) {}
    }
    return g;
  }

  function toFullPeerId(raw) {
    const clean = String(raw || '').trim().toLowerCase().replace(/^@/, '').replace(/[^a-z0-9_-]/g, '');
    if (!clean) return '';
    return clean.startsWith(PEER_PREFIX) ? clean : (PEER_PREFIX + clean);
  }
  function toShortId(fullId) {
    return String(fullId || '').replace(new RegExp('^' + PEER_PREFIX), '');
  }

  function sendSig(msg) {
    if (sigConn && sigConn.open) {
      try { sigConn.send(msg); } catch (e) {}
    }
  }

  async function sendWebCallSignal(toUsername, withVideo, eventType, callId, fromUsername) {
    const targetClean = String(toUsername || '').trim().toLowerCase().replace(/^@/, '');
    const fromClean = String(fromUsername || myShortId || resolveOwnShortId() || '').trim().toLowerCase().replace(/^@/, '');
    if (!targetClean || !fromClean) return { pushSent: false };
    if (eventType !== 'test' && targetClean === fromClean) return { pushSent: false };
    // v7: sinyal lewat RTDB (WebSocket/SSE) -> dering di penerima ~0,1-0,4 dtk tanpa menunggu Apps Script
    try { if (window.__pnCall) window.__pnCall.mirror(eventType, targetClean, fromClean, callId || activeCallId, withVideo); } catch (e) {}
    // cancel ke server (FCM) hanya perlu bila push dering memang terkirim
    if (eventType === 'cancel' && !pushSentForCall) return { pushSent: false };
    const payload = {
      action: 'notifyWebCall',
      fromUsername: fromClean,
      toUsername: targetClean,
      callId: callId || activeCallId || ('call_' + Date.now()),
      video: withVideo ? '1' : '0',
      callEvent: eventType || 'ring'
    };
    try {
      const res = await fetch(PESANER_API, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(payload),
        redirect: 'follow'
      });
      const j = await res.json().catch(() => null);
      if (j && j.success) return j;
    } catch (e) {}
    // Fallback otomatis via GET jika POST terkena kendala deployment lama
    try {
      const q = new URLSearchParams(payload);
      const res2 = await fetch(PESANER_API + '?' + q.toString(), { redirect: 'follow' });
      return await res2.json().catch(() => ({ pushSent: false }));
    } catch (e) {
      return { pushSent: false };
    }
  }

  function setCallHudUI(statusText, isConnected) {
    const badge = document.getElementById('voiceStatusBadge');
    const av = document.getElementById('voiceAvatar');
    const peerLbl = document.getElementById('callPeerLabel');
    const timerEl = document.getElementById('callTimer');

    if (badge) {
      badge.textContent = isConnected ? String(statusText).replace(/^Terhubung • /, '') : statusText;
      badge.classList.toggle('wait', !isConnected);
    }
    if (av) av.classList.toggle('ringing', !isConnected);
    if (peerLbl) peerLbl.textContent = isConnected ? `Terhubung • @${currentPeerLabel}` : statusText;
    if (timerEl && !isConnected) timerEl.textContent = statusText.includes('Berdering') ? 'Berdering' : 'Menunggu';
  }

  function startConnectedTimer() {
    if (timerIv) return;
    callState = 'connected';
    stopRingback();
    stopRingtone();
    clearTimeout(unansweredTm);
    clearTimeout(connectTm);
    clearInterval(retryIv); retryIv = null;
    clearInterval(cachePollIv); cachePollIv = null;
    stopRingWatch();
    clearTimeout(answerTm); answerTm = null;
    callSec = 0;

    const tick = () => {
      const mm = String(Math.floor(callSec / 60)).padStart(2, '0');
      const ss = String(callSec % 60).padStart(2, '0');
      const tStr = `${mm}:${ss}`;
      document.getElementById('callTimer').textContent = tStr;
      setCallHudUI(`Terhubung • ${tStr}`, true);
      notifyParent({ type: 'call-tick', peer: currentPeerLabel, timer: tStr });
      callSec++;
    };
    tick();
    timerIv = setInterval(tick, 1000);
    notifyParent({ type: 'call-connected', peer: currentPeerLabel, timer: '00:00' });
  }

  function showActiveCallCard(peerShort, withVideo, initialStatus) {
    currentPeerLabel = peerShort;
    callWithVideo = !!withVideo;
    const card = document.getElementById('activeCallCard');
    card.classList.remove('ended');
    card.style.display = 'flex';
    document.getElementById('voicePeerName').textContent = '@' + peerShort;
    const av = document.getElementById('voiceAvatar');
    av.textContent = peerShort.slice(0, 1).toUpperCase();
    av.style.background = avBg(peerShort);
    document.getElementById('voiceStage').classList.toggle('show', !withVideo);
    document.getElementById('videoStage').classList.toggle('show', !!withVideo);
    document.getElementById('csSpacer').style.display = withVideo ? '' : 'none';
    document.getElementById('ctlCam').style.display = withVideo ? '' : 'none';
    document.getElementById('ctlFlip').style.display = withVideo ? '' : 'none';
    document.getElementById('ctlVid').style.display = withVideo ? 'none' : '';
    spkLoud = true;
    document.getElementById('btnSpk').classList.remove('off');
    document.getElementById('lblSpk').textContent = 'Speaker';
    document.getElementById('btnMute').classList.remove('off');
    document.getElementById('btnCam').classList.remove('off');
    document.getElementById('lblMute').textContent = 'Senyapkan';
    document.getElementById('lblCam').textContent = 'Kamera';
    setCallHudUI(initialStatus, false);
    camOff = false; micOff = false;
    if (localStream) localStream.getTracks().forEach(watchTrack);
    showLocal();
    keepAwake();
  }

  // Pindah speaker telepon (earpiece) <-> loudspeaker. Hanya jalan bila browser/HP menyediakan earpiece sebagai output.
  let spkLoud = true;
  window.toggleSpeaker = async function () {
    const els = [document.getElementById('remoteAudio'), document.getElementById('remoteVideo')].filter(x => x && typeof x.setSinkId === 'function');
    let outs = [];
    try { outs = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'audiooutput'); } catch (e) {}
    const isEar = d => /earpiece|handset|receiver|telepon|phone/i.test(d.label) && !/speaker/i.test(d.label);
    const ear = outs.find(isEar);
    const loud = outs.find(d => /speaker/i.test(d.label) && !isEar(d)) || outs.find(d => d.deviceId === 'default' || !isEar(d));
    if (!els.length || !ear || !loud) {
      toast('HP/browser ini belum mengizinkan pindah ke speaker telepon. Pakai headset, atau turunkan volume panggilan.');
      return;
    }
    const to = spkLoud ? ear : loud;
    try {
      await Promise.all(els.map(el => el.setSinkId(to.deviceId)));
      spkLoud = !spkLoud;
      document.getElementById('btnSpk').classList.toggle('off', !spkLoud);
      document.getElementById('lblSpk').textContent = spkLoud ? 'Speaker' : 'Telepon';
    } catch (e) {
      toast('Gagal memindahkan suara: ' + (e && e.message || e));
    }
  };

  let redialInfo = null;
  function showCallEnded(target, video, msg) {
    let label = msg;
    if (/tidak dijawab|tidak merespons|offline/i.test(msg)) label = 'Tidak dijawab';
    else if (/ditolak|menolak/i.test(msg)) label = 'Ditolak';
    else if (/panggilan lain/i.test(msg)) label = 'Sedang sibuk';
    else label = 'Tidak tersambung';
    redialInfo = { target, video };
    const card = document.getElementById('activeCallCard');
    document.getElementById('voicePeerName').textContent = '@' + target;
    const av = document.getElementById('voiceAvatar');
    av.textContent = target.slice(0, 1).toUpperCase(); av.style.background = avBg(target); av.classList.remove('ringing');
    document.getElementById('voiceStatusBadge').textContent = label;
    card.classList.add('ended');
    card.style.display = 'flex';
  }
  window.closeCallEnded = function () {
    const card = document.getElementById('activeCallCard');
    if (!card) return;
    card.classList.remove('ended');
    if (callState === 'idle') card.style.display = 'none';
  };
  window.redialCall = function () {
    if (!redialInfo) return;
    const info = redialInfo; redialInfo = null;
    closeCallEnded();
    document.getElementById('peerTargetInput').value = info.target;
    window.startWebRtcCall(!!info.video);
  };

  function cleanupAllCallState(noticeMsg, isErr) {
    vsReset();
    const wasOutgoing = callState === 'calling';
    const endTarget = currentPeerLabel, endVideo = callWithVideo;
    stopRingback();
    stopRingtone();
    stopVoiceVisualizer();
    releaseAwake();
    clearInterval(timerIv); timerIv = null;
    clearTimeout(unansweredTm); unansweredTm = null;
    clearTimeout(connectTm); connectTm = null;
    clearInterval(retryIv); retryIv = null;
    clearInterval(cachePollIv); cachePollIv = null;
    stopRingWatch();
    clearTimeout(answerTm); answerTm = null;
    if (activeCallId) window.AnduCalls.done(activeCallId, currentPeerLabel);
    pendingAccept = false;
    pushSentForCall = false;
    activeCallId = '';
    callState = 'idle';

    if (localStream) {
      localStream.getTracks().forEach(t => t.stop());
      localStream = null;
    }
    if (activeMediaCall) { try { activeMediaCall.close(); } catch (e) {} activeMediaCall = null; }
    if (incomingMediaCall) { try { incomingMediaCall.close(); } catch (e) {} incomingMediaCall = null; }
    const oldSig = sigConn; sigConn = null;
    if (oldSig) { setTimeout(() => { try { oldSig.close(); } catch (e) {} }, 180); }

    const rv = document.getElementById('remoteVideo'); if (rv) rv.srcObject = null;
    const lv = document.getElementById('localVideo'); if (lv) lv.srcObject = null;
    const ra = document.getElementById('remoteAudio'); if (ra) ra.srcObject = null;

    document.getElementById('ringModal').classList.remove('show');
    document.getElementById('activeCallCard').style.display = 'none';
    notifyParent({ type: 'call-ended' });

    if (wasOutgoing && isErr && noticeMsg && endTarget) { showCallEnded(endTarget, endVideo, noticeMsg); return; }
    if (noticeMsg) {
      showNotice(noticeMsg, !!isErr);
      toast(noticeMsg);
    }
  }

  function bindMediaStream(call) {
    activeMediaCall = call;
    call.on('stream', (remoteStream) => {
      const rv = document.getElementById('remoteVideo');
      const ra = document.getElementById('remoteAudio');
      if (rv) {
        // Video hanya untuk gambar; suara diputar lewat <audio> agar tidak dobel/terblokir
        if (callWithVideo) { rv.muted = true; if (rv.srcObject !== remoteStream) rv.srcObject = remoteStream; playEl(rv); }
        else rv.srcObject = null;
      }
      if (ra) {
        ra.srcObject = remoteStream;
        ra.muted = false; ra.volume = 1;
        const tryPlay = () => ra.play().catch(() => {
          toast('Ketuk layar untuk mengaktifkan suara');
          const unlock = () => {
            ra.play().catch(() => {});
            document.removeEventListener('click', unlock);
            document.removeEventListener('touchstart', unlock);
          };
          document.addEventListener('click', unlock);
          document.addEventListener('touchstart', unlock);
        });
        tryPlay();
      }
      if (!callWithVideo) startVoiceVisualizer(remoteStream);
      startConnectedTimer();
      setTimeout(() => { if (activeMediaCall === call && call.peerConnection) tuneSenders(call.peerConnection); }, 2000);
    });
    const pc = call.peerConnection;
    if (pc) vsHook(pc);
    if (pc) pc.addEventListener('iceconnectionstatechange', () => {
      if (activeMediaCall !== call) return;
      const st = pc.iceConnectionState;
      clearTimeout(call.__netTm);
      if (st === 'disconnected' || st === 'failed') {
        showNotice('Jaringan tidak stabil, menyambung ulang…', true);
        call.__netTm = setTimeout(() => {
          if (activeMediaCall === call && callState !== 'idle') cleanupAllCallState('Koneksi terputus', true);
        }, 20000);
      } else if (st === 'connected' || st === 'completed') {
        window.hideNotice();
        resumeCall();
        tuneSenders(pc);
      }
    });
    call.on('close', () => {
      if (callState === 'connected') {
        cleanupAllCallState(`Panggilan dengan @${currentPeerLabel} selesai`, false);
      }
    });
    call.on('error', () => {
      if (callState !== 'idle') {
        cleanupAllCallState('Koneksi audio/video terputus', true);
      }
    });
  }

  function triggerIncomingRing(from, isVid, callId, callerName, sentAt) {
    if (callState !== 'idle') return;
    if (window.pnKontakBlocked && window.pnKontakBlocked(from)) return;   // hanya kontak (saling follow) yang boleh menelepon
    if (window.AnduCalls.isDead(callId, String(from || '').replace(/^@/, ''), sentAt)) return;
    callState = 'ringing_in';
    callWithVideo = !!isVid;
    currentPeerLabel = String(from || '').replace(/^@/, '');
    activeCallId = String(callId || ('call_' + Date.now()));
    const disp = callerName || ('@' + currentPeerLabel);

    document.getElementById('ringTypeLabel').textContent = callWithVideo ? 'Panggilan video andu' : 'Panggilan suara andu';
    document.getElementById('ringCallerName').textContent = disp;
    const rav = document.getElementById('ringAvatar');
    rav.textContent = String(disp).replace(/^@/, '').slice(0, 1).toUpperCase() || '?';
    rav.style.background = avBg(currentPeerLabel);
    closeCallEnded();
    document.getElementById('ringModal').classList.add('show');
    startRingtone();
    startRingWatch();
    ensureIce();
    notifyParent({ type: 'incoming-call', caller: currentPeerLabel, callerName: disp, video: callWithVideo, callId: activeCallId });
  }

  function bindSignalConn(conn, isCaller) {
    sigConn = conn;
    conn.on('data', (msg) => {
      if (!msg || typeof msg !== 'object') return;
      const sig = msg.sig;
      const from = msg.from || toShortId(conn.peer);
      if (vsHandle(sig, msg, conn)) return;

      if (sig === 'ring' && !isCaller) {
        if (callState === 'connecting' && msg.callId === activeCallId) {
          try { conn.send({ sig: 'accepted', from: myShortId }); } catch (e) {}
          return;
        }
        if (callState === 'idle' && window.AnduCalls.wasRejected(msg.callId)) {
          try { conn.send({ sig: 'rejected', from: myShortId }); } catch (e) {}
          return;
        }
        if (callState !== 'idle' && activeCallId && msg.callId && activeCallId !== msg.callId) {
          try { conn.send({ sig: 'busy', from: myShortId }); } catch (e) {}
          setTimeout(() => { try { conn.close(); } catch (e) {} }, 150);
          return;
        }
        try { conn.send({ sig: 'ringing', from: myShortId }); } catch (e) {}
        if (callState === 'idle') {
          triggerIncomingRing(from, !!msg.video, msg.callId || '', msg.callerName || '');
        }
      }
      else if (sig === 'ringing' && isCaller && callState === 'calling') {
        clearTimeout(connectTm);
        clearInterval(retryIv); retryIv = null;
        setCallHudUI(`Berdering di @${currentPeerLabel}…`, false);
      }
      else if (sig === 'busy' && isCaller) {
        playRejectBeep();
        cleanupAllCallState(`@${currentPeerLabel} sedang dalam panggilan lain`, true);
      }
      else if (sig === 'rejected' && isCaller) {
        playRejectBeep();
        window.logCall('Ditolak Penerima', '@' + currentPeerLabel);
        cleanupAllCallState(`Panggilan ditolak oleh @${currentPeerLabel}`, true);
      }
      else if (sig === 'accepted' && isCaller && callState === 'calling') {
        stopRingback();
        clearTimeout(unansweredTm);
        setCallHudUI(`Menyambungkan suara @${currentPeerLabel}…`, false);
        if (!answerTm) answerTm = setTimeout(() => { if (callState === 'calling') cleanupAllCallState(`Gagal tersambung ke @${currentPeerLabel}`, true); }, 30000);
      }
      else if (sig === 'cancelled' && !isCaller) {
        if (callState === 'ringing_in' || callState === 'connecting') endIncomingAsMissed();
      }
      else if (sig === 'ended') {
        if (callState !== 'idle') {
          cleanupAllCallState(`Panggilan diakhiri oleh @${currentPeerLabel}`, false);
        }
      }
    });

    conn.on('close', () => {
      if (sigConn !== conn) return;
      if (callState === 'ringing_in' || callState === 'connecting') {
        endIncomingAsMissed(`Panggilan dibatalkan oleh @${currentPeerLabel}`);
      } else if (callState === 'calling') {
        playRejectBeep();
        cleanupAllCallState(`@${currentPeerLabel} menutup atau menolak panggilan`, true);
      } else if (callState === 'connected') {
        cleanupAllCallState(`Panggilan dengan @${currentPeerLabel} berakhir`, false);
      }
    });
  }

  function initPeer(forceRebuild) {
    if (typeof window.Peer !== 'function') {
      setTimeout(() => initPeer(forceRebuild), 300);
      return;
    }
    const desiredShort = resolveOwnShortId();
    const desiredFull = PEER_PREFIX + desiredShort;
    if (peer && !peer.destroyed && !forceRebuild && peer.anduWanted === desiredFull) return;
    clearTimeout(peerRetryTm);
    myPeerId = '';
    if (peer && !peer.destroyed) { try { peer.destroy(); } catch (e) {} }

    myShortId = desiredShort;
    document.getElementById('myCallId').textContent = 'Menghubungkan…';
    document.getElementById('rtcDot').className = 'dot-offline';

    peer = new window.Peer(desiredFull, {
      debug: 0,
      config: { iceServers: ICE_SERVERS, iceCandidatePoolSize: 1 }
    });

    peer.anduWanted = desiredFull;
    peer.on('disconnected', () => {
      const p = peer;
      setTimeout(() => { if (p === peer && !p.destroyed && p.disconnected) p.reconnect(); }, 1500);
    });

    peer.on('open', (id) => {
      myPeerId = id;
      myShortId = toShortId(id);
      document.getElementById('myCallId').textContent = myShortId;
      document.getElementById('rtcDot').className = 'dot-online';
      notifyParent({ type: 'phone-ready', callId: myShortId });
      window.checkCallReadiness();
    });

    peer.on('error', (err) => {
      if (err && err.type === 'peer-unavailable') {
        if (callState === 'calling') {
          if (sigConn && !sigConn.open) sigConn.__at = 0;
          if (pushSentForCall) {
            setCallHudUI(`Push terkirim ke @${currentPeerLabel} — menunggu dibuka…`, false);
          } else {
            setTimeout(() => {
              if (callState === 'calling' && (!sigConn || !sigConn.open) && !pushSentForCall) {
                playRejectBeep();
                cleanupAllCallState(`@${currentPeerLabel} sedang offline / belum membuka andu OS`, true);
              }
            }, 3200);
          }
        }
        return;
      }
      if (err && err.type === 'unavailable-id') {
        // ID lama masih dipegang sesi sebelumnya: coba lagi dengan ID yang SAMA agar penelpon tetap menemukan kita
        document.getElementById('myCallId').textContent = 'Menunggu sesi lama / tab lain…';
        clearTimeout(peerRetryTm);
        peerRetryTm = setTimeout(() => initPeer(true), 4000);
        return;
      }
      if (callState === 'idle') {
        document.getElementById('myCallId').textContent = 'Menyambung ulang…';
        document.getElementById('rtcDot').className = 'dot-offline';
      }
    });

    peer.on('connection', (conn) => bindSignalConn(conn, false));

    peer.on('call', (call) => {
      const sameCall = call.metadata && call.metadata.callId === activeCallId;
      if (callState === 'connected' || callState === 'calling' || (callState !== 'idle' && !sameCall && call.metadata && call.metadata.callId)) {
        try { call.close(); } catch (e) {}
        return;
      }
      incomingMediaCall = call;
      call.on('close', () => { if (incomingMediaCall === call) incomingMediaCall = null; });
      const from = (call.metadata && call.metadata.from) || toShortId(call.peer);
      const isVid = !!(call.metadata && call.metadata.video);
      const cid = (call.metadata && call.metadata.callId) || '';

      if (pendingAccept && localStream) {
        pendingAccept = false;
        call.answer(localStream);
        bindMediaStream(call);
        return;
      }
      if (callState === 'idle') {
        triggerIncomingRing(from, isVid, cid, '');
      }
    });
  }

  window.startWebRtcCall = async function (withVideo) {
    if (callState !== 'idle') { toast('Sedang ada panggilan berlangsung'); return; }
    const rawTarget = document.getElementById('peerTargetInput')?.value || '';
    const targetFull = toFullPeerId(rawTarget);
    const targetShort = toShortId(targetFull);
    if (!targetFull) { toast('Masukkan username atau ID tujuan'); return; }
    if (!peer || !myPeerId) { toast('Jaringan Telepon andu belum siap'); return; }
    if (targetFull === myPeerId) { toast('Tidak dapat memanggil akun sendiri'); return; }

    window.hideNotice();
    facingMode = 'user';
    const _iceP = ensureIce();
    if (callState !== 'idle') return;
    try {
      localStream = await getCallMedia(withVideo);
    } catch (e) {
      showNotice('Izin mikrofon/kamera ditolak peramban. Klik ikon gembok di bilah alamat untuk mengizinkan.', true);
      return;
    }
    await Promise.race([_iceP, new Promise(r => setTimeout(r, 1500))]); // TURN lambat? lanjut dulu, jangan tunda dering
    if (callState !== 'idle') { try { localStream.getTracks().forEach(t => t.stop()); } catch (e) {} localStream = null; return; }

    const lv = document.getElementById('localVideo');
    if (lv && withVideo) lv.srcObject = localStream;

    callState = 'calling';
    activeCallId = 'call_' + Date.now() + '_' + Math.floor(100 + Math.random() * 899);
    pushSentForCall = false;
    showActiveCallCard(targetShort, withVideo, `Menghubungi @${targetShort}…`);
    startRingback();
    window.logCall(withVideo ? 'andu Video Keluar' : 'andu Suara Keluar', '@' + targetShort);

    const attemptPeerConnect = () => {
      if (callState !== 'calling' || (sigConn && sigConn.open)) return;
      // jangan menumpuk koneksi selagi percobaan sebelumnya masih berjalan
      if (sigConn && Date.now() - (sigConn.__at || 0) < 8000) return;
      const conn = peer.connect(targetFull, {
        reliable: true,
        metadata: { kind: 'andu-call-sig', from: myShortId, callId: activeCallId, video: !!withVideo }
      });
      conn.__at = Date.now();
      bindSignalConn(conn, true);
      conn.on('open', () => {
        if (sigConn !== conn) { try { conn.close(); } catch (e) {} return; }
        clearTimeout(connectTm);
        clearInterval(retryIv); retryIv = null;
        if (callState !== 'calling') return;
        sendSig({ sig: 'ring', from: myShortId, callId: activeCallId, video: !!withVideo });
        const mediaCall = peer.call(targetFull, localStream, {
          metadata: { video: !!withVideo, from: myShortId, callId: activeCallId }
        });
        bindMediaStream(mediaCall);
      });
    };

    attemptPeerConnect();
    sendWebCallSignal(targetShort, withVideo, 'ring', activeCallId).then((res) => {
      if (callState !== 'calling') return;
      if (res && res.pushSent) {
        pushSentForCall = true;
        if (!sigConn || !sigConn.open) {
          setCallHudUI(`Notifikasi dering dikirim ke @${targetShort}…`, false);
        }
        clearTimeout(connectTm);
        clearInterval(retryIv);
        retryIv = setInterval(attemptPeerConnect, 1800);
      }
    });

    // Polling CacheService tiap 2.5 detik agar penolakan dari tombol Push Notif langsung terdeteksi!
    clearInterval(cachePollIv);
    cachePollIv = setInterval(async () => {
      if (callState !== 'calling') { clearInterval(cachePollIv); return; }
      try {
        const u = new URLSearchParams({ action: 'getPendingCall', username: targetShort });
        const r = await fetch(PESANER_API + '?' + u.toString(), { redirect: 'follow' });
        const j = await r.json();
        if (j && j.success && j.call && j.call.callId === activeCallId && j.call.status === 'rejected') {
          playRejectBeep();
          window.logCall('Ditolak Penerima', '@' + targetShort);
          cleanupAllCallState(`Panggilan ditolak oleh @${targetShort}`, true);
        } else if (j && j.success && j.call && j.call.callId === activeCallId && j.call.status === 'accepted' && callState === 'calling') {
          // Penerima sedang menyambung: jangan dianggap tidak dijawab
          clearTimeout(unansweredTm);
          stopRingback();
          setCallHudUI(`Menyambungkan @${targetShort}…`, false);
          if (!answerTm) answerTm = setTimeout(() => { if (callState === 'calling') cleanupAllCallState(`Gagal tersambung ke @${targetShort}`, true); }, 30000);
        }
      } catch (e) {}
    }, (window.__pnRtOk && window.__pnRtOk()) ? 6000 : 2500); // RTDB hidup -> status ditolak/diterima datang realtime

    connectTm = setTimeout(() => {
      if (callState === 'calling' && (!sigConn || !sigConn.open) && !pushSentForCall) {
        playRejectBeep();
        cleanupAllCallState(`@${targetShort} tidak merespons (offline / belum membuka andu OS)`, true);
      }
    }, 11000);

    unansweredTm = setTimeout(() => {
      if (callState === 'calling') {
        sendSig({ sig: 'cancelled', from: myShortId });
        sendWebCallSignal(targetShort, withVideo, 'cancel', activeCallId);
        playRejectBeep();
        cleanupAllCallState(`Tidak dijawab oleh @${targetShort}`, true);
      }
    }, 45000);
  };

  window.acceptIncomingCall = async function () {
    if (callState !== 'ringing_in') return; // klik/pesan ganda diabaikan
    callState = 'connecting';
    const cid = activeCallId;
    stopRingtone();
    stopRingWatch();
    document.getElementById('ringModal').classList.remove('show');
    window.hideNotice();

    let stream;
    try {
      stream = await getCallMedia(callWithVideo);
    } catch (e) {
      if (callState !== 'connecting' || activeCallId !== cid) return;
      // Jangan menolak otomatis: beri kesempatan mengizinkan mikrofon lalu ketuk Terima lagi
      callState = 'ringing_in';
      document.getElementById('ringModal').classList.add('show');
      showNotice('Mikrofon/kamera belum bisa diakses. Izinkan aksesnya lalu ketuk Terima lagi.', true);
      toast('Izinkan mikrofon, lalu ketuk Terima lagi');
      startRingWatch();
      return;
    }
    if (callState !== 'connecting' || activeCallId !== cid) { stream.getTracks().forEach(t => t.stop()); return; }
    await ensureIce();
    if (callState !== 'connecting' || activeCallId !== cid) { stream.getTracks().forEach(t => t.stop()); return; }
    localStream = stream;
    facingMode = 'user';
    window.AnduCalls.done(cid, currentPeerLabel, 'accept');

    const lv = document.getElementById('localVideo');
    if (lv && callWithVideo) lv.srcObject = localStream;

    sendSig({ sig: 'accepted', from: myShortId });
    sendWebCallSignal(currentPeerLabel, callWithVideo, 'accept', cid);
    showActiveCallCard(currentPeerLabel, callWithVideo, `Menyambungkan @${currentPeerLabel}…`);
    window.logCall(callWithVideo ? 'andu Video Masuk' : 'andu Suara Masuk', '@' + currentPeerLabel);
    
    answerTm = setTimeout(() => {
      if (callState === 'connecting') cleanupAllCallState('Panggilan tidak tersambung — penelpon mungkin sudah menutup', true);
    }, 30000);

    if (incomingMediaCall) {
      const c = incomingMediaCall;
      incomingMediaCall = null;
      c.answer(localStream);
      bindMediaStream(c);
    } else {
      pendingAccept = true;
    }
  };

  window.rejectIncomingCall = function () {
    if (callState !== 'ringing_in') return;
    const caller = currentPeerLabel;
    window.AnduCalls.done(activeCallId, caller, 'reject');
    sendSig({ sig: 'rejected', from: myShortId });
    sendReject(caller, callWithVideo, activeCallId);
    window.logCall('Ditolak', '@' + caller);
    cleanupAllCallState(`Anda menolak panggilan dari @${caller}`, false);
  };

  window.endWebRtcCall = function () {
    if (callState === 'calling') {
      const target = currentPeerLabel;
      const cid = activeCallId;
      const isVid = callWithVideo;
      sendSig({ sig: 'cancelled', from: myShortId });
      if (target) sendWebCallSignal(target, isVid, 'cancel', cid);
      cleanupAllCallState('Panggilan dibatalkan', false);
    } else if (callState === 'connected' || callState === 'connecting') {
      sendSig({ sig: 'ended', from: myShortId });
      cleanupAllCallState('Panggilan diakhiri', false);
    } else {
      cleanupAllCallState('', false);
    }
  };

  window.toggleMute = function () {
    if (!localStream) return;
    const track = localStream.getAudioTracks()[0]; if (!track) return;
    track.enabled = !track.enabled;
    micOff = !track.enabled;
    document.getElementById('btnMute').classList.toggle('off', !track.enabled);
    document.getElementById('lblMute').textContent = track.enabled ? 'Senyapkan' : 'Bunyikan';
  };
  // ===== Kamera & mikrofon: ganti, pulihkan, jaga tetap hidup =====
  let mediaBusy = false;
  let camOff = false;
  let micOff = false;
  let wakeLock = null;

  const videoConstraints = extra => Object.assign({ width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 24, max: 30 } }, extra);
  const inCall = cid => callState !== 'idle' && activeCallId === cid && !!localStream;

  function playEl(el) { if (el && el.srcObject) { const p = el.play(); if (p) p.catch(() => {}); } }

  function showLocal() {
    const lv = document.getElementById('localVideo');
    if (!lv || !localStream || !callWithVideo) return;
    lv.muted = true;
    lv.srcObject = new MediaStream(localStream.getTracks()); // objek baru agar preview tidak membeku
    lv.style.transform = facingMode === 'user' ? 'scaleX(-1)' : 'none';
    playEl(lv);
  }

  function senderFor(kind) {
    const pc = activeMediaCall && activeMediaCall.peerConnection;
    if (!pc) return null;
    const t = pc.getTransceivers().find(x => x.receiver && x.receiver.track && x.receiver.track.kind === kind);
    return t ? t.sender : null;
  }

  async function useTrack(track) {
    const kind = track.kind;
    localStream.getTracks().filter(t => t.kind === kind && t !== track).forEach(t => { localStream.removeTrack(t); t.stop(); });
    if (!localStream.getTracks().includes(track)) localStream.addTrack(track);
    track.enabled = kind === 'video' ? !camOff : !micOff;
    watchTrack(track);
    const sender = senderFor(kind);
    if (sender) await sender.replaceTrack(track);
    if (kind === 'video') showLocal();
  }

  // Sistem bisa merebut kamera/mik (layar mati, telepon GSM, aplikasi lain): ambil lagi
  function watchTrack(track) {
    if (track.__watched) return;
    track.__watched = true;
    const check = () => {
      if (localStream && localStream.getTracks().includes(track) && (track.readyState === 'ended' || track.muted)) recoverMedia();
    };
    track.addEventListener('ended', () => setTimeout(check, 500));
    track.addEventListener('mute', () => setTimeout(check, 3000));
  }

  async function openCamera(facing, avoidId) {
    const tries = [{ facingMode: { exact: facing } }];
    try {
      const cams = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput' && d.deviceId);
      const i = cams.findIndex(d => d.deviceId === avoidId);
      if (avoidId && cams.length > 1) tries.push({ deviceId: { exact: cams[(i + 1) % cams.length].deviceId } });
    } catch (e) {}
    if (!avoidId) tries.push({ facingMode: facing }, {});
    let lastErr;
    for (const c of tries) {
      try {
        const s = await navigator.mediaDevices.getUserMedia({ audio: false, video: videoConstraints(c) });
        return s.getVideoTracks()[0];
      } catch (e) { lastErr = e; }
    }
    throw lastErr || new Error('Kamera tidak tersedia');
  }

  // Kamera lama WAJIB dimatikan dulu: banyak HP tidak bisa membuka dua kamera sekaligus
  async function restartCamera(facing, switching) {
    const cid = activeCallId;
    const old = localStream.getVideoTracks()[0];
    const oldId = old && old.getSettings ? old.getSettings().deviceId : '';
    if (old) old.stop();
    let track, failed = false;
    try {
      track = await openCamera(facing, switching ? oldId : '');
    } catch (e) {
      failed = true;
      if (!inCall(cid)) return false;
      try { track = await openCamera(facingMode, ''); } catch (e2) { return false; }
    }
    if (!inCall(cid)) { track.stop(); return false; }
    if (!failed) facingMode = facing;
    await useTrack(track);
    return !failed;
  }

  async function recoverMedia() {
    if (mediaBusy || document.hidden || callState === 'idle' || !localStream) return;
    mediaBusy = true;
    const cid = activeCallId;
    try {
      const a = localStream.getAudioTracks()[0];
      if (a && (a.readyState === 'ended' || a.muted)) {
        const s = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
        if (inCall(cid)) await useTrack(s.getAudioTracks()[0]);
        else s.getTracks().forEach(t => t.stop());
      }
      if (callWithVideo && inCall(cid)) {
        const v = localStream.getVideoTracks()[0];
        if (!v || v.readyState === 'ended' || v.muted) await restartCamera(facingMode, false);
      }
    } catch (e) {
      console.warn('[Telepon] gagal memulihkan media:', e);
    } finally {
      mediaBusy = false;
    }
  }

  async function keepAwake() {
    try {
      if (!navigator.wakeLock || document.hidden || callState === 'idle' || (wakeLock && !wakeLock.released)) return;
      const lock = await navigator.wakeLock.request('screen');
      if (callState === 'idle') lock.release(); else wakeLock = lock;
    } catch (e) {}
  }
  function releaseAwake() { if (wakeLock) { wakeLock.release().catch(() => {}); wakeLock = null; } }

  function resumeCall() {
    if (document.hidden || callState === 'idle') return;
    keepAwake();
    recoverMedia();
    ['remoteVideo', 'remoteAudio', 'localVideo'].forEach(id => playEl(document.getElementById(id)));
  }
  document.addEventListener('visibilitychange', resumeCall);
  window.addEventListener('pageshow', resumeCall);

  window.toggleCamera = function () {
    if (!localStream) return;
    camOff = !camOff;
    localStream.getVideoTracks().forEach(t => { t.enabled = !camOff; });
    document.getElementById('btnCam').classList.toggle('off', camOff);
    document.getElementById('lblCam').textContent = camOff ? 'Kamera mati' : 'Kamera';
    if (!camOff) recoverMedia();
  };
  window.flipCamera = async function () {
    if (!localStream || !callWithVideo || mediaBusy) return;
    mediaBusy = true;
    const cid = activeCallId;
    try {
      const ok = await restartCamera(facingMode === 'user' ? 'environment' : 'user', true);
      if (!ok && inCall(cid)) toast('Kamera lain tidak bisa dibuka');
    } catch (e) {
      console.warn('[Telepon] gagal ganti kamera:', e);
      toast('Gagal mengganti kamera');
    } finally {
      mediaBusy = false;
    }
  };

  // Kamera/mik pertama kali: bila batasan ditolak perangkat, coba versi paling sederhana
  async function getCallMedia(withVideo) {
    try {
      return await navigator.mediaDevices.getUserMedia({ audio: true, video: withVideo ? videoConstraints({ facingMode: 'user' }) : false });
    } catch (e) {
      if (!withVideo || e.name === 'NotAllowedError') throw e;
      return navigator.mediaDevices.getUserMedia({ audio: true, video: true });
    }
  }

  // ===== Beralih dari telepon suara ke video (seperti WhatsApp) =====
  // Alur: A ketuk "Video" -> kirim vid-req -> B menyetujui (vid-ok) -> A buka kamera, tambah track video ke
  // koneksi yang sama, kirim vid-offer -> B jawab (vid-answer, plus kamera B bila diizinkan). Panggilan tidak diputus.
  let vsPending = false, vsBusy = false, vsReqTm = null, vsBusyTm = null, vsAskEl = null;
  function vsPc() { return activeMediaCall && activeMediaCall.peerConnection; }
  function vsLabel(t) { const l = document.getElementById('lblVid'); if (l) l.textContent = t || 'Video'; }
  function vsClearAsk() { if (vsAskEl) { try { vsAskEl.remove(); } catch (e) {} vsAskEl = null; } }
  function vsReset() {
    vsPending = false; vsBusy = false;
    clearTimeout(vsReqTm); vsReqTm = null; clearTimeout(vsBusyTm); vsBusyTm = null;
    vsClearAsk(); vsLabel('Video');
  }
  function vsBusyFor(ms) { vsBusy = true; clearTimeout(vsBusyTm); vsBusyTm = setTimeout(() => { vsBusy = false; vsBusyTm = null; }, ms); }
  function vsHook(pc) {
    if (!pc || pc.__vsHooked) return;
    pc.__vsHooked = true;
    pc.addEventListener('track', (ev) => {
      if (ev.track.kind !== 'video') return;
      const rv = document.getElementById('remoteVideo');
      if (!rv) return;
      rv.muted = true; // suara tetap lewat <audio> agar tidak dobel
      rv.srcObject = (ev.streams && ev.streams[0]) || new MediaStream([ev.track]);
      playEl(rv);
      ev.track.addEventListener('unmute', () => playEl(rv));
    });
  }
  function vsEnterVideoUI() {
    const $ = (id) => document.getElementById(id);
    callWithVideo = true;
    stopVoiceVisualizer();
    $('voiceStage').classList.remove('show'); $('videoStage').classList.add('show');
    $('csSpacer').style.display = ''; $('ctlCam').style.display = ''; $('ctlFlip').style.display = ''; $('ctlVid').style.display = 'none';
    $('btnCam').classList.toggle('off', !!camOff); $('lblCam').textContent = camOff ? 'Kamera mati' : 'Kamera';
    vsLabel('Video');
    showLocal();
    try {
      if (window.AndroidBridge && AndroidBridge.callAudioSpeaker) {   // video: pakai speaker (bukan earpiece)
        spkLoud = true; AndroidBridge.callAudioSpeaker(true);
        $('btnSpk').classList.remove('off'); $('btnSpk').classList.add('white'); $('lblSpk').textContent = 'Speaker';
      }
    } catch (e) {}
    if (typeof updateProximity === 'function') updateProximity();
    const rv = $('remoteVideo'), ra = $('remoteAudio');
    if (rv && ra && ra.srcObject && !rv.srcObject) { rv.muted = true; rv.srcObject = ra.srcObject; playEl(rv); }
  }
  window.switchToVideo = function () {
    if (callWithVideo) return;
    if (callState !== 'connected' || !vsPc()) { toast('Tunggu sampai panggilan tersambung'); return; }
    if (vsPending || vsBusy) return;
    vsPending = true; vsLabel('Menunggu…');
    sendSig({ sig: 'vid-req', from: myShortId });
    toast('Meminta @' + currentPeerLabel + ' beralih ke video…');
    vsReqTm = setTimeout(() => {
      if (!vsPending) return;
      vsPending = false; vsLabel('Video');
      sendSig({ sig: 'vid-cancel', from: myShortId });
      toast('@' + currentPeerLabel + ' belum menjawab permintaan video');
    }, 30000);
  };
  function vsAsk() {
    vsClearAsk();
    const card = document.getElementById('activeCallCard');
    if (!card) return;
    const d = document.createElement('div');
    d.style.cssText = 'position:absolute;left:12px;right:12px;top:calc(12px + env(safe-area-inset-top,0px));z-index:20;background:rgba(20,24,36,.97);color:#fff;border-radius:18px;padding:14px;box-shadow:0 8px 28px rgba(0,0,0,.45);text-align:center;font-size:14px';
    const bs = 'border:0;border-radius:999px;padding:9px 20px;font-weight:700;font-size:14px;cursor:pointer;';
    d.innerHTML = '<div style="font-weight:700;margin-bottom:10px">@' + esc(currentPeerLabel) + ' ingin beralih ke panggilan video</div>' +
      '<div style="display:flex;gap:10px;justify-content:center">' +
      '<button type="button" data-a="no" style="' + bs + 'background:rgba(255,255,255,.16);color:#fff">Tolak</button>' +
      '<button type="button" data-a="yes" style="' + bs + 'background:#1fae5a;color:#fff">Terima</button></div>';
    card.appendChild(d); vsAskEl = d;
    const tm = setTimeout(() => { if (vsAskEl === d) { vsClearAsk(); sendSig({ sig: 'vid-no', from: myShortId }); } }, 30000);
    d.addEventListener('click', (e) => {
      const b = e.target.closest && e.target.closest('[data-a]');
      if (!b) return;
      clearTimeout(tm); vsClearAsk();
      if (b.dataset.a === 'yes') { vsBusyFor(40000); sendSig({ sig: 'vid-ok', from: myShortId }); }
      else sendSig({ sig: 'vid-no', from: myShortId });
    });
  }
  async function vsOffer(cid) {
    vsBusyFor(40000);
    let added = null;
    try {
      const pc = vsPc();
      if (!pc || !inCall(cid)) throw new Error('panggilan tidak aktif');
      added = await openCamera(facingMode, '');
      added.enabled = true; camOff = false;
      localStream.addTrack(added); watchTrack(added);
      pc.addTrack(added, localStream);
      vsEnterVideoUI();
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      sendSig({ sig: 'vid-offer', sdp: pc.localDescription.sdp, from: myShortId });
    } catch (e) {
      console.warn('[Telepon] gagal beralih ke video:', e);
      toast(e && e.name === 'NotAllowedError' ? 'Izin kamera ditolak' : 'Kamera tidak bisa dibuka, tetap panggilan suara');
      if (added && !callWithVideo) { try { added.stop(); localStream.removeTrack(added); } catch (e2) {} }
      sendSig({ sig: 'vid-cancel', from: myShortId });
      vsBusy = false;
    }
  }
  async function vsAnswer(sdp, cid) {
    try {
      const pc = vsPc();
      if (!pc || !inCall(cid) || !sdp) return;
      vsHook(pc);
      await pc.setRemoteDescription({ type: 'offer', sdp: sdp });
      try {   // kamera sendiri; bila ditolak, tetap bisa melihat video lawan
        const t = await openCamera(facingMode, '');
        t.enabled = true; camOff = false;
        localStream.addTrack(t); watchTrack(t);
        pc.addTrack(t, localStream);
      } catch (e) { camOff = true; toast('Kamera tidak bisa dibuka — kamu hanya melihat video lawan'); }
      const ans = await pc.createAnswer();
      await pc.setLocalDescription(ans);
      sendSig({ sig: 'vid-answer', sdp: pc.localDescription.sdp, from: myShortId });
      vsEnterVideoUI();
      setTimeout(() => { if (vsPc() === pc) tuneSenders(pc); }, 2000);
    } catch (e) {
      console.warn('[Telepon] gagal menjawab video:', e);
      toast('Gagal beralih ke video');
    }
    vsBusy = false;
  }
  async function vsGotAnswer(sdp, cid) {
    try {
      const pc = vsPc();
      if (!pc || !inCall(cid) || !sdp) return;
      await pc.setRemoteDescription({ type: 'answer', sdp: sdp });
      setTimeout(() => { if (vsPc() === pc) tuneSenders(pc); }, 2000);
    } catch (e) { console.warn('[Telepon] jawaban video gagal:', e); toast('Gagal beralih ke video'); }
    vsBusy = false;
  }
  // true = pesan ditangani di sini
  function vsHandle(sig, msg, conn) {
    if (typeof sig !== 'string' || sig.indexOf('vid-') !== 0) return false;
    if (callState !== 'connected') return true;
    const cid = activeCallId;
    if (sig === 'vid-req') {
      if (callWithVideo) return true;
      if (vsPending) {   // kedua pihak minta bersamaan: yang ID-nya lebih kecil menang, yang lain mengalah
        if (String(myShortId) < String(toShortId(conn.peer))) return true;
        vsPending = false; clearTimeout(vsReqTm); vsLabel('Video');
        vsBusyFor(40000); sendSig({ sig: 'vid-ok', from: myShortId });
        return true;
      }
      vsAsk();
    } else if (sig === 'vid-ok') {
      if (!vsPending) return true;
      vsPending = false; clearTimeout(vsReqTm); vsLabel('Video');
      vsOffer(cid);
    } else if (sig === 'vid-no') {
      if (!vsPending) return true;
      vsPending = false; clearTimeout(vsReqTm); vsLabel('Video');
      toast('@' + currentPeerLabel + ' menolak beralih ke video');
    } else if (sig === 'vid-cancel') {
      const had = vsBusy || !!vsAskEl;
      vsClearAsk(); vsBusy = false; clearTimeout(vsBusyTm); vsBusyTm = null;
      if (had) toast('Peralihan ke video dibatalkan');
    } else if (sig === 'vid-offer') {
      vsAnswer(msg.sdp, cid);
    } else if (sig === 'vid-answer') {
      vsGotAnswer(msg.sdp, cid);
    }
    return true;
  }

  // ===== Integrasi Pesaner =====
  function handleAutoIncomingFromPush(caller, isVideo, callId, callerName) {
    if (!caller) return;
    if (callState === 'idle') triggerIncomingRing(caller, !!isVideo, callId || '', callerName || caller);
    if (callState === 'ringing_in') window.acceptIncomingCall();
    else if (callState === 'idle') showNotice('Panggilan dari @' + caller + ' sudah berakhir', true);
  }
  function handleMsg(d) {
    if (!d) return;
    const sameCall = !d.callId || d.callId === activeCallId;
    if (d.type === 'andu-call-action') d = Object.assign({}, d, { type: d.action === 'reject' ? 'reject-call' : 'accept-call' });
    if (d.type === 'accept-call') {
      if (callState === 'ringing_in') window.acceptIncomingCall();
      else if (callState === 'idle' && d.caller) handleAutoIncomingFromPush(d.caller, !!d.video, d.callId || '', d.callerName || '');
    } else if (d.type === 'reject-call') {
      if (callState === 'ringing_in' && sameCall) window.rejectIncomingCall();
      else if (d.caller) { window.AnduCalls.done(d.callId || '', d.caller, 'reject'); sendReject(d.caller, !!d.video, d.callId || ''); }
    } else if (d.type === 'andu-call-push') {
      const ev = d.callEvent || 'ring';
      if (ev === 'ring') {
        if (d.caller && callState === 'idle') triggerIncomingRing(d.caller, !!d.video, d.callId || '', d.callerName || '', d.sentAt);
      } else if (ev === 'cancel') {
        window.AnduCalls.done(d.callId || '', d.caller);
        if ((callState === 'ringing_in' || callState === 'connecting') && sameCall) endIncomingAsMissed();
      } else if (ev === 'reject' && callState === 'calling' && sameCall) {
        playRejectBeep(); cleanupAllCallState('Panggilan ditolak oleh @' + currentPeerLabel, true);
      }
    }
  }
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('message', (ev) => {
      const d = ev.data;
      if (d && (d.source === 'andu-sw' || d.source === 'andu-os' || d.type === 'andu-call-push' || d.type === 'andu-call-action')) handleMsg(d);
    });
  }

  // v7: pintu masuk untuk modul realtime (pn-realtime)
  window.__anduHandleMsg = handleMsg;
  window.__anduCallInfo = function () { return { state: callState, id: activeCallId, peer: currentPeerLabel }; };
  window.__anduCallEvent = function (ev) {
    try {
      if (!ev || ev.type !== 'remote-status' || callState !== 'calling' || ev.callId !== activeCallId) return;
      if (ev.status === 'rejected') {
        playRejectBeep();
        window.logCall('Ditolak Penerima', '@' + currentPeerLabel);
        cleanupAllCallState('Panggilan ditolak oleh @' + currentPeerLabel, true);
      } else if (ev.status === 'accepted') {
        clearTimeout(unansweredTm);
        stopRingback();
        setCallHudUI('Menyambungkan @' + currentPeerLabel + '…', false);
        if (!answerTm) answerTm = setTimeout(() => { if (callState === 'calling') cleanupAllCallState('Gagal tersambung ke @' + currentPeerLabel, true); }, 30000);
      }
    } catch (e) {}
  };
  // kredensial TURN diperbarui sebelum kedaluwarsa, supaya saat menelepon tidak perlu menunggu fetch
  setInterval(() => { if (callState === 'idle' && iceExpiry && Date.now() > iceExpiry - 600000) { iceExpiry = 0; ensureIce(); } }, 120000);

  // API publik untuk tombol di Pesan
  window.anduCallStart = function (username, withVideo) {
    const u = String(username || '').replace(/^@/, '').trim();
    if (!u) return;
    if (!resolveOwnShortId() || /^tamu-/.test(resolveOwnShortId())) { toast('Masuk dulu ke Pesaner untuk menelepon'); return; }
    document.getElementById('peerTargetInput').value = u;
    if (!peer || !myPeerId) { toast('Jaringan telepon sedang menyambung, coba lagi sebentar'); initPeer(false); return; }
    window.startWebRtcCall(!!withVideo);
  };
  window.anduCallBusy = function () { return callState !== 'idle'; };

  // Periksa panggilan yang sedang berdering di server (cadangan bila koneksi langsung/ push belum sampai)
  async function checkPending() {
    if (callState !== 'idle') return;
    const me = resolveOwnShortId();
    if (!me || /^tamu-/.test(me)) return;
    try {
      const res = await fetchPendingCall(me);
      const c = res && res.success && res.call;
      if (c && c.status === 'ringing' && callState === 'idle') {
        const sentAt = c.sentAt || c.timestamp || c.createdAt || 0;
        if (window.AnduCalls.isDead(c.callId || '', c.caller, sentAt)) return;
        triggerIncomingRing(c.caller, !!c.video, c.callId || '', c.callerName || c.caller, sentAt);
      }
    } catch (e) {}
  }

  // Boot: jalan setelah login Pesaner
  let bootedFor = '';
  function bootTick() {
    const me = resolveOwnShortId();
    const logged = typeof currentUser !== 'undefined' && currentUser && currentUser.username && !/^tamu-/.test(me);
    if (!logged) { if (peer && !peer.destroyed && callState === 'idle') { try { peer.destroy(); } catch (e) {} peer = null; bootedFor = ''; } return; }
    if (bootedFor !== me) { bootedFor = me; ensureIce().then(() => { initPeer(true); setTimeout(checkPending, 1200); }); }
  }
  setInterval(bootTick, 2500);
  let _pcTick = 0;
  setInterval(() => { if (document.hidden) return; if (window.__pnRtOk && window.__pnRtOk() && (++_pcTick % 3)) return; checkPending(); }, 10000);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    if (peer) { ensureIce(); if (peer.destroyed) initPeer(true); else if (peer.disconnected) peer.reconnect(); }
    checkPending();
  });

  // Dibuka dari notifikasi: ?incoming=...&callId=...&auto=1  atau  ?call=username
  try {
    const q = new URLSearchParams(location.search);
    const inc = q.get('incoming'), tgt = q.get('call');
    if (inc && q.get('auto') === '1') {
      const go = () => { if (peer && myPeerId) handleAutoIncomingFromPush(inc, q.get('video') === '1', q.get('callId') || '', q.get('name') || ''); else setTimeout(go, 700); };
      setTimeout(go, 1500);
    } else if (tgt) {
      const go2 = () => { if (peer && myPeerId) window.anduCallStart(tgt, false); else setTimeout(go2, 700); };
      setTimeout(go2, 1500);
    }
  } catch (e) {}
})();
