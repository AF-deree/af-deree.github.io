/* The Daily Dividend: the Society's games page (dereeafsociety.com/#play).
   index.html loads this file only when #play opens. Routes: #play · #play/<game> · #play/<game>/<number> · #play/<game>/archive

   Safety: every string that comes from a data file goes through esc() before it joins HTML, or through textContent.
   Privacy: results live in this browser's localStorage ("af-play"). No cookies, no accounts, nothing sent but GoatCounter event names.

   To add a game: add an object to GAMES with the same fields as the two below, publish data/games/p/<id>/<n>.json
   and list it in data/games/today.json. The hub, archive, streaks, share card, reports and events then work by themselves. */
(function(){
"use strict";
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const $=(q,r)=>(r||document).querySelector(q), $$=(q,r)=>[...(r||document).querySelectorAll(q)];
const SITE="https://dereeafsociety.com/", DIR="data/games/";
let S=null, T=null, CO=null, cur=null, tick=null, token=0;   // society, today.json, companies, the open game

/* ---------- small helpers ---------- */
const get=u=>fetch(DIR+u,{cache:"no-cache"}).then(r=>{if(!r.ok)throw new Error(u);return r.json()});
const unveil=d=>JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(d),c=>c.charCodeAt(0))));
const norm=s=>String(s).normalize("NFKD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/&/g,"and").replace(/[^a-z0-9]/g,"");
const day=d=>{const [y,m,x]=String(d).split("-").map(Number);return new Date(Date.UTC(y,m-1,x)).toLocaleDateString("en-GB",{timeZone:"UTC",day:"numeric",month:"long",year:"numeric"})};
const plural=(n,w)=>n+" "+w+(n===1?"":"s");
const athens=()=>new Date().toLocaleDateString("en-CA",{timeZone:"Europe/Athens"});
const count=(k,ev)=>{if(!T||T.preview)return;try{window.afCount&&window.afCount("games: "+k+" "+ev,true)}catch(e){}};
function toast(t){$$(".dd-toast").forEach(x=>x.remove());const e=document.createElement("div");e.className="dd-toast";e.setAttribute("role","status");e.textContent=t;document.body.append(e);setTimeout(()=>e.remove(),2200)}
function shuffle(list,seed){const a=list.slice();let x=seed*2654435761>>>0||1;const r=()=>{x^=x<<13;x>>>=0;x^=x>>>17;x^=x<<5;x>>>=0;return x/4294967296};for(let i=a.length-1;i>0;i--){const j=Math.floor(r()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a}

/* ---------- saved on this phone ---------- */
let mem={v:1};
function read(){try{const s=JSON.parse(localStorage.getItem("af-play")||"null");if(s&&s.v===1)mem=s}catch(e){}return mem}
function write(){try{localStorage.setItem("af-play",JSON.stringify(mem))}catch(e){}}
const box=id=>{const b=mem[id]=mem[id]||{};b.res=b.res||{};b.prog=b.prog||{};return b};
/* a result: w won, s score (guesses used, or mistakes made), t played on its own day or week, g the emoji grid */
const result=(id,n)=>n?box(id).res[n]:null;
function stats(g){
  const r=box(g.id).res, all=Object.values(r), last=T.games[g.id].n; let best=0,run=0,now=0;
  for(let n=1;n<=last;n++){const x=r[n];if(x&&x.w&&x.t){run++;best=Math.max(best,run)}else if(n<last||x)run=0}
  now=run; return {played:all.length,won:all.filter(x=>x.w).length,now,best,all};
}

/* ---------- the games ---------- */
const GAMES=[
{ id:"guess", name:"Guess the Company", short:"Guess the Company", every:"Daily", unit:"day", next:"tomorrow",
  one:"Name the mystery company in eight guesses. Every guess tells you how close you are.",
  how:`<ul><li>Type any company in the list and choose it. You have <b>eight guesses</b>.</li><li>Each guess is compared with the answer on seven facts.</li>
    <li><b>Green</b> is a match.</li><li><b>Yellow</b> is close: same continent, headquarters within 100 km, same part of the economy, a related index (the S&amp;P 100 sits inside the S&amp;P 500), founded within 10 years, or the next size band.</li>
    <li>An <b>arrow</b> says whether the answer is higher or lower: ↑ means later, larger or more people.</li></ul>`,
  hist:[["1",1],["2",2],["3",3],["4",4],["5",5],["6",6],["7",7],["8",8],["Missed","x"]], histKey:x=>x.w?x.s:"x",
  score:x=>x.w?x.s+"/8":"X/8", said:x=>x.w?`Solved in ${x.s}`:"Not this time",
  mini:x=>{const g=x?[...x.g.replace(/\n/g,"")]:[];return Array.from({length:49},(_,i)=>`<i style="background:${{"🟩":"var(--g)","🟨":"var(--y)"}[g[i]]||""}"></i>`).join("")},
  need:()=>CO?Promise.resolve():get("companies.json").then(d=>{CO=d;CO.by=Object.fromEntries(d.companies.map(c=>[c.id,c]));CO.fam={};d.groups.forEach(([g,l])=>l.forEach(s=>CO.fam[s]=g));
    CO.find=d.companies.map(c=>({c,k:[c.n,...(c.a||[])].map(norm)}))}),
  start:startGuess },
{ id:"connections", name:"Finance Connections", short:"Connections", every:"Weekly", unit:"week", next:"on Monday",
  one:"Sort sixteen tiles into four hidden groups of four. You can make four mistakes.",
  how:`<ul><li>Find <b>four groups of four</b> tiles that share something.</li><li>Tap four tiles, then <b>Submit</b>.</li><li>You can make <b>four mistakes</b>. “One away” means three of your four belong together.</li>
    <li>Some tiles look right in more than one group. Only one arrangement uses all sixteen.</li></ul><p>The colours run from easiest to hardest:</p>
    <div class="dd-key"><span><i class="dd-l1"></i>easiest</span><span><i class="dd-l2"></i>easy</span><span><i class="dd-l3"></i>tricky</span><span><i class="dd-l4"></i>hardest</span></div><p>Written and checked by the Society's Research Desk.</p>`,
  hist:[["No mistakes",0],["1 mistake",1],["2 mistakes",2],["3 mistakes",3],["Missed","x"]], histKey:x=>x.w?x.s:"x",
  score:()=>"", said:x=>x.w?(x.s?`Solved with ${plural(x.s,"mistake")}`:"Solved with no mistakes"):"Not this time",
  mini:x=>{const g=x?[...x.g.replace(/\n/g,"")]:[];return Array.from({length:16},(_,i)=>`<i style="background:${{"🟨":"var(--c1)","🟩":"var(--c2)","🟦":"var(--c3)","🟪":"var(--c4)"}[g[i]]||""}"></i>`).join("")},
  need:()=>Promise.resolve(), start:startConnections }
];

/* ---------- pages ---------- */
function markup(){return `<div class="dd" id="dd"><div class="dd-w dd-game"><p>Loading…</p></div></div>`}
function mount(society){
  S=society; read(); const my=++token;   // read once per page view: everything after works on the same copy
  clearInterval(tick); cur=null;
  const [,id,arg]=location.hash.slice(1).split("/"), g=GAMES.find(x=>x.id===id);
  get("today.json").then(t=>{if(my!==token)return;T=t;
    if(!g||!T.games[g.id])return hub();
    if(arg==="archive")return archive(g);
    const last=T.games[g.id].n, n=/^\d+$/.test(arg||"")?+arg:last;
    if(n>last||(n<1&&last>0))return play(g,last,my);
    play(g,n,my);
  }).catch(()=>{if(my===token)fail()});
}
function fail(){const d=$("#dd");if(d)d.innerHTML=`<div class="dd-w dd-game"><h1 style="font-size:2.2rem">The games couldn't load</h1><p style="margin:12px 0 18px">Check your connection and try again.</p><button class="dd-b p" type="button" id="ddRe">Try again</button></div>`,$("#ddRe").onclick=()=>mount(S)}
const preview=()=>T.preview?`<div class="dd-pv"><div class="dd-w">Preview. These are test puzzles: nothing is counted and sharing is off until launch.</div></div>`:"";

function hub(){
  const G=GAMES.filter(g=>T.games[g.id]);
  $("#dd").innerHTML=`<div class="dd-mast head"><div class="dd-w">
      <h1>The Daily Dividend</h1><div class="dd-line"><span>${esc(day(T.date))}</span><span>A&amp;F Society, Deree</span></div>
      <p>Short finance puzzles, the same for everyone. Keep your streak and send your result to a friend.</p></div></div>${preview()}
    <div class="dd-w dd-hub"><div class="dd-cards">${G.map(g=>{const t=T.games[g.id],r=result(g.id,t.n),s=stats(g),on=!r&&t.n&&box(g.id).prog[t.n];
      return `<a class="dd-card" href="#play/${g.id}"><div><span class="dd-when">${g.every}${t.n?`, no. ${t.n}`:""}</span><h2>${esc(g.name)}</h2><p>${esc(g.one)}</p>
        ${r?`<span class="go done">${esc(g.said(r))}${s.now>1?` · ${s.now} in a row`:""}</span>`:`<span class="go">${on?"Continue":"Play"}</span>`}</div><div class="dd-mini ${g.id}" aria-hidden="true">${g.mini(r)}</div></a>`}).join("")}</div>
      ${G.some(g=>T.games[g.id].list.length>1)?`<div class="dd-sec"><h2>Past puzzles</h2><div class="dd-cards">${G.filter(g=>T.games[g.id].list.length>1).map(g=>`<a class="dd-b" href="#play/${g.id}/archive">${esc(g.short)}: all ${T.games[g.id].list.length}</a>`).join("")}</div></div>`:""}
      <div class="dd-sec"><p class="dd-note">Your streaks and results stay on this phone. No account and no cookies. Clearing your browser data clears them too.</p>
      <p class="dd-note">For learning, not investment advice. Company facts come from annual reports and Wikidata.</p></div></div>`;
  hdrFix();
}
const bar=g=>`<div class="dd-bar"><div class="dd-w"><a href="#play">‹ The Daily Dividend</a><div class="r"><button type="button" data-dd="stats">Stats</button><button type="button" data-dd="how">How to play</button></div></div></div>`;
function archive(g){
  const l=T.games[g.id].list.slice().reverse();
  $("#dd").innerHTML=`${bar(g)}<div class="dd-w dd-game"><div class="dd-ttl"><h1>${esc(g.name)}</h1></div><p class="dd-lead">Every past puzzle. Playing one doesn't change your streak.</p>
    ${l.length?`<ul class="dd-ar">${l.map(([n,d])=>{const r=result(g.id,n);return `<li><a href="#play/${g.id}/${+n}"><b>No. ${+n}</b><span>${esc(day(d))}</span><em class="${r&&r.w?"w":""}">${r?esc(r.w?g.said(r):"Missed"):"Play"}</em></a></li>`}).join("")}</ul>`:`<p>The first puzzles are on their way.</p>`}</div>`;
  cur={g,n:0}; sheet(); hdrFix();
}
function play(g,n,my){
  Promise.all([get(`p/${g.id}/${n}.json`),g.need()]).then(([f])=>{
    if(my!==token)return;
    const date=n?((T.games[g.id].list.find(x=>x[0]===n)||[])[1]||f.date):f.date;
    cur={g,n,p:unveil(f.d),date,past:n!==T.games[g.id].n};
    $("#dd").innerHTML=`${bar(g)}${preview()}<div class="dd-w dd-game"><div class="dd-ttl"><h1>${esc(g.name)}</h1><span>${n?`No. ${n}`:"Preview"}</span></div><div id="ddRes" aria-live="polite"></div><div id="ddG"></div>
      <div class="dd-sec"><p class="dd-note">${cur.past?`From ${esc(day(date))}. Past puzzles don't change your streak. <a href="#play/${g.id}">Play the latest</a>`:T.games[g.id].list.length>1?`<a href="#play/${g.id}/archive">Past puzzles</a>`:""}</p>
      <p class="dd-note">Something wrong? <a href="#" data-dd="report">Report a mistake</a></p></div></div>`;
    sheet(); g.start(); const r=result(g.id,n); if(r)finish(r,false); hdrFix();
    if(!localFlag("how-"+g.id)&&!r)open("how");
  }).catch(e=>{if(my===token)fail()});
}
function localFlag(k){if(mem[k])return true;mem[k]=1;write();return false}
/* the site header turns see-through only over a dark page head */
function hdrFix(){window.dispatchEvent(new Event("scroll"))}

/* ---------- progress and results ---------- */
function progress(v){if(cur.n){const b=box(cur.g.id);if(v){if(!b.prog[cur.n])count(cur.g.id,"played");b.prog[cur.n]=v}else delete b.prog[cur.n];write()}else cur.tmp=v}
const saved=()=>cur.n?box(cur.g.id).prog[cur.n]:cur.tmp;
function done(won,score,grid){
  const r={w:won?1:0,s:score,t:!cur.past?1:0,g:grid,d:athens()};
  if(cur.n){box(cur.g.id).res[cur.n]=r;progress(null);if(won)count(cur.g.id,"won")}else cur.res=r;
  finish(r,true);
}
function shareText(r){const g=cur.g,src=`share-${g.id}`;return `Daily Dividend · ${g.short} #${cur.n}${g.score(r)?" "+g.score(r):""}\n${r.g}\n${SITE}?src=${src}#play/${g.id}${cur.past?"/"+cur.n:""}`}
function finish(r,fresh){
  const g=cur.g, a=g.id==="guess"?CO.by[cur.p.id]:null;
  const about=a?`${esc(a.s)}, ${esc(CO.cities[a.h]?countryName(CO.cities[a.h][0]):"")}. Founded ${esc(a.f)}, headquartered in ${esc(a.h)}. Revenue ${esc(low(CO.revBands[a.r]))}, employees ${esc(low(CO.empBands[a.e]))}. <a href="${esc(link(a.src))}" target="_blank" rel="noopener">Source ↗</a>`:"";
  $("#ddRes").innerHTML=`<div class="dd-res"><h2>${a?(r.w?esc(a.n):`It was ${esc(a.n)}`):esc(g.said(r))}</h2><p>${a?`${esc(g.said(r))}. ${about}`:(r.w?"Every group is explained below.":"Here are the groups you missed. Each one is explained below.")}</p>
    <div class="dd-pre" role="img" aria-label="Your result as coloured squares">${esc(r.g)}</div>
    <div class="dd-r">${cur.n?`<button type="button" class="dd-b p" data-dd="share">Share result</button>`:""}<button type="button" class="dd-b" data-dd="stats">Stats</button></div>
    <p class="dd-next" id="ddNext"></p></div>`;
  if(!cur.past)clock(); else $("#ddNext").innerHTML=`<a href="#play/${g.id}">Play the latest one</a>`;
  if(fresh)$("#ddRes").scrollIntoView({block:"center",behavior:matchMedia("(prefers-reduced-motion: reduce)").matches?"auto":"smooth"});
}
const low=s=>String(s).replace(/^(Under|Over)/,m=>m.toLowerCase());
const link=u=>/^https:\/\//.test(u||"")?u:"#";
function clock(){
  const f=()=>{const e=$("#ddNext");if(!e)return clearInterval(tick);
    const p=new Intl.DateTimeFormat("en-GB",{timeZone:"Europe/Athens",hour:"2-digit",minute:"2-digit",hourCycle:"h23",weekday:"short"}).formatToParts(new Date()),v=k=>(p.find(x=>x.type===k)||{}).value;
    const m=1440-(+v("hour")*60+ +v("minute")), d=cur.g.id==="connections"?["Mon","Tue","Wed","Thu","Fri","Sat","Sun"].indexOf(v("weekday")):6;
    const days=6-d; e.textContent=T.date!==athens()?"A new puzzle is on its way. Refresh the page in a few minutes.":days>0?`Next puzzle on Monday, in ${plural(days+(m>=720?1:0)||1,"day")}.`:`Next puzzle in ${Math.floor(m/60)} h ${m%60} min.`};
  f();clearInterval(tick);tick=setInterval(f,30000);
}

/* ---------- sheets: how to play, stats, report ---------- */
function sheet(){const d=document.createElement("dialog");d.id="ddS";d.setAttribute("aria-labelledby","ddSt");$("#dd").append(d);d.addEventListener("click",e=>{if(e.target===d||e.target.closest("[data-x]"))d.close()})}
function open(k){
  const d=$("#ddS"),g=cur&&cur.g;if(!d||!g)return;
  const shell=(t,b)=>`<div class="dd-dh"><h2 id="ddSt">${t}</h2><button type="button" data-x aria-label="Close">×</button></div><div class="dd-db">${b}</div>`;
  if(k==="how")d.innerHTML=shell("How to play",g.how+`<button type="button" class="dd-b p" data-x>Play</button>`);
  if(k==="stats"){const s=stats(g),me=cur.n?result(g.id,cur.n):null,c=g.hist.map(([l,v])=>[l,v,s.all.filter(x=>g.histKey(x)===v).length]),mx=Math.max(1,...c.map(x=>x[2]));
    d.innerHTML=shell("Your stats",`<div class="dd-st"><div><b>${s.played}</b>played</div><div><b>${s.played?Math.round(100*s.won/s.played):0}%</b>won</div><div><b>${s.now}</b>${g.unit} streak</div><div><b>${s.best}</b>best streak</div></div>
      <div class="dd-h">${c.map(([l,v,n])=>`<div><span>${l}</span><i class="${me&&g.histKey(me)===v?"me":""}" style="--w:${Math.round(100*n/mx)}%">${n}</i></div>`).join("")}</div>
      <p class="dd-note">Streaks count puzzles solved on their own ${g.unit}. Stats are kept on this phone only.</p>`)}
  if(k==="report"){d.innerHTML=shell("Report a mistake",`<form id="ddF" class="dd-db" style="padding:0"><p>Tell us what's wrong with ${esc(g.name)}${cur.n?` no. ${cur.n}`:""}. The Research Desk checks every report.</p>
      <label>What's wrong?<textarea id="ddM" maxlength="1000" required placeholder="For example: the founding year of … should be …, according to …"></textarea></label>
      <label>Your email, if you'd like a reply<input id="ddE" type="email" autocomplete="email" maxlength="120"></label><p class="dd-note" id="ddFm" role="status"></p><button class="dd-b p">Send report</button></form>`);
    $("#ddF").onsubmit=report}
  if(!d.open)d.showModal(); d.scrollTop=0;
}
async function report(e){
  e.preventDefault();const m=$("#ddM").value.trim(),mail=$("#ddE").value.trim(),out=$("#ddFm"),b=$("#ddF button");
  if(m.length<8){out.textContent="Please add a few words about the mistake.";return}
  const live=(S.liveHosts||[]).some(h=>location.hostname===h||location.hostname.endsWith("."+h));
  if(!S.contactFormKey||!live){out.textContent=`Reports only send from the live website. Please email ${S.email}.`;return}
  b.disabled=true;out.textContent="Sending…";
  try{const r=await fetch("https://api.web3forms.com/submit",{method:"POST",headers:{"Content-Type":"application/json",Accept:"application/json"},body:JSON.stringify({access_key:S.contactFormKey,subject:`Games: mistake reported · ${cur.g.name} ${cur.n?"#"+cur.n:"(preview)"}`,from_name:"The Daily Dividend",...(mail?{email:mail}:{}),game:cur.g.name,puzzle:cur.n,puzzle_id:cur.p.id||"",date:cur.date,message:m})});
    const j=await r.json().catch(()=>({}));if(!r.ok||j.success===false)throw 0;
    $("#ddF").innerHTML="<p>Thank you. We'll check it and correct the puzzle if it's wrong.</p>"}
  catch(_){out.textContent=`That didn't send. Try again, or email ${S.email}.`;b.disabled=false}
}
async function share(){
  const r=result(cur.g.id,cur.n);if(!r)return;const text=shareText(r),phone=matchMedia("(pointer:coarse)").matches;
  if(phone&&navigator.share){try{await navigator.share({text});count(cur.g.id,"shared");return}catch(e){if(e&&e.name==="AbortError")return}}
  try{await navigator.clipboard.writeText(text);toast("Result copied. Paste it anywhere.");count(cur.g.id,"shared")}catch(e){toast("Couldn't copy. Take a screenshot instead.")}
}
document.addEventListener("click",e=>{const b=e.target.closest&&e.target.closest("[data-dd]");if(!b||!cur)return;e.preventDefault();b.dataset.dd==="share"?share():open(b.dataset.dd)});
document.addEventListener("visibilitychange",()=>{if(!document.hidden&&$("#dd")&&T&&T.date!==athens()){const was=T.date;get("today.json").then(t=>{if(t.date!==was&&!(cur&&cur.n&&saved()))mount(S)}).catch(()=>{})}});

/* ---------- Guess the Company ---------- */
const NAMES={US:"United States",GB:"United Kingdom",FR:"France",DE:"Germany",GR:"Greece",NL:"Netherlands",IT:"Italy",ES:"Spain",CH:"Switzerland",BE:"Belgium",IE:"Ireland",FI:"Finland",LU:"Luxembourg",CY:"Cyprus"};
const SHORT={US:"USA",GB:"UK"};
const countryName=c=>NAMES[c]||c;
function km(a,b){const r=Math.PI/180,x=Math.sin((b[1]-a[1])*r/2)**2+Math.cos(a[1]*r)*Math.cos(b[1]*r)*Math.sin((b[2]-a[2])*r/2)**2;return 12742*Math.asin(Math.sqrt(x))}
const cont=c=>c==="US"?"America":"Europe";
/* compare a guess with the answer: [label, text, "g" | "y" | "", arrow] */
function compare(c,a){
  const hc=CO.cities[c.h],ha=CO.cities[a.h],arr=(x,y)=>x===y?"":x<y?"↑":"↓";
  const num=(l,t,x,y,nearBy)=>[l,t,x===y?"g":Math.abs(x-y)<=nearBy?"y":"",arr(x,y)];
  const band=s=>String(s).replace(/,000/g,"k").replace(/bn$/,"bn");
  return [
    ["Country",SHORT[hc[0]]||countryName(hc[0]),hc[0]===ha[0]?"g":cont(hc[0])===cont(ha[0])?"y":"",""],
    ["HQ",c.h.replace(/ \(.*/,""),c.h===a.h?"g":km(hc,ha)<=100?"y":"",""],
    ["Sector",c.s,c.s===a.s?"g":CO.fam[c.s]===CO.fam[a.s]?"y":"",""],
    ["Index",c.x,c.x===a.x?"g":CO.indexFamilies.some(f=>f.includes(c.x)&&f.includes(a.x))?"y":"",""],
    num("Founded",String(c.f),c.f,a.f,10),
    num("Revenue",CO.revBands[c.r],c.r,a.r,1),
    num("Employees",band(CO.empBands[c.e]),c.e,a.e,1)];
}
const SAY={g:"match",y:"close","":"no match"};
function startGuess(){
  const a=CO.by[cur.p.id], G=$("#ddG"), MAX=8; if(!a)throw new Error("missing company");
  let list=(saved()||(result("guess",cur.n)||{}).l||[]).filter(i=>CO.by[i]).slice(0,MAX), over=!!result("guess",cur.n), at=-1, opts=[];
  G.innerHTML=`<div class="dd-find" id="ddFind"><label for="ddI">Your guess <b id="ddLeft"></b></label><input id="ddI" type="text" role="combobox" aria-expanded="false" aria-controls="ddL" aria-autocomplete="list" autocomplete="off" autocapitalize="words" spellcheck="false" enterkeyhint="go" placeholder="Type a company name"><ul class="dd-list" id="ddL" role="listbox" aria-label="Companies" hidden></ul></div>
    <div class="dd-key"><span><i style="background:var(--g)"></i>match</span><span><i style="background:var(--y)"></i>close</span><span><i style="background:var(--n)"></i>no</span><span>↑↓ answer is higher or lower</span></div><div class="dd-rows" id="ddR" aria-live="polite"></div>`;
  const I=$("#ddI"),L=$("#ddL");
  const row=(id,i,fresh)=>{const c=CO.by[id],t=compare(c,a);return `<div class="dd-row${fresh?" new":""}"><h3>${esc(c.n)}<span>${i+1} of ${MAX}</span></h3><div class="dd-ts">${t.map(([l,v,k,r],j)=>`<div class="dd-t ${k}" style="--i:${j}"><small>${l}</small><b${/[^\s-]{14}/.test(v)?` class="lg xl"`:/[^\s]{11}/.test(v)?` class="lg"`:""}>${esc(v)}${r?` <span aria-hidden="true">${r}</span>`:""}</b><span class="dd-vh">${SAY[k]}${r?`, the answer is ${r==="↑"?"higher":"lower"}`:""}</span></div>`).join("")}</div></div>`};
  const draw=fresh=>{$("#ddR").innerHTML=list.map((id,i)=>[id,i]).reverse().map(([id,i])=>row(id,i,fresh&&i===list.length-1)).join("");$("#ddLeft").textContent=list.length?`${plural(MAX-list.length,"guess").replace("guesss","guesses")} left`:"8 guesses";$("#ddFind").hidden=over};
  const shut=()=>{L.hidden=true;at=-1;I.setAttribute("aria-expanded","false");I.removeAttribute("aria-activedescendant")};
  const paint=()=>{L.innerHTML=opts.length?opts.map((c,i)=>`<li role="option" id="ddo${i}" data-i="${i}" aria-selected="${i===at}">${esc(c.n)}<small>${esc(countryName(CO.cities[c.h][0]))}</small></li>`).join(""):`<li class="none">Not in our list. Try another company.</li>`;L.hidden=false;I.setAttribute("aria-expanded","true");at>=0?I.setAttribute("aria-activedescendant","ddo"+at):I.removeAttribute("aria-activedescendant")};
  const look=()=>{const q=norm(I.value);if(!q)return shut();
    const s=CO.find.filter(x=>!list.includes(x.c.id)).map(x=>[Math.min(...x.k.map(k=>k===q?0:k.startsWith(q)?1:q.length>1&&k.includes(q)?2:9)),x.c]).filter(x=>x[0]<9).sort((x,y)=>x[0]-y[0]||x[1].n.localeCompare(y[1].n));
    opts=s.slice(0,7).map(x=>x[1]);at=opts.length?0:-1;paint()};
  const pick=c=>{if(!c||over)return;I.value="";shut();list.push(c.id);const win=c.id===a.id;over=win||list.length>=MAX;progress(list.slice());draw(true);
    if(over){const grid=list.map(i=>compare(CO.by[i],a).map(t=>({g:"🟩",y:"🟨"}[t[2]]||"⬜")).join("")).join("\n");I.blur();setTimeout(()=>{if(!cur||cur.p.id!==a.id)return;done(win,list.length,grid);const r=result("guess",cur.n);if(r){r.l=list;write()}},matchMedia("(prefers-reduced-motion: reduce)").matches?0:1000)}};
  I.addEventListener("input",look);I.addEventListener("focus",()=>I.value&&look());I.addEventListener("blur",()=>setTimeout(shut,160));
  I.addEventListener("keydown",e=>{if(e.key==="ArrowDown"||e.key==="ArrowUp"){if(L.hidden||!opts.length)return;e.preventDefault();at=(at+(e.key==="ArrowDown"?1:-1)+opts.length)%opts.length;paint();$("#ddo"+at).scrollIntoView({block:"nearest"})}
    else if(e.key==="Enter"){e.preventDefault();if(!L.hidden&&at>=0)pick(opts[at])}else if(e.key==="Escape")shut()});
  L.addEventListener("pointerdown",e=>e.preventDefault());
  L.addEventListener("click",e=>{const li=e.target.closest("[data-i]");if(li){pick(opts[+li.dataset.i]);if(!over)I.focus()}});
  draw();
}

/* ---------- Finance Connections ---------- */
const SQ=["🟨","🟩","🟦","🟪"];
function startConnections(){
  const gs=cur.p.groups, G=$("#ddG"), where=new Map(); gs.forEach((g,i)=>g.tiles.forEach(t=>where.set(t,i)));
  if(gs.length!==4||where.size!==16)throw new Error("broken puzzle");
  const was=result("connections",cur.n), st=saved()||{tries:was&&was.l||[]};
  let tries=st.tries.filter(t=>t.length===4&&t.every(x=>where.has(x))), sel=[], order=shuffle([...where.keys()],(cur.n||99)*7+3), over=!!was, last=-1;
  const right=t=>t.every(x=>where.get(x)===where.get(t[0])), solved=()=>tries.filter(right).map(t=>where.get(t[0])), miss=()=>tries.filter(t=>!right(t)).length;
  const grp=(i,why)=>`<div class="dd-grp dd-l${i+1}${i===last?" new":""}"><b>${esc(gs[i].name)}</b><span>${gs[i].tiles.map(esc).join(", ")}</span>${why?`<p>${esc(gs[i].explain)}</p>`:""}</div>`;
  const fs=t=>{const w=Math.max(...t.split(/[\s-]+/).map(x=>x.length));return w>11?".68rem":w>9?".78rem":w>7?".9rem":"1rem"};
  function draw(){
    const s=solved(),show=over?[...s,...[0,1,2,3].filter(i=>!s.includes(i))]:s, left=order.filter(t=>!show.includes(where.get(t)));
    G.innerHTML=`${over?"":`<p class="dd-lead">Find four groups of four.</p>`}<div class="dd-solved" aria-live="polite">${show.map(i=>grp(i,over)).join("")}</div>
      ${over?"":`<div class="dd-g" id="ddT" role="group" aria-label="Tiles">${left.map(t=>`<button type="button" aria-pressed="${sel.includes(t)}" style="--fs:${fs(t)}">${esc(t)}</button>`).join("")}</div>
      <div class="dd-mis"><span>Mistakes left</span>${[0,1,2,3].map(i=>`<i class="${i<4-miss()?"":"u"}"></i>`).join("")}<span class="dd-vh">${4-miss()}</span></div>
      <div class="dd-act"><button type="button" class="dd-b" id="ddSh">Shuffle</button><button type="button" class="dd-b" id="ddCl" ${sel.length?"":"disabled"}>Clear</button><button type="button" class="dd-b p" id="ddGo" ${sel.length===4?"":"disabled"}>Submit</button></div>`}`;
    last=-1; if(over)return;
    $$("#ddT button").forEach((b,i)=>b.onclick=()=>{const t=left[i];if(sel.includes(t))sel=sel.filter(x=>x!==t);else if(sel.length<4)sel.push(t);else return toast("Four tiles at most");
      b.setAttribute("aria-pressed",sel.includes(t));$("#ddCl").disabled=!sel.length;$("#ddGo").disabled=sel.length!==4});
    $("#ddSh").onclick=()=>{order=shuffle(order,Math.floor(Math.random()*1e9)+1);draw()};
    $("#ddCl").onclick=()=>{sel=[];draw()};
    $("#ddGo").onclick=go;
  }
  function go(){
    if(sel.length!==4||over)return; const key=t=>t.slice().sort().join("|");
    if(tries.some(t=>key(t)===key(sel)))return toast("You've tried that one");
    const t=sel.slice(); tries.push(t); progress({tries});
    if(right(t)){last=where.get(t[0]);sel=[]}
    else{const c=[0,0,0,0];t.forEach(x=>c[where.get(x)]++);toast(Math.max(...c)===3?"One away":"Not a group")}
    if(solved().length===4||miss()>=4){over=true;const w=solved().length===4;draw();done(w,miss(),tries.map(x=>x.map(y=>SQ[where.get(y)]).join("")).join("\n"));const r=result("connections",cur.n);if(r){r.l=tries;write()}return}
    draw(); if(!right(t)&&$("#ddT"))$("#ddT").classList.add("no");
  }
  draw();
}

window.AFPlay={markup,mount};
})();
