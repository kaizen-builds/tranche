/**
 * Tranche clearing rule (single source of truth, see README "How it works").
 *
 * The same rule is implemented in Rust (contracts/tranche_book/src/clearing.rs)
 * and Circom (circuits/clear.circom). All three must agree on vectors/clearing.json.
 *
 * Units: qty in whole asset units; price in USDC base units (7 decimals) per
 * whole unit. Payment for slot i = clearingPrice * alloc[i].
 */

export const N_SLOTS = 8;

export interface Bid {
  /** USDC base units per whole asset unit */
  price: bigint;
  /** whole asset units */
  qty: bigint;
}

export interface ClearingInput {
  supply: bigint;
  reserve: bigint;
  /** Slot-ordered bids; `null` marks an empty / withdrawn / unrevealed slot. */
  bids: (Bid | null)[];
}

export interface ClearingResult {
  /** 0 when there is no valid bid at all. */
  clearingPrice: bigint;
  /** One allocation per slot, same length as input.bids. */
  alloc: bigint[];
  /** Sum of alloc. */
  sold: bigint;
  /** supply - sold, returned to the issuer. */
  unsold: bigint;
  undersubscribed: boolean;
}

export function isValidBid(b: Bid | null, supply: bigint, reserve: bigint): b is Bid {
  return b !== null && b.price >= reserve && b.qty >= 1n && b.qty <= supply;
}

export function clear(input: ClearingInput): ClearingResult {
  const { supply, reserve, bids } = input;
  if (supply <= 0n) throw new Error("supply must be positive");
  const valid = bids.map((b) => isValidBid(b, supply, reserve));
  const alloc = bids.map(() => 0n);

  let totalDemand = 0n;
  let minPrice: bigint | null = null;
  bids.forEach((b, i) => {
    if (!valid[i]) return;
    totalDemand += b!.qty;
    if (minPrice === null || b!.price < minPrice) minPrice = b!.price;
  });

  if (minPrice === null) {
    return { clearingPrice: 0n, alloc, sold: 0n, unsold: supply, undersubscribed: true };
  }

  // Rule 2: undersubscribed (demand <= supply): fill everyone, price = lowest valid price.
  if (totalDemand <= supply) {
    bids.forEach((b, i) => {
      if (valid[i]) alloc[i] = b!.qty;
    });
    return {
      clearingPrice: minPrice,
      alloc,
      sold: totalDemand,
      unsold: supply - totalDemand,
      undersubscribed: true,
    };
  }

  // Rule 3: highest bid price p such that demand at prices >= p is >= supply.
  let clearingPrice = 0n;
  bids.forEach((b, i) => {
    if (!valid[i]) return;
    const p = b!.price;
    if (p <= clearingPrice) return;
    let demandGe = 0n;
    bids.forEach((c, j) => {
      if (valid[j] && c!.price >= p) demandGe += c!.qty;
    });
    if (demandGe >= supply) clearingPrice = p;
  });

  // Rule 4: strictly above fills in full, strictly below gets nothing.
  let demandAbove = 0n;
  bids.forEach((b, i) => {
    if (valid[i] && b!.price > clearingPrice) {
      alloc[i] = b!.qty;
      demandAbove += b!.qty;
    }
  });

  // Rule 5: ties at the clearing price share the remainder in slot order.
  let remaining = supply - demandAbove;
  bids.forEach((b, i) => {
    if (valid[i] && b!.price === clearingPrice) {
      const take = b!.qty < remaining ? b!.qty : remaining;
      alloc[i] = take;
      remaining -= take;
    }
  });

  return { clearingPrice, alloc, sold: supply, unsold: 0n, undersubscribed: false };
}

/** Parse the JSON vector format (decimal strings) into a ClearingInput. */
export function inputFromJson(v: {
  supply: string | number;
  reserve: string | number;
  bids: ({ price: string | number; qty: string | number } | null)[];
}): ClearingInput {
  return {
    supply: BigInt(v.supply),
    reserve: BigInt(v.reserve),
    bids: v.bids.map((b) => (b === null ? null : { price: BigInt(b.price), qty: BigInt(b.qty) })),
  };
}
