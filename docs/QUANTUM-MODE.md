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

## Honest limits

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
