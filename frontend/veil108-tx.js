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
let qMode=false,qAccount=null,qKp=null,qBusy=false;try{qMode=localStorage.getItem('veilprime-quantum-mode')==='on';qAccount=localStorage.getItem('veilprime-quantum-account');if(!/^0x[0-9a-fA-F]{40}$/.test(qAccount||''))qAccount=null;const ss=sessionStorage.getItem('veilprime-quantum-seed-session');if(ss&&/^[0-9a-fA-F]{64}$/.test(ss)&&window.ml_dsa65)qKp=window.ml_dsa65.keygen(Uint8Array.from(ss.match(/../g).map(h=>parseInt(h,16))))}catch(e){}
const actorAddress=()=>qMode?qAccount:account;
const dismissToast=()=>{const t=$('#toast');if(t){t.classList.remove('show','on');clearTimeout(t._h)}};
const toast=m=>{const t=$('#toast');if(t){t.textContent=m;t.classList.add('show','on');clearTimeout(t._h);t._h=setTimeout(dismissToast,String(m).length>90?6000:4000)}};
/* v108: one card per tx hash, newest first. The pending card updates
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

// ---- v108 wallet dropdown: simple Send / Receive ----
// Main view: balances + Send + Receive only. Send opens a second view
// inside the card; Receive copies the address.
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
 const selfAddr=actorAddress();if(selfAddr&&to.toLowerCase()===selfAddr.toLowerCase())
  return{ok:false,error:'That is the active '+(qMode?'Quantum account':'wallet')+' address. Enter the recipient instead. Nothing was sent.'};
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
 const ok=ddState.chainId==='0x61';
 walletMenu.querySelectorAll('[data-dd-network]').forEach(row=>row.textContent=ok?'BSC Testnet (chain 97)':
  'Wrong network ('+(ddState.chainId?parseInt(ddState.chainId,16):'unknown')+') — switch to BSC Testnet (97) to see/send tBNB');
 walletMenu.querySelectorAll('[data-wallet-switch]').forEach(btn=>btn.style.display=ok?'none':'');
 return ok}
function ddStatus(m,hash){
 if(walletMenu){walletMenu.querySelectorAll('[data-dd-status]').forEach(e=>
  e.innerHTML=m+(hash?' <a target="_blank" rel="noopener" href="https://testnet.bscscan.com/tx/'+hash+'">View tx</a>':''))}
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
   :signer.sendTransaction({to:v.to,value:v.amountWei}),
   {kind:'core',action:ddAsset==='vUSD'?5:6,amount:ddAsset==='vUSD'?v.amountVusd:v.amountWei,recipient:v.to});
 ddStatus(label+' confirmed on BSC Testnet.',r.hash);
 amtEl.value='';await refreshDropdownBalances();refreshBalance()}

let walletMenu=null;
function closeWalletMenu(){if(walletMenu)walletMenu.remove();walletMenu=null;
 const prof=$('.profile');if(prof)prof.setAttribute('aria-expanded','false')}
function toggleWalletMenu(){if(walletMenu){closeWalletMenu();return}
 const prof=$('.profile');if(!prof||!account)return;
 walletMenu=document.createElement('div');walletMenu.className='wallet-menu';walletMenu.setAttribute('role','menu');
 walletMenu.innerHTML=
  '<div data-dd-view="main">'+
  '<div class="wallet-menu-head"><span>'+(qMode?'Quantum account · wallet pays gas':'Connected wallet')+'</span><b class="mono">'+trunc(actorAddress()||account)+'</b><small data-dd-network>'+(qMode?'Gas payer '+trunc(account)+' · ':'')+'BSC Testnet (chain 97)</small></div>'+
  '<div class="wallet-menu-balances">'+
  '<div class="wallet-menu-row"><span>vUSD balance</span><b class="mono" data-dd-vusd>reading…</b></div>'+
  '<div class="wallet-menu-row"><span>Shielded vUSD</span><b class="mono" data-dd-shielded>reading…</b></div>'+
  '<div class="wallet-menu-row"><span>'+(qMode?'tBNB in Quantum account':'tBNB (gas)')+'</span><b class="mono" data-dd-tbnb>reading…</b></div></div>'+
  '<div class="wallet-q-row"><div class="wallet-q-text"><span>Quantum Mode</span><small data-dd-q-desc>'+(qMode?'On · ML-DSA-65 authorizes, wallet pays gas':'Off · normal wallet account')+'</small></div>'+
  '<button type="button" class="q-switch'+(qMode?' on':'')+'" role="switch" aria-checked="'+!!qMode+'" aria-label="Quantum Mode" data-dd-q-toggle><span class="q-switch-knob" aria-hidden="true"></span></button></div>'+
  '<button type="button" class="wallet-menu-item" data-wallet-switch style="display:none">Switch / add BSC Testnet</button>'+
  '<div class="wallet-menu-actions">'+
  '<button type="button" class="wallet-menu-item wallet-send-btn" data-dd-goto-send>Send</button>'+
  '<button type="button" class="wallet-menu-item" data-wallet-receive>Receive</button></div>'+
  '<div class="wallet-menu-status" data-dd-status role="status"></div>'+
  '<button type="button" class="wallet-menu-item danger" data-wallet-disconnect>Disconnect wallet</button></div>'+
  '<div data-dd-view="send" hidden>'+
  '<div class="wallet-menu-head"><span>Send</span><small data-dd-network>BSC Testnet (chain 97)</small></div>'+
  '<div class="wallet-send-assets" role="group" aria-label="Asset to send">'+
  '<button type="button" data-send-asset="tBNB" class="'+(ddAsset==='tBNB'?'on':'')+'">tBNB</button>'+
  '<button type="button" data-send-asset="vUSD" class="'+(ddAsset==='vUSD'?'on':'')+'">vUSD</button></div>'+
  '<label class="wallet-send-label">Recipient address<input class="wallet-send-input mono" data-send-to placeholder="0x…" autocomplete="off" spellcheck="false"></label>'+
  '<label class="wallet-send-label"><span>Amount (<span data-send-unit>'+ddAsset+'</span>)</span><span class="wallet-send-amtrow"><input class="wallet-send-input" data-send-amt placeholder="0.0" inputmode="decimal" autocomplete="off"><button type="button" class="wallet-send-max" data-send-max>Max</button></span></label>'+
  '<small class="wallet-menu-note" data-send-hint></small>'+
  '<button type="button" class="wallet-menu-item" data-wallet-switch style="display:none">Switch / add BSC Testnet</button>'+
  '<div class="wallet-menu-actions">'+
  '<button type="button" class="wallet-menu-item" data-dd-back>Back</button>'+
  '<button type="button" class="wallet-menu-item wallet-send-btn" data-wallet-send>Send</button></div>'+
  '<div class="wallet-menu-status" data-dd-status role="status"></div></div>';
 document.body.appendChild(walletMenu);
 const place=()=>{const r=prof.getBoundingClientRect();
  walletMenu.style.top=(r.bottom+8)+'px';
  walletMenu.style.right=Math.max(12,innerWidth-r.right)+'px'};
 walletMenu._place=place;place();
 prof.setAttribute('aria-expanded','true');
 walletMenu.addEventListener('pointerdown',e=>e.stopPropagation());
 walletMenu.addEventListener('click',e=>e.stopPropagation());
 const show=view=>{walletMenu.querySelectorAll('[data-dd-view]').forEach(v=>v.hidden=v.dataset.ddView!==view);
  walletMenu.dataset.view=view;walletMenu.querySelectorAll('[data-dd-status]').forEach(e=>e.textContent='');place()};
 walletMenu._show=show;show('main');
 const hint=()=>{const h=walletMenu.querySelector('[data-send-hint]');if(!h)return;
  h.textContent=ddAsset==='tBNB'
   ?'Max leaves a gas buffer. Balance: '+(ddState.tbnbWei!==null?fmtWei(ddState.tbnbWei)+' tBNB':'reading…')
   :'Whole vUSD only (0 decimals). Balance: '+(ddState.vusd!==null?Number(ddState.vusd).toLocaleString('en-US')+' vUSD':'reading…')+' · needs tBNB for gas'};
 walletMenu._hint=hint;hint();
 walletMenu.querySelector('[data-dd-goto-send]').onclick=()=>{show('send');hint();
  const to=walletMenu.querySelector('[data-send-to]');if(to)to.focus()};
 walletMenu.querySelector('[data-dd-back]').onclick=()=>show('main');
 walletMenu.querySelector('[data-wallet-receive]').onclick=async()=>{
  const recv=actorAddress()||account;const ok=await copyText(recv);
  ddStatus(ok?(qMode?'Quantum account address copied':'Address copied'):'Copy failed — address is '+recv)};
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
 walletMenu.querySelectorAll('[data-wallet-switch]').forEach(b=>b.onclick=guard(async()=>{
  await switchToBscTestnet();ddStatus('On BSC Testnet (chain 97). tBNB balance refreshed.')}));
 walletMenu.querySelector('[data-wallet-send]').onclick=guard(walletSend);
 walletMenu.querySelector('[data-dd-q-toggle]').onclick=guard(async()=>{
  const target=!qMode;
  if(target&&!qAccount){ddStatus('Quantum setup needed first. Opening Quantum page…');closeWalletMenu();location.href='quantum.html#setup';return}
  const ok=await setQuantumMode(target);
  if(ok&&account&&!walletMenu)toggleWalletMenu();
  else if(!ok&&target&&!qKp){/* seed modal opened by setQuantumMode */}
  else if(walletMenu)updateModeUI()});
 walletMenu.querySelector('[data-wallet-disconnect]').onclick=guard(disconnectWallet);
 refreshNetworkRow();refreshDropdownBalances().then(hint)}
async function disconnectWallet(){closeWalletMenu();
 // Ask the wallet to revoke this site's account permission where supported;
 // unsupported wallets still get a full local disconnect below.
 if(window.ethereum&&window.ethereum.request){
  try{await window.ethereum.request({method:'wallet_revokePermissions',params:[{eth_accounts:{}}]})}catch(e){}}
 account=null;signer=null;provider=null;fhe=null;walletBal=null;forgetWallet();
 setConnectedUI(false);
 document.querySelectorAll('[data-dd-q-toggle]').forEach(b=>{b.classList.toggle('on',!!qMode);b.setAttribute('aria-checked',String(!!qMode))});
 document.querySelectorAll('[data-dd-q-desc]').forEach(e=>{e.textContent=qMode?'On · ML-DSA-65 authorizes, wallet pays gas':'Off · normal wallet account'});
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
 try{return await c.encryptValues({contractAddress:contract,userAddress:actorAddress(),values})}
 finally{clearInterval(tick)}}
const u64=v=>({type:'uint64',value:BigInt(Math.round(v))});
const bool=v=>({type:'bool',value:!!v});
async function send(label,fn,qspec){
 if(busy)throw new Error('A transaction is already in progress.');
 busy=true;try{await ensure();
  if(qMode&&!qspec)throw new Error('Quantum Mode is on but this action has no Quantum route. Nothing was sent.');
  setStatus(qMode?label+': signing with ML-DSA-65, wallet only pays gas…':label+': confirm in your wallet…');
  const tx=qMode?await qSend(qspec,label):await fn();logTx(label,tx.hash,'pending');setStatus(label+' submitted, waiting for confirmation…');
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
async function hasPosition(){await ensure();const pos=await contract('Credit').positionHandles(actorAddress());return !!pos[3]}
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
 await ensure();const pol=await contract('Policy').policyOf(actorAddress());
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
 const actor=actorAddress();
 const [walletV,shielded,pos,maxB]=await Promise.all([
  contract('Token').balanceOf(actor),contract('Vault').shieldedBalanceOf(actor),
  contract('Credit').positionPlain(actor),contract('Credit').maxBorrow(actor)]);
 return{walletV:Number(walletV),shielded:Number(shielded),
  coll:Number(pos[0]),debt:Number(pos[1]),exists:!!pos[2],maxBorrow:Number(maxB)}}
function paintBalances(b){const set=(sel,v)=>document.querySelectorAll(sel).forEach(e=>e.textContent=v);
 set('[data-vusd-wallet]',fmtV(b.walletV));set('[data-vusd-shielded]',fmtV(b.shielded));
 set('[data-pos-coll]',b.exists?fmtV(b.coll):'no position');
 set('[data-pos-debt]',b.exists?fmtV(b.debt):'no position');
 set('[data-max-borrow]',b.exists?fmtV(b.maxBorrow):'no position')}
async function readBalancesActor(actor){await loadLib();const rp=provider||new lib.JsonRpcProvider('https://bsc-testnet-rpc.publicnode.com',97);
 const mk=(n)=>new lib.Contract(C[n],ABI[n],rp);
 const [walletV,shielded,pos,maxB]=await Promise.all([mk('Token').balanceOf(actor),mk('Vault').shieldedBalanceOf(actor),mk('Credit').positionPlain(actor),mk('Credit').maxBorrow(actor)]);
 return{walletV:Number(walletV),shielded:Number(shielded),coll:Number(pos[0]),debt:Number(pos[1]),exists:!!pos[2],maxBorrow:Number(maxB)}}
async function refreshBalances(){
 updateModeUI();
 if(qMode&&qAccount&&!account){try{await loadLib();provider=provider||new lib.JsonRpcProvider('https://bsc-testnet-rpc.publicnode.com',97);
  const b=await readBalancesActor(qAccount);paintBalances(b);return}catch(e){}}
 if(!account)return;
 try{if(walletBal!==null&&walletBal!==undefined&&walletMenu){const e=walletMenu.querySelector('[data-dd-tbnb]');if(e)e.textContent=fmtBal(walletBal)||'0 tBNB'}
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
    window.ethereum.request({method:'eth_getBalance',params:[actorAddress()||account,'latest']}),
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

// ---- Global Quantum Mode (v3 account; switched on Quantum page) ----
// One mode site-wide, switched on Quantum page. OFF: existing controls act as connected wallet (ECDSA).
// ON: same controls act as Quantum account; ML-DSA-65 authorizes, wallet pays gas.
// Seed is memory-only (never localStorage). Mode + account address persist.
const Q_BYTECODE='0x60a034607257601f6117f838819003918201601f19168301916001600160401b0383118484101760765780849260209460405283398101031260725751801560635760805260405161176d908161008b8239608051818181610393015261165d0152f35b63d27b444360e01b5f5260045ffd5b5f80fd5b634e487b7160e01b5f52604160045260245ffdfe6080604052600436101561001a575b3615610018575f80fd5b005b5f5f3560e01c80630188b561146112ca5780635a04bd9c146110c5578063792ef48314610f0b57806381c0332f14610938578063980537d814610770578063a070c579146105f9578063ab8de135146103d3578063affed0e0146103b6578063c01bc2211461037b5763d744ecec14610093575061000e565b346103235761012036600319011261032357600435906024356001600160401b038111610377576100c89036906004016114f5565b6064356001600160401b038111610373576100e79036906004016114f5565b9190946084359560a4356001600160401b03811161036f5761010d9036906004016114f5565b60c435989160e4356001600160401b03811161036b576101319036906004016114f5565b610104356001600160401b038111610367578a918d898c61017761016761015d8f9736906004016114f5565b9890973691611588565b602081519101209136908d611588565b60208151910120610189368b8b611588565b6020815191012090604051926020840194730ada6af1c5ebda69c5ce986dfe8bd25cabc4e2b560611b865260348501526054840152604435607484015260948301528a60b483015260d482015260d481526101e560f482611538565b519020904211610358578d549e8f906040519160208301936f5665696c5072696d655175616e74756d60801b85524660308501523060601b6050850152600560f91b60648501526065840152608583015260a582015260a5815261024a60c582611538565b5190209361025794611634565b156103495760018a01809a1161033557889989557315b4d5e38bd7b4d38b9d30dbfd17a4b95789c56a3b15610331576102d46102eb948a986102ba6040519b8c9a8b9a6366922cb560e11b8c5260048c015260c060248c015260c48b01916115be565b9160443560448a01526003198984030160648a01526115be565b9260848601526003198584030160a48601526115be565b0381837315b4d5e38bd7b4d38b9d30dbfd17a4b95789c56a5af18015610326576103125750f35b8161031c91611538565b6103235780f35b80fd5b6040513d84823e3d90fd5b8880fd5b634e487b7160e01b89526011600452602489fd5b635cd5d23360e01b8952600489fd5b630407b05b60e31b8e5260048efd5b8b80fd5b8980fd5b8680fd5b8380fd5b5080fd5b503461032357806003193601126103235760206040517f00000000000000000000000000000000000000000000000000000000000000008152f35b503461032357806003193601126103235760209054604051908152f35b50346103235760c0366003190112610323576103ed611522565b6024356044356001600160401b0381116103735761040f9036906004016114f5565b92906064356084356001600160401b03811161036f576104339036906004016114f5565b9060a4356001600160401b038111610331576104539036906004016114f5565b929091610461368a88611588565b6020815191012060405160208101915f5160206117185f395f51905f5260601b83526001600160601b03198a60601b1660348301528a60488301526068820152606881526104b0608882611538565b5190208542116105ea5790610524949392918b54966040519060208201926f5665696c5072696d655175616e74756d60801b84524660308401523060601b6050840152600760f91b6064840152606583015288608583015260a582015260a5815261051c60c582611538565b519020611634565b156105db57600181018091116105c757855560405163430281b960e11b81523060048201526001600160a01b039092166024830152604482019290925260806064820152916020918391829161057e9160848401916115be565b0381855f5160206117185f395f51905f525af180156103265761059f575080f35b602090813d83116105c0575b6105b58183611538565b810103126103235780f35b503d6105ab565b634e487b7160e01b86526011600452602486fd5b635cd5d23360e01b8652600486fd5b630407b05b60e31b8b5260048bfd5b503461032357606036600319011261032357600435906024356001600160401b0381116103775761062e9036906004016114f5565b6044939193356001600160401b038111610373576106509036906004016114f5565b9160405160208101905f5160206117185f395f51905f5260601b82526014815261067b603482611538565b519020958442116107615785966106e6959654966040519060208201926f5665696c5072696d655175616e74756d60801b84524660308401523060601b6050840152600d60f81b6064840152606583015288608583015260a582015260a5815261051c60c582611538565b15610752576001810180911161073e5781555f5160206117185f395f51905f523b1561032357604051637854273560e11b815281908181600481835f5160206117185f395f51905f525af18015610326576103125750f35b634e487b7160e01b82526011600452602482fd5b635cd5d23360e01b8252600482fd5b630407b05b60e31b8652600486fd5b50346103235760a03660031901126103235761078a611522565b906024359182151580930361037757604435926064356001600160401b038111610373576107bc9036906004016114f5565b906084356001600160401b038111610934576107dc9036906004016114f5565b92909160405160208101905f5160206117185f395f51905f5260601b82526001600160601b03198860601b1660348201528660f81b604882015260298152610825604982611538565b5190208842116109255790610891949392918854996040519060208201926f5665696c5072696d655175616e74756d60801b84524660308401523060601b6050840152600360fa1b606484015260658301528b608583015260a582015260a5815261051c60c582611538565b15610916576001840180941161090257829383555f5160206117185f395f51905f523b156108fe57604051631624a4ff60e31b81526001600160a01b03909216600483015260248201528181604481835f5160206117185f395f51905f525af18015610326576103125750f35b5050fd5b634e487b7160e01b83526011600452602483fd5b635cd5d23360e01b8352600483fd5b630407b05b60e31b8852600488fd5b8580fd5b50346103235760c03660031901126103235760043560ff8116808203610f07576024356001600160401b03811691828203610f03576044356001600160a01b0381169490929085840361036f57606435916084356001600160401b038111610331576109a89036906004016114f5565b9060a4356001600160401b038111610eff576109c89036906004016114f5565b949093864211610ef05760098811610ee15790610a6595949392918c54976040519160208301936f5665696c5072696d655175616e74756d60801b85524660308501523060601b605085015260ff60f81b9060f81b1660648401526001600160401b0360c01b9060c01b1660658301526001600160601b03198b60601b16606d83015288608183015260a182015260a1815261051c60c182611538565b156105db57600181018091116105c757855580610aed575050505073a3ccf01f83ba31cc62b3c03ccd10e5dc406012a03b156103235760405163de5f72fd60e01b8152819081816004818373a3ccf01f83ba31cc62b3c03ccd10e5dc406012a05af1801561032657610ad8575b50505b80f35b81610ae291611538565b61032357805f610ad2565b60018103610c1657505080915015610c075760405163095ea7b360e01b8152739042cf442aa9e621cbe8b8239153d6f9a1f1347f6004820152602481018290526020816044818673a3ccf01f83ba31cc62b3c03ccd10e5dc406012a05af1908115610bfc578391610bcd575b5015610bbe578190739042cf442aa9e621cbe8b8239153d6f9a1f1347f3b15610bbb57604051906314590d9760e31b82526004820152818160248183739042cf442aa9e621cbe8b8239153d6f9a1f1347f5af1801561032657610ad857505080f35b50fd5b6312171d8360e31b8252600482fd5b610bef915060203d602011610bf5575b610be78183611538565b81019061161c565b5f610b59565b503d610bdd565b6040513d85823e3d90fd5b631f2a200560e01b8252600482fd5b60028103610c8457505080915015610c07578190739042cf442aa9e621cbe8b8239153d6f9a1f1347f3b15610bbb576040519063a52d4ec360e01b82526004820152818160248183739042cf442aa9e621cbe8b8239153d6f9a1f1347f5af1801561032657610ad857505080f35b60038103610cf257505080915015610c0757819073f1e5aad27116034469f0957a65ea2edd13549d443b15610bbb576040519063830c408d60e01b8252600482015281816024818373f1e5aad27116034469f0957a65ea2edd13549d445af1801561032657610ad857505080f35b60048103610d6057505080915015610c0757819073f1e5aad27116034469f0957a65ea2edd13549d443b15610bbb576040519063e110b71960e01b8252600482015281816024818373f1e5aad27116034469f0957a65ea2edd13549d445af1801561032657610ad857505080f35b60058103610df75750508115610de8576040519163a9059cbb60e01b8352600483015260248201526020816044818573a3ccf01f83ba31cc62b3c03ccd10e5dc406012a05af1908115610326578291610dc9575b50610ad5575b6312171d8360e31b8152600490fd5b610de2915060203d602011610bf557610be78183611538565b5f610db4565b63d27b444360e01b8352600483fd5b9192909160068103610e22575015610de8578280809381935af1610e196115ed565b5015610dba5780f35b600814159250610e85915050577315b4d5e38bd7b4d38b9d30dbfd17a4b95789c56a3b15610323576040516319babe5960e31b815281908181600481837315b4d5e38bd7b4d38b9d30dbfd17a4b95789c56a5af1801561032657610ad857505080f35b73f1e5aad27116034469f0957a65ea2edd13549d443b156103235760405163ca0b89cd60e01b8152306004820152819081816024818373f1e5aad27116034469f0957a65ea2edd13549d445af1801561032657610ad857505080f35b6355cfbc4f60e01b8c5260048cfd5b630407b05b60e31b8c5260048cfd5b8a80fd5b8480fd5b8280fd5b50346103235760a0366003190112610323576004356024356044356064356001600160401b038111610f0357610f459036906004016114f5565b906084356001600160401b03811161036f57610f659036906004016114f5565b9290916040516020810190730c0db6771de5b944868173a7b7af52f3a31d8fcb60641b825288603482015287605482015260548152610fa5607482611538565b5190208542116110b65790611011949392918954966040519060208201926f5665696c5072696d655175616e74756d60801b84524660308401523060601b6050840152600f60f81b6064840152606583015288608583015260a582015260a5815261051c60c582611538565b156110a757600181018091116110935783556040519163c359febb60e01b8352600483015260248201526020816044818573c0db6771de5b944868173a7b7af52f3a31d8fcb05af1801561032657611067575080f35b6110889060203d60201161108c575b6110808183611538565b8101906115de565b5080f35b503d611076565b634e487b7160e01b84526011600452602484fd5b635cd5d23360e01b8452600484fd5b630407b05b60e31b8952600489fd5b50346103235760e036600319011261032357600435906024356001600160401b038111610377576110fa9036906004016114f5565b92604435936001600160401b03851691828603610f03576064356001600160a01b038116939084810361036f576084359760a4356001600160401b0381116103315761114a9036906004016114f5565b9060c4356001600160401b038111610eff5761116a9036906004016114f5565b949093611178368a8d611588565b60208151910120916040519160208301935f5160206117185f395f51905f5260601b85528a603485015260548401526001600160401b0360c01b9060c01b1660748301526001600160601b03199060601b16607c820152607081526111de609082611538565b5190208b42116105ea579061124a949392918b54809d6040519160208301936f5665696c5072696d655175616e74756d60801b85524660308501523060601b6050850152600b60f81b60648501526065840152608583015260a582015260a5815261051c60c582611538565b156105db57600187018097116105c757859686555f5160206117185f395f51905f523b1561093457859361129f6040519687958695630a879ed360e41b875260048701526080602487015260848601916115be565b91604484015260648301520381835f5160206117185f395f51905f525af18015610326576103125750f35b50346114b05760c03660031901126114b0576004356001600160401b038116908181036114b0576024356044356001600160401b0381116114b0576113139036906004016114f5565b939092606435906084356001600160401b0381116114b0576113399036906004016114f5565b9060a4356001600160401b0381116114b0576113599036906004016114f5565b9290918542116114e65786156114d75761141294611378368c8c611588565b602081519101205f54976040519160208301936f5665696c5072696d655175616e74756d60801b85524660308501523060601b6050850152600760f81b60648501526001600160401b0360c01b9060c01b166065840152733c796ab49c4580d11a7c255e997a8bb744d5275160621b606d8401528b608184015260a18301528860c183015260e182015260e1815261051c61010182611538565b156114c857600181018091116114b4575f5573f1e5aad27116034469f0957a65ea2edd13549d443b156114b0576114715f936040519586948594630139d66360e41b8652600486015260248501526060604485015260648401916115be565b03818373f1e5aad27116034469f0957a65ea2edd13549d445af180156114a557611499575080f35b61001891505f90611538565b6040513d5f823e3d90fd5b5f80fd5b634e487b7160e01b5f52601160045260245ffd5b635cd5d23360e01b5f5260045ffd5b631f2a200560e01b5f5260045ffd5b630407b05b60e31b5f5260045ffd5b9181601f840112156114b0578235916001600160401b0383116114b057602083818601950101116114b057565b600435906001600160a01b03821682036114b057565b90601f801991011681019081106001600160401b0382111761155957604052565b634e487b7160e01b5f52604160045260245ffd5b6001600160401b03811161155957601f01601f191660200190565b9291926115948261156d565b916115a26040519384611538565b8294818452818301116114b0578281602093845f960137010152565b908060209392818452848401375f828201840152601f01601f1916010190565b908160209103126114b0575190565b3d15611617573d906115fe8261156d565b9161160c6040519384611538565b82523d5f602084013e565b606090565b908160209103126114b0575180151581036114b05790565b929091926107a0841480159061170b575b61170257611654368585611588565b602081519101207f0000000000000000000000000000000000000000000000000000000000000000036117025760205f959481866116bd948998604051978589968688019b8c37860192858401526040830137010186838201520301601f198101835282611538565b519060715afa6116cb6115ed565b816116f6575b816116da575090565b80516020808301935090820191909103126114b0575160011490565b805160201491506116d1565b50505050505f90565b50610ced85141561164556fe0000000000000000000000002194eac7d5585630af44b3d9d4851926f38846c3a2646970667358221220e493187ef7dc71f47cc5eacd4984248ff73077018d71de88615f3c6dc2b32a8f64736f6c634300081b0033';
const qHex=b=>Array.from(b,x=>x.toString(16).padStart(2,'0')).join('');
const qUnhex=h=>{h=String(h).replace(/^0x/,'');const a=new Uint8Array(h.length/2);for(let i=0;i<a.length;i++)a[i]=parseInt(h.substr(i*2,2),16);return a};
const qKeccak=b=>window.__veilKeccak(b);
const qWord=v=>BigInt(v).toString(16).padStart(64,'0');
const qWordBytes=v=>qUnhex(qWord(v));
const qAddrBytes=a=>qUnhex(String(a).replace(/^0x/,''));
const qConcat=parts=>{const n=parts.reduce((a,p)=>a+p.length,0),o=new Uint8Array(n);let x=0;parts.forEach(p=>{o.set(p,x);x+=p.length});return o};
const qU64=v=>{const b=new Uint8Array(8);let x=BigInt(v);for(let i=7;i>=0;i--){b[i]=Number(x&255n);x>>=8n}return b};
const qSel=sig=>qHex(qKeccak(new TextEncoder().encode(sig)).slice(0,4));
const qBytesTail=bytes=>qWord(bytes.length)+qHex(bytes).padEnd(Math.ceil(bytes.length/32)*64,'0');
function qDigest(acct,action,amount,recipient,nonce,deadline){
 return qKeccak(qConcat([new TextEncoder().encode('VeilPrimeQuantum'),qWordBytes(97),qAddrBytes(acct),
  new Uint8Array([action]),qU64(amount),qAddrBytes(recipient),qWordBytes(nonce),qWordBytes(deadline)]))}
function qDigestOpen(acct,collateral,handle,proof,nonce,deadline){
 return qKeccak(qConcat([new TextEncoder().encode('VeilPrimeQuantum'),qWordBytes(97),qAddrBytes(acct),
  new Uint8Array([7]),qU64(collateral),qAddrBytes(C.Credit),qUnhex(handle),qKeccak(qUnhex(proof)),
  qWordBytes(nonce),qWordBytes(deadline)]))}
function qPayloadHash(spec){
 const H=h=>qKeccak(qUnhex(h));
 if(spec.kind==='pool')return qKeccak(qConcat([qAddrBytes(C.Pool),qUnhex(spec.price),H(spec.proof),qUnhex(spec.qty),H(spec.proof),qUnhex(spec.isBuy),H(spec.proof)]));
 if(spec.kind==='policy')return qKeccak(qConcat([qAddrBytes(C.Policy),qUnhex(spec.cap),H(spec.proof),qU64(spec.minHealthBps),qAddrBytes(spec.auditor)]));
 if(spec.kind==='allowlist')return qKeccak(qConcat([qAddrBytes(C.Policy),qAddrBytes(spec.target),new Uint8Array([spec.ok?1:0])]));
 if(spec.kind==='revoke')return qKeccak(qAddrBytes(C.Policy));
 if(spec.kind==='checkSpend')return qKeccak(qConcat([qAddrBytes(C.Policy),qAddrBytes(spec.target),qUnhex(spec.amt),H(spec.proof)]));
 if(spec.kind==='receipt')return qKeccak(qConcat([qAddrBytes(C.Receipt),qUnhex(spec.actionHash),qUnhex(spec.disclosedHash)]));
 throw new Error('Unknown Quantum action')}
const Q_ACTION={pool:10,policy:11,allowlist:12,revoke:13,checkSpend:14,receipt:15};
function qDigestPayload(acct,spec,nonce,deadline){
 return qKeccak(qConcat([new TextEncoder().encode('VeilPrimeQuantum'),qWordBytes(97),qAddrBytes(acct),
  new Uint8Array([Q_ACTION[spec.kind]]),qPayloadHash(spec),qWordBytes(nonce),qWordBytes(deadline)]))}
async function qRpc(method,params){
 const r=await fetch('https://bsc-testnet-rpc.publicnode.com',{method:'POST',headers:{'content-type':'application/json'},
  body:JSON.stringify({jsonrpc:'2.0',id:1,method,params})});const j=await r.json();
 if(j.error)throw new Error(j.error.message||'RPC error');return j.result}
async function qAccountState(){
 if(!qAccount)throw new Error('No Quantum account yet. Open Quantum setup first. Nothing was sent.');
 const [nonce,owner]=await Promise.all([
  qRpc('eth_call',[{to:qAccount,data:'0x'+qSel('nonce()')},'latest']),
  qRpc('eth_call',[{to:qAccount,data:'0x'+qSel('ownerKeyHash()')},'latest'])]);
 return{nonce:BigInt(nonce),ownerKeyHash:owner.toLowerCase()}}
function setQuantumSeed(seedHex){
 const v=String(seedHex||'').trim().replace(/^0x/,'');
 if(!/^[0-9a-fA-F]{64}$/.test(v)){qKp=null;return false}
 qKp=window.ml_dsa65.keygen(qUnhex(v));try{sessionStorage.setItem('veilprime-quantum-seed-session',v.toLowerCase())}catch(e){}return true}
function setQuantumAccount(addr){
 if(!isAddr(addr))return false;qAccount=addr;
 try{localStorage.setItem('veilprime-quantum-account',addr)}catch(e){}
 updateModeUI();return true}
async function qRequireReady(){
 if(!qAccount)throw new Error('Quantum Mode needs setup first: deploy or paste a Quantum account on the Quantum page. Nothing was sent.');
 if(!qKp){openSeedPrompt();throw new Error('Enter your ML-DSA seed to unlock Quantum Mode for this session. Seed is never stored. Nothing was sent.')}
 const st=await qAccountState();
 if(('0x'+qHex(qKeccak(qKp.publicKey)))!==st.ownerKeyHash)
  throw new Error('This seed does not control the saved Quantum account. Check seed/account on Quantum setup. Nothing was sent.');
 return st}
function qEncode(spec,nonce,deadline,sig){
 const pk=qKp.publicKey;
 if(spec.kind==='core'){
  return '0x'+qSel('execute(uint8,uint64,address,uint256,bytes,bytes)')+qWord(spec.action)+qWord(spec.amount)+
   String(spec.recipient).replace(/^0x/,'').toLowerCase().padStart(64,'0')+qWord(deadline)+qWord(192)+qWord(192+32+1952)+
   qBytesTail(pk)+qBytesTail(sig)}
 if(spec.kind==='open'){
  const proof=qUnhex(spec.proof),tail=qBytesTail(proof);
  return '0x'+qSel('executeOpen(uint64,bytes32,bytes,uint256,bytes,bytes)')+qWord(spec.collateral)+
   String(spec.handle).replace(/^0x/,'')+qWord(192)+qWord(deadline)+qWord(192+tail.length/2)+
   qWord(192+tail.length/2+32+1952)+tail+qBytesTail(pk)+qBytesTail(sig)}
 // module calls: dynamic bytes args then deadline,pk,sig — build with ethers-free ABI encoder
 const dyn=[];let head='',sigStr='';
 const wordHex=v=>qWord(v),addrHex=a=>String(a).replace(/^0x/,'').toLowerCase().padStart(64,'0');
 const addDyn=bytes=>{dyn.push(bytes)};
 if(spec.kind==='pool'){sigStr='executePoolOrder(bytes32,bytes,bytes32,bytes,bytes32,bytes,uint256,bytes,bytes)';
  const proof=qUnhex(spec.proof);
  head=String(spec.price).slice(2)+'@@0@@'+String(spec.qty).slice(2)+'@@1@@'+String(spec.isBuy).slice(2)+'@@2@@'+qWord(deadline)+'@@3@@'+'@@4@@';
  addDyn(proof);addDyn(proof);addDyn(proof);addDyn(pk);addDyn(sig)}
 else if(spec.kind==='policy'){sigStr='executeSetPolicy(bytes32,bytes,uint64,address,uint256,bytes,bytes)';
  head=String(spec.cap).slice(2)+'@@0@@'+qWord(spec.minHealthBps)+addrHex(spec.auditor)+qWord(deadline)+'@@1@@'+'@@2@@';
  addDyn(qUnhex(spec.proof));addDyn(pk);addDyn(sig)}
 else if(spec.kind==='allowlist'){sigStr='executeAllowlist(address,bool,uint256,bytes,bytes)';
  head=addrHex(spec.target)+qWord(spec.ok?1:0)+qWord(deadline)+'@@0@@'+'@@1@@';addDyn(pk);addDyn(sig)}
 else if(spec.kind==='revoke'){sigStr='executeRevokeAuditor(uint256,bytes,bytes)';
  head=qWord(deadline)+'@@0@@'+'@@1@@';addDyn(pk);addDyn(sig)}
 else if(spec.kind==='checkSpend'){sigStr='executeCheckSpend(address,bytes32,bytes,uint256,bytes,bytes)';
  head=addrHex(spec.target)+String(spec.amt).slice(2)+'@@0@@'+qWord(deadline)+'@@1@@'+'@@2@@';
  addDyn(qUnhex(spec.proof));addDyn(pk);addDyn(sig)}
 else if(spec.kind==='receipt'){sigStr='executeReceipt(bytes32,bytes32,uint256,bytes,bytes)';
  head=String(spec.actionHash).slice(2)+String(spec.disclosedHash).slice(2)+qWord(deadline)+'@@0@@'+'@@1@@';
  addDyn(pk);addDyn(sig)}
 const headWords=head.replace(/@@\d+@@/g,'0'.repeat(64)).length/64;
 let offset=headWords*32;const tails=dyn.map(b=>{const t=qBytesTail(b);const o=offset;offset+=t.length/2;return{ o,t}});
 dyn.forEach((b,i)=>{head=head.replace('@@'+i+'@@',qWord(tails[i].o))});
 return '0x'+qSel(sigStr)+head+tails.map(x=>x.t).join('')}
async function qSend(spec,label){
 const st=await qRequireReady();
 const deadline=BigInt(Math.floor(Date.now()/1000)+3600);
 const digest=spec.kind==='core'?qDigest(qAccount,spec.action,spec.amount,spec.recipient,st.nonce,deadline)
  :spec.kind==='open'?qDigestOpen(qAccount,spec.collateral,spec.handle,spec.proof,st.nonce,deadline)
  :qDigestPayload(qAccount,spec,st.nonce,deadline);
 const sig=window.ml_dsa65.sign(digest,qKp.secretKey);
 const data=qEncode(spec,st.nonce,deadline,sig);
 await ensure();
 const tx={from:account,to:qAccount,data,value:'0x0'};
 try{const est=await window.ethereum.request({method:'eth_estimateGas',params:[tx]});
  tx.gas='0x'+(BigInt(est)*120n/100n).toString(16)}catch(e){
  throw new Error('Quantum transaction would fail simulation: '+((e&&e.message)||e)+'. Nothing was sent.')}
 const hash=await window.ethereum.request({method:'eth_sendTransaction',params:[tx]});
 return{hash,wait:async()=>{for(let i=0;i<90;i++){
   const r=await qRpc('eth_getTransactionReceipt',[hash]).catch(()=>null);
   if(r)return{hash,status:parseInt(r.status,16),contractAddress:r.contractAddress};
   await new Promise(res=>setTimeout(res,2000))}
  throw new Error('Transaction sent but not confirmed yet. Check explorer link.')}}}
async function deployQuantum(seedHex){
 if(seedHex&&!setQuantumSeed(seedHex))throw new Error('Generate or paste a valid 64-hex ML-DSA seed first. Nothing was sent.');
 if(!qKp)throw new Error('Generate or paste your ML-DSA seed first. Nothing was sent.');
 await ensure();
 const data=Q_BYTECODE+qHex(qKeccak(qKp.publicKey));
 const tx={from:account,data,value:'0x0'};
 try{const est=await window.ethereum.request({method:'eth_estimateGas',params:[tx]});
  tx.gas='0x'+(BigInt(est)*120n/100n).toString(16)}catch(e){}
 const hash=await window.ethereum.request({method:'eth_sendTransaction',params:[tx]});
 logTx('Deploy Quantum account v3',hash,'pending');
 for(let i=0;i<90;i++){const r=await qRpc('eth_getTransactionReceipt',[hash]).catch(()=>null);
  if(r){if(r.status!=='0x1'||!r.contractAddress)throw new Error('Deployment failed on-chain. No account created.');
   setQuantumAccount(r.contractAddress);logTx('Deploy Quantum account v3',hash,'confirmed');
   document.dispatchEvent(new CustomEvent('veil-tx',{detail:{label:'Deploy Quantum account v3',hash}}));
   return{address:r.contractAddress,hash}}
  await new Promise(res=>setTimeout(res,2000))}
 throw new Error('Deploy sent but not confirmed yet. Check explorer link.')}
function persistMode(){try{localStorage.setItem('veilprime-quantum-mode',qMode?'on':'off');
 if(qAccount)localStorage.setItem('veilprime-quantum-account',qAccount)}catch(e){}}
function updateModeUI(){
 document.body.classList.toggle('quantum-on',!!qMode);
 document.querySelectorAll('[data-q-identity]').forEach(e=>{
  e.textContent=qMode?('Quantum Mode · acting as '+(qAccount?trunc(qAccount):'setup needed')+(qKp?' · seed unlocked':' · seed locked')+(account?' · gas payer '+trunc(account):' · connect wallet for gas'))
   :('Normal mode · acting as '+(account?trunc(account):'connect wallet'))});
 const w=$('#tx-wallet');
 if(w)w.textContent=qMode?('Quantum account '+(qAccount||'not set')+' · gas payer '+(account||'connect wallet')+' · BSC testnet (97)')
  :(account?account+' · BSC testnet (97)':'Not connected');
}
async function setQuantumMode(on,opts){
 opts=opts||{};
 if(!on){qMode=false;persistMode();updateModeUI();closeWalletMenu();
  setStatus('Quantum Mode off. Existing controls now act as your normal wallet.');
  document.dispatchEvent(new CustomEvent('veil-mode-changed',{detail:{on:false}}));
  refreshBalances();refreshDropdownBalances();refreshPositionState();return true}
 if(!qAccount){
  if(page!=='quantum'){setStatus('Quantum setup needed first: generate seed and deploy account.');location.href='quantum.html#setup';return false}
  setStatus('Generate a seed and deploy your Quantum account first, then enable Quantum Mode.');return false}
 if(!qKp&&!opts.seedHex){openSeedPrompt();return false}
 if(opts.seedHex&&!setQuantumSeed(opts.seedHex)){setStatus('Seed must be 64 hex characters. Nothing changed.');return false}
 try{await qRequireReady()}catch(e){setStatus(e.message);return false}
 qMode=true;persistMode();updateModeUI();closeWalletMenu();
 setStatus('Quantum Mode on. Every existing control now acts as Quantum account '+trunc(qAccount)+'; wallet only pays gas.');
 document.dispatchEvent(new CustomEvent('veil-mode-changed',{detail:{on:true,account:qAccount}}));
 refreshBalances();refreshDropdownBalances();refreshPositionState();return true}
function openSeedPrompt(){
 closeSeedPrompt();
 const m=document.createElement('div');m.className='q-modal';m.id='q-seed-modal';m.setAttribute('role','dialog');m.setAttribute('aria-modal','true');
 m.innerHTML='<div class="q-modal-card"><h2>Unlock Quantum Mode</h2>'+
 '<p>Enter the ML-DSA seed for Quantum account <b class="mono">'+trunc(qAccount||'')+'</b>. Seed stays in this tab session only (sessionStorage, cleared when tab closes), never localStorage or sent anywhere.</p>'+
 '<label>ML-DSA seed (64 hex)<input class="inp num mono" id="q-modal-seed" autocomplete="off" spellcheck="false" placeholder="Paste 64-hex seed"></label>'+
 '<p class="q-modal-status" id="q-modal-status" role="status"></p>'+
 '<div class="q-row"><button type="button" class="cta q-ghost" id="q-modal-cancel">Cancel</button>'+
 '<button type="button" class="cta" id="q-modal-enable">Enable Quantum</button></div></div>';
 document.body.appendChild(m);
 const input=m.querySelector('#q-modal-seed');input.focus();
 m.querySelector('#q-modal-cancel').onclick=closeSeedPrompt;
 m.addEventListener('pointerdown',e=>{if(e.target===m)closeSeedPrompt()});
 m.querySelector('#q-modal-enable').onclick=async()=>{
  const ok=await setQuantumMode(true,{seedHex:input.value});
  if(ok)closeSeedPrompt();else m.querySelector('#q-modal-status').textContent='Seed does not match this Quantum account, or account could not be read. Nothing changed.'};
 input.addEventListener('keydown',e=>{if(e.key==='Enter')m.querySelector('#q-modal-enable').click();
  if(e.key==='Escape')closeSeedPrompt()})}
function closeSeedPrompt(){const m=$('#q-seed-modal');if(m)m.remove()}
function initQuantumMode(){
 // No header toggle: Enable/Disable lives on Quantum page; identity banner below is indicator only.
 const hero=document.querySelector('.hero__content');
 if(hero&&!document.querySelector('[data-q-identity]')){
  const d=document.createElement('div');d.className='q-identity mono';d.dataset.qIdentity='1';hero.appendChild(d)}
 // activity log is per-mode: label it, clear visual log on switch (chain history unchanged)
 document.addEventListener('veil-mode-changed',()=>{const log=$('#tx-log');if(log)log.innerHTML=''});
 updateModeUI();
 if(qMode&&qAccount)refreshBalances();
}

// ---- actions ----
const actions={
 async faucet(){await ensure();
  await send('Claim 100,000 vUSD (test stable, minted on claim)',()=>contract('Token',1).faucet(),{kind:'core',action:0,amount:0n,recipient:'0x0000000000000000000000000000000000000000'});
  const b=await readBalances();
  setStatus('100,000 vUSD minted to active account. Balance: '+fmtV(b.walletV)+'. Shield it in the Vault to use it as collateral. vUSD is a test stable with no real value; tBNB is only for gas.')},
 async shield(){const amt=num($('#tx-shield-amt'),'a shield amount in vUSD');await ensure();
  const b=await readBalances();
  if(amt>b.walletV){setStatus('Insufficient vUSD in active account: you hold '+fmtV(b.walletV)+' but tried to shield '+fmtV(amt)+'. Claim vUSD from the faucet first. Nothing was sent.');
   const btn=document.querySelector('[data-tx="faucet"]');if(btn){btn.scrollIntoView({behavior:'smooth',block:'center'});setTimeout(()=>btn.focus(),350)}return}
  const allowance=qMode?BigInt(Math.round(amt)):await contract('Token').allowance(account,C.Vault);
  if(allowance<BigInt(Math.round(amt))){
   setStatus('Step 1 of 2: approve the Vault to pull '+fmtV(amt)+' from your wallet.');
   await send('Approve Vault for '+fmtV(amt),()=>contract('Token',1).approve(C.Vault,BigInt(Math.round(amt))))}
  setStatus('Step 2 of 2: shielding '+fmtV(amt)+' into vault custody.');
  await send('Shield '+fmtV(amt)+' into vault',()=>contract('Vault',1).shield(BigInt(Math.round(amt))),{kind:'core',action:1,amount:BigInt(Math.round(amt)),recipient:'0x0000000000000000000000000000000000000000'});
  const b2=await readBalances();
  setStatus('Shielded. Shielded balance: '+fmtV(b2.shielded)+'. Wallet vUSD: '+fmtV(b2.walletV)+'. You can now open a position up to your shielded balance.')},
 async unshield(){const amt=num($('#tx-shield-amt'),'an unshield amount in vUSD');await ensure();
  const b=await readBalances();
  if(amt>b.shielded){setStatus('Insufficient shielded vUSD: shielded balance is '+fmtV(b.shielded)+'. Nothing was sent.');return}
  await send('Unshield '+fmtV(amt)+' to '+(qMode?'Quantum account':'wallet'),()=>contract('Vault',1).unshield(BigInt(Math.round(amt))),{kind:'core',action:2,amount:BigInt(Math.round(amt)),recipient:'0x0000000000000000000000000000000000000000'})},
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
  await send('Open credit position with '+fmtV(collV)+' collateral',()=>contract('Credit',1).openPosition(BigInt(Math.round(collV)),enc.encryptedValues[0],enc.inputProof),{kind:'open',collateral:BigInt(Math.round(collV)),handle:enc.encryptedValues[0],proof:enc.inputProof});
  const b2=await readBalances();
  setStatus('Position opened. Collateral: '+fmtV(b2.coll)+'. Max borrow at 75% LTV: '+fmtV(b2.maxBorrow)+'. Shielded balance left: '+fmtV(b2.shielded)+'.')},
 async borrow(){if(!await requirePosition())return;const amt=num($('#tx-amt'),'a borrow amount in vUSD');
  const b=await readBalances();
  if(amt>b.maxBorrow){setStatus('Borrow exceeds the 75% LTV limit: max borrow now is '+fmtV(b.maxBorrow)+' against '+fmtV(b.coll)+' collateral with '+fmtV(b.debt)+' debt. Nothing was sent.');return}
  await send('Borrow '+fmtV(amt)+' (75% LTV enforced)',()=>contract('Credit',1).borrow(BigInt(Math.round(amt))),{kind:'core',action:3,amount:BigInt(Math.round(amt)),recipient:'0x0000000000000000000000000000000000000000'});
  const b2=await readBalances();
  setStatus('Borrowed '+fmtV(amt)+' into your shielded balance. Debt: '+fmtV(b2.debt)+'. Shielded balance: '+fmtV(b2.shielded)+'.')},
 async repay(){if(!await requirePosition())return;const amt=num($('#tx-amt'),'a repay amount in vUSD');
  const b=await readBalances();
  if(b.debt<=0){setStatus('No outstanding debt to repay.');return}
  const paid=Math.min(amt,b.debt);
  if(paid>b.shielded){setStatus('Insufficient shielded vUSD to repay: shielded balance is '+fmtV(b.shielded)+' but repayment needs '+fmtV(paid)+'. Shield more vUSD first. Nothing was sent.');return}
  await send('Repay '+fmtV(paid),()=>contract('Credit',1).repay(BigInt(Math.round(amt))),{kind:'core',action:4,amount:BigInt(Math.round(amt)),recipient:'0x0000000000000000000000000000000000000000'});
  const b2=await readBalances();
  setStatus('Repaid '+fmtV(paid)+'. Debt left: '+fmtV(b2.debt)+'. Shielded balance: '+fmtV(b2.shielded)+'.')},
 async health(){if(!await requirePosition())return;
  await send('Health check (pokeHealth)',()=>contract('Credit',1).pokeHealth(actorAddress()),{kind:'core',action:9,amount:0n,recipient:'0x0000000000000000000000000000000000000000'});
  try{const h=await contract('Credit').isLiquidatable(actorAddress());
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
   await send('Close epoch',()=>contract('Pool',1).closeEpoch(),{kind:'core',action:8,amount:0n,recipient:'0x0000000000000000000000000000000000000000'})}
  const enc=await encrypt(C.Pool,[u64(price*100),u64(qty),bool(isBuy)]);
  if(Math.floor(Date.now()/1000)>=Number(await pool.epochEnds()))
   await send('Close epoch',()=>contract('Pool',1).closeEpoch(),{kind:'core',action:8,amount:0n,recipient:'0x0000000000000000000000000000000000000000'});
  await send('Sealed '+(isBuy?'BUY':'SELL')+' order (encrypted)',()=>contract('Pool',1).submitOrder(
   enc.encryptedValues[0],enc.inputProof,enc.encryptedValues[1],enc.inputProof,enc.encryptedValues[2],enc.inputProof),
   {kind:'pool',price:enc.encryptedValues[0],qty:enc.encryptedValues[1],isBuy:enc.encryptedValues[2],proof:enc.inputProof});
  const n=await pool.orderCount();setStatus('Order sealed on-chain. Total sealed orders: '+n.toString())},
 async closeEpoch(){await ensure();
  const ends=Number(await contract('Pool').epochEnds());const left=ends-Math.floor(Date.now()/1000);
  if(left>0){setStatus('Epoch is still open. It can be closed in about '+left+'s.');return}
  await send('Close epoch',()=>contract('Pool',1).closeEpoch(),{kind:'core',action:8,amount:0n,recipient:'0x0000000000000000000000000000000000000000'})},
 async policy(){await ensure();
  const cap=num($('#tx-cap'),'a daily cap'),hf=num($('#tx-minhf'),'a minimum health factor');
  const sel=$('#tx-scope');const scope=sel?sel.selectedIndex:0;
  const audEl=$('#tx-auditor');const audRaw=audEl?audEl.value.trim():'';
  if(audRaw&&!/^0x[0-9a-fA-F]{40}$/.test(audRaw))throw new Error('Auditor address is not a valid wallet address. Fix it or leave it empty, then save again. Nothing was sent.');
  const auditor=audRaw||'0x0000000000000000000000000000000000000000';
  const enc=await encrypt(C.Policy,[u64(cap)]);
  await send('Save policy (encrypted cap)',()=>contract('Policy',1).setPolicy(enc.encryptedValues[0],enc.inputProof,BigInt(Math.round(hf*10000)),auditor),{kind:'policy',cap:enc.encryptedValues[0],proof:enc.inputProof,minHealthBps:BigInt(Math.round(hf*10000)),auditor});
  const targets=scope===1?[C.Pool]:scope===2?[C.Credit]:[C.Pool,C.Credit,C.Vault];
  for(const t of targets)await send('Allowlist '+t.slice(0,8)+'…',()=>contract('Policy',1).setAllowlist(t,true),{kind:'allowlist',target:t,ok:true})},
 async preflight(){if(!await requirePolicy())return;
  const amt=num($('#tx-amt'),'a pre-flight amount');
  const enc=await encrypt(C.Policy,[u64(amt)]);
  await send('Pre-flight spend check (encrypted)',()=>contract('Policy',1).checkSpend(actorAddress(),C.Pool,enc.encryptedValues[0],enc.inputProof),{kind:'checkSpend',target:C.Pool,amt:enc.encryptedValues[0],proof:enc.inputProof});
  await actions.receipt('preflight')},
 async receipt(kind){await ensure();await loadLib();
  const a=lib.keccak256(lib.toUtf8Bytes('veilprime:'+(kind||page)+':'+actorAddress()+':'+Date.now()));
  const d=lib.keccak256(lib.toUtf8Bytes('disclosed:policy-compliance-only'));
  const r=await send('Issue privacy receipt',()=>contract('Receipt',1).issue(a,d),{kind:'receipt',actionHash:a,disclosedHash:d});
  const n=await contract('Receipt').count();
  setStatus('Receipt issued on-chain. Total receipts: '+n.toString());
  return r},
 async revokeAuditor(){if(!await requirePolicy())return;
  const pol=await contract('Policy').policyOf(actorAddress());
  if(!pol[1]||/^0x0+$/.test(pol[1])){setStatus('No auditor view key is set on your policy. Nothing to revoke.');return}
  await send('Revoke auditor view key',()=>contract('Policy',1).revokeAuditor(),{kind:'revoke'})},
 async exportReceipt(){const r=await actions.receipt('export');
  const data={project:'VeilPrime',network:'BSC testnet (97)',wallet:account,tx:r.hash,
   contracts:C,mode:qMode?'Quantum (ML-DSA-65)':'Normal wallet',actor:actorAddress(),exportedAt:new Date().toISOString(),note:'Privacy receipt issued on-chain; amounts stay FHE-encrypted.'};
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
 /* v108 placement (Sethman 2026-12-24): the whole connected-wallet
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
 initQuantumMode();
}
inject();
try{const pending=sessionStorage.getItem('veil-pending-status');
 if(pending){sessionStorage.removeItem('veil-pending-status');window.__veilPendingStatus=pending;setStatus(pending)}}catch(e){}
const prof=$('.profile');if(prof){prof.style.cursor='pointer';prof.title='Connect wallet (BSC testnet)';
 prof.onclick=guard(async()=>{if(account){toggleWalletMenu();return}return connect()})}
document.addEventListener('pointerdown',e=>{dismissToast();if(walletMenu&&!e.target.closest('.wallet-menu')&&!e.target.closest('.profile'))closeWalletMenu()},true);
document.addEventListener('keydown',e=>{if(e.key==='Escape'){closeWalletMenu();dismissToast()}});
addEventListener('resize',()=>{if(walletMenu&&walletMenu._place)walletMenu._place()}); // keyboard resizes viewport: never close while typing
if(window.ethereum&&window.ethereum.on){window.ethereum.on('accountsChanged',()=>{signer=null;account=null;fhe=null;walletBal=null;forgetWallet();setConnectedUI(false);document.dispatchEvent(new CustomEvent('veil-wallet-disconnected'));const w=$('#tx-wallet');if(w)w.textContent='Account changed \u2014 reconnect to transact.';const st=$('#tx-status');if(st)st.textContent='Account changed \u2014 reconnect to transact.'});
 if(window.ethereum.on)window.ethereum.on('chainChanged',()=>{signer=null;provider=null;fhe=null;refreshBalance();refreshBalances();refreshDropdownBalances();refreshNetworkRow()});
 window.ethereum.on('disconnect',()=>{signer=null;account=null;fhe=null;walletBal=null;forgetWallet();setConnectedUI(false);document.dispatchEvent(new CustomEvent('veil-wallet-disconnected'));const w=$('#tx-wallet');if(w)w.textContent='Not connected';const st=$('#tx-status');if(st)st.textContent='Wallet disconnected.'})}
setInterval(()=>{if(account&&!walletMemory()){
 signer=null;account=null;provider=null;fhe=null;walletBal=null;setConnectedUI(false);
 const w=$('#tx-wallet');if(w)w.textContent='Not connected';
 setStatus('Wallet sign-in expired after 24 hours. Connect your wallet to sign in again.');
 document.dispatchEvent(new CustomEvent('veil-wallet-disconnected'))}},30000);
detectConnected();
window.__veilTx={logTx,actions,connect,disconnectWallet,C,readBalances,refreshBalances,setConnectedUI,detectConnected,renderProfile,refreshBalance,ensure,walletMemory,hasPosition,requirePosition,refreshPositionState,validateSend,parseTbnb,fmtWei,gasBufferWei,toggleWalletMenu,refreshDropdownBalances,ddState:()=>ddState,actorAddress,quantumState:()=>({on:qMode,account:qAccount,hasSeed:!!qKp}),setQuantumSeed,setQuantumAccount,deployQuantum,setQuantumMode,updateModeUI,qDigest,qPayloadHash,qEncode};
refreshPositionState();
})();
