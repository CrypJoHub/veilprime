# VeilPrime — Nym Routing Report

Purpose: measured evidence for Module 3 (Nym firewall as default transport),
not assertions. Clearnet numbers below were measured from the build machine;
the mixnet column stays **pending** until a local Nym client proxy is running
and the same requests are re-measured through it. No mixnet latency, success
rate, or IP-hiding claim is made before that.

## Method

- Request: JSON-RPC `eth_chainId` POST (the cheapest read every client makes;
  response `0x61` = chain 97 confirms the right network).
- Endpoint: `https://bsc-testnet-rpc.publicnode.com`
- Tool: `curl` timing breakdown (`time_namelookup`, `time_connect`,
  `time_appconnect`, `time_starttransfer`, `time_total`), 5 consecutive runs.
- Measured: 2026-12-18T17:38Z, from the build VM (datacenter network — treat
  as a baseline for relative comparison, not a user-network figure).
- Mixnet leg (to be measured): same request via local Nym client proxy
  (SOCKS5), same endpoint, ≥5 runs, plus exit-IP comparison
  (clearnet source IP vs. mixnet exit IP as seen by the RPC/echo service).

## Results — clearnet (measured)

| Run | HTTP | DNS | Connect | TLS | TTFB | Total |
|---|---|---|---|---|---|---|
| 1 | 200 | 1 ms | 1 ms | 112 ms | 481 ms | 482 ms |
| 2 | 200 | 1 ms | 1 ms | 109 ms | 510 ms | 510 ms |
| 3 | 200 | 1 ms | 1 ms | 105 ms | 335 ms | 335 ms |
| 4 | 200 | 1 ms | 1 ms | 104 ms | 326 ms | 326 ms |
| 5 | 200 | 1 ms | 1 ms | 107 ms | 479 ms | 479 ms |

- **Median total: 479 ms · mean: 426 ms · min: 326 ms · max: 510 ms**
- All 5 runs returned `{"jsonrpc":"2.0","result":"0x61","id":1}` (chain 97).
- TLS handshake ≈ 105–112 ms of each total; server processing dominates the
  variance (TTFB 326–510 ms).

## Results — Nym mixnet (pending)

| Metric | Clearnet (measured) | Via Nym mixnet |
|---|---|---|
| `eth_chainId` total latency, median of 5 | 479 ms | **pending — local Nym client proxy not yet running** |
| Success rate (5 runs) | 5/5 | pending |
| Source IP seen by endpoint | build VM's public IP | pending (expect mixnet exit IP ≠ client IP) |
| Read-pattern exposure to RPC operator | full (IP ↔ queries linked) | pending verification |

## How to fill the mixnet column

1. Run a local Nym client in SOCKS5 proxy mode (default `127.0.0.1:1080`).
2. Re-run the identical request through it:
   `curl --socks5-hostname 127.0.0.1:1080 -w '...' -X POST -H 'content-type: application/json' --data '{"jsonrpc":"2.0","id":1,"method":"eth_chainId","params":[]}' https://bsc-testnet-rpc.publicnode.com`
3. Record ≥5 runs, median/mean, success rate, and the exit IP observed by an
   echo endpoint vs. the clearnet source IP.
4. Only then update the table and any README/UI claim. If the mixnet leg
   fails or is unusably slow, report that as-is — a negative measured result
   beats an unmeasured claim.

## Interpretation (current, honest)

Clearnet BSC testnet reads from this machine cost roughly **0.33–0.51 s**.
That is the budget the mixnet leg will add to; whether the privacy/latency
trade-off is acceptable for reads, signing, and submission is exactly what
the pending measurement decides. Until it exists, VeilPrime's network-privacy
status is: **designed, baselined, not yet proven.**
