// VeilPrime v18 deploy — BSC testnet, tight tBNB budget (explicit 0.1 gwei legacy).
import { ethers } from "ethers";
import { readFileSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
let key = readFileSync(join(root, ".deployer"), "utf8").trim();
if (!key.startsWith("0x")) key = "0x" + key;
const provider = new ethers.JsonRpcProvider(process.env.BSC_RPC || "https://bsc-testnet-rpc.publicnode.com", 97);
const wallet = new ethers.Wallet(key, provider);
const GAS_PRICE = 100000000n; // 0.1 gwei, chain gasPrice
const net = await provider.getNetwork();
if (Number(net.chainId) !== 97) throw new Error("not chain 97");
let bal = await provider.getBalance(wallet.address);
console.log("deployer", wallet.address, "balance", ethers.formatEther(bal), "nonce", await provider.getTransactionCount(wallet.address));

const out = { project:"VeilPrime", network:"bscTestnet", chainId:97, deployer:wallet.address, deployedAt:new Date().toISOString(), contracts:{}, txHashes:{}, gasUsed:{} };
async function deploy(name, args=[]) {
  const art = JSON.parse(readFileSync(join(root,"artifacts/contracts/VeilPrime.sol",name+".json"),"utf8"));
  const factory = new ethers.ContractFactory(art.abi, art.bytecode, wallet);
  const txReq = await factory.getDeployTransaction(...args);
  const est = await provider.estimateGas({ from: wallet.address, data: txReq.data });
  const gasLimit = est * 102n / 100n;
  bal = await provider.getBalance(wallet.address);
  console.log(name, "est", est.toString(), "limit", gasLimit.toString(), "maxCost", ethers.formatEther(gasLimit*GAS_PRICE), "bal", ethers.formatEther(bal));
  if (gasLimit * GAS_PRICE > bal) throw new Error("insufficient for " + name);
  const c = await factory.deploy(...args, { gasPrice: GAS_PRICE, gasLimit });
  const depTx = c.deploymentTransaction();
  const receipt = await depTx.wait();
  const addr = await c.getAddress();
  console.log(name, addr, "tx", depTx.hash, "gasUsed", receipt.gasUsed.toString(), "status", receipt.status);
  if (receipt.status !== 1) throw new Error("deploy failed " + name);
  out.contracts[name]=addr; out.txHashes[name]=depTx.hash; out.gasUsed[name]=receipt.gasUsed.toString();
  writeFileSync(join(root,"deployment.json"), JSON.stringify(out,null,2)+"\n");
  return c;
}
// Core first in case budget runs short
const vault = await deploy("ConfidentialVault");
const credit = await deploy("CreditEngine", [out.contracts.ConfidentialVault]);
{ // setModule
  const est = await vault.setModule.estimateGas(out.contracts.CreditEngine, true);
  const tx = await vault.setModule(out.contracts.CreditEngine, true, { gasPrice: GAS_PRICE, gasLimit: est*120n/100n });
  const r = await tx.wait();
  console.log("setModule", tx.hash, "gasUsed", r.gasUsed.toString(), "status", r.status);
  out.vaultModuleSet = { module: out.contracts.CreditEngine, txHash: tx.hash, gasUsed: r.gasUsed.toString() };
  writeFileSync(join(root,"deployment.json"), JSON.stringify(out,null,2)+"\n");
}
await deploy("PolicyRegistry");
await deploy("DarkPoolAuction");
await deploy("PrivacyReceipt");
bal = await provider.getBalance(wallet.address);
out.finalBalance = ethers.formatEther(bal);
writeFileSync(join(root,"deployment.json"), JSON.stringify(out,null,2)+"\n");
console.log("DONE final balance", out.finalBalance);
console.log(JSON.stringify(out,null,2));
