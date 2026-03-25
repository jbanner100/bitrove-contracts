import hre from "hardhat";

async function main() {
  console.log("Deploying BitroveEscrow to Polygon...");

  const { viem } = await hre.network.connect();
  const [deployer] = await viem.getWalletClients();
  console.log("Deploying from address:", deployer.account.address);

  const contract = await viem.deployContract("BitroveEscrow", [200n]);
  console.log("BitroveEscrow deployed to:", contract.address);
  console.log("Fee set to: 2%");
  console.log("Save this address — you will need it!");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});