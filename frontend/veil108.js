/* v82 wallet memory (24 hours): a wallet is remembered ONLY after the
   user has signed in by clicking Connect. Manual sign-in stores
   {account, signedInAt} in localStorage; revisits within 24 hours of that
   sign-in may silently restore via eth_accounts. A first-ever visit, a
   visit after the 24 hours have passed, a disconnect, or an account
   change never auto-connects: eth_accounts is not read and the user must
   click Connect (sign in) again, which starts a fresh 24 hours. Passive
   restores do not extend the window. The old v81 session flag is removed
   and never converted into memory, so existing users sign in once more. */
const VEIL_WALLET_MEMORY_KEY='veilprime-wallet-memory';
const VEIL_WALLET_MEMORY_MS=24*60*60*1000;
function veilWalletMemory(){
 try{
  sessionStorage.removeItem('veilprime-wallet-initiated');
  const raw=localStorage.getItem(VEIL_WALLET_MEMORY_KEY);
  if(!raw)return null;
  const m=JSON.parse(raw),now=Date.now();
  const ok=m&&typeof m.account==='string'&&/^0x[0-9a-fA-F]{40}$/.test(m.account)
   &&Number.isFinite(m.signedInAt)&&m.signedInAt<=now+5*60*1000
   &&now<m.signedInAt+VEIL_WALLET_MEMORY_MS;
  if(!ok){
   localStorage.removeItem(VEIL_WALLET_MEMORY_KEY);
   if(m&&Number.isFinite(m.signedInAt)&&now>=m.signedInAt+VEIL_WALLET_MEMORY_MS)
    window.__veilWalletExpired=true;
   return null}
  return{account:m.account,signedInAt:m.signedInAt,expiresAt:m.signedInAt+VEIL_WALLET_MEMORY_MS};
 }catch(e){try{localStorage.removeItem(VEIL_WALLET_MEMORY_KEY)}catch(_){}return null}}
veilWalletMemory();
// VeilPrime v82 (from v81) — live data only.
// Sources: BSC testnet RPC (contract reads, blocks, gas, measured latency),
// Binance public market API (BNB/USDT). Anything not yet fetched shows
// "reading…"/"unavailable"; wallet-specific state shows connect prompts.
const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
if(localStorage.veilTheme==='light')document.body.classList.add('light');
function dismissToast(){const t=$('#toast');if(t){t.classList.remove('show','on');clearTimeout(t._h)}}
function toast(m){const t=$('#toast');if(t){t.textContent=m;t.classList.add('show','on');clearTimeout(t._h);t._h=setTimeout(dismissToast,String(m).length>90?6000:4000)}}
// v102: tap/click anywhere instantly dismisses status; control action still runs (capture, no preventDefault)
document.addEventListener('pointerdown',()=>dismissToast(),true);
document.addEventListener('keydown',e=>{if(e.key==='Escape')dismissToast()});
$$('.seg').forEach(s=>s.addEventListener('click',e=>{if(e.target.tagName!=='BUTTON')return;s.querySelectorAll('button').forEach(b=>b.classList.remove('on'));e.target.classList.add('on')}));
const q=$('#q');if(q)q.oninput=()=>$$('tbody tr').forEach(r=>r.style.display=r.textContent.toLowerCase().includes(q.value.toLowerCase())?'':'none');

const VEIL_CONTRACTS={Vault:'0x9042Cf442aA9e621CBE8B8239153D6F9A1f1347f',Credit:'0xf1e5aAd27116034469F0957A65eA2eDD13549d44',
 Policy:'0x2194eAC7D5585630Af44B3d9d4851926f38846C3',Pool:'0x15B4d5E38Bd7B4d38b9D30DBFD17a4B95789c56A',
 Receipt:'0xc0DB6771De5b944868173a7b7AF52F3a31d8FCB0'};
const RPCS=['https://bsc-testnet-rpc.publicnode.com','https://data-seed-prebsc-1-s1.binance.org:8545'];
const page=(location.pathname.split('/').pop()||'index.html').replace('.html','')||'index';
const fmt=(n,d=2)=>Number(n).toLocaleString('en-US',{minimumFractionDigits:d,maximumFractionDigits:d});
const sgn=n=>(n>=0?'+':'')+fmt(n,2)+'%';
const trunc=a=>a?a.slice(0,6)+'…'+a.slice(-4):'—';
const handle=h=>(!h||/^0x0+$/.test(h))?'none set':h.slice(0,10)+'…'+h.slice(-6);
const REDUCED=matchMedia('(prefers-reduced-motion: reduce)').matches;
const V={closes:[],vols:[],ohlc:[],last:null,chg:null,high:null,low:null,block:null,gas:null,
 blockTx:[],latency:[],live:false,marketLive:false,range:48,mode:'line',
 epoch:null,epochEnds:null,orders:null,receipts:null,priceIdx:null,ltvBps:null,vaultBal:null,
 moduleCredit:null,vaultOwner:null,ordersList:[],ordersReadFailed:false,receiptsList:[],account:null};

async function rpc(method,params){
 for(const base of RPCS){const t0=performance.now();
  try{const r=await fetch(base,{method:'POST',headers:{'content-type':'text/plain'},
   body:JSON.stringify({jsonrpc:'2.0',id:1,method,params})});
   const j=await r.json();if(j.result!==undefined&&j.result!==null){
    V.latency.push(Math.round(performance.now()-t0));if(V.latency.length>40)V.latency.shift();
    return j.result}}catch(e){}}
 return null}
async function rpcBatch(calls){
 for(const base of RPCS){
  try{const r=await fetch(base,{method:'POST',headers:{'content-type':'text/plain'},
   body:JSON.stringify(calls.map((c,i)=>({jsonrpc:'2.0',id:i,method:c[0],params:c[1]})))});
   const j=await r.json();if(Array.isArray(j))return j.sort((a,b)=>a.id-b.id).map(x=>x.result??null)}catch(e){}}
 return calls.map(()=>null)}
const call=(to,data)=>rpc('eth_call',[{to,data},'latest']);
const word=(hex,i)=>hex?hex.slice(2+i*64,2+(i+1)*64):null;
const wNum=(hex,i=0)=>{const w=word(hex,i);return w===null?null:Number(BigInt('0x'+w))};
const wAddr=(hex,i=0)=>{const w=word(hex,i);return w?'0x'+w.slice(24):null};
const wHash=(hex,i=0)=>{const w=word(hex,i);return w?'0x'+w:null};
const padAddr=a=>a.slice(2).toLowerCase().padStart(64,'0');
const padNum=n=>n.toString(16).padStart(64,'0');
function setLive(k,v){document.querySelectorAll(`[data-live="${k}"]`).forEach(e=>{if(e.textContent!==String(v))e.textContent=v})}
const CHART_BLUE='#0052ff';
function setupCanvas(cv,h){const dpr=Math.min(devicePixelRatio||1,2),w=cv.clientWidth||cv.parentElement.clientWidth||300;
 cv.width=w*dpr;cv.height=h*dpr;cv.style.height=h+'px';const c=cv.getContext('2d');c.setTransform(dpr,0,0,dpr,0,0);return[c,w,h]}
function animate(draw){draw(1)} /* v75: charts paint instantly, no non-reference morph */
/* v49 chart-motion: smooth blue area, hairline grid/crosshair, morphing tooltip */
function smoothPath(c,pts){
 if(pts.length<2)return;
 c.moveTo(pts[0][0],pts[0][1]);
 for(let i=0;i<pts.length-1;i++){
  const p0=pts[Math.max(0,i-1)],p1=pts[i],p2=pts[i+1],p3=pts[Math.min(pts.length-1,i+2)];
  c.bezierCurveTo(p1[0]+(p2[0]-p0[0])/6,p1[1]+(p2[1]-p0[1])/6,
                  p2[0]-(p3[0]-p1[0])/6,p2[1]-(p3[1]-p1[1])/6,p2[0],p2[1]);
 }
}
function areaChart(cv,data,h=190,opts={}){
 const[c,w,H]=setupCanvas(cv,h),pad={l:8,r:opts.r??46,t:14,b:10};
 const rawMin=Math.min(...data),rawMax=Math.max(...data),rg0=(rawMax-rawMin)||1;
 const min=rawMin-rg0*.08,max=rawMax+rg0*.08,rg=max-min;
 const X=i=>pad.l+(w-pad.l-pad.r)*(data.length===1?.5:i/(data.length-1));
 const Y=v=>pad.t+(H-pad.t-pad.b)*(1-(v-min)/rg);
 const pts=data.map((v,i)=>[X(i),Y(v),v]);cv._pts=pts;
 const draw=(prog=1,hoverX=null,hoverIdx=-1)=>{
  c.clearRect(0,0,w,H);
  c.font='10px -apple-system,"SF Pro Text","Public Sans",sans-serif';
  c.fillStyle='#5b616e';c.lineWidth=1;
  for(let g=0;g<=3;g++){const v=rawMin+rg0*g/3,y=Y(v);
   c.strokeStyle='rgba(10,11,13,.07)';c.beginPath();
   c.moveTo(pad.l,Math.round(y)+.5);c.lineTo(w-pad.r,Math.round(y)+.5);c.stroke();
   if(pad.r>20)c.fillText(fmt(v,opts.dec??(v<10?2:0)),w-pad.r+8,y+3);}
  c.save();c.beginPath();c.rect(0,0,pad.l+(w-pad.l-pad.r)*prog+4,H);c.clip();
  const gr=c.createLinearGradient(0,pad.t,0,H-pad.b);
  gr.addColorStop(0,'rgba(0,82,255,.22)');gr.addColorStop(.55,'rgba(0,82,255,.09)');gr.addColorStop(1,'rgba(0,82,255,0)');
  c.beginPath();smoothPath(c,pts);c.lineTo(pts[pts.length-1][0],H-pad.b);c.lineTo(pts[0][0],H-pad.b);c.closePath();
  c.fillStyle=gr;c.fill();
  c.beginPath();smoothPath(c,pts);c.strokeStyle=CHART_BLUE;c.lineWidth=2.25;c.lineJoin='round';c.lineCap='round';c.stroke();
  c.restore();
  if(hoverX!==null&&hoverIdx>=0){
   const hp=pts[hoverIdx];
   c.strokeStyle='rgba(0,82,255,.28)';c.lineWidth=1;c.beginPath();
   c.moveTo(Math.round(hoverX)+.5,pad.t);c.lineTo(Math.round(hoverX)+.5,H-pad.b);c.stroke();
   c.beginPath();c.arc(hoverX,hp[1],9,0,7);c.fillStyle='rgba(0,82,255,.14)';c.fill();
   c.beginPath();c.arc(hoverX,hp[1],4,0,7);c.fillStyle='#fff';c.fill();
   c.strokeStyle=CHART_BLUE;c.lineWidth=2;c.stroke();
  }else if(prog>=1){
   const lp=pts[pts.length-1];
   c.beginPath();c.arc(lp[0],lp[1],8,0,7);c.fillStyle='rgba(0,82,255,.13)';c.fill();
   c.beginPath();c.arc(lp[0],lp[1],3.6,0,7);c.fillStyle='#fff';c.fill();
   c.strokeStyle=CHART_BLUE;c.lineWidth=2;c.stroke();
  }
 };
 cv._draw=draw;cv._hoverIdx=-1;cv._hoverX=null;
 animate(p=>draw(p));
}
function lineChart(cv,data,color,h=190,fill=true){areaChart(cv,data,h)}
function candleChart(cv,ohlc,h=190){
 /* Candles kept as an opt-in mode, restyled to the same blue hairline language. */
 const[c,w,H]=setupCanvas(cv,h),pad={l:8,r:46,t:14,b:10};
 const min=Math.min(...ohlc.map(o=>o[2])),max=Math.max(...ohlc.map(o=>o[1])),rg=(max-min)||1;
 const bw=(w-pad.l-pad.r)/ohlc.length,Y=v=>pad.t+(H-pad.t-pad.b)*(1-(v-min)/rg);
 cv._pts=ohlc.map((o,i)=>[pad.l+bw*(i+.5),Y(o[3]),o[3]]);
 const draw=(prog=1,hoverX=null,hoverIdx=-1)=>{
  c.clearRect(0,0,w,H);c.font='10px -apple-system,"SF Pro Text","Public Sans",sans-serif';c.fillStyle='#5b616e';
  for(let g=0;g<=3;g++){const v=min+rg*g/3,y=Y(v);c.strokeStyle='rgba(10,11,13,.07)';c.lineWidth=1;
   c.beginPath();c.moveTo(pad.l,Math.round(y)+.5);c.lineTo(w-pad.r,Math.round(y)+.5);c.stroke();
   c.fillText(fmt(v,0),w-pad.r+8,y+3)}
  c.save();c.beginPath();c.rect(0,0,pad.l+(w-pad.l-pad.r)*prog+4,H);c.clip();
  ohlc.forEach((o,i)=>{const x=pad.l+bw*(i+.5),up=o[3]>=o[0];
   c.strokeStyle=up?'rgba(0,82,255,.75)':'rgba(10,11,13,.35)';c.lineWidth=1;
   c.beginPath();c.moveTo(x,Y(o[1]));c.lineTo(x,Y(o[2]));c.stroke();
   c.fillStyle=up?CHART_BLUE:'#C7CEDA';
   const y1=Y(Math.max(o[0],o[3])),y2=Y(Math.min(o[0],o[3]));
   c.beginPath();c.roundRect(x-Math.max(2,bw*.3),y1,Math.max(4,bw*.6),Math.max(2,y2-y1),2);c.fill()});
  c.restore();
  if(hoverX!==null){c.strokeStyle='rgba(0,82,255,.28)';c.beginPath();
   c.moveTo(Math.round(hoverX)+.5,pad.t);c.lineTo(Math.round(hoverX)+.5,H-pad.b);c.stroke()}
 };
 cv._draw=draw;cv._hoverIdx=-1;cv._hoverX=null;animate(p=>draw(p));
}
function barChart(cv,data,color,h=120,unit=''){
 areaChart(cv,data,h,{r:14,dec:unit===' tx'?0:2});
 const[c,w,H]=[cv.getContext('2d'),cv.clientWidth,h];
 c.fillStyle='#5b616e';c.font='10px -apple-system,"SF Pro Text","Public Sans",sans-serif';
}
function hover(cv,label){
 const tip=cv.parentElement.querySelector('.chart-tip');if(!tip||cv._hoverBound)return;cv._hoverBound=true;
 let active=false;
 cv.addEventListener('pointermove',e=>{
  if(!cv._pts)return;const r=cv.getBoundingClientRect(),x=e.clientX-r.left;
  let idx=0;cv._pts.forEach((p,i)=>{if(Math.abs(p[0]-x)<Math.abs(cv._pts[idx][0]-x))idx=i});
  const best=cv._pts[idx];cv._hoverIdx=idx;
  tip.textContent=label(best[2]);
  const tx=Math.min(r.width-42,Math.max(42,best[0])),ty=cv.offsetTop+Math.max(30,best[1]);
  active=true;tip.classList.add('on');cv._hoverX=tx;if(cv._draw)cv._draw(1,tx,idx);
  tip.style.transform=`translate3d(${tx}px,${ty}px,0) translate(-50%,-118%)`;
 });
 cv.addEventListener('pointerleave',()=>{
  active=false;tip.classList.remove('on');cv._hoverIdx=-1;
  if(cv._draw)cv._draw(1);
 });
}


// ---- inject live strip + live panel ----
const PAGES={
 index:{t:'Live market & chain',d:'BNB/USDT from the public market feed and BSC testnet block activity, fetched live in your browser.',main:'candles'},
 credit:{t:'Live market & chain',d:'Reference market trend and BSC testnet activity. Your position state is read from CreditEngine above.',main:'line'},
 pool:{t:'Live market & chain',d:'Reference market trend and BSC testnet activity while the sealed epoch runs.',main:'candles'},
 nym:{t:'Measured RPC latency',d:'Round-trip latency from your browser to the BSC testnet RPC, sampled live. This is the clearnet path — no mixnet numbers are claimed.',main:'latency'},
 vault:{t:'Live market & chain',d:'Reference market trend and BSC testnet activity. Vault state is read from the contract above.',main:'line'},
 policy:{t:'Live market & chain',d:'Reference market trend and BSC testnet activity. Your policy state is read from PolicyRegistry above.',main:'line'},
 receipts:{t:'Live market & chain',d:'Reference market trend and BSC testnet activity. Receipts above are read from PrivacyReceipt.',main:'line'}};
const cfg=PAGES[page]||PAGES.index;
const hero=document.querySelector('.hero');
if(hero){
 const strip=document.createElement('section');strip.className='live-strip';strip.setAttribute('aria-label','Live data');
 strip.innerHTML=`<div class="ls"><span class="livedot"></span><span id="ls-state">Connecting…</span></div>
  <div class="cell"><div class="k">BNB / USDT</div><div class="v" id="ls-price">—</div></div>
  <div class="cell"><div class="k">24h change</div><div class="v" id="ls-chg">—</div></div>
  <div class="cell"><div class="k">BSC testnet block</div><div class="v" id="ls-block">—</div></div>
  <div class="cell"><div class="k">Gas price</div><div class="v" id="ls-gas">—</div></div>
  <div class="cell"><div class="k">RPC latency</div><div class="v" id="ls-lat">—</div></div>
  <div class="cell"><div class="k">Updated</div><div class="v" id="ls-upd">—</div></div>`;
 hero.after(strip);
 const panel=document.createElement('section');panel.className='live-panel';
 panel.innerHTML=`<div class="live-head"><div><h2><span class="livedot"></span>${cfg.t}</h2><p class="desc">${cfg.d}</p></div>
  <div class="live-tools">
   ${cfg.main==='candles'?'<div class="seg2" id="mode-seg"><button class="on" data-m="line">Area</button><button data-m="candles">Candles</button></div>':''}
   ${cfg.main!=='latency'?'<div class="seg2" id="range-seg"><button data-r="24">24H</button><button class="on" data-r="48">48H</button></div>':''}
  </div></div>
  <div class="live-grid">
   <div class="chart-box"><div class="mini-title"><span id="main-title">BNB / USDT · hourly</span><b id="main-val"></b></div>
    <canvas id="main-chart"></canvas><div class="chart-tip"></div>
    <div class="chart-cap"><span id="cap-l"></span><span id="cap-r"></span></div></div>
   <div><div class="mini-title">BSC testnet · tx per block<b id="side-val"></b></div>
    <div class="chart-box" id="side-box"><canvas id="side-chart"></canvas><div class="chart-tip"></div></div>
    <div class="feed" id="live-feed"></div></div>
  </div>`;
 const stats=document.querySelector('.stats');
 (stats||strip).after(panel);
}
function feedRows(){
 const f=document.getElementById('live-feed');if(!f)return;
 const rows=[
  ['Dark pool epoch',V.epoch===null?'reading…':'#'+V.epoch],
  ['Sealed orders',V.orders===null?'reading…':String(V.orders)],
  ['Receipts issued',V.receipts===null?'reading…':String(V.receipts)],
  ['Credit price index',V.priceIdx===null?'reading…':String(V.priceIdx)],
  ['Vault tBNB (gas only)',V.vaultBal===null?'reading…':fmt(V.vaultBal,6)+' tBNB'],
  ['BNB 24h range',V.low===null?'reading…':'$'+fmt(V.low,0)+' – $'+fmt(V.high,0)]];
 f.innerHTML=rows.map(r=>`<div class="row"><span class="mono">${r[0]}</span><b>${r[1]}</b></div>`).join('');}
function paintMain(){
 const cv=document.getElementById('main-chart');if(!cv)return;
 const title=document.getElementById('main-title'),val=document.getElementById('main-val');
 const capL=document.getElementById('cap-l'),capR=document.getElementById('cap-r');
 if(cfg.main==='latency'){
  title.textContent='RPC round-trip · measured in your browser';
  if(V.latency.length<2){val.textContent='measuring…';capL.textContent='samples: '+V.latency.length;capR.textContent='endpoint: BSC testnet RPC';return}
  lineChart(cv,V.latency,CHART_BLUE,190);hover(cv,v=>fmt(v,0)+' ms');
  val.textContent=fmt(V.latency[V.latency.length-1],0)+' ms';
  capL.textContent='samples: '+V.latency.length;capR.textContent='endpoint: BSC testnet RPC';return}
 title.textContent='BNB / USDT · hourly';
 if(!V.closes.length){val.textContent='connecting…';capL.textContent='source: Binance public API';capR.textContent='';return}
 const n=V.range,closes=V.closes.slice(-n),ohlc=V.ohlc.slice(-n);
 val.innerHTML='$'+fmt(V.last)+' <small class="'+(V.chg>=0?'up':'down')+'">'+sgn(V.chg)+'</small>';
 if(cfg.main==='candles'&&V.mode==='candles')candleChart(cv,ohlc,190);
 else lineChart(cv,closes,CHART_BLUE,190);
 hover(cv,v=>'$'+fmt(v));
 capL.textContent='low $'+fmt(Math.min(...closes));capR.textContent='high $'+fmt(Math.max(...closes))+' · '+n+'h';}
function paintSide(){
 const cv=document.getElementById('side-chart');if(!cv)return;
 const val=document.getElementById('side-val');
 if(V.blockTx.length<2){val.textContent=V.block===null?'connecting…':'#'+V.block.toLocaleString('en-US');return}
 barChart(cv,V.blockTx,CHART_BLUE,120,' tx');
 hover(cv,v=>fmt(v,0)+' tx in block');
 val.textContent='#'+V.block.toLocaleString('en-US');}
function paintStrip(flashIt){
 const set=(id,html)=>{const e=document.getElementById(id);if(!e)return;
  if(e.innerHTML!==html){e.innerHTML=html;if(flashIt){e.classList.remove('flash');void e.offsetWidth;e.classList.add('flash')}}};
 set('ls-price',V.last===null?'—':'$'+fmt(V.last));
 set('ls-chg',V.chg===null?'—':'<span class="'+(V.chg>=0?'up':'down')+'">'+sgn(V.chg)+'</span>');
 set('ls-block',V.block===null?'—':V.block.toLocaleString('en-US'));
 set('ls-gas',V.gas===null?'—':fmt(V.gas,2)+' gwei');
 set('ls-lat',V.latency.length?fmt(V.latency[V.latency.length-1],0)+' ms':'measuring…');
 set('ls-upd',(V.live||V.marketLive)?new Date().toLocaleTimeString('en-GB'):'—');
 const st=document.getElementById('ls-state');
 if(st)st.textContent=(V.live&&V.marketLive)?'Live':(V.live||V.marketLive)?'Live · partial':'Connecting…';}
function paintLiveFields(){
 setLive('epoch',V.epoch===null?'reading…':'#'+V.epoch);
 setLive('orders',V.orders===null?'reading…':V.orders);
 setLive('receipts',V.receipts===null?'reading…':V.receipts);
 setLive('price',V.priceIdx===null?'reading…':V.priceIdx);
 setLive('ltv',V.ltvBps===null?'reading…':fmt(V.ltvBps/100,0)+'%');
 setLive('block',V.block===null?'reading…':V.block.toLocaleString('en-US'));
 setLive('rpc-lat',V.latency.length?fmt(V.latency[V.latency.length-1],0)+' ms':'measuring…');
 setLive('mixnet','Not connected');
 setLive('vault-bal',V.vaultBal===null?'reading…':fmt(V.vaultBal,6)+' tBNB');
 setLive('module-credit',V.moduleCredit===null?'reading…':V.moduleCredit?'Allowed':'Not allowed');
 setLive('vault-owner',V.vaultOwner?trunc(V.vaultOwner):'reading…');
 if(V.epochEnds!==null){
  setLive('epoch-ends',new Date(V.epochEnds*1000).toLocaleString('en-GB'));
  tickEpoch();}
 const inEpoch=V.ordersList.filter(o=>o.epoch===V.epoch).length;
 setLive('orders-epoch',V.orders===null?'reading…':(V.orders>V.ordersList.length?inEpoch+' of last '+V.ordersList.length+' shown':inEpoch));
 const last=V.receiptsList[V.receiptsList.length-1];
 setLive('latest-receipt',last?'#'+last.id:(V.receipts===0?'none yet':'reading…'));
 setLive('latest-receipt-ts',last?new Date(last.ts*1000).toLocaleString('en-GB'):'—');
 setLive('latest-receipt-user',last?trunc(last.user):'—');
 setLive('latest-receipt-action',last?handle(last.actionHash):'—');
 setLive('latest-receipt-disclosed',last?handle(last.disclosedHash):'—');
 setLive('my-receipts',V.account?V.receiptsList.filter(r=>r.user.toLowerCase()===V.account.toLowerCase()).length+(V.receipts>V.receiptsList.length?' (of last '+V.receiptsList.length+')':''):'connect wallet');
}
function tickEpoch(){
 if(V.epochEnds===null)return;
 const left=V.epochEnds-Math.floor(Date.now()/1000);
 setLive('epoch-state',left>0?'ends in '+left+'s':'ended — close epoch to start the next');
}
setInterval(tickEpoch,1000);
function paintTables(){
 const ob=document.getElementById('orders-body');
 if(ob){
  ob.innerHTML=V.ordersList.length?V.ordersList.map(o=>
   `<tr><td class="mono">#${o.id}</td><td class="mono">${trunc(o.trader)}</td><td>#${o.epoch}</td>`+
   `<td class="mono">${handle(o.price)}</td><td class="mono">${handle(o.qty)}</td><td class="mono">${handle(o.side)}</td></tr>`).join('')
   :`<tr><td colspan="6">${V.orders===0?'No sealed orders on-chain yet. Submit the first one above.':V.ordersReadFailed?'Orders could not be read from chain just now. Retrying automatically…':'Reading orders from chain…'}</td></tr>`;}
 const rb=document.getElementById('receipts-body');
 if(rb){
  rb.innerHTML=V.receiptsList.length?[...V.receiptsList].reverse().map(r=>
   `<tr><td class="mono">#${r.id}</td><td class="mono">${trunc(r.user)}</td>`+
   `<td class="mono">${handle(r.actionHash)}</td><td class="mono">${handle(r.disclosedHash)}</td>`+
   `<td>${new Date(r.ts*1000).toLocaleString('en-GB')}</td></tr>`).join('')
   :`<tr><td colspan="5">${V.receipts===0?'No receipts issued yet. Issue the first one above.':'Reading receipts from chain…'}</td></tr>`;}
}
function paintAll(flashIt){paintStrip(flashIt);paintMain();paintSide();feedRows();paintLiveFields();paintTables()}
document.getElementById('range-seg')?.addEventListener('click',e=>{
 if(e.target.tagName!=='BUTTON')return;
 e.currentTarget.querySelectorAll('button').forEach(b=>b.classList.remove('on'));
 e.target.classList.add('on');V.range=+e.target.dataset.r;paintMain()});
document.getElementById('mode-seg')?.addEventListener('click',e=>{
 if(e.target.tagName!=='BUTTON')return;
 e.currentTarget.querySelectorAll('button').forEach(b=>b.classList.remove('on'));
 e.target.classList.add('on');V.mode=e.target.dataset.m;paintMain()});

// ---- chain polling ----
async function pollChain(){
 const[bn,gp,epoch,ends,orders,receipts,price,ltv,bal,mod,owner]=await Promise.all([
  rpc('eth_blockNumber',[]),rpc('eth_gasPrice',[]),
  call(VEIL_CONTRACTS.Pool,'0x900cf0cf'),call(VEIL_CONTRACTS.Pool,'0x48a15a73'),
  call(VEIL_CONTRACTS.Pool,'0x2453ffa8'),call(VEIL_CONTRACTS.Receipt,'0x06661abd'),
  call(VEIL_CONTRACTS.Credit,'0x8460c688'),call(VEIL_CONTRACTS.Credit,'0x276b7377'),
  rpc('eth_getBalance',[VEIL_CONTRACTS.Vault,'latest']),
  call(VEIL_CONTRACTS.Vault,'0xa8ee49fe'+padAddr(VEIL_CONTRACTS.Credit)),
  call(VEIL_CONTRACTS.Vault,'0x8da5cb5b')]);
 if(bn){const n=parseInt(bn,16);
  if(V.block===null||n>V.block){
   if(V.blockTx.length===0){
    const blocks=await rpcBatch(Array.from({length:30},(_,i)=>['eth_getBlockByNumber',['0x'+(n-29+i).toString(16),false]]));
    V.blockTx=blocks.map(b=>b?b.transactions.length:0);
   }else{
    const b=await rpc('eth_getBlockByNumber',[bn,false]);
    if(b){V.blockTx.push(b.transactions.length);if(V.blockTx.length>30)V.blockTx.shift()}}}
  V.block=n;V.live=true}
 if(gp)V.gas=parseInt(gp,16)/1e9;
 if(epoch)V.epoch=wNum(epoch);
 if(ends)V.epochEnds=wNum(ends);
 if(orders)V.orders=wNum(orders);
 if(receipts)V.receipts=wNum(receipts);
 if(price)V.priceIdx=wNum(price);
 if(ltv)V.ltvBps=wNum(ltv);
 if(bal)V.vaultBal=Number(BigInt(bal))/1e18;
 if(mod)V.moduleCredit=wNum(mod)===1;
 if(owner)V.vaultOwner=wAddr(owner);
 await Promise.all([fetchOrders(),fetchReceipts(),pollWallet()]);
 paintAll(true)}
async function fetchOrders(){
 if(V.orders===null)return;
 const n=Math.min(V.orders,50),start=V.orders-n;
 if(!n){V.ordersList=[];return}
 const res=await rpcBatch(Array.from({length:n},(_,i)=>['eth_call',[{to:VEIL_CONTRACTS.Pool,data:'0xa85c38ef'+padNum(start+i)},'latest']]));
 V.ordersReadFailed=!res.some(Boolean);
 V.ordersList=res.map((hex,i)=>hex?{id:start+i,trader:wAddr(hex,0),price:wHash(hex,1),qty:wHash(hex,2),side:wHash(hex,3),epoch:wNum(hex,4)}:null).filter(Boolean)}
async function fetchReceipts(){
 if(V.receipts===null)return;
 const n=Math.min(V.receipts,50),start=V.receipts-n;
 if(!n){V.receiptsList=[];return}
 const res=await rpcBatch(Array.from({length:n},(_,i)=>['eth_call',[{to:VEIL_CONTRACTS.Receipt,data:'0x0f7ee1ec'+padNum(start+i)},'latest']]));
 V.receiptsList=res.map((hex,i)=>hex?{id:start+i,user:wAddr(hex,0),actionHash:wHash(hex,1),disclosedHash:wHash(hex,2),ts:wNum(hex,3)}:null).filter(Boolean)}
async function pollWallet(){
 let acc=null;
 const memory=veilWalletMemory(); // null on first visit / after 24h / after disconnect
 if(memory&&window.ethereum&&window.ethereum.request){
  try{const a=await window.ethereum.request({method:'eth_accounts'});
   if(a&&a[0]&&a[0].toLowerCase()===memory.account.toLowerCase())acc=a[0];
   else if(a)try{localStorage.removeItem(VEIL_WALLET_MEMORY_KEY)}catch(e){}}catch(e){}}
 let qOn=false,qAcc=null;
 try{qOn=localStorage.getItem('veilprime-quantum-mode')==='on';qAcc=localStorage.getItem('veilprime-quantum-account')}catch(e){}
 if(qOn&&qAcc&&/^0x[0-9a-fA-F]{40}$/.test(qAcc))acc=qAcc;
 V.account=acc;V.quantum=qOn&&acc===qAcc;
 setLive('my-wallet',acc?(V.quantum?'Quantum '+trunc(acc):trunc(acc)):'not connected');
 if(!acc){
  setLive('my-position','Connect wallet');setLive('my-position2','connect wallet');
  setLive('my-liquidatable','Connect wallet');
  setLive('my-coll-handle','—');setLive('my-cash-handle','—');setLive('my-debt-handle','—');
  setLive('my-vault','Connect wallet');setLive('my-vault-handle','—');
  setLive('my-policy','Connect wallet');setLive('my-minhealth','—');setLive('my-auditor','—');
  setLive('my-allow-count','—');setLive('allow-pool','—');setLive('allow-credit','—');setLive('allow-vault','—');
  return}
 const[pos,bal,pol,ap,ac,av]=await Promise.all([
  call(VEIL_CONTRACTS.Credit,'0xdb040529'+padAddr(acc)),
  call(VEIL_CONTRACTS.Vault,'0x70a08231'+padAddr(acc)),
  call(VEIL_CONTRACTS.Policy,'0xf514d6e5'+padAddr(acc)),
  call(VEIL_CONTRACTS.Policy,'0x0d8df5c7'+padAddr(acc)+padAddr(VEIL_CONTRACTS.Pool)),
  call(VEIL_CONTRACTS.Policy,'0x0d8df5c7'+padAddr(acc)+padAddr(VEIL_CONTRACTS.Credit)),
  call(VEIL_CONTRACTS.Policy,'0x0d8df5c7'+padAddr(acc)+padAddr(VEIL_CONTRACTS.Vault))]);
 if(pos){const exists=wNum(pos,3)===1;
  setLive('my-position',exists?'Open':'None yet');setLive('my-position2',exists?'yes':'no');
  setLive('my-coll-handle',handle(wHash(pos,0)));setLive('my-cash-handle',handle(wHash(pos,1)));
  setLive('my-debt-handle',handle(wHash(pos,2)));
  if(!exists)setLive('my-liquidatable','No position');
  else if(document.getElementById('liq')&&document.getElementById('liq').textContent==='not checked yet')
   setLive('my-liquidatable','Run health check');}
 if(bal){const h=wHash(bal,0);setLive('my-vault',handle(h)==='none set'?'None yet':'Sealed');setLive('my-vault-handle',handle(h))}
 if(pol){const exists=wNum(pol,2)===1;
  setLive('my-policy',exists?'Saved':'None yet');
  setLive('my-minhealth',exists?fmt(wNum(pol,0)/10000,2):'—');
  const aud=wAddr(pol,1);setLive('my-auditor',exists?(aud&&!/^0x0+$/.test(aud)?trunc(aud):'none set'):'—')}
 const allow=[ap,ac,av].map(x=>x?wNum(x)===1:null);
 setLive('allow-pool',allow[0]===null?'—':allow[0]?'yes':'no');
 setLive('allow-credit',allow[1]===null?'—':allow[1]?'yes':'no');
 setLive('allow-vault',allow[2]===null?'—':allow[2]?'yes':'no');
 setLive('my-allow-count',allow.filter(Boolean).length+' of 3');
}
async function pollMarket(){
 try{const[k,t]=await Promise.all([
  fetch('https://data-api.binance.vision/api/v3/klines?symbol=BNBUSDT&interval=1h&limit=48').then(r=>r.json()),
  fetch('https://data-api.binance.vision/api/v3/ticker/24hr?symbol=BNBUSDT').then(r=>r.json())]);
  if(Array.isArray(k)&&k.length){V.closes=k.map(x=>+x[4]);V.vols=k.map(x=>+x[5]);
   V.ohlc=k.map(x=>[+x[1],+x[2],+x[3],+x[4]])}
  if(t.lastPrice){V.last=+t.lastPrice;V.chg=+t.priceChangePercent;V.high=+t.highPrice;V.low=+t.lowPrice;V.marketLive=true}
  paintAll(true)}catch(e){}}
requestAnimationFrame(function(){paintAll(false);pollChain();pollMarket()});
setInterval(pollChain,8000);setInterval(pollMarket,30000);
document.addEventListener('veil-tx',()=>setTimeout(pollChain,1500));
if(window.ethereum&&window.ethereum.on)window.ethereum.on('accountsChanged',()=>pollWallet());
document.addEventListener('veil-wallet-connected',()=>pollWallet());
document.addEventListener('veil-wallet-disconnected',()=>pollWallet());
document.addEventListener('veil-mode-changed',()=>{pollWallet();pollChain()});
let rsz;addEventListener('resize',()=>{clearTimeout(rsz);rsz=setTimeout(()=>paintAll(false),220)});

/* v75: no entrance/scroll/page animation (Afterhours parity); navigation immediate. */
(function(){
 var ORDER=['index.html','credit.html','pool.html','nym.html','vault.html','policy.html','receipts.html'];
 var here=location.pathname.split('/').pop()||'index.html'; if(!here.endsWith('.html'))here+='.html';
/* v68: prefetch other pages on intent so the click lands instantly */
 var prefetched={};
 function prefetch(href){if(prefetched[href])return;prefetched[href]=1;
   var l=document.createElement('link');l.rel='prefetch';l.as='document';l.href=href;document.head.appendChild(l)}
 document.addEventListener('pointerover',function(ev){
   var a=ev.target.closest&&ev.target.closest('a[href$=".html"]');if(a)prefetch(a.href)},{passive:true});
 document.addEventListener('touchstart',function(ev){
   var a=ev.target.closest&&ev.target.closest('a[href$=".html"]');if(a)prefetch(a.href)},{passive:true});
 document.addEventListener('focusin',function(ev){
   var a=ev.target.closest&&ev.target.closest('a[href$=".html"]');if(a)prefetch(a.href)});
 /* idle-prefetch the other six pages (5-20KB HTML each, assets already
    cached) so every later switch is served from cache */
 var idle=window.requestIdleCallback||function(f){setTimeout(f,1200)};
 idle(function(){ORDER.forEach(function(f){if(f!==here)prefetch(f)})},{timeout:3000});
})();
