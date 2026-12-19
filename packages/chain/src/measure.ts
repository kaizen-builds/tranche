import { TransactionBuilder, type rpc } from "@stellar/stellar-sdk";

/** XDR objects expose fields as methods in some stellar-base versions and as properties in others. */
const f = (o: any, k: string) => (o == null ? undefined : typeof o[k] === "function" ? o[k]() : o[k]);

export interface TxCost {
  hash: string;
  /** Instructions declared by simulation (the tx's CPU budget). */
  instructions?: number;
  diskReadBytes?: number;
  writeBytes?: number;
  /** Total fee charged, stroops. */
  feeCharged?: number;
  ledger?: number;
  status: string;
}

export async function measureTx(server: rpc.Server, passphrase: string, hash: string): Promise<TxCost> {
  const res: any = await server.getTransaction(hash);
  if (res.status !== "SUCCESS" && res.status !== "FAILED") return { hash, status: res.status };
  const out: TxCost = { hash, status: res.status, ledger: res.ledger };
  try {
    out.feeCharged = Number(f(res.resultXdr, "feeCharged"));
  } catch { /* ignore */ }
  try {
    const env: any = res.envelopeXdr;
    const tx = TransactionBuilder.fromXDR(env.toXDR("base64"), passphrase) as any;
    const data = tx.toEnvelope ? f(f(f(tx.toEnvelope(), "value"), "tx"), "ext") : undefined;
    const sd = data ? f(data, "sorobanData") ?? f(data, "value") : undefined;
    const r = f(sd, "resources");
    out.instructions = Number(f(r, "instructions"));
    out.diskReadBytes = Number(f(r, "diskReadBytes") ?? f(r, "readBytes"));
    out.writeBytes = Number(f(r, "writeBytes"));
  } catch { /* classic tx or unknown layout */ }
  return out;
}
