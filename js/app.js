"use strict";
/* =========================================================
   RaveDeWish
   - L'hôte est la source de vérité, les invités se calent sur lui.
   - Si l'hôte disparaît, le plus ancien invité reprend la salle.
   - Réseau : PeerJS (WebRTC), aucun serveur à nous.
========================================================= */

/* ---------- constantes ---------- */
const PEER_PREFIX="wta-";
const AVATAR_COLORS=["#8b5cf6","#ec4899","#f97316","#22c55e","#06b6d4","#eab308","#f43f5e"];
const MAX_HISTORY=50, MAX_QUEUE=50;
const MSG_REACTS=["❤️","😂","😮","😢","👍","🔥","👏","🙏","😍","🤣","😭","🥲","😡","🤯","💀","🫠","🎉","👀","💯","😎","🥳","🤔","🙄","👎","🤡","😬","🥹","🍿","✅","❌"];
const GIF_BASE="https://media.giphy.com/media/";

const $=function(id){ return document.getElementById(id); };
function lsGet(k){ try{ return localStorage.getItem(k); }catch(e){ return null; } }
function lsSet(k,v){ try{ localStorage.setItem(k,v); }catch(e){} }

const uid=(function(){
    try{
        let v=sessionStorage.getItem("wtaUid");
        if(!v){ v=Math.random().toString(36).slice(2,10); sessionStorage.setItem("wtaUid",v); }
        return v;
    }catch(e){ return Math.random().toString(36).slice(2,10); }
})();

/* ---------- état ---------- */
let peer=null, isHost=false, roomId=null, myName="", joined=false, leaving=false;
let hostConnection=null;
const connections=new Map();
let users={};                        // uid -> {name,host,jt}
let media=null;                      // {type:"youtube"|"video"|"site", v}
let desiredPlaying=false;            // lecture voulue (état partagé)
let queue=[], history=[], settings={guestControl:false,guestMedia:true};
let loadedKey=null, loadingUntil=0;
let latency=0.15;                    // secondes, estimation aller simple hôte -> moi
let ignoreBeatsUntil=0, quietUntil=0;
let replyContext=null, editContext=null;
let typingUsers={}, typingTimers={}, lastTypingSent=false, typingStopTimer=null;
let pendingRemoval={};
let unread=0, unreadHidden=0, currentTab="chat";
let soundOn=lsGet("wtaSound")!=="0";
let notifOn=lsGet("wtaNotif")==="1";
let subsOn=lsGet("wtaSubs")==="1";   // sous-titres : choix personnel, désactivés par défaut
let adManual=false, inAd=false;
let lastBeat=0, dragging=false;
const vol={muted:false};

/* ---------- icônes ---------- */
const ICON_PATHS={
    play:'<polygon points="6 4 20 12 6 20 6 4" fill="currentColor" stroke="none"/>',
    pause:'<rect x="6" y="4" width="4" height="16" fill="currentColor" stroke="none"/><rect x="14" y="4" width="4" height="16" fill="currentColor" stroke="none"/>',
    link:'<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
    send:'<line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/>',
    image:'<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/>',
    reply:'<polyline points="9 17 4 12 9 7"/><path d="M20 18v-2a4 4 0 0 0-4-4H4"/>',
    share:'<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/>',
    close:'<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>',
    full:'<path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3"/>',
    volume:'<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/>',
    mute:'<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/>',
    pip:'<rect x="2" y="4" width="20" height="16" rx="2"/><rect x="12" y="12" width="8" height="6" rx="1"/>',
    reload:'<polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/>',
    external:'<path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/>',
    dots:'<circle cx="12" cy="5" r="1.6" fill="currentColor"/><circle cx="12" cy="12" r="1.6" fill="currentColor"/><circle cx="12" cy="19" r="1.6" fill="currentColor"/>',
    plus:'<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>',
    next:'<polygon points="5 4 15 12 5 20 5 4" fill="currentColor" stroke="none"/><line x1="19" y1="5" x2="19" y2="19"/>',
    trash:'<polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6m5 0V4a2 2 0 0 1 2-2h0a2 2 0 0 1 2 2v2"/>',
    sync:'<polyline points="1 4 1 10 7 10"/><polyline points="23 20 23 14 17 14"/><path d="M20.49 9A9 9 0 0 0 5.64 5.64L1 10m22 4l-4.64 4.36A9 9 0 0 1 3.51 15"/>',
    skip:'<polygon points="5 4 15 12 5 20 5 4" fill="currentColor" stroke="none"/><line x1="19" y1="5" x2="19" y2="19"/>',
    lock:'<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
    back10:'<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><polyline points="3 3 3 8 8 8"/><text x="12" y="15.5" text-anchor="middle" font-size="7.5" font-weight="800" fill="currentColor" stroke="none">10</text>',
    fwd10:'<path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><polyline points="21 3 21 8 16 8"/><text x="12" y="15.5" text-anchor="middle" font-size="7.5" font-weight="800" fill="currentColor" stroke="none">10</text>',
    chat:'<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
    expand:'<polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/>',
    copy:'<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
    edit:'<path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/>'
};
function svg(name){
    return '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+(ICON_PATHS[name]||"")+'</svg>';
}
function setIcon(el,name){ if(el&&el.dataset.cur!==name){ el.dataset.cur=name; el.innerHTML=svg(name); } }
function iconOf(id){ return $(id).querySelector(".ic"); }
function hydrateIcons(root){
    (root||document).querySelectorAll("[data-i]").forEach(function(el){ setIcon(el,el.dataset.i); });
}

/* ---------- utilitaires ---------- */
let toastTimeout;
function toast(msg){
    const t=$("toast");
    clearTimeout(toastTimeout);
    t.textContent=msg;
    t.classList.add("show");
    toastTimeout=setTimeout(function(){ t.classList.remove("show"); },2600);
}
function setStatus(text,cls){
    $("statusText").textContent=text;
    $("statusDot").className="status-dot"+(cls?" "+cls:"");
}
function showBanner(text,btnLabel,fn){
    $("bannerText").textContent=text;
    const b=$("bannerBtn");
    if(btnLabel){ b.textContent=btnLabel; b.onclick=fn; b.classList.remove("hidden"); } else { b.classList.add("hidden"); }
    $("banner").classList.remove("hidden");
}
function hideBanner(){ $("banner").classList.add("hidden"); }
function truncate(s,n){ s=String(s||""); return s.length>n ? s.slice(0,n)+"…" : s; }
function fmtTime(t){
    t=Math.max(0,Math.floor(t||0));
    const h=Math.floor(t/3600), m=Math.floor(t%3600/60), s=t%60;
    return (h?h+":"+String(m).padStart(2,"0"):m)+":"+String(s).padStart(2,"0");
}
function colorForId(id){
    let h=0; const s=String(id||"x");
    for(let i=0;i<s.length;i++){ h=(h*31+s.charCodeAt(i))>>>0; }
    return AVATAR_COLORS[h%AVATAR_COLORS.length];
}
function num(x,d){ x=Number(x); return isFinite(x)?x:(d||0); }
function genRoomId(){
    const chars="ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; let r="";
    for(let i=0;i<6;i++){ r+=chars[Math.floor(Math.random()*chars.length)]; }
    return r;
}

/* ---------- détection du type de contenu ---------- */
function normalizeUrl(raw,lenient){
    raw=String(raw||"").trim();
    if(!raw||/\s/.test(raw)||raw.length>600) return null;
    if(!/^https?:\/\//i.test(raw)){
        if(lenient&&/^[\w-]+(\.[\w-]+)+(:\d+)?([\/?#]|$)/.test(raw)){ raw="https://"+raw; } else { return null; }
    }
    try{
        const u=new URL(raw);
        return (u.protocol==="http:"||u.protocol==="https:") ? u.href : null;
    }catch(e){ return null; }
}
function getYouTubeId(value){
    const url=normalizeUrl(value,true);
    if(!url) return null;
    try{
        const u=new URL(url);
        const host=u.hostname.replace(/^(www|m|music)\./,"");
        let id=null;
        if(host==="youtu.be"){ id=u.pathname.split("/").filter(Boolean)[0]; }
        else if(host==="youtube.com"||host==="youtube-nocookie.com"){
            const parts=u.pathname.split("/").filter(Boolean);
            if(u.pathname==="/watch"){ id=u.searchParams.get("v"); }
            else if(["shorts","embed","live","v"].indexOf(parts[0])>-1){ id=parts[1]; }
        }
        return id&&/^[A-Za-z0-9_-]{11}$/.test(id) ? id : null;
    }catch(e){ return null; }
}
function parseMedia(raw,lenient){
    const url=normalizeUrl(raw,lenient);
    if(!url) return null;
    const yt=getYouTubeId(url);
    if(yt) return {type:"youtube",v:yt};
    let path="";
    try{ path=new URL(url).pathname; }catch(e){}
    if(/\.(mp4|webm|ogv|ogg|mov|m4v|m3u8)$/i.test(path)) return {type:"video",v:url};
    return {type:"site",v:url};
}
function sanitizeMedia(m){
    if(!m||typeof m!=="object") return null;
    const v=String(m.v||"");
    if(m.type==="youtube") return /^[A-Za-z0-9_-]{11}$/.test(v) ? {type:"youtube",v:v} : null;
    if(m.type==="video"||m.type==="site"){
        const u=normalizeUrl(v,false);
        return u ? {type:m.type,v:u} : null;
    }
    return null;
}
function mediaKey(m){ return m ? m.type+"|"+m.v : ""; }

/* TikTok / Vimeo : on convertit en lien intégrable */
function embedUrl(u){
    try{
        let m=String(u).match(/tiktok\.com\/(?:@[^\/]+\/video|embed\/v2|v)\/(\d{8,25})/);
        if(m) return "https://www.tiktok.com/embed/v2/"+m[1];
        m=String(u).match(/^https?:\/\/(?:www\.)?vimeo\.com\/(?:video\/)?(\d{6,12})/);
        if(m) return "https://player.vimeo.com/video/"+m[1];
    }catch(e){}
    return u;
}
function hostnameOf(u){ try{ return new URL(u).hostname.replace(/^www\./,""); }catch(e){ return u; } }
function fileNameOf(u){ try{ return decodeURIComponent(new URL(u).pathname.split("/").pop())||"Vidéo"; }catch(e){ return "Vidéo"; } }

const titleCache=new Map();
function quickTitle(m){
    if(!m) return "";
    const k=mediaKey(m);
    if(titleCache.has(k)) return titleCache.get(k);
    if(m.type==="youtube") return "Vidéo YouTube";
    if(m.type==="video") return fileNameOf(m.v);
    return hostnameOf(m.v);
}
function fetchTitle(m){
    const k=mediaKey(m);
    if(titleCache.has(k)) return Promise.resolve(titleCache.get(k));
    if(m.type!=="youtube") return Promise.resolve(quickTitle(m));
    const ctrl=("AbortController" in window)?new AbortController():null;
    const timer=setTimeout(function(){ if(ctrl) ctrl.abort(); },4000);
    return fetch("https://www.youtube.com/oembed?format=json&url="+encodeURIComponent("https://www.youtube.com/watch?v="+m.v),ctrl?{signal:ctrl.signal}:{})
        .then(function(r){ return r.json(); })
        .then(function(j){ clearTimeout(timer); if(j&&j.title){ titleCache.set(k,String(j.title).slice(0,120)); } return quickTitle(m); })
        .catch(function(){ clearTimeout(timer); return quickTitle(m); });
}

/* =========================================================
   LECTEURS : YouTube et vidéo directe derrière la même interface
========================================================= */
const videoEl=$("html5"), siteFrame=$("siteFrame"), videoFrame=$("videoFrame");
let ytPlayer=null, ytReady=false, ytWait=[], ytApiRequested=false;

function applySubs(){
    try{
        if(ytReady&&ytPlayer){
            if(subsOn){ ytPlayer.loadModule("captions"); }
            else{ ytPlayer.unloadModule("captions"); ytPlayer.unloadModule("cc"); }
        }
    }catch(e){}
    try{
        const tr=videoEl.textTracks;
        for(let i=0;i<tr.length;i++){ tr[i].mode=subsOn?"showing":"disabled"; }
    }catch(e){}
    $("vcCc").firstChild.classList.toggle("off",!subsOn);
}
function toggleSubs(){
    subsOn=!subsOn;
    lsSet("wtaSubs",subsOn?"1":"0");
    applySubs();
    toast(subsOn?"Sous-titres activés.":"Sous-titres désactivés.");
    if(!$("menu").classList.contains("hidden")) renderMenu();
}

function quiet(ms){ quietUntil=Date.now()+(ms||700); }

function withYT(fn){
    if(ytReady){ fn(); return; }
    ytWait.push(fn);
    if(ytApiRequested) return;
    ytApiRequested=true;
    if(window.YT&&window.YT.Player){ createYT(); return; }
    window.onYouTubeIframeAPIReady=createYT;
    const s=document.createElement("script");
    s.src="https://www.youtube.com/iframe_api";
    document.head.appendChild(s);
}
function createYT(){
    const vars={autoplay:0,cc_load_policy:0,controls:0,rel:0,playsinline:1,modestbranding:1,iv_load_policy:3,disablekb:1,fs:0};
    if(location.protocol.indexOf("http")===0){ vars.origin=location.origin; }
    ytPlayer=new YT.Player("player",{
        width:"100%",height:"100%",playerVars:vars,
        events:{
            onReady:function(){
                ytReady=true;
                const q=ytWait; ytWait=[];
                q.forEach(function(f){ try{ f(); }catch(e){ console.error(e); } });
            },
            onStateChange:function(e){
                if(e.data===0&&isHost){ hostEnded(); }
                if(e.data===1){ hideGesture(); applySubs(); setTimeout(applySubs,600); }
            },
            onError:handleYouTubeError
        }
    });
}
function handleYouTubeError(event){
    let m="Impossible de lire cette vidéo.";
    if(event.data===2) m="Lien YouTube invalide.";
    if(event.data===5) m="Cette vidéo ne peut pas être lue ici.";
    if(event.data===100) m="Cette vidéo est privée ou supprimée.";
    if(event.data===101||event.data===150) m="Cette vidéo interdit la lecture intégrée.";
    toast(m);
}

const YT_A={
    load:function(v,time,playing){
        withYT(function(){
            const o={videoId:v,startSeconds:Math.max(0,time||0)};
            if(playing){ ytPlayer.loadVideoById(o); } else { ytPlayer.cueVideoById(o); }
            applyVolume(); applySubs();
        });
    },
    getTime:function(){ return ytReady&&ytPlayer.getCurrentTime ? num(ytPlayer.getCurrentTime()) : 0; },
    duration:function(){ return ytReady&&ytPlayer.getDuration ? num(ytPlayer.getDuration()) : 0; },
    isPlaying:function(){ if(!ytReady||!ytPlayer.getPlayerState) return false; const s=ytPlayer.getPlayerState(); return s===1||s===3; },
    play:function(){ if(ytReady) ytPlayer.playVideo(); },
    pause:function(){ if(ytReady) ytPlayer.pauseVideo(); },
    seek:function(t){ if(ytReady) ytPlayer.seekTo(t,true); },
    stop:function(){ if(ytReady){ try{ ytPlayer.stopVideo(); }catch(e){} } },
    hardDrift:1.2
};

/* Les boutons natifs (ex. fenêtre Picture-in-Picture) comptent comme une action de l'utilisateur */
function onVideoUserEvent(playing){
    if(Date.now()<quietUntil||media==null||media.type!=="video") return;
    if(!canControl()){ quiet(); VID_A.pause(); return; }
    userControl(playing?"play":"pause",videoEl.currentTime);
}
videoEl.addEventListener("play",function(){ hideGesture(); onVideoUserEvent(true); });
videoEl.addEventListener("pause",function(){ if(!videoEl.ended) onVideoUserEvent(false); });
videoEl.addEventListener("ended",function(){ if(isHost) hostEnded(); });
videoEl.addEventListener("error",function(){ if(media&&media.type==="video") toast("Impossible de lire cette vidéo (format ou lien non autorisé)."); });

const VID_A={
    pending:null,
    load:function(url,time,playing){
        quiet(1500);
        videoEl.src=url;
        VID_A.pending={time:time||0,playing:playing};
        videoEl.load();
        applyVolume();
    },
    getTime:function(){ return num(videoEl.currentTime); },
    duration:function(){ return isFinite(videoEl.duration) ? num(videoEl.duration) : 0; },
    isPlaying:function(){ return !videoEl.paused&&!videoEl.ended; },
    play:function(){ const p=videoEl.play(); if(p&&p.catch){ p.catch(function(){ if(desiredPlaying) showGesture(); }); } },
    pause:function(){ videoEl.pause(); },
    seek:function(t){ try{ videoEl.currentTime=t; }catch(e){} },
    stop:function(){ quiet(); videoEl.pause(); videoEl.removeAttribute("src"); videoEl.load(); },
    hardDrift:1.2
};
try{ videoEl.textTracks.addEventListener("addtrack",applySubs); }catch(e){}
videoEl.addEventListener("loadedmetadata",function(){
    applySubs();
    const p=VID_A.pending; VID_A.pending=null;
    if(!p) return;
    quiet(1200);
    if(p.time>0.5) VID_A.seek(p.time);
    if(p.playing) VID_A.play();
});

function A(){
    if(!media) return null;
    return media.type==="youtube" ? YT_A : media.type==="video" ? VID_A : null;
}
function applyVolume(){
    try{
        if(ytReady){ if(vol.muted){ ytPlayer.mute(); } else { ytPlayer.unMute(); } }
        videoEl.muted=vol.muted;
    }catch(e){}
    setIcon(iconOf("vcMute"),vol.muted?"mute":"volume");
}
function toggleMute(){ vol.muted=!vol.muted; applyVolume(); }

/* ---------- autorisations ---------- */
function canControl(){ return isHost||settings.guestControl===true; }
function canLaunch(){ return isHost||settings.guestControl===true||settings.guestMedia!==false; }

/* ---------- lecture bloquée par le navigateur : un geste est nécessaire ---------- */
let gestureTimer=null;
function showGesture(){ if(media&&media.type!=="site") $("gesture").classList.remove("hidden"); }
function hideGesture(){ $("gesture").classList.add("hidden"); }
function armGestureCheck(){
    clearTimeout(gestureTimer);
    gestureTimer=setTimeout(function(){
        const a=A();
        if(a&&desiredPlaying&&!a.isPlaying()) showGesture();
    },2000);
}

/* =========================================================
   COMMANDES DE LECTURE
========================================================= */
function applyAction(action,time){
    const a=A(); if(!a) return;
    quiet();
    if(typeof time==="number"&&isFinite(time)&&Math.abs(a.getTime()-time)>0.4){ a.seek(Math.max(0,time)); }
    if(action==="play"){ desiredPlaying=true; a.play(); armGestureCheck(); }
    else if(action==="pause"){ desiredPlaying=false; a.pause(); }
}
function hostBroadcastState(kind,by,act){
    const a=A(); if(!a) return;
    broadcast({type:"sync",kind:kind||"state",playing:desiredPlaying,time:a.getTime(),by:by||null,act:act||null});
}
function hostApply(action,time,by,act){
    applyAction(action,time);
    hostBroadcastState("state",by,act||action);
    lastBeat=Date.now();
}
function userControl(action,time){
    if(!A()) return;
    if(!canControl()){ toast("L'hôte a limité les commandes de lecture."); return; }
    ignoreBeatsUntil=Date.now()+1500;
    if(isHost){ hostApply(action,time,myName,action); return; }
    applyAction(action,time);
    sendToHost({type:"control",action:action,time:time});
}
function togglePlay(){
    const a=A(); if(!a||inAd) return;
    userControl(a.isPlaying()?"pause":"play",a.getTime());
}
function seekBy(d){ const a=A(); if(a) userControl("seek",Math.max(0,a.getTime()+d)); }

/* Réception d'un état de lecture envoyé par l'hôte */
function handleSync(m){
    if(isHost||!media||inAd) return;
    const a=A(); if(!a) return;
    if(Date.now()<loadingUntil){
        setTimeout(function(){ handleSync(m); },loadingUntil-Date.now()+120);
        return;
    }
    const beat=m.kind==="beat";
    if(beat&&Date.now()<ignoreBeatsUntil) return;

    if(m.kind==="state"&&m.by&&m.by!==myName&&m.act){
        toast(m.by+(m.act==="pause"?" a mis en pause":m.act==="seek"?" a changé la position":" a relancé la lecture"));
    }
    const playing=!!m.playing;
    desiredPlaying=playing;
    const target=num(m.time)+(playing?latency:0);
    const drift=a.getTime()-target;
    const limit=beat ? a.hardDrift : 0.5;

    quiet();
    if(Math.abs(drift)>limit){ a.seek(Math.max(0,target)); }
    else if(beat&&playing&&media.type==="video"&&Math.abs(drift)>0.3){
        videoEl.playbackRate=drift>0?0.95:1.05;          // rattrapage en douceur
    }
    if(Math.abs(drift)<=0.3&&videoEl.playbackRate!==1){ videoEl.playbackRate=1; }

    if(playing&&!a.isPlaying()){ a.play(); armGestureCheck(); }
    else if(!playing&&a.isPlaying()){ a.pause(); }
}

/* =========================================================
   CHARGEMENT D'UN CONTENU
========================================================= */
function applyLoad(m,time,playing){
    media=m;
    desiredPlaying=!!playing&&m.type!=="site";
    loadedKey=mediaKey(m);
    loadingUntil=Date.now()+1300;
    hideGesture();
    adManual=false;
    if(videoEl.playbackRate!==1) videoEl.playbackRate=1;

    const isYT=m.type==="youtube", isVid=m.type==="video", isSite=m.type==="site";
    $("player").classList.toggle("hidden",!isYT);
    videoEl.classList.toggle("hidden",!isVid);
    siteFrame.classList.toggle("hidden",!isSite);
    if(!isYT) YT_A.stop();
    if(!isVid&&videoEl.getAttribute("src")) VID_A.stop();
    if(!isSite){ siteFrame.src="about:blank"; }

    if(isYT){ YT_A.load(m.v,time,desiredPlaying); }
    else if(isVid){ VID_A.load(m.v,time,desiredPlaying); }
    else{ siteFrame.src=embedUrl(m.v); }

    if(desiredPlaying) armGestureCheck();
    updateNowPlaying();
    updateControlsForType();
}
function applyLoadClear(){
    YT_A.stop(); VID_A.stop();
    $("player").classList.add("hidden"); videoEl.classList.add("hidden"); siteFrame.classList.add("hidden");
    siteFrame.src="about:blank";
    updateNowPlaying(); updateControlsForType();
}
function updateNowPlaying(){
    const m=media;
    const first=m ? quickTitle(m) : "En attente d'un contenu";
    $("nowPlaying").textContent=first; $("vcTitle").textContent=m?first:"";
    if(!m) return;
    const key=mediaKey(m);
    fetchTitle(m).then(function(t){
        if(media&&mediaKey(media)===key){ $("nowPlaying").textContent=t; $("vcTitle").textContent=t; }
    });
}
function updateControlsForType(){
    const t=media?media.type:null;
    const playable=t==="youtube"||t==="video";
    const guestsLocked=settings.guestControl!==true;
    $("vc").classList.toggle("hidden",!playable);
    $("tapLayer").classList.toggle("hidden",!playable);
    $("siteNote").classList.toggle("hidden",t!=="site");
    $("syncBtn").classList.toggle("hidden",!playable);
    $("adBtn").classList.toggle("hidden",t!=="youtube");
    if(!playable) videoFrame.classList.remove("is-paused");
    $("reloadBtn").classList.toggle("hidden",t!=="site");
    $("extBtn").classList.toggle("hidden",t!=="site");
    $("fsBtn").classList.toggle("hidden",t!=="site");
    $("seek").disabled=!canControl();

    /* écran vide : une invitation à agir */
    $("videoEmpty").classList.toggle("hidden",!!media);
    $("emptyAdd").classList.toggle("hidden",!canLaunch());
    $("emptyText").textContent=canLaunch()
        ? "Colle un lien YouTube, une vidéo ou un site : tout le monde le verra en même temps."
        : "L'hôte n'a pas encore lancé de contenu.";

    $("lockBtn").classList.toggle("hidden",!isHost);
    $("lockBtn").classList.toggle("on",!guestsLocked);
    setIcon(iconOf("lockBtn"),guestsLocked?"lock":"play");
    $("lockBtn").querySelector(".lbl").textContent=guestsLocked?"Invités : bloqués":"Invités : OK";
    $("vcLock").classList.toggle("hidden",canControl());
    $("vcPlay").classList.toggle("locked",!canControl());
    $("vcBack").classList.toggle("locked",!canControl());
    $("vcFwd").classList.toggle("locked",!canControl());
    $("hostChip").textContent=isHost?"Tu es l'hôte":"Invité";
    $("hostChip").classList.toggle("guest",!isHost);
    /* texte de rôle : ce que l'hôte ou l'invité peut faire, dit clairement */
    const hostUser=Object.keys(users).map(function(k){ return users[k]; }).find(function(u){ return u.host; });
    const hostName=hostUser?hostUser.name:"l'hôte";
    const open=settings.guestControl===true;
    $("roleText").textContent=isHost
        ? (open ? "Tu gères la lecture. Les invités peuvent aussi la contrôler." : "Tu gères la lecture. Les invités suivent ton rythme.")
        : (open ? "Tu peux piloter la lecture pour tout le monde." : "Synchronisé sur "+hostName+". La lecture est pilotée par l'hôte.");
}

/* ---------- pubs YouTube : on laisse le lecteur cliquable pour « Ignorer » ---------- */
function detectAd(){
    if(!media||media.type!=="youtube"||!ytReady) return false;
    try{ const d=ytPlayer.getVideoData(); if(d&&d.video_id&&d.video_id!==media.v) return true; }catch(e){}
    return false;
}
function setAdMode(on){
    if(on===inAd) return;
    inAd=on;
    videoFrame.classList.toggle("ad-mode",on);
    $("adHint").classList.toggle("hidden",!on);
}
function toggleAdMode(){
    adManual=!adManual;
    setAdMode(adManual||detectAd());
    toast(adManual?"Mode pub : clique dans le lecteur pour ignorer la pub.":"Mode pub désactivé.");
}

/* Synchro : l'invité se cale sur l'hôte, l'hôte recale tout le monde sur lui */
function syncNow(){
    const a=A();
    if(!a){ toast("Rien à synchroniser."); return; }
    const b=$("syncBtn");
    b.classList.add("spin"); setTimeout(function(){ b.classList.remove("spin"); },900);
    ignoreBeatsUntil=0; loadingUntil=0;
    if(isHost){
        desiredPlaying=a.isPlaying();
        hostBroadcastState("state");
        toast("Tout le monde est resynchronisé sur toi.");
    }else if(hostConnection&&hostConnection.open){
        sendToHost({type:"requestState"});
        toast("Synchronisation avec l'hôte…");
    }else{ toast("Connexion à l'hôte indisponible."); }
}

/* ---------- boucle d'affichage + battement de l'hôte ---------- */
function tick(){
    const a=A();
    setAdMode(adManual||detectAd());
    if(a&&!document.hidden){
        const cur=a.getTime(), dur=a.duration();
        if(!dragging){
            const p=dur>0?Math.min(1000,cur/dur*1000):0;
            $("seek").value=p;
            $("seek").style.setProperty("--p",(p/10)+"%");
        }
        $("vcTime").textContent=fmtTime(cur);
        $("vcRemain").textContent=dur>0?"-"+fmtTime(Math.max(0,dur-cur)):"";
        const playing=a.isPlaying();
        setIcon(iconOf("vcPlay"),playing?"pause":"play");
        videoFrame.classList.toggle("is-paused",!playing&&!inAd);
        if(!playing&&!videoFrame.classList.contains("vc-show")){ showControls(); }
    }
    if(isHost&&a&&!inAd&&connections.size&&Date.now()-lastBeat>2000){
        lastBeat=Date.now();
        broadcast({type:"sync",kind:"beat",playing:desiredPlaying,time:a.getTime()});
    }
}
setInterval(tick,250);

/* ---------- barre de lecture ---------- */
let vcTimer=null;
function showControls(){
    videoFrame.classList.add("vc-show");
    clearTimeout(vcTimer);
    vcTimer=setTimeout(function(){
        const a=A();
        if(a&&a.isPlaying()) videoFrame.classList.remove("vc-show");
    },3000);
}

/* ---------- plein écran / mini-lecteur ---------- */
function toggleFullscreen(){
    const el=videoFrame;
    if(document.fullscreenElement||document.webkitFullscreenElement){
        (document.exitFullscreen||document.webkitExitFullscreen).call(document); return;
    }
    if(el.classList.contains("pseudo-fs")){ el.classList.remove("pseudo-fs"); return; }
    const req=el.requestFullscreen||el.webkitRequestFullscreen;
    if(req){ const p=req.call(el); if(p&&p.catch){ p.catch(function(){ el.classList.add("pseudo-fs"); }); } }
    else{ el.classList.add("pseudo-fs"); }
}
function togglePip(){
    if(media&&media.type==="video"&&document.pictureInPictureEnabled){
        if(document.pictureInPictureElement){ document.exitPictureInPicture().catch(function(){}); }
        else{ videoEl.requestPictureInPicture().catch(function(){ toggleMini(); }); }
        return;
    }
    toggleMini();
}
function toggleMini(){ videoFrame.classList.toggle("mini"); }
function openExternal(){
    if(media&&media.type==="site"){ window.open(media.v,"_blank","noopener"); }
}

/* =========================================================
   RÉSEAU (PeerJS) : hôte, invités, reconnexion, reprise par un invité
========================================================= */
let peerLibPromise=null;
function loadScript(src){
    return new Promise(function(res,rej){
        const s=document.createElement("script");
        s.src=src; s.onload=res; s.onerror=function(){ rej(new Error("load "+src)); };
        document.head.appendChild(s);
    });
}
function loadPeerLib(){
    if(window.Peer) return Promise.resolve();
    if(!peerLibPromise){
        peerLibPromise=loadScript("https://cdn.jsdelivr.net/npm/peerjs@1.5.4/dist/peerjs.min.js")
            .catch(function(){ return loadScript("https://unpkg.com/peerjs@1.5.4/dist/peerjs.min.js"); });
    }
    return peerLibPromise;
}
function makePeer(id){
    return loadPeerLib().then(function(){
        return id ? new Peer(id,{debug:0}) : new Peer({debug:0});
    });
}
function destroyPeer(){
    const old=peer; peer=null;
    if(old){ try{ old.destroy(); }catch(e){} }
}
function libFailed(){
    setStatus("Hors ligne","");
    showBanner("Impossible de charger le module de connexion. Vérifie ta connexion internet.","Recharger",function(){ location.reload(); });
}

function safeSend(conn,data){
    if(conn&&conn.open){ try{ conn.send(data); }catch(e){ console.error(e); } }
}
function sendToHost(data){ safeSend(hostConnection,data); }
function broadcast(data,exceptUid){
    connections.forEach(function(conn){
        if(exceptUid&&conn.userId===exceptUid) return;
        safeSend(conn,data);
    });
}

/* ---------- créer / retrouver une salle (hôte) ---------- */
let attemptingHostRecovery=false;

function createRoom(){
    const name=$("hostName").value.trim();
    if(!name){ toast("Choisis un pseudo."); $("hostName").focus(); return; }
    const raw=$("initialVideo").value.trim();
    let m=null;
    if(raw){
        m=parseMedia(raw,true);
        if(!m){ toast("Ce lien n'est pas valide."); $("initialVideo").focus(); return; }
    }
    myName=name.substring(0,20);
    lsSet("wtaName",myName);
    media=m;
    roomId=genRoomId();
    isHost=true;
    becomeHostPeer();
}

function recreateAsHost(stored){
    myName=stored.name||lsGet("wtaName")||"Hôte";
    media=sanitizeMedia(stored.media);
    desiredPlaying=false;
    queue=Array.isArray(stored.queue)?stored.queue.map(sanitizeQueueItem).filter(Boolean):[];
    history=Array.isArray(stored.history)?stored.history.slice(-MAX_HISTORY):[];
    if(stored.settings&&typeof stored.settings==="object"){ settings.guestControl=stored.settings.guestControl===true; settings.guestMedia=stored.settings.guestMedia!==false; }
    roomId=stored.roomId;
    isHost=true;
    attemptingHostRecovery=true;
    becomeHostPeer();
}

function becomeHostPeer(){
    setStatus("Création…","pending");
    destroyPeer();
    makePeer(PEER_PREFIX+roomId).then(function(p){
        peer=p;
        p.on("open",function(){
            if(p!==peer) return;
            attemptingHostRecovery=false;
            joined=true;
            hideBanner();
            Object.keys(users).forEach(function(k){ if(k!==uid&&users[k].host) delete users[k]; });
            users[uid]={name:myName,host:true,jt:0};
            updateRoomURL();
            openRoom();
            setStatus("En ligne","on");
            if(media&&loadedKey!==mediaKey(media)){ applyLoad(media,0,false); }
            saveRoomState();
            hydrateHistory();
        });
        p.on("connection",function(c){ if(p===peer) handleIncomingConnection(c); });
        p.on("disconnected",function(){ if(p===peer&&!p.destroyed){ setStatus("Reconnexion…","pending"); try{ p.reconnect(); }catch(e){} } });
        p.on("error",function(e){ if(p===peer) handlePeerError(e); });
    }).catch(libFailed);
}

function saveRoomState(){
    if(!roomId||!isHost) return;
    lsSet("wtaRoomState",JSON.stringify({
        roomId:roomId,isHost:true,media:media,name:myName,
        queue:queue,settings:settings,history:history.slice(-30)
    }));
}

/* ---------- rejoindre (invité) ---------- */
const MAX_RECONNECT_ATTEMPTS=9;
let reconnectAttempts=0, reconnectTimer=null, connectTimer=null, pingTimer=null;

function joinRoom(){
    isHost=false;
    setStatus("Connexion…","pending");
    destroyPeer();
    makePeer(null).then(function(p){
        peer=p;
        p.on("open",function(){ if(p===peer){ connectToHost(); } });
        p.on("disconnected",function(){ if(p===peer&&!p.destroyed){ try{ p.reconnect(); }catch(e){} } });
        p.on("error",function(e){ if(p===peer) handlePeerError(e); });
    }).catch(libFailed);
}

function connectToHost(){
    if(!peer||peer.destroyed||isHost||leaving) return;
    if(peer.disconnected){ try{ peer.reconnect(); }catch(e){} }
    clearTimeout(connectTimer);
    const conn=peer.connect(PEER_PREFIX+roomId,{reliable:true});
    hostConnection=conn;

    /* si la connexion ne s'ouvre jamais, on retente au bout de 10 s */
    connectTimer=setTimeout(function(){
        if(conn===hostConnection&&!conn.open){ try{ conn.close(); }catch(e){} scheduleReconnect(); }
    },10000);

    conn.on("open",function(){
        if(conn!==hostConnection) return;
        clearTimeout(connectTimer);
        reconnectAttempts=0;
        clearTimeout(reconnectTimer); reconnectTimer=null;
        hideBanner();
        setStatus("Connecté","on");
        joined=true;
        conn.send({type:"hello",uid:uid,name:myName});
        openRoom();
        startPing();
    });
    conn.on("data",function(d){ if(conn===hostConnection){ handleClientMessage(d); } });
    conn.on("close",function(){ if(conn===hostConnection){ scheduleReconnect(); } });
    conn.on("error",function(){ if(conn===hostConnection){ scheduleReconnect(); } });
}

function iAmSuccessor(){
    if(!users[uid]) return false;
    const cands=Object.keys(users).filter(function(k){ return !users[k].host; });
    cands.sort(function(a,b){
        const d=num(users[a].jt)-num(users[b].jt);
        return d!==0 ? d : (a<b?-1:1);
    });
    return cands[0]===uid;
}

function scheduleReconnect(){
    if(isHost||leaving||reconnectTimer) return;
    stopPing();
    if(reconnectAttempts>=MAX_RECONNECT_ATTEMPTS){
        setStatus("Hors ligne","");
        showBanner(joined?"Connexion perdue avec la salle.":"Salle injoignable. L'hôte doit garder la page ouverte.","Réessayer",function(){
            reconnectAttempts=0; hideBanner(); setStatus("Connexion…","pending"); scheduleReconnect();
        });
        return;
    }
    if(joined&&reconnectAttempts>=3&&iAmSuccessor()){ takeOver(); return; }

    setStatus("Reconnexion…","pending");
    const delay=Math.min(1200*Math.pow(1.6,reconnectAttempts),12000);
    reconnectAttempts++;
    reconnectTimer=setTimeout(function(){
        reconnectTimer=null;
        if(!peer||peer.destroyed){ joinRoom(); return; }
        connectToHost();
    },delay);
}

/* L'hôte a disparu : le plus ancien invité reprend la salle (même code, mêmes liens) */
function takeOver(){
    clearTimeout(reconnectTimer); reconnectTimer=null;
    stopPing();
    toast("L'hôte n'est plus là : tu reprends la salle.");
    isHost=true;
    attemptingHostRecovery=true;
    hostConnection=null;
    becomeHostPeer();
}

function startPing(){
    stopPing();
    const ping=function(){ if(hostConnection&&hostConnection.open){ sendToHost({type:"ping",t:performance.now()}); } };
    ping();
    pingTimer=setInterval(ping,5000);
}
function stopPing(){ clearInterval(pingTimer); pingTimer=null; }

document.addEventListener("visibilitychange",function(){
    if(document.hidden){ return; }
    if(isHost){
        if(peer&&peer.disconnected&&!peer.destroyed){ try{ peer.reconnect(); }catch(e){} }
        return;
    }
    if(!joined&&!hostConnection) return;
    if(!hostConnection||!hostConnection.open){
        clearTimeout(reconnectTimer); reconnectTimer=null;
        reconnectAttempts=Math.min(reconnectAttempts,2);
        scheduleReconnect();
    }else{
        sendToHost({type:"requestState"});
    }
});
window.addEventListener("online",function(){
    if(isHost){ if(peer&&peer.disconnected&&!peer.destroyed){ try{ peer.reconnect(); }catch(e){} } return; }
    if(joined&&(!hostConnection||!hostConnection.open)){
        clearTimeout(reconnectTimer); reconnectTimer=null; reconnectAttempts=0; scheduleReconnect();
    }
});

const TRANSIENT_PEER_ERRORS=["network","server-error","socket-error","socket-closed","disconnected","webrtc"];
function handlePeerError(error){
    console.warn("PeerJS:",error&&error.type,error);
    const type=error&&error.type;

    if(type==="unavailable-id"){
        if(attemptingHostRecovery){
            /* Quelqu'un d'autre héberge déjà cette salle : on la rejoint simplement */
            attemptingHostRecovery=false;
            try{ localStorage.removeItem("wtaRoomState"); }catch(e){}
            isHost=false;
            reconnectAttempts=0;
            joinRoom();
            return;
        }
        toast("Cette salle existe déjà.");
        return;
    }
    if(TRANSIENT_PEER_ERRORS.indexOf(type)>-1){
        if(!isHost){ scheduleReconnect(); } else { setStatus("Reconnexion…","pending"); }
        return;
    }
    if(type==="peer-unavailable"){
        if(!isHost){ scheduleReconnect(); }
        return;
    }
    toast("Erreur de connexion.");
}

/* ---------- côté hôte : connexions entrantes ---------- */
function handleIncomingConnection(conn){
    conn.on("data",function(data){ handleHostMessage(conn,data); });
    conn.on("close",function(){
        if(connections.get(conn.peer)!==conn) return;
        connections.delete(conn.peer);
        const id=conn.userId;
        if(!id) return;
        delete typingUsers[id]; clearTimeout(typingTimers[id]);
        renderTyping();
        /* on laisse 60 s à la personne pour revenir (changement d'onglet…) */
        clearTimeout(pendingRemoval[id]);
        pendingRemoval[id]=setTimeout(function(){
            const u=users[id];
            delete pendingRemoval[id];
            if(u){
                delete users[id];
                broadcastUsers();
                hostSystemMessage(u.name+" a quitté la salle.");
            }
        },60000);
    });
    connections.set(conn.peer,conn);
}

function guestAllowed(conn){
    if(settings.guestControl!==true){ safeSend(conn,{type:"deny"}); return false; }
    return true;
}
function guestLaunchAllowed(conn){
    if(settings.guestControl===true||settings.guestMedia!==false) return true;
    safeSend(conn,{type:"deny"}); return false;
}

function handleHostMessage(conn,d){
    if(!d||typeof d!=="object"||!d.type) return;

    if(d.type==="hello"){
        const id=String(d.uid||"").slice(0,24)||conn.peer;
        /* ferme une éventuelle ancienne connexion du même invité */
        connections.forEach(function(c,k){
            if(c!==conn&&c.userId===id){ connections.delete(k); try{ c.close(); }catch(e){} }
        });
        clearTimeout(pendingRemoval[id]); delete pendingRemoval[id];
        const isNew=!users[id];
        const name=String(d.name||"Invité").slice(0,20);
        users[id]={name:name,host:false,jt:isNew?Date.now():num(users[id].jt)};
        conn.userId=id;
        updateUsers();
        broadcastUsers();
        sendRoomState(conn);
        if(isNew){ hostSystemMessage(name+" a rejoint la salle."); }
        return;
    }
    if(d.type==="ping"){ safeSend(conn,{type:"pong",t:d.t}); return; }
    if(d.type==="requestState"){ sendRoomState(conn); return; }

    const id=conn.userId;
    if(!id||!users[id]) return;
    const name=users[id].name;

    switch(d.type){
        case "control":
            if(!guestAllowed(conn)) return;
            if(["play","pause","seek"].indexOf(d.action)<0) return;
            hostApply(d.action==="seek"?(desiredPlaying?"play":"pause"):d.action,num(d.time),name,d.action);
            return;
        case "setMedia":{
            if(!guestLaunchAllowed(conn)) return;
            const m=sanitizeMedia(d.media);
            if(m){ hostSetMedia(m,name); }
            return;
        }
        case "queueAdd":{
            const m=sanitizeMedia(d.item);
            if(m){ hostQueueAdd(m,String(d.item.title||"").slice(0,120),name); }
            return;
        }
        case "queueRemove": hostQueueRemove(String(d.id||"")); return;
        case "queuePlay": if(guestAllowed(conn)){ hostQueuePlay(String(d.id||""),name); } return;
        case "next": if(guestAllowed(conn)){ hostNext(name); } return;
        case "reload": if(guestAllowed(conn)){ hostReload(); } return;
        case "chat": hostAcceptChat(d,id); return;
        case "msgReact": hostMsgReact(String(d.id||""),String(d.emoji||""),id); return;
        case "edit": hostEditMessage(String(d.id||""),String(d.text||"").slice(0,300),id); return;
        case "delete": hostDeleteMessage(String(d.id||""),id); return;
        case "typing":
            broadcast({type:"typing",uid:id,name:name,isTyping:!!d.isTyping},id);
            handleTypingEvent({uid:id,name:name,isTyping:!!d.isTyping});
            return;
    }
}

function sendRoomState(conn){
    if(!isHost) return;
    const a=A();
    safeSend(conn,{
        type:"roomState",users:users,media:media,
        playing:desiredPlaying,time:a?a.getTime():0,
        queue:queue,settings:settings,history:history
    });
}
function broadcastUsers(){
    if(!isHost) return;
    broadcast({type:"users",users:users});
    updateUsers();
}

/* ---------- côté invité : messages reçus de l'hôte ---------- */
function handleClientMessage(d){
    if(!d||typeof d!=="object"||!d.type) return;
    switch(d.type){
        case "roomState":
            users=d.users||{};
            settings=Object.assign({guestControl:false,guestMedia:true},d.settings||{});
            queue=Array.isArray(d.queue)?d.queue:[];
            if(Array.isArray(d.history)){ d.history.forEach(function(m){ addMessage(m,{silent:true}); }); }
            updateUsers(); renderQueue(); renderMenu(); updateControlsForType();
            if(d.media){
                const m=sanitizeMedia(d.media);
                if(m&&mediaKey(m)!==loadedKey){ applyLoad(m,num(d.time)+(d.playing?latency:0),!!d.playing); }
                else if(m){ handleSync({kind:"state",playing:d.playing,time:d.time}); }
            }else if(media){
                media=null; loadedKey=null; applyLoadClear();
            }
            return;
        case "load":{
            const m=sanitizeMedia(d.media);
            if(m){ ignoreBeatsUntil=0; applyLoad(m,num(d.time),!!d.playing); }
            return;
        }
        case "sync": handleSync(d); return;
        case "users":
            users=d.users||{};
            updateUsers();
            return;
        case "queue": queue=Array.isArray(d.queue)?d.queue:[]; renderQueue(); return;
        case "settings": settings=Object.assign({guestControl:false,guestMedia:true},d.settings||{}); renderMenu(); updateControlsForType(); return;
        case "chat": addMessage(d); return;
        case "msgReacts": applyReacts(String(d.id||""),d.reacts); return;
        case "edit": applyEdit(d.id,String(d.text||"").slice(0,300)); return;
        case "delete": applyDelete(d.id); return;
        case "typing": handleTypingEvent(d); return;
        case "reload": if(media&&media.type==="site"){ siteFrame.src=embedUrl(media.v); } return;
        case "pong":{
            const rtt=performance.now()-num(d.t);
            if(rtt>=0&&rtt<10000){
                latency=latency*0.7+(rtt/2000)*0.3;
                setStatus("Connecté · "+Math.round(rtt)+" ms","on");
            }
            return;
        }
        case "deny": toast("L'hôte a limité les commandes."); return;
    }
}

/* =========================================================
   ACTIONS HÔTE : contenu, file d'attente, réglages
========================================================= */
function hostSetMedia(m,byName){
    if(!isHost) return;
    applyLoad(m,0,true);
    broadcast({type:"load",media:m,playing:desiredPlaying,time:0});
    lastBeat=Date.now();
    saveRoomState();
    const what=m.type==="site"?"un site":"une vidéo";
    hostSystemMessage((byName&&byName!==myName?byName:"L'hôte")+" a lancé "+what+".");
}
function hostQueueAdd(m,title,byName){
    if(!isHost) return;
    if(queue.length>=MAX_QUEUE){ return; }
    if(title) titleCache.set(mediaKey(m),title);
    queue.push({id:uid+"-"+Date.now().toString(36)+Math.random().toString(36).slice(2,5),type:m.type,v:m.v,title:title||"",by:byName});
    broadcastQueue();
    hostSystemMessage(byName+" a ajouté un contenu à la file d'attente.");
    if(!media){ hostNext(byName); }
}
function sanitizeQueueItem(it){
    const m=sanitizeMedia(it);
    if(!m) return null;
    return {id:String(it.id||Math.random().toString(36).slice(2)).slice(0,40),type:m.type,v:m.v,title:String(it.title||"").slice(0,120),by:String(it.by||"").slice(0,20)};
}
function broadcastQueue(){
    broadcast({type:"queue",queue:queue});
    renderQueue();
    saveRoomState();
}
function hostQueueRemove(id){
    const n=queue.length;
    queue=queue.filter(function(q){ return q.id!==id; });
    if(queue.length!==n){ broadcastQueue(); }
}
function hostQueuePlay(id,byName){
    const it=queue.find(function(q){ return q.id===id; });
    if(!it) return;
    queue=queue.filter(function(q){ return q.id!==id; });
    broadcastQueue();
    hostSetMedia({type:it.type,v:it.v},byName);
}
function hostNext(byName){
    if(!queue.length){ toast("La file d'attente est vide."); return; }
    hostQueuePlay(queue[0].id,byName||myName);
}
function hostEnded(){
    desiredPlaying=false;
    if(queue.length){ hostNext(myName); }
    else{ hostBroadcastState("state"); }
}
function hostReload(){
    if(!isHost||!media||media.type!=="site") return;
    siteFrame.src=embedUrl(media.v);
    broadcast({type:"reload"});
    toast("Page rechargée pour tout le monde.");
}
function hostSetSettings(patch){
    if(!isHost) return;
    Object.assign(settings,patch);
    broadcast({type:"settings",settings:settings});
    renderMenu(); updateControlsForType(); saveRoomState();
}
function hostSystemMessage(text){
    const msg={type:"chat",id:uid+"-s"+Date.now().toString(36)+Math.random().toString(36).slice(2,4),sys:true,text:text,ts:Date.now()};
    pushHistory(msg);
    broadcast(msg);
    addMessage(msg);
}
function pushHistory(msg){
    history.push(msg);
    if(history.length>MAX_HISTORY){ history.splice(0,history.length-MAX_HISTORY); }
}
function hydrateHistory(){ history.forEach(function(m){ addMessage(m,{silent:true}); }); }

/* ---- pour tout le monde : actions sur le contenu (un invité passe par l'hôte) ---- */
function requestMedia(m,btn){
    if(!canLaunch()){ toast("L'hôte a limité le lancement de contenu."); return; }
    if(btn){ btn.disabled=true; setTimeout(function(){ btn.disabled=false; },1500); }
    if(isHost){ hostSetMedia(m,myName); }
    else if(hostConnection&&hostConnection.open){ sendToHost({type:"setMedia",media:m}); toast("Demande envoyée…"); }
    else{ toast("Connexion à l'hôte indisponible."); }
}
function requestQueue(m,btn){
    if(btn){ btn.disabled=true; setTimeout(function(){ btn.disabled=false; },1200); }
    fetchTitle(m).then(function(title){
        if(isHost){ hostQueueAdd(m,title,myName); toast("Ajouté à la file d'attente."); }
        else if(hostConnection&&hostConnection.open){ sendToHost({type:"queueAdd",item:{type:m.type,v:m.v,title:title}}); toast("Ajouté à la file d'attente."); }
        else{ toast("Connexion à l'hôte indisponible."); }
    });
}
function requestQueuePlay(id){
    if(isHost){ if(canControl()) hostQueuePlay(id,myName); }
    else if(canControl()){ sendToHost({type:"queuePlay",id:id}); }
    else{ toast("L'hôte a limité les commandes."); }
}
function requestQueueRemove(id){
    if(isHost){ hostQueueRemove(id); } else { sendToHost({type:"queueRemove",id:id}); }
}
function requestNext(){
    if(!canControl()){ toast("L'hôte a limité les commandes."); return; }
    if(isHost){ hostNext(myName); } else { sendToHost({type:"next"}); }
}
function reloadEveryone(){
    if(!canControl()){ toast("L'hôte a limité les commandes."); return; }
    if(!media||media.type!=="site") return;
    if(isHost){ hostReload(); } else { sendToHost({type:"reload"}); siteFrame.src=embedUrl(media.v); }
}

/* =========================================================
   PERSONNES, MENU, ONGLETS
========================================================= */
function updateUsers(){
    const wrap=$("peopleAvatars");
    const frag=document.createDocumentFragment();
    const ids=Object.keys(users);
    ids.slice(0,6).forEach(function(id){
        const u=users[id];
        const d=document.createElement("div");
        d.className="avatar"+(u.host?" host":"");
        d.style.background=colorForId(id);
        d.title=(u.name||"Invité")+(id===uid?" (toi)":"")+(u.host?" — hôte":"");
        d.textContent=(u.name||"?").trim().charAt(0).toUpperCase();
        frag.appendChild(d);
    });
    wrap.textContent="";
    wrap.appendChild(frag);
    $("peopleCount").textContent=ids.length+(ids.length>1?" en ligne":" en ligne");
}

function toggleMenu(e){
    if(e) e.stopPropagation();
    const m=$("menu");
    if(m.classList.contains("hidden")){ renderMenu(); m.classList.remove("hidden"); } else { m.classList.add("hidden"); }
}
function closeMenu(){ $("menu").classList.add("hidden"); }
document.addEventListener("click",function(e){
    const m=$("menu");
    if(!m.classList.contains("hidden")&&!m.contains(e.target)&&e.target.closest&&!e.target.closest("#menuBtn")){ closeMenu(); }
});
function menuItem(label,opts){
    const b=document.createElement("button");
    b.type="button";
    b.className="menu-item"+(opts.danger?" danger":"");
    const s=document.createElement("span"); s.textContent=label; b.appendChild(s);
    if(typeof opts.on==="boolean"){
        const sw=document.createElement("span"); sw.className="sw"+(opts.on?" on":""); b.appendChild(sw);
    }
    b.addEventListener("click",opts.fn);
    return b;
}
function menuSep(){ const d=document.createElement("div"); d.className="menu-sep"; return d; }
function renderMenu(){
    const m=$("menu");
    m.textContent="";
    m.appendChild(menuItem("Copier le lien d'invitation",{fn:function(){ copyRoomLink(); closeMenu(); }}));
    m.appendChild(menuSep());
    if(isHost){
        m.appendChild(menuItem("Invités : gérer lecture / pause",{on:settings.guestControl===true,fn:function(){
            hostSetSettings({guestControl:settings.guestControl!==true});
        }}));
        m.appendChild(menuItem("Invités : lancer des liens",{on:settings.guestMedia!==false,fn:function(){
            hostSetSettings({guestMedia:settings.guestMedia===false});
        }}));
    }else{
        const info=document.createElement("div");
        info.className="hint";
        info.textContent=settings.guestControl===true?"L'hôte te laisse gérer la lecture.":"La lecture est gérée par l'hôte.";
        m.appendChild(info);
    }
    m.appendChild(menuSep());
    m.appendChild(menuItem("Sous-titres (YouTube / vidéo)",{on:subsOn,fn:function(){ toggleSubs(); }}));
    m.appendChild(menuItem("Son des notifications",{on:soundOn,fn:function(){
        soundOn=!soundOn; lsSet("wtaSound",soundOn?"1":"0"); renderMenu();
    }}));
    m.appendChild(menuItem("Notifications du navigateur",{on:notifOn,fn:toggleNotif}));
    m.appendChild(menuSep());
    m.appendChild(menuItem("Quitter la salle",{danger:true,fn:leaveRoom}));
}
function leaveRoom(){
    leaving=true;
    try{ localStorage.removeItem("wtaRoomState"); }catch(e){}
    destroyPeer();
    location.href=location.pathname;
}
function toggleGuestControl(){
    if(!isHost) return;
    hostSetSettings({guestControl:settings.guestControl!==true});
    toast(settings.guestControl===true?"Les invités peuvent gérer la lecture.":"Seul l'hôte gère la lecture.");
}
function toggleCinema(){ $("room").classList.toggle("cinema"); }
function inviteFriends(){
    const url=createRoomLink();
    if(navigator.share){ navigator.share({title:"RaveDeWish",text:"Rejoins ma séance !",url:url}).catch(function(){}); }
    else{ copyRoomLink(); }
}

function setTab(t){
    currentTab=t;
    $("tabChat").classList.toggle("active",t==="chat");
    $("tabQueue").classList.toggle("active",t==="queue");
    $("paneChat").classList.toggle("hidden",t!=="chat");
    $("paneQueue").classList.toggle("hidden",t!=="queue");
    if(t==="chat"){ unread=0; updateBadges(); scrollChatBottom(true); }
}
function updateBadges(){
    const b=$("chatBadge");
    b.textContent=unread>99?"99+":unread;
    b.classList.toggle("hidden",unread===0);
    const q=$("queueBadge");
    q.textContent=queue.length;
    q.classList.toggle("hidden",queue.length===0);
    $("queueCount").textContent=queue.length+(queue.length>1?" en attente":" en attente");
    document.title=(unreadHidden>0?"("+unreadHidden+") ":"")+"RaveDeWish";
}
document.addEventListener("visibilitychange",function(){
    if(!document.hidden){ unreadHidden=0; updateBadges(); }
});

/* =========================================================
   FILE D'ATTENTE (affichage)
========================================================= */
function renderQueue(){
    const list=$("queueList");
    list.textContent="";
    if(!queue.length){
        const e=document.createElement("div");
        e.className="queue-empty";
        e.textContent="Rien en attente. Colle un lien avec « Lien », puis appuie sur « + » : la suivante démarre toute seule à la fin de la vidéo.";
        list.appendChild(e);
    }
    queue.forEach(function(it){
        const row=document.createElement("div"); row.className="q-item";
        let thumb;
        if(it.type==="youtube"){
            thumb=document.createElement("img"); thumb.className="q-thumb"; thumb.loading="lazy"; thumb.alt="";
            thumb.src="https://i.ytimg.com/vi/"+encodeURIComponent(it.v)+"/mqdefault.jpg";
            thumb.referrerPolicy="no-referrer";
        }else{
            thumb=document.createElement("div"); thumb.className="q-thumb";
            thumb.textContent=it.type==="video"?"Vidéo":"Site";
        }
        const info=document.createElement("div"); info.className="q-info";
        const t=document.createElement("div"); t.className="q-title"; t.textContent=it.title||quickTitle(it);
        const by=document.createElement("div"); by.className="q-by"; by.textContent=it.by?"ajouté par "+it.by:"";
        info.appendChild(t); info.appendChild(by);
        const play=document.createElement("button"); play.type="button"; play.className="ibtn sm fill"; play.title="Lire maintenant"; play.setAttribute("aria-label","Lire maintenant");
        play.innerHTML=svg("play"); play.addEventListener("click",function(){ requestQueuePlay(it.id); });
        const del=document.createElement("button"); del.type="button"; del.className="ibtn sm"; del.title="Retirer"; del.setAttribute("aria-label","Retirer de la file");
        del.innerHTML=svg("trash"); del.addEventListener("click",function(){ requestQueueRemove(it.id); });
        row.appendChild(thumb); row.appendChild(info); row.appendChild(play); row.appendChild(del);
        list.appendChild(row);
    });
    updateBadges();
}

/* =========================================================
   AJOUT D'UN LIEN
========================================================= */
function openAdd(){
    $("addRow").classList.add("open");
    setTimeout(function(){ $("newMedia").focus(); },30);
}
function toggleAdd(){
    const r=$("addRow");
    if(r.classList.contains("open")){ r.classList.remove("open"); } else { openAdd(); }
}
function submitAdd(mode){
    const input=$("newMedia");
    const m=parseMedia(input.value,true);
    if(!m){ toast("Ce lien n'est pas reconnu."); return; }
    $("addHint").textContent="";
    if(mode==="queue"){ requestQueue(m,null); } else { requestMedia(m,null); }
    input.value="";
    $("addRow").classList.remove("open");
}
/* le lien se lance dès qu'il est reconnu (collé, saisi ou validé) */
(function(){
    const nm=$("newMedia");
    let autoTimer=null;
    function showHint(){
        const v=nm.value.trim();
        const m=v?parseMedia(v,true):null;
        $("addHint").textContent=!v?"":m?("Lien reconnu : "+(m.type==="youtube"?"YouTube":m.type==="video"?"vidéo directe":"site web")+(canLaunch()?", lancement en cours…":". L'hôte limite le lancement.")):"Lien non reconnu pour l'instant.";
        return m;
    }
    nm.addEventListener("keydown",function(e){ if(e.key==="Enter"){ e.preventDefault(); submitAdd("play"); } });
    nm.addEventListener("input",function(){
        clearTimeout(autoTimer);
        const m=showHint();
        if(m) autoTimer=setTimeout(function(){ if(parseMedia(nm.value.trim(),true)) submitAdd("play"); },700);
    });
    nm.addEventListener("paste",function(){
        setTimeout(function(){ if(showHint()){ clearTimeout(autoTimer); submitAdd("play"); } },0);
    });
    nm.addEventListener("focus",function(){ $("room").classList.add("linkmode"); document.body.classList.add("typing-kb"); setTimeout(syncViewport,250); });
    nm.addEventListener("blur",function(){ setTimeout(function(){
        if(document.activeElement!==nm){
            $("room").classList.remove("linkmode");
            if(document.activeElement!==$("chatInput")) document.body.classList.remove("typing-kb");
        }
    },200); });
})();

/* =========================================================
   « EST EN TRAIN D'ÉCRIRE »
========================================================= */
function handleTypingInput(){
    const typing=$("chatInput").value.trim().length>0&&!editContext;
    sendTyping(typing);
    clearTimeout(typingStopTimer);
    if(typing){ typingStopTimer=setTimeout(function(){ sendTyping(false); },2500); }
}
function sendTyping(t){
    if(lastTypingSent===t) return;
    lastTypingSent=t;
    const p={type:"typing",uid:uid,name:myName,isTyping:t};
    if(isHost){ broadcast(p); } else { sendToHost(p); }
}
function handleTypingEvent(d){
    if(!d||d.uid===uid) return;
    clearTimeout(typingTimers[d.uid]);
    if(d.isTyping){
        typingUsers[d.uid]=d.name||"Quelqu'un";
        typingTimers[d.uid]=setTimeout(function(){ delete typingUsers[d.uid]; renderTyping(); },4000);
    }else{ delete typingUsers[d.uid]; }
    renderTyping();
}
function renderTyping(){
    const n=Object.keys(typingUsers).map(function(k){ return typingUsers[k]; });
    let t="";
    if(n.length===1) t=n[0]+" est en train d'écrire…";
    else if(n.length===2) t=n[0]+" et "+n[1]+" écrivent…";
    else if(n.length>2) t=n.slice(0,2).join(", ")+" et "+(n.length-2)+" autre(s) écrivent…";
    $("typingIndicator").textContent=t;
}

/* =========================================================
   GIFS (CDN GIPHY, sans clé API)
========================================================= */
function gifUrl(id){ return GIF_BASE+id+"/giphy.gif"; }
const GIF_CATS=[
    {label:"Tout",all:true},
    {label:"Rire",ids:["BFYLNwlsSNtcc","26n6Gx9moCgs1pUuk","lszAB3TzFtRaU","fbUWl2JJezSbm","GpyS1lJXJYupG","TgOYjtgKpS9jAytUlh","5PhvVLqXDbaec50Rev","RyvAQHaKIaGJM4ekZr","4CTlTWDNqcBva","234Q4terXvIfmoey6R"]},
    {label:"Choc",ids:["EClkor8zYeOvs9StMN","5VKbvrjxpVJCM","yIJrNGX9wF7eE","jquDWJfPUMCiI","CPvaXMUWNXsKkzC9Sn","ulHBLRRaQR7GtrveEv","qomtdddnHtRRP2Xxa8","jIRPOnUASNsQw","VhuU9t5EUEnni","UdX5UF9CSe8oFdpwM2","14vFOciTnQjnl6","RhG9nrdlI96LPQ2Hnb","rn4EoaMWGbm0I9BvhZ","g81MzQjqGetotm4ZCv"]},
    {label:"Bravo",ids:["QTAVEex4ANH1pcdg16","l4q8cJzGdR9J8w3hS","l3q2XhfQ8oCkm1Ts4","4PXUYM1bXS3lRXO7lX","MAzunB1Ru6zAYlYgPD","JoSiL3L4ON8DlyVxv0","xHMIDAy1qkzNS","wDg0KFWxccjjmbSEPd","s4VoCsFz8prlhSFCeS","ag3PWAeHrCdWV0tlkD","VN0kABgDMpxu785OpO","hmVVRM1uV7vYA"]},
    {label:"Mic drop",ids:["15BuyagtKucHm","DkoUOToBlbpGpV6QjQ","KL7I5MXrcvezC","c0WSJdF9zswcQNq4im","bYLqbPPBAgXO13EPkt","xT9IgfNPRprdidd3Bm","FNYDLTrpgcjbZD4vS6","Onz7Kbh3TlY6GVHp2q","3o7qDSOvfaCO9b3MlO","fC9gAyO6rnnAMWrJKa"]},
    {label:"Cheers",ids:["Yp8GKgfytxQVq","XtUPfbJIltIaY","3o6ZsUJ44ffpnAW7Dy","HloNK1z39EkEQcreIo","BPJmthQ3YRwD6QqcVD","T4yTe36GUYrb6dUKsj","xT8qAY7e9If38xkrIY"]},
    {label:"Réfléchir",ids:["3oKIPl97G9KsnxS3XG","y3QOvy7xxMwKI","kPtv3UIPrv36cjxqLs","hv53DaYcXWe3nRbR1A","7TwPbkbwhIGx4PEAQt","3s6IlivlQZQ5xtFcO2","i1JSXl0MfeRd6","l0HlvtIPzPdt2usKs","l0EwZ92cG9x9VPC7u"]},
    {label:"Malin",ids:["u8ontzUmtHnmuBt5IQ","GwLkw4RIIr6Q4e5hUc","l41m4sZ3LlhPu8P0Q","44b1ABtsG7VTy","7YrnYstmGxYFa","5a9Wk5dfDjGUeQrIFC","14mMcy6w8agzhS","lxALi8tsXUo8","ePWlG9xYQn7cQ","XHBQuYX3PiTRNaHADq","1fRCAWBGBkikM","NvgkEvycaWhPi"]},
    {label:"Facepalm",ids:["14aUO0Mf7dWDXW","3ohryjgtBSYU2DJap2","3oFzm25c9cyPt1TYDC","3otPoEWP8c9eaOnQFq","11vQbiTMSDx0o8","eUrE2DuMKOE0g","54PaD9dWT0go"]},
    {label:"Pleurer",ids:["4qWmBL4Ttzpu","3DE8eBtxSQsKc","j0vY3GTYwnj97tkbDa","IzEopGVvK5MtigFfjW","6qFFgNgextP9u","iJJ6E58EttmFqgLo96","4vQyO4VgU8XngKKhDx","d2lcHJTG5Tscg","234Q4terXvIfmoey6R","A5oQ2YR8oyTuM"]},
    {label:"Danse",ids:["aCB9UFwAw7Nio","Bl10664xbIVkk","bJGQavEgK77jy","EJMyMO22UxP68","pa37AAGzKXoek","RLcQGYmQU36d3FceiP","l0MYt5jPR6QX5pnqM","jxxKG7DdQxy7NQ9YqD","YavBAb0FaTUtNVrgnO"]},
    {label:"Chanter",ids:["143qWPF33HtSTK","ni7uQ7e0m4A92","kKJ8YFi1VVhHFudiz2","yL8owUPEgKTgIbzopT","4QqKqLoVbbeWEVjVGv"]},
    {label:"Menace",ids:["p9ZAlzLAvkJhu","x0OXj3I8NNAwNrdKGG","GqmueiJhPOKNSoFnA3","on8WmLm7zDVwyS6BF3","ZYlp0Ah1MUPhMzFZeO"]},
    {label:"Pouce bas",ids:["W0SLa0YuzWBZ6","11GB63PhOmwVhu","KOUp2nbwHm7vy","qiDb8McXyj6Eg","P2uAlsXZEQo2OAaNcN","LVIbmaUwpRJ1C","CvZuv5m5cKl8c","mgqefqwSbToPe"]},
    {label:"Ok",ids:["0myZ8c3B6oXpif9CAf","tm9gUDnyyP8gzjP85o","huyVJYSKcArLiu8J5g","R459x856IfF6w","sAGqd8yDHTGtGYzRgG","94dhPh5rA36W6iOWUt","1fRCAWBGBkikM","J8FZIm9VoBU6Q"]},
    {label:"Câlin",ids:["PyhiwT9P9WmBF2u8rd","bvFS4rALdNDag","7Wcyq7KvKFNTO","oHsiGU9cDoOzDVwHyV","VbawWIGNtKYwOFXF7U","tw0LjsuaNqzlkj7qJR","vVGzlimI9KAOQ","ABjJcFelbuanC"]},
    {label:"Fatigue",ids:["2fbgqwZL9YSJO","rY3k1k7AcoJq5tz0uL","VbbKTXH8zaJsQOkfau","4VUgpQ9FiYEBCA9wM1"]},
    {label:"Fête",ids:["T4yTe36GUYrb6dUKsj","xT8qAY7e9If38xkrIY","xjZtu4qi1biIo","VRuxlH7dZifN6"]},
    {label:"Divers",ids:["10Jpr9KSaXLchW","3NUJ4FwSp4MJG","pls8xeXFbASfGMn6jD","gVoBC0SuaHStq","Jsh76ebLjjxmG0dVex","NpL4D3Oc2bJUMAXF9P","Atc9QCyWLGHgLZhHDp","22CEvbj04nLLq","wVcNP3TnXbl84","Vi4MRwWi9sYpi","pUeXcg80cO8I8","12aW6JtfvUdcdO","XQq8UMo254P16","xT9IgG50Fb7Mi0prBC","VRGLZ1TjnRHUs","XPQL7UFNyfuEg","k9I3TlUpxjNx1A87W3","g4iyjX9WbwsfChkW7W"]}
];
const GIF_LIST=(function(){
    const seen={}, out=[];
    GIF_CATS.forEach(function(c){ (c.ids||[]).forEach(function(id){ if(!seen[id]){ seen[id]=1; out.push(id); } }); });
    return out;
})();
let gifBuilt=false, gifTab=1;
function renderGifGrid(){
    const grid=$("gifGrid"), cat=GIF_CATS[gifTab];
    grid.textContent="";
    const frag=document.createDocumentFragment();
    (cat.all?GIF_LIST:cat.ids).forEach(function(id){
        const img=document.createElement("img");
        img.className="gif-thumb"; img.loading="lazy"; img.alt="GIF"; img.referrerPolicy="no-referrer";
        img.src=GIF_BASE+id+"/200w.gif";
        img.addEventListener("error",function(){ img.remove(); });
        img.addEventListener("click",function(){ sendMessage({kind:"gif",text:gifUrl(id)}); $("gifPicker").classList.add("hidden"); });
        frag.appendChild(img);
    });
    grid.appendChild(frag);
    grid.scrollTop=0;
    $("gifCats").querySelectorAll("button").forEach(function(b,i){ b.classList.toggle("active",i===gifTab); });
}
function toggleGifPicker(){
    const p=$("gifPicker");
    if(!p.classList.contains("hidden")){ p.classList.add("hidden"); return; }
    if(!gifBuilt){
        gifBuilt=true;
        GIF_CATS.forEach(function(c,i){
            const b=document.createElement("button");
            b.type="button"; b.textContent=c.label; b.title=c.label;
            b.addEventListener("click",function(){ gifTab=i; renderGifGrid(); });
            $("gifCats").appendChild(b);
        });
    }
    p.classList.remove("hidden");
    renderGifGrid();
}

/* =========================================================
   CHAT : envoyer, répondre, modifier, supprimer, réagir
========================================================= */
let msgCounter=0, lastMsg=null;
const seenIds=new Set();
const msgEls=new Map();

function sendChat(){
    const input=$("chatInput");
    const raw=input.value.trim();
    if(!raw) return;
    if(editContext){
        const id=editContext.id; editContext=null;
        $("replyPreview").classList.add("hidden");
        resetReplyBar();
        const e=msgEls.get(id);
        if(e&&raw!==e.msg.text){ sendEdit(id,raw); }
        input.value=""; sendTyping(false);
        return;
    }
    sendMessage({text:raw.slice(0,300)});
    input.value="";
    sendTyping(false);
    clearTimeout(typingStopTimer);
}
function sendMessage(part){
    const msg={
        type:"chat",id:uid+"-"+(++msgCounter)+"-"+Date.now().toString(36),
        uid:uid,name:myName,text:part.text,kind:part.kind||null,
        replyTo:replyContext?{name:replyContext.name,snippet:replyContext.snippet}:null,ts:Date.now()
    };
    cancelReply();
    if(isHost){ hostAcceptChat(msg,uid); }
    else{ addMessage(msg); sendToHost(msg); }
}
function hostAcceptChat(d,fromUid){
    const u=users[fromUid]; if(!u) return;
    const text=String(d.text||"").slice(0,300);
    if(!text) return;
    const kind=d.kind==="gif"&&text.indexOf(GIF_BASE)===0?"gif":null;
    const rt=d.replyTo&&d.replyTo.name?{name:String(d.replyTo.name).slice(0,20),snippet:String(d.replyTo.snippet||"").slice(0,80)}:null;
    const msg={type:"chat",id:String(d.id||"").slice(0,60)||(fromUid+Date.now()),uid:fromUid,name:u.name,text:text,kind:kind,replyTo:rt,ts:Date.now()};
    pushHistory(msg);
    broadcast(msg,fromUid===uid?null:fromUid);
    addMessage(msg);
    if(fromUid!==uid){ delete typingUsers[fromUid]; clearTimeout(typingTimers[fromUid]); renderTyping(); }
    saveRoomState();
}

function startEdit(id){
    const e=msgEls.get(id); if(!e||!e.editable) return;
    cancelReply();
    editContext={id:id};
    $("replyPreview").querySelector(".reply-text").innerHTML="<b>Modifier ton message</b>";
    $("replyPreview").classList.remove("hidden");
    const input=$("chatInput");
    input.value=e.msg.text; input.focus();
    input.setSelectionRange(input.value.length,input.value.length);
}
function sendEdit(id,text){
    text=text.slice(0,300);
    if(!text) return;
    applyEdit(id,text);
    if(isHost){ hostEditMessage(id,text,uid); } else { sendToHost({type:"edit",id:id,text:text}); }
}
function deleteMessage(id){
    const e=msgEls.get(id); if(!e||!e.editable) return;
    if(!confirm("Supprimer ce message ?")) return;
    applyDelete(id);
    if(isHost){ hostDeleteMessage(id,uid); } else { sendToHost({type:"delete",id:id}); }
}
function renderMsgText(span,text){ span.textContent=""; appendLinkified(span,text); }
function applyEdit(id,text){
    const e=msgEls.get(id); if(!e||!e.span) return;
    e.msg.text=text;
    renderMsgText(e.span,text);
    if(!e.bubble.querySelector(".edited")){
        const s=document.createElement("small"); s.className="edited"; s.textContent="modifié"; e.bubble.appendChild(s);
    }
}
function applyDelete(id){
    const e=msgEls.get(id); if(!e) return;
    e.bubble.className="bubble deleted";
    e.bubble.textContent="Message supprimé";
    if(e.reacts) e.reacts.textContent="";
    if(e.actions) e.actions.remove();
    if(e.tools) e.tools.remove();
    e.wrap.classList.remove("open");
    e.editable=false; e.deleted=true;
}
function hostEditMessage(id,text,fromUid){
    const h=history.find(function(m){ return m.id===id; });
    if(!h||h.uid!==fromUid||h.kind) return;
    h.text=text.slice(0,300);
    h.edited=true;
    broadcast({type:"edit",id:id,text:h.text},fromUid);
    if(fromUid!==uid){ applyEdit(id,h.text); }
    saveRoomState();
}
function hostDeleteMessage(id,fromUid){
    const i=history.findIndex(function(m){ return m.id===id&&m.uid===fromUid; });
    if(i<0) return;
    history.splice(i,1);
    broadcast({type:"delete",id:id},fromUid);
    if(fromUid!==uid){ applyDelete(id); }
    saveRoomState();
}

/* ---- réactions sur un message ---- */
function toggleReact(id,emoji){
    if(MSG_REACTS.indexOf(emoji)<0) return;
    if(isHost){ hostMsgReact(id,emoji,uid); } else { sendToHost({type:"msgReact",id:id,emoji:emoji}); }
}
function hostMsgReact(id,emoji,fromUid){
    if(MSG_REACTS.indexOf(emoji)<0) return;
    const h=history.find(function(m){ return m.id===id; });
    if(!h||h.sys) return;
    const r=h.reacts||(h.reacts={});
    const list=r[emoji]||(r[emoji]=[]);
    const i=list.indexOf(fromUid);
    if(i>=0){ list.splice(i,1); } else { list.push(fromUid); }
    if(!list.length){ delete r[emoji]; }
    broadcast({type:"msgReacts",id:id,reacts:r});
    applyReacts(id,r);
    saveRoomState();
}
function applyReacts(id,reacts){
    const e=msgEls.get(id); if(!e||e.deleted) return;
    e.msg.reacts=reacts||{};
    renderReacts(e);
}
function renderReacts(e){
    const box=e.reacts; if(!box) return;
    box.textContent="";
    const r=e.msg.reacts||{};
    Object.keys(r).forEach(function(emo){
        const list=r[emo]||[];
        if(!list.length) return;
        const c=document.createElement("button");
        c.type="button"; c.className="rchip"+(list.indexOf(uid)>-1?" mine":"");
        c.appendChild(document.createTextNode(emo+" "));
        const b=document.createElement("b"); b.textContent=list.length; c.appendChild(b);
        c.addEventListener("click",function(ev){ ev.stopPropagation(); toggleReact(e.msg.id,emo); });
        box.appendChild(c);
    });
}

/* ---- réponse ---- */
function resetReplyBar(){
    $("replyPreview").querySelector(".reply-text").innerHTML='Réponse à <b id="replyName"></b> : <span id="replySnippet"></span>';
}
function setReplyContext(name,snippet){
    editContext=null;
    resetReplyBar();
    replyContext={name:name,snippet:snippet};
    $("replyName").textContent=name;
    $("replySnippet").textContent=snippet;
    $("replyPreview").classList.remove("hidden");
    $("chatInput").focus();
}
function cancelReply(){
    const wasEdit=!!editContext;
    replyContext=null; editContext=null;
    $("replyPreview").classList.add("hidden");
    resetReplyBar();
    if(wasEdit){ $("chatInput").value=""; }
}

/* « suivre le chat » : vrai tant que l'utilisateur n'est pas remonté volontairement */
let followChat=true, lastChatTop=0;
const chatEl=$("chat");
function atChatBottom(){ return chatEl.scrollHeight-chatEl.scrollTop-chatEl.clientHeight<60; }
function nearBottom(){ return followChat; }
function scrollChatBottom(force){
    if(force) followChat=true;
    if(force||followChat){ chatEl.scrollTop=chatEl.scrollHeight; $("toBottom").classList.add("hidden"); }
}
chatEl.addEventListener("scroll",function(){
    const top=chatEl.scrollTop;
    if(atChatBottom()){ followChat=true; $("toBottom").classList.add("hidden"); }
    else if(top<lastChatTop-2){ followChat=false; }
    lastChatTop=top;
},{passive:true});
/* si la zone de chat change de taille (clavier, rotation), on reste collé en bas si on suivait */
if(window.ResizeObserver){ new ResizeObserver(function(){ if(followChat) chatEl.scrollTop=chatEl.scrollHeight; }).observe(chatEl); }
/* un clic en dehors d'un message referme sa barre d'actions */
chatEl.addEventListener("click",function(e){
    if(!e.target.closest(".message")){ closeActions(); }
});
function closeActions(except){
    chatEl.querySelectorAll(".message.open").forEach(function(m){ if(m!==except) m.classList.remove("open"); });
}
/* la molette fait défiler horizontalement la liste d'émojis d'un message */
chatEl.addEventListener("wheel",function(e){
    const rs=e.target.closest&&e.target.closest(".react-scroll");
    if(rs&&Math.abs(e.deltaY)>Math.abs(e.deltaX)&&rs.scrollWidth>rs.clientWidth){
        rs.scrollLeft+=e.deltaY; e.preventDefault();
    }
},{passive:false});

function appendLinkified(el,text){
    const re=/https?:\/\/[^\s]+/g;
    let last=0,m;
    while((m=re.exec(text))){
        if(m.index>last){ el.appendChild(document.createTextNode(text.slice(last,m.index))); }
        const u=normalizeUrl(m[0],false);
        if(u){
            const a=document.createElement("a");
            a.href=u; a.target="_blank"; a.rel="noopener noreferrer"; a.textContent=m[0];
            el.appendChild(a);
        }else{ el.appendChild(document.createTextNode(m[0])); }
        last=m.index+m[0].length;
    }
    if(last<text.length){ el.appendChild(document.createTextNode(text.slice(last))); }
}
function isOnlyEmoji(t){
    t=String(t||"").trim();
    if(!t||t.length>16) return false;
    try{ return /^(?:\p{Extended_Pictographic}|\p{Emoji_Modifier}|\u200D|\uFE0F)+$/u.test(t); }catch(e){ return false; }
}
function clockOf(ts){
    const d=new Date(ts||Date.now());
    return String(d.getHours()).padStart(2,"0")+":"+String(d.getMinutes()).padStart(2,"0");
}
function iconBtn(name,title,cls,fn){
    const b=document.createElement("button");
    b.type="button"; b.title=title; b.setAttribute("aria-label",title); if(cls) b.className=cls;
    b.innerHTML=svg(name);
    b.addEventListener("click",function(e){ e.stopPropagation(); fn(); });
    return b;
}

function addMessage(msg,opts){
    if(!msg||!msg.id||seenIds.has(msg.id)) return;
    seenIds.add(msg.id);
    if(seenIds.size>800){ seenIds.delete(seenIds.values().next().value); }
    const silent=opts&&opts.silent;
    const stick=nearBottom();

    if(msg.sys){
        const s=document.createElement("div");
        s.className="system-message"; s.textContent=String(msg.text||"");
        chatEl.appendChild(s);
        lastMsg=null;
    }else{
        const isMe=msg.uid===uid;
        const grouped=lastMsg&&lastMsg.uid===msg.uid&&(num(msg.ts)-num(lastMsg.ts))<120000&&!msg.replyTo;
        const wrap=document.createElement("div");
        wrap.className="message"+(isMe?" me":"")+(grouped?" grouped":"");

        if(!grouped){
            const n=document.createElement("div"); n.className="name";
            n.style.color=isMe?"var(--dim)":colorForId(msg.uid);
            const nm=document.createElement("span"); nm.textContent=isMe?"Toi":(msg.name||"Invité");
            const tm=document.createElement("time"); tm.textContent=clockOf(msg.ts);
            n.appendChild(nm); n.appendChild(tm);
            wrap.appendChild(n);
        }

        const bubble=document.createElement("div");
        let quote=null;
        if(msg.replyTo&&msg.replyTo.name){
            quote=document.createElement("div"); quote.className="reply-quote";
            const b=document.createElement("b"); b.textContent=msg.replyTo.name;
            quote.appendChild(b); quote.appendChild(document.createTextNode(" : "+(msg.replyTo.snippet||"")));
        }
        let snippet, textSpan=null;
        const pm=(!msg.kind)?parseMedia(msg.text,false):null;

        if(msg.kind==="gif"&&String(msg.text).indexOf(GIF_BASE)===0){
            bubble.className="bubble gif-bubble";
            if(quote) bubble.appendChild(quote);
            const img=document.createElement("img");
            img.src=msg.text; img.loading="lazy"; img.alt="GIF"; img.referrerPolicy="no-referrer";
            img.addEventListener("load",function(){ if(stick||isMe) scrollChatBottom(true); });
            img.addEventListener("error",function(){ img.remove(); });
            bubble.appendChild(img);
            snippet="GIF";
        }else if(pm&&!/\s/.test(String(msg.text).trim())){
            bubble.className="bubble link-card";
            if(quote) bubble.appendChild(quote);
            const top=document.createElement("div"); top.className="link-top";
            if(pm.type==="youtube"){
                const th=document.createElement("img"); th.className="link-thumb"; th.alt=""; th.loading="lazy"; th.referrerPolicy="no-referrer";
                th.src="https://i.ytimg.com/vi/"+pm.v+"/default.jpg";
                th.addEventListener("error",function(){ th.remove(); });
                top.appendChild(th);
            }
            const info=document.createElement("div"); info.className="link-info";
            const lb=document.createElement("div"); lb.className="link-label";
            lb.textContent=pm.type==="youtube"?"YouTube":pm.type==="video"?"Vidéo":"Site";
            const ur=document.createElement("div"); ur.className="link-url"; ur.textContent=msg.text;
            info.appendChild(lb); info.appendChild(ur); top.appendChild(info);
            const acts=document.createElement("div"); acts.className="link-actions";
            const play=document.createElement("button"); play.type="button"; play.className="primary"; play.innerHTML=svg("play")+"<span>Lire pour tous</span>";
            play.addEventListener("click",function(e){ e.stopPropagation(); requestMedia(pm,play); });
            const add=document.createElement("button"); add.type="button"; add.innerHTML=svg("plus")+"<span>File</span>";
            add.addEventListener("click",function(e){ e.stopPropagation(); requestQueue(pm,add); });
            acts.appendChild(play); acts.appendChild(add);
            bubble.appendChild(top); bubble.appendChild(acts);
            snippet=pm.type==="youtube"?"Vidéo YouTube":"Lien";
        }else{
            bubble.className="bubble";
            if(quote) bubble.appendChild(quote);
            const span=document.createElement("span");
            span.className="msg-text";
            appendLinkified(span,String(msg.text||""));
            if(isOnlyEmoji(msg.text)){ bubble.classList.add("big-emoji"); }
            bubble.appendChild(span);
            if(msg.edited){ const s=document.createElement("small"); s.className="edited"; s.textContent="modifié"; bubble.appendChild(s); }
            snippet=truncate(msg.text,80);
            textSpan=span;
        }
        wrap.appendChild(bubble);

        const reactsBox=document.createElement("div"); reactsBox.className="msg-reacts";
        wrap.appendChild(reactsBox);

        /* barre d'actions : réactions, répondre, copier, modifier, supprimer */
        const actions=document.createElement("div"); actions.className="msg-actions";
        const rs=document.createElement("div"); rs.className="react-scroll";
        MSG_REACTS.forEach(function(emo){
            const b=document.createElement("button"); b.type="button"; b.textContent=emo; b.title="Réagir "+emo; b.setAttribute("aria-label","Réagir "+emo);
            b.addEventListener("click",function(e){ e.stopPropagation(); toggleReact(msg.id,emo); wrap.classList.remove("open"); });
            rs.appendChild(b);
        });
        actions.appendChild(rs);
        const sep=document.createElement("span"); sep.className="sep"; actions.appendChild(sep);
        actions.appendChild(iconBtn("reply","Répondre","",function(){ wrap.classList.remove("open"); setReplyContext(msg.uid===uid?"Toi":(msg.name||"Invité"),snippet); }));
        if(textSpan){ actions.appendChild(iconBtn("copy","Copier","",function(){ wrap.classList.remove("open"); copyText(msg.text); })); }
        const editable=isMe&&!!textSpan;
        if(editable){
            actions.appendChild(iconBtn("edit","Modifier","",function(){ wrap.classList.remove("open"); startEdit(msg.id); }));
            actions.appendChild(iconBtn("trash","Supprimer","danger",function(){ wrap.classList.remove("open"); deleteMessage(msg.id); }));
        }
        wrap.appendChild(actions);
        let tools=null;
        if(editable){
            tools=document.createElement("div"); tools.className="own-tools";
            const mk=function(t,cls,fn){ const b=document.createElement("button"); b.type="button"; b.textContent=t; if(cls) b.className=cls; b.addEventListener("click",function(e){ e.stopPropagation(); fn(); }); return b; };
            tools.appendChild(mk("Modifier","",function(){ startEdit(msg.id); }));
            tools.appendChild(mk("Supprimer","danger",function(){ deleteMessage(msg.id); }));
            wrap.appendChild(tools);
        }

        bubble.addEventListener("click",function(e){
            if(e.target.closest("a,button")) return;
            const e2=msgEls.get(msg.id);
            if(e2&&e2.deleted) return;
            const was=wrap.classList.contains("open");
            closeActions(wrap);
            wrap.classList.toggle("open",!was);
            if(!was&&nearBottom()){ setTimeout(function(){ scrollChatBottom(true); },30); }
        });

        const entry={wrap:wrap,bubble:bubble,span:textSpan,msg:msg,reacts:reactsBox,actions:actions,tools:tools,editable:editable,deleted:false};
        msgEls.set(msg.id,entry);
        renderReacts(entry);
        chatEl.appendChild(wrap);
        lastMsg=msg;

        if(!isMe&&!silent){
            if(document.hidden&&notifOn&&"Notification" in window&&Notification.permission==="granted"){
                try{ const nt=new Notification((msg.name||"Message")+" — RaveDeWish",{body:String(msg.text||snippet||"").slice(0,120),tag:"wta"}); setTimeout(function(){ nt.close(); },6000); }catch(e){}
            }
            if(currentTab!=="chat"){ unread++; }
            if(document.hidden){ unreadHidden++; }
            if(currentTab!=="chat"||document.hidden){ beep(); }
            updateBadges();
        }
    }

    while(chatEl.childElementCount>250){ chatEl.removeChild(chatEl.firstChild); }
    if(msgEls.size>320){ msgEls.delete(msgEls.keys().next().value); }

    if(stick||msg.uid===uid){ followChat=true; chatEl.scrollTop=chatEl.scrollHeight; }
    else if(!silent){ $("toBottom").classList.remove("hidden"); }
}

let audioCtx=null;
function beep(){
    if(!soundOn) return;
    try{
        audioCtx=audioCtx||new (window.AudioContext||window.webkitAudioContext)();
        const t=audioCtx.currentTime, o=audioCtx.createOscillator(), g=audioCtx.createGain();
        o.type="sine"; o.frequency.value=880;
        g.gain.setValueAtTime(0.0001,t);
        g.gain.exponentialRampToValueAtTime(0.1,t+0.01);
        g.gain.exponentialRampToValueAtTime(0.0001,t+0.18);
        o.connect(g); g.connect(audioCtx.destination);
        o.start(t); o.stop(t+0.2);
    }catch(e){}
}

/* ---------- zone visible réelle (le clavier la réduit) : le lecteur reste au-dessus ---------- */
function syncViewport(){
    const vv=window.visualViewport;
    const hgt=vv?vv.height:window.innerHeight;
    document.documentElement.style.setProperty("--vvh",Math.round(hgt)+"px");
    if(window.scrollY||document.documentElement.scrollTop){ window.scrollTo(0,0); }
}
if(window.visualViewport){ visualViewport.addEventListener("resize",syncViewport); visualViewport.addEventListener("scroll",syncViewport); }
window.addEventListener("resize",syncViewport);
syncViewport();

/* ---------- copie, notifications ---------- */
function copyText(t){
    const done=function(){ toast("Message copié."); };
    if(navigator.clipboard&&navigator.clipboard.writeText){ navigator.clipboard.writeText(String(t||"")).then(done).catch(function(){ toast("Copie impossible."); }); }
    else{ toast("Copie impossible sur ce navigateur."); }
}
function toggleNotif(){
    closeMenu();
    if(notifOn){ notifOn=false; lsSet("wtaNotif","0"); toast("Notifications désactivées."); return; }
    if(!("Notification" in window)){ toast("Notifications non disponibles ici."); return; }
    const done=function(p){
        if(p==="granted"){ notifOn=true; lsSet("wtaNotif","1"); toast("Notifications activées (onglet en arrière-plan)."); }
        else{ toast("Notifications refusées par le navigateur."); }
    };
    if(Notification.permission==="granted") done("granted");
    else Notification.requestPermission().then(done).catch(function(){ done("denied"); });
}

/* =========================================================
   ÉCRANS : accueil / invitation / salle
========================================================= */
function updateRoomURL(){ try{ window.history.replaceState({},"","?room="+encodeURIComponent(roomId)); }catch(e){} }
function createRoomLink(){ return location.origin+location.pathname+"?room="+encodeURIComponent(roomId); }
function copyRoomLink(){
    const link=createRoomLink();
    const done=function(){ toast("Lien d'invitation copié."); };
    if(navigator.clipboard&&navigator.clipboard.writeText){
        navigator.clipboard.writeText(link).then(done).catch(function(){ fallbackCopy(link); });
    }else{ fallbackCopy(link); }
}
function fallbackCopy(t){
    try{
        const ta=document.createElement("textarea"); ta.value=t; ta.style.position="fixed"; ta.style.opacity="0";
        document.body.appendChild(ta); ta.select(); document.execCommand("copy"); ta.remove(); toast("Lien d'invitation copié.");
    }catch(e){ toast("Copie impossible : "+t); }
}

/* un seul point d'entrée pour changer d'écran : transition native si disponible */
function showScreen(name){
    const apply=function(){
        ["home","invite","room"].forEach(function(n){ $(n).classList.toggle("hidden",n!==name); });
        document.body.dataset.screen=name;
    };
    if(document.startViewTransition){ document.startViewTransition(apply); } else { apply(); }
}
function openRoom(){
    document.body.classList.add("in-room");
    showScreen("room");
    $("inviteBtn").classList.remove("hidden");
    $("menuBtn").classList.remove("hidden");
    $("roomCodeText").textContent=roomId;
    $("roomCodeBtn").classList.remove("hidden");
    hydrateIcons();
    updateUsers(); renderQueue(); renderMenu(); updateControlsForType();
    applyVolume(); applySubs();
}

function goJoinCode(){
    let v=$("joinCode").value.trim();
    if(!v) return;
    const m=v.match(/[?&]room=([A-Za-z0-9]{6})/);
    if(m){ v=m[1]; }
    v=v.toUpperCase().replace(/[^A-Z0-9]/g,"");
    if(!/^[A-Z0-9]{6}$/.test(v)){ toast("Ce code de salle n'est pas valide."); return; }
    location.href=location.pathname+"?room="+v;
}

function showJoinCard(){
    showScreen("invite");
    $("joinRoomCode").textContent=roomId;
    $("joinName").value=lsGet("wtaName")||"";
    setTimeout(function(){ $("joinName").focus(); },450);
}
function confirmJoin(){
    const n=$("joinName").value.trim();
    if(!n){ toast("Choisis un pseudo."); $("joinName").focus(); return; }
    myName=n.slice(0,20);
    lsSet("wtaName",myName);
    $("joinBtn").disabled=true;
    $("joinBtn").textContent="Connexion…";
    joinRoom();
    setTimeout(function(){ if(!joined){ $("joinBtn").disabled=false; $("joinBtn").textContent="Rejoindre la salle"; } },12000);
}

/* =========================================================
   BRANCHEMENT DES COMMANDES
========================================================= */
function on(id,evt,fn){ $(id).addEventListener(evt,fn); }
function stop(fn){ return function(e){ e.stopPropagation(); fn(e); }; }

/* accueil / invitation */
on("createBtn","click",createRoom);
on("joinBtn","click",confirmJoin);
on("hostName","input",function(){ lsSet("wtaName",this.value); });
on("initialVideo","keydown",function(e){ if(e.key==="Enter"){ createRoom(); } });
on("joinName","keydown",function(e){ if(e.key==="Enter"){ confirmJoin(); } });
on("inviteBack","click",function(){ location.href=location.pathname; });

/* barre du haut */
on("roomCodeBtn","click",copyRoomLink);
on("inviteBtn","click",inviteFriends);
on("menuBtn","click",toggleMenu);

/* sous le lecteur */
on("syncBtn","click",syncNow);
on("addToggle","click",toggleAdd);
on("emptyAdd","click",openAdd);
on("lockBtn","click",toggleGuestControl);
on("adBtn","click",toggleAdMode);
on("fsBtn","click",toggleFullscreen);
on("reloadBtn","click",reloadEveryone);
on("extBtn","click",openExternal);
on("chatToggle","click",toggleCinema);
on("addGo","click",function(){ submitAdd("play"); });
on("addQueue","click",function(){ submitAdd("queue"); });

/* chat */
on("tabChat","click",function(){ setTab("chat"); });
on("tabQueue","click",function(){ setTab("queue"); });
on("toBottom","click",function(){ scrollChatBottom(true); });
on("replyCancel","click",cancelReply);
on("gifBtn","click",toggleGifPicker);
on("sendBtn","click",sendChat);
on("nextBtn","click",requestNext);
on("chatInput","keydown",function(e){
    if(e.key==="Enter"){ e.preventDefault(); sendChat(); }
    else if(e.key==="Escape"){ cancelReply(); }
});
on("chatInput","input",handleTypingInput);
/* pendant la saisie sur téléphone, le lecteur reste visible au-dessus du clavier */
on("chatInput","focus",function(){
    $("room").classList.add("typing"); document.body.classList.add("typing-kb");
    setTimeout(function(){ syncViewport(); scrollChatBottom(true); },250);
});
on("chatInput","blur",function(){
    setTimeout(function(){
        if(document.activeElement!==$("chatInput")){ $("room").classList.remove("typing"); document.body.classList.remove("typing-kb"); }
    },150);
});

/* lecteur */
on("gestureBtn","click",function(){
    hideGesture();
    const a=A();
    if(a){ quiet(); a.play(); }
    if(!isHost&&hostConnection&&hostConnection.open){ hostConnection.send({type:"requestState"}); }
});
on("seek","input",function(){
    dragging=true;
    const a=A(); if(!a) return;
    const p=this.value/1000;
    this.style.setProperty("--p",(p*100)+"%");
    $("vcTime").textContent=fmtTime(p*a.duration());
});
on("seek","change",function(){
    dragging=false;
    const a=A(); if(!a) return;
    userControl("seek",this.value/1000*a.duration());
});
on("vcBack","click",stop(function(){ seekBy(-10); showControls(); }));
on("vcFwd","click",stop(function(){ seekBy(10); showControls(); }));
on("vcPlay","click",stop(function(){ togglePlay(); showControls(); }));
on("vcCc","click",stop(toggleSubs));
on("vcMute","click",stop(toggleMute));
on("vcPip","click",stop(togglePip));
on("vcFs","click",stop(toggleFullscreen));
on("vc","pointerdown",showControls);
on("miniX","click",function(){ videoFrame.classList.remove("mini"); });

/* toucher le lecteur : afficher/masquer la barre (tactile) ou lecture/pause (souris) */
let lastPointer="mouse", clickTimer=null;
const tap=$("tapLayer");
tap.addEventListener("pointerdown",function(e){ lastPointer=e.pointerType||"mouse"; });
tap.addEventListener("click",function(){
    clearTimeout(clickTimer);
    clickTimer=setTimeout(function(){
        if(lastPointer==="touch"){
            const a=A();
            if(videoFrame.classList.contains("vc-show")&&a&&a.isPlaying()){ videoFrame.classList.remove("vc-show"); }
            else{ showControls(); }
        }else{ togglePlay(); showControls(); }
    },230);
});
tap.addEventListener("dblclick",function(e){
    clearTimeout(clickTimer);
    const r=tap.getBoundingClientRect(), x=(e.clientX-r.left)/r.width;
    if(x<0.33) seekBy(-10); else if(x>0.67) seekBy(10); else toggleFullscreen();
    showControls();
});

/* vidéo directe : Picture-in-Picture natif quand on quitte l'onglet (navigateurs compatibles) */
try{
    if("mediaSession" in navigator){
        navigator.mediaSession.setActionHandler("enterpictureinpicture",function(){
            if(media&&media.type==="video"){ videoEl.requestPictureInPicture().catch(function(){}); }
        });
    }
}catch(e){}

/* raccourcis clavier */
document.addEventListener("keydown",function(e){
    const tag=(e.target&&e.target.tagName)||"";
    if(tag==="INPUT"||tag==="TEXTAREA"||e.ctrlKey||e.metaKey||e.altKey) return;
    if(e.key==="Escape"){ closeMenu(); $("gifPicker").classList.add("hidden"); return; }
    if(!A()) return;
    if(e.key===" "||e.key==="k"){ e.preventDefault(); togglePlay(); showControls(); }
    else if(e.key==="ArrowLeft"){ seekBy(-5); showControls(); }
    else if(e.key==="ArrowRight"){ seekBy(5); showControls(); }
    else if(e.key==="f"){ toggleFullscreen(); }
    else if(e.key==="m"){ toggleMute(); }
    else if(e.key==="c"){ toggleSubs(); }
});

/* =========================================================
   DÉMARRAGE
========================================================= */
window.addEventListener("load",function(){
    hydrateIcons();
    loadPeerLib().catch(function(){});
    const r=new URLSearchParams(location.search).get("room");

    if(!r){
        $("home").classList.remove("hidden");
        const saved=lsGet("wtaName");
        if(saved){ $("hostName").value=saved; }
        return;
    }
    roomId=r.toUpperCase().trim();
    if(!/^[A-Z0-9]{6}$/.test(roomId)){ toast("Ce lien de salle n'est pas valide."); $("home").classList.remove("hidden"); return; }

    let stored=null;
    try{ stored=JSON.parse(lsGet("wtaRoomState")||"null"); }catch(e){}
    if(stored&&stored.isHost&&stored.roomId===roomId){ recreateAsHost(stored); }
    else{ showJoinCard(); }
});

if("serviceWorker" in navigator){ window.addEventListener("load",function(){ navigator.serviceWorker.register("sw.js").catch(function(){}); }); }
/* accueil : l'avatar suit le pseudo, Entrée passe au lien */
(function(){
    const nm=$("hostName"), av=$("homeAvatar"), url=$("initialVideo");
    function paint(){
        const v=nm.value.trim();
        av.textContent=v?v.charAt(0).toUpperCase():"?";
        av.style.background=v?colorForId(v):"";
        av.classList.toggle("empty",!v);
    }
    nm.addEventListener("input",paint);
    nm.addEventListener("keydown",function(e){ if(e.key==="Enter"){ e.preventDefault(); url.focus(); } });
    paint();
})();
