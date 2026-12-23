# VeilPrime — Threat Model

Scope: the contracts in `contracts/VeilPrime.sol` (BSC testnet, chain 97),
the intended client flow (local FHE encryption + signing, Nym-routed
transport), and the demo deployment. This is a hackathon testnet build:
**not audited, no real funds.** The model below states what is protected,
from whom, and — equally important — what is not.

## Assets

| Asset | Where it lives | Protection |
|---|---|---|
| Collateral, cashflow, debt | `CreditEngine` `euint64` handles | FHE ciphertext; ACL: owner + contract only |
| Shielded balance | `ConfidentialVault` `euint64` | FHE ciphertext; ACL: owner + contract |
| Daily spend cap | `PolicyRegistry` `euint64` | FHE ciphertext; ACL: owner, contract, optional auditor |
| Order price / qty / side | `DarkPoolAuction` `euint64`/`ebool` | FHE ciphertext; ACL: trader + contract |
| Deployer / user keys | Client-side only (`.deployer` gitignored, or wallet) | Never in repo, never printed by deploy script |
| Liquidatable flag | `CreditEngine` `ebool` | **Intentionally public** — the single disclosed bit |

## Adversaries

1. **Passive chain observer** (anyone with an explorer/RPC): sees addresses,
   timing, tx existence, contract calls, epoch order counts, receipt hashes,
   and the disclosed `liquidatable` boolean. Does **not** see amounts,
   balances, collateral, cashflow, debt, caps, or order contents.
2. **Network observer / RPC operator**: sees source IP ↔ submitted
   transactions and read patterns (which addresses/handles are queried).
   This is the adversary the Nym module targets. **Until the mixnet leg is
   measured and live, this adversary is NOT mitigated** — see
   [NYM-ROUTING-REPORT.md](NYM-ROUTING-REPORT.md).
3. **Counterparty** (lender, other traders, other borrowers): learns only
   what ACL grants allow. Borrower inputs and lender policy are mutually
   hidden; the contract computes on ciphertext.
4. **Malicious / curious auditor**: an auditor granted cap decrypt access can
   decrypt the cap until revoked (`revokeAuditor`); revocation does not
   un-see already-decrypted values. Grant narrowly, revoke promptly.
5. **Contract owner / keeper**: sets the price index and vault modules. A
   malicious keeper can move the price index to flip liquidation flags or
   authorize a hostile vault module. Demo trust assumption; production needs
   a real oracle and module governance/multisig.
6. **Active attacker probing oracles**: borrow/repay/debit paths are
   branchless (`FHE.select` approves/moves 0 on failure instead of
   reverting), so success/failure does not leak through revert behaviour.
   Residual leak: the *resulting encrypted state* still differs, and the
   public `liquidatable` bit is an intended 1-bit oracle per health check.

## What each mechanism does and does not do

- **FHE (Zama, `ZamaBscConfig`)**: confidentiality of values and computation
  over them. Does not hide metadata, does not authenticate input truth
  (a user can encrypt a false cashflow — attestation is out of scope), and
  relies on the Zama coprocessor/KMS/ACL infrastructure on chain 97.
- **Selective disclosure**: exactly one boolean is publicly decryptable.
  Everything else requires an ACL grant + user decryption permit.
- **Privacy receipts**: hash-chained accountability of *what was disclosed*,
  not of values. A receipt proves a disclosure boundary was recorded; it
  does not prove the underlying computation was correct.
- **Policy registry**: pre-flight cap/allowlist check returns an encrypted
  boolean only. The allowlist itself is plaintext (targets are public by
  design); the cap is encrypted.
- **Dark pool adapter**: sealed intake + epochs only. No matching exists, so
  no matching-fairness or MEV claim is made. Order timing/count metadata is
  public.
- **Nym transport (design)**: would hide IP ↔ transaction linkage and read
  patterns. Status: **pending local Nym client proxy + measurement**; no
  claim until the routing report's mixnet column is filled with real data.

## Known limits / accepted risks (testnet demo)

- Price index is owner-set (demo oracle), single point of trust.
- `euint64` overflow bound: health products must stay < 2^64
  (collateral ≲ 2.4×10^13 units at price 100, 75% LTV).
- No input authenticity (collateral/cashflow attestations), no liquidation
  execution/auction — the flag is disclosed, acting on it is roadmap.
- Timing correlation: acting immediately after a price move or epoch close
  can link addresses to events even with values encrypted.
- FHE ciphertexts are public handles; future cryptanalysis or KMS compromise
  is out of scope, as with any FHE deployment.
- Local tests mirror the math in JS and cover non-FHE paths only; FHE
  end-to-end behaviour is proven on testnet, not locally.
