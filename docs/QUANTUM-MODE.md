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
3. **Claim + shield.** Claim 100,000 test vUSD to the Quantum account and
   shield into vault custody. Every action is signed in-browser over a digest
   binding chain, account, action, amount, recipient, nonce and deadline.
4. **Open with FHE cashflow.** Cashflow is FHE-encrypted for
   (CreditEngineV2, Quantum account), so the Quantum account is the FHE actor.
   The signature additionally binds collateral, the cashflow ciphertext handle
   and `keccak256(proof)`. Collateral is capped by shielded balance; borrow is
   capped at 75% LTV, enforced in the contracts.
5. **Borrow / repay / unshield / send.** Each needs a fresh ML-DSA signature.
   The nonce increments on success and the deadline expires, so signatures
   cannot be replayed or redirected by the gas payer.
6. **Verify at `0x71`.** The account staticcalls BSC testnet's Hooke/BEP-736
   ML-DSA-65 precompile with `publicKey || digest || signature` (9,000 gas);
   it returns 1/0. Wrong key, ECDSA-alone, replay, tampered amount and swapped
   FHE proof revert before funds move.

Scope/limits: Quantum Mode covers claim, shield, unshield, open, borrow,
repay and send. Dark Pool, Policy and Receipts still use the normal wallet
path. FHE is lattice-based (post-quantum hardness); shielded/collateral/debt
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
