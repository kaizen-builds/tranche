/** Network selection. `TRANCHE_NETWORK=local|testnet` (default testnet); each value can be overridden. */
export interface Net {
  name: string;
  rpcUrl: string;
  passphrase: string;
  friendbotUrl: string;
  explorer: (kind: "tx" | "contract" | "account", id: string) => string | null;
}

const PRESETS: Record<string, Net> = {
  testnet: {
    name: "testnet",
    rpcUrl: "https://soroban-testnet.stellar.org",
    passphrase: "Test SDF Network ; September 2015",
    friendbotUrl: "https://friendbot.stellar.org",
    explorer: (kind, id) => `https://stellar.expert/explorer/testnet/${kind}/${id}`,
  },
  local: {
    name: "local",
    rpcUrl: "http://localhost:8000/rpc",
    passphrase: "Standalone Network ; February 2017",
    friendbotUrl: "http://localhost:8000/friendbot",
    explorer: () => null,
  },
};

export function loadNet(env: Record<string, string | undefined> = process.env): Net {
  const name = env.TRANCHE_NETWORK ?? "testnet";
  const base = PRESETS[name];
  if (!base) throw new Error(`unknown TRANCHE_NETWORK=${name} (use local or testnet)`);
  return {
    ...base,
    rpcUrl: env.RPC_URL ?? base.rpcUrl,
    passphrase: env.NETWORK_PASSPHRASE ?? base.passphrase,
    friendbotUrl: env.FRIENDBOT_URL ?? base.friendbotUrl,
  };
}
