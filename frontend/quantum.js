// VeilPrime Quantum page: setup / balance / status / proof only.
// Operations live on their own pages; Quantum Mode switch on this page; veil108-tx.js routes them.
(function(){
'use strict';
var RPC='https://bsc-testnet-rpc.publicnode.com';
var VUSD='0xA3CcF01f83Ba31cC62b3c03ccD10e5Dc406012A0',VAULT='0x9042Cf442aA9e621CBE8B8239153D6F9A1f1347f';
var CREDIT='0xf1e5aAd27116034469F0957A65eA2eDD13549d44',POLICY='0x2194eAC7D5585630Af44B3d9d4851926f38846C3';
var RECEIPT='0xc0DB6771De5b944868173a7b7AF52F3a31d8FCB0',PROOF_ACCOUNT='0xE5CBc9B69633377C9Bc381262bDede7BAdc1DD48';
var $=function(s){return document.querySelector(s)};
function hex(b){return Array.from(b,function(x){return x.toString(16).padStart(2,'0')}).join('')}
function unhex(h){h=String(h).replace(/^0x/,'');var a=new Uint8Array(h.length/2);for(var i=0;i<a.length;i++)a[i]=parseInt(h.substr(i*2,2),16);return a}
function keccak(b){return window.__veilKeccak(b)}
function selector(sig){return hex(keccak(new TextEncoder().encode(sig)).slice(0,4))}
function addrWord(a){return a.replace(/^0x/,'').toLowerCase().padStart(64,'0')}
function isAddr(a){return /^0x[0-9a-fA-F]{40}$/.test(String(a||'').trim())}
function trunc(a){return a?a.slice(0,6)+'…'+a.slice(-4):''}
function fmt(n){return Number(n).toLocaleString('en-US')}
function setStatus(m){var e=$('#q-status');if(e)e.textContent=m}
function setTx(hash,label){var e=$('#q-tx');if(e)e.innerHTML=hash?'<a href="https://testnet.bscscan.com/tx/'+hash+'" target="_blank" rel="noopener">'+label+': '+hash+'</a>':''}
function rpc(method,params){return fetch(RPC,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:method,params:params})}).then(function(r){return r.json()}).then(function(j){if(j.error)throw new Error(j.error.message||'RPC error');return j.result})}
function call(to,data){return rpc('eth_call',[{to:to,data:data},'latest'])}
function callUint(to,sig,arg){return call(to,'0x'+selector(sig)+(arg?addrWord(arg):'')).then(function(r){return BigInt(r)})}
function readSeed(){var v=$('#q-seed').value.trim().replace(/^0x/,'');
 if(!/^[0-9a-fA-F]{64}$/.test(v)){$('#q-keyhash').textContent='no seed yet';return false}
 var kp=window.ml_dsa65.keygen(unhex(v)),h='0x'+hex(keccak(kp.publicKey));
 $('#q-keyhash').textContent=h.slice(0,10)+'…'+h.slice(-6);
 if(window.__veilTx)window.__veilTx.setQuantumSeed(v);return true}
function refreshAccount(){
 var acct=$('#q-account').value.trim();
 var state=window.__veilTx?window.__veilTx.quantumState():{on:false};
 $('#q-mode').textContent=state.on?'Quantum ON':'Normal';
 $('#q-enable').textContent=state.on?'Disable Quantum Mode':'Enable Quantum Mode';
 $('#q-status-account').textContent=isAddr(acct)?trunc(acct):'not set';
 if(!isAddr(acct)){['#q-acct-vusd','#q-acct-shielded','#q-acct-nonce','#q-acct-position','#q-status-vusd','#q-status-shielded','#q-status-position','#q-status-policy','#q-status-nonce'].forEach(function(s){var e=$(s);if(e)e.textContent='—'});return Promise.resolve(null)}
 if(window.__veilTx)window.__veilTx.setQuantumAccount(acct);
 return Promise.all([callUint(VUSD,'balanceOf(address)',acct),callUint(VAULT,'shieldedBalanceOf(address)',acct),callUint(acct,'nonce()'),
  call(CREDIT,'0x'+selector('positionPlain(address)')+addrWord(acct)).catch(function(){return null}),
  call(POLICY,'0x'+selector('policyOf(address)')+addrWord(acct)).catch(function(){return null}),
  callUint(RECEIPT,'count()').catch(function(){return null})]).then(function(r){
  $('#q-acct-vusd').textContent=fmt(r[0])+' vUSD';$('#q-status-vusd').textContent=fmt(r[0])+' vUSD';
  $('#q-acct-shielded').textContent=fmt(r[1])+' vUSD';$('#q-status-shielded').textContent=fmt(r[1])+' vUSD';
  $('#q-acct-nonce').textContent=r[2].toString();$('#q-status-nonce').textContent=r[2].toString();
  var pos='read failed';
  if(r[3]){var coll=BigInt('0x'+r[3].slice(2,66)),debt=BigInt('0x'+r[3].slice(66,130)),exists=BigInt('0x'+r[3].slice(130,194))!==0n;
   pos=exists?fmt(coll)+' vUSD collateral · '+fmt(debt)+' vUSD debt':'no position yet'}
  $('#q-acct-position').textContent=pos;$('#q-status-position').textContent=pos;
  $('#q-status-policy').textContent=r[4]?(BigInt('0x'+r[4].slice(130,194))!==0n?'saved':'none yet'):'read failed';
  $('#q-status-receipts').textContent=r[5]===null?'read failed':r[5].toString();return r;
 }).catch(function(){$('#q-acct-vusd').textContent='read failed — is that a Quantum v3 account?';return null})}
function refreshProof(){
 call('0x0000000000000000000000000000000000000071','0x').then(function(r){$('#q-precompile').textContent=(r==='0x'+'0'.repeat(64))?'live on testnet':'unexpected reply'}).catch(function(){$('#q-precompile').textContent='RPC unreachable'});
 callUint(VAULT,'shieldedBalanceOf(address)',PROOF_ACCOUNT).then(function(v){$('#q-proof-shielded').textContent=fmt(v)+' vUSD'}).catch(function(){$('#q-proof-shielded').textContent='read failed'});
 callUint(PROOF_ACCOUNT,'nonce()').then(function(v){$('#q-proof-nonce').textContent=v.toString()}).catch(function(){$('#q-proof-nonce').textContent='read failed'})}
document.addEventListener('DOMContentLoaded',function(){
 refreshProof();
 try{var saved=localStorage.getItem('veilprime-quantum-account');if(saved&&isAddr(saved))$('#q-account').value=saved}catch(e){}
 refreshAccount();
 $('#q-gen').addEventListener('click',function(){var seed=new Uint8Array(32);crypto.getRandomValues(seed);$('#q-seed').value=hex(seed);readSeed();
  setStatus('New seed generated in this browser. Copy and back it up privately before deploying — it is the only key to the account.')});
 $('#q-copy-seed').addEventListener('click',function(){var v=$('#q-seed').value.trim();
  if(!v){setStatus('No seed to copy yet. Generate one first.');return}
  if(navigator.clipboard)navigator.clipboard.writeText(v).then(function(){setStatus('Seed copied. Store it somewhere private — anyone with it controls the account.')});
  else{$('#q-seed').select();setStatus('Select and copy the seed manually, then store it somewhere private.')}});
 $('#q-seed').addEventListener('input',readSeed);
 $('#q-account').addEventListener('input',refreshAccount);
 var infoBtn=$('#q-seed-info-btn'),info=$('#q-seed-info');
 infoBtn.addEventListener('click',function(){var open=info.hidden;info.hidden=!open;infoBtn.setAttribute('aria-expanded',String(open))});
 document.addEventListener('click',function(e){if(!info.hidden&&!info.contains(e.target)&&e.target!==infoBtn){info.hidden=true;infoBtn.setAttribute('aria-expanded','false')}});
 document.addEventListener('keydown',function(e){if(e.key==='Escape'&&!info.hidden){info.hidden=true;infoBtn.setAttribute('aria-expanded','false')}});
 $('#q-deploy').addEventListener('click',async function(){try{
   if(!readSeed()){setStatus('Generate a seed first, or paste a valid 64-hex seed. Nothing was sent.');return}
   setStatus('Deploying Quantum v3 account — confirm in wallet. Wallet pays gas and gets no authority.');
   var r=await window.__veilTx.deployQuantum($('#q-seed').value.trim());
   $('#q-account').value=r.address;setTx(r.hash,'Deploy transaction');
   setStatus('Quantum v3 account deployed: '+r.address+'. Back up seed now, then Enable Quantum Mode. Operations stay on Vault/Credit/Dark Pool/Policy/Receipts pages.');
   refreshAccount()}catch(e){setStatus((e&&e.message)||String(e))}});
 $('#q-enable').addEventListener('click',async function(){
  var state=window.__veilTx.quantumState();
  if(state.on){await window.__veilTx.setQuantumMode(false);refreshAccount();return}
  var acct=$('#q-account').value.trim();if(isAddr(acct))window.__veilTx.setQuantumAccount(acct);
  var ok=await window.__veilTx.setQuantumMode(true,{seedHex:$('#q-seed').value.trim()||undefined});
  if(ok)setStatus('Quantum Mode on site-wide. Use Vault, Credit, Dark Pool, Policy and Receipts pages as normal — they now act as this Quantum account.');
  refreshAccount()});
 document.addEventListener('veil-mode-changed',refreshAccount);
 document.addEventListener('veil-tx',function(){refreshAccount();refreshProof()});
});
})();
