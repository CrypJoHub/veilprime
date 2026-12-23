// VeilPrime deploy — BSC testnet (chain 97).
// Usage: npm run deploy:bsc   (hardhat run scripts/deploy.mjs --network bscTestnet)
//
// Deployer key: read from DEPLOYER_KEY env, else from ./.deployer (gitignored).
// The key is never printed, logged, or written to deployment.json.
import hre from "hardhat";
import { readFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

function loadKey() {
  let key = process.env.DEPLOYER_KEY?.trim();
  if (!key) {
    const f = join(root, ".deployer");
    if (existsSync(f)) key = readFileSync(f, "utf8").trim();
  }
  if (!key) throw new Error("No deployer key: set DEPLOYER_KEY or create ./.deployer");
  if (!key.startsWith("0x")) key = "0x" + key;
  if (!/^0x[0-9a-fA-F]{64}$/.test(key)) throw new Error("Deployer key malformed (expected 32-byte hex)");
  return key;
}

async function deploy(name, wallet, args = []) {
  const factory = await hre.ethers.getContractFactory(name, wallet);
  const contract = await factory.deploy(...args);
  await contract.waitForDeployment();
  const address = await contract.getAddress();
  const txHash = contract.deploymentTransaction()?.hash ?? null;
  console.log(`${name}: ${address}  (tx ${txHash})`);
  return { contract, address, txHash, abi: JSON.parse(factory.interface.formatJson()) };
}

async function main() {
  const { ethers } = hre;
  const wallet = new ethers.Wallet(loadKey(), ethers.provider);
  const network = await ethers.provider.getNetwork();
  const chainId = Number(network.chainId);
  const balance = await ethers.provider.getBalance(wallet.address);
  console.log(`Network: ${hre.network.name} (chainId ${chainId})`);
  console.log(`Deployer: ${wallet.address}`);
  console.log(`Balance: ${ethers.formatEther(balance)} BNB`);

  if (hre.network.name === "bscTestnet" && chainId !== 97) {
    throw new Error(`Expected BSC testnet chainId 97, RPC reported ${chainId} — aborting`);
  }
  if (chainId === 97 && balance === 0n) {
    throw new Error("Deployer has 0 tBNB — fund it from a BSC testnet faucet first, then re-run.");
  }

  const vault = await deploy("ConfidentialVault", wallet);
  const policy = await deploy("PolicyRegistry", wallet);
  const credit = await deploy("CreditEngine", wallet, [vault.address]);
  const darkPool = await deploy("DarkPoolAuction", wallet);
  const receipt = await deploy("PrivacyReceipt", wallet);

  // Authorize CreditEngine as a vault module (encrypted credit/debit on borrow/repay).
  const setModuleTx = await vault.contract.setModule(credit.address, true);
  await setModuleTx.wait();
  console.log(`ConfidentialVault.setModule(CreditEngine, true): tx ${setModuleTx.hash}`);

  const deployed = {
    ConfidentialVault: vault,
    PolicyRegistry: policy,
    CreditEngine: credit,
    DarkPoolAuction: darkPool,
    PrivacyReceipt: receipt,
  };
  const deployment = {
    project: "VeilPrime",
    network: hre.network.name,
    chainId,
    deployer: wallet.address,
    deployedAt: new Date().toISOString(),
    // Flat name -> address map: the shape frontend/deployment.json consumers expect.
    contracts: Object.fromEntries(Object.entries(deployed).map(([n, d]) => [n, d.address])),
    txHashes: Object.fromEntries(Object.entries(deployed).map(([n, d]) => [n, d.txHash])),
    abis: Object.fromEntries(Object.entries(deployed).map(([n, d]) => [n, d.abi])),
    vaultModuleSet: { module: credit.address, txHash: setModuleTx.hash },
  };

  const json = JSON.stringify(deployment, null, 2) + "\n";
  writeFileSync(join(root, "deployment.json"), json);
  mkdirSync(join(root, "frontend"), { recursive: true });
  writeFileSync(join(root, "frontend", "deployment.json"), json);
  console.log("Wrote deployment.json and frontend/deployment.json");
}

main().catch((err) => {
  console.error(err.message ?? err);
  process.exitCode = 1;
});
