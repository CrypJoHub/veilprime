// VeilPrime Quantum Mode — ML-DSA-65 smart account UI (BSC testnet, Hooke/BEP-736).
// Seed stays in this page's memory/input only; never stored, never sent.
// The connected ECDSA wallet only pays gas. Authorization is the ML-DSA signature,
// verified on-chain by the native 0x71 precompile.
(function () {
  'use strict';
  var RPC = 'https://bsc-testnet-rpc.publicnode.com';
  var VUSD = '0xA3CcF01f83Ba31cC62b3c03ccD10e5Dc406012A0';
  var VAULT = '0x9042Cf442aA9e621CBE8B8239153D6F9A1f1347f';
  var CREDIT = '0xf1e5aAd27116034469F0957A65eA2eDD13549d44';
  var PROOF_ACCOUNT = '0xbF3687A358f1580cD904d99635d8d0a637bdE64A';
  var BYTECODE = '0x60a034607157601f610aa438819003918201601f19168301916001600160401b03831184841017607557808492602094604052833981010312607157518015606257608052604051610a1a908161008a8239608051818181606801526109560152f35b63d27b444360e01b5f5260045ffd5b5f80fd5b634e487b7160e01b5f52604160045260245ffdfe6080604052600436101561001a575b3615610018575f80fd5b005b5f803560e01c80630188b561146105ef57806381c0332f146100ab578063affed0e01461008e5763c01bc22114610051575061000e565b3461008b578060031936011261008b5760206040517f00000000000000000000000000000000000000000000000000000000000000008152f35b80fd5b503461008b578060031936011261008b5760209054604051908152f35b503461008b5760c036600319011261008b5760043560ff81168082036105eb5760243567ffffffffffffffff8116918282036105e7576044356001600160a01b038116949092908584036105e3576064359160843567ffffffffffffffff81116105df5761011d903690600401610830565b9060a43567ffffffffffffffff81116105db5761013e903690600401610830565b9490938642116105cc57600688116105bd57906101e995949392918c54976040519160208301936f5665696c5072696d655175616e74756d60801b85524660308501523060601b605085015260ff60f81b9060f81b16606484015267ffffffffffffffff60c01b9060c01b1660658301526bffffffffffffffffffffffff198b60601b16606d83015288608183015260a182015260a181526101e160c18261085e565b51902061092d565b156105ae576001810180911161059a5785558061027c575050505073a3ccf01f83ba31cc62b3c03ccd10e5dc406012a03b1561008b5760405163de5f72fd60e01b8152819081816004818373a3ccf01f83ba31cc62b3c03ccd10e5dc406012a05af180156102715761025c575b50505b80f35b816102669161085e565b61008b57805f610256565b6040513d84823e3d90fd5b600181036103a5575050809150156103965760405163095ea7b360e01b8152739042cf442aa9e621cbe8b8239153d6f9a1f1347f6004820152602481018290526020816044818673a3ccf01f83ba31cc62b3c03ccd10e5dc406012a05af190811561038b57839161035c575b501561034d578190739042cf442aa9e621cbe8b8239153d6f9a1f1347f3b1561034a57604051906314590d9760e31b82526004820152818160248183739042cf442aa9e621cbe8b8239153d6f9a1f1347f5af180156102715761025c57505080f35b50fd5b6312171d8360e31b8252600482fd5b61037e915060203d602011610384575b610376818361085e565b810190610915565b5f6102e8565b503d61036c565b6040513d85823e3d90fd5b631f2a200560e01b8252600482fd5b6002810361041357505080915015610396578190739042cf442aa9e621cbe8b8239153d6f9a1f1347f3b1561034a576040519063a52d4ec360e01b82526004820152818160248183739042cf442aa9e621cbe8b8239153d6f9a1f1347f5af180156102715761025c57505080f35b600381036104815750508091501561039657819073f1e5aad27116034469f0957a65ea2edd13549d443b1561034a576040519063830c408d60e01b8252600482015281816024818373f1e5aad27116034469f0957a65ea2edd13549d445af180156102715761025c57505080f35b600481036104ef5750508091501561039657819073f1e5aad27116034469f0957a65ea2edd13549d443b1561034a576040519063e110b71960e01b8252600482015281816024818373f1e5aad27116034469f0957a65ea2edd13549d445af180156102715761025c57505080f35b60050361058357508115610574576040519163a9059cbb60e01b8352600483015260248201526020816044818573a3ccf01f83ba31cc62b3c03ccd10e5dc406012a05af1908115610271578291610555575b50610259576312171d8360e31b8152600490fd5b61056e915060203d60201161038457610376818361085e565b5f610541565b63d27b444360e01b8352600483fd5b909115610574578280809381935af16105416108e6565b634e487b7160e01b86526011600452602486fd5b635cd5d23360e01b8652600486fd5b6355cfbc4f60e01b8c5260048cfd5b630407b05b60e31b8c5260048cfd5b8a80fd5b8880fd5b8680fd5b8480fd5b8280fd5b50346107eb5760c03660031901126107eb5760043567ffffffffffffffff81168082036107eb5760243560443567ffffffffffffffff81116107eb57610639903690600401610830565b90936064359060843567ffffffffffffffff81116107eb5761065f903690600401610830565b9060a43567ffffffffffffffff81116107eb57610680903690600401610830565b9290918542116108215788156108125761073a9461069f36898d6108b0565b602081519101205f54976040519160208301936f5665696c5072696d655175616e74756d60801b85524660308501523060601b6050850152600760f81b606485015267ffffffffffffffff60c01b9060c01b166065840152733c796ab49c4580d11a7c255e997a8bb744d5275160621b606d8401528b608184015260a18301528860c183015260e182015260e181526101e16101018261085e565b1561080357600181018091116107ef575f5573f1e5aad27116034469f0957a65ea2edd13549d443b156107eb575f92816084926040519687958694630139d66360e41b86526004860152602485015260606044850152816064850152848401378181018301859052601f01601f191681010301818373f1e5aad27116034469f0957a65ea2edd13549d445af180156107e0576107d4575080f35b61001891505f9061085e565b6040513d5f823e3d90fd5b5f80fd5b634e487b7160e01b5f52601160045260245ffd5b635cd5d23360e01b5f5260045ffd5b631f2a200560e01b5f5260045ffd5b630407b05b60e31b5f5260045ffd5b9181601f840112156107eb5782359167ffffffffffffffff83116107eb57602083818601950101116107eb57565b90601f8019910116810190811067ffffffffffffffff82111761088057604052565b634e487b7160e01b5f52604160045260245ffd5b67ffffffffffffffff811161088057601f01601f191660200190565b9291926108bc82610894565b916108ca604051938461085e565b8294818452818301116107eb578281602093845f960137010152565b3d15610910573d906108f782610894565b91610905604051938461085e565b82523d5f602084013e565b606090565b908160209103126107eb575180151581036107eb5790565b929091926107a08414801590610a01575b6109f85761094d3685856108b0565b602081519101207f0000000000000000000000000000000000000000000000000000000000000000036109f85760205f959481866109b6948998604051978589968688019b8c37860192858401526040830137010186838201520301601f19810183528261085e565b519060715afa6109c46108e6565b816109ec575b816109d3575090565b90506020818051810103126107eb576020015160011490565b805160201491506109ca565b50505050505f90565b50610ced85141561093e56fea164736f6c634300081a000a';
  var ACTIONS = { claim: 0, shield: 1, unshield: 2, borrow: 3, repay: 4, send: 5 };
  var $ = function (s) { return document.querySelector(s); };
  var kp = null, busy = false;

  function hex(bytes) { return Array.from(bytes, function (b) { return b.toString(16).padStart(2, '0'); }).join(''); }
  function unhex(h) { h = h.replace(/^0x/, ''); var a = new Uint8Array(h.length / 2); for (var i = 0; i < a.length; i++) a[i] = parseInt(h.substr(i * 2, 2), 16); return a; }
  function keccak(bytes) { return window.__veilKeccak(bytes); }
  function selector(sig) { return hex(keccak(new TextEncoder().encode(sig)).slice(0, 4)); }
  function word(v) { return BigInt(v).toString(16).padStart(64, '0'); }
  function addrWord(a) { return a.replace(/^0x/, '').toLowerCase().padStart(64, '0'); }
  function bytesTail(bytes) { var h = hex(bytes); return word(bytes.length) + h.padEnd(Math.ceil(h.length / 64) * 64, '0'); }
  function addrBytes(a) { return unhex(a.replace(/^0x/, '')); }
  function u64Bytes(v) { var b = new Uint8Array(8); var x = BigInt(v); for (var i = 7; i >= 0; i--) { b[i] = Number(x & 255n); x >>= 8n; } return b; }
  function wordBytes(v) { return unhex(word(v)); }
  function concatBytes(parts) { var n = parts.reduce(function (a, p) { return a + p.length; }, 0);
    var out = new Uint8Array(n), o = 0; parts.forEach(function (p) { out.set(p, o); o += p.length; }); return out; }
  // Packed digests, byte-identical to VeilQuantumAccount._digest/_digestOpen.
  function qDigest(acct, action, amount, recipient, nonce, deadline) {
    return keccak(concatBytes([new TextEncoder().encode('VeilPrimeQuantum'), wordBytes(97),
      addrBytes(acct), new Uint8Array([action]), u64Bytes(amount), addrBytes(recipient),
      wordBytes(nonce), wordBytes(deadline)]));
  }
  function qDigestOpen(acct, collateral, handleHex, proofBytes, nonce, deadline) {
    return keccak(concatBytes([new TextEncoder().encode('VeilPrimeQuantum'), wordBytes(97),
      addrBytes(acct), new Uint8Array([7]), u64Bytes(collateral), addrBytes(CREDIT),
      unhex(handleHex), keccak(proofBytes), wordBytes(nonce), wordBytes(deadline)]));
  }
  window.__veilQuantumDigest = { digest: qDigest, digestOpen: qDigestOpen };
  function isAddr(a) { return /^0x[0-9a-fA-F]{40}$/.test(String(a || '').trim()); }
  function trunc(a) { return a ? a.slice(0, 6) + '…' + a.slice(-4) : ''; }
  function fmt(n) { return Number(n).toLocaleString('en-US'); }

  function setStatus(m) { var e = $('#q-status'); if (e) e.textContent = m; }
  function setTx(hash, label) {
    var e = $('#q-tx'); if (!e) return;
    e.innerHTML = hash ? '<a href="https://testnet.bscscan.com/tx/' + hash + '" target="_blank" rel="noopener">' +
      (label || 'Transaction') + ': ' + hash + '</a>' : '';
  }

  function rpc(method, params) {
    return fetch(RPC, { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: method, params: params }) })
      .then(function (r) { return r.json(); })
      .then(function (j) { if (j.error) throw new Error(j.error.message || 'RPC error'); return j.result; });
  }
  function call(to, data) { return rpc('eth_call', [{ to: to, data: data }, 'latest']); }
  function callUint(to, sig, argAddr) {
    return call(to, '0x' + selector(sig) + (argAddr ? addrWord(argAddr) : ''))
      .then(function (r) { return BigInt(r); });
  }

  // ---- seed ----
  function setSeed(seedBytes, note) {
    kp = window.ml_dsa65.keygen(seedBytes);
    $('#q-seed').value = hex(seedBytes);
    $('#q-keyhash').textContent = '0x' + hex(keccak(kp.publicKey)).slice(0, 10) + '…' + hex(keccak(kp.publicKey)).slice(-6);
    setStatus(note || 'Seed ready. Deploy a Quantum account, or paste an existing account address this seed controls.');
  }
  function readSeedInput() {
    var v = $('#q-seed').value.trim().replace(/^0x/, '');
    if (!/^[0-9a-fA-F]{64}$/.test(v)) { kp = null; $('#q-keyhash').textContent = 'no seed yet'; return false; }
    if (!kp || hex(kp.secretKey).indexOf(v.toLowerCase()) === -1) {
      try { kp = window.ml_dsa65.keygen(unhex(v)); } catch (e) { kp = null; return false; }
      $('#q-keyhash').textContent = '0x' + hex(keccak(kp.publicKey)).slice(0, 10) + '…' + hex(keccak(kp.publicKey)).slice(-6);
    }
    return true;
  }

  // ---- account state (public RPC reads) ----
  function refreshAccount() {
    var acct = $('#q-account').value.trim();
    if (!isAddr(acct)) { $('#q-acct-vusd').textContent = '—'; $('#q-acct-shielded').textContent = '—'; $('#q-acct-nonce').textContent = '—'; var pe0 = $('#q-acct-position'); if (pe0) pe0.textContent = '—'; return Promise.resolve(null); }
    return Promise.all([
      callUint(VUSD, 'balanceOf(address)', acct),
      callUint(VAULT, 'shieldedBalanceOf(address)', acct),
      callUint(acct, 'nonce()'),
      call(acct, '0x' + selector('ownerKeyHash()')),
      call(CREDIT, '0x' + selector('positionPlain(address)') + addrWord(acct)).catch(function () { return null; })
    ]).then(function (r) {
      $('#q-acct-vusd').textContent = fmt(r[0]) + ' vUSD';
      $('#q-acct-shielded').textContent = fmt(r[1]) + ' vUSD';
      $('#q-acct-nonce').textContent = r[2].toString();
      var pe = $('#q-acct-position');
      if (pe) {
        if (r[4]) {
          var coll = BigInt('0x' + r[4].slice(2, 66)), debt = BigInt('0x' + r[4].slice(66, 130));
          var exists = BigInt('0x' + r[4].slice(130, 194)) !== 0n;
          pe.textContent = exists ? fmt(coll) + ' vUSD collateral · ' + fmt(debt) + ' vUSD debt' : 'no position yet';
        } else pe.textContent = 'read failed';
      }
      return { vusd: r[0], shielded: r[1], nonce: r[2], ownerKeyHash: r[3] };
    }).catch(function () {
      $('#q-acct-vusd').textContent = 'read failed — is that a Quantum account?';
      return null;
    });
  }
  function refreshProof() {
    call('0x0000000000000000000000000000000000000071', '0x').then(function (r) {
      $('#q-precompile').textContent = (r === '0x' + '0'.repeat(64)) ? 'live on testnet' : 'unexpected reply';
    }).catch(function () { $('#q-precompile').textContent = 'RPC unreachable'; });
    callUint(VAULT, 'shieldedBalanceOf(address)', PROOF_ACCOUNT)
      .then(function (v) { $('#q-proof-shielded').textContent = fmt(v) + ' vUSD'; })
      .catch(function () { $('#q-proof-shielded').textContent = 'read failed'; });
    callUint(PROOF_ACCOUNT, 'nonce()')
      .then(function (v) { $('#q-proof-nonce').textContent = v.toString(); })
      .catch(function () { $('#q-proof-nonce').textContent = 'read failed'; });
  }

  // ---- wallet (gas payer only) ----
  function ensureWallet() {
    if (!window.ethereum || !window.ethereum.request)
      return Promise.reject(new Error('No wallet found. Install a wallet, connect it (top right), then try again. The wallet only pays gas.'));
    return window.ethereum.request({ method: 'eth_requestAccounts' }).then(function (accs) {
      if (!accs || !accs[0]) throw new Error('Wallet connection was declined. Nothing was sent.');
      var payer = accs[0];
      return window.ethereum.request({ method: 'eth_chainId' }).then(function (cid) {
        if (cid === '0x61') return payer;
        return window.ethereum.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: '0x61' }] })
          .catch(function (e) {
            if (e && e.code === 4902) return window.ethereum.request({ method: 'wallet_addEthereumChain', params: [{
              chainId: '0x61', chainName: 'BSC Testnet',
              rpcUrls: ['https://data-seed-prebsc-1-s1.binance.org:8545'],
              nativeCurrency: { name: 'tBNB', symbol: 'tBNB', decimals: 18 },
              blockExplorerUrls: ['https://testnet.bscscan.com'] }] });
            throw new Error('Switch your wallet to BSC Testnet (chain 97), then try again. Nothing was sent.');
          }).then(function () { return payer; });
      });
    }).then(function (payer) { $('#q-payer').textContent = trunc(payer) + ' (gas only)'; return payer; });
  }
  function sendTx(payer, to, data) {
    var tx = { from: payer, data: data, value: '0x0' };
    if (to) tx.to = to;
    return window.ethereum.request({ method: 'eth_estimateGas', params: [tx] })
      .then(function (est) { tx.gas = '0x' + (BigInt(est) * 120n / 100n).toString(16); })
      .catch(function () { /* let the wallet estimate; a reverting call surfaces there */ })
      .then(function () { return window.ethereum.request({ method: 'eth_sendTransaction', params: [tx] }); });
  }
  function waitReceipt(hash) {
    var tries = 0;
    return new Promise(function (resolve, reject) {
      (function poll() {
        rpc('eth_getTransactionReceipt', [hash]).then(function (r) {
          if (r) return resolve(r);
          if (++tries > 90) return reject(new Error('Transaction sent but not confirmed yet. Check the explorer link.'));
          setTimeout(poll, 2000);
        }).catch(function () { if (++tries > 90) reject(new Error('Could not read the receipt. Check the explorer link.')); else setTimeout(poll, 2000); });
      })();
    });
  }
  function friendly(e) {
    var m = (e && (e.message || e.reason)) || String(e);
    if (/user rejected|denied/i.test(m)) return 'Wallet request declined. Nothing was sent.';
    if (/insufficient funds/i.test(m)) return 'Gas payer has no tBNB. Receive free tBNB on BSC Testnet first, then try again.';
    if (/invalid ML-DSA/i.test(m)) return 'Signature rejected on-chain: this seed does not control that Quantum account. Nothing moved.';
    return m.length > 220 ? m.slice(0, 220) + '…' : m;
  }
  function guard(fn) {
    return function () {
      if (busy) { setStatus('One Quantum action at a time — wait for the current one to finish.'); return; }
      busy = true;
      Promise.resolve().then(fn).catch(function (e) { setStatus(friendly(e)); })
        .then(function () { busy = false; refreshAccount(); refreshProof(); });
    };
  }

  // ---- deploy ----
  function deploy() {
    if (!readSeedInput()) { setStatus('Generate a seed first, or paste a valid 64-hex seed. Nothing was sent.'); return; }
    setStatus('Connecting wallet (gas payer only)…');
    return ensureWallet().then(function (payer) {
      var args = hex(keccak(kp.publicKey));
      setStatus('Deploying your Quantum account — confirm in your wallet. The wallet pays gas and gets no authority.');
      return sendTx(payer, null, BYTECODE + args);
    }).then(function (hash) {
      setTx(hash, 'Deploy transaction');
      setStatus('Deploy sent, waiting for confirmation…');
      return waitReceipt(hash);
    }).then(function (r) {
      if (r.status !== '0x1' || !r.contractAddress) throw new Error('Deployment failed on-chain. No account was created.');
      $('#q-account').value = r.contractAddress;
      try { localStorage.setItem('veilprime-quantum-account', r.contractAddress); } catch (e) {}
      setStatus('Quantum account deployed: ' + r.contractAddress + '. Back up your seed now — it is the only key. Next: claim vUSD.');
    });
  }

  // ---- PQ-authorized actions ----
  function execute(kind) {
    var acct = $('#q-account').value.trim();
    if (!readSeedInput()) { setStatus('Generate or paste your ML-DSA seed first. Nothing was sent.'); return; }
    if (!isAddr(acct)) { setStatus('Deploy a Quantum account first, or paste its address. Nothing was sent.'); return; }
    var amount = 0n, recipient = '0x0000000000000000000000000000000000000000';
    if (kind === 'open') {
      var collRaw = $('#q-coll').value.trim().replace(/,/g, '');
      var cashRaw = $('#q-cash').value.trim().replace(/,/g, '');
      if (!/^\d+$/.test(collRaw) || BigInt(collRaw) <= 0n) { setStatus('Enter collateral in vUSD (from shielded balance), for example 40000. Nothing was sent.'); return; }
      if (!/^\d+$/.test(cashRaw) || BigInt(cashRaw) <= 0n) { setStatus('Enter cashflow in vUSD (encrypted, attested income), for example 25000. Nothing was sent.'); return; }
      amount = BigInt(collRaw);
      window.__qCashflow = BigInt(cashRaw);
    } else if (kind !== 'claim') {
      var raw = $('#q-amt').value.trim().replace(/,/g, '');
      if (!/^\d+$/.test(raw) || BigInt(raw) <= 0n) { setStatus('Enter a whole vUSD amount above 0. Nothing was sent.'); return; }
      amount = BigInt(raw);
    }
    if (kind === 'send') {
      recipient = $('#q-recipient').value.trim();
      if (!isAddr(recipient) || /^0x0+$/.test(recipient)) { setStatus('Enter a valid recipient address. Nothing was sent.'); return; }
      if (recipient.toLowerCase() === acct.toLowerCase()) { setStatus('That is the Quantum account itself. Enter the recipient instead. Nothing was sent.'); return; }
    }
    setStatus('Reading Quantum account state…');
    return refreshAccount().then(function (st) {
      if (!st) throw new Error('Could not read that account. Check the address is a deployed Quantum account.');
      if (('0x' + hex(keccak(kp.publicKey))) !== st.ownerKeyHash.toLowerCase())
        throw new Error('This seed does not control that Quantum account (owner key hash mismatch). Nothing was sent.');
      if (kind === 'shield' && amount > st.vusd)
        throw new Error('Insufficient vUSD in Quantum account: it holds ' + fmt(st.vusd) + ' vUSD. Claim first, then shield. Nothing was sent.');
      if (kind === 'send' && amount > st.vusd)
        throw new Error('Insufficient vUSD in Quantum account: it holds ' + fmt(st.vusd) + ' vUSD. Nothing was sent.');
      if ((kind === 'unshield' || kind === 'repay') && amount > st.shielded)
        throw new Error('Insufficient shielded vUSD: shielded balance is ' + fmt(st.shielded) + ' vUSD. Nothing was sent.');
      var pre = Promise.resolve();
      if (kind === 'claim') pre = callUint(VUSD, 'lastClaim(address)', acct).then(function (last) {
        var wait = Number(last) + 3600 - Math.floor(Date.now() / 1000);
        if (last > 0n && wait > 0) throw new Error('Faucet cooldown for this Quantum account: try again in about ' + Math.ceil(wait / 60) + ' minutes. Nothing was sent.');
      });
      if (kind === 'borrow' || kind === 'repay') pre = call(CREDIT, '0x' + selector('positionPlain(address)') + addrWord(acct))
        .then(function (r) {
          var exists = BigInt('0x' + r.slice(2 + 128, 2 + 192)) !== 0n;
          if (!exists) throw new Error('The Quantum account has no credit position yet. Open one below first (collateral from shielded balance), then borrow. Nothing was sent.');
        });
      if (kind === 'open') {
        if (amount > st.shielded)
          throw new Error('Insufficient shielded vUSD: shielded balance is ' + fmt(st.shielded) + ' vUSD but collateral is ' + fmt(amount) + ' vUSD. Claim and shield first. Nothing was sent.');
      }
      return pre.then(function () { return st; });
    }).then(function (st) {
      var deadline = BigInt(Math.floor(Date.now() / 1000) + 3600);
      if (kind === 'open') return openData(acct, st, amount, deadline);
      var action = ACTIONS[kind];
      setStatus('Signing with ML-DSA-65 in your browser…');
      var sig = window.ml_dsa65.sign(qDigest(acct, action, amount, recipient, st.nonce, deadline), kp.secretKey);
      var data = '0x' + selector('execute(uint8,uint64,address,uint256,bytes,bytes)') +
        word(action) + word(amount) + addrWord(recipient) + word(deadline) +
        word(192) + word(192 + 32 + 1952) +
        bytesTail(kp.publicKey) + bytesTail(sig);
      return ensureWallet().then(function (payer) {
        setStatus('Submitting — confirm in your wallet. It only pays gas; the ML-DSA signature authorizes.');
        return sendTx(payer, acct, data);
      });
    }).then(function (hash) {
      setTx(hash, 'Quantum ' + kind + ' transaction');
      setStatus('Sent, waiting for confirmation…');
      return waitReceipt(hash);
    }).then(function (r) {
      if (r.status !== '0x1') throw new Error('Transaction reverted on-chain. Nothing moved — check the explorer link.');
      var labels = { claim: 'Claimed 100,000 vUSD to your Quantum account.', shield: 'Shielded ' + fmt(amount) + ' vUSD.',
        unshield: 'Unshielded ' + fmt(amount) + ' vUSD to the Quantum account.', borrow: 'Borrowed ' + fmt(amount) + ' vUSD into shielded balance.',
        repay: 'Repaid ' + fmt(amount) + ' vUSD.', send: 'Sent ' + fmt(amount) + ' vUSD to ' + trunc(recipient) + '.',
        open: 'Position opened under your Quantum account with ' + fmt(amount) + ' vUSD collateral. Max borrow at 75% LTV is shown on the Credit page.' };
      setStatus(labels[kind] + ' Authorized by ML-DSA-65, verified by the 0x71 precompile.');
    });
  }

  // ---- open position: FHE cashflow proof generated for (Credit, Quantum account) ----
  var fheLib = null;
  function loadFheLib() {
    if (fheLib) return Promise.resolve(fheLib);
    return new Promise(function (res, rej) {
      var sc = document.createElement('script'); sc.src = 'veil-lib.js';
      sc.onload = function () { fheLib = window.__veilLib; fheLib.setFhevmRuntimeConfig({ singleThread: true }); res(fheLib); };
      sc.onerror = function () { rej(new Error('FHE library failed to load. Nothing was sent.')); };
      document.head.appendChild(sc);
    });
  }
  function openData(acct, st, collateral, deadline) {
    setStatus('Encrypting cashflow in your browser via Zama FHE, bound to your Quantum account. This can take about a minute; your wallet prompt comes after.');
    return ensureWallet().then(function (payer) {
      return loadFheLib().then(function (lib) {
        var provider = new lib.BrowserProvider(window.ethereum);
        var client = lib.createFhevmClient({ provider: provider, chain: lib.bscTestnet,
          options: { keyVerification: { chain: lib.sepolia,
            client: new lib.JsonRpcProvider('https://ethereum-sepolia-rpc.publicnode.com', 11155111) } } });
        return client.encryptValues({ contractAddress: CREDIT, userAddress: acct,
          values: [{ type: 'uint64', value: window.__qCashflow }] });
      }).then(function (enc) {
        var handle = enc.encryptedValues[0];
        var proofBytes = unhex(enc.inputProof);
        setStatus('Encryption done. Signing the open-position digest with ML-DSA-65…');
        var sig = window.ml_dsa65.sign(qDigestOpen(acct, collateral, handle, proofBytes, st.nonce, deadline), kp.secretKey);
        var proofTail = bytesTail(proofBytes);
        var data = '0x' + selector('executeOpen(uint64,bytes32,bytes,uint256,bytes,bytes)') +
          word(collateral) + handle.replace(/^0x/, '') +
          word(192) + word(deadline) +
          word(192 + proofTail.length / 2) + word(192 + proofTail.length / 2 + 32 + 1952) +
          proofTail + bytesTail(kp.publicKey) + bytesTail(sig);
        setStatus('Submitting — confirm in your wallet. It only pays gas; the ML-DSA signature authorizes.');
        return sendTx(payer, acct, data);
      });
    });
  }

  // ---- wire up ----
  document.addEventListener('DOMContentLoaded', function () {
    refreshProof();
    try {
      var saved = localStorage.getItem('veilprime-quantum-account');
      if (saved && isAddr(saved)) { $('#q-account').value = saved; refreshAccount(); }
    } catch (e) {}
    $('#q-gen').addEventListener('click', function () {
      var seed = new Uint8Array(32); crypto.getRandomValues(seed);
      setSeed(seed, 'New seed generated in this browser. Copy and back it up privately before deploying — it is the only key to the account.');
    });
    $('#q-copy-seed').addEventListener('click', function () {
      var v = $('#q-seed').value.trim();
      if (!v) { setStatus('No seed to copy yet. Generate one first.'); return; }
      if (navigator.clipboard) navigator.clipboard.writeText(v).then(function () { setStatus('Seed copied. Store it somewhere private — anyone with it controls the account.'); });
      else { $('#q-seed').select(); setStatus('Select and copy the seed manually, then store it somewhere private.'); }
    });
    $('#q-seed').addEventListener('input', function () { readSeedInput(); });
    $('#q-account').addEventListener('input', function () { refreshAccount(); });
    var infoBtn = $('#q-seed-info-btn'), info = $('#q-seed-info');
    infoBtn.addEventListener('click', function () {
      var open = info.hidden; info.hidden = !open;
      infoBtn.setAttribute('aria-expanded', String(open));
    });
    document.addEventListener('click', function (e) {
      if (!info.hidden && !info.contains(e.target) && e.target !== infoBtn) {
        info.hidden = true; infoBtn.setAttribute('aria-expanded', 'false');
      }
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && !info.hidden) { info.hidden = true; infoBtn.setAttribute('aria-expanded', 'false'); }
    });
    $('#q-deploy').addEventListener('click', guard(deploy));
    document.querySelectorAll('[data-q]').forEach(function (b) {
      b.addEventListener('click', guard(function () { return execute(b.getAttribute('data-q')); }));
    });
  });
})();
