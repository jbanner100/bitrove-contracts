import hardhatViem from "@nomicfoundation/hardhat-viem";
import hardhatNodeTestRunner from "@nomicfoundation/hardhat-node-test-runner";
import hardhatNetworkHelpers from "@nomicfoundation/hardhat-network-helpers";
import * as dotenv from "dotenv";
dotenv.config();

export default {
  solidity: "0.8.28",
  plugins: [
    hardhatViem,
    hardhatNodeTestRunner,
    hardhatNetworkHelpers,
  ],
  networks: {
    polygon: {
      type: "http",
      url: "https://polygon-bor-rpc.publicnode.com",
      accounts: [process.env.PRIVATE_KEY!],
    },
  },
};