# VeilPrime

Confidential prime brokerage on **BSC testnet (chain 97)**, built with Zama
FHE (`@fhevm/solidity`, `ZamaBscConfig`). VeilPrime keeps the numbers that
must never be public — collateral, cashflow, debt, order size, agent spend —
encrypted end to end, and lets contracts compute on ciphertext. The only
value ever disclosed by the credit engine is a single boolean:
*liquidatable or not*.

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

- **Confidential Vault** (`ConfidentialVault`) — shielded `euint64` balances.
  Authorized modules credit/debit encrypted amounts; debits are branchless
  (`FHE.select`): insufficient funds move 0 instead of reverting, so a failed
  debit leaks nothing.
- **Policy Registry** (`PolicyRegistry`) — per-user encrypted daily spend cap,
  plaintext target allowlist, minimum-health threshold, and a revocable
  auditor who can be granted decrypt access to the cap. `checkSpend` returns
  only an encrypted boolean: `amount <= cap AND allowlisted`.
- **Module 2 — FHE Credit & Agent Clearinghouse** (`CreditEngine`, the heavy
  engine) — encrypted collateral/cashflow/debt, homomorphic health check with
  no encrypted division (cross-multiplication, 75% max LTV), branchless
  borrow/repay, and selective disclosure: `liquidatable` is the only value
  marked publicly decryptable. Collateral, cashflow, debt, and balances stay
  encrypted.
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

Deployed 2026-12-21. Full record (tx hashes, gas) in
[`deployment.json`](deployment.json).

| Contract | Address |
|---|---|
| ConfidentialVault | [`0x95DC596d65f6b78f18f72036aCc0a7Ca254515d1`](https://testnet.bscscan.com/address/0x95DC596d65f6b78f18f72036aCc0a7Ca254515d1) |
| CreditEngine | [`0x9D892d709aE49Ddb475dde09C5f69FB550996E2a`](https://testnet.bscscan.com/address/0x9D892d709aE49Ddb475dde09C5f69FB550996E2a) |
| PolicyRegistry | [`0x2194eAC7D5585630Af44B3d9d4851926f38846C3`](https://testnet.bscscan.com/address/0x2194eAC7D5585630Af44B3d9d4851926f38846C3) |
| DarkPoolAuction | [`0x15B4d5E38Bd7B4d38b9D30DBFD17a4B95789c56A`](https://testnet.bscscan.com/address/0x15B4d5E38Bd7B4d38b9D30DBFD17a4B95789c56A) |
| PrivacyReceipt | [`0xc0DB6771De5b944868173a7b7AF52F3a31d8FCB0`](https://testnet.bscscan.com/address/0xc0DB6771De5b944868173a7b7AF52F3a31d8FCB0) |

The CreditEngine is authorized as a vault module
(`ConfidentialVault.setModule(CreditEngine, true)`).

## Repository layout

```
frontend/    Live static site (v95): 7 pages, veil95.css/js, veil95-tx.js,
             bundled @fhevm/sdk + ethers (veil-lib.js), deployment.json
contracts/   VeilPrime.sol — all five contracts
test/        Hardhat tests (health-math mirror + non-FHE paths)
scripts/     deploy.mjs (Hardhat), deploy-v18.mjs (tight-budget variant)
docs/        THREAT-MODEL.md, NYM-ROUTING-REPORT.md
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

Connect an EVM wallet on BSC testnet (chain 97). Amounts are FHE-encrypted
in the browser before signing; encryption via the Zama relayer can take
tens of seconds per call.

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
- **Dark Pool is a scoped adapter.** Sealed order intake and epoch lifecycle
  exist; FHE matching, uniform clearing, and settlement do not.
- **Browser Nym traffic is direct RPC, not mixnet-routed.** The Nym page runs
  the on-chain policy pre-flight and receipts; network-level privacy is
  pending a local Nym client and measured routing report.
- **Metadata is public.** Addresses, timing, transaction existence, epoch
  order counts, and the disclosed `liquidatable` boolean are visible.
  Amounts, balances, collateral, cashflow, debt, and caps are encrypted.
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
