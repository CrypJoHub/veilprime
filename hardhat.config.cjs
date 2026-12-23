require("@nomicfoundation/hardhat-ethers");
module.exports={solidity:{version:"0.8.27",settings:{optimizer:{enabled:true,runs:200}}},
networks:{bscTestnet:{url:process.env.BSC_RPC||"https://bsc-testnet-rpc.publicnode.com",chainId:97,accounts:process.env.DEPLOYER_KEY?[process.env.DEPLOYER_KEY]:[]}}};
