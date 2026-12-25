# VeilPrime

Confidential prime brokerage on **BSC testnet (chain 97)**, built with Zama
FHE (`@fhevm/solidity`, `ZamaBscConfig`). VeilPrime keeps the numbers that
must never be public — collateral, cashflow, debt, order size, agent spend —
encrypted end to end, and lets contracts compute on ciphertext. The only
value ever disclosed by the credit engine is a single boolean:
*liquidatable or not*.

**v108 — simple wallet dropdown.** The wallet dropdown main view shows
vUSD, shielded vUSD, and tBNB (gas) balances with only **Send** and
**Receive** buttons (plus Disconnect; Switch/add BSC Testnet appears only
on the wrong network). There is no QR code. **Receive** copies the wallet
address automatically. **Send** opens a second view inside the dropdown
card with recipient, amount, Max, and tBNB/vUSD selector, with validation
before the wallet prompt. Typing a recipient no longer closes the card:
the mobile-keyboard viewport resize that previously dismissed it now only
repositions it. Dropdown corners are slightly rounded. The connected
wallet activity block sits below the "Contracts live" panel, one card per
transaction hash, newest first, pending updating in place to confirmed.
Contracts are unchanged from v104.

**Quantum Mode — post-quantum authorization (live).** VeilPrime's FHE data
is lattice-based, already post-quantum in its hardness assumption; the weak
link was ECDSA wallet authorization. Quantum Mode closes it with an
ML-DSA-65 (FIPS 204) smart account verified by BSC testnet's native
Hooke/BEP-736 precompile at `0x71` (9,000 gas, live on Chapel since
2026-12-21). The Quantum account (`contracts/VeilQuantumAccount.sol`) has an
immutable owner-key hash and **no ECDSA owner, admin, upgrade, or recovery
path** — a normal wallet only pays gas and cannot authorize anything.
Claim, shield, unshield, open position, borrow, repay, and send are signed
in-browser with the ML-DSA seed; signatures bind chain, account, action,
amounts, the FHE cashflow handle and proof hash, nonce, and deadline, so
the gas payer cannot swap or replay them. Open position keeps the v104
enforcement: collateral capped by shielded balance, borrow capped at
75% LTV. Proven on BSC testnet with real v2 core and v3 module transactions — PQ shield 45,000 vUSD, PQ open
40,000 (cashflow 25,000 FHE-encrypted for the Quantum account), PQ borrow
30,000 at cap, PQ repay 10,000; wrong key, ECDSA-alone, replay, tampered
amount, and swapped proof all rejected. Full record:
[docs/QUANTUM-MODE.md](docs/QUANTUM-MODE.md). Limits: the outer
transaction envelope is still ECDSA-signed by the gas payer (that key
controls nothing), Hooke is pending on BSC mainnet, lost seed = lost
account (no rotation/recovery yet), unaudited.

## How it works — the full wiring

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

**v104 — balance enforcement.** The base currency is **Veil USD (vUSD)**,
a faucet-minted test stable with no real value; **tBNB is gas only**, never
collateral. Claim vUSD from the faucet (mints **100,000 vUSD** to your
wallet on claim, repeatable after a **1-hour cooldown**), shield it into
vault custody, then open a position: collateral is capped by your shielded
balance and borrowing is capped at **75% LTV**, both enforced in the UI
before sending and again in the contract, so amounts you do not hold cannot
go through. The wallet dropdown shows your vUSD balance, shielded vUSD,
and tBNB (gas), updating after claim, shield, open, borrow, and repay.

**Live app:** https://veilprime.vercel.app

> Testnet hackathon build. Not audited. No real funds, no mainnet claim.

## Why confidentiality is the product

A borrower's collateral, cashflow, and debt are exactly the numbers that must
never be public — publish them and you publish their financial life. A
lender's risk policy is proprietary. An agent's spend cap and a trader's order
size are strategy. VeilPrime keeps both sides encrypted: if the inputs were
public, the product would not be worse — it would not exist.

## Modules

One shared confidential core, three modules, each labelled with its real
scope:

- **Confidential Vault** (`ConfidentialVaultV2`, v104) — real vUSD custody:
  shielding transfers vUSD from your wallet into the vault and credits your
  shielded balance; unshielding returns it. Opening a position debits the
  shielded balance and reverts `insufficient shielded balance` if the
  collateral exceeds what you shielded. (The v103 `ConfidentialVault` kept
  encrypted accounting numbers with no custody check and is superseded.)
- **Veil USD** (`VeilTestCollateral`, ticker **vUSD**) — test stable, no
  real value. The faucet mints 100,000 vUSD on claim, repeatable after a
  1-hour cooldown, so testing never needs a tBNB bridge; tBNB is gas only.
- **Policy Registry** (`PolicyRegistry`) — per-user encrypted daily spend cap,
  plaintext target allowlist, minimum-health threshold, and a revocable
  auditor who can be granted decrypt access to the cap. `checkSpend` returns
  only an encrypted boolean: `amount <= cap AND allowlisted`.
- **Module 2 — FHE Credit & Agent Clearinghouse** (`CreditEngineV2`, the
  heavy engine) — open position debits shielded vUSD (capped by shielded
  balance), borrow is capped at 75% LTV against position collateral and
  reverts `exceeds LTV` above it, repay debits shielded balance, cashflow
  stays FHE-encrypted, and the homomorphic health check uses
  cross-multiplication (no encrypted division) with selective disclosure:
  `liquidatable` is the only value marked publicly decryptable.
- **Module 1 — Dark Pool** (`DarkPoolAuction`, **scoped adapter**) — sealed
  order intake (encrypted price / quantity / side) into 30-second epochs with
  an epoch lifecycle. FHE order matching, uniform clearing price, and
  settlement are **not built and not claimed**; they are the roadmap item.
- **Module 3 — Nym Firewall** (policy pre-flight + privacy receipts) — every
  action runs a policy pre-flight (`checkSpend`) before signing and issues a
  privacy receipt after execution. **Honest status:** browser traffic
  currently goes over **direct RPC and is not mixnet-routed**; the user's IP
  is visible to the RPC endpoint. Mixnet routing is pending a local Nym
  client and measurement — see
  [docs/NYM-ROUTING-REPORT.md](docs/NYM-ROUTING-REPORT.md). No IP-hiding claim
  is made until it is measured.
- **Privacy Receipts** (`PrivacyReceipt`) — append-only log of `actionHash` /
  `disclosedHash` pairs: a public record of *what boundary was disclosed*
  (e.g. "one boolean") without disclosing the values behind it.

## Deployed contracts — BSC testnet (chain 97)

Core modules deployed 2026-12-21; v104 balance-enforcement contracts
deployed 2026-12-24. Full record (tx hashes, gas) in
[`deployment.json`](deployment.json).

| Contract | Address |
|---|---|
| VeilTestCollateral (vUSD) | [`0xA3CcF01f83Ba31cC62b3c03ccD10e5Dc406012A0`](https://testnet.bscscan.com/address/0xA3CcF01f83Ba31cC62b3c03ccD10e5Dc406012A0) |
| ConfidentialVaultV2 | [`0x9042Cf442aA9e621CBE8B8239153D6F9A1f1347f`](https://testnet.bscscan.com/address/0x9042Cf442aA9e621CBE8B8239153D6F9A1f1347f) |
| CreditEngineV2 | [`0xf1e5aAd27116034469F0957A65eA2eDD13549d44`](https://testnet.bscscan.com/address/0xf1e5aAd27116034469F0957A65eA2eDD13549d44) |
| PolicyRegistry | [`0x2194eAC7D5585630Af44B3d9d4851926f38846C3`](https://testnet.bscscan.com/address/0x2194eAC7D5585630Af44B3d9d4851926f38846C3) |
| DarkPoolAuction | [`0x15B4d5E38Bd7B4d38b9D30DBFD17a4B95789c56A`](https://testnet.bscscan.com/address/0x15B4d5E38Bd7B4d38b9D30DBFD17a4B95789c56A) |
| PrivacyReceipt | [`0xc0DB6771De5b944868173a7b7AF52F3a31d8FCB0`](https://testnet.bscscan.com/address/0xc0DB6771De5b944868173a7b7AF52F3a31d8FCB0) |

CreditEngineV2 is authorized as a vault module
(`ConfidentialVaultV2.setModule(CreditEngineV2, true)`).
PolicyRegistry, DarkPoolAuction, and PrivacyReceipt are reused unchanged
from 2026-12-21. The v103 ConfidentialVault
(`0x95DC596d65f6b78f18f72036aCc0a7Ca254515d1`) and CreditEngine
(`0x9D892d709aE49Ddb475dde09C5f69FB550996E2a`) are superseded.

## Repository layout

```
frontend/    Live static site (v108 + Quantum Mode): 8 pages (incl. quantum.html),
             veil108.css/js, veil108-tx.js, quantum.css/js, ml-dsa.bundle.js,
             bundled @fhevm/sdk + ethers (veil-lib.js), deployment.json
contracts/   VeilPrime.sol (core modules), VeilPrimeV104.sol (vUSD,
             ConfidentialVaultV2, CreditEngineV2), VeilQuantumAccount.sol
             (ML-DSA-65 Quantum Mode account)
test/        Hardhat tests (health-math mirror + non-FHE paths,
             veilprime-v104.test.mjs balance-enforcement suite)
scripts/     deploy.mjs (Hardhat), deploy-v18.mjs (tight-budget variant),
             deploy-v104.mjs (v104 contracts)
docs/        THREAT-MODEL.md, NYM-ROUTING-REPORT.md, QUANTUM-MODE.md
deployment.json   Public BSC testnet deployment record
```

## Run the frontend

The frontend is a static site; no build step or API keys. It reads live BSC
testnet and Binance public data, and every transaction is signed by the
connected wallet on BSC testnet.

```bash
npm run serve:frontend   # python3 -m http.server 4173 --directory frontend
# open http://localhost:4173
```

Connect an EVM wallet on BSC testnet (chain 97) for gas. For Quantum Mode,
open the Quantum page, generate/import an ML-DSA seed, deploy your Quantum
account, then claim/shield/open/borrow/repay with ML-DSA signatures (see
"How it works" above). For the normal wallet path, claim 100,000 vUSD from
the faucet on the Vault page, shield it, then open a position on Credit —
collateral cannot exceed your shielded balance and borrowing cannot exceed
75% LTV. Cashflow is FHE-encrypted in the browser before signing;
encryption via the Zama relayer can take tens of seconds per call. The
wallet dropdown shows vUSD, shielded vUSD, and tBNB (gas) balances.

## Compile and test the contracts

Requirements: Node 18+, npm. No API keys for compile/test.

```bash
npm install
npm run compile   # Solidity 0.8.27, optimizer 200 runs
npm test          # 12 tests, local Hardhat network
```

Local tests cover a JS mirror of the exact health/borrow/repay/policy integer
math plus the non-FHE contract paths (receipt issue/count, dark-pool epoch
timing, registries/guards). Encrypted-input calls cannot run locally — there
is no FHE coprocessor on the Hardhat network — and are exercised on BSC
testnet against the deployed contracts above.

## Deploy your own copy (BSC testnet)

```bash
cp .env.example .env   # fill in DEPLOYER_KEY locally; never commit it
npm run deploy:bsc
```

The deployer needs testnet tBNB from a BSC testnet faucet. `scripts/deploy.mjs`
reads the key from `DEPLOYER_KEY` (or a gitignored `./.deployer` file), aborts
on a wrong chain id or zero balance, never prints the key, and writes the new
addresses to `deployment.json` and `frontend/deployment.json`. RPC defaults
to `https://bsc-testnet-rpc.publicnode.com`; override with `BSC_RPC`.

## Honest limitations

- **Testnet only, not audited.** No real funds; do not use on mainnet.
- **Quantum Mode is testnet-only today.** ML-DSA-65 verification uses the
  Hooke precompile live on BSC testnet; mainnet Hooke activation is
  pending. The gas payer's ECDSA envelope remains, but that key has no
  authority over the Quantum account. Lost ML-DSA seed = lost account;
  no rotation or recovery yet.
- **Dark Pool is a scoped adapter.** Sealed order intake and epoch lifecycle
  exist; FHE matching, uniform clearing, and settlement do not.
- **Browser Nym traffic is direct RPC, not mixnet-routed.** The Nym page runs
  the on-chain policy pre-flight and receipts; network-level privacy is
  pending a local Nym client and measured routing report.
- **Metadata is public.** Addresses, timing, transaction existence, epoch
  order counts, and the disclosed `liquidatable` boolean are visible.
  Cashflow and policy caps are encrypted. In v104, collateral, debt, and
  shielded amounts are plaintext mirrors on-chain: FHE cannot branch for
  the balance/LTV enforcement, and shield transfers are already public
  token transfers. Cashflow stays encrypted.
- **Health decrypt unverified in the v104 run.** The health poke confirmed
  on-chain, but public decrypt of `is_liquidatable` hit a Zama relayer
  readiness timeout during v104 testing, so that decrypt path is
  unverified for v104; positions were healthy by the enforced math.
- **No liquidation or interest.** Enforcement caps opening and borrowing;
  there is no liquidation engine or interest accrual yet.
- **vUSD has no value.** The faucet mints without limit over time
  (100,000 per claim, 1-hour cooldown); it proves custody mechanics, not
  value.
- **Price index is keeper-set** by the contract owner (demo oracle), not a
  production oracle feed. Collateral/cashflow authenticity (attestations) is
  out of scope for this build.
- **`euint64` range:** health-check products must stay below 2^64; at price
  index 100 / 75% LTV that allows collateral up to ~2.4×10^13 units.
- **Relayer latency:** FHE encryption takes tens of seconds per call, which
  makes the 30-second dark-pool epoch tight in practice.

See [docs/THREAT-MODEL.md](docs/THREAT-MODEL.md) for the adversary model.

## Licence

No repository licence has been chosen yet. The Solidity source carries an
`SPDX-License-Identifier: MIT` header; a top-level `LICENSE` file will be
added once the licence for the whole repository is confirmed.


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
