// The shared RPC client (pulls in the Stellar SDK, so only lazy-loaded pages import it).
import { Chain } from "@tranche/chain";
import { NET } from "./env.ts";

export const chain = new Chain(NET);
