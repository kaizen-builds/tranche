import { Chain, type Deployment, type Net } from "@tranche/chain";
import deployment from "../../../deployments/testnet.json";
import latestRun from "../../../deployments/runs/testnet-zk-latest.json";

export const DEPLOYMENT = deployment as unknown as Deployment;
export const LATEST_RUN = latestRun as any;

export const NET: Net = {
  name: "testnet",
  rpcUrl: "https://soroban-testnet.stellar.org",
  passphrase: "Test SDF Network ; September 2015",
  friendbotUrl: "https://friendbot.stellar.org",
  explorer: (kind, id) => `https://stellar.expert/explorer/testnet/${kind}/${id}`,
};

export const chain = new Chain(NET);
export const explorer = NET.explorer;
