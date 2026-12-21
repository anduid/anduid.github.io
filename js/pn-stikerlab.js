/* Pesaner — Studio Stiker (StickerLab terintegrasi)
 *  - Menu "Stiker" di samping "Telepon" (sidebar desktop + bar bawah HP).
 *  - Seluruh fungsi StickerLab Pro: potong subjek AI offline, border die-cut, bayangan, auto-enhance,
 *    kuas ajaib (hapus/kembalikan + undo/redo/zoom/reset), teks stiker, ekspor WebP/PNG HD/clipboard, ZIP, batch, paste, drag & drop.
 *  - Hasil otomatis tersimpan di "Koleksiku" (koleksi stiker bawaan Pesaner: IndexedDB 'pesaner-stickers'),
 *    jadi langsung muncul di panel stiker saat chat personal & grup.
 *  - Tombol "Buat" di panel stiker chat + tombol "Edit di Studio" di dialog tempel/seret gambar.
 *  - Memakai fungsi bawaan Pesaner: stickerAll / stickerPut / stickerDel / stickerSendFile — tidak mengubah perilaku fitur yang sudah ada.
 * Dimuat setelah pn-stiker.js. */
(function () {
  'use strict';
  if (window.__pnStikerLab) return; window.__pnStikerLab = true;

  /* ========================================================================
     KONFIGURASI (sama dengan StickerLab.html)
     ======================================================================== */
  var MODEL_URL = 'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite';
  var WASM_BASE = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm';
  var VISION_BUNDLE = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs';
  var CACHE_NAME = 'stickerlab-pro-ai-v1';
  var WORK = 512;
  var ALL_TABS = ['feed', 'profile', 'admin', 'chat', 'journal', 'finance', 'p2p', 'telepon'];

  var $ = function (id) { return document.getElementById(id); };
  var lang = function () { try { return currentLang === 'en' ? 'en' : 'id'; } catch (e) { return 'id'; } };
  var L = function (id, en) { return lang() === 'en' ? en : id; };
  function toast(m, t) { try { showToast(m, t || 'success'); } catch (e) {} }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function T(id, en) { return '<span data-id="' + esc(id) + '" data-en="' + esc(en) + '">' + esc(id) + '</span>'; }
  function A(attr, id, en) { return attr + '="' + esc(id) + '" data-id-' + attr + '="' + esc(id) + '" data-en-' + attr + '="' + esc(en) + '"'; }
  function icon(n) { return '<span class="material-symbols-outlined">' + n + '</span>'; }

  /* ========================================================================
     STATE
     ======================================================================== */
  var S = {
    segmenter: null, engineMode: 'idle', engineBusy: false,
    hasSticker: false,
    framed: document.createElement('canvas'),
    enhanced: document.createElement('canvas'),
    originalMask: null, currentMask: null, undoStack: [], redoStack: [], distMap: null,
    borderWidth: 16, borderColor: '#ffffff', shadowEnabled: true, shadowIntensity: 0.24,
    enhanceLevel: 0.35, smoothBottom: true,
    stickerText: '', textSize: 54, textPosition: 'bottom', textColor: '#ffffff', textStrokeColor: '#0f172a', exportRes: 512,
    brushActive: false, brushMode: 'erase', brushSize: 26, zoomed: false, isDrawing: false, lastPt: null,
    ctx: null,            // tujuan kirim: {kind:'chat'|'group', username|id, name, avatar}
    galleryUrls: [], gallery: [], sheetId: null, busy: false, raf: 0, built: false, builtLang: ''
  };
  S.framed.width = S.framed.height = WORK;
  S.enhanced.width = S.enhanced.height = WORK;
  var el = {};   // referensi DOM

  /* ========================================================================
     CSS
     ======================================================================== */
  var css = [
    '#tab-stiker{--sl-surf:rgba(255,255,255,.14);--sl-surf2:rgba(255,255,255,.22);--sl-line:rgba(255,255,255,.22);--sl-tx:#fff;--sl-sub:#c9c3f2;--sl-ck-a:rgba(255,255,255,.16);--sl-ck-b:rgba(255,255,255,.05);--sl-ok:#22c55e;--sl-solid:#173a9c;color:var(--sl-tx)}',
    'html:not(.cute-dark) #tab-stiker{--sl-surf:rgba(255,255,255,.88);--sl-surf2:rgba(139,92,246,.12);--sl-line:rgba(30,27,75,.13);--sl-tx:#1E1B4B;--sl-sub:#6b6790;--sl-ck-a:#e4e1f3;--sl-ck-b:#ffffff;--sl-solid:#f3efff}',
    '#tab-stiker{padding:10px 10px 96px;max-width:1000px;margin:0 auto;font-family:inherit}',
    '#tab-stiker *{box-sizing:border-box}',
    '#tab-stiker .sl-top{display:flex;align-items:center;justify-content:space-between;gap:10px;margin:4px 2px 10px;flex-wrap:wrap}',
    '#tab-stiker .sl-title{font-size:20px;font-weight:900;line-height:1.15;margin:0}',
    '#tab-stiker .sl-sub{font-size:12px;color:var(--sl-sub);margin:2px 0 0}',
    '#tab-stiker .sl-pill{display:inline-flex;align-items:center;gap:7px;padding:6px 12px;border-radius:999px;font-size:12px;font-weight:700;background:var(--sl-surf);border:1px solid var(--sl-line);color:var(--sl-tx);cursor:pointer}',
    '#tab-stiker .sl-dot{width:8px;height:8px;border-radius:50%;background:#f59e0b;flex:none;box-shadow:0 0 0 3px rgba(245,158,11,.22)}',
    '#tab-stiker .sl-dot.ready{background:var(--sl-ok);box-shadow:0 0 0 3px rgba(34,197,94,.25)}',
    '#tab-stiker .sl-dot.fallback{background:#818cf8;box-shadow:0 0 0 3px rgba(129,140,248,.25)}',
    '#tab-stiker .sl-ctx{display:flex;align-items:center;gap:8px;margin:0 2px 10px;padding:8px 12px;border-radius:14px;background:rgba(255,184,0,.18);border:1px solid rgba(255,184,0,.5);font-size:13px;font-weight:700}',
    '#tab-stiker .sl-ctx.hidden,#tab-stiker .hidden{display:none!important}',
    '#tab-stiker .sl-ctx b{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1;min-width:0}',
    '#tab-stiker .sl-x{border:0;background:var(--sl-surf2);color:inherit;width:28px;height:28px;border-radius:50%;cursor:pointer;display:grid;place-items:center;flex:none;font-size:14px}',
    '#tab-stiker .sl-grid2{display:grid;grid-template-columns:1fr;gap:12px;align-items:start}',
    '@media (min-width:880px){#tab-stiker .sl-grid2{grid-template-columns:1.1fr .9fr}}',
    '#tab-stiker .sl-card{background:var(--sl-surf);border:1px solid var(--sl-line);border-radius:22px;padding:14px;margin-bottom:12px;backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px)}',
    '#tab-stiker .sl-grid2 .sl-card{margin-bottom:0}',
    /* dropzone */
    '#tab-stiker .sl-drop{border:2px dashed var(--amber,#FFB800);border-radius:18px;padding:16px 12px;text-align:center;background:rgba(255,184,0,.1);margin-bottom:12px;transition:.15s}',
    '#tab-stiker .sl-drop.over{background:rgba(255,184,0,.28);transform:translateY(-1px)}',
    '#tab-stiker .sl-drop b{display:block;font-size:14px;margin:2px 0}',
    '#tab-stiker .sl-drop small{display:block;font-size:12px;color:var(--sl-sub);line-height:1.4}',
    '#tab-stiker .sl-drop-ic{font-size:34px;color:var(--amber,#FFB800)}',
    '#tab-stiker .sl-drop-btns{display:flex;gap:8px;justify-content:center;flex-wrap:wrap;margin-top:10px}',
    /* buttons */
    '#tab-stiker .sl-btn{display:inline-flex;align-items:center;justify-content:center;gap:7px;padding:10px 14px;border-radius:14px;border:1px solid var(--sl-line);background:var(--sl-surf2);color:var(--sl-tx);font-weight:800;font-size:13px;cursor:pointer;transition:transform .12s,opacity .12s;font-family:inherit}',
    '#tab-stiker .sl-btn .material-symbols-outlined{font-size:19px}',
    '#tab-stiker .sl-btn:active{transform:scale(.97)}',
    '#tab-stiker .sl-btn:disabled{opacity:.42;cursor:not-allowed;transform:none}',
    '#tab-stiker .sl-btn.pri{background:linear-gradient(180deg,#FCD34D,#FFB800 55%,#EAB308);color:#091A4B;border-color:transparent;box-shadow:0 4px 0 var(--amber-d,#D99500)}',
    '#tab-stiker .sl-btn.pri:active{transform:translateY(3px);box-shadow:0 1px 0 var(--amber-d,#D99500)}',
    '#tab-stiker .sl-btn.dng{background:rgba(239,68,68,.16);border-color:rgba(239,68,68,.5);color:#ef4444}',
    '#tab-stiker .sl-btn.sm{padding:8px 11px;font-size:12px;border-radius:12px}',
    '#tab-stiker .sl-btn.full{width:100%}',
    '#tab-stiker .sl-acts{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:12px}',
    '#tab-stiker .sl-acts .full{grid-column:1/-1}',
    /* progress */
    '#tab-stiker .sl-prog{display:none;margin-bottom:12px;padding:10px 12px;border-radius:14px;background:var(--sl-surf2);border:1px solid var(--sl-line)}',
    '#tab-stiker .sl-prog.on{display:block}',
    '#tab-stiker .sl-prog-h{display:flex;justify-content:space-between;font-size:12px;font-weight:800;margin-bottom:6px;gap:8px}',
    '#tab-stiker .sl-prog-t{height:7px;border-radius:999px;background:var(--sl-line);overflow:hidden}',
    '#tab-stiker .sl-prog-f{height:100%;width:0;border-radius:999px;background:linear-gradient(90deg,#FFB800,#ec4899);transition:width .25s}',
    /* stage */
    '#tab-stiker .sl-bar{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:10px;flex-wrap:wrap}',
    '#tab-stiker .sl-seg{display:inline-flex;background:var(--sl-surf2);border:1px solid var(--sl-line);border-radius:12px;padding:3px;gap:3px}',
    '#tab-stiker .sl-seg button{border:0;background:transparent;color:var(--sl-sub);font-size:12px;font-weight:800;padding:6px 10px;border-radius:9px;cursor:pointer;font-family:inherit}',
    '#tab-stiker .sl-seg button.on{background:var(--amber,#FFB800);color:#091A4B}',
    '#tab-stiker .sl-badge{font-size:11px;font-weight:800;color:var(--sl-sub);background:var(--sl-surf2);border:1px solid var(--sl-line);padding:4px 10px;border-radius:999px}',
    '#tab-stiker .sl-stage{position:relative;width:100%;aspect-ratio:1/1;max-width:480px;margin:0 auto;border-radius:18px;overflow:hidden;border:1px solid var(--sl-line);display:grid;place-items:center;user-select:none;-webkit-user-select:none}',
    '#tab-stiker .sl-stage.brush-on{touch-action:none;cursor:none}',
    '#tab-stiker .sl-stage.bg-checker{background-color:var(--sl-ck-b);background-image:linear-gradient(45deg,var(--sl-ck-a) 25%,transparent 25%),linear-gradient(-45deg,var(--sl-ck-a) 25%,transparent 25%),linear-gradient(45deg,transparent 75%,var(--sl-ck-a) 75%),linear-gradient(-45deg,transparent 75%,var(--sl-ck-a) 75%);background-size:20px 20px;background-position:0 0,0 10px,10px -10px,-10px 0}',
    '#tab-stiker .sl-stage.bg-dark{background:#0b141a;background-image:radial-gradient(rgba(255,255,255,.05) 1px,transparent 1px);background-size:16px 16px}',
    '#tab-stiker .sl-stage.bg-light{background:#efeae2;background-image:radial-gradient(rgba(0,0,0,.06) 1px,transparent 1px);background-size:16px 16px}',
    '#tab-stiker .sl-wrap{position:relative;width:100%;height:100%;display:grid;place-items:center;transform-origin:center;transition:transform .15s}',
    '#tab-stiker .sl-canvas{width:100%;height:100%;object-fit:contain;display:none}',
    '#tab-stiker .sl-canvas.vis{display:block}',
    '#tab-stiker .sl-empty{text-align:center;padding:22px;color:var(--sl-sub);max-width:300px;font-size:13px;line-height:1.45}',
    '#tab-stiker .sl-empty .material-symbols-outlined{font-size:46px;opacity:.6;display:block;margin:0 auto 8px}',
    '#tab-stiker .sl-cursor{position:absolute;border:2px solid #fff;box-shadow:0 0 0 1.5px rgba(0,0,0,.65);border-radius:50%;pointer-events:none;display:none;transform:translate(-50%,-50%);z-index:10}',
    /* pratinjau mini (HP): menempel di atas kontrol agar hasil edit tetap terlihat */
    '#tab-stiker .sl-mini{display:none}',
    '@media (max-width:879px){#tab-stiker .sl-mini{display:flex;align-items:center;gap:10px;position:sticky;top:calc(56px + env(safe-area-inset-top,0px));z-index:6;margin:0 0 12px;padding:8px 10px;border-radius:16px;background:var(--sl-solid);border:1px solid var(--sl-line);box-shadow:0 6px 14px -8px rgba(0,0,0,.5)}}',
    '#tab-stiker .sl-mini canvas{width:64px;height:64px;flex:none;border-radius:12px;border:1px solid var(--sl-line);background-color:var(--sl-ck-b);background-image:linear-gradient(45deg,var(--sl-ck-a) 25%,transparent 25%,transparent 75%,var(--sl-ck-a) 75%),linear-gradient(45deg,var(--sl-ck-a) 25%,transparent 25%,transparent 75%,var(--sl-ck-a) 75%);background-size:12px 12px;background-position:0 0,6px 6px}',
    '#tab-stiker .sl-mini div{flex:1;min-width:0;font-size:12px;line-height:1.35}',
    '#tab-stiker .sl-mini b{display:block;font-size:13px}',
    '#tab-stiker .sl-mini small{display:block;color:var(--sl-sub)}',
    /* tabs & controls */
    '#tab-stiker .sl-tabs{display:flex;gap:6px;margin-bottom:12px}',
    '#tab-stiker .sl-tabs button{flex:1;border:0;border-radius:999px;padding:9px 8px;font-weight:800;font-size:13px;cursor:pointer;background:var(--sl-surf2);color:var(--sl-tx);font-family:inherit}',
    '#tab-stiker .sl-tabs button.on{background:var(--amber,#FFB800);color:#091A4B;box-shadow:0 3px 0 var(--amber-d,#D99500)}',
    '#tab-stiker .sl-pane{display:none}#tab-stiker .sl-pane.on{display:block}',
    '#tab-stiker .sl-cg{margin-bottom:14px}',
    '#tab-stiker .sl-ch{display:flex;justify-content:space-between;align-items:center;font-size:13px;font-weight:800;margin-bottom:7px;gap:8px}',
    '#tab-stiker .sl-cv{font-size:12px;color:var(--sl-sub);font-weight:800}',
    '#tab-stiker input[type=range]{width:100%;accent-color:#FFB800;height:26px;margin:0}',
    '#tab-stiker .sl-sw{display:flex;gap:8px;flex-wrap:wrap;margin-top:8px;align-items:center}',
    '#tab-stiker .sl-sw button{width:30px;height:30px;border-radius:50%;border:2px solid var(--sl-line);cursor:pointer;padding:0}',
    '#tab-stiker .sl-sw button.on{border-color:var(--amber,#FFB800);box-shadow:0 0 0 3px rgba(255,184,0,.4)}',
    '#tab-stiker .sl-sw .tr{background-color:#fff;background-image:linear-gradient(45deg,#cbd5e1 25%,transparent 25%,transparent 75%,#cbd5e1 75%),linear-gradient(45deg,#cbd5e1 25%,transparent 25%,transparent 75%,#cbd5e1 75%);background-size:10px 10px;background-position:0 0,5px 5px}',
    '#tab-stiker input[type=color]{width:34px;height:34px;border:2px solid var(--sl-line);border-radius:50%;padding:0;background:none;cursor:pointer}',
    '#tab-stiker .sl-colors input[type=color]{width:100%;height:38px;border-radius:10px}',
    '#tab-stiker .sl-tgl{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 0;margin-bottom:6px;font-size:13px;font-weight:800;border-top:1px solid var(--sl-line)}',
    '#tab-stiker .sl-tgl:first-child{border-top:0}',
    '#tab-stiker .sl-switch{position:relative;width:46px;height:26px;flex:none}',
    '#tab-stiker .sl-switch input{position:absolute;inset:0;opacity:0;width:100%;height:100%;margin:0;cursor:pointer;z-index:2}',
    '#tab-stiker .sl-switch i{position:absolute;inset:0;border-radius:999px;background:var(--sl-line);transition:.15s}',
    '#tab-stiker .sl-switch i:after{content:"";position:absolute;left:3px;top:3px;width:20px;height:20px;border-radius:50%;background:#fff;transition:.15s;box-shadow:0 1px 3px rgba(0,0,0,.35)}',
    '#tab-stiker .sl-switch input:checked+i{background:var(--amber,#FFB800)}',
    '#tab-stiker .sl-switch input:checked+i:after{transform:translateX(20px)}',
    '#tab-stiker .sl-modes{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:14px}',
    '#tab-stiker .sl-modes .sl-btn.on{background:var(--amber,#FFB800);color:#091A4B;border-color:transparent}',
    '#tab-stiker .sl-bacts{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:12px}',
    '#tab-stiker .sl-hint{font-size:12px;line-height:1.5;padding:10px 12px;border-radius:12px;background:var(--sl-surf2);border:1px solid var(--sl-line)}',
    '#tab-stiker .sl-in{width:100%;padding:11px 12px;border-radius:12px;border:1.5px solid var(--sl-line);background:var(--sl-surf2);color:var(--sl-tx);font-size:14px;font-family:inherit}',
    '#tab-stiker select.sl-in option{color:#1E1B4B}',
    '#tab-stiker .sl-colors{display:grid;grid-template-columns:1fr 1fr;gap:10px}',
    /* koleksi */
    '#tab-stiker .sl-gh{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:10px}',
    '#tab-stiker .sl-gh h3{font-size:15px;font-weight:900;margin:0}',
    '#tab-stiker .sl-gh .r{display:flex;gap:6px;flex-wrap:wrap}',
    '#tab-stiker .sl-gg{display:grid;grid-template-columns:repeat(auto-fill,minmax(84px,1fr));gap:8px}',
    '#tab-stiker .sl-gi{position:relative;aspect-ratio:1;border-radius:14px;background-color:var(--sl-ck-b);background-image:linear-gradient(45deg,var(--sl-ck-a) 25%,transparent 25%,transparent 75%,var(--sl-ck-a) 75%),linear-gradient(45deg,var(--sl-ck-a) 25%,transparent 25%,transparent 75%,var(--sl-ck-a) 75%);background-size:14px 14px;background-position:0 0,7px 7px;border:1px solid var(--sl-line);padding:4px;cursor:pointer;display:flex;align-items:center;justify-content:center}',
    '#tab-stiker .sl-gi:active{transform:scale(.94)}',
    '#tab-stiker .sl-gi img{max-width:100%;max-height:100%;object-fit:contain}',
    '#tab-stiker .sl-ge{grid-column:1/-1;text-align:center;font-size:13px;color:var(--sl-sub);padding:20px 8px;line-height:1.5}',
    /* modal */
    '.sl-modal{position:fixed;inset:0;z-index:126;background:rgba(0,0,0,.5);display:none;align-items:flex-end;justify-content:center}',
    '.sl-modal.open{display:flex}',
    '@media (min-width:768px){.sl-modal{align-items:center}}',
    '.sl-box{width:100%;max-width:440px;background:linear-gradient(180deg,#1546BE,#0F2C7A);color:#fff;border-radius:22px 22px 0 0;padding:14px 14px calc(env(safe-area-inset-bottom,0px) + 14px);box-shadow:0 -8px 30px rgba(0,0,0,.35)}',
    'html:not(.cute-dark) .sl-box{background:#fff;color:#1E1B4B}',
    '@media (min-width:768px){.sl-box{border-radius:22px}}',
    '.sl-mh{display:flex;align-items:center;gap:8px;margin-bottom:8px}',
    '.sl-mh b{flex:1;font-size:15px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
    '.sl-mp{display:flex;justify-content:center;padding:8px 0 12px}',
    '.sl-mp img{width:190px;height:190px;object-fit:contain;border-radius:16px;background-color:rgba(128,128,160,.18)}',
    '.sl-ma{display:grid;grid-template-columns:1fr 1fr;gap:8px}',
    '.sl-ma .full{grid-column:1/-1}',
    '.sl-modal .sl-btn{display:inline-flex;align-items:center;justify-content:center;gap:7px;padding:11px 14px;border-radius:14px;border:0;background:rgba(128,128,160,.22);color:inherit;font-weight:800;font-size:13px;cursor:pointer;font-family:inherit}',
    '.sl-modal .sl-btn .material-symbols-outlined{font-size:19px}',
    '.sl-modal .sl-btn.pri{background:linear-gradient(180deg,#FCD34D,#FFB800 55%,#EAB308);color:#091A4B;box-shadow:0 4px 0 var(--amber-d,#D99500)}',
    '.sl-modal .sl-btn.dng{background:rgba(239,68,68,.2);color:#ef4444}',
    '.sl-modal .sl-x{border:0;background:rgba(128,128,160,.25);color:inherit;width:30px;height:30px;border-radius:50%;cursor:pointer;font-size:14px}',
    '.sl-modal p{font-size:13px;line-height:1.5;margin:4px 2px 12px}',
    '.sl-modal .hidden{display:none!important}',
    /* nav */
    'html body #mnav-stiker{flex:1 1 0;min-width:0;display:flex;flex-direction:column;align-items:center;gap:2px;padding:4px 12px;position:relative}',
    '#mnav-stiker.wa-on span{color:#FFB800!important;font-weight:800}',
    '#mnav-stiker.wa-on .material-symbols-outlined{font-variation-settings:"FILL" 1}',
    'html:not(.cute-dark) #mnav-stiker.wa-on span{color:#D93876!important}',
    /* tombol di panel stiker chat */
    '#sticker-sheet .sticker-head{flex-wrap:wrap}',
    '#sl-chat-btn{white-space:nowrap}'
  ].join('\n');
  css += '\nhtml body #mnav-stiker{display:flex;flex-direction:column;align-items:center;gap:2px;padding:4px 12px;flex:1 1 0;min-width:0}'
    + '#mnav-stiker.wa-on span{color:#FFB800!important;font-weight:800}';
  var st = document.createElement('style'); st.id = 'pn-stikerlab-css'; st.textContent = css; document.head.appendChild(st);

  /* ========================================================================
     MARKUP
     ======================================================================== */
  function swatch(c, t, cls) { return '<button type="button" class="' + (cls || '') + '" data-c="' + c + '" ' + (c === 'transparent' ? '' : 'style="background:' + c + '" ') + A('title', t[0], t[1]) + '></button>'; }
  function slider(id, label, val, min, max, unit) {
    return '<div class="sl-cg"><div class="sl-ch"><span>' + label + '</span><span class="sl-cv" id="' + id + '-v">' + val + unit + '</span></div><input type="range" id="' + id + '" min="' + min + '" max="' + max + '" value="' + val + '"/></div>';
  }
  function toggle(id, label, on) {
    return '<div class="sl-tgl"><span>' + label + '</span><label class="sl-switch"><input type="checkbox" id="' + id + '"' + (on ? ' checked' : '') + '/><i></i></label></div>';
  }

  function build() {
    if (S.built) return;
    var main = $('tab-telepon') ? $('tab-telepon').parentNode : document.querySelector('main');
    if (!main) return;
    var root = document.createElement('div');
    root.id = 'tab-stiker'; root.className = 'hidden';
    root.innerHTML =
      '<div class="sl-top"><div><h2 class="sl-title">' + T('Studio Stiker', 'Sticker Studio') + '</h2>' +
      '<p class="sl-sub">' + T('Foto jadi stiker die-cut. Hasilnya otomatis masuk Koleksiku.', 'Turn photos into die-cut stickers. Results go straight to My Collection.') + '</p></div>' +
      '<button type="button" class="sl-pill" id="sl-engine"><span class="sl-dot" id="sl-dot"></span><span id="sl-engine-t">…</span></button></div>' +

      '<div class="sl-ctx hidden" id="sl-ctx">' + icon('send') + '<span>' + T('Kirim ke', 'Send to') + '</span><b id="sl-ctx-name"></b><button type="button" class="sl-x" id="sl-ctx-x" ' + A('aria-label', 'Batal', 'Cancel') + '>✕</button></div>' +

      '<div class="sl-grid2">' +
      /* ---------- kiri: unggah + pratinjau ---------- */
      '<section class="sl-card">' +
        '<div class="sl-drop" id="sl-drop">' +
          '<span class="material-symbols-outlined sl-drop-ic">add_photo_alternate</span>' +
          '<b>' + T('Pilih foto, seret & lepas, atau tempel', 'Pick a photo, drag & drop, or paste') + '</b>' +
          '<small>' + T('Bisa banyak foto sekaligus (batch) • langsung jadi stiker 512×512', 'Multiple photos at once (batch) • instantly a 512×512 sticker') + '</small>' +
          '<div class="sl-drop-btns"><button type="button" class="sl-btn pri" id="sl-pick">' + icon('upload') + T('Upload Foto', 'Upload Photo') + '</button>' +
          '<button type="button" class="sl-btn" id="sl-cam">' + icon('photo_camera') + T('Kamera', 'Camera') + '</button></div>' +
        '</div>' +
        '<input type="file" id="sl-file" multiple class="hidden" style="display:none"/>' +
        '<input type="file" id="sl-cam-file" accept="image/*" capture="environment" class="hidden" style="display:none"/>' +
        '<div class="sl-prog" id="sl-prog"><div class="sl-prog-h"><span id="sl-prog-l"></span><span id="sl-prog-p">0%</span></div><div class="sl-prog-t"><div class="sl-prog-f" id="sl-prog-f"></div></div></div>' +
        '<div class="sl-bar"><div class="sl-seg" id="sl-bgs">' +
          '<button type="button" class="on" data-bg="bg-checker">' + T('Transparan', 'Transparent') + '</button>' +
          '<button type="button" data-bg="bg-dark">' + T('Chat Gelap', 'Dark Chat') + '</button>' +
          '<button type="button" data-bg="bg-light">' + T('Chat Terang', 'Light Chat') + '</button></div>' +
          '<span class="sl-badge" id="sl-meta">' + T('Siap Upload', 'Ready') + '</span></div>' +
        '<div class="sl-stage bg-checker" id="sl-stage"><div class="sl-wrap" id="sl-wrap"><canvas class="sl-canvas" id="sl-canvas" width="512" height="512"></canvas>' +
          '<div class="sl-empty" id="sl-empty">' + icon('image') + T('Unggah foto atau screenshot video call. Subjek otomatis dipotong, dipertajam, dan diberi garis die-cut putih yang mulus.', 'Upload a photo or video-call screenshot. The subject is auto-cut, sharpened and given a smooth white die-cut outline.') + '</div></div>' +
          '<div class="sl-cursor" id="sl-cursor"></div></div>' +
        '<div class="sl-acts">' +
          '<button type="button" class="sl-btn pri full" id="sl-save" disabled>' + icon('bookmark_add') + T('Simpan ke Koleksiku', 'Save to My Collection') + '</button>' +
          '<button type="button" class="sl-btn full hidden" id="sl-send" disabled>' + icon('send') + '<span id="sl-send-t">' + T('Kirim ke chat', 'Send to chat') + '</span></button>' +
          '<button type="button" class="sl-btn" id="sl-webp" disabled>' + icon('download') + T('Unduh WebP (WA)', 'Download WebP (WA)') + '</button>' +
          '<button type="button" class="sl-btn" id="sl-png" disabled>' + icon('download') + T('Unduh PNG HD', 'Download PNG HD') + '</button>' +
          '<button type="button" class="sl-btn full" id="sl-copy" disabled>' + icon('content_copy') + T('Salin Stiker ke Clipboard', 'Copy Sticker to Clipboard') + '</button>' +
        '</div>' +
      '</section>' +

      /* ---------- kanan: kontrol ---------- */
      '<section class="sl-card">' +
        '<div class="sl-mini"><canvas id="sl-mini" width="128" height="128"></canvas><div><b>' + T('Pratinjau langsung', 'Live preview') + '</b><small>' + T('Hasil editan terlihat di sini saat kamu menggulir.', 'Your edits show here while you scroll.') + '</small></div>' +
        '<button type="button" class="sl-btn sm" id="sl-to-stage">↑ ' + T('Kanvas', 'Canvas') + '</button></div>' +
        '<div class="sl-tabs" id="sl-tabs"><button type="button" class="on" data-p="style">' + T('Gaya & Border', 'Style & Border') + '</button>' +
          '<button type="button" data-p="brush">' + T('Kuas Ajaib', 'Magic Brush') + '</button>' +
          '<button type="button" data-p="text">' + T('Teks & Output', 'Text & Output') + '</button></div>' +

        '<div class="sl-pane on" id="sl-p-style">' +
          '<div class="sl-cg"><div class="sl-ch"><span>' + T('Ketebalan Border Die-Cut', 'Die-Cut Border Thickness') + '</span><span class="sl-cv" id="sl-bw-v">16 px</span></div>' +
          '<input type="range" id="sl-bw" min="0" max="30" value="16"/>' +
          '<div class="sl-sw" id="sl-sw">' +
            swatch('#ffffff', ['Putih Stiker', 'Sticker White'], 'on') + swatch('#ffd6e7', ['Pastel Pink', 'Pastel Pink']) + swatch('#d4f8e8', ['Pastel Mint', 'Pastel Mint']) +
            swatch('#ffe066', ['Kuning Cerah', 'Bright Yellow']) + swatch('#00f5ff', ['Neon Cyan', 'Neon Cyan']) + swatch('#1e293b', ['Gelap', 'Dark']) +
            swatch('transparent', ['Tanpa Border', 'No Border'], 'tr') +
            '<input type="color" id="sl-bc" value="#ffffff" ' + A('title', 'Warna Kustom', 'Custom Color') + '/></div></div>' +
          toggle('sl-sh', T('Bayangan Timbul (Drop Shadow)', 'Drop Shadow'), true) +
          slider('sl-shi', T('Intensitas Bayangan', 'Shadow Intensity'), 24, 0, 60, '%') +
          slider('sl-enh', T('Auto-Enhance (Tajam & Cerah)', 'Auto-Enhance (Sharp & Bright)'), 35, 0, 100, '%') +
          toggle('sl-smooth', T('Lengkungkan Tepi Bawah Halus', 'Smooth Curved Bottom Edge'), true) +
        '</div>' +

        '<div class="sl-pane" id="sl-p-brush">' +
          toggle('sl-brush-on', T('Aktifkan Mode Kuas di Kanvas', 'Enable Brush Mode on Canvas'), false) +
          '<div class="sl-modes"><button type="button" class="sl-btn on" id="sl-m-erase">🧹 ' + T('Hapus Objek', 'Erase Object') + '</button>' +
          '<button type="button" class="sl-btn" id="sl-m-restore">✨ ' + T('Kembalikan', 'Restore') + '</button></div>' +
          slider('sl-bs', T('Ukuran Kuas', 'Brush Size'), 26, 6, 70, ' px') +
          '<div class="sl-bacts"><button type="button" class="sl-btn sm" id="sl-undo" disabled>↶ Undo</button><button type="button" class="sl-btn sm" id="sl-redo" disabled>↷ Redo</button>' +
          '<button type="button" class="sl-btn sm" id="sl-zoom">🔍 <span id="sl-zoom-t">Zoom 1x</span></button>' +
          '<button type="button" class="sl-btn sm dng" id="sl-reset" disabled>' + T('Reset Potongan', 'Reset Cutout') + '</button></div>' +
          '<div class="sl-hint"><b>' + T('Tips Cepat:', 'Quick tip:') + '</b> ' + T('Pakai Hapus Objek untuk membersihkan sisa kotak kamera kecil (PiP) pada screenshot video call, atau Kembalikan jika ujung jari/hijab terpotong. Garis die-cut menyesuaikan otomatis.', 'Use Erase Object to clean leftover small camera boxes (PiP) in video-call screenshots, or Restore if fingertips/hijab were cut off. The die-cut outline adjusts automatically.') + '</div>' +
        '</div>' +

        '<div class="sl-pane" id="sl-p-text">' +
          '<div class="sl-cg"><div class="sl-ch"><span>' + T('Teks Stiker Cepat (Opsional)', 'Quick Sticker Text (Optional)') + '</span></div>' +
          '<input type="text" id="sl-txt" class="sl-in" maxlength="36" ' + A('placeholder', 'Contoh: OTW!, Siap Bos, Gemoy...', 'e.g. OTW!, Got it, Cutie...') + '/></div>' +
          slider('sl-ts', T('Ukuran Teks', 'Text Size'), 54, 24, 88, ' px') +
          '<div class="sl-cg"><div class="sl-ch"><span>' + T('Posisi Teks', 'Text Position') + '</span></div><select id="sl-tp" class="sl-in">' +
            '<option value="bottom" data-en="Below the sticker">Di Bawah Stiker</option><option value="top" data-en="Above the sticker">Di Atas Stiker</option></select></div>' +
          '<div class="sl-cg sl-colors"><div><div class="sl-ch"><span>' + T('Warna Teks', 'Text Color') + '</span></div><input type="color" id="sl-tc" value="#ffffff"/></div>' +
          '<div><div class="sl-ch"><span>' + T('Garis Tepi Teks', 'Text Outline') + '</span></div><input type="color" id="sl-tsc" value="#0f172a"/></div></div>' +
          '<div class="sl-cg"><div class="sl-ch"><span>' + T('Resolusi Ekspor PNG', 'PNG Export Resolution') + '</span></div><select id="sl-res" class="sl-in">' +
            '<option value="512" data-en="512 × 512 px (WA / keyboard standard)">512 × 512 px (Standar WA / Keyboard)</option>' +
            '<option value="1024" data-en="1024 × 1024 px (HD / Telegram / print)">1024 × 1024 px (HD / Telegram / Cetak)</option></select></div>' +
        '</div>' +
      '</section></div>' +

      /* ---------- koleksi ---------- */
      '<section class="sl-card" style="margin-top:12px"><div class="sl-gh"><h3>' + T('Koleksiku', 'My Collection') + ' (<span id="sl-gcount">0</span>)</h3>' +
        '<div class="r"><button type="button" class="sl-btn pri sm" id="sl-zip" disabled>' + icon('folder_zip') + T('Unduh Semua (ZIP)', 'Download All (ZIP)') + '</button>' +
        '<button type="button" class="sl-btn dng sm" id="sl-clear" disabled>' + T('Hapus Semua', 'Delete All') + '</button></div></div>' +
        '<div class="sl-gg" id="sl-gg"></div></section>';
    main.appendChild(root);

    /* dialog aksi stiker koleksi + konfirmasi */
    var m1 = document.createElement('div'); m1.className = 'sl-modal'; m1.id = 'sl-sheet';
    m1.innerHTML = '<div class="sl-box"><div class="sl-mh"><b id="sl-sh-name"></b><button type="button" class="sl-x" id="sl-sh-x" aria-label="Tutup">✕</button></div>' +
      '<div class="sl-mp"><img id="sl-sh-img" alt=""/></div>' +
      '<div class="sl-ma"><button type="button" class="sl-btn pri full hidden" id="sl-sh-send">' + icon('send') + T('Kirim ke chat', 'Send to chat') + '</button>' +
      '<button type="button" class="sl-btn" id="sl-sh-dl">' + icon('download') + T('Unduh', 'Download') + '</button>' +
      '<button type="button" class="sl-btn" id="sl-sh-png">' + icon('image') + 'PNG</button>' +
      '<button type="button" class="sl-btn dng full" id="sl-sh-del">' + icon('delete') + T('Hapus dari Koleksi', 'Delete from Collection') + '</button></div></div>';
    document.body.appendChild(m1);
    var m2 = document.createElement('div'); m2.className = 'sl-modal'; m2.id = 'sl-confirm';
    m2.innerHTML = '<div class="sl-box"><div class="sl-mh"><b>' + T('Hapus semua stiker?', 'Delete all stickers?') + '</b></div>' +
      '<p>' + T('Semua stiker di Koleksiku (termasuk yang dipakai di panel stiker chat) akan dihapus dari perangkat ini. Tindakan ini tidak bisa dibatalkan.', 'Every sticker in My Collection (including those in the chat sticker panel) will be removed from this device. This cannot be undone.') + '</p>' +
      '<div class="sl-ma"><button type="button" class="sl-btn" id="sl-cf-no">' + T('Batal', 'Cancel') + '</button><button type="button" class="sl-btn dng" id="sl-cf-yes">' + T('Hapus Semua', 'Delete All') + '</button></div></div>';
    document.body.appendChild(m2);

    var ids = ['engine', 'dot', 'engine-t', 'ctx', 'ctx-name', 'ctx-x', 'drop', 'file', 'cam-file', 'pick', 'cam', 'prog', 'prog-l', 'prog-p', 'prog-f', 'bgs', 'meta', 'stage', 'wrap', 'canvas', 'empty', 'cursor',
      'save', 'send', 'send-t', 'webp', 'png', 'copy', 'tabs', 'bw', 'bw-v', 'sw', 'bc', 'sh', 'shi', 'shi-v', 'enh', 'enh-v', 'smooth', 'brush-on', 'm-erase', 'm-restore', 'bs', 'bs-v',
      'undo', 'redo', 'zoom', 'mini', 'to-stage', 'zoom-t', 'reset', 'txt', 'ts', 'ts-v', 'tp', 'tc', 'tsc', 'res', 'gcount', 'zip', 'clear', 'gg', 'sheet', 'sh-name', 'sh-img', 'sh-x', 'sh-send', 'sh-dl', 'sh-png', 'sh-del',
      'confirm', 'cf-no', 'cf-yes'];
    ids.forEach(function (k) { el[k] = $('sl-' + k); });
    el.root = root;
    el.pctx = el.canvas.getContext('2d', { willReadFrequently: true });
    S.built = true;
    bind();
  }

  /* ---------- terjemahan ID/EN di tempat ---------- */
  function translateIn(box, lg) {
    Array.prototype.forEach.call(box.querySelectorAll('[data-en]'), function (n) {
      if (n.dataset.id == null) n.dataset.id = n.textContent;
      n.textContent = lg === 'en' ? n.dataset.en : n.dataset.id;
    });
    ['placeholder', 'title', 'aria-label'].forEach(function (a) {
      Array.prototype.forEach.call(box.querySelectorAll('[data-en-' + a + ']'), function (n) {
        if (!n.hasAttribute('data-id-' + a)) n.setAttribute('data-id-' + a, n.getAttribute(a) || '');
        n.setAttribute(a, lg === 'en' ? n.getAttribute('data-en-' + a) : n.getAttribute('data-id-' + a));
      });
    });
  }
  function applyLang() {
    var lg = lang();
    // menu & tombol di luar Studio ikut diperbarui, walau Studio belum pernah dibuka
    ['nav-stiker-side', 'mnav-stiker'].forEach(function (id) { var n = $(id); if (n) translateIn(n, lg); });
    var mb = $('sl-chat-btn');
    if (mb) { mb.textContent = '✨ ' + L('Buat', 'Create'); mb.title = L('Buat stiker dari foto (Studio Stiker)', 'Make a sticker from a photo (Sticker Studio)'); }
    var ce = $('sl-conf-edit'); if (ce) ce.textContent = '🎨 ' + L('Edit di Studio', 'Edit in Studio');
    if (!S.built || S.builtLang === lg) return;
    S.builtLang = lg;
    // dialog stiker & konfirmasi menempel di <body>, bukan di dalam tab
    [el.root, el.sheet, el.confirm].forEach(function (box) { translateIn(box, lg); });
    setEngineText();
    updateCtxUI();
    refreshGallery();
  }

  /* ========================================================================
     UI HELPERS
     ======================================================================== */
  function setProgress(on, label, pct) {
    el.prog.classList.toggle('on', !!on);
    if (label) el['prog-l'].textContent = label;
    el['prog-p'].textContent = Math.round(pct || 0) + '%';
    el['prog-f'].style.width = Math.min(100, Math.max(0, pct || 0)) + '%';
  }
  function setEngine(mode) {
    S.engineMode = mode;
    el.dot.className = 'sl-dot' + (mode === 'ready' ? ' ready' : mode === 'fallback' ? ' fallback' : '');
    setEngineText();
  }
  function setEngineText() {
    if (!S.built) return;
    var m = S.engineMode;
    el['engine-t'].textContent = m === 'ready' ? L('Engine Offline Siap ⚡', 'Offline Engine Ready ⚡')
      : m === 'fallback' ? L('Mode Dasar (ketuk untuk muat AI)', 'Basic Mode (tap to load AI)')
      : L('Menyiapkan Engine AI (sekali saja)…', 'Preparing AI engine (one time)…');
  }
  function setHas(v) {
    S.hasSticker = v;
    ['save', 'send', 'webp', 'png', 'copy', 'reset'].forEach(function (k) { el[k].disabled = !v; });
    el.canvas.classList.toggle('vis', v);
    el.empty.style.display = v ? 'none' : '';
  }
  function updateUndoRedo() { el.undo.disabled = !S.undoStack.length; el.redo.disabled = !S.redoStack.length; }

  /* ========================================================================
     ENGINE AI (MediaPipe, di-cache -> jalan offline setelah sekali muat)
     ======================================================================== */
  async function fetchModelWithCache(url) {
    if ('caches' in window) {
      try {
        var cache = await caches.open(CACHE_NAME), hit = await cache.match(url);
        if (hit) return new Uint8Array(await hit.arrayBuffer());
        var resp = await fetch(url, { mode: 'cors' });
        if (!resp.ok) throw new Error('model');
        cache.put(url, resp.clone()).catch(function () {});
        return new Uint8Array(await resp.arrayBuffer());
      } catch (err) {
        var r2 = await fetch(url); if (!r2.ok) throw err;
        return new Uint8Array(await r2.arrayBuffer());
      }
    }
    var r3 = await fetch(url); if (!r3.ok) throw new Error('model');
    return new Uint8Array(await r3.arrayBuffer());
  }
  async function initEngine() {
    if (S.engineBusy || S.segmenter) return;
    S.engineBusy = true; setEngine('loading');
    try {
      var res = await Promise.all([import(VISION_BUNDLE), fetchModelWithCache(MODEL_URL)]);
      var vision = await res[0].FilesetResolver.forVisionTasks(WASM_BASE), buf = res[1];
      var opts = function (d) { return { baseOptions: { modelAssetBuffer: buf, delegate: d }, runningMode: 'IMAGE', outputCategoryMask: false, outputConfidenceMasks: true }; };
      try { S.segmenter = await res[0].ImageSegmenter.createFromOptions(vision, opts('GPU')); }
      catch (g) { S.segmenter = await res[0].ImageSegmenter.createFromOptions(vision, opts('CPU')); }
      setEngine('ready');
    } catch (err) {
      console.warn('Stiker: AI fallback aktif', err);
      S.segmenter = null; setEngine('fallback');
    }
    S.engineBusy = false;
  }

  /* ========================================================================
     PENYIMPANAN -> KOLEKSIKU (koleksi stiker bawaan Pesaner)
     ======================================================================== */
  async function sha(blob) {   // sama persis dengan pn-stiker.js agar deteksi duplikat konsisten
    try {
      var d = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
      return Array.prototype.map.call(new Uint8Array(d), function (x) { return x.toString(16).padStart(2, '0'); }).join('');
    } catch (e) {
      try {
        var a = new Uint8Array(await blob.arrayBuffer()), h1 = 0x811c9dc5, h2 = 0x01000193 ^ a.length;
        for (var i = 0; i < a.length; i++) { h1 = Math.imul(h1 ^ a[i], 0x01000193) >>> 0; h2 = Math.imul(h2 + a[i] + i, 0x85ebca6b) >>> 0; }
        return 'f' + a.length + '-' + h1.toString(16) + h2.toString(16);
      } catch (e2) { return 'r' + Date.now() + Math.random(); }
    }
  }
  function extOf(blob) { return ((blob.type || 'image/webp').split('/')[1] || 'webp').replace('jpeg', 'jpg').replace(/[^a-z0-9]/gi, ''); }
  function refreshChatGrid() {
    var sh = $('sticker-sheet');
    if (sh && sh.classList.contains('open') && typeof renderStickerGrid === 'function') { try { renderStickerGrid(); } catch (e) {} }
  }
  // return 'ok' | 'dup'
  async function saveToCollection(name, blob) {
    var h = await sha(blob), list = await stickerAll();
    for (var i = 0; i < list.length; i++) if (list[i].hash === h) return 'dup';
    await stickerPut({ id: 'st_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7), blob: blob, type: blob.type || 'image/webp', added: Date.now(), hash: h, from: 'lab', name: name });
    try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) {}
    await refreshGallery(); refreshChatGrid();
    return 'ok';
  }
  async function refreshGallery() {
    if (!S.built) return;
    S.galleryUrls.forEach(function (u) { URL.revokeObjectURL(u); }); S.galleryUrls = [];
    var items = [];
    try { items = await stickerAll(); } catch (e) { el.gg.innerHTML = '<div class="sl-ge">' + esc(L('Penyimpanan stiker tidak tersedia di browser ini.', 'Sticker storage is not available in this browser.')) + '</div>'; return; }
    S.gallery = items;
    el.gcount.textContent = items.length;
    el.zip.disabled = el.clear.disabled = !items.length;
    if (!items.length) { el.gg.innerHTML = '<div class="sl-ge">' + esc(L('Belum ada stiker. Upload foto di atas — stiker yang jadi otomatis tersimpan di sini dan muncul di panel stiker chat.', 'No stickers yet. Upload a photo above — finished stickers are saved here and show up in the chat sticker panel.')) + '</div>'; return; }
    el.gg.innerHTML = items.map(function (r) {
      var u = URL.createObjectURL(r.blob); S.galleryUrls.push(u);
      return '<div class="sl-gi" data-id="' + esc(r.id) + '"><img loading="lazy" alt="" src="' + u + '"/></div>';
    }).join('');
  }

  /* ========================================================================
     PIPELINE GAMBAR (port StickerLab)
     ======================================================================== */
  function edt1d(f, n, d, v, z) {
    var INF = 1e12, k = 0; v[0] = 0; z[0] = -INF; z[1] = INF;
    for (var q = 1; q < n; q++) {
      var s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
      while (s <= z[k]) { k--; s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]); }
      k++; v[k] = q; z[k] = s; z[k + 1] = INF;
    }
    k = 0;
    for (var p = 0; p < n; p++) { while (z[k + 1] < p) k++; var dx = p - v[k]; d[p] = dx * dx + f[v[k]]; }
  }
  function distanceTransform(mask, w, h) {
    var INF = 1e12, size = w * h, grid = new Float32Array(size);
    for (var i = 0; i < size; i++) grid[i] = mask[i] >= 128 ? 0 : INF;
    var md = Math.max(w, h), f = new Float32Array(md), d = new Float32Array(md), v = new Int32Array(md), z = new Float32Array(md + 1), x, y;
    for (x = 0; x < w; x++) { for (y = 0; y < h; y++) f[y] = grid[y * w + x]; edt1d(f, h, d, v, z); for (y = 0; y < h; y++) grid[y * w + x] = d[y]; }
    for (y = 0; y < h; y++) { var ro = y * w; for (x = 0; x < w; x++) f[x] = grid[ro + x]; edt1d(f, w, d, v, z); for (x = 0; x < w; x++) grid[ro + x] = Math.sqrt(d[x]); }
    return grid;
  }
  function cleanAndSmoothMask(a, w, h) {
    var n = w * h, visited = new Uint8Array(n), queue = new Int32Array(n), best = null, bestSize = 0, i;
    for (i = 0; i < n; i++) {
      if (a[i] < 110 || visited[i]) continue;
      var head = 0, tail = 0; queue[tail++] = i; visited[i] = 1;
      while (head < tail) {
        var idx = queue[head++], x = idx % w, y = (idx - x) / w, ni;
        if (x > 0) { ni = idx - 1; if (!visited[ni] && a[ni] >= 110) { visited[ni] = 1; queue[tail++] = ni; } }
        if (x < w - 1) { ni = idx + 1; if (!visited[ni] && a[ni] >= 110) { visited[ni] = 1; queue[tail++] = ni; } }
        if (y > 0) { ni = idx - w; if (!visited[ni] && a[ni] >= 110) { visited[ni] = 1; queue[tail++] = ni; } }
        if (y < h - 1) { ni = idx + w; if (!visited[ni] && a[ni] >= 110) { visited[ni] = 1; queue[tail++] = ni; } }
      }
      if (tail > bestSize) { bestSize = tail; best = queue.slice(0, tail); }
    }
    var cleaned = new Uint8Array(n);
    if (best && bestSize > 100) {
      var keep = new Uint8Array(n), k, yy, xx;
      for (k = 0; k < best.length; k++) { cleaned[best[k]] = a[best[k]]; keep[best[k]] = 1; }
      for (yy = 1; yy < h - 1; yy++) for (xx = 1; xx < w - 1; xx++) {
        var id = yy * w + xx; if (keep[id]) continue;
        if (keep[id - 1] || keep[id + 1] || keep[id - w] || keep[id + w]) cleaned[id] = a[id];
      }
    } else cleaned.set(a);
    var out = new Uint8Array(n);
    for (var y2 = 1; y2 < h - 1; y2++) for (var x2 = 1; x2 < w - 1; x2++) {
      var j = y2 * w + x2;
      out[j] = (cleaned[j - w - 1] + cleaned[j - w] * 2 + cleaned[j - w + 1] + cleaned[j - 1] * 2 + cleaned[j] * 4 + cleaned[j + 1] * 2 + cleaned[j + w - 1] + cleaned[j + w] * 2 + cleaned[j + w + 1]) >> 4;
    }
    return out;
  }
  function applyEnhancement() {
    var ctx = S.enhanced.getContext('2d', { willReadFrequently: true });
    ctx.clearRect(0, 0, WORK, WORK);
    var lvl = S.enhanceLevel;
    ctx.filter = 'contrast(' + (1 + lvl * 0.16).toFixed(2) + ') brightness(' + (1 + lvl * 0.08).toFixed(2) + ') saturate(' + (1 + lvl * 0.14).toFixed(2) + ')';
    ctx.drawImage(S.framed, 0, 0); ctx.filter = 'none';
    if (lvl > 0.05) {
      var img = ctx.getImageData(0, 0, WORK, WORK), src = new Uint8ClampedArray(img.data), dst = img.data, amount = lvl * 0.55, w = WORK;
      for (var y = 1; y < w - 1; y++) for (var x = 1; x < w - 1; x++) {
        var i = (y * w + x) * 4; if (src[i + 3] === 0) continue;
        for (var c = 0; c < 3; c++) {
          var cv = src[i + c], avg = (src[i - 4 + c] + src[i + 4 + c] + src[i - w * 4 + c] + src[i + w * 4 + c]) * 0.25, sp = cv + (cv - avg) * amount;
          dst[i + c] = sp < 0 ? 0 : sp > 255 ? 255 : sp;
        }
      }
      ctx.putImageData(img, 0, 0);
    }
  }
  function loadImageFile(file) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function () { URL.revokeObjectURL(url); resolve(img); };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('File gambar tidak valid')); };
      img.src = url;
    });
  }
  async function runSegmentation(src) {
    var w = src.width, h = src.height;
    if (S.segmenter) {
      var result = S.segmenter.segment(src), masks = result.confidenceMasks, raw = masks.length > 1 ? masks[1] : masks[0];
      var mw = raw.width, mh = raw.height, fd = raw.getAsFloat32Array();
      var corner = (fd[0] + fd[mw - 1] + fd[(mh - 1) * mw] + fd[mh * mw - 1]) * 0.25, center = fd[Math.floor(mh * 0.5) * mw + Math.floor(mw * 0.5)];
      var invert = corner > 0.65 && center < 0.45;
      var mc = document.createElement('canvas'); mc.width = mw; mc.height = mh;
      var mctx = mc.getContext('2d'), mi = mctx.createImageData(mw, mh);
      for (var i = 0; i < fd.length; i++) {
        var p = invert ? 1 - fd[i] : fd[i];
        p = Math.max(0, Math.min(1, (p - 0.32) / 0.36)); p = p * p * (3 - 2 * p);
        var ix = i * 4; mi.data[ix] = mi.data[ix + 1] = mi.data[ix + 2] = 255; mi.data[ix + 3] = Math.round(p * 255);
      }
      mctx.putImageData(mi, 0, 0);
      var uc = document.createElement('canvas'); uc.width = w; uc.height = h;
      var uctx = uc.getContext('2d', { willReadFrequently: true }); uctx.imageSmoothingEnabled = true; uctx.imageSmoothingQuality = 'high';
      uctx.drawImage(mc, 0, 0, w, h);
      var ud = uctx.getImageData(0, 0, w, h).data, alpha = new Uint8Array(w * h);
      for (var j = 0; j < w * h; j++) alpha[j] = ud[j * 4 + 3];
      result.close(); return alpha;
    }
    // Tanpa model (belum pernah online): potongan oval lembut di tengah
    var al = new Uint8Array(w * h), cx = w * 0.5, cy = h * 0.48, rx = w * 0.38, ry = h * 0.40;
    for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) {
      var dx = (x - cx) / rx, dy = (y - cy) / ry, dist = Math.sqrt(dx * dx + dy * dy), a = 0;
      if (dist < 0.96) a = 255; else if (dist < 1.0) a = Math.round((1.0 - dist) / 0.04 * 255);
      al[y * w + x] = a;
    }
    return al;
  }

  async function processPhoto(file, autoSave) {
    setProgress(true, L('Memuat & menyiapkan foto...', 'Loading & preparing photo...'), 15);
    var img = await loadImageFile(file), MAX = 1280, sw = img.naturalWidth, sh = img.naturalHeight;
    if (Math.max(sw, sh) > MAX) { var sc0 = MAX / Math.max(sw, sh); sw = Math.round(sw * sc0); sh = Math.round(sh * sc0); }
    var src = document.createElement('canvas'); src.width = sw; src.height = sh;
    src.getContext('2d', { willReadFrequently: true }).drawImage(img, 0, 0, sw, sh);

    setProgress(true, L('Memisahkan subjek dengan AI Offline...', 'Separating subject with offline AI...'), 42);
    await new Promise(function (r) { setTimeout(r, 20); });
    var raw = await runSegmentation(src);

    setProgress(true, L('Merapikan tepi & menghapus noise...', 'Cleaning edges & removing noise...'), 65);
    var cleaned = cleanAndSmoothMask(raw, sw, sh);

    var minX = sw, minY = sh, maxX = 0, maxY = 0, found = 0;
    for (var y = 0; y < sh; y++) for (var x = 0; x < sw; x++) {
      if (cleaned[y * sw + x] > 40) { if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y; found++; }
    }
    if (found < 50) { minX = 0; minY = 0; maxX = sw - 1; maxY = sh - 1; }
    var bw = Math.max(1, maxX - minX + 1), bh = Math.max(1, maxY - minY + 1);
    var pad = Math.round(WORK * 0.125), avail = WORK - pad * 2, scale = Math.min(avail / bw, avail / bh);
    var dw = Math.round(bw * scale), dh = Math.round(bh * scale), dx = Math.round((WORK - dw) / 2), dy = Math.round((WORK - dh) / 2);

    var fctx = S.framed.getContext('2d'); fctx.clearRect(0, 0, WORK, WORK);
    fctx.imageSmoothingEnabled = true; fctx.imageSmoothingQuality = 'high';
    fctx.drawImage(src, minX, minY, bw, bh, dx, dy, dw, dh);

    var mc = document.createElement('canvas'); mc.width = sw; mc.height = sh;
    var mctx = mc.getContext('2d'), mimg = mctx.createImageData(sw, sh);
    for (var i = 0; i < sw * sh; i++) mimg.data[i * 4 + 3] = cleaned[i];
    mctx.putImageData(mimg, 0, 0);
    var fc = document.createElement('canvas'); fc.width = fc.height = WORK;
    var fcx = fc.getContext('2d', { willReadFrequently: true }); fcx.imageSmoothingEnabled = true; fcx.imageSmoothingQuality = 'high';
    fcx.drawImage(mc, minX, minY, bw, bh, dx, dy, dw, dh);
    var fd = fcx.getImageData(0, 0, WORK, WORK).data, framed = new Uint8Array(WORK * WORK);
    for (var k = 0; k < WORK * WORK; k++) framed[k] = fd[k * 4 + 3];

    S.originalMask = new Uint8Array(framed); S.currentMask = new Uint8Array(framed);
    S.undoStack = []; S.redoStack = []; updateUndoRedo();

    setProgress(true, L('Membuat garis die-cut & bayangan...', 'Building die-cut outline & shadow...'), 85);
    applyEnhancement(); recompute();
    setHas(true);

    if (autoSave) {
      var base = (file.name || 'stiker').replace(/\.[^.]+$/, '').slice(0, 24) || 'stiker';
      var webp = await exportWebP();
      await saveToCollection(base, webp);
      el.meta.textContent = '512×512 • ' + extOf(webp).toUpperCase() + ' ' + (webp.size / 1024).toFixed(1) + ' KB';
    }
    setProgress(true, L('Selesai!', 'Done!'), 100);
    setTimeout(function () { setProgress(false); }, 550);
  }

  function effectiveMask() {
    var mask = S.currentMask;
    if (!S.smoothBottom) return mask;
    var out = new Uint8Array(mask), maxY = 0, minX = WORK, maxX = 0, x, y;
    for (y = 0; y < WORK; y++) for (x = 0; x < WORK; x++) if (mask[y * WORK + x] > 128) { if (y > maxY) maxY = y; if (x < minX) minX = x; if (x > maxX) maxX = x; }
    var span = maxX - minX;
    if (span > 120 && maxY > WORK * 0.65) {
      var cx = (minX + maxX) * 0.5, half = span * 0.5, depth = Math.min(26, span * 0.08);
      for (y = Math.max(0, Math.floor(maxY - depth)); y <= maxY; y++) for (x = minX; x <= maxX; x++) {
        var norm = (x - cx) / half, cut = maxY - norm * norm * depth;
        if (y > cut) { var fade = Math.max(0, 1 - (y - cut) / 2.5); out[y * WORK + x] = Math.round(out[y * WORK + x] * fade); }
      }
    }
    return out;
  }
  function recompute() {
    if (!S.currentMask) return;
    var eff = effectiveMask(); S.distMap = distanceTransform(eff, WORK, WORK);
    renderSticker(el.canvas, WORK, eff);
  }
  function rerender() { if (S.currentMask && S.distMap) renderSticker(el.canvas, WORK); }
  function hexToRgb(hex) {
    var c = hex.replace('#', ''), n = parseInt(c.length === 3 ? c.split('').map(function (x) { return x + x; }).join('') : c, 16);
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
  }
  function renderSticker(target, size, effOverride) {
    if (!S.currentMask || !S.distMap) return;
    var eff = effOverride || effectiveMask();
    var bl = document.createElement('canvas'); bl.width = bl.height = WORK;
    var bctx = bl.getContext('2d'), bw = S.borderColor === 'transparent' ? 0 : S.borderWidth;
    if (bw > 0) {
      var bi = bctx.createImageData(WORK, WORK), rgb = hexToRgb(S.borderColor), dist = S.distMap;
      for (var i = 0; i < WORK * WORK; i++) {
        var d = dist[i];
        if (d <= bw + 1.2) {
          var a = d <= bw ? 255 : Math.max(0, Math.min(255, Math.round((bw + 1.2 - d) / 1.2 * 255))), ix = i * 4;
          bi.data[ix] = rgb.r; bi.data[ix + 1] = rgb.g; bi.data[ix + 2] = rgb.b; bi.data[ix + 3] = a;
        }
      }
      bctx.putImageData(bi, 0, 0);
    }
    var sl = document.createElement('canvas'); sl.width = sl.height = WORK;
    var ed = S.enhanced.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, WORK, WORK);
    for (var j = 0; j < WORK * WORK; j++) ed.data[j * 4 + 3] = Math.min(ed.data[j * 4 + 3], eff[j]);
    sl.getContext('2d').putImageData(ed, 0, 0);

    target.width = size; target.height = size;
    var ctx = target.getContext('2d'); ctx.clearRect(0, 0, size, size);
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
    var sf = size / WORK;
    if (S.shadowEnabled && S.shadowIntensity > 0) {
      ctx.save(); ctx.shadowColor = 'rgba(0,0,0,' + S.shadowIntensity.toFixed(2) + ')'; ctx.shadowBlur = 14 * sf; ctx.shadowOffsetX = 0; ctx.shadowOffsetY = 6 * sf;
      ctx.drawImage(bw > 0 ? bl : sl, 0, 0, size, size); ctx.restore();
    }
    if (bw > 0) ctx.drawImage(bl, 0, 0, size, size);
    ctx.drawImage(sl, 0, 0, size, size);
    var txt = S.stickerText.trim();
    if (txt) {
      ctx.save();
      var fs = S.textSize * sf;
      ctx.font = '900 ' + fs + 'px Fredoka, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
      ctx.lineWidth = Math.max(6, fs * 0.22); ctx.strokeStyle = S.textStrokeColor; ctx.fillStyle = S.textColor;
      var yPos = S.textPosition === 'top' ? size * 0.14 : size * 0.87, maxW = size * 0.88;
      ctx.shadowColor = 'rgba(0,0,0,0.35)'; ctx.shadowBlur = 8 * sf; ctx.shadowOffsetY = 3 * sf;
      ctx.strokeText(txt, size / 2, yPos, maxW);
      ctx.shadowColor = 'transparent'; ctx.fillText(txt, size / 2, yPos, maxW);
      ctx.restore();
    }
    if (target === el.canvas && el.mini) { var mctx = el.mini.getContext('2d'); mctx.clearRect(0, 0, el.mini.width, el.mini.height); mctx.drawImage(target, 0, 0, el.mini.width, el.mini.height); }
  }
  function scheduleRecompute() { if (S.raf) return; S.raf = requestAnimationFrame(function () { S.raf = 0; recompute(); }); }

  /* ========================================================================
     EKSPOR
     ======================================================================== */
  function canvasToBlob(c, type, q) { return new Promise(function (r) { c.toBlob(r, type, q); }); }
  async function exportWebP() {
    var t = document.createElement('canvas'); renderSticker(t, 512);
    var qs = [0.92, 0.82, 0.72, 0.62, 0.5], b = null;
    for (var i = 0; i < qs.length; i++) { b = await canvasToBlob(t, 'image/webp', qs[i]); if (b && b.size <= 99 * 1024) break; }
    return b;
  }
  async function exportPNG(size) { var t = document.createElement('canvas'); renderSticker(t, size || 512); return canvasToBlob(t, 'image/png'); }
  function triggerDownload(blob, name) {
    var url = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
  }
  // Di aplikasi Android (WebView) unduhan <a download> tidak jalan -> pakai menu Bagikan bila ada.
  async function deliver(blob, name) {
    if (window.AndroidBridge && typeof window.AndroidBridge.saveFile === 'function') {
      try {
        var data = await new Promise(function (ok, no) { var r = new FileReader(); r.onload = function () { ok(r.result); }; r.onerror = no; r.readAsDataURL(blob); });
        window.AndroidBridge.saveFile(data, name, blob.type || 'application/octet-stream');
        return 'saved';
      } catch (e) { toast(L('Gagal menyimpan file', 'Could not save the file'), 'error'); return 'error'; }
    }
    try {
      var native = !!(window.AndroidBridge && typeof window.AndroidBridge.isNativeApp === 'function');
      if (native && navigator.canShare && navigator.share) {
        var f = new File([blob], name, { type: blob.type });
        if (navigator.canShare({ files: [f] })) { await navigator.share({ files: [f], title: name }); return 'shared'; }
      }
    } catch (e) { if (e && e.name === 'AbortError') return 'abort'; }
    triggerDownload(blob, name); return 'download';
  }
  var crcTable = (function () { var t = new Uint32Array(256); for (var i = 0; i < 256; i++) { var c = i; for (var k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1); t[i] = c >>> 0; } return t; })();
  function crc32(b) { var c = 0xffffffff; for (var i = 0; i < b.length; i++) c = crcTable[(c ^ b[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
  async function buildZip(files) {
    var enc = new TextEncoder(), locals = [], centrals = [], offset = 0;
    for (var n = 0; n < files.length; n++) {
      var f = files[n], nb = enc.encode(f.name), data = new Uint8Array(await f.blob.arrayBuffer()), crc = crc32(data), size = data.length;
      var lh = new ArrayBuffer(30 + nb.length), lv = new DataView(lh);
      lv.setUint32(0, 0x04034b50, true); lv.setUint16(4, 20, true); lv.setUint32(14, crc, true); lv.setUint32(18, size, true); lv.setUint32(22, size, true); lv.setUint16(26, nb.length, true);
      new Uint8Array(lh, 30).set(nb); locals.push(new Uint8Array(lh), data);
      var ch = new ArrayBuffer(46 + nb.length), cv = new DataView(ch);
      cv.setUint32(0, 0x02014b50, true); cv.setUint16(4, 20, true); cv.setUint16(6, 20, true); cv.setUint32(16, crc, true); cv.setUint32(20, size, true); cv.setUint32(24, size, true);
      cv.setUint16(28, nb.length, true); cv.setUint32(42, offset, true); new Uint8Array(ch, 46).set(nb); centrals.push(new Uint8Array(ch));
      offset += 30 + nb.length + size;
    }
    var cs = centrals.reduce(function (a, p) { return a + p.length; }, 0), eo = new ArrayBuffer(22), ev = new DataView(eo);
    ev.setUint32(0, 0x06054b50, true); ev.setUint16(8, files.length, true); ev.setUint16(10, files.length, true); ev.setUint32(12, cs, true); ev.setUint32(16, offset, true);
    return new Blob(locals.concat(centrals, [new Uint8Array(eo)]), { type: 'application/zip' });
  }
  async function blobToPng(blob) {
    var bmp = await createImageBitmap(blob), c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height;
    c.getContext('2d').drawImage(bmp, 0, 0); return canvasToBlob(c, 'image/png');
  }

  /* ========================================================================
     INTEGRASI CHAT
     ======================================================================== */
  function captureCtx() {
    try {
      var g = $('group-thread-view'), c = $('chat-thread-view');
      if (g && !g.classList.contains('hidden') && typeof activeGroupId !== 'undefined' && activeGroupId)
        return { kind: 'group', id: activeGroupId, name: (typeof activeGroupName !== 'undefined' && activeGroupName) || 'Grup' };
      if (c && !c.classList.contains('hidden') && typeof activeChatUsername !== 'undefined' && activeChatUsername) {
        var av = $('chat-thread-avatar');
        return { kind: 'chat', username: activeChatUsername, name: (typeof activeChatName !== 'undefined' && activeChatName) || activeChatUsername, avatar: av ? av.getAttribute('src') || '' : '' };
      }
    } catch (e) {}
    return null;
  }
  function updateCtxUI() {
    if (!S.built) return;
    var c = S.ctx;
    el.ctx.classList.toggle('hidden', !c);
    el.send.classList.toggle('hidden', !c);
    el['sh-send'].classList.toggle('hidden', !c);
    if (c) { el['ctx-name'].textContent = c.name; el['send-t'].textContent = L('Kirim ke ', 'Send to ') + c.name; }
  }
  async function sendBlobToChat(blob) {
    var c = S.ctx; if (!c) { toast(L('Buka chat dulu untuk mengirim stiker', 'Open a chat first to send a sticker'), 'info'); return; }
    try {
      var file = new File([blob], 'sticker.' + extOf(blob), { type: blob.type || 'image/webp' });
      switchTab('chat');
      await new Promise(function (r) { setTimeout(r, 60); });
      if (c.kind === 'group') openGroupThread(c.id, c.name); else openChatThread(c.username, c.name, c.avatar || '');
      await stickerSendFile(file, c.kind);
      S.ctx = null; updateCtxUI();
    } catch (e) { console.error(e); toast(L('Gagal mengirim stiker', 'Failed to send sticker'), 'error'); }
  }

  /* ========================================================================
     INPUT FILE
     ======================================================================== */
  async function handleFiles(list) {
    // stiker WhatsApp (.was) langsung masuk koleksi, tanpa potong AI
    var rest = [];
    for (var z = 0; z < (list || []).length; z++) {
      var item = list[z];
      if (!(window.pnWas && await pnWas.isZip(item))) { rest.push(item); continue; }
      try { var r = await saveToCollection('stiker_wa', await pnWas.convert(item)); toast(r === 'dup' ? L('Stiker ini sudah ada di Koleksiku', 'This sticker is already in My Collection') : L('Stiker WhatsApp tersimpan di Koleksiku!', 'WhatsApp sticker saved to My Collection!')); }
      catch (e) { console.error(e); toast(L('Stiker WhatsApp tidak bisa dibaca', 'Could not read the WhatsApp sticker'), 'error'); }
    }
    if ((list || []).length && !rest.length) return;
    list = rest;
    var files = Array.prototype.slice.call(list || []).filter(function (f) { return /^image\//.test(f.type) || (!f.type && /\.(png|jpe?g|gif|webp|heic)$/i.test(f.name || '')); });
    if (!files.length) { toast(L('Pilih file gambar (JPG, PNG, WebP)', 'Choose image files (JPG, PNG, WebP)'), 'error'); return; }
    if (S.busy) { toast(L('Sedang memproses, tunggu sebentar…', 'Still processing, please wait…'), 'info'); return; }
    S.busy = true;
    try {
      if (!S.segmenter && S.engineMode === 'fallback') toast(L('Mode dasar: potongan oval. Sambungkan internet sekali lalu ketuk status engine untuk memuat AI.', 'Basic mode: oval cutout. Connect to the internet once, then tap the engine status to load the AI.'), 'info');
      if (!S.segmenter && S.engineMode === 'loading') {
        setProgress(true, L('Menunggu engine AI siap…', 'Waiting for the AI engine…'), 5);
        for (var w = 0; w < 120 && S.engineMode === 'loading'; w++) await new Promise(function (r) { setTimeout(r, 250); });
      }
      if (files.length === 1) {
        try { await processPhoto(files[0], true); toast(L('Stiker 1-Klik selesai & tersimpan di Koleksiku!', 'Sticker done & saved to My Collection!')); }
        catch (err) { console.error(err); setProgress(false); toast(L('Gagal memproses foto. Coba foto lain.', 'Could not process the photo. Try another.'), 'error'); }
      } else {
        var ok = 0;
        for (var i = 0; i < files.length; i++) {
          try { setProgress(true, (L('Batch ', 'Batch ')) + (i + 1) + '/' + files.length + ': ' + files[i].name, (i / files.length) * 100); await processPhoto(files[i], true); ok++; }
          catch (err2) { console.error(err2); }
        }
        setProgress(false);
        toast(ok + L(' dari ', ' of ') + files.length + L(' stiker berhasil dibuat!', ' stickers created!'), ok ? 'success' : 'error');
      }
    } finally { S.busy = false; }
  }

  /* ========================================================================
     EVENT
     ======================================================================== */
  function on(n, ev, fn) { if (n) n.addEventListener(ev, fn); }
  function setSwatchOn(btn) { Array.prototype.forEach.call(el.sw.querySelectorAll('button'), function (b) { b.classList.toggle('on', b === btn); }); }
  function isNarrow() { return window.matchMedia && window.matchMedia('(max-width:879px)').matches; }
  function showStage() { if (isNarrow()) { try { el.stage.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (e) { el.stage.scrollIntoView(); } } }
  function bind() {
    on(el['to-stage'], 'click', function () { try { el.stage.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (e) { el.stage.scrollIntoView(); } });
    on(el.pick, 'click', function () { el.file.click(); });
    on(el.cam, 'click', function () { el['cam-file'].click(); });
    [el.file, el['cam-file']].forEach(function (inp) { on(inp, 'change', function (e) { if (e.target.files && e.target.files.length) { var fl = Array.prototype.slice.call(e.target.files); e.target.value = ''; handleFiles(fl); } }); });
    on(el.engine, 'click', function () { if (S.engineMode === 'fallback') { S.engineBusy = false; initEngine(); } });
    on(el['ctx-x'], 'click', function () { S.ctx = null; updateCtxUI(); });

    /* seret & lepas — di halaman Studio tidak memicu overlay "kirim stiker" global */
    ['dragenter', 'dragover', 'dragleave', 'drop'].forEach(function (ev) {
      on(el.root, ev, function (e) {
        var t = e.dataTransfer && e.dataTransfer.types; var files = false;
        if (t) for (var i = 0; i < t.length; i++) if (t[i] === 'Files') files = true;
        if (!files) return;
        e.preventDefault(); e.stopPropagation();
        if (ev === 'dragenter' || ev === 'dragover') el.drop.classList.add('over');
        if (ev === 'dragleave' || ev === 'drop') el.drop.classList.remove('over');
        if (ev === 'drop' && e.dataTransfer.files && e.dataTransfer.files.length) handleFiles(e.dataTransfer.files);
      });
    });
    window.addEventListener('paste', function (e) {
      if (!studioVisible()) return;
      var items = e.clipboardData && e.clipboardData.items; if (!items) return;
      var fl = []; for (var i = 0; i < items.length; i++) if (items[i].type.indexOf('image/') === 0) { var f = items[i].getAsFile(); if (f) fl.push(f); }
      if (fl.length) { e.preventDefault(); handleFiles(fl); }
    });

    Array.prototype.forEach.call(el.bgs.querySelectorAll('button'), function (b) {
      on(b, 'click', function () {
        Array.prototype.forEach.call(el.bgs.querySelectorAll('button'), function (x) { x.classList.toggle('on', x === b); });
        el.stage.className = 'sl-stage ' + b.dataset.bg + (S.brushActive ? ' brush-on' : '');
      });
    });
    Array.prototype.forEach.call(el.tabs.querySelectorAll('button'), function (b) {
      on(b, 'click', function () {
        Array.prototype.forEach.call(el.tabs.querySelectorAll('button'), function (x) { x.classList.toggle('on', x === b); });
        ['style', 'brush', 'text'].forEach(function (p) { $('sl-p-' + p).classList.toggle('on', p === b.dataset.p); });
      });
    });

    /* gaya */
    on(el.bw, 'input', function () { S.borderWidth = +el.bw.value; el['bw-v'].textContent = S.borderWidth + ' px'; rerender(); });
    on(el.sw, 'click', function (e) { var b = e.target.closest('button'); if (!b) return; setSwatchOn(b); S.borderColor = b.dataset.c; rerender(); });
    on(el.bc, 'input', function () { setSwatchOn(null); S.borderColor = el.bc.value; rerender(); });
    on(el.sh, 'change', function () { S.shadowEnabled = el.sh.checked; rerender(); });
    on(el.shi, 'input', function () { var v = +el.shi.value; S.shadowIntensity = v / 100; el['shi-v'].textContent = v + '%'; rerender(); });
    on(el.enh, 'input', function () { var v = +el.enh.value; S.enhanceLevel = v / 100; el['enh-v'].textContent = v + '%'; if (S.hasSticker) { applyEnhancement(); rerender(); } });
    on(el.smooth, 'change', function () { S.smoothBottom = el.smooth.checked; recompute(); });

    /* kuas */
    function brushState(v) { S.brushActive = v; el['brush-on'].checked = v; el.stage.classList.toggle('brush-on', v); if (!v) el.cursor.style.display = 'none'; else showStage(); }
    on(el['brush-on'], 'change', function () { brushState(el['brush-on'].checked); });
    [el['m-erase'], el['m-restore']].forEach(function (b) {
      on(b, 'click', function () {
        el['m-erase'].classList.toggle('on', b === el['m-erase']); el['m-restore'].classList.toggle('on', b === el['m-restore']);
        S.brushMode = b === el['m-erase'] ? 'erase' : 'restore'; if (!S.brushActive) brushState(true);
      });
    });
    on(el.bs, 'input', function () { S.brushSize = +el.bs.value; el['bs-v'].textContent = S.brushSize + ' px'; });
    function pushUndo() { if (!S.currentMask) return; S.undoStack.push(new Uint8Array(S.currentMask)); if (S.undoStack.length > 15) S.undoStack.shift(); S.redoStack = []; updateUndoRedo(); }
    on(el.undo, 'click', function () { if (!S.undoStack.length) return; S.redoStack.push(new Uint8Array(S.currentMask)); S.currentMask = S.undoStack.pop(); updateUndoRedo(); recompute(); });
    on(el.redo, 'click', function () { if (!S.redoStack.length) return; S.undoStack.push(new Uint8Array(S.currentMask)); S.currentMask = S.redoStack.pop(); updateUndoRedo(); recompute(); });
    on(el.zoom, 'click', function () { S.zoomed = !S.zoomed; el.wrap.style.transform = S.zoomed ? 'scale(1.65)' : 'scale(1)'; el['zoom-t'].textContent = S.zoomed ? 'Zoom 1.6x' : 'Zoom 1x'; });
    on(el.reset, 'click', function () { if (!S.originalMask) return; pushUndo(); S.currentMask = new Uint8Array(S.originalMask); recompute(); toast(L('Potongan dikembalikan ke hasil AI awal', 'Cutout restored to the original AI result')); });

    function pt(cx, cy) { var r = el.canvas.getBoundingClientRect(); return { x: (cx - r.left) / r.width * WORK, y: (cy - r.top) / r.height * WORK }; }
    function dot(cx, cy) {
      var r = S.brushSize * 0.5, rs = r * r, x0 = Math.max(0, Math.floor(cx - r)), x1 = Math.min(WORK - 1, Math.ceil(cx + r)), y0 = Math.max(0, Math.floor(cy - r)), y1 = Math.min(WORK - 1, Math.ceil(cy + r)), v = S.brushMode === 'erase' ? 0 : 255;
      for (var y = y0; y <= y1; y++) for (var x = x0; x <= x1; x++) { var dx = x - cx, dy = y - cy; if (dx * dx + dy * dy <= rs) S.currentMask[y * WORK + x] = v; }
    }
    function line(a, b) {
      var dx = b.x - a.x, dy = b.y - a.y, steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) / Math.max(2, S.brushSize * 0.25)));
      for (var i = 0; i <= steps; i++) { var t = i / steps; dot(a.x + dx * t, a.y + dy * t); }
    }
    on(el.stage, 'pointerdown', function (e) {
      if (!S.brushActive || !S.hasSticker) return; e.preventDefault();
      try { el.stage.setPointerCapture(e.pointerId); } catch (x) {}
      pushUndo(); S.isDrawing = true; var p = pt(e.clientX, e.clientY); S.lastPt = p; dot(p.x, p.y); recompute();
    });
    on(el.stage, 'pointermove', function (e) {
      if (!S.brushActive || !S.hasSticker) { el.cursor.style.display = 'none'; return; }
      var sr = el.stage.getBoundingClientRect(), cr = el.canvas.getBoundingClientRect(), sc = cr.width / WORK;
      el.cursor.style.display = 'block'; el.cursor.style.width = el.cursor.style.height = (S.brushSize * sc) + 'px';
      el.cursor.style.left = (e.clientX - sr.left) + 'px'; el.cursor.style.top = (e.clientY - sr.top) + 'px';
      if (!S.isDrawing) return; e.preventDefault();
      var p = pt(e.clientX, e.clientY); line(S.lastPt, p); S.lastPt = p; scheduleRecompute();
    });
    function up(e) { if (!S.isDrawing) return; S.isDrawing = false; S.lastPt = null; try { el.stage.releasePointerCapture(e.pointerId); } catch (x) {} if (S.raf) { cancelAnimationFrame(S.raf); S.raf = 0; } recompute(); }
    on(el.stage, 'pointerup', up); on(el.stage, 'pointercancel', up);
    on(el.stage, 'pointerleave', function () { el.cursor.style.display = 'none'; });

    /* teks & output */
    function needFont() { try { if (document.fonts && document.fonts.load) document.fonts.load('900 ' + S.textSize + 'px Fredoka').then(rerender).catch(function () {}); } catch (e) {} }
    on(el.txt, 'input', function () { S.stickerText = el.txt.value; needFont(); rerender(); });
    on(el.ts, 'input', function () { S.textSize = +el.ts.value; el['ts-v'].textContent = S.textSize + ' px'; rerender(); });
    on(el.tp, 'change', function () { S.textPosition = el.tp.value; rerender(); });
    on(el.tc, 'input', function () { S.textColor = el.tc.value; rerender(); });
    on(el.tsc, 'input', function () { S.textStrokeColor = el.tsc.value; rerender(); });
    on(el.res, 'change', function () { S.exportRes = +el.res.value; });

    /* aksi utama */
    on(el.save, 'click', async function () {
      if (!S.hasSticker) return;
      var webp = await exportWebP(), r = await saveToCollection('stiker_edit_' + Date.now().toString().slice(-4), webp);
      el.meta.textContent = '512×512 • ' + extOf(webp).toUpperCase() + ' ' + (webp.size / 1024).toFixed(1) + ' KB';
      toast(r === 'dup' ? L('Stiker ini sudah ada di Koleksiku', 'This sticker is already in My Collection') : L('Versi editan disimpan ke Koleksiku!', 'Edited version saved to My Collection!'), r === 'dup' ? 'info' : 'success');
    });
    on(el.send, 'click', async function () {
      if (!S.hasSticker) return;
      var webp = await exportWebP();
      try { await saveToCollection('stiker_' + Date.now().toString().slice(-5), webp); } catch (e) {}
      await sendBlobToChat(webp);
    });
    on(el.webp, 'click', async function () {
      if (!S.hasSticker) return; var b = await exportWebP(); await deliver(b, 'stickerlab_' + Date.now() + '.' + extOf(b));
      toast('WebP ' + L('diunduh', 'ready') + ' (' + (b.size / 1024).toFixed(1) + ' KB)');
    });
    on(el.png, 'click', async function () {
      if (!S.hasSticker) return; var b = await exportPNG(S.exportRes); await deliver(b, 'stickerlab_' + S.exportRes + 'px_' + Date.now() + '.png');
      toast('PNG ' + S.exportRes + '×' + S.exportRes + ' ' + L('diunduh', 'ready'));
    });
    on(el.copy, 'click', async function () {
      if (!S.hasSticker) return;
      try { var b = await exportPNG(512); await navigator.clipboard.write([new ClipboardItem({ 'image/png': b })]); toast(L('Stiker disalin! Tinggal tempel (Paste) di chat.', 'Sticker copied! Just paste it in a chat.')); }
      catch (e) { toast(L('Browser tidak mengizinkan salin gambar otomatis. Gunakan tombol Unduh.', 'Your browser blocked image copy. Use the Download button.'), 'error'); }
    });

    /* koleksi */
    on(el.gg, 'click', function (e) {
      var it = e.target.closest('.sl-gi'); if (!it) return;
      var r = S.gallery.filter(function (x) { return x.id === it.dataset.id; })[0]; if (!r) return;
      S.sheetId = r.id; el['sh-name'].textContent = r.name || L('Stiker', 'Sticker');
      el['sh-img'].src = it.querySelector('img').src; updateCtxUI(); el.sheet.classList.add('open');
    });
    on(el.sheet, 'click', function (e) { if (e.target === el.sheet) el.sheet.classList.remove('open'); });
    on(el['sh-x'], 'click', function () { el.sheet.classList.remove('open'); });
    function cur() { return S.gallery.filter(function (x) { return x.id === S.sheetId; })[0]; }
    on(el['sh-send'], 'click', async function () { var r = cur(); if (!r) return; el.sheet.classList.remove('open'); await sendBlobToChat(r.blob); });
    on(el['sh-dl'], 'click', async function () { var r = cur(); if (r) await deliver(r.blob, (r.name || 'stiker') + '.' + extOf(r.blob)); });
    on(el['sh-png'], 'click', async function () { var r = cur(); if (!r) return; try { await deliver(await blobToPng(r.blob), (r.name || 'stiker') + '.png'); } catch (e) { toast(L('Gagal mengubah ke PNG', 'Could not convert to PNG'), 'error'); } });
    on(el['sh-del'], 'click', async function () {
      var r = cur(); if (!r) return; el.sheet.classList.remove('open');
      try { await stickerDel(r.id); } catch (e) {}
      await refreshGallery(); refreshChatGrid(); toast(L('Stiker dihapus dari Koleksiku', 'Sticker removed from My Collection'));
    });
    on(el.zip, 'click', async function () {
      var items = S.gallery; if (!items.length) return;
      toast(L('Menyiapkan paket ZIP...', 'Preparing ZIP pack...'), 'info');
      var files = items.map(function (r, i) { return { name: String(i + 1).padStart(2, '0') + '_' + (r.name || 'stiker').replace(/[^\w.-]+/g, '_') + '.' + extOf(r.blob), blob: r.blob }; });
      var z = await buildZip(files); await deliver(z, 'StickerLab_Pack_' + items.length + 'pcs.zip');
    });
    on(el.clear, 'click', function () { el.confirm.classList.add('open'); });
    on(el['cf-no'], 'click', function () { el.confirm.classList.remove('open'); });
    on(el.confirm, 'click', function (e) { if (e.target === el.confirm) el.confirm.classList.remove('open'); });
    on(el['cf-yes'], 'click', async function () {
      el.confirm.classList.remove('open');
      var items = S.gallery.slice(); for (var i = 0; i < items.length; i++) { try { await stickerDel(items[i].id); } catch (e) {} }
      await refreshGallery(); refreshChatGrid(); toast(L('Koleksi stiker dikosongkan', 'Sticker collection cleared'));
    });
  }

  /* ========================================================================
     NAVIGASI (menu Stiker di samping Telepon)
     ======================================================================== */
  function studioVisible() { return !!(S.built && !el.root.classList.contains('hidden')); }
  function setNavOn(on) {
    var m = $('mnav-stiker'), s = $('nav-stiker-side');
    if (m) m.classList.toggle('wa-on', on);
    if (s) s.classList.toggle('active', on);
  }
  function openStudio() {
    build(); if (!S.built) return;
    var fromChat = $('tab-chat') && !$('tab-chat').classList.contains('hidden');
    if (fromChat) S.ctx = captureCtx();
    try { if (typeof stopChatThreadPolling === 'function') stopChatThreadPolling(); } catch (e) {}
    try { if (typeof stopGroupThreadPolling === 'function') stopGroupThreadPolling(); } catch (e) {}
    try { if (typeof stopChatListPolling === 'function') stopChatListPolling(); } catch (e) {}
    ALL_TABS.forEach(function (t) { var n = $('tab-' + t); if (n) n.classList.add('hidden'); });
    Array.prototype.forEach.call(document.querySelectorAll('[id^="nav-"][id$="-side"]'), function (n) { n.classList.remove('active'); });
    ['chat', 'telepon'].forEach(function (t) { var b = $('mnav-' + t); if (b) b.classList.remove('wa-on'); });
    el.root.classList.remove('hidden'); setNavOn(true);
    try { waCloseMenu(); } catch (e) {}
    S.builtLang = ''; applyLang(); updateCtxUI(); setEngineText();
    if (S.engineMode === 'idle') initEngine();
    refreshGallery();
    try { window.scrollTo(0, 0); } catch (e) {}
  }
  function hookNav() {
    var side = $('nav-telepon-side'), mob = $('mnav-telepon');
    if (side && !$('nav-stiker-side')) {
      var d = document.createElement('div'); d.className = 'nav-link'; d.id = 'nav-stiker-side';
      d.setAttribute('onclick', "switchTab('stiker')");
      d.innerHTML = icon('add_reaction').replace('class="', 'class="text-lg ') + ' <span data-en="Stickers">Stiker</span>';
      side.parentNode.insertBefore(d, side.nextSibling);
    }
    if (mob && !$('mnav-stiker')) {
      var b = document.createElement('button'); b.type = 'button'; b.id = 'mnav-stiker';
      b.className = 'flex flex-col items-center gap-0.5 px-3 py-1';
      b.setAttribute('onclick', "switchTab('stiker')");
      b.innerHTML = '<span class="material-symbols-outlined text-on-surface-muted">add_reaction</span><span class="text-[10px] font-semibold text-on-surface-muted" data-en="Stickers">Stiker</span>';
      mob.parentNode.insertBefore(b, mob.nextSibling);
    }
    var lg = lang(); if (lg === 'en') Array.prototype.forEach.call(document.querySelectorAll('#nav-stiker-side [data-en],#mnav-stiker [data-en]'), function (n) { n.textContent = n.dataset.en; });
  }

  var _switch = window.switchTab;
  window.switchTab = function (tab) {
    if (tab === 'stiker') return openStudio();
    if (studioVisible()) { el.root.classList.add('hidden'); setNavOn(false); }
    return _switch.apply(this, arguments);
  };

  // toggle ID/EN: langsung terapkan, tanpa harus pindah menu
  var _setLang = window.setLang;
  if (typeof _setLang === 'function') window.setLang = function () { var r = _setLang.apply(this, arguments); applyLang(); return r; };

  /* ========================================================================
     TOMBOL DI PANEL STIKER CHAT & DIALOG TEMPEL/SERET
     ======================================================================== */
  function hookChatUI() {
    var head = document.querySelector('#sticker-sheet .sticker-head');
    if (head && !$('sl-chat-btn')) {
      var b = document.createElement('button'); b.type = 'button'; b.id = 'sl-chat-btn'; b.className = 'sticker-btn';
      b.textContent = '✨ ' + L('Buat', 'Create');
      b.title = L('Buat stiker dari foto (Studio Stiker)', 'Make a sticker from a photo (Sticker Studio)');
      b.onclick = function () { try { closeStickerSheet(); } catch (e) {} switchTab('stiker'); };
      var add = head.querySelector('.sticker-btn.primary');
      head.insertBefore(b, add || head.lastElementChild);
    }
    var conf = document.querySelector('#sticker-confirm .sticker-panel > div:last-child');
    if (conf && !$('sl-conf-edit')) {
      var e2 = document.createElement('button'); e2.type = 'button'; e2.id = 'sl-conf-edit'; e2.className = 'sticker-btn';
      e2.textContent = '🎨 ' + L('Edit di Studio', 'Edit in Studio');
      e2.onclick = function () {
        var f = (typeof stickerPending !== 'undefined') ? stickerPending : null;
        try { closeStickerConfirm(); } catch (e) {}
        if (!f) return;
        switchTab('stiker'); handleFiles([f]);
      };
      conf.appendChild(e2);
    }
  }

  /* ========================================================================
     INIT
     ======================================================================== */
  function init() {
    hookNav(); hookChatUI();
    var sh = $('sticker-sheet');
    if (sh) new MutationObserver(function () { hookChatUI(); }).observe(sh, { childList: true, subtree: true });
    // menu di sidebar/bar bawah bisa dirender ulang oleh skrip lain -> pasang lagi bila hilang
    setInterval(function () { if (!$('mnav-stiker') || !$('nav-stiker-side')) hookNav(); }, 4000);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
