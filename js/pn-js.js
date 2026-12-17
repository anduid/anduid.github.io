(function(){
const EN=()=>typeof currentLang!=='undefined'&&currentLang==='en',L=(a,b)=>EN()?b:a;
const CATS=[['musik','Musik','Music','#E11D48'],['film','Film','Film','#6366F1'],['podcast','Podcast','Podcast','#0EA5E9'],['tutorial','Tutorial','Tutorial','#10B981'],['hiburan','Hiburan','Entertainment','#F97316'],['iklan','Iklan','Ads','#CA8A04'],['lainnya','Lainnya','Other','#64748B']];
const CAT=Object.fromEntries(CATS.map(c=>[c[0],c]));
const catRe=/#(musik|music|film|podcast|tutorial|hiburan|iklan|ads|lainnya)\b/i;
const $=id=>document.getElementById(id);
const ls={g(k,d){try{const v=JSON.parse(localStorage.getItem(k));return v==null?d:v}catch(e){return d}},s(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}}};
const uk=b=>'pesaner_'+b+'_'+((typeof currentUser!=='undefined'&&currentUser)?currentUser.username:'x');
const F=Object.assign({type:'text',cat:'all'},ls.g('pesaner_feedfilter',{}));if(F.type!=='yt'&&F.type!=='img')F.type='text';
let tries=0,PL=null,RM=[],cur=-1,yp=null,errs=0,locked=false;
const nm=c=>L(CAT[c][1],CAT[c][2]);
const imgRe=/\s*\[img:([a-z0-9]+)\]/i;
function info(p){const id=extractYoutubeId(p.content);if(!id){const m=String(p.content).match(imgRe);return m?{yt:false,img:true,id:m[1]}:{yt:false}}let c=(String(p.content).match(catRe)||[])[1];c=c?c.toLowerCase():'lainnya';if(c==='music')c='musik';if(c==='ads')c='iklan';return{yt:true,id,cat:c}}
const snip=c=>String(c).replace(/https?:\/\/\S+|www\.\S+/g,'').replace(/#\w+/g,'').trim().slice(0,70)||'Video YouTube';
function load(){if(PL)return;PL=ls.g(uk('pl'),[]);RM=ls.g(uk('plrm'),[]);$('pn-auto').checked=ls.g(uk('auto'),true)}
function save(){ls.s(uk('pl'),PL);ls.s(uk('plrm'),RM)}
// ---------- filter + rail ----------
function types(){const T=[['text','💬 '+L('Teks','Text')],['img','🖼 '+L('Gambar','Images')],['yt','▶ YouTube']];
  $('pn-types').innerHTML=T.map(t=>`<button class="${F.type===t[0]?'on':''}" onclick="PN.type('${t[0]}')">${t[1]}</button>`).join('');
  const ch=$('pn-chips');ch.classList.toggle('hidden',F.type!=='yt');const lb=$('pn-lockbar');if(lb)lb.classList.toggle('hidden',F.type!=='yt'&&!locked);
  ch.innerHTML=[['all',L('Semua','All')]].concat(CATS.map(c=>[c[0],nm(c[0])])).map(c=>`<button class="${F.cat===c[0]?'on':''}" onclick="PN.cat('${c[0]}')">${c[1]}</button>`).join('')}
const GR=['#EC4899,#F97316','#6366F1,#06B6D4','#10B981,#3B82F6','#F59E0B,#EF4444','#8B5CF6,#EC4899','#0EA5E9,#10B981'];
const hs=x=>{let h=0;for(const c of String(x))h=(h*31+c.charCodeAt(0))>>>0;return h};
const dbo=()=>new Promise((res,rej)=>{const r=indexedDB.open('pesaner_img',1);r.onupgradeneeded=()=>r.result.createObjectStore('imgs',{keyPath:'id'});r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)});
async function idbPut(id,blob){const d=await dbo();return new Promise((res,rej)=>{const t=d.transaction('imgs','readwrite');t.objectStore('imgs').put({id,blob});t.oncomplete=res;t.onerror=()=>rej(t.error)})}
async function idbGet(id){try{const d=await dbo();return await new Promise(res=>{const q=d.transaction('imgs').objectStore('imgs').get(id);q.onsuccess=()=>res(q.result?q.result.blob:null);q.onerror=()=>res(null)})}catch(e){return null}}
const URLS={};async function imgUrl(id){if(URLS[id]!==undefined)return URLS[id];const b=await idbGet(id);return URLS[id]=b?URL.createObjectURL(b):null}
function hydrate(){document.querySelectorAll('[data-iid]:not([data-ok])').forEach(async el=>{el.dataset.ok=1;const u=await imgUrl(el.dataset.iid);if(u){el.style.backgroundImage='url('+u+')';el.classList.add('has')}else el.classList.add('miss')})}
window.pnImg=p=>{const i=info(p);return i.img?`<div class="pn-pic" data-iid="${i.id}" onclick="PN.zoom('${i.id}')"></div>`:''};
function icard(p,sel){const i=info(p),t=pnTxt(p);
  return `<div class="pn-card pn-ic${sel&&sel.id===p.id?' sel':''}" data-iid="${i.id}" onclick="PN.go('${p.id}')"><div class="pn-ct"><b>${escHtml(t.slice(0,60))}</b><small>@${escHtml(p.authorUsername)}</small></div></div>`}
let pend=null;
function shrink(f){return new Promise((res,rej)=>{const im=new Image(),u=URL.createObjectURL(f);im.onload=()=>{const k=Math.min(1,1280/Math.max(im.width,im.height)),c=document.createElement('canvas');c.width=Math.round(im.width*k);c.height=Math.round(im.height*k);const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);x.drawImage(im,0,0,c.width,c.height);URL.revokeObjectURL(u);c.toBlob(b=>b?res(b):rej(),'image/jpeg',.82)};im.onerror=rej;im.src=u})}
function ycard(p,sel){const i=info(p),c=CAT[i.cat],it=PL.find(x=>x.id===i.id);
  return `<div class="pn-card${sel&&sel.id===p.id?' sel':''}" onclick="PN.go('${p.id}')"><img loading="lazy" src="https://img.youtube.com/vi/${i.id}/hqdefault.jpg" alt=""><span class="pn-bd" style="background:${c[3]}">${nm(i.cat)}</span><span class="pn-pl">▶</span><div class="pn-ct"><b>${escHtml(it&&it.n?it.t:snip(p.content))}</b><small>@${escHtml(p.authorUsername)}</small></div></div>`}
function tcard(p,sel){const t=String(p.content||'').trim();
  return `<div class="pn-card pn-tc${sel&&sel.id===p.id?' sel':''}" style="background:linear-gradient(160deg,${GR[hs(p.id)%GR.length]})" onclick="PN.go('${p.id}')"><div class="pn-th"><img src="${resolveAvatarUrl({name:p.authorName,avatarUrl:p.authorAvatarUrl})}" alt=""><small>${escHtml(p.authorName)}</small></div><p>${escHtml(t.length>140?t.slice(0,140)+'…':t)}</p></div>`}
function draw(){
  load();types();document.body.classList.add('pn-yt');
  const all=allPosts||[],isY=F.type==='yt',isI=F.type==='img';
  const src=isY?all.filter(p=>{const i=info(p);return i.yt&&(F.cat==='all'||i.cat===F.cat)}):isI?all.filter(p=>info(p).img):all.filter(p=>!info(p).yt&&!info(p).img);
  const selP=src.find(p=>p.id===F.sel)||src[0];
  {const pc=$('posts-container'),keep=locked&&selP&&pc.querySelector('#post-'+selP.id+' .yt-embed-wrap iframe');if(!keep)pc.innerHTML=selP?postCard(selP):''}
  $('pn-rail-wrap').classList.toggle('hidden',!src.length);
  const rl=$('pn-rail'),sl=rl.scrollLeft,hm=typeof feedHasMore!=='undefined'&&feedHasMore;
  rl.innerHTML=src.map(p=>isY?ycard(p,selP):isI?icard(p,selP):tcard(p,selP)).join('')+(hm?`<div class="pn-card pn-more" onclick="loadMoreFeed()"><span style="font-size:30px">⬇️</span><b>${L('Muat Lainnya','Load more')}</b></div>`:'');rl.scrollLeft=sl;
  const em=$('pn-empty'),none=!src.length;
  if(none&&hm&&tries<5){tries++;em.classList.remove('hidden');em.textContent='⏳';loadMoreFeed();}
  else{em.classList.toggle('hidden',!none);em.textContent=isY?'🎬':isI?'🖼':'💬'}
  sync(all);bar();hydrate();
}
const _rp=window.renderPosts;
window.renderPosts=function(posts,cid){if(cid!=='posts-container')return _rp(posts,cid);draw()};
const stripRe=/\s*#(musik|music|film|podcast|tutorial|hiburan|iklan|ads|lainnya)\b/ig;window.pnTxt=p=>{let c=String(p.content).replace(imgRe,'');return info(p).yt?c.replace(stripRe,'').trim():c.trim()};
window.pnBadge=p=>{const i=info(p);return i.yt?`<span class="pn-tag" style="background:${CAT[i.cat][3]}">${nm(i.cat)}</span>`:''};
window.pnMusicBtn=p=>{const i=info(p);return i.yt&&i.cat==='musik'?`<button class="action-btn pn-mbtn" onclick="PN.go('${p.id}')">🎵</button>`:''};
// ---------- playlist ----------
function sync(posts){let ch=false;posts.forEach(p=>{const i=info(p);if(i.yt&&i.cat==='musik'&&!PL.some(x=>x.id===i.id)&&!RM.includes(i.id)){PL.push({id:i.id,by:p.authorUsername,t:snip(p.content)});ch=true}});if(ch)save();
  PL.filter(x=>!x.n&&!x.f).slice(0,6).forEach(meta)}
function meta(x){x.f=1;fetch('https://www.youtube.com/oembed?format=json&url='+encodeURIComponent('https://youtu.be/'+x.id)).then(r=>r.ok?r.json():null).then(j=>{if(j){x.t=j.title;x.by=x.by||j.author_name;x.n=1;save();bar();if(!$('pn-modal').classList.contains('hidden'))lst()}}).catch(()=>{})}
function bar(){const b=$('pn-bar');if(!PL||!PL.length||cur<0){return}
  const x=PL[cur];if(!x)return;$('pn-t').textContent=x.t;$('pn-s').textContent=(cur+1)+'/'+PL.length+' · @'+(x.by||'');
  $('pn-pp').textContent=yp&&yp.getPlayerState&&yp.getPlayerState()===1?'⏸':'▶';
  if('mediaSession' in navigator&&window.MediaMetadata){navigator.mediaSession.metadata=new MediaMetadata({title:x.t,artist:x.by||'Pesaner',artwork:[{src:`https://img.youtube.com/vi/${x.id}/hqdefault.jpg`,sizes:'480x360',type:'image/jpeg'}]})}}
let last=0;
function hb(on){const b=$('pn-hbtn');if(b){b.classList.toggle('on',on);b.textContent=on?'⏹':'🎵';b.title=on?'Stop':'Musik'}}
function applyMin(m){$('pn-bar').classList.toggle('min',m);document.body.classList.toggle('pn-playing',!m&&cur>=0);$('pn-mn').textContent=m?'⌃':'⌄';if(m)$('pn-vid').classList.remove('big')}
function api(cb){if(window.YT&&YT.Player)return cb();window.onYouTubeIframeAPIReady=cb;if(!$('pn-yta')){const s=document.createElement('script');s.id='pn-yta';s.src='https://www.youtube.com/iframe_api';document.head.appendChild(s)}}
function play(i){if(!PL.length)return;cur=((i%PL.length)+PL.length)%PL.length;last=cur;hb(true);$('pn-bar').classList.remove('hidden');applyMin(ls.g('pesaner_pn_min',true));bar();
  api(()=>{const id=PL[cur].id;if(yp&&yp.loadVideoById)yp.loadVideoById(id);else yp=new YT.Player('pn-yt',{width:'100%',height:'100%',videoId:id,playerVars:{autoplay:1,playsinline:1,rel:0},events:{onReady:e=>e.target.playVideo(),
   onStateChange:e=>{if(e.data===1)errs=0;if(e.data===0&&$('pn-auto').checked)play(cur+1);bar()},
   onError:()=>{if(++errs<PL.length){showToast(L('Video tidak bisa di-embed, lanjut ke lagu berikutnya','Video not embeddable, skipping'),'error');if($('pn-auto').checked)play(cur+1)}}}})})}
function lst(){load();$('pn-mc').textContent='';
  $('pn-list').innerHTML=PL.map((x,i)=>`<div class="pn-li ${i===cur?'now':''}"><img src="https://img.youtube.com/vi/${x.id}/default.jpg" alt=""><div class="t"><b>${escHtml(x.t)}</b><span style="opacity:.7">@${escHtml(x.by||'')}${i===cur?' ▶':''}</span></div><button onclick="PN.mv(${i},-1)">▲</button><button onclick="PN.mv(${i},1)">▼</button><button onclick="PN.play(${i})">▶</button><button onclick="PN.rm(${i})">✕</button></div>`).join('')||`<p class="pn-none">🎵</p>`}
function composer(){const ta=$('post-content'),row=$('pn-cc');if(!ta)return;const has=!!extractYoutubeId(ta.value),m=(ta.value.match(catRe)||[])[1];
  row.classList.toggle('hidden',!has);let cc=m?m.toLowerCase():'lainnya';if(cc==='music')cc='musik';if(cc==='ads')cc='iklan';
  row.innerHTML=CATS.map(c=>`<button type="button" class="${cc===c[0]?'on':''}" onclick="PN.pick('${c[0]}')">${nm(c[0])}</button>`).join('')}
window.PN={
 type(t){F.type=t;tries=0;ls.s('pesaner_feedfilter',F);draw()},
 cat(c){F.cat=c;tries=0;ls.s('pesaner_feedfilter',F);draw()},
 go(pid){const p=(allPosts||[]).find(x=>x.id===pid);if(!p)return;const i=info(p);load();F.sel=pid;draw();
  if(i.cat==='musik'){sync([p]);play(PL.findIndex(x=>x.id===i.id))}
  const w=document.querySelector('#post-'+pid+' .yt-embed-wrap');if(w){if(i.cat!=='musik')playYoutubeEmbed(w.id,i.id);w.scrollIntoView({behavior:'smooth',block:'center'})}else{const c=document.getElementById('post-'+pid);if(c)c.scrollIntoView({behavior:'smooth',block:'nearest'})}},
 play,step(d){play(cur+d)},
 toggle(){if(!yp)return;yp.getPlayerState()===1?yp.pauseVideo():yp.playVideo();setTimeout(bar,300)},
 setAuto(v){ls.s(uk('auto'),v)},big(){if(!$('pn-bar').classList.contains('min'))$('pn-vid').classList.toggle('big')},
 min(){const m=!$('pn-bar').classList.contains('min');ls.s('pesaner_pn_min',m);applyMin(m)},
 power(){if(cur>=0)return PN.close();load();if(!PL.length){PN.open_();return}play(last)},
 close(){hb(false);if(yp&&yp.stopVideo)yp.stopVideo();cur=-1;$('pn-vid').classList.remove('big');$('pn-bar').classList.add('hidden');document.body.classList.remove('pn-playing')},
 open_(){load();lst();$('pn-modal').classList.remove('hidden')},shut(){$('pn-modal').classList.add('hidden')},
 mv(i,d){const j=i+d;if(j<0||j>=PL.length)return;const c=PL[cur];[PL[i],PL[j]]=[PL[j],PL[i]];cur=c?PL.indexOf(c):-1;save();lst()},
 rm(i){RM.push(PL[i].id);PL.splice(i,1);if(i<cur)cur--;else if(i===cur)cur=-1;save();lst()},
 shuf(){const c=PL[cur];for(let i=PL.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[PL[i],PL[j]]=[PL[j],PL[i]]}cur=c?PL.indexOf(c):-1;save();lst()},
 clear(){if(!confirm(L('Kosongkan playlist?','Clear playlist?')))return;PL.forEach(x=>RM.push(x.id));PL=[];save();PN.close();lst()},
 async add(){const u=$('pn-url').value.trim(),id=extractYoutubeId(u);if(!id){showToast(L('Link YouTube tidak valid','Invalid YouTube link'),'error');return}
  load();RM=RM.filter(x=>x!==id);if(!PL.some(x=>x.id===id)){const x={id,t:'Video YouTube',by:currentUser.username};PL.push(x);meta(x)}save();
  if($('pn-share').checked){const b=$('pn-addb');b.disabled=true;try{const r=await apiCall('createPost',{username:currentUser.username,content:('https://youtu.be/'+id+' #musik'),privacy:'public'});if(r.success){cacheInvalidate([userCacheKey('feed')]);loadFeed()}}catch(e){}b.disabled=false}
  $('pn-url').value='';lst();showToast(L('Ditambahkan ke playlist','Added to playlist'))},
 async pick_(inp){const f=inp.files&&inp.files[0];if(!f)return;try{pend=await shrink(f);const pv=$('pn-img-pv');pv.querySelector('img').src=URL.createObjectURL(pend);pv.classList.remove('hidden')}catch(e){showToast(L('Gambar tidak bisa dibaca','Cannot read image'),'error')}inp.value=''},
 unpick(){pend=null;$('pn-img-pv').classList.add('hidden')},
 async zoom(id){const u=await imgUrl(id);if(!u)return;$('pn-lb-img').src=u;$('pn-lb').classList.remove('hidden')},
 unzoom(){$('pn-lb').classList.add('hidden');$('pn-lb-img').removeAttribute('src')},
 pick(c){const ta=$('post-content');ta.value=ta.value.replace(/\s*#(musik|music|film|podcast|tutorial|hiburan|iklan|ads|lainnya)\b/ig,'').trimEnd()+' #'+c;ta.dispatchEvent(new Event('input'));composer()}};
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('pn-lb').classList.contains('hidden'))PN.unzoom()});
document.addEventListener('input',e=>{if(e.target&&e.target.id==='post-content')composer()});
const _op=window.openPostModal;window.openPostModal=function(){_op.apply(this,arguments);PN.unpick();composer()};
const _sp=window.submitPost;window.submitPost=async function(){
 if(pend){try{const id='i'+Date.now().toString(36)+Math.random().toString(36).slice(2,6);await idbPut(id,pend);const ta=$('post-content');ta.value=(ta.value.trim()+' [img:'+id+']').trim();ta.dispatchEvent(new Event('input'));PN.unpick()}catch(e){showToast(L('Gagal menyimpan gambar','Failed to save image'),'error');return}}
 return _sp.apply(this,arguments)};
document.addEventListener('DOMContentLoaded',()=>{types()});
// ---------- kunci layar (khusus filter YouTube) ----------
// Saat terkunci, semua klik/ketukan di luar pemutar video, bar musik, dan tombol buka-kunci diabaikan.
// Scroll tetap jalan. Buka kunci: TAHAN tombol 0,8 detik (supaya tidak terbuka tanpa sengaja).
// Status kunci hanya di memori halaman: minimize/maximize tidak mengubahnya dan tidak menyentuh pemutaran video.
const LOK='.yt-embed-wrap,#pn-bar,#pn-lock-btn,#pn-lock-pill';
const pill=document.createElement('div');pill.id='pn-lock-pill';pill.className='hidden';pill.innerHTML='<button type="button"><i></i><span></span></button>';document.body.appendChild(pill);
let holdT=null,holdEl=null;
function lockUI(){const b=$('pn-lock-btn'),h=$('pn-lock-hint');if(!b)return;
  b.innerHTML='<i></i><span>'+(locked?L('🔒 Terkunci · tahan untuk membuka','🔒 Locked · hold to unlock'):L('🔓 Kunci Layar','🔓 Lock Screen'))+'</span>';
  if(h)h.textContent=locked?L('Hanya pemutar video yang bisa disentuh','Only the video player is touchable'):L('Cegah menu lain terpencet saat menonton','Prevent accidental taps while watching');
  pill.querySelector('span').textContent=L('🔒 Layar terkunci · tahan untuk membuka','🔒 Screen locked · hold to unlock');
  pill.classList.toggle('hidden',!locked);document.body.classList.toggle('pn-locked',locked);
  const lb=$('pn-lockbar');if(lb)lb.classList.toggle('hidden',F.type!=='yt'&&!locked)}
function holdEnd(){clearTimeout(holdT);holdT=null;if(holdEl){holdEl.classList.remove('pn-holding');holdEl=null}}
function holdStart(el){holdEnd();holdEl=el;void el.offsetWidth;el.classList.add('pn-holding');holdT=setTimeout(()=>{holdEnd();PN.unlock()},800)}
function guard(e){
  if(!locked)return;
  const t=e.target;
  if(t&&t.closest){
    const hb=t.closest('#pn-lock-btn,#pn-lock-pill button');
    if(hb){if(e.type==='pointerdown')holdStart(hb);return}
    if(t.closest(LOK))return;
  }
  e.stopPropagation();e.stopImmediatePropagation();
  if(e.type==='click'||e.type==='submit'||e.type==='contextmenu'||e.type==='auxclick')e.preventDefault();
}
['pointerup','pointercancel','blur'].forEach(n=>window.addEventListener(n,holdEnd,true));
['click','dblclick','auxclick','mousedown','mouseup','pointerdown','pointerup','touchstart','touchend','submit','contextmenu'].forEach(n=>window.addEventListener(n,guard,true));
// jaga-jaga: pastikan penanda kunci tetap menempel setelah minimize/maximize/ubah ukuran jendela
['visibilitychange','focus','resize','pageshow'].forEach(n=>window.addEventListener(n,()=>{if(locked)document.body.classList.add('pn-locked')}));
PN.lock=function(){if(locked){showToast(L('Tahan tombol selama 1 detik untuk membuka kunci','Hold the button for 1 second to unlock'));return}
  locked=true;lockUI();showToast(L('Layar dikunci. Tahan tombol untuk membuka.','Screen locked. Hold the button to unlock.'))};
PN.unlock=function(){if(!locked)return;locked=false;lockUI();showToast(L('Kunci dibuka','Unlocked'))};
lockUI();
document.addEventListener('DOMContentLoaded',lockUI);

})();
