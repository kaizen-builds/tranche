import { sha256 } from "@noble/hashes/sha2.js";
import {
  Address,
  SorobanDataBuilder,
  Asset,
  BASE_FEE,
  Keypair,
  Operation,
  TransactionBuilder,
  contract,
  rpc,
  xdr,
  type Transaction,
} from "@stellar/stellar-sdk";
import type { Net } from "./net.ts";

/**
 * XLM each demo account starts with. Testnet storage fees move a lot: one sealed bid was quoted 0.3 XLM
 * on 19 Dec 2026 and about 70 XLM on 22 Dec. Friendbot gives the sponsor 10,000, so leave room.
 */
export const DEMO_XLM = "500";

export class Chain {
  readonly net: Net;
  readonly server: rpc.Server;
  private specs = new Map<string, contract.Spec>();

  constructor(net: Net) {
    this.net = net;
    this.server = new rpc.Server(net.rpcUrl, { allowHttp: net.rpcUrl.startsWith("http://") });
  }

  /** Create and fund an account through friendbot (testnet/local only). */
  async fund(publicKey: string): Promise<void> {
    try {
      await this.server.getAccount(publicKey);
      return; // already exists
    } catch {
      /* not found: fund it */
    }
    const res = await fetch(`${this.net.friendbotUrl}?addr=${encodeURIComponent(publicKey)}`);
    if (!res.ok) {
      const body = await res.text();
      if (!body.includes("createAccountAlreadyExist")) throw new Error(`friendbot ${res.status}: ${body.slice(0, 200)}`);
    }
  }

  /**
   * Fund many fresh accounts with one friendbot call: `sponsor` is funded by
   * friendbot and creates the others in a single transaction.
   */
  async fundMany(sponsor: Keypair, others: Keypair[], startingBalance = DEMO_XLM): Promise<string | null> {
    await this.fund(sponsor.publicKey());
    if (others.length === 0) return null;
    return this.classic(
      sponsor,
      others.map((k) => Operation.createAccount({ destination: k.publicKey(), startingBalance })),
    );
  }

  /** Build, sign (by every signer) and submit a classic transaction; resolves to its hash. */
  async classic(source: Keypair, ops: xdr.Operation[], extraSigners: Keypair[] = []): Promise<string> {
    const account = await this.server.getAccount(source.publicKey());
    const tx = new TransactionBuilder(account, { fee: (Number(BASE_FEE) * 10).toString(), networkPassphrase: this.net.passphrase })
      .setTimeout(60);
    ops.forEach((op) => tx.addOperation(op));
    const built = tx.build();
    built.sign(source, ...extraSigners);
    return this.submit(built);
  }

  /** Simulate + assemble a Soroban op, sign, submit and wait. */
  async soroban(source: Keypair, op: xdr.Operation): Promise<{ hash: string; returnValue?: xdr.ScVal }> {
    const account = await this.server.getAccount(source.publicKey());
    const raw = new TransactionBuilder(account, { fee: BASE_FEE, networkPassphrase: this.net.passphrase })
      .addOperation(op)
      .setTimeout(60)
      .build();
    const prepared = await this.server.prepareTransaction(raw);
    prepared.sign(source);
    const hash = await this.submit(prepared as Transaction);
    const got = await this.server.getTransaction(hash);
    return { hash, returnValue: got.status === "SUCCESS" ? got.returnValue : undefined };
  }

  async submit(tx: Transaction): Promise<string> {
    const sent = await this.server.sendTransaction(tx);
    if (sent.status === "ERROR") throw new Error(`send failed: ${errorName(sent.errorResult) ?? JSON.stringify(sent)}`);
    const res = await this.server.pollTransaction(sent.hash, { attempts: 30 });
    if (res.status !== "SUCCESS") throw new Error(`tx ${sent.hash} ${res.status}`);
    return sent.hash;
  }

  /** Upload wasm (idempotent: skipped if the code already exists); returns its hex hash. */
  async uploadWasm(source: Keypair, wasm: Uint8Array): Promise<string> {
    const hash = Buffer.from(sha256(wasm));
    const key = xdr.LedgerKey.contractCode(new xdr.LedgerKeyContractCode({ hash }));
    const existing = await this.server.getLedgerEntries(key);
    if (existing.entries.length === 0) {
      await this.soroban(source, Operation.uploadContractWasm({ wasm: Buffer.from(wasm) }));
    }
    return hash.toString("hex");
  }

  /** Deploy a contract from an uploaded wasm hash, calling its constructor with `args`. */
  async deploy(source: Keypair, wasmHash: string, args: Record<string, unknown> | null): Promise<{ contractId: string; hash: string }> {
    const tx = await contract.Client.deploy(args, {
      ...this.signerOptions(source),
      wasmHash,
      salt: Buffer.from(Keypair.random().rawPublicKey()),
    } as any);
    const sent = await tx.signAndSend();
    const client = sent.result as contract.Client;
    return { contractId: client.options.contractId, hash: sent.sendTransactionResponse?.hash ?? "" };
  }

  /**
   * Extend the TTL of contract code and instances (one transaction per entry, to
   * keep each fee bounded), so a deployment stays readable without restore.
   */
  async extendContractTtl(source: Keypair, contractIds: string[], wasmHashes: string[], ledgers: number): Promise<string[]> {
    const keys = [
      ...wasmHashes.map((h) => xdr.LedgerKey.contractCode(new xdr.LedgerKeyContractCode({ hash: Buffer.from(h, "hex") }))),
      ...contractIds.map((id) =>
        xdr.LedgerKey.contractData(
          new xdr.LedgerKeyContractData({
            contract: new Address(id).toScAddress(),
            key: xdr.ScVal.scvLedgerKeyContractInstance(),
            durability: xdr.ContractDataDurability.persistent,
          }),
        ),
      ),
    ];
    const hashes: string[] = [];
    for (const key of keys) {
      const account = await this.server.getAccount(source.publicKey());
      const raw = new TransactionBuilder(account, { fee: BASE_FEE, networkPassphrase: this.net.passphrase })
        .addOperation(Operation.extendFootprintTtl({ extendTo: ledgers }))
        .setSorobanData(new SorobanDataBuilder().setReadOnly([key]).build())
        .setTimeout(60)
        .build();
      const prepared = await this.server.prepareTransaction(raw);
      prepared.sign(source);
      hashes.push(await this.submit(prepared as Transaction));
    }
    return hashes;
  }

  signerOptions(kp: Keypair) {
    const signer = contract.basicNodeSigner(kp, this.net.passphrase);
    return {
      rpcUrl: this.net.rpcUrl,
      networkPassphrase: this.net.passphrase,
      allowHttp: this.net.rpcUrl.startsWith("http://"),
      publicKey: kp.publicKey(),
      signTransaction: signer.signTransaction,
      signAuthEntry: signer.signAuthEntry,
    };
  }

  /** A contract client that signs as `kp`. The spec is fetched once per contract and cached. */
  async client<T = any>(contractId: string, kp: Keypair): Promise<contract.Client & T> {
    let spec = this.specs.get(contractId);
    if (!spec) {
      const c = await contract.Client.from({ ...this.signerOptions(kp), contractId });
      spec = c.spec;
      this.specs.set(contractId, spec);
    }
    return new contract.Client(spec, { ...this.signerOptions(kp), contractId }) as contract.Client & T;
  }

  /** A contract client that signs through an external wallet (e.g. Stellar Wallets Kit). */
  async clientFor<T = any>(
    contractId: string,
    publicKey: string,
    signTransaction: (xdr: string, opts?: any) => Promise<{ signedTxXdr: string; signerAddress?: string }>,
  ): Promise<contract.Client & T> {
    const c = await this.client<T>(contractId, Keypair.random());
    c.options.publicKey = publicKey;
    c.options.signTransaction = signTransaction as any;
    return c;
  }

  /**
   * Read-only client (simulation only). Simulation needs an existing source
   * account; pass any funded account (its key is never used to sign).
   */
  async reader<T = any>(contractId: string, sourcePublicKey: string): Promise<contract.Client & T> {
    const c = await this.client<T>(contractId, Keypair.random());
    c.options.publicKey = sourcePublicKey;
    return c;
  }

  // ------------------------------------------------------------ classic demo USDC

  /** Deploy (or reuse) the Stellar Asset Contract for a classic asset; returns its C-address. */
  async deploySac(source: Keypair, asset: Asset): Promise<string> {
    const id = asset.contractId(this.net.passphrase);
    const key = xdr.LedgerKey.contractData(
      new xdr.LedgerKeyContractData({
        contract: new Address(id).toScAddress(),
        key: xdr.ScVal.scvLedgerKeyContractInstance(),
        durability: xdr.ContractDataDurability.persistent,
      }),
    );
    const existing = await this.server.getLedgerEntries(key);
    if (existing.entries.length === 0) {
      await this.soroban(source, Operation.createStellarAssetContract({ asset }));
    }
    return id;
  }

  /** Trustline from `holder` + payment from the issuer, in one transaction signed by both. */
  async trustAndPay(issuer: Keypair, holder: Keypair, asset: Asset, amount: string): Promise<string> {
    // The holder is the transaction source, so many of these can run in parallel.
    return this.classic(
      holder,
      [
        Operation.changeTrust({ asset }),
        Operation.payment({ destination: holder.publicKey(), asset, amount, source: issuer.publicKey() }),
      ],
      [issuer],
    );
  }
}

function errorName(r: any): string | undefined {
  try {
    const res = typeof r?.result === "function" ? r.result() : r?.result;
    const sw = typeof res?.switch === "function" ? res.switch() : res?.switch;
    return sw?.name;
  } catch {
    return undefined;
  }
}
