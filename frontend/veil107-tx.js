// VeilPrime v82 wallet memory: the wallet is remembered ONLY after the
// user signs in by clicking Connect, and only for 24 hours from that
// sign-in. Revisits inside the window silently restore the same account
// via eth_accounts; first-ever visits and revisits after 24 hours start
// disconnected (eth_accounts is never read) until the user signs in
// again, which starts a fresh 24 hours. Passive restores do not extend
// the window. Disconnect / account change clears the memory at once.
// Connected pill shows address only (no green dot, no tBNB beside it);
// clicking the address opens a dropdown with copy + disconnect.
// VeilPrime v22 — real wallet-sign transactions on BSC testnet (chain 97).
// Every action encrypts in-browser via the Zama FHE SDK (veil-lib.js, lazy-loaded)
// and submits to the deployed contracts. No mocked/simulated transactions.
(function(){
const C={Token:'0xA3CcF01f83Ba31cC62b3c03ccD10e5Dc406012A0',Vault:'0x9042Cf442aA9e621CBE8B8239153D6F9A1f1347f',Credit:'0xf1e5aAd27116034469F0957A65eA2eDD13549d44',
 Policy:'0x2194eAC7D5585630Af44B3d9d4851926f38846C3',Pool:'0x15B4d5E38Bd7B4d38b9D30DBFD17a4B95789c56A',
 Receipt:'0xc0DB6771De5b944868173a7b7AF52F3a31d8FCB0'};
const ABI={
 Token:['function faucet()','function balanceOf(address) view returns (uint256)',
  'function allowance(address,address) view returns (uint256)','function approve(address,uint256) returns (bool)',
  'function lastClaim(address) view returns (uint256)','function transfer(address,uint256) returns (bool)',
  'function decimals() view returns (uint8)','function symbol() view returns (string)'],
 Vault:['function shield(uint64 amount)','function unshield(uint64 amount)',
  'function balanceOf(address) view returns (bytes32)','function shieldedBalanceOf(address) view returns (uint64)'],
 Credit:['function openPosition(uint64 collateral,bytes32 cashflow,bytes proof)',
  'function borrow(uint64 amt)','function repay(uint64 amt)',
  'function pokeHealth(address user)','function isLiquidatable(address) view returns (bytes32)',
  'function positionHandles(address) view returns (bytes32,bytes32,bytes32,bool)',
  'function positionPlain(address) view returns (uint64,uint64,bool)',
  'function maxBorrow(address) view returns (uint64)',
  'function priceIndex() view returns (uint64)','function ltvBps() view returns (uint64)'],
 Policy:['function setPolicy(bytes32 cap,bytes proof,uint64 minHealthBps,address auditor)',
  'function setAllowlist(address target,bool ok)','function revokeAuditor()',
  'function checkSpend(address user,address target,bytes32 amt,bytes proof) returns (bytes32)',
  'function policyOf(address) view returns (uint64,address,bool)','function allowlisted(address,address) view returns (bool)'],
 Pool:['function submitOrder(bytes32 price,bytes p1,bytes32 qty,bytes p2,bytes32 isBuy,bytes p3)',
  'function closeEpoch()','function epoch() view returns (uint64)','function epochEnds() view returns (uint64)',
  'function orderCount() view returns (uint256)'],
 Receipt:['function issue(bytes32 actionHash,bytes32 disclosedHash) returns (uint256)','function count() view returns (uint256)']};
const page=(location.pathname.split('/').pop()||'index.html').replace('.html','')||'index';
const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
let lib=null,provider=null,signer=null,account=null,fhe=null,busy=false;
const dismissToast=()=>{const t=$('#toast');if(t){t.classList.remove('show','on');clearTimeout(t._h)}};
const toast=m=>{const t=$('#toast');if(t){t.textContent=m;t.classList.add('show','on');clearTimeout(t._h);t._h=setTimeout(dismissToast,String(m).length>90?6000:4000)}};
/* v107: one card per tx hash, newest first. The pending card updates
   in place to confirmed — never a duplicate pending+confirmed pair. */
function logTx(label,hash,state){
 const log=$('#tx-log');if(!log)return;
 const key=hash?String(hash).toLowerCase():null;
 let d=key?log.querySelector('[data-tx-hash="'+key+'"]'):null;
 if(!d){d=document.createElement('div');d.className='row tx-card';
  if(key)d.dataset.txHash=key;
  d.innerHTML='<span class="mono tx-card-label"></span><b class="tx-card-meta"></b>';
  log.prepend(d);}
 d.querySelector('.tx-card-label').textContent=label;
 const meta=d.querySelector('.tx-card-meta');meta.textContent='';
 if(hash){const a=document.createElement('a');a.target='_blank';a.rel='noopener';
  a.href='https://testnet.bscscan.com/tx/'+hash;
  a.textContent=hash.slice(0,10)+'\u2026'+hash.slice(-6);meta.appendChild(a);
  meta.appendChild(document.createTextNode(' '));}
 const st=document.createElement('span');st.className='tx-card-state';
 st.textContent=state;meta.appendChild(st);
 d.dataset.txState=state;
 return d;}
function setStatus(m){const e=$('#tx-status');if(e)e.textContent=m;toast(m)}
function redirectWithStatus(url,m){try{sessionStorage.setItem('veil-pending-status',m)}catch(e){}
 setStatus(m);setTimeout(()=>{location.href=url},900)}
async function loadLib(){
 if(lib)return lib;setStatus('Loading FHE library…');
 await new Promise((res,rej)=>{const s=document.createElement('script');s.src='veil-lib.js';s.onload=res;s.onerror=()=>rej(new Error('FHE library failed to load'));document.head.appendChild(s)});
 lib=window.__veilLib;lib.setFhevmRuntimeConfig({singleThread:true});return lib}

let walletBal=null;
const trunc=a=>a?a.slice(0,6)+'\u2026'+a.slice(-4):'';
function fmtBal(wei){if(wei===null||wei===undefined)return'';
 const v=Number(BigInt(wei))/1e18;if(!isFinite(v))return'';
 const d=v>=1?3:(v>=0.001?4:6);return v.toFixed(d).replace(/0+$/,'').replace(/\.$/,'.0')+' tBNB'}
const WALLET_MEMORY_KEY='veilprime-wallet-memory';
const WALLET_MEMORY_MS=24*60*60*1000;
function walletMemory(){
 try{
  sessionStorage.removeItem('veilprime-wallet-initiated');
  const raw=localStorage.getItem(WALLET_MEMORY_KEY);
  if(!raw)return null;
  const m=JSON.parse(raw),now=Date.now();
  const ok=m&&typeof m.account==='string'&&/^0x[0-9a-fA-F]{40}$/.test(m.account)
   &&Number.isFinite(m.signedInAt)&&m.signedInAt<=now+5*60*1000
   &&now<m.signedInAt+WALLET_MEMORY_MS;
  if(!ok){localStorage.removeItem(WALLET_MEMORY_KEY);
   if(m&&Number.isFinite(m.signedInAt)&&now>=m.signedInAt+WALLET_MEMORY_MS)
    window.__veilWalletExpired=true;
   return null}
  return{account:m.account,signedInAt:m.signedInAt,expiresAt:m.signedInAt+WALLET_MEMORY_MS};
 }catch(e){try{localStorage.removeItem(WALLET_MEMORY_KEY)}catch(_){}return null}}
function rememberWallet(acct){
 try{const now=Date.now();
  localStorage.setItem(WALLET_MEMORY_KEY,JSON.stringify({account:acct,signedInAt:now,expiresAt:now+WALLET_MEMORY_MS}));
  window.__veilWalletExpired=false}catch(e){}}
function forgetWallet(){try{localStorage.removeItem(WALLET_MEMORY_KEY);
 sessionStorage.removeItem('veilprime-wallet-initiated')}catch(e){}}

// ---- v106 wallet dropdown Send / Receive ----
// tBNB faucet balance may not show in a wallet app on the wrong network,
// so the dropdown itself can receive (QR + copy) and send tBNB / vUSD.
const BSC_TESTNET={chainId:'0x61',chainName:'BSC Testnet',
 rpcUrls:['https://data-seed-prebsc-1-s1.binance.org:8545'],
 nativeCurrency:{name:'tBNB',symbol:'tBNB',decimals:18},
 blockExplorerUrls:['https://testnet.bscscan.com']};
let ddAsset='tBNB',ddState={vusd:null,shielded:null,tbnbWei:null,chainId:null,gasPriceWei:null};
const isAddr=a=>/^0x[0-9a-fA-F]{40}$/.test(String(a||'').trim());
function parseTbnb(str){ // decimal string -> wei BigInt, null if invalid
 const m=String(str||'').trim().replace(/,/g,'').match(/^(\d*)(?:\.(\d{0,18}))?$/);
 if(!m||(!m[1]&&!m[2]))return null;
 const whole=m[1]||'0',frac=(m[2]||'').padEnd(18,'0');
 return BigInt(whole)*10n**18n+BigInt(frac||'0')}
function fmtWei(wei){ // wei -> trimmed decimal string
 const w=BigInt(wei),whole=w/10n**18n,frac=(w%10n**18n).toString().padStart(18,'0').replace(/0+$/,'');
 return whole.toString()+(frac?'.'+frac:'')}
function gasBufferWei(){ // 21000 gas at 2x current price, floor 0.00001 tBNB
 const gp=ddState.gasPriceWei||100000000n;
 const buf=21000n*gp*2n;return buf>10000000000000n?buf:10000000000000n}
// Pure validation: returns {ok,error,asset,to,amountWei|amountVusd,tx}.
// tx is the unsigned transaction the wallet would sign.
function validateSend(asset,toRaw,amountRaw,bal){
 const to=String(toRaw||'').trim();
 if(!isAddr(to))return{ok:false,error:'Recipient is not a valid wallet address. Check it and try again. Nothing was sent.'};
 if(/^0x0+$/.test(to))return{ok:false,error:'Recipient is the zero address. Nothing was sent.'};
 if(account&&to.toLowerCase()===account.toLowerCase())
  return{ok:false,error:'That is your own address. Enter the recipient wallet instead. Nothing was sent.'};
 if(asset==='vUSD'){
  const raw=String(amountRaw||'').trim().replace(/,/g,'');
  if(!/^\d+$/.test(raw)||BigInt(raw)<=0n)
   return{ok:false,error:'Enter a whole vUSD amount above 0 (vUSD has 0 decimals). Nothing was sent.'};
  const amt=BigInt(raw);
  if(bal.vusd!==null&&bal.vusd!==undefined&&amt>BigInt(bal.vusd))
   return{ok:false,error:'Insufficient vUSD: wallet holds '+Number(bal.vusd).toLocaleString('en-US')+' vUSD. Claim from the faucet first. Nothing was sent.'};
  if(bal.tbnbWei!==null&&bal.tbnbWei!==undefined&&BigInt(bal.tbnbWei)<=0n)
   return{ok:false,error:'No tBNB for gas. Receive free tBNB on BSC Testnet first, then send vUSD. Nothing was sent.'};
  const data='0xa9059cbb'+to.slice(2).toLowerCase().padStart(64,'0')+amt.toString(16).padStart(64,'0');
  return{ok:true,asset,to,amountVusd:amt,tx:{to:C.Token,data,value:'0x0'}}}
 const wei=parseTbnb(amountRaw);
 if(wei===null||wei<=0n)return{ok:false,error:'Enter a tBNB amount above 0, for example 0.0001. Nothing was sent.'};
 if(bal.tbnbWei!==null&&bal.tbnbWei!==undefined){
  const have=BigInt(bal.tbnbWei),fee=21000n*(bal.gasPriceWei||100000000n);
  if(wei>have)return{ok:false,error:'Insufficient tBNB: wallet holds '+fmtWei(have)+' tBNB on BSC Testnet. Nothing was sent.'};
  if(wei+fee>have)return{ok:false,error:'Amount leaves nothing for gas. Max sendable now is about '+fmtWei(have>gasBufferWei()?have-gasBufferWei():0n)+' tBNB. Nothing was sent.'}}
 return{ok:true,asset:'tBNB',to,amountWei:wei,tx:{to,value:'0x'+wei.toString(16),data:'0x'}}}
// QR encoder: byte mode, version 4, EC level M (62-byte capacity, address is 42).
// Self-contained, no CDN. Returns an SVG string.
function qrSvg(text){
 const GF_EXP=new Array(512),GF_LOG=new Array(256);
 for(let i=0,x=1;i<255;i++){GF_EXP[i]=x;GF_LOG[x]=i;x<<=1;if(x&0x100)x^=0x11d}
 for(let i=255;i<512;i++)GF_EXP[i]=GF_EXP[i-255];
 const gmul=(a,b)=>a&&b?GF_EXP[GF_LOG[a]+GF_LOG[b]]:0;
 function rsGen(n){let poly=[1];for(let i=0;i<n;i++){const nxt=new Array(poly.length+1).fill(0);
   for(let j=0;j<poly.length;j++){nxt[j]^=gmul(poly[j],GF_EXP[i]);nxt[j+1]^=poly[j]}poly=nxt}return poly}
 function rsEc(data,n){const gen=rsGen(n),res=new Array(n).fill(0);
  for(const b of data){const factor=b^res.shift();res.push(0);
   for(let i=0;i<n;i++)res[i]^=gmul(gen[i],factor)}return res}
 const bytes=[...new TextEncoder().encode(text)];
 const bits=[];const push=(v,n)=>{for(let i=n-1;i>=0;i--)bits.push((v>>i)&1)};
 push(0b0100,4);push(bytes.length,8);bytes.forEach(b=>push(b,8));
 const dataCw=64; // V4-M: 2 blocks x 32 data codewords
 push(0,Math.min(4,dataCw*8-bits.length));
 while(bits.length%8)bits.push(0);
 const cw=[];for(let i=0;i<bits.length;i+=8){let v=0;for(let j=0;j<8;j++)v=(v<<1)|bits[i+j];cw.push(v)}
 for(let i=0;cw.length<dataCw;i++)cw.push(i%2?0x11:0xec);
 const blocks=[cw.slice(0,32),cw.slice(32,64)],ecs=blocks.map(b=>rsEc(b,18));
 const final=[];for(let i=0;i<32;i++)blocks.forEach(b=>final.push(b[i]));
 for(let i=0;i<18;i++)ecs.forEach(e=>final.push(e[i]));
 const size=33,mod=Array.from({length:size},()=>new Array(size).fill(null));
 const set=(x,y,v)=>{if(x>=0&&x<size&&y>=0&&y<size)mod[y][x]=v};
 function finder(x0,y0){for(let dy=-1;dy<8;dy++)for(let dx=-1;dx<8;dx++){
   const x=x0+dx,y=y0+dy;if(x<0||x>=size||y<0||y>=size)continue;
   const edge=dx===0||dx===6||dy===0||dy===6,core=dx>=2&&dx<=4&&dy>=2&&dy<=4;
   set(x,y,(dx===-1||dx===7||dy===-1||dy===7)?0:(edge||core)?1:0)}}
 finder(0,0);finder(size-7,0);finder(0,size-7);
 for(let i=8;i<size-8;i++){set(i,6,i%2?0:1);set(6,i,i%2?0:1)}
 for(let dy=-2;dy<=2;dy++)for(let dx=-2;dx<=2;dx++)
  set(26+dx,26+dy,(Math.max(Math.abs(dx),Math.abs(dy))!==1)?1:0);
 set(8,size-8,1); // dark module
 for(let i=0;i<9;i++){if(mod[8][i]===null)set(i,8,0);if(mod[i][8]===null)set(8,i,0)}
 for(let i=0;i<8;i++){if(mod[8][size-1-i]===null)set(size-1-i,8,0);if(mod[size-1-i][8]===null)set(8,size-1-i,0)}
 const dataBits=[];final.forEach(b=>{for(let i=7;i>=0;i--)dataBits.push((b>>i)&1)});
 let bi=0,up=true;
 for(let x=size-1;x>0;x-=2){if(x===6)x--;
  for(let i=0;i<size;i++){const y=up?size-1-i:i;
   for(const xx of[x,x-1])if(mod[y][xx]===null)
    set(xx,y,bi<dataBits.length?dataBits[bi++]:0)}up=!up}
 const masks=[(x,y)=>(x+y)%2===0,(x,y)=>y%2===0,(x,y)=>x%3===0,
  (x,y)=>(x+y)%3===0,(x,y)=>(Math.floor(y/2)+Math.floor(x/3))%2===0,
  (x,y)=>((x*y)%2+(x*y)%3)===0,(x,y)=>(((x*y)%2+(x*y)%3)%2)===0,
  (x,y)=>(((x+y)%2+(x*y)%3)%2)===0];
 function formatBits(mask){let d=mask; // EC level M indicator = 00
  let rem=d<<10;for(let i=0;i<5;i++)rem=(rem<<1)^(((rem>>14)&1)?0x537:0);
  return ((d<<10)|(rem&0x3ff))^0x5412}
 // Function modules (finder/timing/alignment/format) are not masked.
 const func=Array.from({length:size},()=>new Array(size).fill(false));
 const mark=(x,y)=>{if(x>=0&&x<size&&y>=0&&y<size)func[y][x]=true};
 for(let dy=-1;dy<8;dy++)for(let dx=-1;dx<8;dx++){mark(dx,dy);mark(size-7+dx,dy);mark(dx,size-7+dy)}
 for(let i=0;i<size;i++){mark(i,6);mark(6,i)}
 for(let dy=-2;dy<=2;dy++)for(let dx=-2;dx<=2;dx++)mark(26+dx,26+dy);
 for(let i=0;i<9;i++){mark(i,8);mark(8,i)}
 for(let i=0;i<8;i++){mark(size-1-i,8);mark(8,size-1-i)}
 mark(8,size-8);
 let best=null,bestScore=1e18;
 for(let mask=0;mask<8;mask++){
  const m=mod.map(row=>row.slice());
  for(let y=0;y<size;y++)for(let x=0;x<size;x++)
   if(!func[y][x]&&masks[mask](x,y))m[y][x]^=1;
  const fb=formatBits(mask),bit=i=>(fb>>i)&1;
  for(let i=0;i<=5;i++)m[i][8]=bit(i);
  m[7][8]=bit(6);m[8][8]=bit(7);m[8][7]=bit(8);
  for(let i=9;i<15;i++)m[8][14-i]=bit(i);
  for(let i=0;i<8;i++)m[8][size-1-i]=bit(i);
  for(let i=8;i<15;i++)m[size-15+i][8]=bit(i);
  m[size-8][8]=1;
  let score=0;
  for(let y=0;y<size;y++){let run=1;for(let x=1;x<size;x++){if(m[y][x]===m[y][x-1])run++;else{if(run>=5)score+=run-2;run=1}}if(run>=5)score+=run-2}
  for(let x=0;x<size;x++){let run=1;for(let y=1;y<size;y++){if(m[y][x]===m[y-1][x])run++;else{if(run>=5)score+=run-2;run=1}}if(run>=5)score+=run-2}
  let dark=0;m.forEach(r=>r.forEach(v=>dark+=v));
  score+=Math.abs(dark*100/(size*size)-50)*2;
  if(score<bestScore){bestScore=score;best=m}}
 let rects='';
 best.forEach((row,y)=>row.forEach((v,x)=>{if(v)rects+='<rect x="'+(x+2)+'" y="'+(y+2)+'" width="1" height="1"/>'}));
 return '<svg class="wallet-qr" viewBox="0 0 '+(size+4)+' '+(size+4)+'" role="img" aria-label="QR code for your wallet address"><rect width="'+(size+4)+'" height="'+(size+4)+'" fill="#fff"/><g fill="#0a0b0d">'+rects+'</g></svg>'}
async function switchToBscTestnet(){
 if(!window.ethereum||!window.ethereum.request)throw new Error('No wallet found.');
 try{await window.ethereum.request({method:'wallet_switchEthereumChain',params:[{chainId:'0x61'}]})}
 catch(e){if(e&&(e.code===4902||/unrecognized|not added|unknown chain/i.test(e.message||'')))
   await window.ethereum.request({method:'wallet_addEthereumChain',params:[BSC_TESTNET]});
  else throw e}
 signer=null;provider=null;fhe=null; // rebind signer on the new chain
 await refreshNetworkRow();refreshBalance();refreshDropdownBalances()}
async function currentChainId(){
 if(!window.ethereum||!window.ethereum.request)return null;
 try{return await window.ethereum.request({method:'eth_chainId'})}catch(e){return null}}
async function refreshNetworkRow(){
 ddState.chainId=await currentChainId();
 if(!walletMenu)return;
 const row=walletMenu.querySelector('[data-dd-network]');
 const btn=walletMenu.querySelector('[data-wallet-switch]');
 const ok=ddState.chainId==='0x61';
 if(row)row.textContent=ok?'BSC Testnet (chain 97)':
  'Wrong network ('+(ddState.chainId?parseInt(ddState.chainId,16):'unknown')+') — switch to BSC Testnet (97) to see/send tBNB';
 if(btn)btn.style.display=ok?'none':'';
 return ok}
function ddStatus(m,hash){
 if(walletMenu){const e=walletMenu.querySelector('[data-dd-status]');
  if(e)e.innerHTML=m+(hash?' <a target="_blank" rel="noopener" href="https://testnet.bscscan.com/tx/'+hash+'">View tx</a>':'')}
 toast(m)}
async function copyText(t){
 try{await navigator.clipboard.writeText(t);return true}catch(e){
  try{const ta=document.createElement('textarea');ta.value=t;ta.style.position='fixed';ta.style.opacity='0';
   document.body.appendChild(ta);ta.select();document.execCommand('copy');ta.remove();return true}catch(_){return false}}}
async function walletSend(){
 const toEl=walletMenu.querySelector('[data-send-to]'),
       amtEl=walletMenu.querySelector('[data-send-amt]');
 await refreshDropdownBalances();
 const v=validateSend(ddAsset,toEl.value,amtEl.value,ddState);
 if(!v.ok){ddStatus(v.error);return}
 if(await currentChainId()!=='0x61'){
  ddStatus('Wallet is on the wrong network. Tap Switch / add BSC Testnet first. Nothing was sent.');
  refreshNetworkRow();return}
 await ensure();
 const label='Send '+(ddAsset==='vUSD'?Number(v.amountVusd).toLocaleString('en-US')+' vUSD':fmtWei(v.amountWei)+' tBNB')+' to '+trunc(v.to);
 ddStatus(label+': confirm in your wallet…');
 const r=await send(label,()=>ddAsset==='vUSD'
   ?contract('Token',1).transfer(v.to,v.amountVusd)
   :signer.sendTransaction({to:v.to,value:v.amountWei}));
 ddStatus(label+' confirmed on BSC Testnet.',r.hash);
 amtEl.value='';await refreshDropdownBalances();refreshBalance()}

let walletMenu=null;
function closeWalletMenu(){if(walletMenu)walletMenu.remove();walletMenu=null;
 const prof=$('.profile');if(prof)prof.setAttribute('aria-expanded','false')}
function toggleWalletMenu(){if(walletMenu){closeWalletMenu();return}
 const prof=$('.profile');if(!prof||!account)return;
 walletMenu=document.createElement('div');walletMenu.className='wallet-menu';walletMenu.setAttribute('role','menu');
 walletMenu.innerHTML='<div class="wallet-menu-head"><span>Connected wallet</span><b class="mono">'+trunc(account)+'</b><small data-dd-network>BSC Testnet (chain 97)</small></div>'+
  '<div class="wallet-menu-balances">'+
  '<div class="wallet-menu-row"><span>vUSD balance</span><b class="mono" data-dd-vusd>reading…</b></div>'+
  '<div class="wallet-menu-row"><span>Shielded vUSD</span><b class="mono" data-dd-shielded>reading…</b></div>'+
  '<div class="wallet-menu-row"><span>tBNB (gas)</span><b class="mono" data-dd-tbnb>reading…</b></div>'+
  '<small class="wallet-menu-note">vUSD is a faucet-minted test stable, no real value. tBNB is gas only. If tBNB does not show in your wallet app, it is on the wrong network — use Receive / Send here on BSC Testnet.</small></div>'+
  '<button type="button" class="wallet-menu-item" data-wallet-switch style="display:none">Switch / add BSC Testnet</button>'+
  '<div class="wallet-menu-section"><div class="wallet-menu-title">Receive</div>'+
  '<div class="wallet-qr-wrap">'+qrSvg(account)+'</div>'+
  '<div class="wallet-menu-addr mono" data-dd-address>'+account+'</div>'+
  '<small class="wallet-menu-note">Send tBNB or vUSD to this address on BSC Testnet (chain 97) only.</small>'+
  '<button type="button" class="wallet-menu-item" data-wallet-copy>Copy address</button></div>'+
  '<div class="wallet-menu-section"><div class="wallet-menu-title">Send</div>'+
  '<div class="wallet-send-assets" role="group" aria-label="Asset to send">'+
  '<button type="button" data-send-asset="tBNB" class="'+(ddAsset==='tBNB'?'on':'')+'">tBNB</button>'+
  '<button type="button" data-send-asset="vUSD" class="'+(ddAsset==='vUSD'?'on':'')+'">vUSD</button></div>'+
  '<label class="wallet-send-label">Recipient address<input class="wallet-send-input mono" data-send-to placeholder="0x…" autocomplete="off" spellcheck="false"></label>'+
  '<label class="wallet-send-label"><span>Amount (<span data-send-unit>'+ddAsset+'</span>)</span><span class="wallet-send-amtrow"><input class="wallet-send-input" data-send-amt placeholder="0.0" inputmode="decimal" autocomplete="off"><button type="button" class="wallet-send-max" data-send-max>Max</button></span></label>'+
  '<small class="wallet-menu-note" data-send-hint></small>'+
  '<button type="button" class="wallet-menu-item wallet-send-btn" data-wallet-send>Send</button>'+
  '<div class="wallet-menu-status" data-dd-status role="status"></div></div>'+
  '<button type="button" class="wallet-menu-item" data-wallet-addvusd>Add vUSD to wallet</button>'+
  '<button type="button" class="wallet-menu-item danger" data-wallet-disconnect>Disconnect wallet</button>';
 document.body.appendChild(walletMenu);
 const r=prof.getBoundingClientRect();
 walletMenu.style.top=(r.bottom+8)+'px';
 walletMenu.style.right=Math.max(12,innerWidth-r.right)+'px';
 prof.setAttribute('aria-expanded','true');
 const hint=()=>{const h=walletMenu.querySelector('[data-send-hint]');if(!h)return;
  h.textContent=ddAsset==='tBNB'
   ?'Max leaves a gas buffer. Balance: '+(ddState.tbnbWei!==null?fmtWei(ddState.tbnbWei)+' tBNB':'reading…')
   :'Whole vUSD only (0 decimals). Balance: '+(ddState.vusd!==null?Number(ddState.vusd).toLocaleString('en-US')+' vUSD':'reading…')+' · needs tBNB for gas'};
 walletMenu._hint=hint;hint();
 walletMenu.querySelectorAll('[data-send-asset]').forEach(b=>b.onclick=()=>{
  ddAsset=b.dataset.sendAsset;
  walletMenu.querySelectorAll('[data-send-asset]').forEach(x=>x.classList.toggle('on',x===b));
  walletMenu.querySelector('[data-send-unit]').textContent=ddAsset;
  walletMenu.querySelector('[data-send-amt]').placeholder=ddAsset==='tBNB'?'0.0':'0';
  hint()});
 walletMenu.querySelector('[data-send-max]').onclick=async()=>{
  await refreshDropdownBalances();const amt=walletMenu.querySelector('[data-send-amt]');
  if(ddAsset==='tBNB'){const have=ddState.tbnbWei||0n,buf=gasBufferWei();
   amt.value=have>buf?fmtWei(have-buf):'0';
   ddStatus(have>buf?'Max set, gas buffer kept.':'Balance too low to send after gas buffer.')}
  else{amt.value=ddState.vusd!==null?String(ddState.vusd):'0';ddStatus('Max vUSD set. You still need tBNB for gas.')}
  hint()};
 walletMenu.querySelector('[data-wallet-copy]').onclick=async()=>{
  const ok=await copyText(account);
  ddStatus(ok?'Address copied: '+account:account)};
 walletMenu.querySelector('[data-wallet-switch]').onclick=guard(async()=>{
  await switchToBscTestnet();ddStatus('On BSC Testnet (chain 97). tBNB balance refreshed.')});
 walletMenu.querySelector('[data-wallet-send]').onclick=guard(walletSend);
 walletMenu.querySelector('[data-wallet-addvusd]').onclick=guard(async()=>{
  if(!window.ethereum||!window.ethereum.request)throw new Error('No wallet found.');
  const added=await window.ethereum.request({method:'wallet_watchAsset',
   params:{type:'ERC20',options:{address:C.Token,symbol:'vUSD',decimals:0}}});
  ddStatus(added?'vUSD added to your wallet.':'vUSD not added — check your wallet prompt.')});
 walletMenu.querySelector('[data-wallet-disconnect]').onclick=guard(disconnectWallet);
 refreshNetworkRow();refreshDropdownBalances().then(hint)}
async function disconnectWallet(){closeWalletMenu();
 // Ask the wallet to revoke this site's account permission where supported;
 // unsupported wallets still get a full local disconnect below.
 if(window.ethereum&&window.ethereum.request){
  try{await window.ethereum.request({method:'wallet_revokePermissions',params:[{eth_accounts:{}}]})}catch(e){}}
 account=null;signer=null;provider=null;fhe=null;walletBal=null;forgetWallet();
 setConnectedUI(false);
 const w=$('#tx-wallet');if(w)w.textContent='Not connected';
 setStatus('Wallet disconnected.');
 document.dispatchEvent(new CustomEvent('veil-wallet-disconnected'))}
function renderProfile(){const prof=$('.profile');if(!prof)return;
 const label=prof.querySelector('.wallet-label')||prof.querySelector('span:last-child');
 // v70: no green dot, no tBNB beside the address.
 prof.querySelectorAll('.wallet-dot,.wallet-bal').forEach(e=>e.remove());
 if(account){prof.classList.add('connected');
  if(label){label.classList.add('wallet-label');label.textContent=trunc(account)}
  let chev=prof.querySelector('.wallet-chev');
  if(!chev){chev=document.createElement('span');chev.className='wallet-chev';chev.setAttribute('aria-hidden','true');
   chev.innerHTML='<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>';
   prof.appendChild(chev)}
  prof.setAttribute('aria-label','Wallet connected '+account+'. Open wallet menu');
  prof.setAttribute('aria-haspopup','menu');prof.setAttribute('aria-expanded',walletMenu?'true':'false');
  prof.title=account+' \u00b7 BSC testnet (97)'}
 else{closeWalletMenu();prof.classList.remove('connected');
  const chev=prof.querySelector('.wallet-chev');if(chev)chev.remove();
  if(label){label.classList.remove('wallet-label');label.textContent='Connect Wallet'}
  prof.removeAttribute('aria-haspopup');prof.removeAttribute('aria-expanded');
  prof.setAttribute('aria-label','Connect wallet');
  prof.title='Connect wallet (BSC testnet)'}}
async function refreshBalance(){if(!account||!window.ethereum||!window.ethereum.request)return;
 try{const hex=await window.ethereum.request({method:'eth_getBalance',params:[account,'latest']});
  walletBal=BigInt(hex);renderProfile()}catch(e){}}
function setConnectedUI(on){document.body.classList.toggle('wallet-connected',!!on);
 renderProfile()}
async function detectConnected(){
 const memory=walletMemory();
 if(!memory){ // first visit, disconnected, or 24h sign-in expired: stay disconnected
  if(window.__veilWalletExpired){const st=$('#tx-status');
   if(st)st.textContent='Wallet sign-in expired after 24 hours. Connect your wallet to sign in again.'}
  return}
 if(!window.ethereum||!window.ethereum.request)return;
 try{const accs=await window.ethereum.request({method:'eth_accounts'});
  if(accs&&accs[0]&&accs[0].toLowerCase()===memory.account.toLowerCase()){
   account=accs[0];setConnectedUI(true);refreshBalance();
   const w=$('#tx-wallet');if(w)w.textContent=account+' \u00b7 BSC testnet (97)';
   const st=$('#tx-status');if(st&&!window.__veilPendingStatus)st.textContent='Wallet reconnected on BSC testnet. Sign-in remembered until '+
    new Date(memory.expiresAt).toLocaleString('en-GB')+'.';
   document.dispatchEvent(new CustomEvent('veil-wallet-connected',{detail:{account}}))}
  else{forgetWallet();
   const st=$('#tx-status');if(st)st.textContent=accs&&accs[0]
    ?'Wallet account changed since sign-in. Connect your wallet to sign in again.'
    :'Wallet is locked or no longer authorised. Connect your wallet to sign in again.'}}
 catch(e){}}
async function connect(){
 setStatus('Connecting wallet\u2026');
 await loadLib();
 setStatus('Confirm the connection in your wallet\u2026');
 if(!window.ethereum)throw new Error('No wallet found. Install MetaMask or another EVM wallet, then connect on BSC testnet.');
 try{await window.ethereum.request({method:'wallet_switchEthereumChain',params:[{chainId:'0x61'}]})}
 catch(e){await window.ethereum.request({method:'wallet_addEthereumChain',params:[{chainId:'0x61',chainName:'BSC Testnet',rpcUrls:['https://bsc-testnet-rpc.publicnode.com'],nativeCurrency:{name:'tBNB',symbol:'tBNB',decimals:18},blockExplorerUrls:['https://testnet.bscscan.com']}]})}
 provider=new lib.BrowserProvider(window.ethereum);
 const accs=await provider.send('eth_requestAccounts',[]);
 account=accs[0];signer=await provider.getSigner();rememberWallet(account);setConnectedUI(true);
 document.dispatchEvent(new CustomEvent('veil-wallet-connected',{detail:{account}}));
 const bal=await Promise.race([provider.getBalance(account),new Promise(r=>setTimeout(()=>r(null),8000))]);
 if(bal!==null){walletBal=bal;renderProfile()}
 const w=$('#tx-wallet');if(w)w.textContent=account+(bal===null?'':' · '+Number(lib.formatEther(bal)).toFixed(6)+' tBNB')+' · BSC testnet (97)';
 if(bal!==null&&bal<50000000000000n)setStatus('Connected, but tBNB is very low. Get free tBNB from a BSC testnet faucet before signing.');
 else setStatus('Wallet connected on BSC testnet. Sign-in remembered for 24 hours.');
 return account}
async function ensure(){
 if(signer)return signer;
 const memory=walletMemory();
 if(account&&memory&&memory.account.toLowerCase()===account.toLowerCase()
    &&window.ethereum&&window.ethereum.request){
  try{
   const chainId=await window.ethereum.request({method:'eth_chainId'});
   if(chainId==='0x61'){
    await loadLib();
    provider=new lib.BrowserProvider(window.ethereum);
    const s=await provider.getSigner(account);
    if((await s.getAddress()).toLowerCase()===account.toLowerCase()){signer=s;return signer}
   }
  }catch(e){signer=null;provider=null}
 }
 await connect();return signer}
async function fheClient(){
 if(fhe)return fhe;await ensure();
 fhe=lib.createFhevmClient({provider,chain:lib.bscTestnet,
  options:{keyVerification:{chain:lib.sepolia,client:new lib.JsonRpcProvider('https://ethereum-sepolia-rpc.publicnode.com',11155111)}}});
 return fhe}
async function encrypt(contract,values){
 const c=await fheClient();const t0=Date.now();
 setStatus('Encrypting in your browser via Zama FHE. This can take about 40 seconds. Your wallet prompt comes after encryption, keep this tab open.');
 const tick=setInterval(()=>{const e=$('#tx-status');if(e)e.textContent='Still encrypting in your browser… '+Math.round((Date.now()-t0)/1000)+'s elapsed. Wallet prompt comes after encryption, keep this tab open.'},5000);
 try{return await c.encryptValues({contractAddress:contract,userAddress:account,values})}
 finally{clearInterval(tick)}}
const u64=v=>({type:'uint64',value:BigInt(Math.round(v))});
const bool=v=>({type:'bool',value:!!v});
async function send(label,fn){
 if(busy)throw new Error('A transaction is already in progress.');
 busy=true;try{await ensure();setStatus(label+': confirm in your wallet…');
  const tx=await fn();logTx(label,tx.hash,'pending');setStatus(label+' submitted, waiting for confirmation…');
  const r=await tx.wait();if(r.status!==1)throw new Error(label+' reverted on-chain.');
  logTx(label,tx.hash,'confirmed');setStatus(label+' confirmed on BSC testnet.');refreshBalance();
  document.dispatchEvent(new CustomEvent('veil-tx',{detail:{label,hash:tx.hash}}));return r}
 finally{busy=false}}
const contract=(name,withSigner)=>new lib.Contract(C[name],ABI[name],withSigner?signer:provider);
const num=(el,label)=>{const v=parseFloat(String(el&&el.value||'').replace(/,/g,''));if(!isFinite(v)||v<=0){if(el){el.scrollIntoView({behavior:'smooth',block:'center'});el.style.outline='2px solid var(--blue,#0052ff)';setTimeout(()=>{el.focus();setTimeout(()=>el.style.outline='',2400)},400)}throw new Error('Enter '+(label||'an amount')+' first. Nothing is pre-filled and no transaction has been sent yet.')}return v};
function guard(fn){return async()=>{try{await fn()}catch(e){
 const m=(e&&(e.shortMessage||e.reason||e.message))||String(e);
 const friendly=/insufficient shielded/i.test(m)?'Insufficient shielded vUSD balance. Claim vUSD from the faucet and shield it in the Vault first. Nothing was sent.'
  :/exceeds LTV/i.test(m)?'That borrow exceeds the 75% LTV limit for your collateral. Borrow less. Nothing was sent.'
  :/faucet cooldown/i.test(m)?'Faucet already claimed. You can claim another 100,000 vUSD after the 1-hour cooldown.'
  :/insufficient token|insufficient allowance/i.test(m)?'Not enough vUSD in your wallet for that shield amount. Claim vUSD from the faucet first. Nothing was sent.'
  :/no debt/i.test(m)?'No outstanding debt to repay.'
  :/no position/i.test(m)?'No credit position yet. Open a position first.'
  :/no policy/i.test(m)?'No policy yet. Save a policy first.'
  :/epoch closed/i.test(m)?'That epoch just closed. Close the epoch, then submit again.'
  :/epoch open/i.test(m)?'Epoch is still open. Wait for it to end, then close it.'
  :/reject|denied/i.test(m)?'Signature rejected in wallet. Nothing sent.'
  :/insufficient funds/i.test(m)?'Not enough tBNB for gas. Claim free tBNB from a BSC testnet faucet, then try again. Nothing was sent.'
  :/already in progress/i.test(m)?'A transaction is already in progress. Wait for it to finish.'
  :/timeout|timed out|network|fetch failed|failed to fetch/i.test(m)?'Network or FHE relayer timed out. Check your connection and try again. If a wallet prompt already confirmed, check the transaction log before retrying.'
  :/FHE library failed/i.test(m)?'FHE library failed to load. Reload the page and try again.'
  :/No wallet found/i.test(m)?m
  :/Enter .* first/i.test(m)?m
  :'Something went wrong and nothing was confirmed. '+m.slice(0,160);
 setStatus(friendly);console.error(e)}}}
// ---- precondition guards (v98): never send a tx that will revert ----
async function hasPosition(){await ensure();const pos=await contract('Credit').positionHandles(account);return !!pos[3]}
async function requirePosition(){
 if(await hasPosition())return true;
 setStatus('No credit position yet. Open a position first.');
 const open=document.querySelector('[data-tx="openPosition"]');
 const coll=$('#tx-coll');
 if(coll){coll.scrollIntoView({behavior:'smooth',block:'center'});setTimeout(()=>coll.focus(),350)}
 else if(open){open.scrollIntoView({behavior:'smooth',block:'center'});setTimeout(()=>open.focus(),350)}
 else if(page!=='credit'){redirectWithStatus('credit.html','No credit position yet. Open a position first.')}
 return false}
async function requirePolicy(){
 await ensure();const pol=await contract('Policy').policyOf(account);
 if(pol[2])return true;
 setStatus('No policy yet. Save a policy first.');
 if(page!=='policy')redirectWithStatus('policy.html','No policy yet. Save a policy first.');
 return false}
async function refreshPositionState(){
 const btns=$$('[data-tx="borrow"],[data-tx="repay"],[data-tx="health"]');
 if(!btns.length)return;
 if(!account){btns.forEach(b=>{b.removeAttribute('data-gated');b.classList.remove('needs-position')});return}
 try{const ok=await hasPosition();
  btns.forEach(b=>{b.classList.toggle('needs-position',!ok);
   if(ok)b.removeAttribute('data-gated');else b.setAttribute('data-gated','no-position');
   b.title=ok?'':'No credit position yet. Open a position first.'});
  if(!ok){const st=$('#tx-status');if(st&&!st.textContent)st.textContent='No credit position yet. Open a position first.'}
 }catch(e){}}
document.addEventListener('veil-wallet-connected',()=>refreshPositionState());
document.addEventListener('veil-wallet-disconnected',()=>refreshPositionState());
document.addEventListener('veil-tx',()=>refreshPositionState());

// ---- v104 vUSD balances (test stable; tBNB is gas only) ----
const fmtV=n=>Number(n).toLocaleString('en-US')+' vUSD';
async function readBalances(){
 await ensure();
 const [walletV,shielded,pos,maxB]=await Promise.all([
  contract('Token').balanceOf(account),contract('Vault').shieldedBalanceOf(account),
  contract('Credit').positionPlain(account),contract('Credit').maxBorrow(account)]);
 return{walletV:Number(walletV),shielded:Number(shielded),
  coll:Number(pos[0]),debt:Number(pos[1]),exists:!!pos[2],maxBorrow:Number(maxB)}}
async function refreshBalances(){
 if(!account)return;
 try{if(walletBal!==null&&walletBal!==undefined){const e=walletMenu.querySelector('[data-dd-tbnb]');if(e)e.textContent=fmtBal(walletBal)||'0 tBNB'}
  const b=await readBalances();
  const set=(sel,v)=>document.querySelectorAll(sel).forEach(e=>e.textContent=v);
  set('[data-vusd-wallet]',fmtV(b.walletV));set('[data-vusd-shielded]',fmtV(b.shielded));
  set('[data-pos-coll]',b.exists?fmtV(b.coll):'no position');
  set('[data-pos-debt]',b.exists?fmtV(b.debt):'no position');
  set('[data-max-borrow]',b.exists?fmtV(b.maxBorrow):'no position');
 }catch(e){}}
async function refreshDropdownBalances(){
 if(!account)return;
 try{const b=await readBalances();
  ddState.vusd=b.walletV;ddState.shielded=b.shielded;
  if(window.ethereum&&window.ethereum.request){
   const[hex,gp]=await Promise.all([
    window.ethereum.request({method:'eth_getBalance',params:[account,'latest']}),
    window.ethereum.request({method:'eth_gasPrice',params:[]}).catch(()=>null)]);
   walletBal=BigInt(hex);ddState.tbnbWei=walletBal;
   if(gp)ddState.gasPriceWei=BigInt(gp)}
  if(walletMenu){const set=(sel,v)=>{const e=walletMenu.querySelector(sel);if(e)e.textContent=v};
   set('[data-dd-vusd]',fmtV(b.walletV));set('[data-dd-shielded]',fmtV(b.shielded));
   if(walletBal!==null&&walletBal!==undefined)set('[data-dd-tbnb]',fmtBal(walletBal)||'0 tBNB');
   if(walletMenu._hint)walletMenu._hint()}
 }catch(e){}}
document.addEventListener('veil-wallet-connected',()=>{refreshBalances();refreshDropdownBalances()});
document.addEventListener('veil-tx',()=>{refreshBalances();refreshDropdownBalances()});
setInterval(()=>{if(account){refreshBalances();refreshDropdownBalances()}},15000);
// ---- actions ----
const actions={
 async faucet(){await ensure();
  await send('Claim 100,000 vUSD (test stable, minted on claim)',()=>contract('Token',1).faucet());
  const b=await readBalances();
  setStatus('100,000 vUSD minted to your wallet. Wallet balance: '+fmtV(b.walletV)+'. Shield it in the Vault to use it as collateral. vUSD is a test stable with no real value; tBNB is only for gas.')},
 async shield(){const amt=num($('#tx-shield-amt'),'a shield amount in vUSD');await ensure();
  const b=await readBalances();
  if(amt>b.walletV){setStatus('Insufficient vUSD in wallet: you hold '+fmtV(b.walletV)+' but tried to shield '+fmtV(amt)+'. Claim vUSD from the faucet first. Nothing was sent.');
   const btn=document.querySelector('[data-tx="faucet"]');if(btn){btn.scrollIntoView({behavior:'smooth',block:'center'});setTimeout(()=>btn.focus(),350)}return}
  const allowance=await contract('Token').allowance(account,C.Vault);
  if(allowance<BigInt(Math.round(amt))){
   setStatus('Step 1 of 2: approve the Vault to pull '+fmtV(amt)+' from your wallet.');
   await send('Approve Vault for '+fmtV(amt),()=>contract('Token',1).approve(C.Vault,BigInt(Math.round(amt))))}
  setStatus('Step 2 of 2: shielding '+fmtV(amt)+' into vault custody.');
  await send('Shield '+fmtV(amt)+' into vault',()=>contract('Vault',1).shield(BigInt(Math.round(amt))));
  const b2=await readBalances();
  setStatus('Shielded. Shielded balance: '+fmtV(b2.shielded)+'. Wallet vUSD: '+fmtV(b2.walletV)+'. You can now open a position up to your shielded balance.')},
 async unshield(){const amt=num($('#tx-shield-amt'),'an unshield amount in vUSD');await ensure();
  const b=await readBalances();
  if(amt>b.shielded){setStatus('Insufficient shielded vUSD: shielded balance is '+fmtV(b.shielded)+'. Nothing was sent.');return}
  await send('Unshield '+fmtV(amt)+' to wallet',()=>contract('Vault',1).unshield(BigInt(Math.round(amt))))},
 async openPosition(){
  const collEl=$('#tx-coll'),cashEl=$('#tx-cash');
  const collV=parseFloat(String(collEl&&collEl.value||'').replace(/,/g,''));
  const cashV=parseFloat(String(cashEl&&cashEl.value||'').replace(/,/g,''));
  if(!isFinite(collV)||collV<=0||!isFinite(cashV)||cashV<=0){
   const missing=!isFinite(collV)||collV<=0?collEl:cashEl;
   setStatus('Step 1: enter collateral in vUSD and cashflow below (for example 50000 and 25000), then tap Confirm open position. Collateral must already be shielded in the Vault. Nothing is pre-filled and no transaction has been sent yet.');
   if(missing){missing.scrollIntoView({behavior:'smooth',block:'center'});
    missing.style.outline='2px solid var(--blue,#0052ff)';
    setTimeout(()=>{missing.focus();setTimeout(()=>missing.style.outline='',2400)},400)}
   return}
  await ensure();
  const b=await readBalances();
  if(collV>b.shielded){
   setStatus('Insufficient shielded vUSD: shielded balance is '+fmtV(b.shielded)+' but collateral is '+fmtV(collV)+'. Claim vUSD from the faucet and shield it in the Vault first. No transaction was sent.');
   if(collEl){collEl.scrollIntoView({behavior:'smooth',block:'center'});
    collEl.style.outline='2px solid var(--blue,#0052ff)';
    setTimeout(()=>{collEl.focus();setTimeout(()=>collEl.style.outline='',2400)},400)}
   return}
  setStatus('Step 2: encrypting cashflow in your browser. Collateral '+fmtV(collV)+' is debited from your shielded balance. This can take about 40 seconds. Your wallet prompt comes after encryption, keep this tab open.');
  const enc=await encrypt(C.Credit,[u64(cashV)]);
  setStatus('Step 3: encryption done. Confirm Open position in your wallet.');
  await send('Open credit position with '+fmtV(collV)+' collateral',()=>contract('Credit',1).openPosition(BigInt(Math.round(collV)),enc.encryptedValues[0],enc.inputProof));
  const b2=await readBalances();
  setStatus('Position opened. Collateral: '+fmtV(b2.coll)+'. Max borrow at 75% LTV: '+fmtV(b2.maxBorrow)+'. Shielded balance left: '+fmtV(b2.shielded)+'.')},
 async borrow(){if(!await requirePosition())return;const amt=num($('#tx-amt'),'a borrow amount in vUSD');
  const b=await readBalances();
  if(amt>b.maxBorrow){setStatus('Borrow exceeds the 75% LTV limit: max borrow now is '+fmtV(b.maxBorrow)+' against '+fmtV(b.coll)+' collateral with '+fmtV(b.debt)+' debt. Nothing was sent.');return}
  await send('Borrow '+fmtV(amt)+' (75% LTV enforced)',()=>contract('Credit',1).borrow(BigInt(Math.round(amt))));
  const b2=await readBalances();
  setStatus('Borrowed '+fmtV(amt)+' into your shielded balance. Debt: '+fmtV(b2.debt)+'. Shielded balance: '+fmtV(b2.shielded)+'.')},
 async repay(){if(!await requirePosition())return;const amt=num($('#tx-amt'),'a repay amount in vUSD');
  const b=await readBalances();
  if(b.debt<=0){setStatus('No outstanding debt to repay.');return}
  const paid=Math.min(amt,b.debt);
  if(paid>b.shielded){setStatus('Insufficient shielded vUSD to repay: shielded balance is '+fmtV(b.shielded)+' but repayment needs '+fmtV(paid)+'. Shield more vUSD first. Nothing was sent.');return}
  await send('Repay '+fmtV(paid),()=>contract('Credit',1).repay(BigInt(Math.round(amt))));
  const b2=await readBalances();
  setStatus('Repaid '+fmtV(paid)+'. Debt left: '+fmtV(b2.debt)+'. Shielded balance: '+fmtV(b2.shielded)+'.')},
 async health(){if(!await requirePosition())return;
  await send('Health check (pokeHealth)',()=>contract('Credit',1).pokeHealth(account));
  try{const h=await contract('Credit').isLiquidatable(account);
   const c=await fheClient();const res=await c.decryptPublicValues({encryptedValues:[h]});
   const v=res[0]&&(res[0].value!==undefined?res[0].value:res[0]);
   setStatus('is_liquidatable = '+String(v)+' (only this boolean decrypts).');
   const liq=$('#liq');if(liq){liq.textContent='is_liquidatable: '+String(v).toUpperCase();liq.className=v?'bad mono':'ok mono'}document.querySelectorAll('[data-live="my-liquidatable"]').forEach(e=>e.textContent=v?'YES':'No')
  }catch(e){setStatus('Health check confirmed. Public decrypt pending relayer — try again shortly.')}},
 async order(){await ensure();
  const price=num($('#tx-price'),'a limit price'),qty=num($('#tx-qty'),'an order size');
  const buyBtn=$$('.seg button')[0];const isBuy=!buyBtn||buyBtn.classList.contains('on');
  const pool=contract('Pool');
  if(Math.floor(Date.now()/1000)>=Number(await pool.epochEnds())){
   setStatus('Epoch ended. Closing it first, then sealing your order…');
   await send('Close epoch',()=>contract('Pool',1).closeEpoch())}
  const enc=await encrypt(C.Pool,[u64(price*100),u64(qty),bool(isBuy)]);
  if(Math.floor(Date.now()/1000)>=Number(await pool.epochEnds()))
   await send('Close epoch',()=>contract('Pool',1).closeEpoch());
  await send('Sealed '+(isBuy?'BUY':'SELL')+' order (encrypted)',()=>contract('Pool',1).submitOrder(
   enc.encryptedValues[0],enc.inputProof,enc.encryptedValues[1],enc.inputProof,enc.encryptedValues[2],enc.inputProof));
  const n=await pool.orderCount();setStatus('Order sealed on-chain. Total sealed orders: '+n.toString())},
 async closeEpoch(){await ensure();
  const ends=Number(await contract('Pool').epochEnds());const left=ends-Math.floor(Date.now()/1000);
  if(left>0){setStatus('Epoch is still open. It can be closed in about '+left+'s.');return}
  await send('Close epoch',()=>contract('Pool',1).closeEpoch())},
 async policy(){await ensure();
  const cap=num($('#tx-cap'),'a daily cap'),hf=num($('#tx-minhf'),'a minimum health factor');
  const sel=$('#tx-scope');const scope=sel?sel.selectedIndex:0;
  const audEl=$('#tx-auditor');const audRaw=audEl?audEl.value.trim():'';
  if(audRaw&&!/^0x[0-9a-fA-F]{40}$/.test(audRaw))throw new Error('Auditor address is not a valid wallet address. Fix it or leave it empty, then save again. Nothing was sent.');
  const auditor=audRaw||'0x0000000000000000000000000000000000000000';
  const enc=await encrypt(C.Policy,[u64(cap)]);
  await send('Save policy (encrypted cap)',()=>contract('Policy',1).setPolicy(enc.encryptedValues[0],enc.inputProof,BigInt(Math.round(hf*10000)),auditor));
  const targets=scope===1?[C.Pool]:scope===2?[C.Credit]:[C.Pool,C.Credit,C.Vault];
  for(const t of targets)await send('Allowlist '+t.slice(0,8)+'…',()=>contract('Policy',1).setAllowlist(t,true))},
 async preflight(){if(!await requirePolicy())return;
  const amt=num($('#tx-amt'),'a pre-flight amount');
  const enc=await encrypt(C.Policy,[u64(amt)]);
  await send('Pre-flight spend check (encrypted)',()=>contract('Policy',1).checkSpend(account,C.Pool,enc.encryptedValues[0],enc.inputProof));
  await actions.receipt('preflight')},
 async receipt(kind){await ensure();await loadLib();
  const a=lib.keccak256(lib.toUtf8Bytes('veilprime:'+(kind||page)+':'+account+':'+Date.now()));
  const d=lib.keccak256(lib.toUtf8Bytes('disclosed:policy-compliance-only'));
  const r=await send('Issue privacy receipt',()=>contract('Receipt',1).issue(a,d));
  const n=await contract('Receipt').count();
  setStatus('Receipt issued on-chain. Total receipts: '+n.toString());
  return r},
 async revokeAuditor(){if(!await requirePolicy())return;
  const pol=await contract('Policy').policyOf(account);
  if(!pol[1]||/^0x0+$/.test(pol[1])){setStatus('No auditor view key is set on your policy. Nothing to revoke.');return}
  await send('Revoke auditor view key',()=>contract('Policy',1).revokeAuditor())},
 async exportReceipt(){const r=await actions.receipt('export');
  const data={project:'VeilPrime',network:'BSC testnet (97)',wallet:account,tx:r.hash,
   contracts:C,exportedAt:new Date().toISOString(),note:'Privacy receipt issued on-chain; amounts stay FHE-encrypted.'};
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));
  a.download='veilprime-receipt.json';a.click();setStatus('Receipt issued on-chain and exported as JSON.')}
};
// ---- live transaction panel (same card design as v21) ----
// v55: one button per action. Canonical buttons already on each page
// (hero on index/credit, in-form button elsewhere) are NOT repeated here;
// only actions with no other button are injected.
const FIELDS={
 index:[],
 credit:[['openPosition','Confirm open position'],['borrow','Borrow'],['repay','Repay'],['health','Health check']],
 pool:[['closeEpoch','Close epoch']],
 nym:[],
 vault:[],
 policy:[['revokeAuditor','Revoke auditor key']],
 receipts:[['receipt','Issue receipt only']]};
const INPUTS={
 credit:'<div class="mono" style="font-size:11px;color:var(--mut);margin-bottom:8px">Base currency: Veil USD (vUSD), a faucet-minted test stable with no real value. tBNB is gas only.<br>Wallet: <b data-vusd-wallet>connect wallet</b> · Shielded: <b data-vusd-shielded>connect wallet</b><br>Position collateral: <b data-pos-coll>—</b> · Debt: <b data-pos-debt>—</b> · Max borrow (75% LTV): <b data-max-borrow>—</b></div><label>Collateral (vUSD, from shielded balance)<input class="inp num" id="tx-coll" placeholder="e.g. 50000" inputmode="numeric"></label><label>Cashflow (encrypted, attested income)<input class="inp num" id="tx-cash" placeholder="e.g. 25000" inputmode="numeric"></label><label>Borrow / repay amount (vUSD)<input class="inp num" id="tx-amt" placeholder="Enter amount in vUSD"></label>',
 policy:'<label>Auditor view-key address (optional)<input class="inp" id="tx-auditor" placeholder="0x… leave empty for none" autocomplete="off" spellcheck="false"></label>',
 nym:'<label>Pre-flight spend amount (encrypted)<input class="inp num" id="tx-amt" placeholder="Enter amount"></label>'};
function inject(){
 const anchor=document.querySelector('.live-panel')||document.querySelector('.hero');if(!anchor)return;
 const p=document.createElement('section');
 if(page==='index'){
  p.className='live-panel tx-panel';
  p.innerHTML='<div class="live-head"><div><h2><span class="livedot"></span>Live transaction · BSC testnet</h2>'+
   '<p class="desc">Real wallet-sign transactions against the deployed VeilPrime contracts. Amounts are FHE-encrypted in your browser before signing. You need a little free tBNB for gas.</p></div>'+
   '</div>'+
   '<div class="mono" id="tx-wallet" style="font-size:10.5px;color:var(--mut)">Not connected</div>'+

   '<div id="tx-status" role="status" style="font-size:11px;color:var(--mut);margin-top:10px">Connect a wallet above to transact. Every action signs a real testnet transaction.</div>'+
   '<div class="feed" id="tx-log"></div>';
 }else{
  // Page-specific actions stay, without the repeated Live transaction card.
  p.className='tx-actions';
  p.innerHTML=(INPUTS[page]?'<div class="tx-inputs">'+INPUTS[page]+'</div>':'')+
   ((FIELDS[page]&&FIELDS[page].length)?'<div class="tx-btns">'+FIELDS[page].map(f=>'<button class="cta" data-tx="'+f[0]+'">'+f[1]+'</button>').join('')+'</div>':'')+
   '<div class="mono" id="tx-wallet" style="font-size:10.5px;color:var(--mut);margin-top:8px">Not connected</div>'+
   '<div id="tx-status" role="status" style="font-size:11px;color:var(--mut);margin-top:6px"></div>'+
   '<div class="feed" id="tx-log"></div>';
 }
 /* v107 placement (Sethman 2026-12-24): the whole connected-wallet
    activity block sits below "Contracts live". On Vault that is the
    Contracts live panel; on the homepage the Live transaction panel
    goes at the end of main, below the contracts band. Other pages keep
    their action block where it was. */
 const contractsPanel=[...document.querySelectorAll('.panel')].find(el=>{
  const h=el.querySelector('h2');return h&&/^Contracts live/.test(h.textContent.trim())});
 if(page==='vault'&&contractsPanel){p.classList.add('tx-below-contracts');contractsPanel.after(p)}
 else if(page==='index'){const main=document.querySelector('main.wrap');
  if(main)main.appendChild(p);else anchor.after(p)}
 else anchor.after(p);
 $$('[data-tx]').forEach(b=>b.onclick=guard(()=>actions[b.dataset.tx]()));
}
inject();
try{const pending=sessionStorage.getItem('veil-pending-status');
 if(pending){sessionStorage.removeItem('veil-pending-status');window.__veilPendingStatus=pending;setStatus(pending)}}catch(e){}
const prof=$('.profile');if(prof){prof.style.cursor='pointer';prof.title='Connect wallet (BSC testnet)';
 prof.onclick=guard(async()=>{if(account){toggleWalletMenu();return}return connect()})}
document.addEventListener('pointerdown',e=>{dismissToast();if(walletMenu&&!e.target.closest('.wallet-menu')&&!e.target.closest('.profile'))closeWalletMenu()},true);
document.addEventListener('keydown',e=>{if(e.key==='Escape'){closeWalletMenu();dismissToast()}});
addEventListener('resize',closeWalletMenu);
if(window.ethereum&&window.ethereum.on){window.ethereum.on('accountsChanged',()=>{signer=null;account=null;fhe=null;walletBal=null;forgetWallet();setConnectedUI(false);document.dispatchEvent(new CustomEvent('veil-wallet-disconnected'));const w=$('#tx-wallet');if(w)w.textContent='Account changed \u2014 reconnect to transact.';const st=$('#tx-status');if(st)st.textContent='Account changed \u2014 reconnect to transact.'});
 if(window.ethereum.on)window.ethereum.on('chainChanged',()=>{signer=null;provider=null;fhe=null;refreshBalance();refreshBalances();refreshDropdownBalances();refreshNetworkRow()});
 window.ethereum.on('disconnect',()=>{signer=null;account=null;fhe=null;walletBal=null;forgetWallet();setConnectedUI(false);document.dispatchEvent(new CustomEvent('veil-wallet-disconnected'));const w=$('#tx-wallet');if(w)w.textContent='Not connected';const st=$('#tx-status');if(st)st.textContent='Wallet disconnected.'})}
setInterval(()=>{if(account&&!walletMemory()){
 signer=null;account=null;provider=null;fhe=null;walletBal=null;setConnectedUI(false);
 const w=$('#tx-wallet');if(w)w.textContent='Not connected';
 setStatus('Wallet sign-in expired after 24 hours. Connect your wallet to sign in again.');
 document.dispatchEvent(new CustomEvent('veil-wallet-disconnected'))}},30000);
detectConnected();
window.__veilTx={logTx,actions,connect,disconnectWallet,C,readBalances,refreshBalances,setConnectedUI,detectConnected,renderProfile,refreshBalance,ensure,walletMemory,hasPosition,requirePosition,refreshPositionState,validateSend,qrSvg,parseTbnb,fmtWei,gasBufferWei,toggleWalletMenu,refreshDropdownBalances,ddState:()=>ddState};
refreshPositionState();
})();
