# VeilPrime Quantum Mode — ML-DSA-65 authorization (BSC testnet, chain 97)

Live: https://veilprime.vercel.app/quantum
Contract source: [`contracts/VeilQuantumAccount.sol`](../contracts/VeilQuantumAccount.sol)

## Why

VeilPrime's FHE data is lattice-based, already post-quantum in its hardness
assumption. The weak link was ECDSA wallet authorization. Quantum Mode
closes it: a smart account that only moves funds with an ML-DSA-65
(FIPS 204) signature, verified on-chain by BSC testnet's native
Hooke/BEP-736 precompile at `0x71` (9,000 gas, live on Chapel since
2026-12-21). A normal ECDSA wallet only pays gas; it has no authority.

## How it works — step by step

Two locks: FHE hides the private numbers; Quantum Mode decides who may act.

1. **Seed → ML-DSA-65 key.** Generate/import a 64-hex (32-byte) seed in the
   browser; it creates the ML-DSA-65 keypair locally. The seed is the Quantum
   private key — not a wallet seed phrase. Anyone with it controls the
   account; lost seed = lost account, no recovery.
2. **Deploy the Quantum account.** A normal ECDSA wallet pays deployment gas.
   The account stores only `keccak256(publicKey)` immutably and has no ECDSA
   owner, admin, upgrade or recovery path — the gas payer gets no authority.
3. **Claim + shield.** With Quantum ON, use existing Vault controls to claim 100,000 test vUSD to the Quantum account and
   shield into vault custody. Every action is signed in-browser over a digest
   binding chain, account, action, amount, recipient, nonce and deadline.
4. **Open with FHE cashflow.** Cashflow is FHE-encrypted for
   (CreditEngineV2, Quantum account), so the Quantum account is the FHE actor.
   The signature additionally binds collateral, the cashflow ciphertext handle
   and `keccak256(proof)`. Collateral is capped by shielded balance; borrow is
   capped at 75% LTV, enforced in the contracts.
5. **Every module, same controls.** The Quantum Mode switch in the wallet dropdown (mirrored by the button on the Quantum page) switches all existing page controls. Quantum ON: borrow, repay, unshield, send, Dark Pool sealed order/epoch close, Policy save/allowlist/revoke/pre-flight and Receipts issue/export each need a fresh ML-DSA signature. Quantum OFF: the same controls act as the normal wallet. The Quantum page is setup, balance, status and proof only.
   The nonce increments on success and the deadline expires, so signatures
   cannot be replayed or redirected by the gas payer.
6. **Verify at `0x71`.** The account staticcalls BSC testnet's Hooke/BEP-736
   ML-DSA-65 precompile with `publicKey || digest || signature` (9,000 gas);
   it returns 1/0. Wrong key, ECDSA-alone, replay, tampered amount and swapped
   FHE proof revert before funds move.

Scope/Limits: Quantum Mode covers claim, shield, unshield, open, borrow,
repay, health, send/receive, Dark Pool, Policy and Receipts through the
existing controls on their own pages. Balances, positions, policy, receipts
and activity follow the active account and do not auto-migrate. The seed is
session-only and cleared on tab close; mode/account persist and require
unlocking again. FHE is lattice-based (post-quantum hardness); shielded/collateral/debt
enforcement amounts are plaintext mirrors. The outer transaction envelope is
ECDSA-signed by the gas payer, who controls nothing. Hooke is live on BSC
testnet, pending on mainnet. Unaudited.

## Design

- Immutable owner-key hash; **no ECDSA owner, admin, upgrade, or recovery**
  path exists in the account code.
- `execute` covers claim, shield, unshield, borrow, repay, and send.
  `executeOpen` opens a credit position: the FHE encrypted-cashflow input
  proof is generated for (contract = CreditEngineV2, user = Quantum
  account), so the Quantum account is the FHE actor.
- Every signature binds chain, account, action, amounts, counterparty /
  cashflow handle / `keccak256(proof)`, nonce, and deadline — the gas
  payer cannot swap, tamper, or replay an authorization.
- v104 enforcement is unchanged: open-position collateral is capped by
  shielded balance (`insufficient shielded balance`), borrow is capped at
  75% LTV (`exceeds LTV`).
- The seed is generated/imported in the browser (64 hex chars = 32-byte
  ML-DSA private-key seed). It is not a wallet secret key or recovery
  phrase and must never be shared. Lost seed = lost account.

## Proof — 20/20 on BSC testnet (25 Dec 2026)

Proof account v2: `0xbF3687A358f1580cD904d99635d8d0a637bdE64A`
(owner key hash `0x3a6db9ae641701bae3b4eaa24147f8619ce41ff10041a9666a92cc659a46c78b`).
Gas payer (ECDSA, no authority): `0x038E767e1b35b5C1B657413B3B57698C136Bd393`.

| Step | Result |
| --- | --- |
| Deploy Quantum account v2 | tx `0x6aa0cdaee2d882d51b5a5e7838683d8129d4471d006c7a815caf2dd6227a9696` |
| PQ shield 45,000 vUSD | tx `0x504827236f389902ba6fd9e877e5bcb35ce3a9fb2fcc91c068133e071b7c3415` |
| PQ open position 40,000 (cashflow 25,000 FHE-encrypted) | tx `0x7113e0b30e2f9cbe3b81547e60bb4fe08c6115aabb1c23f0fdbe486235ea5ac6` |
| PQ borrow 30,000 (75% LTV cap) | tx `0x32297051f5c45c661a43d46fd03848e02fd9a38edcf7516f174d24e91a3276ba` |
| PQ repay 10,000 | tx `0xcd3ba59c6e2524947a53594ca265c5a318a752c1d4e9bd6a9eac634f8104ac7b` |
| Final state | collateral 40,000, debt 20,000, shielded 25,000, nonce 4 |
| Rejected | wrong key, ECDSA-alone, replay, tampered collateral, swapped proof (all `BadSignature`); open above shielded balance; borrow above LTV |

The v1 account (`0x23cd8c7b67873739FD33F716459793FF1425AA39`) additionally
proved PQ claim 100,000 vUSD, shield, and unshield, including a real
wrong-key reverting transaction. Deployment record with all hashes:
[`deployment.json`](../deployment.json) (`quantumMode` section).

## Limits

- Outer transaction envelope is ECDSA-signed by the gas payer; that key
  controls nothing. BSC mainnet Hooke activation is pending — testnet-only
  today; the same account works on mainnet unchanged once Hooke lands.
- FHE data is lattice-based (post-quantum hardness); shielded/collateral/
  debt enforcement amounts remain plaintext mirrors, as labelled in v108.
- The contract hardcodes the BSC testnet VeilPrime addresses (sample scope).
- Lost seed = lost account. No rotation/recovery yet. Unaudited.
- v2 negatives/caps were proven by `eth_call` simulation against the live
  deployed account (exact revert reasons); v1 has a real wrong-key revert
  transaction on the same design.


## Global Quantum Mode v3 real proof (25 Dec 2026)

The Quantum Mode switch in the wallet dropdown (mirrored by the button on the Quantum page) switches every existing control between normal wallet and
Quantum account; Quantum page is setup/balance/status/proof only. v3 account
`0xE5CBc9B69633377C9Bc381262bDede7BAdc1DD48` passed 17/17 real BSC testnet checks. Transactions:
- deploy: https://testnet.bscscan.com/tx/0x5eef786c9dc858e62aadc052754041e3a60f6c9e84abba44e1c3219931d69b3c
- core_claim: https://testnet.bscscan.com/tx/0x857b202b233c64157ebcdda6fca4b15806b3ef0dda2d0050b8f4dff142521052
- core_shield_1000: https://testnet.bscscan.com/tx/0x51ce1fc586d7ca2cd929b437af06d3e261cb2b3510de7b84948ba2921f9389e7
- policy_set: https://testnet.bscscan.com/tx/0x57c76fb1b7c57ccc25f1633ff7a6f686362c06e82635e8b592376fa629b6590f
- policy_allowlist: https://testnet.bscscan.com/tx/0x459e9bcf79be41c04a0006d89ea5c7e1ec8c8296d93566665f334dff4ff19f59
- policy_check_spend: https://testnet.bscscan.com/tx/0xf5f3cec0e8963b8687f52126d67fedae74e4dbe15a68a3e1dc578fb1acc84057
- receipt_issue: https://testnet.bscscan.com/tx/0x3dfd37c80d8128d47929db3491b080707a5907567d28f909d0733778e2a1c9c1
- darkpool_close_epoch: https://testnet.bscscan.com/tx/0xe7c3ff4d12cb7133fb6dce86d15cb5494fbbbf8883f20fd51908d7ec3bac2bda
- darkpool_order: https://testnet.bscscan.com/tx/0x4b71cdbbc28992d5b8044b552e69f65cbb267e59bb043ee38dbb62283529cbf5
Wrong key, ECDSA-alone, replay, tampered receipt hash and expired signature
were rejected by eth_call against the live v3 account. Final nonce 8,
99,000 vUSD wallet balance in account, 1,000 shielded.
