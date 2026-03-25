import hre from "hardhat";

const CONTRACT_ADDRESS = "0x8bf658dfb8ea76a47c77e07a5beff85647f19a24"

const TOKENS = {
  WBTC: "0x1BFD67037B42Cf73acF2047067bd4F2C47D9BfD6",
}

async function main() {
  const { viem } = await hre.network.connect()
  const [deployer] = await viem.getWalletClients()

  console.log("Setting up BitroveEscrow token support...")
  console.log("Contract:", CONTRACT_ADDRESS)
  console.log("Deployer:", deployer.account.address)

  const contract = await viem.getContractAt("BitroveEscrow", CONTRACT_ADDRESS as `0x${string}`)

  for (const [name, address] of Object.entries(TOKENS)) {
    console.log(`Adding ${name} (${address})...`)
    const tx = await contract.write.addToken(
      [address as `0x${string}`],
      { account: deployer.account }
    )
    console.log(`✅ ${name} added — tx: ${tx}`)
  }

  console.log("All tokens added successfully!")
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})