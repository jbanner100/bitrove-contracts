import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { network } from "hardhat";
import { parseUnits, formatUnits } from "viem";

// Polygon mainnet token addresses (for reference)
// USDT: 0xc2132D05D31c914a87C6611C10748AEb04B58e8F
// WETH: 0x7ceB23fD6bC0adD59E62ac25578270cFf1b9f619
// WBTC: 0x1BFD67037B42Cf73acF2047067bd4F2C47D9BfD6

describe("BitroveEscrow ERC20", async function () {

  const { viem, networkHelpers } = await network.connect()
  const publicClient = await viem.getPublicClient()

  // Deploy a mock ERC20 token for testing
  async function deployMockToken() {
    const mockToken = await viem.deployContract("MockERC20", [
      "Mock USDT",
      "USDT",
      6n // 6 decimals like real USDT
    ])
    return mockToken
  }

  async function deployContracts() {
    const escrow = await viem.deployContract("BitroveEscrow", [200n])
    const token = await deployMockToken()
    return { escrow, token }
  }

  it("Should fund a trade with ERC20 token", async function () {
    const [bitrove, seller, buyer] = await viem.getWalletClients()
    const { escrow, token } = await deployContracts()

    const amount = parseUnits("100", 6) // 100 USDT

    // Add token to supported list
    await escrow.write.addToken([token.address], { account: bitrove.account })

    // Mint tokens to buyer
    await token.write.mint([buyer.account.address, amount], { account: bitrove.account })

    // Buyer approves escrow
    await token.write.approve([escrow.address, amount], { account: buyer.account })

    const tradeId = ("0x" + "1".repeat(64)) as `0x${string}`

    // Fund trade
    await escrow.write.fundTrade(
      [tradeId, seller.account.address, token.address, amount],
      { account: buyer.account }
    )

    const trade = await escrow.read.trades([tradeId])
    assert.equal(trade[5], 0, "Trade should be FUNDED")
    console.log("  ✅ Trade funded with ERC20 token")
  })

  it("Should release funds to seller on confirm receipt", async function () {
    const [bitrove, seller, buyer] = await viem.getWalletClients()
    const { escrow, token } = await deployContracts()

    const amount = parseUnits("100", 6)

    await escrow.write.addToken([token.address], { account: bitrove.account })
    await token.write.mint([buyer.account.address, amount], { account: bitrove.account })
    await token.write.approve([escrow.address, amount], { account: buyer.account })

    const tradeId = ("0x" + "2".repeat(64)) as `0x${string}`
    await escrow.write.fundTrade(
      [tradeId, seller.account.address, token.address, amount],
      { account: buyer.account }
    )

    const balanceBefore = await token.read.balanceOf([seller.account.address])

    await escrow.write.confirmReceipt([tradeId], { account: buyer.account })

    const balanceAfter = await token.read.balanceOf([seller.account.address])
    const received = balanceAfter - balanceBefore

    console.log("  Seller received:", formatUnits(received, 6), "USDT")
    assert.ok(received > parseUnits("97", 6), "Seller should receive ~98 USDT")
    console.log("  ✅ Funds released to seller correctly")
  })

  it("Should handle dispute and refund buyer", async function () {
    const [bitrove, seller, buyer] = await viem.getWalletClients()
    const { escrow, token } = await deployContracts()

    const amount = parseUnits("100", 6)

    await escrow.write.addToken([token.address], { account: bitrove.account })
    await token.write.mint([buyer.account.address, amount], { account: bitrove.account })
    await token.write.approve([escrow.address, amount], { account: buyer.account })

    const tradeId = ("0x" + "3".repeat(64)) as `0x${string}`
    await escrow.write.fundTrade(
      [tradeId, seller.account.address, token.address, amount],
      { account: buyer.account }
    )

    await escrow.write.raiseDispute([tradeId], { account: buyer.account })

    const trade = await escrow.read.trades([tradeId])
    assert.equal(trade[5], 2, "Trade should be DISPUTED")

    const balanceBefore = await token.read.balanceOf([buyer.account.address])

    await escrow.write.resolveDispute([tradeId, true], { account: bitrove.account })

    const balanceAfter = await token.read.balanceOf([buyer.account.address])
    const refunded = balanceAfter - balanceBefore

    console.log("  Buyer refunded:", formatUnits(refunded, 6), "USDT")
    assert.ok(refunded >= parseUnits("100", 6), "Buyer should be fully refunded")
    console.log("  ✅ Dispute resolved, buyer refunded")
  })

  it("Should auto release after 7 days", async function () {
    const [bitrove, seller, buyer] = await viem.getWalletClients()
    const { escrow, token } = await deployContracts()

    const amount = parseUnits("100", 6)

    await escrow.write.addToken([token.address], { account: bitrove.account })
    await token.write.mint([buyer.account.address, amount], { account: bitrove.account })
    await token.write.approve([escrow.address, amount], { account: buyer.account })

    const tradeId = ("0x" + "4".repeat(64)) as `0x${string}`
    await escrow.write.fundTrade(
      [tradeId, seller.account.address, token.address, amount],
      { account: buyer.account }
    )

    await networkHelpers.time.increase(7 * 24 * 60 * 60)

    const balanceBefore = await token.read.balanceOf([seller.account.address])
    await escrow.write.autoRelease([tradeId])
    const balanceAfter = await token.read.balanceOf([seller.account.address])

    const received = balanceAfter - balanceBefore
    console.log("  Seller received after auto-release:", formatUnits(received, 6), "USDT")
    assert.ok(received > parseUnits("97", 6), "Seller should receive ~98 USDT")
    console.log("  ✅ Auto-release after 7 days works correctly")
  })

  it("Should reject unsupported token", async function () {
    const [bitrove, seller, buyer] = await viem.getWalletClients()
    const { escrow, token } = await deployContracts()

    const amount = parseUnits("100", 6)
    const tradeId = ("0x" + "5".repeat(64)) as `0x${string}`

    try {
      await escrow.write.fundTrade(
        [tradeId, seller.account.address, token.address, amount],
        { account: buyer.account }
      )
      assert.fail("Should have reverted")
    } catch (e: any) {
      assert.ok(e.message.includes("Token not supported"), "Should revert with Token not supported")
      console.log("  ✅ Unsupported token correctly rejected")
    }
  })

  it("Should reject early auto release", async function () {
    const [bitrove, seller, buyer] = await viem.getWalletClients()
    const { escrow, token } = await deployContracts()

    const amount = parseUnits("100", 6)

    await escrow.write.addToken([token.address], { account: bitrove.account })
    await token.write.mint([buyer.account.address, amount], { account: bitrove.account })
    await token.write.approve([escrow.address, amount], { account: buyer.account })

    const tradeId = ("0x" + "6".repeat(64)) as `0x${string}`
    await escrow.write.fundTrade(
      [tradeId, seller.account.address, token.address, amount],
      { account: buyer.account }
    )

    await networkHelpers.time.increase(3 * 24 * 60 * 60)

    try {
      await escrow.write.autoRelease([tradeId])
      assert.fail("Should have reverted")
    } catch (e: any) {
      assert.ok(e.message.includes("Too early"), "Should revert with Too early")
      console.log("  ✅ Early auto-release correctly rejected")
    }
  })

})