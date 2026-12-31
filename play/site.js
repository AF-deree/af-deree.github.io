/* Candillion on the Society website: cover and exhibit (home page), line (other pages) and journey (/candillion/).
   Built by sitebuild.py. Nothing is stored or sent here; the example question is not one of the daily questions. */
"use strict";(()=>{
const BASE=new URL(".",document.currentScript.src).href;
const EX=[["Athens",1000],["Milan",1100],["Paris",1300],["Frankfurt",1600],["London",1900],["Dubai",2300],["Singapore",2700],["Hong Kong",3200],["Tokyo",3800],["New York",4400]],LX=EX.map(e=>({"Athens":822,"Milan":758,"Paris":796,"Frankfurt":696,"London":662,"Dubai":786,"Singapore":798,"Hong Kong":862,"Tokyo":806,"New York":638})[e[0]]),
SK=[["#140E3A","#3B2268","#A04C8C","#E58A7E"],["#23265E","#7A4590","#E56C74","#FFBE78"],["#12174A","#453688","#B0558E","#FF9A7E"],["#060B2C","#102A66","#2A689E","#76BCC8"],["#12174A","#453688","#A0558E","#E58A7E"],["#23265E","#7A4590","#E56C74","#FFBE78"],["#060B2C","#102A66","#2A689E","#76BCC8"],["#060418","#180F42","#40196A","#9C2E76"],["#0A0626","#241352","#5A2478","#B0407E"],["#0E0A2C","#2A1A5E","#8A3F86","#C2607F"]].map(s=>s.map(h=>[1,3,5].map(i=>parseInt(h.substr(i,2),16)))),
still=matchMedia("(prefers-reduced-motion:reduce)").matches,$=(s,r=document)=>r.querySelector(s),mk=h=>{const t=document.createElement("template");t.innerHTML=h.trim();return t.content.firstElementChild},eur=c=>"€"+(c/100).toFixed(2),
IW=1500,IH=380,ST=1340,FD=170;
const CIT=EX.map(([n])=>{const i=new Image(),o={c:null};i.onload=()=>{const c=document.createElement("canvas");c.width=IW;c.height=IH;const g=c.getContext("2d");g.drawImage(i,0,0,IW,IH);const m=g.createLinearGradient(0,0,IW,0);m.addColorStop(0,"transparent");m.addColorStop(FD/IW,"#000");m.addColorStop(1-FD/IW,"#000");m.addColorStop(1,"transparent");g.globalCompositeOperation="destination-in";g.fillStyle=m;g.fillRect(0,0,IW,IH);o.c=c};o.go=()=>{if(!i.src)i.src=BASE+"city/"+n.toLowerCase().replace(/ /g,"-")+".webp"};return o});
const no=k=>Math.sin(k*1.31)*.5+Math.sin(k*.47+1)*.9+Math.sin(k*2.9)*.32+Math.sin(k*.13)*.8,mix=(a,b,t)=>a+(b-a)*t;
function price(p){const i=Math.max(0,Math.min(8,Math.floor(p))),t=Math.min(1,Math.max(0,p-i));return mix(EX[i][1],EX[i+1][1],t)}
/* o: from,to = where the candles run (share of width), y = height of the last candle, amp, city = picture scale */
function scene(host,o){const LS=o.list||[0,1,2,3,4,5,6,7,8,9],LN=LS.length-1,cv=document.createElement("canvas"),g=cv.getContext("2d");cv.setAttribute("aria-hidden","true");host.prepend(cv);let W=0,H=0,R=1;
 return function(p,head){const r=host.getBoundingClientRect();if(r.bottom<-50||r.top>innerHeight+50)return null;if(W!==host.clientWidth||H!==host.clientHeight){W=host.clientWidth;H=host.clientHeight;R=Math.min(2,devicePixelRatio||1);cv.width=W*R;cv.height=H*R}
  g.setTransform(R,0,0,R,0,0);const i=Math.min(LN-1,Math.max(0,Math.floor(p))),t=p-i,q=o.lock?t:t*t*(3-2*t),A0=LS[i],A1=LS[i+1],s=Math.max(o.min||0,W/IW*(o.city||1)),ch=IH*s,HB=H-(o.lift||0);
  const G=g.createLinearGradient(0,0,0,H);[0,.45,.82,1].forEach((k,n)=>G.addColorStop(k,`rgb(${[0,1,2].map(c=>Math.round(mix(SK[A0][n][c],SK[A1][n][c],q)))})`));g.fillStyle=G;g.fillRect(0,0,W,H);
  for(let n=0;n<70;n++){const x=(n*197.3-p*60)%W,y=(n*83.7)%(H*.5);g.fillStyle=`rgba(255,255,255,${.12+.5*((n*7)%5)/5*(1-y/H*1.6)})`;g.fillRect(Math.round((x+W)%W),Math.round(y),2,2)}
  const cx=mix(LX[A0]+i*ST,LX[A1]+(i+1)*ST,q),foc=o.foc||.5;g.imageSmoothingEnabled=s>1?false:true;for(let n=0;n<=LN;n++){const x=(n*ST-cx)*s+W*foc;if(x>W*2.2||x+IW*s<-W*1.2)continue;CIT[LS[n]].go();if(x>W||x+IW*s<0||!CIT[LS[n]].c)continue;g.drawImage(CIT[LS[n]].c,x,HB-ch,IW*s,ch)}
  if(i===0&&t<.5&&CIT[0].c){const x=(0-cx)*s+W*foc;if(x>0)g.drawImage(CIT[0].c,FD,0,400,IH,x-400*s+FD*s,HB-ch,400*s,ch)}
  if(p>LN-.5&&CIT[9].c){const x=(LN*ST-cx)*s+W*foc+IW*s-FD*s;if(x<W)g.drawImage(CIT[9].c,FD,0,700,IH,x,HB-ch,700*s,ch)}
  if(o.lift){g.fillStyle="#0B0826";g.fillRect(0,HB-1,W,H-HB+1)}
  /* candles */
  const a=o.amp||H*.07,cw=o.cw||Math.max(9,W/90),gap=cw*1.55,X1=W*o.to,X0=W*o.from;if(o.lock)head=60+(cx-LX[LS[0]])*s/gap;const n0=Math.floor(head),f=head-n0,Y=H*o.y,NO=o.path?k=>o.path(Math.round(k)):no,base=o.lock?0:(NO(n0)*(1-f)+NO(n0+1)*f)*a;
  const yy=k=>Y-(NO(k)*a-base)*.8+(head-k)*a*(o.slope==null?.1:o.slope);
  for(let k=f<.001?n0:n0+1;;k--){const x=X1-(head-k)*gap;if(x<X0-gap)break;const e=k>head?mix(yy(k-1),yy(k),f):yy(k),b=yy(k-1),up=e<=b,c=up?"#3DF29A":"#FF5D6C",al=Math.min(1,Math.max(0,(x-X0)/(W*.09)));if(al<=0)continue;const xx=k>head?X1:x;g.globalAlpha=al;g.shadowColor=c;g.shadowBlur=12;g.fillStyle=c;g.fillRect(xx-cw/2,Math.min(e,b),cw,Math.max(3,Math.abs(e-b)));g.fillRect(xx-1,Math.min(e,b)-a*.16,2,Math.abs(e-b)+a*.32);g.shadowBlur=0}
  g.globalAlpha=1;if(o.lock)return Math.round(mix(EX[A0][1],EX[A1][1],t));return Math.max(1000,Math.round(price(p)+(p>=8.98?0:no(head)*22)))}}

/* runs only while the section is on the page and in view */
const loop=(s,fn,always)=>{const go=t=>{if(!s.isConnected)return;const r=s.getBoundingClientRect();if(!document.hidden&&r.bottom>-80&&r.top<innerHeight+80)fn(t/1000);if(!still||always)requestAnimationFrame(go)};requestAnimationFrame(go);if(still&&!always)for(const d of[600,1800,4000])setTimeout(()=>s.isConnected&&fn(0),d)};
/* one example question, answered three ways: this is what explains the game */
const EG=[["OTE","Everyone says it",-5,"#A9A2DC"],["Titan","A good answer",10,"#4CC8FF"],["AS Company","Almost nobody says it",25,"#FF7AC8"]];
function example(card){card.innerHTML='<p class="q">Name a company listed in Athens.</p><p class="a"><span></span><i></i></p><p class="r"></p>';const a=$(".a span",card),r=$(".r",card),V=[],push=(v)=>V.push(v);for(let k=0;k<44;k++)push(no(k)*.55);const K0=43;let n=-1,cents=1000;
 return t=>{const T=4.6,m=Math.floor(t/T),u=t-m*T,e=EG[m%3];if(m!==n){n=m;if(m%3===0){V.length=44;cents=1000;}V[K0+1+m%3]=V[K0+m%3]+e[2]/10}
  const L=Math.floor(Math.max(0,u-.7)/.09);a.textContent=e[0].slice(0,L);card.classList.toggle("typing",L<e[0].length);const x=Math.min(1,Math.max(0,(u-2)/.7)),q=1-(1-x)**3;if(u>2.5){r.textContent=`${e[1]}: ${e[2]>0?"+":"−"}€0.${String(Math.abs(e[2])).padStart(2,"0")}`;r.style.color=e[3];r.style.opacity=1}else r.style.opacity=0;
  let c=1000;for(let j=0;j<m%3;j++)c+=EG[j][2];return{head:K0+m%3+q,price:Math.round(c+e[2]*q)}}}
const pathOf=()=>{const V=[];for(let k=0;k<44;k++)V.push(no(k)*.55);let v=V[43];EG.forEach(e=>V.push(v+=e[2]/10));return k=>V[Math.max(0,Math.min(V.length-1,k))]};
const FACTS='<ul class="cd-fx"><li>Free</li><li>About two minutes a day</li><li>No sign-up</li></ul>';
const st=document.createElement("style");st.textContent=`@font-face{font-family:Jersey;src:url(${BASE}jersey-20.woff2) format("woff2")}



.cd-sc{position:relative;overflow:hidden;background:#0E0A2C}.cd-sc canvas{position:absolute;inset:0;width:100%;height:100%;display:block}
.cd-j{font-family:Jersey,var(--sans);color:#fff;text-shadow:0 0 14px rgba(10,8,40,.9);line-height:1}
.cd-yb{background:#FFC93C!important;border-color:#FFC93C!important;color:#1A1440!important}.cd-yb:hover{background:#FFE08A!important}

.cd-cv{margin-top:-105px;height:clamp(720px,100svh,960px)}.cd-cv .in{position:relative;z-index:2;height:100%;display:flex;flex-direction:column;justify-content:center;padding-bottom:22vh;color:#fff}
.cd-cv .ey{font:600 .74rem var(--sans);letter-spacing:.2em;text-transform:uppercase;color:#FFD977;margin-bottom:20px}
.cd-cv h1{color:#fff;font-size:clamp(2.6rem,4.9vw,4.7rem);line-height:1.05;max-width:13ch;text-wrap:balance}.cd-cv p.t{margin-top:20px;max-width:34ch;font-size:1.15rem;color:#F1EEFF}
.cd-cv .ctas{display:flex;flex-wrap:wrap;gap:14px;margin-top:30px}

.cd-ex{background:var(--stone)}.cd-ex .g{display:grid;grid-template-columns:minmax(0,1.9fr) minmax(0,1fr);gap:clamp(32px,5vw,72px);align-items:end}
.cd-ex .fr{background:#fff;padding:clamp(12px,2.2vw,30px);box-shadow:0 1px 0 rgba(0,0,0,.05),0 26px 50px -26px rgba(19,35,45,.45);display:block}.cd-ex .cd-sc{aspect-ratio:16/9.6}
.cd-ex h2{font-size:clamp(2rem,3.3vw,2.9rem)}.cd-ex p{margin-top:18px}.cd-ex .btn{margin-top:28px}
.cd-tg{position:absolute;z-index:2;left:clamp(14px,2.4vw,30px);top:clamp(12px,2vw,24px)}.cd-tg b{display:block;font-weight:400;font-size:clamp(20px,2vw,28px)}.cd-tg span{display:block;font-size:clamp(46px,5.6vw,80px);margin-top:2px}






.cd-ln{display:block;position:relative;height:52px;overflow:hidden;background:#140E3A;text-decoration:none;z-index:31}.cd-ln canvas{position:absolute;inset:0;width:100%;height:100%;opacity:.5}
.cd-ln div{position:relative;z-index:1;height:100%;display:flex;align-items:center;justify-content:center;gap:clamp(12px,2.4vw,34px);font-size:23px;white-space:nowrap;padding:0 14px}.cd-ln i{font-style:normal;color:#FFC93C}.cd-ln em{font-style:normal;color:#FF9AD6}
@media(max-width:760px){.cd-ex .g{grid-template-columns:1fr}.cd-cv .in{justify-content:flex-start;padding-top:120px}.cd-cv p.t{font-size:1.05rem}.cd-cv .ctas .btn{padding:14px 18px}.cd-ln .d{display:none}.cd-ln div{font-size:20px}}
@media(max-width:760px){.cd-cv .ctas{flex-wrap:nowrap;gap:10px}.cd-cv .ctas .btn{padding:14px 12px;font-size:.7rem;letter-spacing:.08em}}



.cd-cv .in{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:40px;align-content:center;align-items:start;padding-top:110px}.cd-cv h1.cd-j{font-size:clamp(84px,9.6vw,150px);line-height:.85;font-weight:400;letter-spacing:0;max-width:none;text-shadow:0 0 34px rgba(255,201,60,.35);margin-left:-.03em}.cd-cv p.t{max-width:36ch;font-size:1.2rem}
.cd-fx{list-style:none;padding:0;margin:22px 0 0;display:flex;flex-wrap:wrap;gap:4px 0;font-size:.95rem}.cd-fx li:not(:last-child)::after{content:"·";margin:0 10px}.cd-cv .cd-fx{color:#F1EEFF}.cd-ex .cd-fx{margin-top:20px}
.cd-sd{justify-self:end;width:min(430px,100%);position:relative}
.cd-q{background:rgba(14,10,44,.82);border:2px solid rgba(255,255,255,.22);padding:16px 18px 14px;text-align:left}.cd-q .q{font-size:24px}.cd-q .a{margin:12px 0 0;height:44px;border:2px solid #FFC93C;padding:8px 10px;font-size:25px;display:flex;align-items:center}.cd-q .a i{width:3px;height:22px;background:#FFC93C;margin-left:3px}.cd-q:not(.typing) .a i{opacity:0}.cd-q .r{font-size:25px;height:26px;margin:10px 0 0;transition:opacity .2s;text-shadow:0 0 14px currentColor}
.cd-sd .pr{font-size:76px;margin-top:20px}.cd-ex .cd-q{position:absolute;z-index:2;right:clamp(12px,2.2vw,28px);top:clamp(12px,2.2vw,28px);width:min(330px,52%)}
.cd-ex .cd-q .q{font-size:21px}.cd-ex .cd-q .a{font-size:22px;height:38px}.cd-ex .cd-q .r{font-size:22px}.cd-ex .cd-sc{aspect-ratio:16/10.5}

.cd-ln b{font-weight:400;color:#FFC93C}.cd-ln i{background:#FFC93C;color:#1A1440;padding:5px 14px;text-shadow:none}
@media(max-width:760px){.cd-cv{height:auto;min-height:0}.cd-cv .in{grid-template-columns:1fr;gap:26px;padding:124px 20px 200px;height:auto}.cd-cv h1.cd-j{font-size:86px}.cd-cv p.t{font-size:1.08rem;margin-top:14px}.cd-cv .ctas{margin-top:22px}.cd-cv .cd-fx{margin-top:16px;font-size:.88rem}.cd-sd{justify-self:stretch;width:auto}.cd-sd{display:flex;flex-direction:column-reverse;gap:8px}.cd-sd .pr{font-size:54px;margin:0}
.cd-ex .cd-sc{aspect-ratio:auto;height:400px}.cd-ex .cd-q{left:12px;right:12px;top:auto;width:auto;top:92px}.cd-ex .cd-tg{top:12px}.cd-ex .cd-tg span{font-size:46px}.cd-ln div{justify-content:space-between}}
.cd-ex .cd-q .q{margin:0}.cd-ex .cd-q .a{margin:10px 0 0}.cd-ex .cd-q .r{margin:8px 0 0}.cd-ex .fr{text-decoration:none}
@media(max-width:760px){.cd-ex .cd-q .q{font-size:20px}.cd-ex .cd-q{top:96px;padding:12px 14px 8px}}

.cd-jr{height:100svh;overflow-y:scroll;overscroll-behavior:contain;scroll-snap-type:y mandatory;position:relative;scrollbar-width:none;background:#140E3A}.cd-jr::-webkit-scrollbar{display:none}.cd-jr:focus{outline:0}
.cd-jr .cd-sc{position:sticky;top:0;height:100svh;margin-bottom:-100svh}.cd-jr .sp{height:100svh;scroll-snap-align:start;scroll-snap-stop:always}
.cd-jr .pr{position:absolute;z-index:2;left:0;right:0;top:calc(clamp(84px,13vh,140px) + clamp(38px,5vw,58px));text-align:center;font-size:clamp(84px,11vw,150px);line-height:.95;margin:0}
.cd-jr .cd-tx{position:absolute;z-index:2;left:0;right:0;top:clamp(84px,13vh,140px);text-align:center;padding:0 22px;will-change:transform}.cd-jr .cd-tx b{display:block;font-weight:400;font-size:clamp(34px,4.4vw,52px);height:clamp(38px,5vw,58px)}.cd-jr .cd-tx p{font-size:clamp(25px,2.6vw,34px);line-height:1.1;max-width:17em;margin:calc(clamp(84px,11vw,150px)*.95 + 12px) auto 0;text-wrap:balance}
.cd-jr .nv{position:absolute;z-index:3;left:0;right:0;bottom:0;height:112px;display:grid;justify-items:center;align-content:center;gap:12px;text-shadow:none}.cd-jr .nb{font:400 27px/1 Jersey;color:#fff;background:rgba(14,10,44,.86);border:2px solid #FFC93C;min-height:54px;padding:0 26px;cursor:pointer}.cd-jr .nb[hidden],.cd-jr .nv a[hidden]{display:none}.cd-jr .nb:hover{background:#2A1F66}.cd-jr .nb:focus-visible{outline:3px solid #fff}
.cd-jr .dt{display:flex;gap:9px;margin:0}.cd-jr .dt i{width:9px;height:9px;background:rgba(255,255,255,.35)}.cd-jr .dt i.on{background:#FFC93C}
.cd-jr{padding:0!important}
.cd-dn{bottom:24px!important}.cd-ln .d[hidden]{display:none}.cd-ln q{quotes:"“" "”"}.cd-ln .d{overflow:hidden;text-overflow:ellipsis}.cd-ln i{flex:none}.cd-ln:focus-visible{outline:3px solid #FFC93C;outline-offset:-3px}@media(max-width:1180px){.cd-ln .d{display:none}}`;document.head.append(st);
const P={
cover(box){const s=mk(`<section class="cd-sc cd-cv"><div class="wrap in"><div><p class="ey">The Society’s daily finance game</p><h1 class="cd-j">Candillion</h1><p class="t">Start a company in Athens and answer five finance questions a day. The less obvious your answer, the more your company is worth.</p><div class="ctas"><a class="btn cd-yb" href="${BASE}?src=home-cover">Play now</a><a class="btn w" href="#about">About the Society</a></div>${FACTS}</div><div class="cd-sd"><div class="cd-q cd-j"></div><p class="pr cd-j"></p></div></div></section>`);box.replaceChildren(s);const m=()=>innerWidth<760,ex=example($(".cd-q",s)),pr=$(".pr",s),d=scene(s,{get from(){return m()?1.2:.5},get to(){return m()?1.3:.92},y:.6,get amp(){return innerHeight*.034},min:.62,get foc(){return m()?.5:.3},slope:0,path:pathOf()});loop(s,t=>{const e=ex(still?4:t);pr.textContent=eur(e.price);d(0,e.head)});},
exhibit(box){const s=mk(`<section class="cd-ex"><div class="wrap g"><a class="fr" href="${BASE}?src=home" aria-label="Play Candillion"><div class="cd-sc"><p class="cd-tg cd-j"><b></b><span></span></p><div class="cd-q cd-j"></div></div></a><div><h2>Candillion</h2><p>Our daily finance game. You start a company in Athens and answer five questions a day.</p><p>Obvious answers lower your share price and clever ones raise it. At €11 Milan lists you, and at €44 you reach New York.</p>${FACTS}<a class="btn" href="${BASE}?src=home">Play now</a></div></div></section>`);box.replaceChildren(s);const b=$("b",s),n=$(".cd-tg span",s),ex=example($(".cd-q",s)),d=scene($(".cd-sc",s),{from:.04,to:.86,y:.67,get amp(){return $(".cd-sc",s).clientHeight*.05},min:.4,slope:0,path:pathOf()});b.textContent="Your company";loop(s,t=>{const e=ex(still?4:t);n.textContent=eur(e.price);d(0,e.head)});},
journey(box,to){const L=[0,1,4,5,8,9],N=L.length-1,SAY=["You start a company here. One share costs €10.","Answer five finance questions a day. At €11, Milan lists you.","Obvious answers lower your price. Clever ones raise it.","Four short games a day pay a dividend on top.","Every city is harder than the last.","The top of the game. How far can you get by April?"],
 s=mk(`<section class="cd-jr" tabindex="0" aria-label="From Athens to New York"><div class="cd-sc"><p class="pr cd-j"></p>${L.map((c,k)=>`<div class="cd-tx cd-j"><b>${EX[c][0]}</b><p>${SAY[k]}</p></div>`).join("")}<div class="nv cd-j"><button type="button" class="nb"></button><a class="btn cd-yb" href="${to}" hidden>Start your company</a><p class="dt" aria-hidden="true">${L.map(()=>"<i></i>").join("")}</p></div></div>${L.map(()=>'<div class="sp"></div>').join("")}</section>`);
 box.replaceChildren(s);
 const T=[...s.querySelectorAll(".cd-tx")],D=[...s.querySelectorAll(".dt i")],n=$(".pr",s),nb=$(".nb",s),bt=$(".nv a",s),d=scene($(".cd-sc",s),{list:L,lock:1,from:0,to:.82,lift:112,y:.53,get amp(){return s.clientHeight*.05},min:.62,slope:.05});
 let p=0,at=-1;const to_=k=>{k=Math.max(0,Math.min(N,k));s.scrollTo({top:k*s.clientHeight,behavior:still?"instant":"smooth"})},cur=()=>Math.round(s.scrollTop/s.clientHeight);
 nb.onclick=()=>to_(cur()+1);let sx=null;
 s.addEventListener("touchstart",e=>{sx=[e.touches[0].clientX,e.touches[0].clientY]},{passive:true});s.addEventListener("touchend",e=>{if(!sx)return;const x=e.changedTouches[0].clientX-sx[0],y=e.changedTouches[0].clientY-sx[1];sx=null;if(Math.abs(x)>45&&Math.abs(x)>Math.abs(y)*1.4)to_(cur()+(x<0?1:-1))},{passive:true});
 s.addEventListener("keydown",e=>{const k={ArrowRight:1,ArrowDown:1,PageDown:1,ArrowLeft:-1,ArrowUp:-1,PageUp:-1}[e.key];if(k){e.preventDefault();to_(cur()+k)}});
 s.focus({preventScroll:true});loop(s,()=>{const g=Math.min(N,Math.max(0,s.scrollTop/(s.clientHeight||1)));p+=(g-p)*(still?1:.3);if(Math.abs(g-p)<.0008)p=g;const v=d(p,0);if(v==null)return;n.textContent=eur(v);const W=s.clientWidth;
  T.forEach((e,k)=>{const x=k-p,o=Math.max(0,1-Math.abs(x)*2.3);e.style.opacity=o;e.style.visibility=o?"visible":"hidden";e.style.transform=still?"":`translateX(${Math.round(x*W*.55)}px)`});
  const c=Math.round(p);if(c!==at){at=c;D.forEach((e,k)=>e.className=k===c?"on":"");nb.hidden=c===N;bt.hidden=c!==N;if(c<N)nb.textContent=`Next: ${EX[L[c+1]][0]}`}},1);},
line(bar){const s=mk('<a class="cd-ln"><canvas aria-hidden="true"></canvas><div class="cd-j"><span><b>Candillion</b>, our daily finance game</span><span class="d" hidden>Yesterday: <q></q> Best answer: <em></em></span><i>Play</i></div></a>');s.href=BASE+"?src=line";bar.replaceChildren(s);
 fetch(BASE+"../data/games/line.json",{cache:"no-cache"}).then(r=>r.json()).then(l=>{if(!l.q||!l.a||Date.now()-new Date(l.date+"T00:00:00Z")>1728e5)return;$("q",s).textContent=l.q+".";$("em",s).textContent=l.a;$(".d",s).hidden=false}).catch(()=>{});
 const c=$("canvas",s),g=c.getContext("2d");loop(s,t=>{const W=s.clientWidth,H=52,R=2;if(c.width!==W*R){c.width=W*R;c.height=H*R}g.setTransform(R,0,0,R,0,0);g.clearRect(0,0,W,H);const h=40+t*1.6;for(let k=Math.floor(h);W-(h-k)*13>-20;k--){const y=j=>H/2-no(j)*9,a=y(k),b=y(k-1),x=W-(h-k)*13;g.fillStyle=a<=b?"#3DF29A":"#FF5D6C";g.globalAlpha=Math.max(0,Math.min(1,Math.abs(x/W-.5)*3.2-.55));g.fillRect(x-3.5,Math.min(a,b),7,Math.max(2,Math.abs(a-b)));g.fillRect(x-.5,Math.min(a,b)-3,1,Math.abs(a-b)+6)}g.globalAlpha=1})}};
window.CdSite=P;
})();
