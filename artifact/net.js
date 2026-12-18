// Campus Head Ball — Claude sayfası için ağ katmanı.
// server.js tarayıcıda olduğu gibi çalışır (engine.js). Bu dosya socket.io'nun
// yerini alır: tek oyunculu maçlar bu tarayıcıdaki motorda döner; online
// sahalarda saha sahibinin tarayıcısı sunucu olur ve oyuncular Claude'un
// "room" kanalı (presence) üzerinden bağlanır.
(function(){
"use strict";

// ---------- Depolama (çerçeve izin vermezse bellek içi) ----------
try{const k="__hb_probe";localStorage.setItem(k,"1");localStorage.removeItem(k);}catch{
  const mem=new Map(),store={getItem:(k)=>mem.has(k)?mem.get(k):null,setItem:(k,v)=>mem.set(k,String(v)),removeItem:(k)=>mem.delete(k),clear:()=>mem.clear(),key:(i)=>[...mem.keys()][i]??null,get length(){return mem.size;}};
  try{Object.defineProperty(window,"localStorage",{value:store,configurable:true});}catch{}
}

// ---------- confirm(): Claude çerçevesi engellediği için sayfa içi onay ----------
// İlk çağrıda kutu açılır ve false döner; "Evet" denince aynı düğmeye yeniden
// tıklanır ve bu kez true döner. Böylece oyunun kendi kodu değişmeden kalır.
let lastClicked=null,allowNext=false;
addEventListener("click",(event)=>{if(!event.target.closest?.("#hbConfirm"))lastClicked=event.target.closest?.("button,[role=button],a")||event.target;},true);
window.confirm=(message)=>{
  if(allowNext){allowNext=false;return true;}
  const target=lastClicked;let box=document.getElementById("hbConfirm");
  if(!box){box=document.createElement("div");box.id="hbConfirm";box.innerHTML=`<style>#hbConfirm[hidden]{display:none}#hbConfirm{position:fixed;inset:0;z-index:99999;display:grid;place-items:center;background:rgba(3,10,12,.72)}#hbConfirm section{max-width:min(420px,92vw);padding:24px;border-radius:18px;background:#0d1d21;color:#f2f7f5;border:1px solid rgba(255,255,255,.14);font:600 16px/1.45 Inter,system-ui,sans-serif;box-shadow:0 18px 60px rgba(0,0,0,.5)}#hbConfirm p{margin:0 0 18px}#hbConfirm div{display:flex;gap:10px;justify-content:flex-end}#hbConfirm button{min-height:44px;padding:0 18px;border-radius:12px;border:0;font:800 15px Inter,system-ui,sans-serif;cursor:pointer}#hbConfirm .no{background:#22363b;color:#f2f7f5}#hbConfirm .yes{background:#c8ff3d;color:#0b1a10}</style><section role="alertdialog" aria-modal="true"><p></p><div><button class="no" type="button">VAZGEÇ</button><button class="yes" type="button">EVET</button></div></section>`;document.body.appendChild(box);}
  box.querySelector("p").textContent=String(message||"Emin misin?");box.hidden=false;
  const close=()=>{box.hidden=true;};
  box.querySelector(".no").onclick=close;
  box.querySelector(".yes").onclick=()=>{close();if(target&&target.isConnected){allowNext=true;target.click();allowNext=false;}};
  box.querySelector(".yes").focus();
  return false;
};
window.alert=(message)=>{const t=document.getElementById("toast");if(t){t.textContent=String(message);t.classList.add("show");setTimeout(()=>t.classList.remove("show"),2600);}};

// ---------- Sunucu tarafı: socket.io taklidi ----------
const later=(fn)=>queueMicrotask(fn);
const copy=(value)=>value===undefined?undefined:JSON.parse(JSON.stringify(value));
let serverIO=null;
class ServerSocket{
  constructor(id,sink){this.id=id;this.data={};this.handlers=new Map();this.joined=new Set();this.sink=sink;}
  on(event,fn){this.handlers.set(event,fn);return this;}
  onAny(){return this;}
  onAnyOutgoing(){return this;}
  join(code){this.joined.add(code);if(!serverIO.groups.has(code))serverIO.groups.set(code,new Set());serverIO.groups.get(code).add(this);}
  leave(code){this.joined.delete(code);serverIO.groups.get(code)?.delete(this);}
  emit(event,data){this.sink.direct(this,event,data);}
  incoming(event,data,reply){const handler=this.handlers.get(event);if(!handler){reply?.({ok:false});return;}try{handler(copy(data)??{},(result)=>reply?.(copy(result)));}catch(error){console.error("[motor]",event,error);}}
  disconnect(){for(const code of [...this.joined])this.leave(code);try{this.handlers.get("disconnect")?.();}catch(error){console.error(error);}}
}
class ServerIO{
  constructor(){this.groups=new Map();this.onConnection=null;this.engine={clientsCount:0};}
  on(event,fn){if(event==="connection")this.onConnection=fn;}
  to(code){return{emit:(event,data)=>{const members=this.groups.get(code);if(!members)return;const sinks=new Set();for(const socket of members)sinks.add(socket.sink);for(const sink of sinks)sink.broadcast(code,[...members].filter((s)=>s.sink===sink),event,data);}};}
  connect(id,sink){const socket=new ServerSocket(id,sink);this.onConnection?.(socket);return socket;}
}

function loadEngine(){
  serverIO=new ServerIO();
  const noop=()=>{};
  const app={set:noop,disable:noop,use:noop,get:noop};
  const express=Object.assign(()=>app,{static:()=>noop});
  const randomId=(n)=>{const bytes=crypto.getRandomValues(new Uint8Array(n));return btoa(String.fromCharCode(...bytes)).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");};
  const modules={
    path:{join:(...parts)=>parts.join("/"),sep:"/"},
    crypto:{randomBytes:(n)=>({toString:()=>randomId(n)})},
    perf_hooks:{performance,monitorEventLoopDelay:()=>({enable:noop,disable:noop,reset:noop,percentile:()=>0,mean:0,max:0,min:0}),PerformanceObserver:class{observe(){}disconnect(){}}},
    express,
    http:{createServer:()=>({listen:noop})},
    "socket.io":{Server:class{constructor(){return serverIO;}}},
  };
  const module={exports:{}};
  const require=(name)=>{if(!(name in modules))throw new Error("modül yok: "+name);return modules[name];};
  require.main=module;
  const proc={env:{},cpuUsage:()=>({user:0,system:0})};
  const Buf={byteLength:(text)=>new TextEncoder().encode(String(text)).length};
  const origLog=console.log;console.log=()=>{};
  try{window.__HB_ENGINE_SOURCE__(require,module,proc,Buf,"");}finally{console.log=origLog;}
  return module.exports;
}
const engine=loadEngine();

// ---------- Ağ için durum sıkıştırma ----------
const PLAYER_KEYS=["side","character","x","y","vx","vy","facing","onGround","crouching","energy","action","actionClock","actionDuration","specialKind","goalCamp","goalCampLimit","goalLock","role","stun","dashTimer"];
const BALL_KEYS=["type","x","y","vx","vy","spin","radius","groundChain","lastTouch"];
const FROM_LOBBY=["format","arenaSize","worldWidth","goalTop","playMode","competition","cpuDifficulty","stage","ballType","rules"];
const round=(value)=>typeof value==="number"&&!Number.isInteger(value)?Math.round(value*100)/100:value;
// Durum, 4 KB'lık presence sınırına rahatça sığsın diye anahtarsız dizilerle taşınır;
// lobi verisinde zaten olan alanlar ve isimler alıcı tarafında yeniden kurulur.
function packState(state){
  if(!state)return state;const out={};
  for(const [key,value] of Object.entries(state)){if(["introStories","players","ball",...FROM_LOBBY].includes(key))continue;out[key]=Array.isArray(value)?value.map(round):round(value);}
  out.players=(state.players||[]).map((p)=>PLAYER_KEYS.map((k)=>round(p[k])??null));
  out.ball=state.ball?BALL_KEYS.map((k)=>round(state.ball[k])??null):null;
  return out;
}
function unpackState(packed,lobby){
  if(!packed)return packed;const out=copy(packed);const roster=engine.ROSTER||[];
  for(const key of FROM_LOBBY)if(lobby&&lobby[key]!==undefined)out[key]=copy(lobby[key]);
  out.players=(packed.players||[]).map((row)=>{const p={};PLAYER_KEYS.forEach((k,i)=>{if(row[i]!==null)p[k]=row[i];});p.team=p.side<2?0:1;p.name=roster[p.character]?.name||"";const member=lobby?.members?.find((m)=>m.slot===p.side);p.human=!!member;p.playerName=member?member.name:"BİLGİSAYAR";return p;});
  if(packed.ball){const b={};BALL_KEYS.forEach((k,i)=>{if(packed.ball[i]!==null)b[k]=packed.ball[i];});out.ball=b;}
  out.introStories=[0,1,2,3].map((slot)=>{const player=out.players.find((p)=>p.side===slot);const ch=player?.character;return ch==null||!roster[ch]?"":roster[ch].stories[out.storyIndices?.[slot]||0]||"";});
  return out;
}
// Başka bir tarayıcıdan gelen veri sayfaya HTML olarak da yazıldığı için
// metinlerdeki işaretleme karakterleri ayıklanır (sunucunun clean() kuralının genişletilmişi).
function clean(value,depth=0){if(depth>8)return null;if(typeof value==="string")return value.replace(/[<>"`]/g,"").slice(0,400);if(Array.isArray(value))return value.slice(0,64).map((v)=>clean(v,depth+1));if(value&&typeof value==="object"){const out={};for(const [k,v] of Object.entries(value).slice(0,80))out[k]=clean(v,depth+1);return out;}return value;}
const json=(value)=>new TextEncoder().encode(JSON.stringify(value)).length;
const LIMIT=3600;

// ---------- Claude "room" kanalı ----------
let room=null,roomReady=false;const roomWaiters=[];
const whenRoom=(ms=8000)=>roomReady?Promise.resolve(room):new Promise((resolve)=>{roomWaiters.push(resolve);setTimeout(()=>resolve(room),ms);});
try{
  const use=window.claude?.use;
  if(use)use("room").then((r)=>{room=r;roomReady=true;roomWaiters.splice(0).forEach((fn)=>fn(room));if(!room)return;room.onPeers(onPeers,()=>{});},()=>{roomReady=true;roomWaiters.splice(0).forEach((fn)=>fn(null));});
  else{roomReady=true;}
}catch{roomReady=true;}
const myPeer=()=>{const me=room?.peers().find((p)=>p.sameTab);return me?.peer||null;};
const livePeers=()=>room?room.peers().filter((p)=>!p.sameTab&&p.kind==="viewer"):[];

// ---------- İstemci soketi (client.js bunu kullanır) ----------
const listeners=new Map();
const fire=(event,data)=>{for(const fn of listeners.get(event)||[])try{fn(data);}catch(error){console.error(event,error);}};
const localSink={
  direct:(_socket,event,data)=>{const d=copy(data);later(()=>fire(event,d));},
  broadcast:(_code,_members,event,data)=>{const d=copy(data);later(()=>fire(event,d));},
};
const hostSink={
  direct:(socket,event,data)=>host.push(event,data,socket.id),
  broadcast:(_code,members,event,data)=>host.push(event,data,members.length===host.remotes.size?null:members.map((s)=>s.id)),
};
const localSocket=serverIO.connect("L"+Math.random().toString(36).slice(2,10),localSink);

// ---------- Saha sahibi (sunucu rolü) ----------
const host={
  code:null,quick:false,remotes:new Map(),events:[],seq:0,stateSeq:0,acks:new Map(),state:null,lobby:null,dirty:false,
  start(code,quick){this.stop();this.code=code;this.quick=!!quick;this.flushSoon();},
  stop(){for(const [,remote] of this.remotes)remote.socket.disconnect();this.remotes.clear();this.code=null;this.events=[];this.acks.clear();this.state=null;this.lobby=null;room?.presence({hb:null}).catch(()=>{});},
  push(event,data,to){
    if(!this.code)return;
    if(event==="state"){this.state=packState(data);this.stateSeq++;}
    else if(event==="lobby"){this.lobby=copy(data);}
    else{const item={s:++this.seq,e:event};if(event==="matchStarted"){this.state=packState(data);this.stateSeq++;}else if(data!==undefined)item.d=copy(data);if(to)item.t=to;this.events.push(item);if(this.events.length>40)this.events.shift();}
    this.flushSoon();
  },
  ack(peer,seq,result){const list=this.acks.get(peer)||[];const res=copy(result)||{};delete res.room;delete res.state;list.push([seq,res]);if(list.length>4)list.shift();this.acks.set(peer,list);this.flushSoon();},
  flushSoon(){if(this.dirty)return;this.dirty=true;setTimeout(()=>{this.dirty=false;this.flush();},0);},
  flush(){
    if(!room||!this.code)return;
    const open=this.quick&&this.lobby&&this.lobby.phase==="lobby"&&this.lobby.members.length===1;
    const ak={};for(const [peer,list] of this.acks)if(this.remotes.has(peer))ak[peer]=list;
    const hb={c:this.code,q:open?1:0,k:this.stateSeq,lb:this.lobby,st:this.state,ev:this.events.slice(-16),ak};
    while(json(hb)>LIMIT&&hb.ev.length)hb.ev.shift();
        room.presence({hb}).catch(()=>{});
  },
  hear(peer){
    const p=peer.presence?.hc;
    if(!p||p.to!==this.code){if(this.remotes.has(peer.peer))this.drop(peer.peer);return;}
    let remote=this.remotes.get(peer.peer);
    if(!remote){remote={socket:serverIO.connect(peer.peer,hostSink),last:0,input:null};this.remotes.set(peer.peer,remote);}
    for(const [seq,event,data] of p.cq||[]){if(seq<=remote.last)continue;remote.last=seq;remote.socket.incoming(event,data,(result)=>this.ack(peer.peer,seq,result));}
    const input=JSON.stringify(p.in||{});if(input!==remote.input){remote.input=input;remote.socket.incoming("input",p.in||{});}
  },
  drop(peerId){const remote=this.remotes.get(peerId);if(!remote)return;this.remotes.delete(peerId);this.acks.delete(peerId);remote.socket.disconnect();},
};

// ---------- Uzak saha (istemci rolü) ----------
const remote={
  code:null,peer:null,cq:[],seq:0,pending:new Map(),lastEvent:0,lastLobby:"",lastState:null,input:{},primed:false,
  start(code,peer){this.code=code;this.peer=peer;this.cq=[];this.pending.clear();this.lastEvent=Infinity;this.lastLobby="";this.lastState=null;this.input={};this.primed=false;this.publish();},
  stop(){this.code=null;this.peer=null;this.pending.clear();room?.presence({hc:null}).catch(()=>{});},
  send(event,data,reply){const seq=++this.seq;this.cq.push([seq,event,data??{}]);if(this.cq.length>8)this.cq.shift();if(reply)this.pending.set(seq,reply);this.publish();},
  setInput(input){const next={left:!!input.left,right:!!input.right,jump:!!input.jump,down:!!input.down};if(JSON.stringify(next)===JSON.stringify(this.input))return;this.input=next;this.publish();},
  publish(){if(!room||!this.code)return;room.presence({hc:{to:this.code,cq:this.cq,in:this.input}}).catch(()=>{});},
  hear(hostPeer){
    const hb=clean(hostPeer.presence?.hb);if(!hb||hb.c!==this.code)return;
    const me=myPeer();
    const lb=hb.lb?JSON.stringify(hb.lb):"";
    for(const [seq,res] of hb.ak?.[me]||[]){const fn=this.pending.get(seq);if(fn){this.pending.delete(seq);const out={...res};if(hb.lb)out.room=copy(hb.lb);later(()=>fn(out));}}
    if(lb&&lb!==this.lastLobby){this.lastLobby=lb;const d=copy(hb.lb);later(()=>fire("lobby",d));}
    // Durum, olaylardan önce işlenir: "introEnded" gibi bir olayın ardından eski bir
    // tanıtım durumu gelip ekranı geri açmasın.
    if(hb.st&&hb.k!==this.lastState&&["intro","playing","goalPause","matchOver"].includes(hb.st.phase)){this.lastState=hb.k;const d=unpackState(hb.st,hb.lb);later(()=>fire("state",d));}
    const events=hb.ev||[];
    if(!this.primed){this.primed=true;this.lastEvent=events.length?events[events.length-1].s:0;}
    for(const item of events){if(item.s<=this.lastEvent)continue;this.lastEvent=item.s;if(item.t&&!item.t.includes(me))continue;const d=item.e==="matchStarted"?unpackState(hb.st,hb.lb):copy(item.d);later(()=>fire(item.e,d));}
  },
};

function onPeers(change){
  for(const peer of [...change.joined,...change.updated]){if(peer.sameTab)continue;
    if(host.code)host.hear(peer);
    if(remote.code&&peer.peer===remote.peer){if(peer.presence?.hb?.c===remote.code)remote.hear(peer);else{remote.stop();later(()=>{fire("disconnect");hostLost();});}}
  }
  for(const peer of change.left){
    if(host.remotes.has(peer.peer))host.drop(peer.peer);
    if(remote.code&&peer.peer===remote.peer){remote.stop();later(()=>{fire("disconnect");hostLost();});}
  }
}
function hostLost(){try{localStorage.removeItem("head-ball-session");}catch{}if(typeof window.quitToMenu==="function"){try{window.quitToMenu();}catch{}}const t=document.getElementById("toast");if(t){t.textContent="Saha sahibi ayrıldı; maç kapandı.";t.classList.add("show");setTimeout(()=>t.classList.remove("show"),3200);}document.getElementById("connectionStatus")?.classList.remove("show");}

const findHost=(predicate)=>livePeers().find((p)=>p.presence?.hb&&predicate(p.presence.hb));
const normalCode=(code)=>String(code||"").toUpperCase().replace(/[^A-Z0-9]/g,"");
const offline=(reply,text)=>later(()=>reply?.({ok:false,error:text}));
const NO_ROOM="Online oyun bu görünümde açılamıyor. Arkadaşların sayfayı Claude'a giriş yapmış hâlde ve davetle açmalı.";

function leaveCurrent(){
  if(remote.code){remote.send("leaveRoom",{});const peer=remote.peer;setTimeout(()=>{if(remote.peer===peer)remote.stop();},400);remote.code=null;}
  if(host.code)host.stop();
}
function hostAfter(reply,quick){return(result)=>{if(result?.ok&&result.room?.code)host.start(result.room.code,quick);reply?.(result);};}

const socket={
  get id(){return remote.code?myPeer():localSocket.id;},
  get connected(){return true;},
  on(event,fn){if(!listeners.has(event))listeners.set(event,new Set());listeners.get(event).add(fn);return this;},
  off(event,fn){listeners.get(event)?.delete(fn);return this;},
  emit(event,data,reply){
    switch(event){
      case "createSolo":leaveCurrent();localSocket.incoming(event,data,reply);return this;
      case "createRoom":
        leaveCurrent();whenRoom().then((r)=>{if(!r)return offline(reply,NO_ROOM);localSocket.incoming(event,data,hostAfter(reply,false));});return this;
      case "quickMatch":
        leaveCurrent();whenRoom().then((r)=>{if(!r)return offline(reply,NO_ROOM);const found=findHost((hb)=>hb.q);if(found){localSocket.incoming("leaveRoom",{},()=>{});remote.start(found.presence.hb.c,found.peer);remote.send("quickMatch",data,reply);}else localSocket.incoming(event,data,hostAfter(reply,true));});return this;
      case "joinRoom":{
        const code=normalCode(data?.code);leaveCurrent();
        whenRoom().then((r)=>{if(!r)return offline(reply,NO_ROOM);const found=findHost((hb)=>hb.c===code);if(!found)return offline(reply,"Saha bulunamadı. Kodu kontrol et; saha sahibinin sayfası açık olmalı.");localSocket.incoming("leaveRoom",{},()=>{});remote.start(code,found.peer);remote.send("joinRoom",{...data,code},reply);});return this;}
      case "leaveRoom":
        if(remote.code){leaveCurrent();later(()=>reply?.({ok:true}));}else{host.stop();localSocket.incoming(event,data,reply);}return this;
      case "resumeSession":localSocket.incoming(event,data,reply);return this;
      case "input":if(remote.code)remote.setInput(data||{});else localSocket.incoming(event,data);return this;
      default:
        if(remote.code)remote.send(event,data,reply);
        else localSocket.incoming(event,data,reply);
        return this;
    }
  },
};
window.io=()=>{later(()=>fire("connect"));return socket;};
window.__HB_NET__={host,remote,engine,get room(){return room;}};
})();
