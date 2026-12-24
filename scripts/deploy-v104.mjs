// VeilPrime v104 deploy — vUSD test collateral + VaultV2 + CreditEngineV2.
// BSC testnet 97, burner deployer, explicit 0.1 gwei. Policy/Pool/Receipt
// contracts from v18 are reused unchanged.
import { ethers } from "ethers";
import { readFileSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
let key = readFileSync(join(root, ".deployer"), "utf8").trim();
if (!key.startsWith("0x")) key = "0x" + key;
const provider = new ethers.JsonRpcProvider(process.env.BSC_RPC || "https://bsc-testnet-rpc.publicnode.com", 97);
const wallet = new ethers.Wallet(key, provider);
const GAS_PRICE = 100000000n;
const net = await provider.getNetwork();
if (Number(net.chainId) !== 97) throw new Error("not chain 97");
console.log("deployer", wallet.address, "balance", ethers.formatEther(await provider.getBalance(wallet.address)));

const prev = JSON.parse(readFileSync(join(root, "deployment.json"), "utf8"));
const out = {
  project: "VeilPrime", version: "v104-balance-enforcement", network: "bscTestnet", chainId: 97,
  deployer: wallet.address, deployedAt: new Date().toISOString(),
  baseCurrency: "Veil USD (vUSD) test stable, faucet-minted, no real value; tBNB is gas only",
  contracts: { ...prev.contracts }, txHashes: { ...prev.txHashes }, gasUsed: { ...prev.gasUsed },
  previousContracts: {
    ConfidentialVault: prev.contracts.ConfidentialVault,
    CreditEngine: prev.contracts.CreditEngine,
    note: "v103 and earlier; replaced in v104 by ConfidentialVaultV2/CreditEngineV2 with balance enforcement. PolicyRegistry/DarkPoolAuction/PrivacyReceipt reused unchanged."
  }
};
async function deploy(name, args = []) {
  const art = JSON.parse(readFileSync(join(root, "artifacts/contracts/VeilPrimeV104.sol", name + ".json"), "utf8"));
  const factory = new ethers.ContractFactory(art.abi, art.bytecode, wallet);
  const txReq = await factory.getDeployTransaction(...args);
  const est = await provider.estimateGas({ from: wallet.address, data: txReq.data });
  const gasLimit = est * 110n / 100n;
  const bal = await provider.getBalance(wallet.address);
  console.log(name, "est", est.toString(), "maxCost", ethers.formatEther(gasLimit * GAS_PRICE), "bal", ethers.formatEther(bal));
  if (gasLimit * GAS_PRICE > bal) throw new Error("insufficient tBNB for " + name);
  const c = await factory.deploy(...args, { gasPrice: GAS_PRICE, gasLimit });
  const depTx = c.deploymentTransaction();
  const receipt = await depTx.wait();
  const addr = await c.getAddress();
  console.log(name, addr, "tx", depTx.hash, "gasUsed", receipt.gasUsed.toString(), "status", receipt.status);
  if (receipt.status !== 1) throw new Error("deploy failed " + name);
  out.contracts[name] = addr; out.txHashes[name] = depTx.hash; out.gasUsed[name] = receipt.gasUsed.toString();
  return c;
}
const token = await deploy("VeilTestCollateral");
const vault = await deploy("ConfidentialVaultV2", [out.contracts.VeilTestCollateral]);
const credit = await deploy("CreditEngineV2", [out.contracts.ConfidentialVaultV2]);
{
  const est = await vault.setModule.estimateGas(out.contracts.CreditEngineV2, true);
  const tx = await vault.setModule(out.contracts.CreditEngineV2, true, { gasPrice: GAS_PRICE, gasLimit: est * 120n / 100n });
  const r = await tx.wait();
  console.log("setModule", tx.hash, "gasUsed", r.gasUsed.toString(), "status", r.status);
  out.vaultModuleSet = { module: out.contracts.CreditEngineV2, txHash: tx.hash, gasUsed: r.gasUsed.toString() };
}
// sanity reads
console.log("token symbol", await token.symbol(), "faucet", (await token.FAUCET_AMOUNT()).toString());
console.log("vault token", await vault.token(), "module credit", await vault.modules(out.contracts.CreditEngineV2));
console.log("credit vault", await credit.vault(), "price", (await credit.priceIndex()).toString(), "ltv", (await credit.ltvBps()).toString());
out.finalBalance = ethers.formatEther(await provider.getBalance(wallet.address));
writeFileSync(join(root, "deployment-v104.json"), JSON.stringify(out, null, 2) + "\n");
console.log("DONE final balance", out.finalBalance);
console.log(JSON.stringify(out.contracts, null, 2));
