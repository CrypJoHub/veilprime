// VeilPrime local tests.
//
// SCOPE / HONESTY NOTE: the local Hardhat network has no FHE coprocessor,
// KMS, or relayer, so encrypted-input calls (shield, setPolicy, checkSpend,
// openPosition, borrow, repay, submitOrder) CANNOT execute here and are
// deliberately not called. What runs locally:
//   1. A plain-JS mirror of the exact integer health/borrow/repay/policy
//      math in contracts/VeilPrime.sol (same formulas, same constants).
//   2. The non-FHE contract paths: PrivacyReceipt issue/count, DarkPoolAuction
//      epoch lifecycle/timing, vault module registry, policy allowlist,
//      CreditEngine price/owner guards.
// End-to-end FHE behaviour is only provable on BSC testnet (chain 97),
// where the Zama coprocessor is live — see README "Honest limits".
import { expect } from "chai";
import hre from "hardhat";

const { ethers } = hre;

// No @nomicfoundation/hardhat-chai-matchers in this project — plain helpers.
async function expectRevert(promise, reason) {
  try { await promise; } catch (e) {
    expect(String(e.message)).to.include(reason);
    return;
  }
  throw new Error(`expected revert "${reason}", but call succeeded`);
}
async function eventsOf(contract, txPromise, name) {
  const rcpt = await (await txPromise).wait();
  return rcpt.logs
    .map((l) => { try { return contract.interface.parseLog(l); } catch { return null; } })
    .filter((l) => l && l.name === name);
}

// ---------------------------------------------------------------------------
// JS mirror of CreditEngine / ConfidentialVault / PolicyRegistry math.
// Mirrors, line for line:
//   _healthy:  collateral * priceIndex * ltvBps >= debt * 100 * 10000
//   _health:   liquidatable = debt > 0 && !healthy
//   borrow:    approved = healthy(collateral, debt+amt) ? amt : 0  (select)
//   repay:     paid = debt >= amt ? amt : debt                     (select)
//   moduleMove debit: moved = balance >= amt ? amt : 0             (select)
//   checkSpend: ok = amt <= dailyCap && allowlisted                (and)
// BigInt throughout: euint64 arithmetic, no floats, no division.
// ---------------------------------------------------------------------------
const LTV_BPS = 7500n; // CreditEngine.ltvBps (75%)
const DEFAULT_PRICE = 100n; // CreditEngine.priceIndex

const healthy = (collateral, debt, priceIndex = DEFAULT_PRICE, ltvBps = LTV_BPS) =>
  collateral * priceIndex * ltvBps >= debt * 100n * 10000n;

const liquidatable = (collateral, debt, priceIndex = DEFAULT_PRICE) =>
  debt > 0n && !healthy(collateral, debt, priceIndex);

const borrowApproved = (collateral, debt, amt, priceIndex = DEFAULT_PRICE) =>
  healthy(collateral, debt + amt, priceIndex) ? amt : 0n;

const repayPaid = (debt, amt) => (debt >= amt ? amt : debt);

const moduleDebitMoved = (balance, amt) => (balance >= amt ? amt : 0n);

const spendOk = (amt, dailyCap, allowlisted) => amt <= dailyCap && allowlisted;

describe("JS mirror: CreditEngine health math", () => {
  // collateral 1000 @ price 100, 75% LTV => max healthy debt = 750 exactly.
  it("boundary: debt 750 healthy, 751 not (collateral 1000, price 100)", () => {
    expect(healthy(1000n, 750n)).to.equal(true);
    expect(healthy(1000n, 751n)).to.equal(false);
    expect(liquidatable(1000n, 750n)).to.equal(false);
    expect(liquidatable(1000n, 751n)).to.equal(true);
  });

  it("zero debt is never liquidatable, even with zero collateral", () => {
    expect(liquidatable(0n, 0n)).to.equal(false);
    expect(liquidatable(1000n, 0n)).to.equal(false);
  });

  it("price drop flips the flag: price 100 -> 50 halves max debt to 375", () => {
    expect(liquidatable(1000n, 500n, 100n)).to.equal(false);
    expect(liquidatable(1000n, 500n, 50n)).to.equal(true);
    expect(healthy(1000n, 375n, 50n)).to.equal(true);
    expect(healthy(1000n, 376n, 50n)).to.equal(false);
  });

  it("borrow is all-or-nothing (branchless select), never partial", () => {
    expect(borrowApproved(1000n, 0n, 750n)).to.equal(750n);
    expect(borrowApproved(1000n, 0n, 751n)).to.equal(0n);
    expect(borrowApproved(1000n, 700n, 50n)).to.equal(50n);
    expect(borrowApproved(1000n, 700n, 51n)).to.equal(0n);
  });

  it("repay caps at outstanding debt", () => {
    expect(repayPaid(500n, 200n)).to.equal(200n);
    expect(repayPaid(500n, 500n)).to.equal(500n);
    expect(repayPaid(500n, 900n)).to.equal(500n);
  });

  it("vault module debit moves 0 on insufficient balance (no revert, no leak)", () => {
    expect(moduleDebitMoved(300n, 300n)).to.equal(300n);
    expect(moduleDebitMoved(300n, 301n)).to.equal(0n);
  });

  it("policy spend check: encrypted cap AND plaintext allowlist", () => {
    expect(spendOk(100n, 100n, true)).to.equal(true);
    expect(spendOk(101n, 100n, true)).to.equal(false);
    expect(spendOk(50n, 100n, false)).to.equal(false);
  });

  it("euint64 headroom: health products stay < 2^64 at demo scale", () => {
    // collateral up to ~2.4e13 at price 100 / ltv 7500 keeps lhs in euint64.
    const lhs = 24_000_000_000_000n * DEFAULT_PRICE * LTV_BPS;
    expect(lhs < 2n ** 64n).to.equal(true);
  });
});

describe("PrivacyReceipt (plain contract, no FHE)", () => {
  it("issues receipts, counts them, stores fields, emits event", async () => {
    const [alice, bob] = await ethers.getSigners();
    const receipt = await (await ethers.getContractFactory("PrivacyReceipt")).deploy();
    await receipt.waitForDeployment();
    expect(await receipt.count()).to.equal(0n);

    const actionHash = ethers.keccak256(ethers.toUtf8Bytes("borrow"));
    const disclosedHash = ethers.keccak256(ethers.toUtf8Bytes("liquidatable=false"));
    const issued = await eventsOf(receipt, receipt.connect(alice).issue(actionHash, disclosedHash), "ReceiptIssued");
    expect(issued.length).to.equal(1);
    expect(issued[0].args.id).to.equal(0n);
    expect(issued[0].args.user).to.equal(alice.address);
    expect(issued[0].args.actionHash).to.equal(actionHash);
    expect(issued[0].args.disclosedHash).to.equal(disclosedHash);
    expect(await receipt.count()).to.equal(1n);

    const [user, aHash, dHash, ts] = await receipt.receipts(0);
    expect(user).to.equal(alice.address);
    expect(aHash).to.equal(actionHash);
    expect(dHash).to.equal(disclosedHash);
    expect(ts > 0n).to.equal(true);

    await receipt.connect(bob).issue(actionHash, disclosedHash);
    expect(await receipt.count()).to.equal(2n);
    expect((await receipt.receipts(1))[0]).to.equal(bob.address);
  });
});

describe("DarkPoolAuction epoch lifecycle (plain paths only)", () => {
  it("30s epochs: early close reverts, close after expiry advances epoch", async () => {
    const pool = await (await ethers.getContractFactory("DarkPoolAuction")).deploy();
    await pool.waitForDeployment();

    expect(await pool.EPOCH_SECS()).to.equal(30n);
    expect(await pool.epoch()).to.equal(0n);
    expect(await pool.orderCount()).to.equal(0n);
    const ends = await pool.epochEnds();
    const now = BigInt((await ethers.provider.getBlock("latest")).timestamp);
    expect(ends > now).to.equal(true);
    expect(ends - now <= 30n).to.equal(true);

    await expectRevert(pool.closeEpoch(), "epoch open");

    await ethers.provider.send("evm_increaseTime", [31]);
    await ethers.provider.send("evm_mine", []);
    const closed = await eventsOf(pool, pool.closeEpoch(), "EpochClosed");
    expect(closed.length).to.equal(1);
    expect(closed[0].args.epoch).to.equal(0n);
    expect(closed[0].args.orderCount).to.equal(0n);
    expect(await pool.epoch()).to.equal(1n);
    expect((await pool.epochEnds()) > ends).to.equal(true);

    // Fresh epoch cannot be closed immediately.
    await expectRevert(pool.closeEpoch(), "epoch open");
  });
});

describe("Plain registry/guard paths (vault, policy, credit)", () => {
  it("vault module registry is owner-gated", async () => {
    const [owner, other] = await ethers.getSigners();
    const vault = await (await ethers.getContractFactory("ConfidentialVault")).deploy();
    await vault.waitForDeployment();
    expect(await vault.owner()).to.equal(owner.address);
    await expectRevert(vault.connect(other).setModule(other.address, true), "owner");
    const set = await eventsOf(vault, vault.setModule(other.address, true), "ModuleSet");
    expect(set.length).to.equal(1);
    expect(set[0].args.module).to.equal(other.address);
    expect(set[0].args.allowed).to.equal(true);
    expect(await vault.modules(other.address)).to.equal(true);
  });

  it("policy allowlist + defaults; credit price owner-gated, poke needs position", async () => {
    const [owner, other] = await ethers.getSigners();
    const vault = await (await ethers.getContractFactory("ConfidentialVault")).deploy();
    const policy = await (await ethers.getContractFactory("PolicyRegistry")).deploy();
    const credit = await (await ethers.getContractFactory("CreditEngine")).deploy(await vault.getAddress());
    await Promise.all([vault, policy, credit].map((c) => c.waitForDeployment()));

    expect(await policy.allowlisted(owner.address, other.address)).to.equal(false);
    await policy.setAllowlist(other.address, true);
    expect(await policy.allowlisted(owner.address, other.address)).to.equal(true);
    const [, , exists] = await policy.policyOf(owner.address);
    expect(exists).to.equal(false); // setPolicy itself is FHE — testnet only

    expect(await credit.vault()).to.equal(await vault.getAddress());
    expect(await credit.priceIndex()).to.equal(100n);
    expect(await credit.ltvBps()).to.equal(7500n);
    await expectRevert(credit.connect(other).setPrice(50), "owner");
    const priced = await eventsOf(credit, credit.setPrice(50), "PriceSet");
    expect(priced.length).to.equal(1);
    expect(priced[0].args.priceIndex).to.equal(50n);
    expect(await credit.priceIndex()).to.equal(50n);
    await expectRevert(credit.pokeHealth(owner.address), "no position");
  });
});
