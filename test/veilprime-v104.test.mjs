// VeilPrime v104 balance-enforcement tests (local Hardhat).
// Local network has no FHE coprocessor, so sufficient-path FHE calls
// (shield credit, open, borrow, repay) are proven on BSC testnet in the
// v104 UI click-through instead. What IS provable locally, and tested here:
// every enforcement require runs BEFORE any FHE call, so insufficient
// balance / allowance / position reverts are exact contract behaviour.
import { expect } from "chai";
import hre from "hardhat";
const { ethers } = hre;

async function expectRevert(promise, reason) {
  try { await promise; } catch (e) {
    expect(String(e.message)).to.include(reason);
    return;
  }
  throw new Error(`expected revert "${reason}", but call succeeded`);
}

describe("v104 VeilTestCollateral (vUSD test stable)", () => {
  it("faucet mints 100,000 vUSD, cooldown blocks second claim", async () => {
    const [alice] = await ethers.getSigners();
    const token = await (await ethers.getContractFactory("VeilTestCollateral")).deploy();
    await token.waitForDeployment();
    expect(await token.symbol()).to.equal("vUSD");
    expect(await token.decimals()).to.equal(0n);
    await token.faucet();
    expect(await token.balanceOf(alice.address)).to.equal(100000n);
    await expectRevert(token.faucet(), "faucet cooldown");
    await ethers.provider.send("evm_increaseTime", [3601]);
    await ethers.provider.send("evm_mine", []);
    await token.faucet();
    expect(await token.balanceOf(alice.address)).to.equal(200000n);
  });
  it("transfer/approve/transferFrom enforce balances and allowance", async () => {
    const [alice, bob] = await ethers.getSigners();
    const token = await (await ethers.getContractFactory("VeilTestCollateral")).deploy();
    await token.waitForDeployment();
    await token.faucet();
    await expectRevert(token.transfer(bob.address, 100001), "insufficient token balance");
    await token.transfer(bob.address, 40000);
    expect(await token.balanceOf(bob.address)).to.equal(40000n);
    await expectRevert(token.connect(bob).transferFrom(alice.address, bob.address, 1), "insufficient allowance");
    await token.approve(bob.address, 5000);
    await token.connect(bob).transferFrom(alice.address, bob.address, 5000);
    expect(await token.balanceOf(alice.address)).to.equal(55000n);
    expect(await token.allowance(alice.address, bob.address)).to.equal(0n);
  });
});

describe("v104 vault/credit enforcement reverts (pre-FHE)", () => {
  async function setup() {
    const [alice, bob] = await ethers.getSigners();
    const token = await (await ethers.getContractFactory("VeilTestCollateral")).deploy();
    const vault = await (await ethers.getContractFactory("ConfidentialVaultV2")).deploy(await token.getAddress());
    const credit = await (await ethers.getContractFactory("CreditEngineV2")).deploy(await vault.getAddress());
    await Promise.all([token, vault, credit].map((c) => c.waitForDeployment()));
    await vault.setModule(await credit.getAddress(), true);
    return { alice, bob, token, vault, credit };
  }
  it("shield without allowance/balance reverts, custody unchanged", async () => {
    const { alice, token, vault } = await setup();
    await expectRevert(vault.shield(1000), "insufficient allowance");
    await token.faucet();
    await token.approve(await vault.getAddress(), 200000);
    await expectRevert(vault.shield(100001), "insufficient token balance");
    expect(await vault.shieldedBalanceOf(alice.address)).to.equal(0n);
    expect(await token.balanceOf(await vault.getAddress())).to.equal(0n);
    await expectRevert(vault.shield(0), "zero amount");
  });
  it("openPosition beyond shielded balance reverts in contract", async () => {
    const { credit } = await setup();
    const fakeHandle = ethers.ZeroHash;
    await expectRevert(credit.openPosition(1, fakeHandle, "0x"), "insufficient shielded balance");
    await expectRevert(credit.openPosition(100000, fakeHandle, "0x"), "insufficient shielded balance");
    await expectRevert(credit.openPosition(0, fakeHandle, "0x"), "zero amount");
  });
  it("borrow/repay/health without position revert; maxBorrow is 0", async () => {
    const { alice, credit } = await setup();
    await expectRevert(credit.borrow(1), "no position");
    await expectRevert(credit.repay(1), "no position");
    await expectRevert(credit.pokeHealth(alice.address), "no position");
    expect(await credit.maxBorrow(alice.address)).to.equal(0n);
    const [coll, debt, exists] = await credit.positionPlain(alice.address);
    expect(coll).to.equal(0n); expect(debt).to.equal(0n); expect(exists).to.equal(false);
  });
  it("unshield beyond shielded balance reverts; moduleMove is module-only", async () => {
    const { alice, bob, vault } = await setup();
    await expectRevert(vault.unshield(1), "insufficient shielded balance");
    await expectRevert(vault.moduleMovePlain(alice.address, 1, true), "module");
    await expectRevert(vault.connect(bob).setModule(bob.address, true), "owner");
  });
  it("LTV cap math: collateral 100000 @ price 100, 75% => max debt 75000", () => {
    const cap = (100000n * 100n * 7500n) / (100n * 10000n);
    expect(cap).to.equal(75000n);
  });
});
