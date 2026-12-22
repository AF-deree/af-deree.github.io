/* The Daily Dividend: the Society's games page (dereeafsociety.com/#play).
   index.html loads this file only when #play opens. Routes:
     #play · #play/guess · /connections · /grid · /higher · /termle · /call · /bell · /past · /board · /join · /rules
     #play/<date> and #play/<date>/<game>   a past day, for practice: never saved, never counted

   Each day is one file, data/games/p/<date>.json, written by tools/games.py. Nothing here needs editing from day to day.
   Safety: text from data files only ever goes in as text (h() uses append), never as HTML.
   Privacy: results live in this browser's localStorage ("af-play"). No cookies. Only players who join the leaderboard send anything:
   their moves go to the Society's Google Apps Script ("board" in data/games/config.json), which works out the score itself.
   While "board" is empty, everything about the leaderboard is hidden.
   Every move is saved in D.g, so a server can replay a day and work out the score itself. */
(function(){
"use strict";
const SITE="https://dereeafsociety.com/", DIR="data/games/", $=s=>document.querySelector(s);
const NAMES=["Guess the Company","Connections","Finance Grid","Higher or Lower","Termle"], CODE=["GTC","CNX","GRD","HLO","TRM"], SLUG=["guess","connections","grid","higher","termle"], MAX=[10,16,12,10,10], EMO=["🟨","🟥","🟦","🟩","🟪"], HEX=["#FFD21F","#E5352B","#1454C8","#12A150","#6E44E6"];
const DO=["Eight guesses · 1 point less per extra guess","Four groups of four · 4 points less per mistake","Nine cells · 1 point each, 3 more for all nine","1 point per right call, up to 10","Six tries · 2 points less per extra try"];
const CC={US:"USA",CH:"Switzerland",GB:"UK",IT:"Italy",IE:"Ireland",BE:"Belgium",CY:"Cyprus",FR:"France",FI:"Finland",NL:"Netherlands",GR:"Greece",DE:"Germany",ES:"Spain",LU:"Luxembourg"};
const SEC={Financials:["Financials","Banks, insurers, funds"],"Technology and media":["Tech","Software, chips, media"],Healthcare:["Health","Pharma, devices"],Consumer:["Consumer","Food, retail, luxury, travel"],Industry:["Industry","Cars, planes, building"],Energy:["Energy","Oil, gas, utilities"]};
let S=null,T=null,CFG={},LB="",CO=null,BY=null,GRP={},WL=null,P=null,D=null,COLS=null,cur=null,past=null,fx=null,tick=null,token=0,mounted="";

/* ---------- helpers ---------- */
const get=(u,t)=>fetch(u,{cache:"no-cache"}).then(r=>{if(!r.ok)throw new Error(u);return t?r.text():r.json()});
const unveil=d=>JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(d),c=>c.charCodeAt(0))));
const athens=()=>new Date().toLocaleDateString("en-CA",{timeZone:"Europe/Athens"});
const isDate=s=>/^\d{4}-\d\d-\d\d$/.test(s||""), addDays=(d,k)=>{const x=new Date(d+"T12:00:00Z");x.setUTCDate(x.getUTCDate()+k);return x.toISOString().slice(0,10)};
const nice=(d,o)=>new Date(d+"T12:00:00Z").toLocaleDateString("en-GB",{timeZone:"UTC",...(o||{weekday:"long",day:"numeric",month:"long"})});
const shuf=a=>{a=[...a];for(let i=a.length;i>1;){const j=Math.floor(Math.random()*i--);[a[i],a[j]]=[a[j],a[i]]}return a};
const sg=n=>(n<0?"−":"+")+Math.abs(n), still=matchMedia("(prefers-reduced-motion:reduce)").matches, cc=c=>CO.cities[c.h][0];
const say=t=>{const e=$("#ddSay");if(e)e.textContent=t};
const count=ev=>{if(!T||T.preview||past)return;try{window.afCount&&window.afCount("games: "+ev,true)}catch(e){}};
/* h("div.box",{id:"x",on:clickHandler},"text",child): classes get the d- prefix, text always goes in as text */
function h(tag,at,...kids){const [t,...c]=tag.split("."), svg=/^(svg|polyline|line|circle)$/.test(t), e=svg?document.createElementNS("http://www.w3.org/2000/svg",t):document.createElement(t||"div");
  if(c.length)e.setAttribute("class",c.map(x=>"d-"+x).join(" "));for(const k in at||{}){if(k==="on")e.addEventListener("click",at.on);else if(at[k]!=null&&at[k]!==false)e.setAttribute(k,at[k]===true?"":at[k])}
  e.append(...kids.flat(9).filter(k=>k!=null&&k!==false));return e}
const toast=t=>{document.querySelectorAll(".d-toast").forEach(x=>x.remove());const e=h("div.toast",null,t);($(".d-wrap")||document.body).append(e);say(t);setTimeout(()=>e.remove(),1800)};

/* ---------- saved on this phone ---------- */
let mem={v:2,days:{}};
function read(){try{const s=JSON.parse(localStorage.getItem("af-play")||"null");if(s&&s.v===2&&s.days)mem=s}catch(e){}}
function write(){try{localStorage.setItem("af-play",JSON.stringify(mem))}catch(e){}}
const blank=()=>({call:null,draft:35,pts:{},order:[],land:null,fin:[],g:[{q:[]},{t:null,on:[],tries:[],done:[],miss:0},{c:Array(9).fill(null),sel:0},{i:0,ok:0,log:[]},{q:[],cur:""}]});
function save(){if(past||!cur||T.preview)return;mem.days[cur]=D;write()}
/* days that are over keep only their score, so the store stays small */
function tidy(){for(const d in mem.days){const x=mem.days[d];if(d<T.date&&x.g){if(x.order&&x.order.length)mem.days[d]={call:x.call,pts:x.pts,order:x.order};else delete mem.days[d]}}}
const played=d=>{const x=mem.days[d];return !!(x&&x.order&&x.order.length)};
function streak(){if(!T||T.preview)return 0;let d=T.date,n=0;if(!played(d))d=addDays(d,-1);while(played(d)){n++;d=addDays(d,-1)}return n}

/* ---------- leaderboard: sending moves ---------- */
const lbOn=()=>!!LB&&!!T;   // joining opens before launch; scores are only sent once the games are live
const moves=g=>{const x=D.g[g];return g===0?[...x.q]:g===1?x.tries.map(t=>[...t]):g===2?x.c.map(c=>c?c.id:null):g===3?[...x.log]:[...x.q]};
/* plain text on purpose: the browser then sends it straight away, without asking Google for permission first */
const ask=b=>fetch(LB,{method:"POST",headers:{"Content-Type":"text/plain;charset=utf-8"},body:JSON.stringify(b)}).then(r=>r.json());
/* moves wait in mem.q until they arrive, so a lost connection doesn't lose a score */
function send(x){if(!lbOn()||T.preview||past||!mem.me)return;mem.q=[...(mem.q||[]),x].slice(-40);write();flush()}
let busy=false;
async function flush(){if(busy||!lbOn()||T.preview||!mem.me)return;busy=true;
  try{while((mem.q||[]).length&&mem.me){const r=await ask({...mem.q[0],token:mem.me.token});if(r.ok||["late","bad","moves"].includes(r.e)){mem.q=mem.q.slice(1);boards={};write()}else{if(r.e==="login"){mem.me=null;write()}break}}}catch(e){}busy=false}
let boards={},period="month";

/* ---------- sound (made in the browser, no files) ---------- */
let AC,OUT;
function ac(){if(mem.mute)return null;try{if(!AC){try{navigator.audioSession.type="playback"}catch{}AC=new (window.AudioContext||window.webkitAudioContext)();OUT=AC.createDynamicsCompressor();const g=AC.createGain();g.gain.value=1.5;OUT.connect(g).connect(AC.destination)}if(AC.state!=="running")AC.resume();return AC}catch{return null}}
function tone(f,t=0,d=.15,v=.35,type="triangle",to){const a=ac();if(!a)return;const o=a.createOscillator(),g=a.createGain(),s=a.currentTime+t;o.type=type;o.frequency.setValueAtTime(f,s);if(to)o.frequency.exponentialRampToValueAtTime(to,s+d);g.gain.setValueAtTime(v,s);g.gain.exponentialRampToValueAtTime(.001,s+d);o.connect(g).connect(OUT);o.start(s);o.stop(s+d)}
function noise(t=0,d=.04,v=.3,f=2500){const a=ac();if(!a)return;const n=a.sampleRate*d|0,b=a.createBuffer(1,n,a.sampleRate),x=b.getChannelData(0);for(let i=0;i<n;i++)x[i]=(Math.random()*2-1)*(1-i/n);const s=a.createBufferSource(),l=a.createBiquadFilter(),g=a.createGain();l.type="bandpass";l.frequency.value=f;g.gain.value=v;s.buffer=b;s.connect(l).connect(g).connect(OUT);s.start(a.currentTime+t)}
const SND={tap(){noise(0,.03,.5,1800)},print(){for(let i=0;i<9;i++)noise(i*.075,.035,.7,3200)},good(){tone(660,0,.12);tone(990,.09,.2)},bad(){tone(220,0,.25,.4,"square",120)},string(n){tone(300+n*90,0,.22,.35)},land(){tone(150,.46,.28,.9,"sine",45);noise(.46,.07,.9,500)},win(){[523,659,784,1047].forEach((f,i)=>tone(f,i*.09,.28))},bell(){for(let k=0;k<3;k++)[880,1320,2217,2960].forEach((f,i)=>tone(f,k*.42,.9,.28/(i+1),"sine"))},stamp(){noise(.95,.09,1,300);tone(110,.95,.15,.8,"sine",50)}};

/* ---------- state ---------- */
const total=()=>D.order.reduce((s,g)=>s+D.pts[g],0);
const base=()=>"#play"+(past?"/"+past:"");
function go(s){const u=base()+(s==="home"?"":"/"+(typeof s==="number"?SLUG[s]:s));if(location.hash===u)show();else location.hash=u}
function finish(g,p){document.querySelectorAll(".d-toast").forEach(x=>x.remove());D.pts[g]=p;D.order.push(g);D.fin[g]=true;p>0?SND.win():SND.bad();say(`${NAMES[g]} finished, ${p} points`);count(SLUG[g]+(p>0?" won":" lost"));if(D.order.length===5)count("all five played");send({a:"game",d:cur,g,m:moves(g)})}
/* ---------- laptops: from 960 px wide, screens use two columns ---------- */
const WQ=matchMedia("(min-width:960px)"),wide=()=>WQ.matches;
/* two(left,right,phone): two columns on a laptop, one column in "phone" order on a phone */
const two=(l,r,phone)=>wide()?h("div.two",null,h("div.l",null,l),h("div.r",null,r)):(phone||[...l,...r]);
/* ---------- candle ---------- */
function candle(u,o={}){const pos=D.order.filter(g=>D.pts[g]>0), neg=D.order.filter(g=>D.pts[g]<=0), P=pos.reduce((s,g)=>s+D.pts[g],0), N=-neg.reduce((s,g)=>s+D.pts[g],0);
  const left=[0,1,2,3,4].filter(g=>!D.order.includes(g));
  return h("div.candle"+(o.mid?".mid":""),{role:"img","aria-label":`Today's candle, ${total()} points`},h("div.wick"),
    o.ghosts&&left.map(()=>h("div.ghost")),
    h("div",{style:"position:relative"},[...pos].reverse().map(g=>h("div.blk"+(o.land===g?".drop":""),{style:`height:${D.pts[g]*u}px;background:var(--p${g})`})),
    N>0&&h("div.cut"+(neg.includes(o.land)?".drop":""),{style:P?`height:${Math.min(N,P)*u}px`:`position:relative;height:${N*u}px`})))}
function hero(){const u=wide()?5.4:3.6,base=18,t=total(),land=D.land;D.land=null;
  let y=base,last=-99;const tags=[];D.order.filter(g=>D.pts[g]>0).forEach(g=>{const H=D.pts[g]*u;let m=y+H/2-10;m=Math.max(m,last+22);last=m;tags.push(h("span.tg",{style:`bottom:${m}px`},`${CODE[g]} ${sg(D.pts[g])}`));y+=H});
  D.order.filter(g=>D.pts[g]<=0).forEach(g=>{last=Math.max(last+22,base);tags.push(h("span.tg.neg",{style:`bottom:${last}px`},`${CODE[g]} ${sg(D.pts[g])}`))});
  const num=h("div.num.x",{style:`color:${t<0?"var(--rd)":"var(--gn)"}`},sg(t));
  if(land!=null){SND.land();if(!still){const from=t-D.pts[land],t0=performance.now()+460;num.textContent=sg(from);const tick=k=>{if(!num.isConnected)return;const q=Math.min(1,Math.max(0,(k-t0)/500));num.textContent=sg(Math.round(from+(t-from)*q));if(q<1)requestAnimationFrame(tick)};requestAnimationFrame(tick);setTimeout(()=>{num.textContent=sg(t)},1100)}}
  return h("section.hero.box"+(land!=null?".shake":""),null,h("div",{style:"position:absolute;left:16px;top:16px"},h("div.lab",null,past?"The candle for this day":"Today's candle"),num,h("div",{style:"font-size:14px;width:150px"},`${D.order.length} of 5 blocks in`)),
    D.call!=null&&h("div.line",{style:`bottom:${base+D.call*u}px`},h("span.x",null,`CALL ${D.call}`)),candle(u,{ghosts:true,land}),tags)}

const em=g=>h("span.em",{style:`background:var(--p${g})`,"aria-hidden":"true"},h("i",null,CODE[g]));
/* the last 28 days, one spoke each, coloured by game */
function ring(size,theirs){const C=size/2,R=size*.2,end=past?athens():T.date||athens(),days=[...Array(28)].map((_,i)=>{const d=addDays(end,i-27);if(theirs){const k=theirs.find(z=>z[0]===d);return k?k.slice(1,6).map(v=>Math.max(0,+v||0)):[0,0,0,0,0]}const x=!past&&d===cur?D:T.preview&&i===27?D:mem.days[d];return [0,1,2,3,4].map(g=>Math.max(0,x&&x.pts&&x.pts[g]||0))}),mx=Math.max(30,...days.map(d=>d.reduce((a,b)=>a+b,0))),k=(size*.48-R)/mx,o=[];
  days.forEach((d,i)=>{const a=-Math.PI/2+i*2*Math.PI/28,x=Math.cos(a),y=Math.sin(a);let r=R;if(!d.some(Boolean))o.push(h("circle",{cx:C+(R+4)*x,cy:C+(R+4)*y,r:size*.012,fill:"#98A0A6"}));d.forEach((v,g)=>{if(v<=0)return;const z=r+v*k;o.push(h("line",{x1:C+r*x,y1:C+r*y,x2:C+z*x,y2:C+z*y,stroke:HEX[g],"stroke-width":i===27?size*.07:size*.045}));r=z})});
  return h("svg",{width:size,height:size,viewBox:`0 0 ${size} ${size}`,role:"img","aria-label":(theirs?"This player's ring":"Your ring")+": one spoke for each of the last 28 days"},o,h("circle",{cx:C,cy:C,r:R-size*.02,fill:"#fff",stroke:"#0F151A","stroke-width":size*.018}))}
const tomorrow=()=>{const p=new Intl.DateTimeFormat("en-GB",{timeZone:"Europe/Athens",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).formatToParts(new Date()),v=k=>+p.find(x=>x.type===k).value,m=1440-v("hour")*60-v("minute");return T.date&&T.date!==athens()?"Today's games are on their way. Try again in a few minutes.":`New games at midnight, in ${Math.floor(m/60)} h ${m%60} min.`};

/* ---------- screens ---------- */
const V={};
V.home=()=>{const left=[0,1,2,3,4].filter(g=>!D.order.includes(g)),all=!left.length,s=streak();
  const btn=D.call==null?h("button.btn.yl",{on(){SND.tap();go("call")}},"Call your close"):all?h("button.btn.bl",{on(){go("bell")}},D.rung?"See today's close":"Ring the closing bell"):null;
  return [h("header.top",null,h("b.x",null,"THE DAILY DIVIDEND"),h("span.pill.x",null,T.preview?"PREVIEW":past?"PAST DAY":s?s+(s===1?" DAY":" DAYS"):"DAY "+T.n)),
    T.preview?h("p.note",null,"Preview with test puzzles. Scores start counting on launch day."):past?h("p.note",null,nice(past)+". For practice: it doesn't count. ",h("a",{href:"#play"},"Play today")):null,two([hero(),
    btn&&h("div.row",{style:"margin:20px 16px 8px"},btn),
    D.call==null&&h("p.hint",{style:"padding-top:6px"},"Guess your score for today first. Then play the five games to hit it."),
    all&&D.rung&&!past&&h("p.hint",{style:"padding-top:6px"},tomorrow())],[
    h("div",{style:"margin-top:10px;display:grid"},[...left,...D.order].map(g=>{const done=D.order.includes(g);return h("button.game",{on(){SND.tap();go(D.call==null?"call":g)}},em(g),h("span",{style:"flex:1"},h("b.x",null,NAMES[g]),h("small",null,done?"Played · look back":DO[g])),done?h("b.x",null,sg(D.pts[g])):h("span.go.x",null,"PLAY"))})),
    !past&&h("div.ringrow.box",null,ring(74),h("div",null,h("b.x",{style:"font-size:16px"},"Your ring"),h("p",{style:"font-size:13px"},"Your last 28 days. The more you score, the longer the spoke."))),
    lbOn()&&!past&&h("button.game.lbrow.box",{on(){SND.tap();go("board")}},h("span.cup",{"aria-hidden":"true"},"1"),h("span",{style:"flex:1"},h("b.x",null,"Leaderboard"),h("small",null,mem.me?"Playing as "+mem.me.nick:"Join with a nickname and win a prize")),h("span.go.x",null,"OPEN"))]),
    h("div.foot",null,!all&&D.order.length>0&&h("p",{style:"margin-bottom:12px"},h("button",{style:"width:100%",on(){go("bell")}},"Close the day now with "+D.order.length+(D.order.length>1?" blocks":" block"))),
      h("div.row",null,h("button",{style:"flex:1","aria-pressed":String(!mem.mute),on(){mem.mute=!mem.mute;write();draw();SND.good()}},mem.mute?"Sound: off":"Sound: on"),h("button",{style:"flex:1","aria-pressed":String(!!mem.hc),on(){mem.hc=!mem.hc;write();draw()}},mem.hc?"High contrast: on":"High contrast: off")),
      h("div.links",null,h("button",{on:howTo},"How scoring works"),T.days.length>1&&h("a",{href:"#play/past"},"Past days"),lbOn()&&h("a",{href:"#play/rules"},"Prize and rules"),h("button",{on:report},"Report a mistake")),
      h("p",{style:"margin-top:8px;font-weight:500"},(mem.me&&lbOn()?"Your moves go to the leaderboard. No cookies.":"Your results stay on this device: no account, no cookies.")+" For learning, not investment advice. By the Accounting & Finance Society, Deree."))]};
V.past=()=>[h("header.top",null,h("a.back.x",{href:"#play",style:"text-decoration:none;display:inline-flex;align-items:center"},"‹ Home"),h("b.x",null,"PAST DAYS")),h("p.hint",null,"Any day you missed, for practice. It doesn't change your streak or your ring."),
  h("div.past",null,T.days.filter(x=>x[1]!==T.date).reverse().slice(0,120).map(([n,d])=>h("a",{href:"#play/"+d},h("span",null,nice(d)),h("b.x",null,played(d)?sg(mem.days[d].order.reduce((s,g)=>s+mem.days[d].pts[g],0)):"Play"))))];
V.call=()=>{const set=v=>{D.draft=Math.max(0,Math.min(58,v));SND.tap();save();draw()};
  return [h("header.top",null,h("button.back.x",{on(){go("home")}},"‹ Back"),h("b.x",null,"BEFORE THE BELL")),h("section.call",null,h("h1.x",{style:"font-size:38px"},"Call your close"),h("p",{style:"font-size:17px"},"How many points will you make today? Five games, 58 at most. Play all five, finish within 3 points of your call, and you win 5 more."),
    h("div.row",{style:"margin:auto 0"},h("button.btn.step",{"aria-label":"One less",on(){set(D.draft-1)}},"−"),h("div.n.x",{"aria-live":"polite"},String(D.draft)),h("button.btn.step",{"aria-label":"One more",on(){set(D.draft+1)}},"+")),
    h("div.row",null,[["Careful",25],["Steady",35],["Bold",48]].map(([t,v])=>h("button.chip",{"aria-pressed":String(D.draft===v),on(){set(v)}},t+" "+v))),
    h("button.btn.ink",{style:"flex:none",on(){D.call=D.draft;SND.stamp();SND.good();count("called their close");send({a:"call",d:cur,call:D.call});save();go("home")}},"Lock it in"))]};
const head=(g,r,sub)=>[h("header.top",null,h("button.back.x",{on(){SND.tap();go("home")}},"‹ Home"),h("span.pill.x",null,r)),h("section.head",{style:`background:var(--p${g})`},h("div.box",null,em(g),h("span",{style:"flex:1"},h("h1.x",null,NAMES[g]),h("small",null,sub))))];
const endDock=(g,t)=>{const seen=D.landed&&D.landed.includes(g);return h("div.dock.pop",null,h("div.end",null,em(g),h("div",{style:"flex:1"},h("b.x",{style:"font-size:18px"},t),h("div",{style:"font-size:14px"},seen?"In today's candle.":D.pts[g]>0?"Your block is ready.":"This one cuts your candle.")),h("div.pts.x",{style:`color:${D.pts[g]>0?"var(--gn)":"var(--rd)"}`},sg(D.pts[g]))),h("div.row",null,h("button.btn"+(seen?"":".yl"),{on(){if(!seen){D.land=g;D.landed=[...(D.landed||[]),g];save()}go("home")}},seen?"Back to the candle":D.pts[g]>0?"Drop it in the candle":"See the candle")))};
const norm=s=>s.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]/g,"");
function chooser(cls,label,used,cb,max=3){const box=h("div.sug"),inp=h("input",{type:"text",id:"ddGuess",autocomplete:"off",autocapitalize:"words",spellcheck:"false",placeholder:"Type a company","aria-label":"Type a company"});let L=[];
  const upd=()=>{const q=norm(inp.value);L=q?CO.companies.map(c=>{const k=[c.n,...c.a].map(norm);return [k.some(x=>x.startsWith(q))?0:k.some(x=>x.includes(q))?1:9,c]}).filter(x=>x[0]<9).sort((a,b)=>a[0]-b[0]||a[1].n.localeCompare(b[1].n)).slice(0,max).map(x=>x[1]):[];
    box.replaceChildren(...(q&&!L.length?[h("p",{style:"font-size:14px"},`Not in our list of ${CO.companies.length} companies. Try another.`)]:L.map(c=>h("button",{type:"button",on(){send(c)}},c.n,h("small",null,used.includes(c.id)?"already used":`${CC[cc(c)]} · ${c.s}`)))))};
  const send=c=>{if(!c)return toast("Pick a company from the list");if(used.includes(c.id))return toast("Already used");cb(c)};
  inp.addEventListener("input",upd);inp.addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();send(L[0])}});
  return h("div.dock",null,box,h("div.inp.box",null,inp,h("button.x."+cls,{on(){send(L[0])}},label)))}
/* Guess the Company */
const km=(a,b)=>{const [,p,q]=CO.cities[a],[,r,s]=CO.cities[b],R=Math.PI/180;return 12742*Math.asin(Math.sqrt(Math.sin((r-p)*R/2)**2+Math.cos(p*R)*Math.cos(r*R)*Math.sin((s-q)*R/2)**2))};
function facts(c,a){const eu=x=>cc(x)==="US",ar=(x,y)=>x===y?"":x<y?" ↑":" ↓",band=(x,y)=>x===y?"g":Math.abs(x-y)===1?"y":"";
  return [["Country",CC[cc(c)],cc(c)===cc(a)?"g":eu(c)===eu(a)?"y":""],["HQ",c.h,c.h===a.h?"g":km(c.h,a.h)<100?"y":""],["Sector",c.s,c.s===a.s?"g":GRP[c.s]===GRP[a.s]?"y":""],["Index",c.x,c.x===a.x?"g":CO.indexFamilies.some(f=>f.includes(c.x)&&f.includes(a.x))?"y":""],["Founded",c.f+ar(c.f,a.f),c.f===a.f?"g":Math.abs(c.f-a.f)<=10?"y":""],["Revenue",CO.revBands[c.r]+ar(c.r,a.r),band(c.r,a.r)],["Staff",CO.empBands[c.e]+ar(c.e,a.e),band(c.e,a.e)]]}
V[0]=()=>{const G=D.g[0],a=BY[P.g],won=G.q.includes(a.id);
  return [...head(0,`${G.q.length} / 8`,"Every guess prints its facts"),two([!G.q.length&&h("p.hint",null,"Name the mystery company. Start with any company you know."),
    h("p.hint",{style:"font-size:13px"},"✓ match · ~ close · ✕ no · ↑↓ answer is higher or lower"),
    h("div",{style:"padding:14px 14px 20px"},G.q.map((id,i)=>[id,i]).reverse().map(([id,i])=>{const c=BY[id];return h("article.tape"+(fx==="print"&&i===G.q.length-1?".new":""),{style:`rotate:${[-.8,.6,-.4,.7][i%4]}deg`},h("header",null,h("b.x",null,c.n),h("b.x",null,"GUESS "+(i+1))),h("div.facts",null,facts(c,a).map(([l,t,k])=>h("div.f"+(k?"."+k:""),null,l,h("b",null,t),k==="g"?"✓":k==="y"?"~":"✕"))))}))],[
    D.fin[0]?endDock(0,won?"It's "+a.n+"!":"It was "+a.n):chooser("ink","GUESS",G.q,c=>{G.q.push(c.id);SND.print();fx="print";const w=c.id===a.id;if(w)finish(0,11-G.q.length);else if(G.q.length>7)finish(0,-3);save();draw();scrollTo(0,0);if(!D.fin[0])$("#ddGuess").focus({preventScroll:true})})])]};
/* Connections */
V[1]=()=>{const G=D.g[1],order=G.t||(G.t=shuf(P.c.flatMap(g=>g.tiles))),left=order.filter(t=>!G.done.some(i=>P.c[i].tiles.includes(t)));
  const board=h("div.board",null,left.map((t,i)=>{const L=t.length;return h("button.tile"+(G.on.includes(t)?".on":""),{"data-t":t,"aria-pressed":String(G.on.includes(t)),style:`rotate:${[-1.4,.9,-.5,1.3][i%4]}deg;font-size:${L<6?15:13}px;font-stretch:${L<6?125:L<8?100:L<10?80:66}%`,on(){const k=G.on.indexOf(t);if(k>=0)G.on.splice(k,1);else if(G.on.length<4)G.on.push(t);else return;SND.string(G.on.length);save();draw()}},t)}));
  const lines=()=>{if(!board.isConnected)return;board.querySelector("svg")?.remove();const B=board.getBoundingClientRect();const p=G.on.map(t=>{const r=[...board.children].find(x=>x.dataset.t===t).getBoundingClientRect();return `${r.left+r.width/2-B.left},${r.top-B.top+1}`});if(p.length>1)board.append(h("svg",{"aria-hidden":"true"},h("polyline.string",{points:p.join(" ")})))};requestAnimationFrame(lines);
  const tie=()=>{const key=t=>[...t].sort().join("|");if(G.tries.some(t=>key(t)===key(G.on)))return toast("You've tried that one");G.tries.push([...G.on]);const i=P.c.findIndex(g=>G.on.every(t=>g.tiles.includes(t)));if(i>=0){G.done.push(i);G.on=[];SND.good();fx="g"+i;if(G.done.length===4)finish(1,16-4*G.miss);save();draw()}else{const near=P.c.some(g=>G.on.filter(t=>g.tiles.includes(t)).length===3);G.miss++;SND.bad();if(G.miss>3){G.lost=true;finish(1,-4);save();draw();return}save();draw();$(".d-board").classList.add("d-wob");toast(near?"One away":"Those don't tie together")}};
  const show=G.lost?[...G.done,...[0,1,2,3].filter(i=>!G.done.includes(i))]:G.done;
  return [...head(1,`${G.done.length} / 4`,"Tie the clues that belong together"),...(()=>{const hint=!G.done.length&&!G.lost&&h("p.hint",null,"Pick four tiles that share something, then tie them."),tied=show.map(i=>h("section.tied.box"+(fx==="g"+i?".pop":""),null,h("div",null,h("b.x",null,P.c[i].name),h("span",{style:"font-weight:800"},P.c[i].tiles.join(" · ")),h("br"),h("span",null,P.c[i].explain)))),
    miss=!D.fin[1]&&h("div.row",{style:"margin:18px 16px 20px;font-size:14px;font-weight:800;gap:6px","aria-label":`${G.miss} of 4 mistakes`},"Mistakes",[0,1,2,3].map(k=>h("i.dot"+(k<G.miss?".hit":"")))),
    dock=D.fin[1]?[h("div",{style:"height:20px"}),endDock(1,G.lost?"The string snapped":"All tied up")]:h("div.dock.bare.row",null,h("button.btn",{on(){SND.tap();G.t=shuf(G.t);draw()}},"Shuffle"),h("button.btn.rd",{disabled:G.on.length<4,on:tie},"Tie them"));
    return [D.fin[1]?two(tied.slice(0,2),[tied.slice(2),dock],[tied,dock]):two([!wide()&&hint,board,miss],[hint,tied,dock],[hint,tied,board,miss,dock])]})()]};
/* Finance Grid */
const col=k=>k.startsWith("s:")?[...SEC[k.slice(2)],c=>GRP[c.s]===k.slice(2),`Sector="${SEC[k.slice(2)][0]}"`]:{b1900:["Before 1900","Year founded",c=>c.f<1900,"Founded<1900"],b1950:["Before 1950","Year founded",c=>c.f<1950,"Founded<1950"],a1980:["1980 or later","Year founded",c=>c.f>=1980,"Founded>=1980"],a2000:["2000 or later","Year founded",c=>c.f>=2000,"Founded>=2000"]}[k];
const fits=(c,i)=>cc(c)===P.r.rows[i/3|0]&&COLS[i%3][2](c), famous=i=>CO.companies.filter(c=>fits(c,i)).sort((a,b)=>b.r-a.r);
V[2]=()=>{const G=D.g[2],s=G.sel,used=G.c.filter(Boolean).map(x=>x.id),ok=G.c.filter(x=>x&&x.ok).length,done=D.fin[2],ref=i=>"BCD"[i%3]+(2+(i/3|0));
  const end=()=>{const o=G.c.filter(x=>x&&x.ok).length;finish(2,o?o+(o===9?3:0):-3)};
  return [...head(2,`${G.c.filter(Boolean).length} / 9`,"One company per cell, one try each"),two([h("div.fx",null,h("b",null,ref(s)),h("span",null,`=AND(HQ="${CC[P.r.rows[s/3|0]]}", ${COLS[s%3][3]})`)),
    h("div.sheet.box",null,h("div.r"),"ABCD".split("").map(x=>h("div.r",null,x)),h("div.r",null,"1"),h("div.c"),COLS.map(c=>h("div.c",null,c[0],h("small",{style:"font-weight:600;font-stretch:80%"},c[1]))),
      P.r.rows.map((r,ri)=>[h("div.r",null,String(ri+2)),h("div.c",null,"HQ in "+(/^(US|GB|NL)$/.test(r)?"the ":"")+CC[r]),[0,1,2].map(ci=>{const i=ri*3+ci,x=G.c[i],c=x&&BY[x.id];return h("button.cell"+(x?(x.ok?".full":".bad"):"")+(s===i&&!done?".sel":"")+(fx===i?".pop":""),{"aria-label":`Cell ${ref(i)}, ${x?c.n+(x.ok?", right":", wrong"):"empty"}`,on(){if(!done){G.sel=i;SND.tap();draw();if(!x)$("#ddGuess")?.focus({preventScroll:true})}}},c&&c.n,x&&h("small",null,x.ok?"✓ +1":"✕"),done&&(!x||!x.ok)&&h("small",null,"e.g. "+famous(i).find(f=>!used.includes(f.id))?.n))})])),
    h("p.hint",{style:"padding-bottom:18px;font-size:14px"},done?"Cells you missed show one answer that fits.":G.c[s]?"This cell is used. Pick an empty one.":"Name a company that fits both the row and the column.")],[
    done?endDock(2,ok===9?"Full sheet!":`${ok} of 9 cells`):[G.c[s]?h("div.dock",null,h("div.row",null,h("button.btn",{on(){end();save();draw()}},"Hand in the sheet"))):chooser("bl","ENTER",used,c=>{const good=fits(c,s);G.c[s]={id:c.id,ok:good};fx=s;good?SND.good():SND.bad();say(good?"Right":"Doesn't fit");const nx=[1,2,3,4,5,6,7,8].map(k=>(s+k)%9).find(k=>!G.c[k]);if(nx==null)end();else G.sel=nx;save();draw();if(nx!=null)$("#ddGuess").focus({preventScroll:true});if(!good)toast(c.n+" doesn't fit")},2)]])]};
/* Higher or Lower */
V[3]=()=>{const G=D.g[3],A=BY[P.h[G.i]],B=BY[P.h[G.i+1]],shown=G.r!=null;
  const tap=x=>{if(shown||D.fin[3])return;const right=(x===0?A:B).r===Math.max(A.r,B.r);G.r=right;G.log.push(x);if(right)G.ok++;save();right?SND.good():SND.bad();say(right?"Right":"Wrong");const day=cur,over=!right||G.ok===10;if(over)setTimeout(()=>{if(!D.fin[3]){finish(3,G.ok||-3);save();if(cur===day&&D.scr===3)draw()}},still?0:900);else setTimeout(()=>{if(G.r==null)return;G.i++;G.r=null;save();if(cur===day&&D.scr===3)draw()},1100);draw()};
  const half=(c,x)=>h("button.half",{on(){tap(x)}},h("span.box",null,h("b.x",null,c.n),`${CC[cc(c)]} · ${c.s}`,h("span.val.x",{style:x&&!shown?"color:#7A838A":""},x&&!shown?"€ ? ? ?":CO.revBands[c.r])),shown?h("span.go.x.pop."+(c.r===Math.max(A.r,B.r)?"win":"lose"),null,c.r===Math.max(A.r,B.r)?"▲ Higher":"▼ Lower"):h("span",null,"Pick this if it's bigger"));
  return [...head(3,G.ok+" RIGHT","Which made more revenue?"),h("div.arrows",{"aria-label":G.ok+" right calls"},Array.from({length:10},(_,k)=>k<G.ok?h("i.g"+(shown&&k===G.ok-1?".pop":""),null,"▲"):k===G.ok&&G.r===false?h("i.rd.pop",null,"▼"):h("i.e"))),
    h("div.halves",null,half(A,0),h("span.vs.x",{hidden:D.fin[3]},"VS"),half(B,1)),D.fin[3]&&endDock(3,G.ok===10?"Ten in a row!":`${G.ok} right ${G.ok===1?"call":"calls"}`)]};
/* Termle */
const mark=(q,w)=>{const r=Array(5).fill("n"),c={};[...w].forEach((x,i)=>{if(q[i]===x)r[i]="g";else c[x]=(c[x]||0)+1});[...q].forEach((x,i)=>{if(r[i]!=="g"&&c[x]>0){r[i]="y";c[x]--}});return r};
function key(k){if(D.scr!==4||D.fin[4])return;const G=D.g[4],w=P.t[0];if(k==="⌫"){G.cur=G.cur.slice(0,-1);SND.tap()}else if(k==="ENTER"){if(G.cur.length<5)return toast("Five letters needed");if(WL&&!WL.has(G.cur)&&G.cur!==w){SND.bad();return toast("Not in the word list")}G.q.push(G.cur);const win=G.cur===w;G.cur="";fx="flip";win||SND.good();if(win)finish(4,Math.max(1,12-2*G.q.length));else if(G.q.length>5)finish(4,-3);else for(let i=0;i<5;i++)noise(i*.1,.03,.5,1500)}else if(G.cur.length<5){G.cur+=k;SND.tap()}save();draw()}
V[4]=()=>{const G=D.g[4],[w,def]=P.t,done=D.fin[4],best={};G.q.forEach(q=>mark(q,w).forEach((m,i)=>{const o="nyg";if(best[q[i]]==null||o.indexOf(m)>o.indexOf(best[q[i]]))best[q[i]]=m}));
  const rows=[...G.q,...(done?[]:[G.cur,...Array(Math.max(0,5-G.q.length)).fill("")])];
  return [...head(4,`${G.q.length} / 6`,"An accounting or finance term"),...(()=>{const words=h("div.words",null,rows.map((q,r)=>{const m=r<G.q.length?mark(q,w):null;return h("div.word",null,[0,1,2,3,4].map(i=>h("div.lt.x"+(m?".s."+m[i]:"")+(m&&fx==="flip"&&r===G.q.length-1?".flip":""),{style:m?`animation-delay:${i*.1}s`:""},q[i]||"",m&&h("small",null,m[i]==="g"?"✓":m[i]==="y"?"~":"✕"))))}));
    return done?[two([words],[h("section.card.box.pop",null,h("b.x",null,w),h("p",null,def),h("p",{style:"font-size:13px;color:#4A25B0;font-weight:800"},"The back of the card")),h("div",{style:"height:20px"}),endDock(4,G.q.at(-1)===w?`Solved in ${G.q.length}`:"It was "+w)])]:(kb=>wide()?[two([words],[kb])]:[words,kb])(
    h("div.dock.bare",{style:"padding-inline:8px"},["QWERTYUIOP","ASDFGHJKL","ZXCVBNM"].map((L,i)=>h("div.kb",{style:i===1?"padding:0 5%":""},i===2&&h("button.w",{on(){key("ENTER")}},"ENTER"),[...L].map(k=>h("button"+(best[k]?"."+best[k]:""),{on(){key(k)}},k)),i===2&&h("button.w",{"aria-label":"Delete",on(){key("⌫")}},"⌫")))))})()]};
addEventListener("keydown",e=>{if(!$("#ddApp")||$("dialog[open]")||D?.scr!==4||D.fin[4]||e.ctrlKey||e.metaKey||e.altKey)return;if(e.key==="Enter"){e.preventDefault();key("ENTER")}else if(e.key==="Backspace"){e.preventDefault();key("⌫")}else if(/^[a-z]$/i.test(e.key))key(e.key.toUpperCase())});
/* Closing bell */
function shareText(t,hit){return `The Daily Dividend, ${T.preview?"preview":nice(cur,{day:"numeric",month:"short"})}\nClosed at ${sg(t)}, called ${D.call}${hit?" 🔔 Called it!":""}\n${D.order.map(g=>(D.pts[g]>0?EMO[g]:"🔻")+sg(D.pts[g])).join(" ")}\n${SITE}?src=share-day#play`}
async function share(text){SND.tap();if(matchMedia("(pointer:coarse)").matches&&navigator.share){try{await navigator.share({text});count("shared");return}catch(e){if(e&&e.name==="AbortError")return}}
  try{await navigator.clipboard.writeText(text);toast("Result copied. Paste it anywhere.");count("shared")}catch(e){toast("Couldn't copy. Take a screenshot instead.")}}
V.bell=()=>{const t=total(),d=Math.abs(t-D.call),full=D.order.length===5,hit=full&&d<=3,Z=t+(hit?5:0);if(!D.rung||fx==="ring"){SND.bell();SND.stamp()}if(full&&!D.rung){D.rung=true;save()}
  return [h("header.top",null,h("button.back.x",{on(){go("home")}},full?"‹ Home":"‹ Keep playing"),h("span.pill.x",null,"CLOSED")),h("section.close",null,h("h1.x",{style:"font-size:30px"},"Closing bell"),two([
    h("div.row",{style:"justify-content:space-between;margin-top:10px"},h("div.x",{style:"font-size:min(76px,19vw);letter-spacing:-.05em;flex:none"},sg(Z)),h("div.stamp.x",{style:hit?"color:var(--yl)":""},!full?"SO FAR":hit?"CALLED IT!":d<=8?"SO CLOSE":t>D.call?"BEAT IT":"MISSED")),
    h("div.sum.box",null,h("div",{style:"padding-left:10px"},candle(3,{mid:true})),!past&&h("div",{style:"text-align:center;font-size:13px"},ring(168),h("div",{style:"margin-top:8px"},"Today joins your 28-day ring")))],[
    h("div.bill",null,D.order.map(g=>[h("span",null,NAMES[g]),h("b",null,sg(D.pts[g]))]),h("span",null,`Your call: ${D.call}, ${d===0?"exactly right":d+(d===1?" point":" points")+" away"}`),h("b",null,hit?"+5":"0")),
    h("div.row",null,h("button.btn.yl",{on(){share(shareText(Z,hit))}},"Share result"),h("button.btn",{on(){go("home")}},full?"Done":"Keep playing")),
    lbOn()&&!past&&h("div.row",{style:"margin-top:14px"},h("button.btn",{on(){go(mem.me?"board":"join")}},mem.me?"See the leaderboard":"Put this on the leaderboard")),
    h("p",{style:"margin-top:16px;font-size:14px"},past?"A past day, for practice.":T.preview?"Preview day.":full?tomorrow():"You can still play the other games until midnight.")]))]};

/* ---------- leaderboard screens ---------- */
const lbTop=t=>h("header.top",null,h("button.back.x",{on(){go(t==="LEADERBOARD"?"home":"board")}},t==="LEADERBOARD"?"‹ Home":"‹ Leaderboard"),h("b.x",null,t));
V.board=()=>{const b=boards[period],me=mem.me;
  if(!b){boards[period]="…";fetch(LB+"?p="+period).then(r=>r.json()).then(r=>{if(!r.ok)throw 0;boards[period]=r}).catch(()=>{boards[period]="x"}).then(()=>{if(D&&D.scr==="board"&&$("#ddApp"))draw()})}
  const ready=b&&b.rows,mine=ready&&me?b.rows.findIndex(r=>r.id===me.id):-1,S2=CFG.season;
  return [lbTop("LEADERBOARD"),h("section.lbhead",null,h("h1.x",null,"Biggest rings"),h("p",null,"Points from every game you finish. "+(S2?`${S2.name} runs until ${nice(S2.end,{day:"numeric",month:"long"})}.`:"")),
      h("div.row",{style:"margin-top:14px"},[["month",nice(T.date||athens(),{month:"long"})],["season",S2?S2.name:"Semester"]].map(([k,t])=>h("button.chip",{"aria-pressed":String(period===k),on(){period=k;SND.tap();draw()}},t)))),
    !me&&h("div.row",{style:"margin:18px 16px 4px"},h("button.btn.yl",{on(){go("join")}},"Join the leaderboard")),
    b==="x"?h("div.load",null,h("p",{style:"margin-bottom:14px"},"The leaderboard didn't load."),h("button.btn",{on(){boards={};draw()}},"Try again")):!ready?h("p.load",null,"Loading the leaderboard…"):!b.rows.length?h("p.load",null,T.preview?"Scores start on "+(T.start?nice(T.start):"launch day")+". Join now and you're ready.":"No scores yet. The first one could be yours."):
    h("ol.lb",null,b.rows.map((r,i)=>h("li"+(i===mine?".me":"")+(i<3?".pod":""),null,h("b.x.rk",null,String(i+1)),r.k?ring(i<3?64:44,r.k):h("span.nor"),h("span",{style:"flex:1"},h("b",null,r.n,i===mine?" (you)":""),h("small",null,r.d+(r.d===1?" day":" days"))),h("b.x",null,String(r.t))))),
    ready&&me&&mine<0&&h("p.hint",{style:"padding-bottom:10px"},T.preview?"You're in. Your scores will appear here from launch day.":b.n>b.rows.length?"You're outside the top "+b.rows.length+" for now.":"Finish a game today and you'll appear here in a minute or two."),
    h("div.foot",null,h("div.links",null,h("a",{href:"#play/rules"},"Prize and rules"),h("a",{href:"privacy/#games"},"Privacy"),me&&h("button",{on:leave},"Delete me from the leaderboard")),me&&h("p",{style:"font-weight:500"},"Playing as "+me.nick+"."))]};
const SAY={email:"Use your ACG email, ending in @acg.edu.",nick:"3 to 16 letters or numbers. Spaces, dots and dashes are fine in the middle.",taken:"That nickname is taken. Try another.",word:"Please pick another nickname.",wait:"You've asked for three codes. Try again in an hour.",full:"A lot of people are joining today and we've run out of emails. Try again tomorrow: today's games are still yours to play.",wrong:"That code isn't right. Check the email and try again.",expired:"That code has run out. Ask for a new one."};
const oops=e=>SAY[e]||"Something went wrong. Check your connection and try again.";
let form={email:"",nick:"",step:1,msg:"",busy:false};
V.join=()=>{const f=form,two=f.step===2,I=(id,l,at)=>h("label.fld",{for:id},h("span",null,l),h("input",{id,...at}));
  const go1=async()=>{f.email=$("#ddEm").value.trim();f.nick=$("#ddNk").value.trim();f.busy=true;f.msg="Sending your code…";draw();try{const r=await ask({a:"code",email:f.email,nick:f.nick});if(r.ok){f.step=2;f.msg=(r.back?"Welcome back, "+r.nick+". ":"")+"Sent to "+f.email+". It can take a minute."}else f.msg=oops(r.e)}catch(e){f.msg=oops()}f.busy=false;if(D.scr==="join")draw()};
  const go2=async()=>{const code=$("#ddCd").value;f.busy=true;f.msg="Checking…";draw();try{const r=await ask({a:"verify",email:f.email,code});if(r.ok){mem.me={id:r.id,nick:r.nick,token:r.token};mem.q=[];write();count("joined leaderboard");
      const games=D.order.map(g=>({a:"game",d:cur,g,m:moves(g)})),c=D.call!=null?[{a:"call",d:cur,call:D.call}]:[];(games.length?[...games,...c]:c).forEach(send);
      form={email:"",nick:"",step:1,msg:"",busy:false};SND.win();boards={};go("board");toast("You're in, "+r.nick);return}f.msg=oops(r.e);if(r.e==="expired"||r.e==="taken")f.step=1}catch(e){f.msg=oops()}f.busy=false;if(D.scr==="join")draw()};
  return [lbTop("JOIN"),h("section.call",{style:"justify-content:flex-start"},h("h1.x",{style:"font-size:32px"},two?"Enter your code":"Join the leaderboard"),
    h("p",null,two?["We've emailed you six numbers. ",h("b",null,"Look in your Junk folder"),": Deree's email often puts them there. The sender is The Daily Dividend."]:"Pick the nickname everyone will see. Your email is only used to check you're at Deree and to contact winners. It's never shown."),
    h("form",{id:"ddJf",style:"display:grid;gap:14px"},two?I("ddCd","Code",{inputmode:"numeric",autocomplete:"one-time-code",maxlength:7}):[I("ddNk","Nickname",{type:"text",autocomplete:"off",maxlength:16,value:f.nick,placeholder:"For example: Bull Run"}),I("ddEm","ACG email",{type:"email",autocomplete:"email",maxlength:80,value:f.email,placeholder:"you@acg.edu"})],
      h("p",{role:"status",style:"min-height:44px;font-weight:700"},f.msg),h("div.row",null,h("button.btn.ink",{disabled:f.busy,on(e){e.preventDefault();two?go2():go1()}},two?"Join":"Send me a code"))),
    two&&h("button.txt",{on(){f.step=1;f.msg="";draw()}},"Change email or ask for a new code"),
    h("p",{style:"font-size:13px"},"By joining you accept the ",h("a",{href:"#play/rules"},"rules")," and our ",h("a",{href:"privacy/#games"},"privacy notice"),". Already joined on another device? Use the same email."))]};
function leave(){const d=dialog(h("h2.x",null,"Delete your entry?"),h("p",null,"This removes your nickname, your email and all your leaderboard points for good. Your results on this device stay."),h("p",{role:"status",id:"ddLv"}),h("div.row",null,h("button.btn",{on(){d.close()}},"Keep it"),h("button.btn.rd",{on:async()=>{$("#ddLv").textContent="Deleting…";try{const r=await ask({a:"leave",token:mem.me.token});if(!r.ok&&r.e!=="login")throw 0;mem.me=null;mem.q=[];write();boards={};d.close();draw();toast("Deleted")}catch(e){$("#ddLv").textContent=oops()}}},"Delete")))}
V.rules=()=>{const s=CFG.season,L=(t,...x)=>[h("h2.x",null,t),...x.map(y=>h("p",null,y))];
  return [lbTop("RULES"),h("section.rules",null,h("h1.x",null,"Prize and rules"),
    L("The prize","One winner each semester gets a €25 voucher and a certificate signed by the Society."+(s?` ${s.name} runs from ${nice(s.start)} to ${nice(s.end)}.`:"")),
    L("Who can win","Any Deree student with an ACG email, including Desk and board members. One account per person.","Joining is optional: you can play every day without it. Anyone who can see future puzzles, such as the President, plays without joining the leaderboard."),
    L("How points work","Your points from all five games add up, day after day. The winner is the player with the most points in the semester. If two are level, the one who played more days wins, then the one who got there first.","The first result you send for each game is the one that counts. Past days are for practice and don't count.","The 5-point bonus for calling your close needs all five games, and your call must arrive before your first result."),
    L("Fair play","Our server replays every game and works out the points itself. Don't use scripts, extra accounts or answers from someone else. We may hide a nickname or remove points that break these rules, and we check the winner's games before we announce."),
    L("After the semester","We email the winner at their ACG address within a week. If we hear nothing for 14 days, the prize goes to the next player."),
    L("Questions","Use “Report a mistake” on the games page, or write to "+(S.email||"dc.afsoc@acg.edu")+". The Accounting & Finance Society runs the games. They are not an official Deree competition."),
    h("p",null,h("a",{href:"privacy/#games"},"How we handle your data")))]};

/* ---------- windows: scoring, report ---------- */
function dialog(...kids){const d=h("dialog",{"aria-label":"The Daily Dividend"},h("div.dlg",null,...kids));d.addEventListener("click",e=>{if(e.target===d)d.close()});d.addEventListener("close",()=>d.remove());$("#ddApp").after(d);d.showModal();return d}
function howTo(){const d=dialog(h("h2.x",null,"How scoring works"),h("p",null,"Call how many points you'll make, then play. Each game adds a block to today's candle. Play all five and finish within 3 points of your call to get 5 more."),
  h("div.score",null,NAMES.map((n,g)=>[em(g),h("span",null,h("b",null,n),h("br"),DO[g].split(" · ").pop()),h("b.x",null,"up to "+MAX[g])])),h("p",null,"Lose a game and it cuts 3 points off your candle, or 4 in Connections. Everyone gets the same five games, and new ones arrive at midnight in Athens."),h("button.btn.yl",{on(){d.close()}},"Got it"))}
function report(){const m=h("textarea",{id:"ddM",maxlength:1000,placeholder:"For example: this company was founded in 1911, not 1921, according to …","aria-label":"What's wrong?"}),e=h("input",{id:"ddE",type:"email",autocomplete:"email",maxlength:120,placeholder:"Your email, only if you'd like a reply","aria-label":"Your email, optional"}),o=h("p",{role:"status"}),b=h("button.btn.yl",{on:send},"Send report");
  const d=dialog(h("h2.x",null,"Report a mistake"),h("p",null,"Tell us which game and what's wrong. We check every report."),m,e,o,h("div.row",null,h("button.btn",{on(){d.close()}},"Cancel"),b));
  async function send(){const t=m.value.trim();if(t.length<8){o.textContent="Please add a few words about the mistake.";return}
    const live=(S.liveHosts||[]).some(x=>location.hostname===x||location.hostname.endsWith("."+x));if(!S.contactFormKey||!live){o.textContent=`Reports only send from the live website. Please email ${S.email}.`;return}
    b.disabled=true;o.textContent="Sending…";
    try{const r=await fetch("https://api.web3forms.com/submit",{method:"POST",headers:{"Content-Type":"application/json",Accept:"application/json"},body:JSON.stringify({access_key:S.contactFormKey,subject:`Games: mistake reported · ${cur||"preview"}`,from_name:"The Daily Dividend",...(e.value.trim()?{email:e.value.trim()}:{}),day:cur||"preview",message:t})}),j=await r.json().catch(()=>({}));if(!r.ok||j.success===false)throw 0;
      d.firstChild.replaceChildren(h("h2.x",null,"Thank you"),h("p",null,"We'll check it and correct it if it's wrong."),h("button.btn.yl",{on(){d.close()}},"Close"))}
    catch(_){o.textContent=`That didn't send. Try again, or email ${S.email}.`;b.disabled=false}}}

/* ---------- running ---------- */
function draw(){const a=$("#ddApp");if(!a)return;$(".d-wrap").classList.toggle("d-hc",!!mem.hc);a.className="d-app d-s-"+D.scr;a.replaceChildren(...V[D.scr]().flat(9).filter(x=>x));fx=null}
const frame=on=>document.body.classList.toggle("dd-full",on);
WQ.addEventListener("change",()=>{if($("#ddApp")&&D){frame(!["home","past","board","rules"].includes(D.scr));draw()}});
function markup(){return `<div class="d-wrap"><div class="d-app" id="ddApp"><p class="d-load">Loading today's games…</p></div><div id="ddSay" aria-live="polite" style="position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)"></div></div>`}
function fail(){const a=$("#ddApp");if(a)a.replaceChildren(h("div.load",null,h("p",{style:"margin-bottom:16px"},"The games couldn't load. Check your connection."),h("button.btn.yl",{on(){T=null;mount(S)}},"Try again")))}
/* open a day: today's comes from this phone's store if it was started, a past one starts empty and stays unsaved */
const shelf={};
function open(date){const f=date||"preview";return shelf[f]?Promise.resolve(shelf[f]):get(`${DIR}p/${f}.json`).then(j=>shelf[f]={P:unveil(j.d),D:null})}
function heal(d){const G=d.g[3];if(G.r===true){G.i++;G.r=null;if(G.ok===10&&!d.fin[3]){d.pts[3]=10;d.order.push(3);d.fin[3]=true;G.i--}}else if(G.r===false&&!d.fin[3]){d.pts[3]=G.ok||-3;d.order.push(3);d.fin[3]=true}return d}
function show(){
  const my=++token, part=location.hash.slice(1).split("/").slice(1), old=isDate(part[0])&&part[0]!==T.date&&T.days.some(x=>x[1]===part[0]);
  past=old?part.shift():isDate(part[0])?(part.shift(),null):null; cur=past||T.date||""; const want=part[0]||"home";
  open(cur).then(s=>{if(my!==token||!$("#ddApp"))return;
    P=s.P;COLS=P.r.cols.map(col);
    if(!s.D){const m=!past&&!T.preview&&mem.days[cur];s.D=m&&m.g?heal(m):blank()} D=s.D;
    const g=SLUG.indexOf(want); let v=g>=0?g:(["call","bell","past"].includes(want)||["board","join","rules"].includes(want)&&lbOn()&&!past)?want:"home";
    const side=["past","board","join","rules"].includes(v);if(v==="join"&&mem.me)v="board";if(v!=="call"&&!side&&v!=="home"&&D.call==null)v="call"; if(v==="call"&&D.call!=null)v="home"; if(v==="bell"&&!D.order.length)v="home";
    if(v==="bell")fx="ring"; D.scr=v; if(g>=0&&v===g&&!D.fin[g]&&!(D.on||[]).includes(g)){D.on=[...(D.on||[]),g];save();count(SLUG[g]+" played")}
    frame(!["home","past","board","rules"].includes(v));draw();scrollTo(0,0);dispatchEvent(new Event("scroll"));
    if(v===4&&!WL)get("play/words5.txt",1).then(t=>{t=t.trim();WL=new Set();for(let i=0;i<t.length;i+=5)WL.add(t.slice(i,i+5))}).catch(()=>{});
  }).catch(()=>{if(my===token)fail()});
}
function mount(society){S=society;
  if(T&&CO&&(T.preview||T.date===athens()))return show();
  read();Promise.all([get(DIR+"today.json"),CO||get(DIR+"companies.json"),get(DIR+"config.json").catch(()=>({}))]).then(([t,c,f])=>{CFG=f||{};LB=/^https:\/\/script\.google\.com\//.test(CFG.board||"")||/^http:\/\/localhost/.test(CFG.board||"")&&location.hostname==="localhost"?CFG.board:"";if(!t||t.v!==2)throw 0;T=t;T.days=T.days||[];if(!CO){CO=c;BY=Object.fromEntries(c.companies.map(x=>[x.id,x]));c.groups.forEach(([g,l])=>l.forEach(s=>GRP[s]=g))}
    if(!T.preview){tidy();write();flush()}show()}).catch(fail)}
addEventListener("hashchange",()=>{if(!/^#play(\/|$)/.test(location.hash))frame(false)});
/* back on the page after midnight: fetch the new day, unless a game is open */
document.addEventListener("visibilitychange",()=>{if(!document.hidden&&$("#ddApp")&&T&&!T.preview&&T.date!==athens()&&D&&(D.scr==="home"||D.scr==="bell")){T=null;mount(S)}});
window.AFPlay={markup,mount};
})();
